import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import { URL } from "node:url";

/**
 * Checks whether an IPv4 or IPv6 address belongs to a private, loopback, link-local,
 * multicast, or reserved range.
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  // Normalize IPv4-mapped IPv6 addresses (::ffff:192.0.2.128)
  const v4Mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  const normalizedIp = v4Mapped ? v4Mapped[1]! : ip;

  // IPv4 Checks
  if (normalizedIp.includes(".")) {
    const octets = normalizedIp.split(".").map((o) => parseInt(o, 10));
    if (octets.length !== 4 || octets.some((o) => isNaN(o) || o < 0 || o > 255)) {
      return true; // malformed IP treated as reserved
    }
    const [a, b] = octets as [number, number, number, number];

    // 0.0.0.0/8 - Current network
    if (a === 0) return true;
    // 10.0.0.0/8 - Private network (RFC 1918)
    if (a === 10) return true;
    // 127.0.0.0/8 - Loopback
    if (a === 127) return true;
    // 169.254.0.0/16 - Link-local (includes cloud metadata 169.254.169.254)
    if (a === 169 && b === 254) return true;
    // 172.16.0.0/12 - Private network (RFC 1918: 172.16.0.0 to 172.31.255.255)
    if (a === 172 && b >= 16 && b <= 31) return true;
    // 192.168.0.0/16 - Private network (RFC 1918)
    if (a === 192 && b === 168) return true;
    // 100.64.0.0/10 - Shared address space (RFC 6598)
    if (a === 100 && b >= 64 && b <= 127) return true;
    // 192.0.0.0/24 - IETF protocol assignments
    if (a === 192 && b === 0 && octets[2] === 0) return true;
    // 198.18.0.0/15 - Benchmark testing
    if (a === 198 && (b === 18 || b === 19)) return true;
    // 224.0.0.0/4 - Multicast
    if (a >= 224 && a <= 239) return true;
    // 240.0.0.0/4 - Reserved
    if (a >= 240) return true;

    return false;
  }

  // IPv6 Checks
  const lower = normalizedIp.toLowerCase().trim();
  // Loopback ::1
  if (lower === "::1" || lower === "0:0:0:0:0:0:0:1") return true;
  // Unspecified ::
  if (lower === "::" || lower === "0:0:0:0:0:0:0:0") return true;
  // Unique Local Addresses (fc00::/7)
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
  // Link-Local (fe80::/10)
  if (
    lower.startsWith("fe8") ||
    lower.startsWith("fe9") ||
    lower.startsWith("fea") ||
    lower.startsWith("feb")
  ) {
    return true;
  }
  // Multicast (ff00::/8)
  if (lower.startsWith("ff")) return true;

  return false;
}

/**
 * Validates that a URL is strictly HTTPS and its hostname resolves only to public, non-private IPs.
 */
export async function assertSafeHttpsUrl(inputUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(inputUrl);
  } catch {
    throw new Error(`Invalid URL: ${inputUrl}`);
  }

  if (parsed.protocol !== "https:") {
    throw new Error(`Insecure protocol "${parsed.protocol}". Only https: URLs are permitted.`);
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new Error(`Host "${hostname}" is restricted.`);
  }

  // Check if hostname is an IP literal
  if (isPrivateOrReservedIp(hostname)) {
    throw new Error(`IP address "${hostname}" is in a private or reserved range.`);
  }

  // Resolve hostname via DNS
  let records: dns.LookupAddress[];
  try {
    records = await dns.promises.lookup(hostname, { all: true });
  } catch (err) {
    throw new Error(
      `DNS lookup failed for host "${hostname}": ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (!Array.isArray(records) || records.length === 0) {
    throw new Error(`No DNS records found for host "${hostname}".`);
  }

  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error(`Host "${hostname}" resolved to restricted IP ${rec.address}.`);
    }
  }

  return parsed;
}

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  userAgent?: string;
}

export interface SafeFetchResult {
  ok: boolean;
  status: number;
  statusText: string;
  url: string;
  text: () => Promise<string>;
}

/**
 * Safely fetches an HTTPS public URL enforcing SSRF IP restrictions, timeout,
 * response size limits, and constrained redirects.
 */
export async function safeFetch(
  targetUrl: string,
  options: SafeFetchOptions = {},
): Promise<SafeFetchResult> {
  const timeoutMs = options.timeoutMs ?? 7000;
  const maxBytes = options.maxBytes ?? 1024 * 1024; // 1 MB limit
  const maxRedirects = options.maxRedirects ?? 3;
  const userAgent =
    options.userAgent ??
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

  let currentUrl = targetUrl;
  let redirectsRemaining = maxRedirects;

  while (true) {
    const validatedUrl = await assertSafeHttpsUrl(currentUrl);

    const result = await new Promise<{
      status: number;
      statusText: string;
      headers: http.IncomingHttpHeaders;
      buffer: Buffer;
      redirectLocation?: string;
    }>((resolve, reject) => {
      const req = https.get(
        validatedUrl.toString(),
        {
          headers: {
            "User-Agent": userAgent,
            Accept:
              "text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.7",
          },
          timeout: timeoutMs,
        },
        (res) => {
          const status = res.statusCode || 0;
          const statusText = res.statusMessage || "";
          const location = res.headers.location;

          // Check redirect
          if ([301, 302, 303, 307, 308].includes(status) && location) {
            res.resume(); // discard body
            resolve({
              status,
              statusText,
              headers: res.headers,
              buffer: Buffer.alloc(0),
              redirectLocation: location,
            });
            return;
          }

          const chunks: Buffer[] = [];
          let totalBytes = 0;

          res.on("data", (chunk: Buffer) => {
            totalBytes += chunk.length;
            if (totalBytes > maxBytes) {
              res.destroy();
              reject(new Error(`Response exceeded maximum size limit of ${maxBytes} bytes`));
              return;
            }
            chunks.push(chunk);
          });

          res.on("end", () => {
            resolve({
              status,
              statusText,
              headers: res.headers,
              buffer: Buffer.concat(chunks),
            });
          });

          res.on("error", (err) => reject(err));
        },
      );

      req.on("timeout", () => {
        req.destroy();
        reject(new Error(`Request timed out after ${timeoutMs}ms`));
      });

      req.on("error", (err) => reject(err));
    });

    if (result.redirectLocation) {
      if (redirectsRemaining <= 0) {
        throw new Error(`Exceeded maximum redirect limit of ${maxRedirects}`);
      }
      redirectsRemaining--;
      // Resolve relative redirects against current URL
      currentUrl = new URL(result.redirectLocation, currentUrl).toString();
      continue;
    }

    const bodyString = result.buffer.toString("utf-8");
    return {
      ok: result.status >= 200 && result.status < 300,
      status: result.status,
      statusText: result.statusText,
      url: currentUrl,
      text: async () => bodyString,
    };
  }
}

export {
  classifySourceType,
  getRegistrableDomain,
  isTypoDomain,
  KNOWN_ATS_DOMAINS,
  MULTI_PART_TLDS,
  parseAtsCompanySlug,
} from "@app/domain";

