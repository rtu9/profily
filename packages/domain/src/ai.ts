export interface AiCompletionRequest {
  system: string;
  user: string;
  imageUrl?: string;
  maxTokens?: number;
}

export interface AiCompletionResult {
  content: string;
  finishReason: string | null;
}

export interface AiCompletionPort {
  complete(input: AiCompletionRequest): Promise<AiCompletionResult>;
}
