import OpenAI from "openai";
import { z } from "zod";

export const AgentTaskResultSchema = z.object({
  content: z.string(),
  finishReason: z.string().nullable().optional(),
});
export type AgentTaskResult = z.infer<typeof AgentTaskResultSchema>;

export class AgentOrbitClient {
  private readonly client: OpenAI;
  constructor(config: { baseUrl: string; apiKey: string; model: string }) {
    this.client = new OpenAI({ apiKey: config.apiKey, baseURL: config.baseUrl.replace(/\/$/, "") });
    this.model = config.model;
  }
  private readonly model: string;

  async complete(input: {
    system: string;
    user: string;
    imageUrl?: string;
    maxTokens?: number;
  }): Promise<AgentTaskResult> {
    const userContent: OpenAI.Chat.Completions.ChatCompletionContentPart[] = [
      { type: "text", text: input.user },
    ];
    if (input.imageUrl) userContent.push({ type: "image_url", image_url: { url: input.imageUrl } });
    const result = await this.client.chat.completions.create({
      model: this.model,
      temperature: 0,
      max_tokens: input.maxTokens ?? 900,
      messages: [
        { role: "system", content: input.system },
        { role: "user", content: userContent },
      ],
    });
    return AgentTaskResultSchema.parse({
      content: result.choices[0]?.message.content ?? "",
      finishReason: result.choices[0]?.finish_reason,
    });
  }
}
