import { QueueClient } from "@azure/storage-queue";

export interface ReceivedQueueMessage<T> {
  value: T;
  messageId: string;
  popReceipt: string;
  dequeueCount: number;
}

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64");
}

function decode<T>(value: string): T {
  return JSON.parse(Buffer.from(value, "base64").toString("utf8")) as T;
}

export class JsonQueue<T> {
  private readonly client: QueueClient;

  constructor(connectionString: string, queueName: string) {
    this.client = new QueueClient(connectionString, queueName);
  }

  async ensure(): Promise<void> {
    await this.client.createIfNotExists();
  }

  async send(value: T, visibilityTimeout = 0): Promise<void> {
    await this.client.sendMessage(encode(value), { visibilityTimeout });
  }

  async receiveOne(visibilityTimeout: number): Promise<ReceivedQueueMessage<T> | null> {
    const response = await this.client.receiveMessages({
      numberOfMessages: 1,
      visibilityTimeout,
    });
    const message = response.receivedMessageItems[0];
    if (!message) return null;

    return {
      value: decode<T>(message.messageText),
      messageId: message.messageId,
      popReceipt: message.popReceipt,
      dequeueCount: message.dequeueCount,
    };
  }

  async delete(message: Pick<ReceivedQueueMessage<T>, "messageId" | "popReceipt">): Promise<void> {
    await this.client.deleteMessage(message.messageId, message.popReceipt);
  }

  async release(
    message: Pick<ReceivedQueueMessage<T>, "messageId" | "popReceipt" | "value">,
    visibilityTimeout: number,
  ): Promise<void> {
    await this.client.updateMessage(
      message.messageId,
      message.popReceipt,
      encode(message.value),
      visibilityTimeout,
    );
  }
}
