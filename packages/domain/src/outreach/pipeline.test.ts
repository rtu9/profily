import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AiCompletionPort, AiCompletionRequest, AiCompletionResult } from "../ai";
import { buildDraftPrompt, executeOutreachPipeline, planResearchQueries } from "./pipeline";
import type { WebSource } from "./validation";

class MockAiPort implements AiCompletionPort {
  private readonly responseJson: string;

  constructor(responseJson: string) {
    this.responseJson = responseJson;
  }

  async complete(_input: AiCompletionRequest): Promise<AiCompletionResult> {
    return {
      content: this.responseJson,
      finishReason: "stop",
    };
  }
}

describe("outreach research pipeline and query planning", () => {
  describe("planResearchQueries", () => {
    it("extracts targeted queries and bounds to maxQueries", () => {
      const queries = planResearchQueries({
        instructionsMarkdown:
          "Please reach out to VP of Engineering at cloud infrastructure startups.",
        contextText: "Targeting distributed systems companies.",
        maxQueries: 2,
      });

      assert.ok(queries.length <= 2);
      assert.ok(
        queries.some(
          (q) => q.toLowerCase().includes("engineering") || q.toLowerCase().includes("contact"),
        ),
      );
    });

    it("falls back to generic contact query if empty input", () => {
      const queries = planResearchQueries({
        instructionsMarkdown: "",
        contextText: "",
      });

      assert.ok(queries.length >= 1);
      assert.ok(queries[0]!.includes("contact"));
    });
  });

  describe("executeOutreachPipeline", () => {
    const fixtureSources: WebSource[] = [
      {
        id: "R001",
        title: "Acme Cloud Careers and Leadership",
        url: "https://acmecloud.com/team",
        content:
          "Engineering team leadership: Alex Rivera, VP of Engineering. Direct contact: alex@acmecloud.com for partnerships.",
      },
    ];

    it("executes full pipeline, planning queries, discovering sources, and generating validated drafts", async () => {
      const mockLlmResponse = JSON.stringify({
        emails: [
          {
            company: "Acme Cloud",
            recipient_name: "Alex Rivera",
            recipient_email: "alex@acmecloud.com",
            role_or_signal: "VP of Engineering",
            fit_reason: "Matches cloud distributed systems focus",
            role_source_id: "R001",
            contact_source_id: "R001",
            subject: "Connecting on cloud infrastructure",
            body_text:
              "Hi Alex,\n\nI noticed your leadership in distributed cloud systems at Acme Cloud and wanted to connect.\n\nBest regards,\nSender",
            verbatim_evidence_excerpt: "Direct contact: alex@acmecloud.com for partnerships.",
          },
        ],
      });

      const mockSearchPort = {
        async search(_input: { query: string }) {
          return fixtureSources;
        },
      };

      const result = await executeOutreachPipeline({
        instructionsMarkdown: "Find cloud engineering leaders and draft outreach.",
        contextText: "We offer infrastructure scaling tools.",
        searchPort: mockSearchPort,
        aiPort: new MockAiPort(mockLlmResponse),
      });

      assert.equal(result.stage, "completed");
      assert.equal(result.sources.length, 1);
      assert.equal(result.validation.accepted.length, 1);
      assert.equal(result.validation.rejected.length, 0);
      assert.equal(result.validation.accepted[0]!.recipient_email, "alex@acmecloud.com");
      assert.equal(result.validation.accepted[0]!.source_type, "first_party");
    });

    it("fails closed when LLM returns invalid JSON", async () => {
      const mockSearchPort = {
        async search() {
          return fixtureSources;
        },
      };

      await assert.rejects(
        () =>
          executeOutreachPipeline({
            instructionsMarkdown: "Find leads",
            contextText: "Context",
            searchPort: mockSearchPort,
            aiPort: new MockAiPort("INVALID_NON_JSON_RESPONSE"),
          }),
        /AI completion returned malformed JSON/,
      );
    });

    it("rejects hallucinated contacts during pipeline validation", async () => {
      const mockLlmResponse = JSON.stringify({
        emails: [
          {
            company: "Acme Cloud",
            recipient_name: "Ghost User",
            recipient_email: "ghost@acmecloud.com", // not in R001!
            role_or_signal: "VP",
            fit_reason: "Reason",
            role_source_id: "R001",
            contact_source_id: "R001",
            subject: "Hello there about cloud systems",
            body_text: "Hi Ghost,\n\nLet us chat about your engineering work at Acme Cloud.",
            verbatim_evidence_excerpt: "ghost@acmecloud.com",
          },
        ],
      });

      const mockSearchPort = {
        async search() {
          return fixtureSources;
        },
      };

      const result = await executeOutreachPipeline({
        instructionsMarkdown: "Find leads",
        contextText: "Context",
        searchPort: mockSearchPort,
        aiPort: new MockAiPort(mockLlmResponse),
      });

      assert.equal(result.stage, "completed");
      assert.equal(result.validation.accepted.length, 0);
      assert.equal(result.validation.rejected.length, 1);
      assert.ok(
        result.validation.rejected[0]!.reason.includes("not literally present in contact source"),
      );
    });
  });
});
