"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";

type Offering = {
  id: string;
  displayName: string;
  description: string | null;
  unitPriceMinor: number;
  currency: string;
  slaHours: number | null;
  supportedCategoriesText: string;
  verifier: { organizationName: string };
};

type RequestedTicket = {
  id: string;
  status: string;
  paymentStatus: string;
  totalBeforeTaxMinor: number | null;
  quotedCurrency: string | null;
  quoteExpiresAt: string | null;
  createdAt: string;
  verifier: { organizationName: string };
  candidates: Array<{
    id: string;
    consentStatus: string;
    verificationStatus: string;
    financialStatus: string;
  }>;
};

type CandidateItem = {
  id: string;
  consentStatus: string;
  verificationStatus: string;
  financialStatus: string;
  outcomeReason: string | null;
  ticket: {
    id: string;
    paymentStatus: string;
    status: string;
    categoriesText: string;
    createdAt: string;
    verifier: { organizationName: string };
  };
};

type VerifierItem = {
  id: string;
  consentStatus: string;
  verificationStatus: string;
  financialStatus: string;
  outcomeReason: string | null;
  candidate: { identity: { displayName: string | null } };
  ticket: {
    id: string;
    paymentStatus: string;
    status: string;
    categoriesText: string;
    createdAt: string;
  };
};

type VerificationData = {
  persona: string | null;
  requested: RequestedTicket[];
  candidateItems: CandidateItem[];
  verifierItems: VerifierItem[];
};

const categories = [
  "identity",
  "address",
  "education",
  "employment",
  "certification",
  "work_authorization",
  "other",
] as const;

function formatMinor(amountMinor: number | null, currency: string | null): string {
  if (amountMinor === null || !currency) return "—";
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(
    amountMinor / 100,
  );
}

function categoriesLabel(value: string): string {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.map((item) => String(item).replaceAll("_", " ")).join(", ")
      : "Verification";
  } catch {
    return "Verification";
  }
}

export default function Verification() {
  const [offerings, setOfferings] = useState<Offering[]>([]);
  const [data, setData] = useState<VerificationData | null>(null);
  const [candidateId, setCandidateId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});

  const refresh = useCallback(async () => {
    setError("");
    try {
      const [nextData, nextOfferings] = await Promise.all([
        api<VerificationData>("verifications/me"),
        api<Offering[]>("verifications/offerings"),
      ]);
      setData(nextData);
      setOfferings(nextOfferings);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load verification workspace");
    }
  }, []);

  useEffect(() => {
    setCandidateId(new URLSearchParams(window.location.search).get("candidate") ?? "");
    void refresh();
  }, [refresh]);

  async function createTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!candidateId) return;
    const form = new FormData(event.currentTarget);
    setBusy("create");
    setError("");
    setMessage("");
    try {
      const ticket = await api<RequestedTicket>("verifications/tickets", {
        method: "POST",
        body: JSON.stringify({
          offeringId: String(form.get("offeringId") ?? ""),
          candidateIds: [candidateId],
          categories: [String(form.get("category") ?? "identity")],
        }),
      });
      setMessage(`Verification quote ${ticket.id} created. Review it below before checkout.`);
      setCandidateId("");
      window.history.replaceState({}, "", "/verification");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create verification request");
    } finally {
      setBusy(null);
    }
  }

  async function checkout(ticketId: string) {
    setBusy(ticketId);
    setError("");
    try {
      const result = await api<{ checkoutUrl: string }>(
        `verifications/tickets/${ticketId}/checkout`,
        {
          method: "POST",
        },
      );
      window.location.assign(result.checkoutUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start verification checkout");
      setBusy(null);
    }
  }

  async function consent(item: CandidateItem, accepted: boolean) {
    setBusy(item.id);
    setError("");
    setMessage("");
    try {
      await api(`verifications/tickets/${item.ticket.id}/candidates/${item.id}/consent`, {
        method: "POST",
        body: JSON.stringify({ accepted }),
      });
      setMessage(accepted ? "Verification consent recorded." : "Verification declined.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not record consent");
    } finally {
      setBusy(null);
    }
  }

  async function complete(item: VerifierItem, outcome: "approved" | "rejected") {
    const reason = rejectionReasons[item.id]?.trim();
    if (outcome === "rejected" && !reason) {
      setError("A rejection reason is required.");
      return;
    }
    setBusy(item.id);
    setError("");
    setMessage("");
    try {
      await api(`verifications/tickets/${item.ticket.id}/candidates/${item.id}/complete`, {
        method: "POST",
        body: JSON.stringify({ outcome, ...(reason ? { reason } : {}), claims: [] }),
      });
      setMessage(`Candidate verification marked ${outcome}.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not complete verification");
    } finally {
      setBusy(null);
    }
  }

  const activeOfferings = useMemo(
    () => offerings.filter((offering) => offering.unitPriceMinor >= 0),
    [offerings],
  );

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      <div>
        <h1 className="text-3xl sm:text-4xl font-bold">Background verification</h1>
        <p className="opacity-70 mt-2">
          Requests are ticket-scoped. Candidate access is consent-driven and verifier access ends
          when the ticket closes.
        </p>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          <span>{error}</span>
          {error.toLowerCase().includes("authentication") && (
            <Link className="btn btn-sm" href="/onboarding">
              Sign in
            </Link>
          )}
        </div>
      )}
      {message && (
        <div className="alert alert-success" role="status">
          <span>{message}</span>
        </div>
      )}

      {candidateId && data?.persona === "recruiter" && (
        <form className="card bg-base-200 border border-base-300" onSubmit={createTicket}>
          <div className="card-body grid md:grid-cols-2 gap-4">
            <h2 className="card-title md:col-span-2">Request candidate verification</h2>
            <label className="form-control">
              <span className="label-text">Verifier offering</span>
              <select name="offeringId" className="select select-bordered" required>
                <option value="">Choose an offering</option>
                {activeOfferings.map((offering) => (
                  <option key={offering.id} value={offering.id}>
                    {offering.verifier.organizationName} · {offering.displayName} ·{" "}
                    {formatMinor(offering.unitPriceMinor, offering.currency)}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-control">
              <span className="label-text">Category</span>
              <select name="category" className="select select-bordered" defaultValue="employment">
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </label>
            <div className="md:col-span-2 flex flex-wrap gap-2">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={busy === "create" || activeOfferings.length === 0}
              >
                {busy === "create" ? "Creating quote…" : "Create quote"}
              </button>
              <Link className="btn btn-ghost" href="/recruiter">
                Cancel
              </Link>
            </div>
            {activeOfferings.length === 0 && (
              <p className="text-sm opacity-70 md:col-span-2">
                No approved verifier offering is currently available.
              </p>
            )}
          </div>
        </form>
      )}

      {data?.requested.length ? (
        <section className="card bg-base-200 border border-base-300">
          <div className="card-body">
            <h2 className="card-title">Requests you created</h2>
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Verifier</th>
                    <th>Status</th>
                    <th>Candidates</th>
                    <th>Total</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.requested.map((ticket) => (
                    <tr key={ticket.id}>
                      <td>{ticket.verifier.organizationName}</td>
                      <td>
                        <div>{ticket.status}</div>
                        <div className="text-xs opacity-60">Payment: {ticket.paymentStatus}</div>
                      </td>
                      <td>{ticket.candidates.length}</td>
                      <td>{formatMinor(ticket.totalBeforeTaxMinor, ticket.quotedCurrency)}</td>
                      <td>
                        {["quote_ready", "payment_failed"].includes(ticket.status) && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busy === ticket.id}
                            onClick={() => void checkout(ticket.id)}
                          >
                            Pay with Dodo
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : null}

      {data?.candidateItems.length ? (
        <section className="card bg-base-200 border border-base-300">
          <div className="card-body">
            <h2 className="card-title">Your verification requests</h2>
            <div className="grid gap-3">
              {data.candidateItems.map((item) => (
                <article key={item.id} className="border border-base-300 rounded-box p-4">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">{item.ticket.verifier.organizationName}</h3>
                      <p className="text-sm">{categoriesLabel(item.ticket.categoriesText)}</p>
                      <p className="text-xs opacity-60">
                        Consent: {item.consentStatus} · Verification: {item.verificationStatus}
                      </p>
                    </div>
                    {item.ticket.paymentStatus === "paid" && item.consentStatus === "pending" && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={busy === item.id}
                          onClick={() => void consent(item, true)}
                        >
                          Consent
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={busy === item.id}
                          onClick={() => void consent(item, false)}
                        >
                          Decline
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {data?.verifierItems.length ? (
        <section className="card bg-base-200 border border-base-300">
          <div className="card-body">
            <h2 className="card-title">Verifier work queue</h2>
            <div className="grid gap-3">
              {data.verifierItems.map((item) => {
                const actionable =
                  item.ticket.paymentStatus === "paid" &&
                  item.consentStatus === "accepted" &&
                  item.verificationStatus === "pending";
                return (
                  <article key={item.id} className="border border-base-300 rounded-box p-4">
                    <div className="flex flex-col gap-3">
                      <div>
                        <h3 className="font-semibold">
                          {item.candidate.identity.displayName || "Candidate"}
                        </h3>
                        <p className="text-sm">{categoriesLabel(item.ticket.categoriesText)}</p>
                        <p className="text-xs opacity-60">
                          Consent: {item.consentStatus} · Verification: {item.verificationStatus}
                        </p>
                      </div>
                      {actionable && (
                        <>
                          <label className="form-control">
                            <span className="label-text">
                              Rejection reason (required only to reject)
                            </span>
                            <textarea
                              className="textarea textarea-bordered"
                              maxLength={2000}
                              value={rejectionReasons[item.id] ?? ""}
                              onChange={(event) =>
                                setRejectionReasons((current) => ({
                                  ...current,
                                  [item.id]: event.target.value,
                                }))
                              }
                            />
                          </label>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              className="btn btn-success btn-sm"
                              disabled={busy === item.id}
                              onClick={() => void complete(item, "approved")}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="btn btn-error btn-sm"
                              disabled={busy === item.id}
                              onClick={() => void complete(item, "rejected")}
                            >
                              Reject
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      ) : null}

      {data &&
        data.requested.length === 0 &&
        data.candidateItems.length === 0 &&
        data.verifierItems.length === 0 &&
        !candidateId && (
          <div className="alert">
            <span>No verification activity yet.</span>
          </div>
        )}

      <div className="alert alert-info">
        <span>
          Verifier disbursement remains capability-gated until the owner account has a documented
          Dodo Distribution recipient/send interface. The application does not invent an unsupported
          payout endpoint.
        </span>
      </div>
    </div>
  );
}
