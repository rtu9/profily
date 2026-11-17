import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PromptContextInputSchema,
  detectUnresolvedPlaceholders,
  renderPreviewDraft,
  validateIanaTimezone,
} from "./outreach";

describe("outreach domain logic", () => {
  describe("validateIanaTimezone", () => {
    it("accepts valid IANA timezones", () => {
      assert.equal(validateIanaTimezone("UTC"), true);
      assert.equal(validateIanaTimezone("America/New_York"), true);
      assert.equal(validateIanaTimezone("Asia/Kolkata"), true);
      assert.equal(validateIanaTimezone("Europe/London"), true);
      assert.equal(validateIanaTimezone("Australia/Sydney"), true);
    });

    it("rejects invalid or blank timezones", () => {
      assert.equal(validateIanaTimezone(""), false);
      assert.equal(validateIanaTimezone("   "), false);
      assert.equal(validateIanaTimezone("Invalid/Timezone_Name"), false);
      assert.equal(validateIanaTimezone("GMT+5"), false);
      assert.equal(validateIanaTimezone("PST"), false);
    });
  });

  describe("detectUnresolvedPlaceholders", () => {
    it("detects curly brace placeholders", () => {
      const text = "Hi {{NAME}}, I am reaching out to discuss {{TOPIC}} at {{COMPANY}}.";
      const placeholders = detectUnresolvedPlaceholders(text);
      assert.deepEqual(placeholders.sort(), ["{{COMPANY}}", "{{NAME}}", "{{TOPIC}}"].sort());
    });

    it("detects bracketed TODO markers and insert tags", () => {
      const text = "Hi [name], please check our [TODO: insert link to demo] and [company].";
      const placeholders = detectUnresolvedPlaceholders(text);
      assert.ok(placeholders.includes("[name]"));
      assert.ok(placeholders.includes("[TODO: insert link to demo]"));
      assert.ok(placeholders.includes("[company]"));
    });

    it("detects keyword placeholders TODO, FIXME, TBD", () => {
      const text = "Need to check this. TODO: verify email. FIXME later. TBD on pricing.";
      const placeholders = detectUnresolvedPlaceholders(text);
      assert.ok(placeholders.includes("TODO"));
      assert.ok(placeholders.includes("FIXME"));
      assert.ok(placeholders.includes("TBD"));
    });

    it("returns empty array when no placeholders exist", () => {
      const text = "Hi Alex, I enjoyed reading your article about distributed systems.";
      assert.deepEqual(detectUnresolvedPlaceholders(text), []);
    });
  });

  describe("renderPreviewDraft", () => {
    it("substitutes sample recipient variables and context", () => {
      const input = {
        instructionsMarkdown:
          "# Quick chat on distributed queues\n\nHi {{NAME}},\n\n{{USER_CONTEXT}}\n\nBest regards,\nSender",
        contextText: "I am a cloud engineer exploring modern worker designs.",
      };
      const preview = renderPreviewDraft({
        ...input,
        sampleRecipient: {
          name: "Alex Rivera",
          email: "alex@example.test",
          company: "Test company",
          domain: "example.test",
          title: "Engineer",
        },
      });
      assert.equal(preview.subject, "Quick chat on distributed queues");
      assert.ok(preview.bodyMarkdown.includes("Hi Alex Rivera"));
      assert.ok(
        preview.bodyMarkdown.includes("I am a cloud engineer exploring modern worker designs."),
      );
      assert.equal(preview.placeholders.length, 0);
      assert.equal(preview.valid, true);
    });

    it("does not invent recipient identity when no recipient is supplied", () => {
      const preview = renderPreviewDraft({
        instructionsMarkdown: "Reach out to {{NAME}} at {{COMPANY}}.",
        contextText: "",
      });
      assert.equal(preview.subject, "");
      assert.ok(preview.bodyMarkdown.includes("{{NAME}}"));
      assert.ok(preview.placeholders.includes("{{COMPANY}}"));
      assert.equal(preview.valid, false);
    });

    it("flags remaining unresolved placeholders", () => {
      const input = {
        instructionsMarkdown:
          "Hi {{NAME}}, check out [TODO: add project URL] at {{COMPANY}} with {{UNKNOWN_FIELD}}.",
        contextText: "Targeting engineering leaders.",
      };
      const preview = renderPreviewDraft(input);
      assert.ok(preview.placeholders.includes("[TODO: add project URL]"));
      assert.ok(preview.placeholders.includes("{{UNKNOWN_FIELD}}"));
      assert.equal(preview.valid, false);
    });
  });

  describe("PromptContextInputSchema", () => {
    it("validates valid input correctly", () => {
      const valid = {
        instructionsMarkdown:
          "Please research VP of Engineering contacts and draft personalized outreach.",
        contextText: "We build high throughput database tooling.",
        timezone: "Asia/Kolkata",
      };
      const parsed = PromptContextInputSchema.parse(valid);
      assert.equal(parsed.timezone, "Asia/Kolkata");
    });

    it("rejects invalid timezone", () => {
      const invalid = {
        instructionsMarkdown:
          "Please research VP of Engineering contacts and draft personalized outreach.",
        contextText: "Context details.",
        timezone: "Fake/Timezone",
      };
      assert.throws(() => PromptContextInputSchema.parse(invalid));
    });

    it("rejects too short instructions", () => {
      const invalid = {
        instructionsMarkdown: "Short",
        contextText: "Context details.",
        timezone: "UTC",
      };
      assert.throws(() => PromptContextInputSchema.parse(invalid));
    });
  });
});
