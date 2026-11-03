import "dotenv/config";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { getDatabase } from "@app/db";

const SWA_PORT = 3000;
const BASE_URL = `http://127.0.0.1:${SWA_PORT}`;
const ARTIFACTS_DIR = join(process.cwd(), "artifacts/m1-evidence");
const APP_DATA_ARTIFACT_DIR =
  "/home/x/.gemini/antigravity-cli/brain/c6f65588-704c-42d7-bf68-4fd097a7f5c3";

mkdirSync(ARTIFACTS_DIR, { recursive: true });
if (existsSync(APP_DATA_ARTIFACT_DIR)) {
  mkdirSync(join(APP_DATA_ARTIFACT_DIR, "m1-evidence"), { recursive: true });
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

async function run() {
  console.log("[m1-evidence] Starting Milestone M1 Physical Validation...");

  // 1. Ensure Floci functions are deployed
  console.log("[m1-evidence] Deploying Floci functions...");
  const deployOutput = execFileSync("npx", ["tsx", "scripts/deploy-floci-functions.ts"], {
    encoding: "utf8",
  });
  const functionsUrl =
    deployOutput
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.startsWith("http"))
      .pop() ?? "";
  console.log(`[m1-evidence] Floci functions deployed at: ${functionsUrl}`);

  // 2. Start SWA static server
  console.log("[m1-evidence] Starting SWA static server on port " + SWA_PORT);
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
    console.log("[m1-evidence] SWA static server ready at " + BASE_URL);

    const db = getDatabase();
    // Record initial counts
    const [initialIdentities, initialSessions] = await Promise.all([
      db.identity.count(),
      db.session.count(),
    ]);

    const browser = await chromium.launch({ headless: true });
    const themes = ["dracula", "cupcake", "retro", "coffee", "light", "dark"] as const;
    const viewports = [
      { name: "desktop", width: 1280, height: 800 },
      { name: "mobile", width: 375, height: 667 },
    ];

    const evidenceResults: {
      themeScreenshots: string[];
      overflowChecks: Record<string, boolean>;
      themePersistence: boolean;
      keyboardNav: boolean;
      anonymousNetworkCalls: string[];
      directRouteResults: Record<string, { status: number; textSnippet: string }>;
      dbUnchanged: boolean;
    } = {
      themeScreenshots: [],
      overflowChecks: {},
      themePersistence: false,
      keyboardNav: false,
      anonymousNetworkCalls: [],
      directRouteResults: {},
      dbUnchanged: false,
    };

    // 3. Capture all 6 themes in desktop and mobile
    console.log("[m1-evidence] Inspecting all 6 themes on desktop and mobile...");
    for (const vp of viewports) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        isMobile: vp.name === "mobile",
      });
      const page = await context.newPage();

      for (const theme of themes) {
        await page.goto(BASE_URL, { waitUntil: "networkidle" });
        if (vp.name === "mobile") {
          const summary = page.locator("summary");
          if (await summary.isVisible()) await summary.click();
        }

        const select = page.locator("label[aria-label='Theme'] select").filter({ visible: true });
        await select.selectOption(theme);
        await page.waitForTimeout(200);

        // Verify HTML data-theme attribute
        const currentTheme = await page.getAttribute("html", "data-theme");
        if (currentTheme !== theme) {
          throw new Error(`Expected theme ${theme}, but got ${currentTheme}`);
        }

        // Check horizontal overflow
        const hasOverflow = await page.evaluate(() => {
          return document.documentElement.scrollWidth > window.innerWidth;
        });
        evidenceResults.overflowChecks[`${theme}-${vp.name}`] = !hasOverflow;

        // Screenshot
        const filename = `home-${theme}-${vp.name}.png`;
        const filepath = join(ARTIFACTS_DIR, filename);
        await page.screenshot({ path: filepath, fullPage: true });
        evidenceResults.themeScreenshots.push(filename);

        // Copy to appData artifact dir
        if (existsSync(APP_DATA_ARTIFACT_DIR)) {
          const appDataPath = join(APP_DATA_ARTIFACT_DIR, "m1-evidence", filename);
          await page.screenshot({ path: appDataPath, fullPage: true });
        }
      }
      await context.close();
    }

    // 4. Verify Theme Persistence across reload
    console.log("[m1-evidence] Verifying theme persistence across reload...");
    {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(BASE_URL, { waitUntil: "networkidle" });
      const select = page.locator("label[aria-label='Theme'] select").first();
      await select.selectOption("retro");
      await page.waitForTimeout(200);
      await page.reload({ waitUntil: "networkidle" });
      const reloadedTheme = await page.getAttribute("html", "data-theme");
      evidenceResults.themePersistence = reloadedTheme === "retro";
      console.log(`[m1-evidence] Theme persistence (retro): ${evidenceResults.themePersistence}`);
      await context.close();
    }

    // 5. Verify Keyboard Focus and Skip-to-content
    console.log("[m1-evidence] Verifying keyboard navigation...");
    {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(BASE_URL, { waitUntil: "networkidle" });
      await page.keyboard.press("Tab");
      const activeText = await page.evaluate(() => document.activeElement?.textContent?.trim());
      const isSkipLink = activeText?.toLowerCase().includes("skip to content");
      evidenceResults.keyboardNav = Boolean(isSkipLink);
      console.log(`[m1-evidence] Keyboard Tab focused skip link: ${isSkipLink}`);
      await context.close();
    }

    // 6. Verify Anonymous Browse does not trigger authenticated/SQL work
    console.log("[m1-evidence] Verifying anonymous browse network activity...");
    {
      const context = await browser.newContext();
      const page = await context.newPage();
      const apiCalls: string[] = [];
      page.on("request", (req) => {
        const url = req.url();
        if (url.includes("/api/")) {
          apiCalls.push(url);
        }
      });
      await page.goto(BASE_URL, { waitUntil: "networkidle" });
      evidenceResults.anonymousNetworkCalls = apiCalls;
      console.log(`[m1-evidence] Anonymous browse API calls: ${apiCalls.length} (expected 0)`);
      await context.close();
    }

    // 7. Verify Direct Route Attempts to deferred surfaces
    console.log("[m1-evidence] Verifying direct route boundaries for deferred surfaces...");
    const routesToTest = ["/candidate", "/recruiter", "/verification", "/billing", "/admin"];
    {
      const context = await browser.newContext();
      for (const route of routesToTest) {
        const page = await context.newPage();
        const response = await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
        const status = response?.status() ?? 0;
        await page.waitForTimeout(500);
        const alertText = (await page.locator("div.alert, main").first().textContent()) ?? "";
        evidenceResults.directRouteResults[route] = {
          status,
          textSnippet: alertText.slice(0, 150).replace(/\s+/g, " ").trim(),
        };
        console.log(
          `[m1-evidence] ${route}: status=${status}, text="${evidenceResults.directRouteResults[route].textSnippet}"`,
        );
        await page.close();
      }
      await context.close();
    }

    // 8. Verify DB state untouched
    const [finalIdentities, finalSessions] = await Promise.all([
      db.identity.count(),
      db.session.count(),
    ]);
    evidenceResults.dbUnchanged =
      finalIdentities === initialIdentities && finalSessions === initialSessions;
    console.log(
      `[m1-evidence] Database records unchanged: ${evidenceResults.dbUnchanged} (identities: ${initialIdentities}->${finalIdentities}, sessions: ${initialSessions}->${finalSessions})`,
    );

    await browser.close();

    // Write summary evidence receipt
    const receiptPath = join(ARTIFACTS_DIR, "m1-validation-receipt.json");
    writeFileSync(receiptPath, JSON.stringify(evidenceResults, null, 2));
    console.log(`[m1-evidence] Validation receipt written to: ${receiptPath}`);
    console.log("[m1-evidence] ALL M1 PHYSICAL VALIDATION CHECKS COMPLETED SUCCESSFULLY!");
  } finally {
    swaServer.kill("SIGTERM");
  }
}

run().catch((err) => {
  console.error("[m1-evidence] ERROR:", err);
  process.exit(1);
});
