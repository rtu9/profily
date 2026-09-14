"use client";
import { useEffect, useMemo, useState } from "react";
import { Stat } from "@/components/stat";
import { demoDb } from "@/lib/demo-db";

type C = {
  id: string;
  name: string;
  title: string;
  location: string;
  skills: string;
  verified: boolean;
  last_contacted: string | null;
};
export default function Recruiter() {
  const [rows, setRows] = useState<C[]>([]);
  const [q, setQ] = useState("");
  const [verified, setVerified] = useState(false);
  useEffect(() => {
    demoDb()
      .then((db) => db.query<C>("select * from candidate"))
      .then((r) => setRows(r.rows));
  }, []);
  const found = useMemo(
    () =>
      rows.filter(
        (r) =>
          (!verified || r.verified) &&
          `${r.name} ${r.title} ${r.location} ${r.skills}`.toLowerCase().includes(q.toLowerCase()),
      ),
    [rows, q, verified],
  );
  return (
    <div className="max-w-6xl mx-auto p-6">
      <h1 className="text-4xl font-bold">Recruiter search</h1>
      <p className="opacity-70 mb-6">
        Structured eligibility first; fuzzy keyword relevance only ranks the eligible set.
      </p>
      <div className="grid md:grid-cols-3 gap-3 mb-6">
        <Stat title="Candidates" value={String(rows.length)} />
        <Stat title="Matching" value={String(found.length)} />
        <Stat title="Verified in results" value={String(found.filter((x) => x.verified).length)} />
      </div>
      <div className="join w-full mb-3">
        <input
          className="input input-bordered join-item grow"
          placeholder="Role, skill, location…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button type="button" className="btn join-item">
          Search
        </button>
      </div>
      <label className="label cursor-pointer justify-start gap-3 mb-5">
        <input
          type="checkbox"
          className="checkbox"
          checked={verified}
          onChange={(e) => setVerified(e.target.checked)}
        />
        <span>Current verification only</span>
      </label>
      <div className="grid gap-3">
        {found.map((c) => (
          <div key={c.id} className="card bg-base-200 border border-base-300">
            <div className="card-body md:flex-row md:items-center">
              <div className="grow">
                <h2 className="card-title">
                  {c.name}
                  {c.verified && <span className="badge badge-success badge-sm">Verified</span>}
                </h2>
                <p>
                  {c.title} · {c.location}
                </p>
                <p className="text-sm opacity-70">{c.skills}</p>
              </div>
              <div className="card-actions">
                <button type="button" className="btn btn-primary btn-sm">
                  Select
                </button>
                <button type="button" className="btn btn-ghost btn-sm">
                  Hide
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
