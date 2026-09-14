"use client";
import { useEffect, useState } from "react";
import { Stat } from "@/components/stat";
import { demoDb } from "@/lib/demo-db";

type AppRow = { id: string; company: string; title: string; status: string; applied_at: string };
export default function Candidate() {
  const [apps, setApps] = useState<AppRow[]>([]);
  useEffect(() => {
    demoDb()
      .then((db) => db.query<AppRow>("select * from application order by applied_at desc"))
      .then((r) => setApps(r.rows));
  }, []);
  return (
    <div className="max-w-6xl mx-auto p-6">
      <div className="flex justify-between gap-4 items-start mb-6">
        <div>
          <h1 className="text-4xl font-bold">Candidate dashboard</h1>
          <p className="opacity-70">Demo data; production uses your authenticated profile.</p>
        </div>
        <div className="badge badge-success">Discoverable</div>
      </div>
      <div className="grid md:grid-cols-3 gap-3">
        <Stat title="Plan" value="Free" desc="Shared fairness queue" />
        <Stat title="Profile" value="82%" desc="Complete structured fields" />
        <Stat title="Current attestations" value="3" desc="Verified claims only" />
      </div>
      <div className="card bg-base-200 mt-6">
        <div className="card-body">
          <h2 className="card-title">Automation controls</h2>
          <div className="form-control">
            <label className="label cursor-pointer justify-start gap-4">
              <input type="checkbox" className="toggle toggle-primary" />
              <span className="label-text">Auto-apply enabled</span>
            </label>
          </div>
          <p className="text-sm opacity-70">
            Discoverability and auto-apply are independent. Excluded companies and roles are always
            applied before queue creation.
          </p>
        </div>
      </div>
      <div className="overflow-x-auto mt-6">
        <table className="table table-zebra">
          <thead>
            <tr>
              <th>Company</th>
              <th>Role</th>
              <th>Status</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            {apps.map((a) => (
              <tr key={a.id}>
                <td>{a.company}</td>
                <td>{a.title}</td>
                <td>
                  <span className="badge badge-outline">{a.status}</span>
                </td>
                <td>{a.applied_at}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
