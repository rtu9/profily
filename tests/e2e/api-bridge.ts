import azFuncPkg, { type HttpRequest as AzHttpRequest } from "@azure/functions";
import type { Page, Route } from "@playwright/test";
import {
  adminModerationList,
  adminModerationRecruiter,
  adminModerationVerifier,
} from "../../apps/api/src/functions/admin-moderation";
import {
  adminSchemaFieldHandler,
  adminSchemaHandler,
} from "../../apps/api/src/functions/admin-schema";
import {
  candidateDashboard,
  recruiterHideCandidate,
  recruiterSearch,
} from "../../apps/api/src/functions/product";
import {
  candidateFieldHandler,
  candidateProfileHandler,
  schemaHandler,
  verifierProfileHandler,
} from "../../apps/api/src/functions/profile";

const { HttpRequest } = azFuncPkg as unknown as {
  HttpRequest: new (init: Record<string, unknown>) => AzHttpRequest;
};

interface AzureHandlerResponse {
  status?: number;
  headers?: Record<string, string>;
  jsonBody?: unknown;
}

export async function attachApiBridge(page: Page) {
  await page.route("**/api/**", async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(/^\/api\/?/, "");
    const method = req.method();

    const query: Record<string, string> = {};
    for (const [k, v] of url.searchParams.entries()) {
      query[k] = v;
    }

    const headers: Record<string, string> = { ...req.headers() };
    const postData = req.postData();

    function makeAzureRequest(params: Record<string, string> = {}): AzHttpRequest {
      return new HttpRequest({
        method,
        url: req.url(),
        headers,
        params,
        query,
        body: postData ? { string: postData } : undefined,
      });
    }

    let response: AzureHandlerResponse | undefined;

    try {
      if (path === "candidate/dashboard") {
        response = (await candidateDashboard(makeAzureRequest())) as AzureHandlerResponse;
      } else if (path === "schema") {
        response = (await schemaHandler()) as AzureHandlerResponse;
      } else if (path === "candidate/profile") {
        response = (await candidateProfileHandler(makeAzureRequest())) as AzureHandlerResponse;
      } else if (path.startsWith("candidate/profile/fields/")) {
        const id = decodeURIComponent(path.replace("candidate/profile/fields/", ""));
        response = (await candidateFieldHandler(makeAzureRequest({ id }))) as AzureHandlerResponse;
      } else if (path === "recruiter/candidates" || path.startsWith("recruiter/candidates?")) {
        response = (await recruiterSearch(makeAzureRequest())) as AzureHandlerResponse;
      } else if (path.startsWith("recruiter/candidates/") && path.endsWith("/hide")) {
        const id = path.replace("recruiter/candidates/", "").replace("/hide", "");
        response = (await recruiterHideCandidate(makeAzureRequest({ id }))) as AzureHandlerResponse;
      } else if (path === "admin/moderation") {
        response = (await adminModerationList(makeAzureRequest())) as AzureHandlerResponse;
      } else if (path.startsWith("admin/moderation/recruiters/")) {
        const id = decodeURIComponent(path.replace("admin/moderation/recruiters/", ""));
        response = (await adminModerationRecruiter(
          makeAzureRequest({ id }),
        )) as AzureHandlerResponse;
      } else if (path.startsWith("admin/moderation/verifiers/")) {
        const id = decodeURIComponent(path.replace("admin/moderation/verifiers/", ""));
        response = (await adminModerationVerifier(
          makeAzureRequest({ id }),
        )) as AzureHandlerResponse;
      } else if (path === "admin/schema") {
        response = (await adminSchemaHandler(makeAzureRequest())) as AzureHandlerResponse;
      } else if (path.startsWith("admin/schema/")) {
        const id = decodeURIComponent(path.replace("admin/schema/", ""));
        response = (await adminSchemaFieldHandler(
          makeAzureRequest({ id }),
        )) as AzureHandlerResponse;
      } else if (path === "me/verifier-profile") {
        response = (await verifierProfileHandler(makeAzureRequest())) as AzureHandlerResponse;
      } else {
        await route.continue();
        return;
      }

      await route.fulfill({
        status: response?.status ?? 200,
        headers: {
          "content-type": "application/json",
          ...(response?.headers ?? {}),
        },
        body: JSON.stringify(response?.jsonBody ?? {}),
      });
    } catch (err: unknown) {
      await route.fulfill({
        status: 500,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ok: false,
          error: { message: (err as Error)?.message || "Internal server error" },
        }),
      });
    }
  });
}
