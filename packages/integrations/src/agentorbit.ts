import { createOpenAI } from "@ai-sdk/openai";
import type { AiCompletionPort } from "@app/domain";
import { generateText } from "ai";
import { z } from "zod";

export const AgentTaskResultSchema = z.object({
  content: z.string(),
  finishReason: z.string().nullable(),
});
export type AgentTaskResult = z.infer<typeof AgentTaskResultSchema>;

export class AgentOrbitClient implements AiCompletionPort {
  private readonly model: ReturnType<ReturnType<typeof createOpenAI>["chat"]>;

  constructor(config: { baseUrl: string; apiKey: string; model: string }) {
    const provider = createOpenAI({
      name: "agentorbit",
      apiKey: config.apiKey,
      baseURL: config.baseUrl.replace(/\/$/, ""),
    });
    this.model = provider.chat(config.model);
  }

  async complete(input: {
    system: string;
    user: string;
    imageUrl?: string;
    maxTokens?: number;
  }): Promise<AgentTaskResult> {
    const result = await generateText({
      model: this.model,
      system: input.system,
      temperature: 0,
      messages: [
        {
          role: "user",
          content: input.imageUrl
            ? [
                { type: "text", text: input.user },
                { type: "image", image: input.imageUrl },
              ]
            : input.user,
        },
      ],
      ...(input.maxTokens === undefined ? {} : { maxOutputTokens: input.maxTokens }),
    });
    return AgentTaskResultSchema.parse({
      content: result.text,
      finishReason: result.finishReason ?? null,
    });
  }
}
