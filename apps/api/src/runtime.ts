import { getDatabase } from "@app/db";
import type { AiCompletionPort } from "@app/domain";
import {
  AgentOrbitClient,
  decryptSecret,
  type GmailSendPort,
  NoSearchProviderConfiguredError,
  ProductionGmailSendAdapter,
  RazorpayPaymentProvider,
  RazorpayXPayoutProvider,
  TavilySearchClient,
  type WebSearchPort,
} from "@app/integrations";
import { getEnv } from "@app/shared";
import { z } from "zod";

const RazorpaySecretsSchema = z.object({
  keyId: z.string().min(1),
  keySecret: z.string().min(1),
  webhookSecret: z.string().min(1),
});
const RazorpayXSecretsSchema = z.object({
  keyId: z.string().min(1),
  keySecret: z.string().min(1),
  webhookSecret: z.string().min(1),
  accountNumber: z.string().min(1),
});

export async function razorpay(): Promise<RazorpayPaymentProvider> {
  const record = await getDatabase().integrationCredential.findUnique({
    where: { provider: "razorpay" },
  });
  if (!record?.enabled) throw new Error("razorpay_not_configured");
  const secrets = RazorpaySecretsSchema.parse(
    JSON.parse(decryptSecret(record.encryptedSecretsText, getEnv("DATA_ENCRYPTION_KEY"))),
  );
  return new RazorpayPaymentProvider({
    keyId: secrets.keyId,
    keySecret: secrets.keySecret,
    webhookSecret: secrets.webhookSecret,
    baseUrl: getEnv("RAZORPAY_API_BASE_URL"),
  });
}

export async function razorpayxVerifierDisbursements(): Promise<RazorpayXPayoutProvider> {
  const record = await getDatabase().integrationCredential.findUnique({
    where: { provider: "razorpayx" },
  });
  if (!record?.enabled) throw new Error("razorpayx_not_configured");
  const secrets = RazorpayXSecretsSchema.parse(
    JSON.parse(decryptSecret(record.encryptedSecretsText, getEnv("DATA_ENCRYPTION_KEY"))),
  );
  return new RazorpayXPayoutProvider({
    keyId: secrets.keyId,
    keySecret: secrets.keySecret,
    webhookSecret: secrets.webhookSecret,
    accountNumber: secrets.accountNumber,
    baseUrl: getEnv("RAZORPAYX_API_BASE_URL"),
  });
}

export function agentOrbit(): AiCompletionPort {
  if (process.env.APP_MODE === "test" && (globalThis as any).__TEST_AI_PORT__) {
    return (globalThis as any).__TEST_AI_PORT__;
  }
  return new AgentOrbitClient({
    baseUrl: getEnv("AGENTORBIT_BASE_URL"),
    apiKey: getEnv("AGENTORBIT_API_KEY"),
    model: getEnv("AGENTORBIT_MODEL"),
  });
}

export function searchProvider(): WebSearchPort {
  if (process.env.APP_MODE === "test" && (globalThis as any).__TEST_SEARCH_PORT__) {
    return (globalThis as any).__TEST_SEARCH_PORT__;
  }
  const tavilyKey = process.env.TAVILY_API_KEY;
  if (tavilyKey && tavilyKey.trim()) {
    return new TavilySearchClient({
      apiKey: tavilyKey,
      ...(process.env.TAVILY_BASE_URL ? { baseUrl: process.env.TAVILY_BASE_URL } : {}),
    });
  }
  throw new NoSearchProviderConfiguredError(
    "No search provider credentials configured in environment",
  );
}

export function gmailSender(): GmailSendPort {
  if (process.env.APP_MODE === "test" && (globalThis as any).__TEST_GMAIL_SEND_PORT__) {
    return (globalThis as any).__TEST_GMAIL_SEND_PORT__;
  }
  return new ProductionGmailSendAdapter();
}

