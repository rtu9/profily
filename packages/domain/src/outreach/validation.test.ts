import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isDomainMismatch, validateDraftBatch, type WebSource } from "./validation";

describe("outreach draft and contact evidence validation", () => {
  const dummySources: WebSource[] = [
    {
      id: "R001",
      title: "Acme Cloud Engineering Team",
      url: "https://acmecloud.com/team",
      content: "For engineering leadership contact Alex Rivera at alex@acmecloud.com.",
    },
    {
      id: "R002",
      title: "Beta Systems Career Portal",
      url: "https://betasystems.org/jobs",
      content:
        "Reach out to Sarah Chen, VP of Engineering: sarah.chen@betasystems.org for infrastructure roles.",
    },
  ];

  describe("isDomainMismatch", () => {
    it("matches company token with corporate email domain", () => {
      assert.equal(isDomainMismatch("alex@acmecloud.com", "Acme Cloud"), false);
      assert.equal(isDomainMismatch("sarah@betasystems.org", "Beta Systems"), false);
      assert.equal(isDomainMismatch("contact@github.com", "GitHub"), false);
    });

    it("rejects consumer email domains for corporate companies", () => {
      assert.equal(isDomainMismatch("founder@gmail.com", "Acme Cloud"), true);
      assert.equal(isDomainMismatch("recruiter@yahoo.com", "Stripe"), true);
    });

    it("rejects mismatched domains", () => {
      assert.equal(isDomainMismatch("alex@otherdomain.com", "Acme Cloud"), true);
    });
  });

  describe("validateDraftBatch", () => {
    const validBatch = {
      emails: [
        {
          company: "Acme Cloud",
          recipient_name: "Alex Rivera",
          recipient_email: "alex@acmecloud.com",
          role_or_signal: "Engineering leadership team",
          fit_reason: "Matches focus on distributed cloud systems",
          role_source_id: "R001",
          contact_source_id: "R001",
          subject: "Connecting on distributed cloud engineering",
          body_text:
            "Hi Alex,\n\nI noticed Acme Cloud's work in distributed infrastructure and wanted to connect.\n\nBest regards,\nSender",
          verbatim_evidence_excerpt: "contact Alex Rivera at alex@acmecloud.com.",
        },
      ],
    };

    it("accepts a perfectly valid, source-backed candidate draft", () => {
      const result = validateDraftBatch({
        batch: validBatch,
        sources: dummySources,
      });

      assert.equal(result.accepted.length, 1);
      assert.equal(result.rejected.length, 0);
      const first = result.accepted[0]!;
      assert.equal(first.recipient_email, "alex@acmecloud.com");
      assert.equal(first.company, "Acme Cloud");
      assert.equal(first.source_type, "first_party");
      assert.equal(first.exact_source_url, "https://acmecloud.com/team");
    });

    it("rejects candidate when recipient email is not present in contact source", () => {
      const hallucinated = {
        emails: [
          {
            ...validBatch.emails[0],
            recipient_email: "hallucinated@acmecloud.com",
            verbatim_evidence_excerpt: "hallucinated@acmecloud.com",
          },
        ],
      };

      const result = validateDraftBatch({
        batch: hallucinated,
        sources: dummySources,
      });

      assert.equal(result.accepted.length, 0);
      assert.equal(result.rejected.length, 1);
      assert.ok(result.rejected[0]!.reason.includes("not literally present in contact source"));
    });

    it("rejects candidate when verbatim evidence excerpt does not contain email", () => {
      const badExcerpt = {
        emails: [
          {
            ...validBatch.emails[0],
            verbatim_evidence_excerpt: "Alex Rivera is VP of Engineering at Acme Cloud.",
          },
        ],
      };

      const result = validateDraftBatch({
        batch: badExcerpt,
        sources: dummySources,
      });

      assert.equal(result.accepted.length, 0);
      assert.equal(result.rejected.length, 1);
      assert.ok(result.rejected[0]!.reason.includes("verbatim_evidence_excerpt must contain"));
    });

    it("rejects drafts containing unresolved placeholders", () => {
      const placeholderBatch = {
        emails: [
          {
            ...validBatch.emails[0],
            body_text: "Hi Alex, check out [TODO: add portfolio] for Acme Cloud.",
          },
        ],
      };

      const result = validateDraftBatch({
        batch: placeholderBatch,
        sources: dummySources,
      });

      assert.equal(result.accepted.length, 0);
      assert.equal(result.rejected.length, 1);
      assert.ok(result.rejected[0]!.reason.includes("unresolved placeholders"));
    });

    it("rejects recipient on suppression list", () => {
      const result = validateDraftBatch({
        batch: validBatch,
        sources: dummySources,
        suppressions: [{ email: "alex@acmecloud.com" }],
      });

      assert.equal(result.accepted.length, 0);
      assert.equal(result.rejected.length, 1);
      assert.ok(result.rejected[0]!.reason.includes("suppression/opt-out list"));
    });

    it("rejects recipient that was already contacted", () => {
      const result = validateDraftBatch({
        batch: validBatch,
        sources: dummySources,
        existingContactEmails: new Set(["alex@acmecloud.com"]),
      });

      assert.equal(result.accepted.length, 0);
      assert.equal(result.rejected.length, 1);
      assert.ok(result.rejected[0]!.reason.includes("already contacted or queued"));
    });

    it("deduplicates multiple candidates with the same email in the batch", () => {
      const duplicateBatch = {
        emails: [validBatch.emails[0], validBatch.emails[0]],
      };

      const result = validateDraftBatch({
        batch: duplicateBatch,
        sources: dummySources,
      });

      assert.equal(result.accepted.length, 1);
      assert.equal(result.rejected.length, 1);
      assert.ok(result.rejected[0]!.reason.includes("duplicates another candidate"));
    });
  });
});
