import { getPrisma } from "@app/db";
import {
  AgentOrbitClient,
  DodoBillingProvider,
  DodoVerifierDisbursementProvider,
  decryptSecret,
} from "@app/integrations";
import { getEnv } from "@app/shared";
import { z } from "zod";

const DodoSecretsSchema = z.object({ apiKey: z.string().min(1), webhookKey: z.string().min(1) });
const DodoSettingsSchema = z.object({ environment: z.enum(["test_mode", "live_mode"]) });

export async function dodo(): Promise<DodoBillingProvider> {
  const record = await getPrisma().integrationCredential.findUnique({
    where: { provider: "dodo" },
  });
  if (!record?.enabled) throw new Error("dodo_not_configured");
  const secrets = DodoSecretsSchema.parse(
    JSON.parse(decryptSecret(record.encryptedSecretsText, getEnv("DATA_ENCRYPTION_KEY"))),
  );
  const settings = DodoSettingsSchema.parse(JSON.parse(record.settingsText));
  return new DodoBillingProvider({
    apiKey: secrets.apiKey,
    webhookKey: secrets.webhookKey,
    environment: settings.environment,
  });
}

export async function dodoVerifierDisbursements(): Promise<DodoVerifierDisbursementProvider> {
  const record = await getPrisma().integrationCredential.findUnique({
    where: { provider: "dodo" },
  });
  if (!record?.enabled) throw new Error("dodo_not_configured");
  const secrets = DodoSecretsSchema.parse(
    JSON.parse(decryptSecret(record.encryptedSecretsText, getEnv("DATA_ENCRYPTION_KEY"))),
  );
  const settings = DodoSettingsSchema.parse(JSON.parse(record.settingsText));
  return new DodoVerifierDisbursementProvider({
    apiKey: secrets.apiKey,
    environment: settings.environment,
  });
}

export function agentOrbit() {
  return new AgentOrbitClient({
    baseUrl: getEnv("AGENTORBIT_BASE_URL"),
    apiKey: getEnv("AGENTORBIT_API_KEY"),
    model: getEnv("AGENTORBIT_MODEL"),
  });
}
