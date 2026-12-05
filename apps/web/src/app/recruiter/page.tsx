"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Stat } from "@/components/stat";
import { api } from "@/lib/api";

type Candidate = {
  id: string;
  name: string;
  title: string;
  location: string;
  skills: string;
  verified: boolean;
};

export default function Recruiter() {
  const [rows, setRows] = useState<Candidate[]>([]);
  const [q, setQ] = useState("");
  const [location, setLocation] = useState("");
  const [skill, setSkill] = useState("");
  const [workCountry, setWorkCountry] = useState("");
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const searchVersion = useRef(0);
  const pendingSearch = useRef<AbortController | null>(null);
  const initialSearchScheduled = useRef(false);

  const search = useCallback(async () => {
    const version = searchVersion.current + 1;
    searchVersion.current = version;
    pendingSearch.current?.abort();
    const controller = new AbortController();
    pendingSearch.current = controller;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (verified) params.set("verified", "true");
      if (location.trim()) params.set("location", location.trim());
      if (skill.trim()) params.set("skill", skill.trim());
      if (workCountry.trim()) params.set("workCountry", workCountry.trim());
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
  }, [q, verified, location, skill, workCountry]);

  useEffect(() => {
    if (initialSearchScheduled.current) return;
    initialSearchScheduled.current = true;
    const id = setTimeout(() => void search(), 250);
    return () => clearTimeout(id);
  }, [search]);

  async function hide(id: string) {
    searchVersion.current += 1;
    pendingSearch.current?.abort();
    pendingSearch.current = null;
    setError("");
    try {
      await api(`recruiter/candidates/${id}/hide`, { method: "POST" });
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

      <div className="grid gap-3 sm:grid-cols-3 mb-4">
        <label className="form-control">
          <span className="label-text">Location</span>
          <input className="input input-bordered w-full" value={location} maxLength={120}
            onChange={(event) => setLocation(event.target.value)} />
        </label>
        <label className="form-control">
          <span className="label-text">Skill</span>
          <input className="input input-bordered w-full" value={skill} maxLength={120}
            onChange={(event) => setSkill(event.target.value)} />
        </label>
        <label className="form-control">
          <span className="label-text">Work authorization country code</span>
          <input className="input input-bordered w-full" value={workCountry} maxLength={2}
            placeholder="IN" onChange={(event) => setWorkCountry(event.target.value)} />
        </label>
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
