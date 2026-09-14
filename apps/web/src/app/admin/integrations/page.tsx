"use client";

import { type FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";

type DodoStatus = {
  configured: boolean;
  enabled: boolean;
  environment: "test_mode" | "live_mode" | null;
  status: string;
  lastValidatedAt?: string | null;
  lastValidationError?: string | null;
};

type VerificationDodoStatus = {
  collection: { status: string; evidenceReference: string | null; approvedAt: string | null };
  disbursement: {
    status: string;
    evidenceReference: string | null;
    approvedAt: string | null;
    publicApiAvailable: boolean;
  };
  dynamicProductId: string | null;
  minAmountMinor: number;
  maxAmountMinor: number | null;
};

export default function IntegrationsAdmin() {
  const [status, setStatus] = useState<DodoStatus | null>(null);
  const [verification, setVerification] = useState<VerificationDodoStatus | null>(null);
  const [message, setMessage] = useState("");

  async function refresh() {
    try {
      const [dodoStatus, verificationStatus] = await Promise.all([
        api<DodoStatus>("admin/integrations/dodo"),
        api<VerificationDodoStatus>("admin/integrations/dodo/verification"),
      ]);
      setStatus(dodoStatus);
      setVerification(verificationStatus);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load integration");
    }
  }

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function saveDodo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await api("admin/integrations/dodo", {
        method: "PUT",
        body: JSON.stringify({
          apiKey: String(form.get("apiKey")),
          webhookKey: String(form.get("webhookKey")),
          environment: String(form.get("environment")),
          enabled: true,
        }),
      });
      setMessage(
        "Dodo credentials saved encrypted at rest. Secret values are never returned by the API.",
      );
      event.currentTarget.reset();
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save Dodo credentials");
    }
  }

  async function saveVerification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await api("admin/integrations/dodo/verification", {
        method: "PUT",
        body: JSON.stringify({
          collectionApprovalConfirmed: form.get("collectionApprovalConfirmed") === "on",
          collectionApprovalEvidenceReference:
            String(form.get("collectionApprovalEvidenceReference") || "") || undefined,
          disbursementApprovalConfirmed: form.get("disbursementApprovalConfirmed") === "on",
          disbursementApprovalEvidenceReference:
            String(form.get("disbursementApprovalEvidenceReference") || "") || undefined,
          dynamicProductId: String(form.get("dynamicProductId") || "") || undefined,
          minAmountMinor: Number(form.get("minAmountMinor") || 0),
          maxAmountMinor: form.get("maxAmountMinor")
            ? Number(form.get("maxAmountMinor"))
            : undefined,
        }),
      });
      setMessage("BGV Dodo capability settings saved.");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save BGV settings");
    }
  }

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-6">
      <div>
        <h1 className="text-4xl font-bold">Dodo integration</h1>
        <p className="opacity-70">
          The owner configures one Dodo merchant account here. Candidate plans, recruiter plans, BGV
          checkout, and future Dodo-managed verifier disbursements all use this integration
          boundary.
        </p>
      </div>
      {message && (
        <div className="alert alert-info">
          <span>{message}</span>
        </div>
      )}

      <div className="card bg-base-200 border border-base-300">
        <div className="card-body">
          <h2 className="card-title">Merchant credentials</h2>
          <p className="text-sm opacity-70">
            Current state:{" "}
            {status?.configured ? `${status.status} · ${status.environment}` : "not configured"}
          </p>
          <form className="grid md:grid-cols-2 gap-4" onSubmit={saveDodo}>
            <label className="form-control">
              <span className="label-text">API key</span>
              <input
                required
                name="apiKey"
                type="password"
                autoComplete="new-password"
                className="input input-bordered"
              />
            </label>
            <label className="form-control">
              <span className="label-text">Webhook key</span>
              <input
                required
                name="webhookKey"
                type="password"
                autoComplete="new-password"
                className="input input-bordered"
              />
            </label>
            <label className="form-control">
              <span className="label-text">Mode</span>
              <select name="environment" className="select select-bordered">
                <option value="test_mode">Test</option>
                <option value="live_mode">Live</option>
              </select>
            </label>
            <div className="flex items-end">
              <button type="button" className="btn btn-primary">
                Save encrypted credentials
              </button>
            </div>
          </form>
        </div>
      </div>

      <div className="card bg-base-200 border border-base-300">
        <div className="card-body">
          <h2 className="card-title">Background verification capabilities</h2>
          <div className="alert alert-warning">
            <span>
              BGV collection and third-party verifier payout are separate Dodo capabilities. Record
              approval for each independently. Public Dodo documentation currently does not expose a
              merchant-initiated third-party disbursement API, so payout submission stays blocked
              until that Dodo interface is available to this merchant account.
            </span>
          </div>
          <div className="stats stats-vertical md:stats-horizontal shadow mt-3">
            <div className="stat">
              <div className="stat-title">BGV collection</div>
              <div className="stat-value text-xl">
                {verification?.collection.status ?? "unknown"}
              </div>
            </div>
            <div className="stat">
              <div className="stat-title">Verifier disbursement approval</div>
              <div className="stat-value text-xl">
                {verification?.disbursement.status ?? "unknown"}
              </div>
            </div>
            <div className="stat">
              <div className="stat-title">Public disbursement API</div>
              <div className="stat-value text-xl">
                {verification?.disbursement.publicApiAvailable ? "Available" : "Not documented"}
              </div>
            </div>
          </div>
          <form className="grid md:grid-cols-2 gap-4 mt-3" onSubmit={saveVerification}>
            <label className="label cursor-pointer justify-start gap-3 md:col-span-2">
              <input
                name="collectionApprovalConfirmed"
                type="checkbox"
                className="checkbox"
                defaultChecked={verification?.collection.status === "approved"}
              />
              <span className="label-text">Dodo approved charging requesters for BGV services</span>
            </label>
            <label className="form-control md:col-span-2">
              <span className="label-text">BGV collection approval reference</span>
              <input
                name="collectionApprovalEvidenceReference"
                defaultValue={verification?.collection.evidenceReference ?? ""}
                className="input input-bordered"
              />
            </label>
            <label className="form-control">
              <span className="label-text">Dodo dynamic-pricing one-time product ID</span>
              <input
                name="dynamicProductId"
                defaultValue={verification?.dynamicProductId ?? ""}
                className="input input-bordered"
                placeholder="pdt_…"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="form-control">
                <span className="label-text">Min amount (minor unit)</span>
                <input
                  name="minAmountMinor"
                  type="number"
                  min="0"
                  defaultValue={verification?.minAmountMinor ?? 0}
                  className="input input-bordered"
                />
              </label>
              <label className="form-control">
                <span className="label-text">Max amount</span>
                <input
                  name="maxAmountMinor"
                  type="number"
                  min="1"
                  defaultValue={verification?.maxAmountMinor ?? undefined}
                  className="input input-bordered"
                />
              </label>
            </div>
            <label className="label cursor-pointer justify-start gap-3 md:col-span-2">
              <input
                name="disbursementApprovalConfirmed"
                type="checkbox"
                className="checkbox"
                defaultChecked={verification?.disbursement.status === "approved"}
              />
              <span className="label-text">
                Dodo approved payouts/disbursements to registered BGV providers
              </span>
            </label>
            <label className="form-control md:col-span-2">
              <span className="label-text">
                Verifier disbursement approval / API access reference
              </span>
              <input
                name="disbursementApprovalEvidenceReference"
                defaultValue={verification?.disbursement.evidenceReference ?? ""}
                className="input input-bordered"
              />
            </label>
            <div className="md:col-span-2">
              <button type="button" className="btn btn-primary">
                Save BGV capability settings
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
