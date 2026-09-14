"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";

type Identity = {
  id: string;
  displayEmail: string;
  displayName: string | null;
  status: string;
  createdAt: string;
};

type Recruiter = {
  id: string;
  organizationName: string | null;
  organizationDomain: string | null;
  approvalStatus: string;
  approvalNotes: string | null;
  identity: Identity;
};

type Verifier = {
  id: string;
  organizationName: string;
  approvalStatus: string;
  payoutRecipientStatus: string;
  identity: Identity;
};

type ModerationData = { recruiters: Recruiter[]; verifiers: Verifier[] };
type Approval = "pending" | "approved" | "suspended" | "rejected";

export default function ModerationAdmin() {
  const [data, setData] = useState<ModerationData>({ recruiters: [], verifiers: [] });
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setData(await api<ModerationData>("admin/moderation"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load moderation queue");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function update(kind: "recruiters" | "verifiers", id: string, status: Approval) {
    setBusy(id);
    setError("");
    setMessage("");
    try {
      await api(`admin/moderation/${kind}/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setMessage(`${kind === "recruiters" ? "Recruiter" : "Verifier"} status updated.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update approval status");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      <div>
        <h1 className="text-3xl sm:text-4xl font-bold">Moderation and approvals</h1>
        <p className="opacity-70">
          Recruiter candidate access and verifier work are blocked until the corresponding account
          is approved.
        </p>
      </div>
      {error && (
        <div className="alert alert-error" role="alert">
          <span>{error}</span>
        </div>
      )}
      {message && (
        <div className="alert alert-success" role="status">
          <span>{message}</span>
        </div>
      )}

      <section className="card bg-base-200 border border-base-300">
        <div className="card-body">
          <h2 className="card-title">Recruiters</h2>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Organization</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.recruiters.map((recruiter) => (
                  <tr key={recruiter.id}>
                    <td>
                      <div>{recruiter.identity.displayName || recruiter.identity.displayEmail}</div>
                      <div className="text-xs opacity-60">{recruiter.identity.displayEmail}</div>
                    </td>
                    <td>{recruiter.organizationName || recruiter.organizationDomain || "—"}</td>
                    <td>{recruiter.approvalStatus}</td>
                    <td>
                      <select
                        className="select select-bordered select-sm"
                        aria-label={`Recruiter status for ${recruiter.identity.displayEmail}`}
                        value={recruiter.approvalStatus}
                        disabled={busy === recruiter.id}
                        onChange={(event) =>
                          void update("recruiters", recruiter.id, event.target.value as Approval)
                        }
                      >
                        <option value="pending">Pending</option>
                        <option value="approved">Approved</option>
                        <option value="suspended">Suspended</option>
                        <option value="rejected">Rejected</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="card bg-base-200 border border-base-300">
        <div className="card-body">
          <h2 className="card-title">Verifiers</h2>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Organization</th>
                  <th>Status</th>
                  <th>Payout recipient</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.verifiers.map((verifier) => (
                  <tr key={verifier.id}>
                    <td>
                      <div>{verifier.identity.displayName || verifier.identity.displayEmail}</div>
                      <div className="text-xs opacity-60">{verifier.identity.displayEmail}</div>
                    </td>
                    <td>{verifier.organizationName}</td>
                    <td>{verifier.approvalStatus}</td>
                    <td>{verifier.payoutRecipientStatus}</td>
                    <td>
                      <select
                        className="select select-bordered select-sm"
                        aria-label={`Verifier status for ${verifier.identity.displayEmail}`}
                        value={verifier.approvalStatus}
                        disabled={busy === verifier.id}
                        onChange={(event) =>
                          void update("verifiers", verifier.id, event.target.value as Approval)
                        }
                      >
                        <option value="pending">Pending</option>
                        <option value="approved">Approved</option>
                        <option value="suspended">Suspended</option>
                        <option value="rejected">Rejected</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
