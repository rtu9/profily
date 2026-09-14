"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";

type Payable = {
  id: string;
  ticketId: string;
  candidateId: string;
  verificationStatus: string;
  verifierPayableMinor: number | null;
  verifierPayableEarnedAt: string | null;
  ticket: { verifierId: string; quotedCurrency: string | null; paymentStatus: string };
};

type Adjustment = {
  id: string;
  verifierId: string;
  currency: string;
  amountMinor: number;
  reason: string;
};
type Payout = {
  id: string;
  verifierId: string;
  currency: string;
  amountMinor: number;
  status: string;
  provider: string;
  providerStatus: string;
  providerPayoutId: string | null;
  requestedAt: string | null;
  settledAt: string | null;
  createdAt: string;
};

type Data = { items: Payable[]; adjustments: Adjustment[]; payouts: Payout[] };

export default function PayoutsAdmin() {
  const [data, setData] = useState<Data>({ items: [], adjustments: [], payouts: [] });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function refresh() {
    try {
      setData(await api<Data>("admin/verifier-payouts/payables"));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not load payables");
    }
  }

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const selectedItems = useMemo(
    () => data.items.filter((ticket) => selected.has(ticket.id)),
    [data.items, selected],
  );
  const selectionValid =
    selectedItems.length > 0 &&
    new Set(selectedItems.map((ticket) => ticket.ticket.verifierId)).size === 1 &&
    new Set(selectedItems.map((ticket) => ticket.ticket.quotedCurrency)).size === 1;

  function toggle(ticketId: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(ticketId)) next.delete(ticketId);
      else next.add(ticketId);
      return next;
    });
  }

  async function createBatch() {
    setError("");
    setMessage("");
    if (!selectionValid) {
      setError("Select one or more payable candidate outcomes for the same verifier and currency.");
      return;
    }
    const verifierId = selectedItems[0]?.ticket.verifierId;
    if (!verifierId) return;
    try {
      await api("admin/verifier-payouts", {
        method: "POST",
        body: JSON.stringify({
          verifierId,
          ticketCandidateIds: selectedItems.map((ticket) => ticket.id),
        }),
      });
      setSelected(new Set());
      setMessage(
        "Dodo payout batch created. Submit it only after the verifier has an approved Dodo recipient reference and the Dodo disbursement capability is available.",
      );
      await refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not create payout batch");
    }
  }

  async function submitPayout(payoutId: string) {
    setError("");
    setMessage("");
    try {
      const result = await api<Payout>(
        `admin/verifier-payouts/${encodeURIComponent(payoutId)}/submit`,
        { method: "POST" },
      );
      setMessage(
        result.providerStatus === "api_unavailable"
          ? "The batch is ready, but Dodo's third-party disbursement API is not publicly available in the current adapter."
          : `Payout submitted to Dodo: ${result.providerStatus}`,
      );
      await refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not submit payout");
    }
  }

  async function cancelPayout(payoutId: string) {
    setError("");
    setMessage("");
    try {
      await api(`admin/verifier-payouts/${encodeURIComponent(payoutId)}`, { method: "DELETE" });
      setMessage("Payout draft cancelled and its ticket payables returned to the available pool.");
      await refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not cancel payout");
    }
  }

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <div>
        <h1 className="text-4xl font-bold">Verifier payouts</h1>
        <p className="opacity-70">
          BGV earnings are accumulated as immutable payables and grouped into Dodo-only payout
          batches. The platform does not silently fall back to a bank transfer or another payment
          processor.
        </p>
      </div>
      {error && (
        <div className="alert alert-error">
          <span>{error}</span>
        </div>
      )}
      {message && (
        <div className="alert alert-info">
          <span>{message}</span>
        </div>
      )}
      <div className="alert alert-warning">
        <span>
          Dodo currently documents merchant settlement payouts but not a public merchant-initiated
          third-party disbursement API. Batches can be prepared now; submission remains
          capability-gated until Dodo exposes/approves the required verifier payout interface.
        </span>
      </div>

      <div className="stats shadow">
        <div className="stat">
          <div className="stat-title">Payable candidate outcomes</div>
          <div className="stat-value">{data.items.length}</div>
        </div>
        <div className="stat">
          <div className="stat-title">Open adjustments</div>
          <div className="stat-value">{data.adjustments.length}</div>
        </div>
        <div className="stat">
          <div className="stat-title">Payout batches</div>
          <div className="stat-value">{data.payouts.length}</div>
        </div>
      </div>

      <div className="card bg-base-200 border border-base-300">
        <div className="card-body">
          <div className="flex flex-wrap justify-between gap-3 items-center">
            <h2 className="card-title">Available payables</h2>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!selectionValid}
              onClick={() => void createBatch()}
            >
              Create Dodo payout batch ({selectedItems.length})
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th />
                  <th>Ticket / candidate</th>
                  <th>Verifier</th>
                  <th>Outcome</th>
                  <th>Amount</th>
                  <th>Earned</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((ticket) => (
                  <tr key={ticket.id}>
                    <td>
                      <input
                        aria-label={`Select candidate payable ${ticket.id}`}
                        type="checkbox"
                        className="checkbox"
                        checked={selected.has(ticket.id)}
                        onChange={() => toggle(ticket.id)}
                      />
                    </td>
                    <td>
                      <div className="font-mono text-xs">{ticket.ticketId}</div>
                      <div className="font-mono text-xs opacity-60">{ticket.candidateId}</div>
                    </td>
                    <td className="font-mono text-xs">{ticket.ticket.verifierId}</td>
                    <td>{ticket.verificationStatus}</td>
                    <td>
                      {ticket.verifierPayableMinor ?? 0} {ticket.ticket.quotedCurrency ?? ""}
                    </td>
                    <td>
                      {ticket.verifierPayableEarnedAt
                        ? new Date(ticket.verifierPayableEarnedAt).toLocaleString()
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="card bg-base-200 border border-base-300">
        <div className="card-body">
          <h2 className="card-title">Dodo payout batches</h2>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Batch</th>
                  <th>Verifier</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Dodo status</th>
                  <th>Dodo payout ID</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.payouts.map((payout) => (
                  <tr key={payout.id}>
                    <td className="font-mono text-xs">{payout.id}</td>
                    <td className="font-mono text-xs">{payout.verifierId}</td>
                    <td>
                      {payout.amountMinor} {payout.currency}
                    </td>
                    <td>{payout.status}</td>
                    <td>{payout.providerStatus}</td>
                    <td className="font-mono text-xs">{payout.providerPayoutId ?? "—"}</td>
                    <td>
                      <div className="join">
                        <button
                          type="button"
                          className="btn btn-sm join-item"
                          disabled={!new Set(["draft", "blocked", "failed"]).has(payout.status)}
                          onClick={() => void submitPayout(payout.id)}
                        >
                          Submit
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm join-item"
                          disabled={
                            !new Set(["draft", "blocked", "failed"]).has(payout.status) ||
                            Boolean(payout.providerPayoutId)
                          }
                          onClick={() => void cancelPayout(payout.id)}
                        >
                          Cancel
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
