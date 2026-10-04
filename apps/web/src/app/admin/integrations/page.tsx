"use client";

import { type FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";

type RazorpayStatus = {
  configured: boolean;
  enabled: boolean;
  status: string;
  lastValidatedAt?: string | null;
  lastValidationError?: string | null;
};

type RazorpayXStatus = RazorpayStatus;

type VerificationRazorpayStatus = {
  collection: { status: string; evidenceReference: string | null; approvedAt: string | null };
  disbursement: {
    status: string;
    evidenceReference: string | null;
    approvedAt: string | null;
  };
  minAmountMinor: number;
  maxAmountMinor: number | null;
};

export default function IntegrationsAdmin() {
  const [status, setStatus] = useState<RazorpayStatus | null>(null);
  const [razorpayXStatus, setRazorpayXStatus] = useState<RazorpayXStatus | null>(null);
  const [verification, setVerification] = useState<VerificationRazorpayStatus | null>(null);
  const [message, setMessage] = useState("");

  async function refresh() {
    try {
      const razorpayStatus = await api<RazorpayStatus>("admin/integrations/razorpay");
      const razorpayXStatusValue = await api<RazorpayXStatus>("admin/integrations/razorpayx");
      const verificationStatus = await api<VerificationRazorpayStatus>(
        "admin/integrations/razorpay/verification",
      );
      setStatus(razorpayStatus);
      setRazorpayXStatus(razorpayXStatusValue);
      setVerification(verificationStatus);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load integration");
    }
  }

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function saveRazorpay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await api("admin/integrations/razorpay", {
        method: "PUT",
        body: JSON.stringify({
          keyId: String(form.get("keyId")),
          keySecret: String(form.get("keySecret")),
          webhookSecret: String(form.get("webhookSecret")),
          enabled: true,
        }),
      });
      setMessage(
        "Razorpay credentials saved encrypted at rest. Secret values are never returned by the API.",
      );
      event.currentTarget.reset();
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save Razorpay credentials");
    }
  }

  async function saveRazorpayX(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await api("admin/integrations/razorpayx", {
        method: "PUT",
        body: JSON.stringify({
          keyId: String(form.get("keyId")),
          keySecret: String(form.get("keySecret")),
          webhookSecret: String(form.get("webhookSecret")),
          accountNumber: String(form.get("accountNumber")),
          enabled: true,
        }),
      });
      setMessage(
        "RazorpayX credentials saved encrypted at rest. Secret values are never returned by the API.",
      );
      event.currentTarget.reset();
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save RazorpayX credentials");
    }
  }

  async function saveVerification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await api("admin/integrations/razorpay/verification", {
        method: "PUT",
        body: JSON.stringify({
          collectionApprovalConfirmed: form.get("collectionApprovalConfirmed") === "on",
          collectionApprovalEvidenceReference:
            String(form.get("collectionApprovalEvidenceReference") || "") || undefined,
          disbursementApprovalConfirmed: form.get("disbursementApprovalConfirmed") === "on",
          disbursementApprovalEvidenceReference:
            String(form.get("disbursementApprovalEvidenceReference") || "") || undefined,
          minAmountMinor: Number(form.get("minAmountMinor") || 0),
          maxAmountMinor: form.get("maxAmountMinor")
            ? Number(form.get("maxAmountMinor"))
            : undefined,
        }),
      });
      setMessage("BGV Razorpay/RazorpayX capability settings saved.");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save BGV settings");
    }
  }

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-6">
      <div>
        <h1 className="text-4xl font-bold">Payment integrations</h1>
        <p className="opacity-70">
          Razorpay owns requester collection and RazorpayX owns verifier disbursements. Plan
          pricing, coupon enforcement, and approval evidence remain application-owned.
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
            Current state: {status?.configured ? status.status : "not configured"}
          </p>
          <form className="grid md:grid-cols-2 gap-4" onSubmit={saveRazorpay}>
            <label className="form-control">
              <span className="label-text">Key ID</span>
              <input
                required
                name="keyId"
                type="password"
                autoComplete="new-password"
                className="input input-bordered"
              />
            </label>
            <label className="form-control">
              <span className="label-text">Key secret</span>
              <input
                required
                name="keySecret"
                type="password"
                autoComplete="new-password"
                className="input input-bordered"
              />
            </label>
            <label className="form-control">
              <span className="label-text">Webhook secret</span>
              <input
                required
                name="webhookSecret"
                type="password"
                autoComplete="new-password"
                className="input input-bordered"
              />
            </label>
            <div className="flex items-end">
              <button type="submit" className="btn btn-primary">
                Save encrypted credentials
              </button>
            </div>
          </form>
        </div>
      </div>

      <div className="card bg-base-200 border border-base-300">
        <div className="card-body">
          <h2 className="card-title">RazorpayX disbursement credentials</h2>
          <p className="text-sm opacity-70">
            Current state: {razorpayXStatus?.configured ? razorpayXStatus.status : "not configured"}
          </p>
          <form className="grid md:grid-cols-2 gap-4" onSubmit={saveRazorpayX}>
            <label className="form-control">
              <span className="label-text">Key ID</span>
              <input
                required
                name="keyId"
                type="password"
                autoComplete="new-password"
                className="input input-bordered"
              />
            </label>
            <label className="form-control">
              <span className="label-text">Key secret</span>
              <input
                required
                name="keySecret"
                type="password"
                autoComplete="new-password"
                className="input input-bordered"
              />
            </label>
            <label className="form-control">
              <span className="label-text">Account number</span>
              <input
                required
                name="accountNumber"
                autoComplete="off"
                className="input input-bordered"
              />
            </label>
            <label className="form-control">
              <span className="label-text">Webhook secret</span>
              <input
                required
                name="webhookSecret"
                type="password"
                autoComplete="new-password"
                className="input input-bordered"
              />
            </label>
            <div className="flex items-end">
              <button type="submit" className="btn btn-primary">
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
              BGV collection and verifier disbursement are separate provider capabilities. Record
              approval evidence for each independently before enabling the respective flow.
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
          </div>
          <form className="grid md:grid-cols-2 gap-4 mt-3" onSubmit={saveVerification}>
            <label className="label cursor-pointer justify-start gap-3 md:col-span-2">
              <input
                name="collectionApprovalConfirmed"
                type="checkbox"
                className="checkbox"
                defaultChecked={verification?.collection.status === "approved"}
              />
              <span className="label-text">
                Razorpay approved charging requesters for BGV services
              </span>
            </label>
            <label className="form-control md:col-span-2">
              <span className="label-text">BGV collection approval reference</span>
              <input
                name="collectionApprovalEvidenceReference"
                defaultValue={verification?.collection.evidenceReference ?? ""}
                className="input input-bordered"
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
                RazorpayX approved payouts/disbursements to registered BGV providers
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
              <button type="submit" className="btn btn-primary">
                Save BGV capability settings
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
