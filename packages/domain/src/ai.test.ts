import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AiCompletionPort } from "./ai";

class DeterministicAiAdapter implements AiCompletionPort {
  async complete(input: { system: string; user: string }) {
    return {
      content: `${input.system}:${input.user}`,
      finishReason: "stop",
    };
  }
}

describe("application AI port", () => {
  it("supports a deterministic test adapter without importing a provider SDK", async () => {
    const adapter: AiCompletionPort = new DeterministicAiAdapter();
    const result = await adapter.complete({ system: "system", user: "user" });
    assert.deepEqual(result, { content: "system:user", finishReason: "stop" });
  });
});
