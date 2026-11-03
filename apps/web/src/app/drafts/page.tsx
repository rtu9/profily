"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { SafeMarkdown } from "@/components/safe-markdown";
import { api } from "@/lib/api";

interface Contact {
  id: string;
  email: string;
  name: string | null;
  domain: string | null;
  evidenceExcerpt: string | null;
  evidenceUrl: string | null;
  sourceType: string | null;
  status: string;
}

interface Draft {
  id: string;
  contactId: string | null;
  subject: string;
  bodyText: string;
  status: string;
  createdAt: string;
  contact?: Contact | null;
}

interface OutreachRun {
  id: string;
  status: "queued" | "running" | "completed" | "failed";
  stage: string;
  errorMessage?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
}

interface Suppression {
  id: string;
  email: string | null;
  domain: string | null;
  reason: string;
  createdAt: string;
}

export default function DraftsPage() {
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [runs, setRuns] = useState<OutreachRun[]>([]);
  const [suppressions, setSuppressions] = useState<Suppression[]>([]);
  const [researching, setResearching] = useState(false);
  const [researchError, setResearchError] = useState<string | null>(null);
  const [lastRunId, setLastRunId] = useState<string | null>(null);

  // Suppression form
  const [suppressInput, setSuppressInput] = useState("");
  const [suppressReason, setSuppressReason] = useState("opt_out");
  const [suppressStatus, setSuppressStatus] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [draftsData, runsData, suppData] = await Promise.all([
        api<{ drafts: Draft[] }>("me/outreach/drafts"),
        api<{ runs: OutreachRun[] }>("me/outreach/runs"),
        api<{ suppressions: Suppression[] }>("me/outreach/suppressions"),
      ]);
      setDrafts(draftsData?.drafts || []);
      setRuns(runsData?.runs || []);
      setSuppressions(suppData?.suppressions || []);
      setUnauthenticated(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes("401") ||
        msg.includes("Authentication") ||
        msg.includes("unauthorized")
      ) {
        setUnauthenticated(true);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleRunResearch() {
    setResearching(true);
    setResearchError(null);
    try {
      const data = await api<{ runId: string }>("me/outreach/runs", {
        method: "POST",
      });
      setLastRunId(data?.runId || null);
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to start research";
      setResearchError(msg);
      await loadData();
    } finally {
      setResearching(false);
    }
  }

  async function handleRetry(runId: string) {
    setResearching(true);
    setResearchError(null);
    try {
      await api(`me/outreach/runs/${runId}/retry`, { method: "POST" });
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Retry failed";
      setResearchError(msg);
    } finally {
      setResearching(false);
    }
  }

  async function handleAddSuppression(e: React.FormEvent) {
    e.preventDefault();
    if (!suppressInput.trim()) return;

    try {
      const isEmail = suppressInput.includes("@");
      const payload = isEmail
        ? { email: suppressInput.trim(), reason: suppressReason }
        : { domain: suppressInput.trim(), reason: suppressReason };

      await api("me/outreach/suppressions", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      setSuppressStatus("Added to suppression list");
      setSuppressInput("");
      const suppData = await api<{ suppressions: Suppression[] }>("me/outreach/suppressions");
      if (suppData?.suppressions) {
        setSuppressions(suppData.suppressions);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error adding suppression";
      setSuppressStatus(`Failed: ${msg}`);
    }
  }

  if (loading) {
    return (
      <main className="container mx-auto px-4 py-8 max-w-5xl">
        <div className="flex justify-center items-center py-24">
          <span className="loading loading-spinner loading-lg text-primary" />
        </div>
      </main>
    );
  }

  if (unauthenticated) {
    return (
      <div className="max-w-xl mx-auto p-4 sm:p-8 text-center my-12">
        <div className="card bg-base-200 border border-base-300">
          <div className="card-body items-center gap-4 py-8">
            <div className="badge badge-warning badge-outline">Authentication Required</div>
            <h1 className="text-2xl font-bold text-base-content">Outreach Drafts & Research</h1>
            <p className="text-sm opacity-75 max-w-sm">
              Please sign in with your Google account to access your outreach drafts and research workspace.
            </p>
            <Link href="/onboarding" className="btn btn-primary btn-sm md:btn-md mt-2">
              Sign in on Onboarding
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const latestRun = runs[0] ?? null;

  return (
    <main className="container mx-auto px-4 py-8 max-w-5xl">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Outreach Drafts & Research</h1>
          <p className="text-base-content/70 mt-1">
            Traceable, individualized drafts grounded in verified public source evidence.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/workspace" className="btn btn-outline btn-sm">
            Edit Instructions
          </Link>
          <button
            onClick={handleRunResearch}
            disabled={researching}
            className="btn btn-primary btn-sm gap-2"
          >
            {researching && <span className="loading loading-spinner loading-xs" />}
            {researching ? "Researching..." : "Run Research"}
          </button>
        </div>
      </div>

      {/* Provider Failure / Alert */}
      {researchError && (
        <div role="alert" className="alert alert-error mb-6 shadow-sm">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="h-6 w-6 shrink-0 stroke-current"
            fill="none"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          <div className="flex-1 min-w-0">
            <h3 className="font-bold">Research Run Failed</h3>
            <div className="text-xs break-words">{researchError}</div>
          </div>
          {lastRunId && (
            <button
              onClick={() => handleRetry(lastRunId)}
              disabled={researching}
              className="btn btn-xs btn-outline"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Latest Run Progress Card */}
      {latestRun && (
        <div className="card bg-base-100 border border-base-300 shadow-sm mb-8">
          <div className="card-body p-4 md:p-6">
            <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm">Last Run Status:</span>
                <span
                  className={`badge badge-sm font-medium ${
                    latestRun.status === "completed"
                      ? "badge-success text-success-content"
                      : latestRun.status === "failed"
                        ? "badge-error text-error-content"
                        : "badge-primary"
                  }`}
                >
                  {latestRun.status.toUpperCase()}
                </span>
                <span className="text-xs text-base-content/60">Stage: {latestRun.stage}</span>
              </div>
              {latestRun.status === "failed" && (
                <button
                  onClick={() => handleRetry(latestRun.id)}
                  disabled={researching}
                  className="btn btn-xs btn-outline btn-error"
                >
                  Retry Run
                </button>
              )}
            </div>

            {/* Stepper */}
            <ul className="steps steps-horizontal w-full text-xs">
              <li className="step step-primary">Planning</li>
              <li
                className={`step ${
                  ["researching", "drafting", "validating", "completed"].includes(latestRun.stage)
                    ? "step-primary"
                    : ""
                }`}
              >
                Research
              </li>
              <li
                className={`step ${
                  ["drafting", "validating", "completed"].includes(latestRun.stage)
                    ? "step-primary"
                    : ""
                }`}
              >
                Drafting
              </li>
              <li
                className={`step ${
                  ["validating", "completed"].includes(latestRun.stage) ? "step-primary" : ""
                }`}
              >
                Validation
              </li>
              <li className={`step ${latestRun.stage === "completed" ? "step-primary" : ""}`}>
                Done
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* Drafts List Section */}
      <div className="mb-10">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold flex items-center gap-2">
            Generated Drafts
            <span className="badge badge-neutral badge-sm">{drafts.length}</span>
          </h2>
        </div>

        {drafts.length === 0 ? (
          <div className="card bg-base-100 border border-base-300 p-8 text-center">
            <p className="text-base-content/70">
              No outreach drafts generated yet. Configure your instructions in Workspace and launch a research run.
            </p>
            <div className="mt-4">
              <Link href="/workspace" className="btn btn-primary btn-sm">
                Open Workspace
              </Link>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {drafts.map((draft) => (
              <div
                key={draft.id}
                className="card bg-base-100 border border-base-300 shadow-sm overflow-hidden"
              >
                <div className="card-body p-5 md:p-6">
                  {/* Recipient Header */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-base-200">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-base">
                          {draft.contact?.name || "Target Contact"}
                        </span>
                        <span className="badge badge-outline text-xs">
                          {draft.contact?.email}
                        </span>
                        {draft.contact?.sourceType && (
                          <span
                            className={`badge badge-sm ${
                              draft.contact.sourceType === "first_party"
                                ? "badge-primary"
                                : draft.contact.sourceType === "ats_portal"
                                  ? "badge-secondary"
                                  : "badge-neutral"
                            }`}
                          >
                            {draft.contact.sourceType === "first_party"
                              ? "First Party Source"
                              : draft.contact.sourceType === "ats_portal"
                                ? "ATS Portal"
                                : "Third Party"}
                          </span>
                        )}
                      </div>
                      {draft.contact?.domain && (
                        <div className="text-xs text-base-content/60 mt-1">
                          Company Domain: {draft.contact.domain}
                        </div>
                      )}
                    </div>
                    <div>
                      <span className="badge badge-sm badge-info font-medium">
                        {draft.status.toUpperCase()}
                      </span>
                    </div>
                  </div>

                  {/* Verbatim Source Evidence Box */}
                  {draft.contact?.evidenceExcerpt && (
                    <div className="bg-base-200/50 rounded-lg p-3 my-2 border border-base-300 text-xs">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-semibold text-base-content/80 flex items-center gap-1">
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            className="h-3.5 w-3.5 text-primary"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="2"
                              d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
                            />
                          </svg>
                          Verbatim Source Evidence
                        </span>
                        {draft.contact.evidenceUrl && (
                          <a
                            href={draft.contact.evidenceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="link link-primary hover:underline flex items-center gap-1"
                          >
                            View Source
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              className="h-3 w-3"
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="2"
                                d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                              />
                            </svg>
                          </a>
                        )}
                      </div>
                      <blockquote className="italic text-base-content/80 border-l-2 border-primary/40 pl-2 mt-1">
                        "{draft.contact.evidenceExcerpt}"
                      </blockquote>
                    </div>
                  )}

                  {/* Individualized Draft Message */}
                  <div className="mt-3">
                    <div className="text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                      Subject
                    </div>
                    <div className="font-semibold text-sm mb-3 text-base-content">
                      {draft.subject}
                    </div>

                    <div className="text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                      Message Body
                    </div>
                    <div className="bg-base-100 rounded border border-base-200 p-4 text-sm whitespace-pre-wrap leading-relaxed font-sans">
                      <SafeMarkdown content={draft.bodyText} />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Suppression / Opt-Out Drawer */}
      <div className="card bg-base-100 border border-base-300 shadow-sm">
        <div className="card-body p-5 md:p-6">
          <h2 className="text-lg font-bold mb-1">Suppression & Opt-Out List</h2>
          <p className="text-xs text-base-content/70 mb-4">
            Emails or domains listed here are strictly excluded from research, contact validation, and automated draft generation.
          </p>

          <form onSubmit={handleAddSuppression} className="flex flex-col sm:flex-row gap-2 mb-4">
            <input
              type="text"
              placeholder="e.g. name@example.com or competitor.com"
              value={suppressInput}
              onChange={(e) => setSuppressInput(e.target.value)}
              className="input input-bordered input-sm flex-1"
            />
            <select
              value={suppressReason}
              onChange={(e) => setSuppressReason(e.target.value)}
              className="select select-bordered select-sm"
            >
              <option value="opt_out">Opt-out</option>
              <option value="bounced">Hard bounce</option>
              <option value="do_not_contact">Do not contact</option>
            </select>
            <button type="submit" className="btn btn-outline btn-sm">
              Add to Suppression
            </button>
          </form>

          {suppressStatus && (
            <div className="text-xs mb-2 text-primary">{suppressStatus}</div>
          )}

          {suppressions.length > 0 && (
            <div className="overflow-x-auto">
              <table className="table table-xs w-full">
                <thead>
                  <tr>
                    <th>Target</th>
                    <th>Reason</th>
                    <th>Added</th>
                  </tr>
                </thead>
                <tbody>
                  {suppressions.map((s) => (
                    <tr key={s.id}>
                      <td className="font-mono">{s.email || s.domain}</td>
                      <td>
                        <span className="badge badge-xs badge-neutral">{s.reason}</span>
                      </td>
                      <td className="text-xs text-base-content/60">
                        {new Date(s.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
