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
  if (step.kind === "submit") return void (await page.locator(step.selector).click());
}

export async function executeApplication(payload: ApplicationPayload) {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const started = Date.now();
  try {
    await page.goto(payload.startUrl, {
      waitUntil: "domcontentloaded",
      timeout: Math.min(20_000, payload.deadlineMs),
    });
    for (const step of payload.steps) {
      if (Date.now() - started > payload.deadlineMs)
        return { status: "failed_transient" as const, code: "deadline_exceeded" };
      if (await detectCaptcha(page))
        return {
          status: "blocked_captcha" as const,
          code: payload.captchaEnabled ? "captcha_roadmap_not_implemented" : "captcha_disabled",
        };
      await executeStep(page, step, payload.values);
    }
    if (await detectCaptcha(page))
      return { status: "blocked_captcha" as const, code: "captcha_disabled" };
    return { status: "submitted" as const, finalUrl: page.url() };
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    if (/Timeout|timed out/i.test(message))
      return { status: "failed_transient" as const, code: "browser_timeout" };
    if (/blueprint_assertion/.test(message))
      return { status: "portal_changed" as const, code: "blueprint_assertion" };
    return {
      status: "failed_transient" as const,
      code: "browser_error",
      detail: message.slice(0, 500),
    };
  } finally {
    await context.close().catch(() => undefined);
    await browser.close().catch(() => undefined);
  }
}
