import type { QueueClient, QueueMessage, QueueVisibilityTimeout } from "./types";

export class Queue {
  constructor(private readonly client: QueueClient) {}

  async release(message: QueueMessage, visibilityTimeout: QueueVisibilityTimeout): Promise<void> {
    await this.client.updateMessage(
      message.messageId,
      message.popReceipt,
      undefined,
      visibilityTimeout,
    );
  }
}
