"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";

type Audience = "candidate" | "recruiter";
type PublicPlan = {
  id: string;
  key: string;
  audience: Audience;
  displayName: string;
  description: string | null;
  state: "enabled" | "coming_soon";
  isDefault: boolean;
  purchasable: boolean;
  version: {
    id: string;
    version: number;
    billingMode: "free" | "recurring" | "one_time";
    amountMinor: number;
    currency: string;
    intervalUnit: "Day" | "Week" | "Month" | "Year" | null;
    intervalCount: number | null;
    trialPeriodDays: number;
    accessDurationDays: number | null;
    entitlements: Record<string, unknown>;
  };
};

function formatPrice(plan: PublicPlan): string {
  if (plan.version.billingMode === "free") return "Free";
  const amount = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: plan.version.currency,
  }).format(plan.version.amountMinor / 100);
  if (plan.version.billingMode !== "recurring") return amount;
  const count = plan.version.intervalCount ?? 1;
  const unit = plan.version.intervalUnit ?? "Month";
  return `${amount} / ${count === 1 ? unit.toLowerCase() : `${count} ${unit.toLowerCase()}s`}`;
}

export default function Billing() {
  const [audience, setAudience] = useState<Audience>("candidate");
  const [plans, setPlans] = useState<PublicPlan[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [checkingOut, setCheckingOut] = useState<string | null>(null);
  const [couponCode, setCouponCode] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const load = async () => {
      return api<PublicPlan[]>(`billing/plans?audience=${audience}`);
    };
    void load()
      .then((rows) => {
        if (active) setPlans(rows);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load plans");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [audience]);

  const sortedPlans = useMemo(
    () => [...plans].sort((a, b) => Number(b.isDefault) - Number(a.isDefault)),
    [plans],
  );

  async function checkout(plan: PublicPlan) {
    if (!plan.purchasable || plan.version.billingMode === "free") return;
    setCheckingOut(plan.id);
    setError("");
    try {
      const result = await api<{ checkoutUrl: string }>("billing/checkout", {
        method: "POST",
        body: JSON.stringify({
          planVersionId: plan.version.id,
          ...(couponCode.trim() ? { discountCode: couponCode.trim() } : {}),
        }),
      });
      window.location.assign(result.checkoutUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start checkout");
      setCheckingOut(null);
    }
  }

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold">Plans</h1>
          <p className="opacity-70">
            Outreach automation is currently launched as Free only. Pricing and subscription
            capabilities are owner-managed and remain inactive for the public launch.
          </p>
        </div>
        <fieldset className="join" aria-label="Plan audience">
          <button
            type="button"
            className={`btn join-item ${audience === "candidate" ? "btn-active" : ""}`}
            onClick={() => setAudience("candidate")}
          >
            Candidate
          </button>
          <button
            type="button"
            className={`btn join-item ${audience === "recruiter" ? "btn-active" : ""}`}
            onClick={() => setAudience("recruiter")}
          >
            Recruiter
          </button>
        </fieldset>
      </div>
      <label className="form-control max-w-sm">
        <span className="label-text">Coupon code (optional)</span>
        <input
          className="input input-bordered"
          maxLength={16}
          value={couponCode}
          onChange={(event) => setCouponCode(event.target.value.toUpperCase())}
          placeholder="Enter code"
        />
      </label>
      {error && (
        <div className="alert alert-error">
          <span>{error}</span>
        </div>
      )}
      {loading ? (
        <div className="loading loading-spinner loading-lg" />
      ) : sortedPlans.length === 0 ? (
        <div className="alert">
          <span>No plans are currently published for this audience.</span>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {sortedPlans.map((plan) => (
            <article
              key={plan.id}
              className={`card bg-base-200 border ${plan.isDefault ? "border-primary" : "border-base-300"}`}
            >
              <div className="card-body">
                <div className="flex justify-between gap-2">
                  <h2 className="card-title">{plan.displayName}</h2>
                  {plan.state === "coming_soon" && <span className="badge">Coming soon</span>}
                </div>
                <div className="text-3xl font-bold">{formatPrice(plan)}</div>
                {plan.version.trialPeriodDays > 0 && (
                  <div className="badge badge-outline">
                    {plan.version.trialPeriodDays}-day trial
                  </div>
                )}
                <p className="opacity-75">{plan.description || "Owner-configured access plan."}</p>
                <div className="card-actions mt-auto">
                  {plan.version.billingMode === "free" ? (
                    <button type="button" className="btn" disabled>
                      Free access
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={!plan.purchasable || checkingOut === plan.id}
                      onClick={() => void checkout(plan)}
                    >
                      {checkingOut === plan.id
                        ? "Opening…"
                        : plan.state === "coming_soon"
                          ? "Coming soon"
                          : plan.purchasable
                            ? "Continue to checkout"
                            : "Temporarily unavailable"}
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
