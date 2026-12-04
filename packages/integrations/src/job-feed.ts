import { z } from "zod";

const HttpsApplicationUrl = z.url().refine((value) => {
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password;
});

const FreeHireJobSchema = z.object({
  public_slug: z.string().min(1),
  source: z.string().optional(),
  external_id: z.string().nullable().optional(),
  url: HttpsApplicationUrl,
  title: z.string().min(1),
  company: z.string().min(1),
  company_slug: z.string().optional(),
  location: z.string().nullable().optional(),
  description: z.string().optional().default(""),
  countries: z.array(z.string()).optional().default([]),
  regions: z.array(z.string()).optional().default([]),
  work_mode: z.string().nullable().optional(),
  skills: z.array(z.string()).optional().default([]),
  posted_at: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
  closed_at: z.string().nullable().optional(),
  enrichment: z.record(z.string(), z.unknown()).nullable().optional(),
});

const FreeHireCollectionSchema = z.object({
  data: z.array(FreeHireJobSchema),
  meta: z.object({
    total: z.number().int().nonnegative(),
    limit: z.number().int().positive(),
    offset: z.number().int().nonnegative(),
    ignored_params: z.array(z.string()).optional(),
  }),
});

const FreeHireApplyFormSchema = z.object({
  data: z.object({
    provider: z.string().optional(),
    basics: z.array(z.string()).optional().default([]),
    questions: z
      .array(
        z.object({
          text: z.string(),
          required: z.boolean().optional().default(false),
        }),
      )
      .optional()
      .default([]),
  }),
});

export type JobFeedQuery = {
  q?: string;
  countries?: string[];
  regions?: string[];
  workMode?: string;
  skills?: string[];
  seniority?: string;
  employmentType?: string;
  visaSponsorship?: boolean;
  offset?: number;
  limit?: number;
};

export type NormalizedFeedJob = {
  provider: string;
  providerJobId: string;
  source: string | null;
  sourceJobId: string | null;
  canonicalUrl: string;
  applicationUrl: string;
  title: string;
  company: string;
  companySlug: string | null;
  locationText: string | null;
  descriptionText: string;
  countries: string[];
  regions: string[];
  workMode: string | null;
  skills: string[];
  publishedAt: string | null;
  updatedAt: string | null;
  closedAt: string | null;
  enrichment: Record<string, unknown> | null;
};

export type JobFeedPage = {
  jobs: NormalizedFeedJob[];
  total: number;
  limit: number;
  offset: number;
  ignoredParams: string[];
};

export type CapturedApplicationForm = {
  provider: string | null;
  basics: string[];
  questions: Array<{ text: string; required: boolean }>;
};

export interface JobFeedProvider {
  readonly id: string;
  search(query: JobFeedQuery): Promise<JobFeedPage>;
  getCapturedApplicationForm(providerJobId: string): Promise<CapturedApplicationForm | null>;
}

export class FreeHireJobFeedProvider implements JobFeedProvider {
  readonly id = "freehire";
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  private async request(
    url: string | URL,
    allowMissing: boolean,
    operation: string,
  ): Promise<unknown> {
    const response = await fetch(url, {
      headers: { accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (allowMissing && response.status === 404) {
      await response.body?.cancel();
      return undefined;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`job_feed_${operation}_http_${response.status}`);
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error("job_feed_response_empty");
    try {
      const parts: Buffer[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 4 * 1024 * 1024) throw new Error("job_feed_response_too_large");
        parts.push(Buffer.from(value));
      }
      try {
        return JSON.parse(Buffer.concat(parts).toString("utf8")) as unknown;
      } catch {
        throw new Error("job_feed_response_invalid");
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }

  constructor(
    baseUrl = process.env.JOB_FEED_BASE_URL?.trim() ?? "",
    timeoutMs = Number(process.env.JOB_FEED_TIMEOUT_MS),
  ) {
    if (!baseUrl) throw new Error("JOB_FEED_BASE_URL_required");
    const url = new URL(baseUrl);
    const localFixture =
      process.env.APP_MODE === "test" &&
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (
      (url.protocol !== "https:" && !localFixture) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw new Error("JOB_FEED_BASE_URL_invalid");
    this.baseUrl = url.href.replace(/\/+$/, "");
    this.timeoutMs = z.number().int().min(100).max(120_000).parse(timeoutMs);
  }

  async search(query: JobFeedQuery): Promise<JobFeedPage> {
    const url = new URL(`${this.baseUrl}/agent/jobs/search`);
    if (query.q) url.searchParams.set("q", query.q);
    if (query.countries?.length) url.searchParams.set("countries", query.countries.join(","));
    if (query.regions?.length) url.searchParams.set("regions", query.regions.join(","));
    if (query.workMode) url.searchParams.set("work_mode", query.workMode);
    if (query.skills?.length) url.searchParams.set("skills", query.skills.join(","));
    if (query.seniority) url.searchParams.set("seniority", query.seniority);
    if (query.employmentType) url.searchParams.set("employment_type", query.employmentType);
    if (query.visaSponsorship !== undefined)
      url.searchParams.set("visa_sponsorship", String(query.visaSponsorship));
    url.searchParams.set("description_format", "markdown");
    if (query.limit !== undefined)
      url.searchParams.set("limit", String(z.number().int().min(1).max(100).parse(query.limit)));
    if (query.offset !== undefined)
      url.searchParams.set("offset", String(z.number().int().min(0).max(9999).parse(query.offset)));

    const payload = FreeHireCollectionSchema.parse(await this.request(url, false, "search"));
    return {
      jobs: payload.data.map((job) => ({
        provider: this.id,
        providerJobId: job.public_slug,
        source: job.source ?? null,
        sourceJobId: job.external_id ?? null,
        canonicalUrl: job.url,
        applicationUrl: job.url,
        title: job.title,
        company: job.company,
        companySlug: job.company_slug ?? null,
        locationText: job.location ?? null,
        descriptionText: job.description,
        countries: job.countries,
        regions: job.regions,
        workMode: job.work_mode ?? null,
        skills: job.skills,
        publishedAt: job.posted_at ?? null,
        updatedAt: job.updated_at ?? job.created_at ?? null,
        closedAt: job.closed_at ?? null,
        enrichment: job.enrichment ?? null,
      })),
      total: payload.meta.total,
      limit: payload.meta.limit,
      offset: payload.meta.offset,
      ignoredParams: payload.meta.ignored_params ?? [],
    };
  }

  async getCapturedApplicationForm(providerJobId: string): Promise<CapturedApplicationForm | null> {
    const id = z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,256}$/)
      .parse(providerJobId);
    const result = await this.request(`${this.baseUrl}/jobs/${id}/apply-form`, true, "apply_form");
    if (result === undefined) return null;
    const payload = FreeHireApplyFormSchema.parse(result);
    return {
      provider: payload.data.provider ?? null,
      basics: payload.data.basics,
      questions: payload.data.questions,
    };
  }
}
