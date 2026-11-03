import type { WebSource } from "@app/domain";
import { assertSafeHttpsUrl } from "./url-safety";

export interface WebSearchQuery {
  query: string;
  maxResults?: number;
}

export interface WebSearchPort {
  search(input: WebSearchQuery): Promise<WebSource[]>;
}

export class NoSearchProviderConfiguredError extends Error {
  constructor(message = "No search provider configured in runtime environment") {
    super(message);
    this.name = "NoSearchProviderConfiguredError";
  }
}

/**
 * Production web search adapter using configured search API (e.g. Tavily).
 * Strictly requires configured credentials; fails closed with explicit error.
 */
export class TavilySearchClient implements WebSearchPort {
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(config: { apiKey: string; baseUrl?: string }) {
    if (!config.apiKey || !config.apiKey.trim()) {
      throw new NoSearchProviderConfiguredError("Tavily API key is missing or blank");
    }
    this.apiKey = config.apiKey.trim();
    this.baseUrl = config.baseUrl ?? "https://api.tavily.com";
  }

  async search(input: WebSearchQuery): Promise<WebSource[]> {
    const maxResults = input.maxResults ?? 5;
    const searchUrl = `${this.baseUrl}/search`;
    await assertSafeHttpsUrl(searchUrl);

    const response = await fetch(searchUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        api_key: this.apiKey,
        query: input.query,
        max_results: maxResults,
        include_raw_content: true,
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      throw new Error(`Search provider returned HTTP ${response.status}: ${errText.slice(0, 200)}`);
    }

    const json = (await response.json()) as {
      results?: Array<{
        title?: string;
        url?: string;
        content?: string;
        raw_content?: string;
        published_date?: string;
      }>;
    };

    if (!json || !Array.isArray(json.results)) {
      return [];
    }

    const sources: WebSource[] = [];
    let idx = 1;
    for (const r of json.results) {
      if (r.url && r.url.startsWith("https://")) {
        const id = `R${String(idx).padStart(3, "0")}`;
        sources.push({
          id,
          title: r.title || "Web Search Result",
          url: r.url,
          content: [r.content || "", r.raw_content || ""].join("\n").slice(0, 15000),
          snippet: r.content?.slice(0, 300),
          publishedDate: r.published_date,
        });
        idx++;
      }
    }

    return sources;
  }
}

/**
 * Deterministic search adapter for automated test suites and CI.
 * Returns reproducible fixture sources on non-routable domains (.example, .test).
 */
export class DeterministicFixtureSearchAdapter implements WebSearchPort {
  private readonly fixtures: WebSource[];

  constructor(fixtures: WebSource[] = []) {
    this.fixtures = fixtures;
  }

  async search(input: WebSearchQuery): Promise<WebSource[]> {
    const max = input.maxResults ?? 5;
    const queryTokens = input.query.toLowerCase().split(/\s+/).filter(Boolean);

    if (this.fixtures.length === 0) {
      return [];
    }

    const matches = this.fixtures.filter((f) => {
      const text = `${f.title} ${f.content} ${f.snippet || ""}`.toLowerCase();
      return queryTokens.some((tok) => text.includes(tok));
    });

    const results = matches.length > 0 ? matches : this.fixtures;
    return results.slice(0, max);
  }
}
