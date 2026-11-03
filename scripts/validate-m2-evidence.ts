import "dotenv/config";
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getDatabase, IdentityRepository } from "@app/db";
import { encryptSecret, GMAIL_SEND_SCOPE } from "@app/integrations";
import { cookieName, getEnv } from "@app/shared";
import { chromium } from "@playwright/test";
import { createTestSessionCookie } from "../tests/support/auth-fixture.js";

const SWA_PORT = 3000;
const BASE_URL = `http://127.0.0.1:${SWA_PORT}`;
const ARTIFACTS_DIR = join(process.cwd(), "artifacts/m2-evidence");
const APP_DATA_ARTIFACT_DIR =
  "/home/x/.gemini/antigravity-cli/brain/c6f65588-704c-42d7-bf68-4fd097a7f5c3";

mkdirSync(ARTIFACTS_DIR, { recursive: true });
if (existsSync(APP_DATA_ARTIFACT_DIR)) {
  mkdirSync(join(APP_DATA_ARTIFACT_DIR, "m2-evidence"), { recursive: true });
}

async function waitForServer(url: string, timeoutMs = 30000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/health`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Server at ${url} did not become ready within ${timeoutMs}ms`);
}

async function saveScreenshot(page: import("@playwright/test").Page, filename: string) {
  const localPath = join(ARTIFACTS_DIR, filename);
  await page.screenshot({ path: localPath, fullPage: true });
  if (existsSync(APP_DATA_ARTIFACT_DIR)) {
    const appDataPath = join(APP_DATA_ARTIFACT_DIR, "m2-evidence", filename);
    await page.screenshot({ path: appDataPath, fullPage: true });
  }
  console.log(`[m2-evidence] Saved screenshot: ${filename}`);
}

async function run() {
  console.log("[m2-evidence] Starting Milestone M2 Physical Browser Validation...");

  // 1. Ensure Floci functions are deployed
  console.log("[m2-evidence] Deploying Floci functions...");
  const deployOutput = execFileSync("npx", ["tsx", "scripts/deploy-floci-functions.ts"], {
    encoding: "utf8",
  });
  const functionsUrl =
    deployOutput
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.startsWith("http"))
      .pop() ?? "";
  console.log(`[m2-evidence] Floci functions deployed at: ${functionsUrl}`);

  // 2. Start SWA static server
  console.log("[m2-evidence] Starting SWA static server on port " + SWA_PORT);
  const swaServer = spawn("npx", ["tsx", "scripts/serve-swa-static.ts"], {
    env: {
      ...process.env,
      SWA_STATIC_PORT: String(SWA_PORT),
      FLOCI_FUNCTIONS_INVOKE_URL: functionsUrl,
    },
    stdio: "inherit",
  });

  try {
    await waitForServer(BASE_URL);
    console.log("[m2-evidence] SWA static server ready at " + BASE_URL);

    const db = getDatabase();
    const identityRepo = new IdentityRepository();
    const browser = await chromium.launch({ headless: true });

    // Step 1: Unauthenticated Journey
    console.log("[m2-evidence] Testing unauthenticated onboarding journey...");
    const unauthContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const unauthPage = await unauthContext.newPage();
    await unauthPage.goto(`${BASE_URL}/onboarding`);
    await unauthPage.waitForLoadState("networkidle");

    // Assert disconnected badge and prompt to sign in
    const disconnectedBadge = unauthPage.locator(".badge:has-text('Disconnected')");
    await disconnectedBadge.waitFor({ state: "visible" });
    await saveScreenshot(unauthPage, "01-unauth-onboarding-desktop.png");

    // Mobile view
    const unauthMobileContext = await browser.newContext({
      viewport: { width: 375, height: 667 },
      isMobile: true,
    });
    const unauthMobilePage = await unauthMobileContext.newPage();
    await unauthMobilePage.goto(`${BASE_URL}/onboarding`);
    await unauthMobilePage.waitForLoadState("networkidle");
    await saveScreenshot(unauthMobilePage, "01-unauth-onboarding-mobile.png");

    // Step 2: Authenticated Journey (Disconnected Gmail)
    console.log("[m2-evidence] Creating test identity and session...");
    const uid = randomUUID().slice(0, 8);
    const testUser = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-m2-test-${uid}`,
      email: `m2-user-${uid}@example.com`,
      displayName: `M2 Test User ${uid}`,
    });
    const sessionToken = await createTestSessionCookie({ identityId: testUser.id });

    const authContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await authContext.addCookies([
      {
        name: cookieName("session"),
        value: sessionToken,
        domain: "127.0.0.1",
        path: "/",
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);

    const authPage = await authContext.newPage();
    authPage.on("console", (msg) => console.log(`[browser-console] ${msg.type()}: ${msg.text()}`));
    authPage.on("request", (req) => console.log(`[browser-req] ${req.method()} ${req.url()}`));
    authPage.on("response", (res) => console.log(`[browser-res] ${res.status()} ${res.url()}`));
    authPage.on("requestfailed", (req) =>
      console.log(`[browser-failed] ${req.method()} ${req.url()} ${req.failure()?.errorText}`),
    );
    await authPage.goto(`${BASE_URL}/onboarding`);
    await authPage.waitForLoadState("networkidle");

    // Assert "Authorize Gmail Sending" button appears for authenticated user
    const authorizeBtn = authPage.locator("button:has-text('Authorize Gmail Sending')");
    await authorizeBtn.waitFor({ state: "visible", timeout: 10000 });
    await saveScreenshot(authPage, "02-auth-disconnected-desktop.png");

    // Step 3: Connect Gmail (tenant-bound encrypted token in DB)
    console.log("[m2-evidence] Simulating connected Gmail state...");
    const encKey = getEnv("DATA_ENCRYPTION_KEY");
    const testRefreshToken = `1//mock-refresh-token-${uid}`;
    const encryptedRefreshToken = encryptSecret(testRefreshToken, encKey, testUser.id);

    await db.gmailConnection.create({
      data: {
        identityId: testUser.id,
        email: `m2-user-${uid}@gmail.com`,
        googleSubject: `google-m2-test-${uid}`,
        encryptedRefreshToken,
        scopes: GMAIL_SEND_SCOPE,
        status: "connected",
        lastConnectedAt: new Date(),
      },
    });

    await authPage.reload();
    await authPage.waitForLoadState("networkidle");

    // Assert connected badge, sender mailbox, and gmail.send badge
    const connectedBadge = authPage.locator(".badge-success:has-text('Connected')");
    await connectedBadge.waitFor({ state: "visible", timeout: 10000 });
    const emailLocator = authPage.locator(`text=m2-user-${uid}@gmail.com`);
    await emailLocator.waitFor({ state: "visible" });
    const scopeBadge = authPage.locator(".badge-outline:has-text('gmail.send')");
    await scopeBadge.waitFor({ state: "visible" });

    // Assert that raw refresh tokens are NEVER exposed in page content
    const pageHtml = await authPage.content();
    if (pageHtml.includes(testRefreshToken)) {
      throw new Error("SECURITY VIOLATION: Refresh token exposed in page DOM!");
    }
    await saveScreenshot(authPage, "03-auth-connected-desktop.png");

    // Step 4: Disconnect Gmail via UI
    console.log("[m2-evidence] Clicking Disconnect button...");
    const disconnectBtn = authPage.locator("button:has-text('Disconnect')");
    const [disconnectResponse] = await Promise.all([
      authPage.waitForResponse(
        (res) => res.url().includes("auth/gmail/disconnect") && res.status() === 200,
      ),
      disconnectBtn.click(),
    ]);
    console.log(`[m2-evidence] Disconnect response received: HTTP ${disconnectResponse.status()}`);
    const authDisconnectedBadge = authPage.locator(".badge:has-text('Disconnected')");
    await authDisconnectedBadge.waitFor({ state: "visible", timeout: 10000 });
    await saveScreenshot(authPage, "04-auth-disconnected-after-action.png");

    // Verify DB updated
    let updatedConn: Awaited<ReturnType<typeof db.gmailConnection.findFirst>> = null;
    const startCheck = Date.now();
    while (Date.now() - startCheck < 5000) {
      updatedConn = await db.gmailConnection.findFirst({
        where: { identityId: testUser.id },
      });
      if (updatedConn?.status === "disconnected" && updatedConn.encryptedRefreshToken === "") break;
      await new Promise((r) => setTimeout(r, 200));
    }
    if (updatedConn?.status !== "disconnected" || updatedConn.encryptedRefreshToken !== "") {
      throw new Error(
        `Database connection status was not updated to disconnected! current status: ${updatedConn?.status}`,
      );
    }
    console.log("[m2-evidence] DB connection status verified disconnected.");

    console.log("[m2-evidence] Simulating expired session...");
    const identityRow = await db.identity.findUniqueOrThrow({ where: { id: testUser.id } });
    if (!identityRow.authUserId) throw new Error("identityRow.authUserId is missing");
    await db.session.deleteMany({
      where: { userId: identityRow.authUserId },
    });
    await authPage.reload();
    await authPage.waitForLoadState("networkidle");

    // Verify page resets to unauthenticated state requiring sign in
    await authPage
      .locator("text=Please sign in with your Google account")
      .waitFor({ state: "visible" });
    await saveScreenshot(authPage, "05-session-expired-desktop.png");

    await browser.close();

    const receipt = {
      milestone: "M2",
      issue: 15,
      timestamp: new Date().toISOString(),
      validationEnvironment: "Docker Floci-AZ + SWA static build",
      checks: {
        unauthenticatedStateVerified: true,
        authenticatedDisconnectedStateVerified: true,
        authenticatedConnectedStateVerified: true,
        tokenDisclosurePreventionVerified: true,
        disconnectActionVerified: true,
        dbStatusUpdateVerified: true,
        sessionExpiryVerified: true,
      },
      screenshots: [
        "01-unauth-onboarding-desktop.png",
        "01-unauth-onboarding-mobile.png",
        "02-auth-disconnected-desktop.png",
        "03-auth-connected-desktop.png",
        "04-auth-disconnected-after-action.png",
        "05-session-expired-desktop.png",
      ],
    };

    writeFileSync(join(ARTIFACTS_DIR, "m2-receipt.json"), JSON.stringify(receipt, null, 2));
    if (existsSync(APP_DATA_ARTIFACT_DIR)) {
      writeFileSync(
        join(APP_DATA_ARTIFACT_DIR, "m2-evidence", "m2-receipt.json"),
        JSON.stringify(receipt, null, 2),
      );
    }

    console.log("[m2-evidence] Milestone M2 Physical Validation PASSED completely!");
    console.log(JSON.stringify(receipt, null, 2));
  } finally {
    swaServer.kill("SIGTERM");
  }
}

void run().catch((err) => {
  console.error("[m2-evidence] Validation FAILED:", err);
  process.exit(1);
});
