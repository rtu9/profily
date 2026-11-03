import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assertSafeHttpsUrl,
  classifySourceType,
  getRegistrableDomain,
  isPrivateOrReservedIp,
  isTypoDomain,
  parseAtsCompanySlug,
} from "./url-safety";

describe("url-safety and SSRF protection", () => {
  describe("isPrivateOrReservedIp", () => {
    it("flags IPv4 private and reserved ranges", () => {
      // Loopback
      assert.equal(isPrivateOrReservedIp("127.0.0.1"), true);
      assert.equal(isPrivateOrReservedIp("127.255.255.254"), true);

      // RFC 1918 Private
      assert.equal(isPrivateOrReservedIp("10.0.0.1"), true);
      assert.equal(isPrivateOrReservedIp("10.254.12.34"), true);
      assert.equal(isPrivateOrReservedIp("172.16.0.1"), true);
      assert.equal(isPrivateOrReservedIp("172.31.255.255"), true);
      assert.equal(isPrivateOrReservedIp("192.168.1.1"), true);
      assert.equal(isPrivateOrReservedIp("192.168.100.250"), true);

      // Link-local / Cloud metadata
      assert.equal(isPrivateOrReservedIp("169.254.169.254"), true);

      // Carrier-grade NAT (100.64.0.0/10)
      assert.equal(isPrivateOrReservedIp("100.64.0.1"), true);
      assert.equal(isPrivateOrReservedIp("100.127.255.255"), true);

      // Multicast and Broadcast / reserved
      assert.equal(isPrivateOrReservedIp("224.0.0.1"), true);
      assert.equal(isPrivateOrReservedIp("240.0.0.1"), true);
      assert.equal(isPrivateOrReservedIp("0.0.0.0"), true);

      // Public IPs should pass
      assert.equal(isPrivateOrReservedIp("8.8.8.8"), false);
      assert.equal(isPrivateOrReservedIp("1.1.1.1"), false);
      assert.equal(isPrivateOrReservedIp("93.184.216.34"), false);
    });

    it("flags IPv6 private and reserved ranges", () => {
      // Loopback
      assert.equal(isPrivateOrReservedIp("::1"), true);

      // Unique local addresses (fc00::/7)
      assert.equal(isPrivateOrReservedIp("fc00::1"), true);
      assert.equal(isPrivateOrReservedIp("fd12:3456:789a::1"), true);

      // Link-local (fe80::/10)
      assert.equal(isPrivateOrReservedIp("fe80::1"), true);

      // Multicast (ff00::/8)
      assert.equal(isPrivateOrReservedIp("ff02::1"), true);

      // IPv4-mapped IPv6
      assert.equal(isPrivateOrReservedIp("::ffff:127.0.0.1"), true);
      assert.equal(isPrivateOrReservedIp("::ffff:192.168.1.1"), true);
      assert.equal(isPrivateOrReservedIp("::ffff:8.8.8.8"), false);
    });
  });

  describe("assertSafeHttpsUrl", () => {
    it("rejects non-https schemes", async () => {
      await assert.rejects(
        () => assertSafeHttpsUrl("http://example.com"),
        /Insecure protocol "http:"/,
      );
      await assert.rejects(
        () => assertSafeHttpsUrl("ftp://example.com"),
        /Insecure protocol "ftp:"/,
      );
      await assert.rejects(
        () => assertSafeHttpsUrl("javascript:alert(1)"),
        /Insecure protocol "javascript:"/,
      );
    });

    it("rejects localhost and restricted hostnames", async () => {
      await assert.rejects(
        () => assertSafeHttpsUrl("https://localhost"),
        /Host "localhost" is restricted/,
      );
      await assert.rejects(
        () => assertSafeHttpsUrl("https://cluster.local"),
        /Host "cluster.local" is restricted/,
      );
      await assert.rejects(
        () => assertSafeHttpsUrl("https://service.internal"),
        /Host "service.internal" is restricted/,
      );
    });

    it("rejects private IP literals in URLs", async () => {
      await assert.rejects(
        () => assertSafeHttpsUrl("https://127.0.0.1/admin"),
        /IP address "127.0.0.1" is in a private or reserved range/,
      );
      await assert.rejects(
        () => assertSafeHttpsUrl("https://10.0.0.5/api"),
        /IP address "10.0.0.5" is in a private or reserved range/,
      );
      await assert.rejects(
        () => assertSafeHttpsUrl("https://169.254.169.254/latest/meta-data"),
        /IP address "169.254.169.254" is in a private or reserved range/,
      );
    });
  });

  describe("domain classification utilities", () => {
    it("parses registrable domains including multi-part TLDs", () => {
      assert.equal(getRegistrableDomain("example.com"), "example.com");
      assert.equal(getRegistrableDomain("sub.example.com"), "example.com");
      assert.equal(getRegistrableDomain("deep.sub.example.co.uk"), "example.co.uk");
      assert.equal(getRegistrableDomain("company.co.in"), "company.co.in");
      assert.equal(getRegistrableDomain("portal.greenhouse.io"), "greenhouse.io");
    });

    it("identifies typo email domains", () => {
      assert.equal(isTypoDomain("gmai.com"), true);
      assert.equal(isTypoDomain("gamil.com"), true);
      assert.equal(isTypoDomain("outlok.com"), true);
      assert.equal(isTypoDomain("gmail.com"), false);
      assert.equal(isTypoDomain("company.com"), false);
    });

    it("identifies and parses ATS portals", () => {
      assert.equal(
        parseAtsCompanySlug(new URL("https://boards.greenhouse.io/acmeco/jobs/123")),
        "acmeco",
      );
      assert.equal(parseAtsCompanySlug(new URL("https://jobs.lever.co/stripe")), "stripe");
      assert.equal(parseAtsCompanySlug(new URL("https://jobs.ashbyhq.com/linear")), "linear");
      assert.equal(parseAtsCompanySlug(new URL("https://acmeco.com/careers")), null);
    });

    it("classifies source types accurately", () => {
      assert.equal(
        classifySourceType("https://boards.greenhouse.io/acmecloud/jobs/1", "Acme Cloud"),
        "ats_portal",
      );
      assert.equal(classifySourceType("https://acmecloud.com/team", "Acme Cloud"), "first_party");
      assert.equal(
        classifySourceType("https://techcrunch.com/2026/01/01/acme-cloud", "Acme Cloud"),
        "third_party",
      );
      assert.equal(
        classifySourceType("https://news.ycombinator.com/item?id=123", "Acme Cloud"),
        "first_party",
      );
    });
  });
});
