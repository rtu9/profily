import { chromium, type Page } from "playwright";
import type { ApplicationPayload, BlueprintStep } from "./types";

const CAPTCHA_HINTS = [
  "captcha",
  "recaptcha",
  "hcaptcha",
  "verify you are human",
  "cloudflare turnstile",
];
export async function detectCaptcha(page: Page): Promise<boolean> {
  const body = (
    await page
      .locator("body")
      .innerText({ timeout: 2_000 })
      .catch(() => "")
  ).toLowerCase();
  if (CAPTCHA_HINTS.some((x) => body.includes(x))) return true;
  return (
    (await page
      .locator(
        'iframe[src*="captcha" i], iframe[src*="recaptcha" i], [class*="captcha" i], [id*="captcha" i]',
      )
      .count()) > 0
  );
}

async function executeStep(page: Page, step: BlueprintStep, values: Record<string, string>) {
  if (step.kind === "goto")
    return void (await page.goto(step.url, { waitUntil: "domcontentloaded", timeout: 20_000 }));
  if (step.kind === "fill")
    return void (await page.locator(step.selector).fill(values[step.valueKey] ?? ""));
  if (step.kind === "select")
    return void (await page.locator(step.selector).selectOption(values[step.valueKey] ?? ""));
  if (step.kind === "check")
    return void (await page.locator(step.selector).setChecked(step.checked));
  if (step.kind === "click") return void (await page.locator(step.selector).click());
  if (step.kind === "waitFor")
    return void (await page.locator(step.selector).waitFor({ timeout: step.timeoutMs }));
  if (step.kind === "assertText") {
    const text = await page.locator(step.selector).innerText();
    if (!text.toLowerCase().includes(step.contains.toLowerCase()))
      throw new Error("portal_blueprint_assertion_failed");
    return;
  }
  if (step.kind === "register" || step.kind === "confirm" || step.kind === "submit")
    return void (await page.locator(step.selector).click());
}

type WriteStep = Extract<BlueprintStep, { kind: "register" | "confirm" | "submit" }>;

type PortalExecutionOptions = {
  approvedOrigin: string;
  beforeWrite: (step: WriteStep["kind"], first: boolean) => Promise<boolean>;
  executablePath?: string;
  readEmailCode?: (signal: AbortSignal) => Promise<string>;
};

export async function executeApplication(
  payload: ApplicationPayload,
  options: PortalExecutionOptions,
) {
  const origin = new URL(options.approvedOrigin);
  const allowed = (raw: string) => {
    const url = new URL(raw);
    return url.origin === origin.origin && !url.username && !url.password;
  };
  const submissions = payload.steps.filter((step) => step.kind === "submit");
  const codeStep = payload.steps.findIndex((step) => step.kind === "emailCode");
  if (
    submissions.length !== 1 ||
    payload.steps.at(-1)?.kind !== "assertText" ||
    payload.steps.at(-2)?.kind !== "submit" ||
    !allowed(payload.startUrl) ||
    payload.steps.some((step) => step.kind === "goto" && !allowed(step.url))
  )
    return { status: "portal_changed" as const, code: "invalid_portal_write_plan" };
  if (codeStep >= 0 && (
    !options.readEmailCode ||
    payload.steps[codeStep - 1]?.kind !== "register" ||
    payload.steps[codeStep + 1]?.kind !== "confirm" ||
    payload.steps.some((step, index) => step.kind === "emailCode" && index !== codeStep)
  )) return { status: "portal_changed" as const, code: "email_confirmation_unavailable" };

  const browser = await chromium.launch({
    headless: true,
    ...(options.executablePath ? { executablePath: options.executablePath } : {}),
  });
  let writeStarted = false;
  let allowWrite = false;
  const uncertain = () => ({
    status: "uncertain" as const,
    code: "portal_write_requires_reconciliation",
  });
  try {
    const context = await browser.newContext({ serviceWorkers: "block" });
    await context.routeWebSocket("**/*", (socket) => socket.close());
    await context.route("**/*", async (route) => {
      const request = route.request();
      if (!allowed(request.url()) || (!["GET", "HEAD"].includes(request.method()) && !allowWrite)) {
        await route.abort();
      } else {
        try {
          const response = await route.fetch({ maxRedirects: 0, maxRetries: 0 });
          try {
            // Playwright's route handler is only guaranteed for the first URL
            // in a redirect chain. Controlled blueprints must avoid redirects.
            if (response.status() >= 300 && response.status() < 400) await route.abort();
            else await route.fulfill({ response });
          } finally {
            await response.dispose();
          }
        } catch {
          await route.abort().catch(() => {});
        }
      }
    });
    const page = await context.newPage();
    const started = Date.now();
    await page.goto(payload.startUrl, {
      waitUntil: "domcontentloaded",
      timeout: Math.min(20_000, payload.deadlineMs),
    });
    for (const step of payload.steps) {
      const remaining = payload.deadlineMs - (Date.now() - started);
      if (remaining <= 0)
        return writeStarted
          ? uncertain()
          : { status: "failed_transient" as const, code: "deadline_exceeded" };
      page.setDefaultTimeout(remaining);
      page.setDefaultNavigationTimeout(remaining);
      if (await detectCaptcha(page))
        return writeStarted
          ? uncertain()
          : {
              status: "blocked_captcha" as const,
              code: payload.captchaEnabled ? "captcha_roadmap_not_implemented" : "captcha_disabled",
            };
      if (step.kind === "emailCode") {
        const code = await options.readEmailCode!(AbortSignal.timeout(remaining));
        if (!/^[A-Za-z0-9]{4,12}$/.test(code)) return uncertain();
        await page.locator(step.selector).fill(code);
        continue;
      }
      const isWrite = step.kind === "register" || step.kind === "confirm" || step.kind === "submit";
      if (isWrite) {
        if (!(await options.beforeWrite(step.kind, !writeStarted))) return uncertain();
        writeStarted = true;
        allowWrite = true;
      }
      try {
        await executeStep(page, step, payload.values);
      } finally {
        allowWrite = false;
      }
    }
    if (await detectCaptcha(page)) return uncertain();
    return { status: "submitted" as const };
  } catch (error) {
    if (writeStarted) return uncertain();
    const message = error instanceof Error ? error.message : "unknown";
    if (/blueprint_assertion/.test(message))
      return { status: "portal_changed" as const, code: "blueprint_assertion" };
    return {
      status: "failed_transient" as const,
      code: /Timeout|timed out/i.test(message) ? "browser_timeout" : "browser_error",
    };
  } finally {
    await browser.close().catch(() => undefined);
  }
}
