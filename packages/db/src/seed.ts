import { disconnectDatabase, getDatabase } from "./database";

const fields = [
  ["identity.full_name", "Full name", "text", "recruiter_visible", true, true],
  ["identity.phone", "Mobile number", "phone", "recruiter_visible", false, true],
  ["location.current", "Current location", "text", "recruiter_searchable", true, true],
  [
    "work.authorization_countries",
    "Work authorization countries",
    "multi_select",
    "recruiter_searchable",
    true,
    true,
  ],
  ["skills.primary", "Skills", "multi_select", "recruiter_searchable", true, true],
  ["preferences.minimum_salary_usd", "Minimum salary (USD)", "number", "private", false, true],
  ["demographic.race", "Race / ethnicity", "select", "protected", false, false],
  ["demographic.disability", "Disability self-identification", "select", "protected", false, false],
  ["demographic.veteran", "Veteran / military status", "select", "protected", false, false],
] as const;

async function main(): Promise<void> {
  const mode = process.env.APP_MODE;
  if (mode !== "test" && mode !== "development")
    throw new Error("database_seed_requires_explicit_test_or_development_mode");
  const database = getDatabase();
  for (const [key, label, type, visibility, allowRecruiterFilter, allowJobMatching] of fields) {
    await database.profileFieldDefinition.upsert({
      where: { key },
      update: {},
      create: {
        key,
        label,
        state: "enabled",
        type,
        visibility,
        allowRecruiterFilter,
        allowJobMatching,
        sortOrder: 10,
        optionsText: type.includes("select") ? "[]" : null,
      },
    });
  }
  await database.appSetting.upsert({
    where: { key: "captcha.support.enabled" },
    update: { valueText: "false", valueType: "boolean" },
    create: { key: "captcha.support.enabled", valueText: "false", valueType: "boolean" },
  });
  await database.appSetting.upsert({
    where: { key: "verification.settlement.enabled" },
    update: { valueText: "false", valueType: "boolean" },
    create: { key: "verification.settlement.enabled", valueText: "false", valueType: "boolean" },
  });
  // Non-production development/test seed only. Owner-approved production
  // policy settings are applied by a separate, explicit bootstrap command.
  for (const [key,valueText] of [
    ["outreach.dispatcher.batch_size","10"],
    ["outreach.dispatcher.interval_seconds","60"],
    ["outreach.dispatcher.run_interval_hours","24"],
    ["outreach.worker.lease_seconds","300"],
    ["outreach.worker.max_attempts","3"],
  ] as const) {
    await database.appSetting.upsert({
      where: { key },
      update: {},
      create: { key, valueText, valueType:"number" },
    });
  }
  await database.appSetting.upsert({
    where: { key: "outreach.free_tier.daily_research_sessions_limit" },
    update: {},
    create: {
      key: "outreach.free_tier.daily_research_sessions_limit",
      valueText: "2",
      valueType: "number",
    },
  });
  await database.appSetting.upsert({
    where: { key: "outreach.free_tier.daily_sends_limit" },
    update: {},
    create: {
      key: "outreach.free_tier.daily_sends_limit",
      valueText: "3",
      valueType: "number",
    },
  });
}

main().finally(async () => {
  await disconnectDatabase();
});
