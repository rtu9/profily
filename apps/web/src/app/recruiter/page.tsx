"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Stat } from "@/components/stat";
import { api } from "@/lib/api";
import { demoDb } from "@/lib/demo-db";

type Candidate = {
  id: string;
  name: string;
  title: string;
  location: string;
  skills: string;
  verified: boolean;
};

const demoMode = process.env.NEXT_PUBLIC_APP_MODE === "demo";

export default function Recruiter() {
  const [isProductionMode] = useState(
    () => typeof window !== "undefined" && window.location.search.includes("mode=production"),
  );
  const [isExplicitDemo] = useState(
    () => typeof window !== "undefined" && window.location.search.includes("mode=demo"),
  );
  const isDemo = isExplicitDemo || (demoMode && !isProductionMode);

  const [rows, setRows] = useState<Candidate[]>([]);
  const [q, setQ] = useState("");
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const searchVersion = useRef(0);
  const pendingSearch = useRef<AbortController | null>(null);

  const search = useCallback(async () => {
    const version = searchVersion.current + 1;
    searchVersion.current = version;
    pendingSearch.current?.abort();
    const controller = new AbortController();
    pendingSearch.current = controller;
    setLoading(true);
    setError("");
    try {
      if (isDemo) {
        const db = await demoDb();
        const result = await db.query<Candidate>("select * from candidate");
        const needle = q.toLowerCase();
        if (version === searchVersion.current) {
          setRows(
            result.rows.filter(
              (row) =>
                (!verified || row.verified) &&
                `${row.name} ${row.title} ${row.location} ${row.skills}`
                  .toLowerCase()
                  .includes(needle),
            ),
          );
        }
        return;
      }

      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (verified) params.set("verified", "true");
      const nextRows = await api<Candidate[]>(`recruiter/candidates?${params}`, {
        signal: controller.signal,
      });
      if (version === searchVersion.current) setRows(nextRows);
    } catch (cause) {
      if (cause instanceof Error && cause.name === "AbortError") return;
      if (version === searchVersion.current) {
        setError(cause instanceof Error ? cause.message : "Could not search candidates");
      }
    } finally {
      if (version === searchVersion.current) {
        pendingSearch.current = null;
        setLoading(false);
      }
    }
  }, [q, verified, isDemo]);

  useEffect(() => {
    const id = setTimeout(() => void search(), 250);
    return () => clearTimeout(id);
  }, [search]);

  async function hide(id: string) {
    searchVersion.current += 1;
    pendingSearch.current?.abort();
    pendingSearch.current = null;
    setError("");
    try {
      if (!isDemo) await api(`recruiter/candidates/${id}/hide`, { method: "POST" });
      setRows((current) => current.filter((candidate) => candidate.id !== id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not hide candidate");
    }
  }

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6">
      <h1 className="text-3xl sm:text-4xl font-bold">Recruiter search</h1>
      <p className="opacity-70 mb-6">Search only candidates who opted into recruiter discovery.</p>

      {error && (
        <div className="alert alert-error mb-4" role="alert">
          <span>{error}</span>
        </div>
      )}

      <div className="grid sm:grid-cols-3 gap-3 mb-6">
        <Stat title="Matching" value={String(rows.length)} />
        <Stat
          title="Verified"
          value={String(rows.filter((candidate) => candidate.verified).length)}
        />
        <Stat title="Mode" value={verified ? "Verified only" : "All eligible"} />
      </div>

      <div className="flex flex-col sm:flex-row gap-2 mb-3">
        <input
          className="input input-bordered grow"
          aria-label="Search candidates"
          placeholder="Role, skill, location…"
          value={q}
          onChange={(event) => setQ(event.target.value)}
        />
        <button type="button" className="btn" onClick={() => void search()}>
          Search
        </button>
      </div>

      <label className="label cursor-pointer justify-start gap-3 mb-5">
        <input
          type="checkbox"
          className="checkbox"
          checked={verified}
          onChange={(event) => setVerified(event.target.checked)}
        />
        <span>Current verification only</span>
      </label>

      {loading ? (
        <span className="loading loading-spinner" role="status" aria-label="Searching" />
      ) : (
        <div className="grid gap-3">
          {rows.map((candidate) => (
            <article key={candidate.id} className="card bg-base-200 border border-base-300">
              <div className="card-body sm:flex-row sm:items-center">
                <div className="grow">
                  <h2 className="card-title">
                    {candidate.name}
                    {candidate.verified && (
                      <span className="badge badge-success badge-sm">Verified</span>
                    )}
                  </h2>
                  <p>{[candidate.title, candidate.location].filter(Boolean).join(" · ")}</p>
                  <p className="text-sm opacity-70">{candidate.skills}</p>
                </div>
                <div className="card-actions">
                  {!isDemo && (
                    <Link
                      className="btn btn-primary btn-sm"
                      href={`/verification?candidate=${encodeURIComponent(candidate.id)}`}
                    >
                      Request verification
                    </Link>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void hide(candidate.id)}
                  >
                    Hide
                  </button>
                </div>
              </div>
            </article>
          ))}
          {rows.length === 0 && (
            <p className="text-center opacity-70 py-10">No matching candidates.</p>
          )}
        </div>
      )}
    </div>
  );
}
