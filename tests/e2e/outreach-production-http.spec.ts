import { randomUUID } from "node:crypto";
import { disconnectDatabase, getDatabase, IdentityRepository } from "@app/db";
import { encryptSecret, GMAIL_SEND_SCOPE } from "@app/integrations";
import { cookieName, getEnv } from "@app/shared";
import { expect, test } from "@playwright/test";
import { requireLocalPostgresConnection } from "../../scripts/deployment-validation";
import { createTestSessionCookie } from "../support/auth-fixture";
import { browserOrigin } from "./browser-origin";

test.beforeAll(() => {
  if (process.env.APP_MODE !== "test") throw new Error("outreach_http_requires_test_mode");
  requireLocalPostgresConnection(process.env.DATABASE_URL ?? "");
  const functionsUrl = new URL(process.env.FLOCI_FUNCTIONS_INVOKE_URL ?? "");
  const appUrl = new URL(browserOrigin(test.info()));
  for (const url of [functionsUrl, appUrl]) {
    if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
        !["http:", "https:"].includes(url.protocol) || url.username || url.password) {
      throw new Error("outreach_http_requires_local_hosts");
    }
  }
});

test.afterAll(disconnectDatabase);

test("Free workspace persists settings and keeps the Gmail grant separate", async ({
  page, context,
}) => {
  const origin = browserOrigin(test.info());
  await page.goto("/workspace/");
  await expect(page.getByRole("link", { name: "Sign in on Onboarding" })).toBeVisible();

  const signIn = await page.evaluate(async () => {
    const response = await fetch("/api/auth/sign-in/social", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        provider: "google", callbackURL: location.origin + "/onboarding/", disableRedirect: true,
      }),
    });
    const result = await response.json();
    return { status: response.status, url: result.url, code: result.code ?? result.error?.code };
  });
  expect(signIn.status, `Better Auth sign-in returned ${signIn.code ?? "no error code"}`).toBe(200);
  const google = new URL(signIn.url);
  expect(google.origin).toBe("https://accounts.google.com");
  expect(google.searchParams.get("scope")?.split(" ").sort()).toEqual(["email", "openid", "profile"]);
  expect(google.searchParams.get("access_type")).toBe("online");
  expect(google.searchParams.get("code_challenge_method")).toBe("S256");

  const identities = new IdentityRepository();
  async function useNewSession() {
    const id = randomUUID();
    const identity = await identities.upsertGoogleIdentity({
      googleSubject: "fixture-" + id, email: id + "@example.test", displayName: "Isolated QA",
    });
    const cookie = await createTestSessionCookie({ identityId: identity.id });
    await context.clearCookies();
    await context.addCookies([{ name: cookieName("session"), value: cookie, url: origin }]);
    return identity;
  }

  const identity = await useNewSession();
  const gmailResponse = await page.request.get(origin + "/api/auth/gmail/connect");
  expect(gmailResponse.ok()).toBe(true);
  const gmail = new URL((await gmailResponse.json()).data.authorizationUrl);
  expect(gmail.origin).toBe("https://accounts.google.com");
  expect(gmail.searchParams.get("scope")?.split(" ").sort()).toEqual([
    "email", "https://www.googleapis.com/auth/gmail.send", "openid",
  ]);
  expect(gmail.searchParams.get("access_type")).toBe("offline");
  expect(gmail.searchParams.get("code_challenge_method")).toBe("S256");
  expect(gmail.searchParams.get("redirect_uri")).not.toBe(google.searchParams.get("redirect_uri"));

  await page.reload();
  const instructions = page.getByLabel(/Instructions \(Markdown\)/);
  const background = page.getByLabel(/Objective & Background Context/);
  await expect(instructions).toHaveValue("");
  await instructions.fill("# Find relevant engineering collaborators");
  await background.fill("Synthetic workspace verification.");
  await page.getByLabel("Timezone (IANA)").selectOption("Asia/Kolkata");
  await page.getByRole("button", { name: "Save Workspace" }).click();
  await expect(page.getByText("Version v1 saved successfully.")).toBeVisible();
  await page.reload();
  await expect(instructions).toHaveValue("# Find relevant engineering collaborators");
  await expect(background).toHaveValue("Synthetic workspace verification.");
  await expect(page.getByLabel("Timezone (IANA)")).toHaveValue("Asia/Kolkata");
  await page.getByRole("button", { name: "Enable Automation" }).click();
  await expect(page.getByText(/Cannot enable automation without an active Gmail connection/)).toBeVisible();

  const database = getDatabase();
  await database.gmailConnection.create({
    data: {
      identityId: identity.id, email: identity.normalizedEmail, googleSubject: identity.googleSubject,
      encryptedRefreshToken: encryptSecret("fixture-token", getEnv("DATA_ENCRYPTION_KEY"), identity.id),
      scopes: GMAIL_SEND_SCOPE, status: "connected",
    },
  });
  await page.reload();
  await page.getByRole("button", { name: "Enable Automation" }).click();
  await expect(page.getByRole("button", { name: "Pause Automation" })).toBeVisible();
  await page.getByRole("button", { name: "Pause Automation" }).click();
  await expect(page.getByText(/Automation paused/)).toBeVisible();
  await database.outreachDraft.create({
    data: { identityId: identity.id, subject: "Isolated draft review", bodyText: "Synthetic draft body." },
  });
  await page.goto("/drafts/");
  await expect(page.getByRole("heading", { name: /Outreach Drafts/ })).toBeVisible();
  await expect(page.getByText("Isolated draft review", { exact: true })).toBeVisible();
  await expect(page.getByText(/No sends dispatched yet/)).toBeVisible();
  await useNewSession();
  await page.goto("/workspace/");
  await expect(instructions).toHaveValue("");
  await expect(background).toHaveValue("");
  await page.goto("/drafts/");
  await expect(page.getByText(/No outreach drafts generated/)).toBeVisible();
});
