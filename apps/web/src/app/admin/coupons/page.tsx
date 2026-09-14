"use client";

import { type FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";

type PlanVersion = {
  id: string;
  version: number;
  externalProductId: string | null;
  providerSyncStatus: string;
};
type Plan = {
  id: string;
  audience: "candidate" | "recruiter";
  displayName: string;
  versions: PlanVersion[];
};
type Coupon = {
  id: string;
  code: string;
  audience: "candidate" | "recruiter";
  planId: string | null;
  planVersionId: string | null;
  effectValueText: string;
  validFrom: string | null;
  validUntil: string | null;
  maxRedemptions: number | null;
  perIdentityLimit: number;
  subscriptionCycles: number | null;
  redemptionCount: number;
  enabled: boolean;
  providerSyncStatus: string;
  providerSyncError: string | null;
};

function optionalNumber(form: FormData, key: string): number | undefined {
  const raw = String(form.get(key) ?? "").trim();
  return raw ? Number(raw) : undefined;
}
function optionalIso(form: FormData, key: string): string | undefined {
  const raw = String(form.get(key) ?? "").trim();
  return raw ? new Date(raw).toISOString() : undefined;
}

export default function CouponsAdmin() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  async function refresh() {
    try {
      const [planRows, couponRows] = await Promise.all([
        api<Plan[]>("admin/commercial/plans"),
        api<Coupon[]>("admin/coupons"),
      ]);
      setPlans(planRows);
      setCoupons(couponRows);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load promotions");
    }
  }
  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    const form = new FormData(event.currentTarget);
    const planId = String(form.get("planId") ?? "") || undefined;
    const planVersionId = String(form.get("planVersionId") ?? "") || undefined;
    try {
      await api("admin/coupons", {
        method: "POST",
        body: JSON.stringify({
          code: String(form.get("code") ?? ""),
          audience: String(form.get("audience") ?? "candidate"),
          planId,
          planVersionId,
          percentageBps: Math.round(Number(form.get("percentage") ?? 0) * 100),
          validFrom: optionalIso(form, "validFrom"),
          validUntil: optionalIso(form, "validUntil"),
          maxRedemptions: optionalNumber(form, "maxRedemptions"),
          perIdentityLimit: optionalNumber(form, "perIdentityLimit") ?? 1,
          subscriptionCycles: optionalNumber(form, "subscriptionCycles"),
          preserveOnPlanChange: form.get("preserveOnPlanChange") === "on",
          enabled: form.get("enabled") === "on",
        }),
      });
      event.currentTarget.reset();
      setMessage(
        "Coupon created and synchronized with Dodo. Financial terms are immutable; create a new code to change them.",
      );
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create coupon");
    } finally {
      setSaving(false);
    }
  }

  async function toggle(coupon: Coupon) {
    setError("");
    setMessage("");
    try {
      await api(`admin/coupons/${encodeURIComponent(coupon.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ enabled: !coupon.enabled }),
      });
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not change coupon state");
    }
  }

  async function retry(coupon: Coupon) {
    setError("");
    setMessage("");
    setSaving(true);
    try {
      await api(`admin/coupons/${encodeURIComponent(coupon.id)}/sync`, { method: "POST" });
      setMessage("Dodo coupon synchronization retried.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sync coupon");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <div>
        <h1 className="text-4xl font-bold">Coupons</h1>
        <p className="opacity-70">
          Create Dodo-backed promotions without redeploying. Scope and per-identity limits are
          enforced again by the server when checkout begins.
        </p>
      </div>
      {error && (
        <div className="alert alert-error">
          <span>{error}</span>
        </div>
      )}
      {message && (
        <div className="alert alert-success">
          <span>{message}</span>
        </div>
      )}

      <form className="card bg-base-200 border border-base-300" onSubmit={create}>
        <div className="card-body grid md:grid-cols-2 gap-4">
          <h2 className="card-title md:col-span-2">Create coupon</h2>
          <label className="form-control">
            <span className="label-text">Code</span>
            <input
              name="code"
              required
              minLength={3}
              maxLength={16}
              pattern="[A-Za-z0-9_-]+"
              className="input input-bordered"
              placeholder="TRIAL100"
            />
          </label>
          <label className="form-control">
            <span className="label-text">Audience</span>
            <select name="audience" className="select select-bordered">
              <option value="candidate">Candidate</option>
              <option value="recruiter">Recruiter</option>
            </select>
          </label>
          <label className="form-control">
            <span className="label-text">Discount percent</span>
            <input
              name="percentage"
              required
              type="number"
              min="0.01"
              max="100"
              step="0.01"
              className="input input-bordered"
            />
          </label>
          <label className="form-control">
            <span className="label-text">Plan family (optional)</span>
            <select name="planId" className="select select-bordered">
              <option value="">Any plan in audience</option>
              {plans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.displayName} · {plan.audience}
                </option>
              ))}
            </select>
          </label>
          <label className="form-control">
            <span className="label-text">Exact plan version (optional)</span>
            <select name="planVersionId" className="select select-bordered">
              <option value="">Any matching version</option>
              {plans.flatMap((plan) =>
                plan.versions.map((version) => (
                  <option key={version.id} value={version.id}>
                    {plan.displayName} v{version.version}
                  </option>
                )),
              )}
            </select>
          </label>
          <label className="form-control">
            <span className="label-text">Starts at</span>
            <input name="validFrom" type="datetime-local" className="input input-bordered" />
          </label>
          <label className="form-control">
            <span className="label-text">Expires at</span>
            <input name="validUntil" type="datetime-local" className="input input-bordered" />
          </label>
          <label className="form-control">
            <span className="label-text">Total uses</span>
            <input
              name="maxRedemptions"
              type="number"
              min="1"
              className="input input-bordered"
              placeholder="Unlimited"
            />
          </label>
          <label className="form-control">
            <span className="label-text">Uses per account</span>
            <input
              name="perIdentityLimit"
              type="number"
              min="1"
              defaultValue="1"
              className="input input-bordered"
            />
          </label>
          <label className="form-control">
            <span className="label-text">Subscription cycles discounted</span>
            <input
              name="subscriptionCycles"
              type="number"
              min="1"
              className="input input-bordered"
              placeholder="Blank = all cycles"
            />
          </label>
          <div className="flex flex-wrap gap-4 items-center">
            <label className="label cursor-pointer justify-start gap-2">
              <input name="preserveOnPlanChange" type="checkbox" className="checkbox" />
              <span className="label-text">Preserve on plan change</span>
            </label>
            <label className="label cursor-pointer justify-start gap-2">
              <input name="enabled" type="checkbox" defaultChecked className="checkbox" />
              <span className="label-text">Enable after sync</span>
            </label>
          </div>
          <div className="md:col-span-2">
            <button type="button" disabled={saving} className="btn btn-primary">
              {saving ? "Saving…" : "Create and sync with Dodo"}
            </button>
          </div>
        </div>
      </form>

      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Audience</th>
              <th>Discount</th>
              <th>Usage</th>
              <th>Validity</th>
              <th>Dodo</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {coupons.map((coupon) => (
              <tr key={coupon.id}>
                <td className="font-mono font-semibold">{coupon.code}</td>
                <td>{coupon.audience}</td>
                <td>
                  {Number(coupon.effectValueText) / 100}%
                  {coupon.subscriptionCycles ? ` · ${coupon.subscriptionCycles} cycle(s)` : ""}
                </td>
                <td>
                  {coupon.redemptionCount}
                  {coupon.maxRedemptions ? ` / ${coupon.maxRedemptions}` : ""} ·{" "}
                  {coupon.perIdentityLimit}/account
                </td>
                <td>
                  {coupon.validUntil
                    ? `until ${new Date(coupon.validUntil).toLocaleString()}`
                    : "No expiry"}
                </td>
                <td>
                  <span
                    className={`badge ${coupon.providerSyncStatus === "synced" ? "badge-success" : coupon.providerSyncStatus === "error" ? "badge-error" : ""}`}
                  >
                    {coupon.providerSyncStatus}
                  </span>
                  {coupon.providerSyncError && (
                    <div className="text-xs text-error max-w-xs">{coupon.providerSyncError}</div>
                  )}
                </td>
                <td>
                  <div className="join">
                    <button
                      type="button"
                      className="btn btn-xs join-item"
                      onClick={() => void toggle(coupon)}
                    >
                      {coupon.enabled ? "Disable" : "Enable"}
                    </button>
                    {coupon.providerSyncStatus === "error" && (
                      <button
                        type="button"
                        className="btn btn-xs join-item"
                        disabled={saving}
                        onClick={() => void retry(coupon)}
                      >
                        Retry sync
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
