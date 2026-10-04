"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";

type PlanVersion = {
  id: string;
  version: number;
  billingMode: string;
  amountMinor: number;
  currency: string;
  intervalUnit: string | null;
  intervalCount: number | null;
  accessDurationDays: number | null;
  providerSyncStatus: string;
  externalProductId: string | null;
};

type Plan = {
  id: string;
  key: string;
  audience: "candidate" | "recruiter";
  displayName: string;
  description: string | null;
  state: "enabled" | "disabled" | "coming_soon";
  isDefault?: boolean;
  versions: PlanVersion[];
};

function planVersionFromForm(form: FormData) {
  const billingMode = String(form.get("billingMode"));
  return {
    billingMode,
    amountMinor: Math.round(Number(form.get("amountMajor") || 0) * 100),
    currency: String(form.get("currency") || "")
      .trim()
      .toUpperCase(),
    interval: billingMode === "recurring" ? String(form.get("interval")) : null,
    intervalCount: billingMode === "recurring" ? Number(form.get("intervalCount") || 1) : null,
    trialPeriodDays: Number(form.get("trialDays") || 0),
    accessDurationDays:
      billingMode === "one_time" && form.get("accessDurationDays")
        ? Number(form.get("accessDurationDays"))
        : null,
    entitlements: {
      queueMode: form.get("queueMode") || undefined,
      subjectiveAnswerMode: form.get("subjectiveAnswerMode") || undefined,
      applicationCapPerCycle: form.get("applicationCapPerCycle")
        ? Number(form.get("applicationCapPerCycle"))
        : undefined,
      recruiterSearchAccess: form.get("recruiterSearchAccess") === "on" || undefined,
      recruiterContactAccess: form.get("recruiterContactAccess") === "on" || undefined,
      recruiterExportAccess: form.get("recruiterExportAccess") === "on" || undefined,
      custom: {},
    },
  };
}

function BillingFields() {
  return (
    <>
      <label className="form-control">
        <span className="label-text">Billing mode</span>
        <select name="billingMode" className="select select-bordered">
          <option value="free">Free</option>
          <option value="recurring">Recurring</option>
          <option value="one_time">One-time</option>
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="form-control">
          <span className="label-text">Price</span>
          <input
            name="amountMajor"
            type="number"
            min="0"
            step="0.01"
            defaultValue="0"
            className="input input-bordered"
          />
        </label>
        <label className="form-control">
          <span className="label-text">Currency</span>
          <input
            name="currency"
            required
            maxLength={3}
            className="input input-bordered uppercase"
            placeholder="ISO 4217 code"
          />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="form-control">
          <span className="label-text">Recurring unit</span>
          <select name="interval" className="select select-bordered">
            <option>Month</option>
            <option>Day</option>
            <option>Week</option>
            <option>Year</option>
          </select>
        </label>
        <label className="form-control">
          <span className="label-text">Unit count</span>
          <input
            name="intervalCount"
            type="number"
            min="1"
            defaultValue="1"
            className="input input-bordered"
          />
        </label>
      </div>
      <label className="form-control">
        <span className="label-text">Trial days</span>
        <input
          name="trialDays"
          type="number"
          min="0"
          defaultValue="0"
          className="input input-bordered"
        />
      </label>
      <label className="form-control">
        <span className="label-text">One-time access days</span>
        <input
          name="accessDurationDays"
          type="number"
          min="1"
          className="input input-bordered"
          placeholder="Blank = lifetime; one-time plans only"
        />
      </label>
      <label className="form-control">
        <span className="label-text">Application cap / cycle</span>
        <input
          name="applicationCapPerCycle"
          type="number"
          min="1"
          className="input input-bordered"
          placeholder="Unlimited when empty"
        />
      </label>
      <label className="form-control">
        <span className="label-text">Candidate queue entitlement</span>
        <select name="queueMode" className="select select-bordered">
          <option value="">Not applicable</option>
          <option value="shared">Shared</option>
          <option value="personal">Personal</option>
        </select>
      </label>
      <label className="form-control">
        <span className="label-text">Subjective answers</span>
        <select name="subjectiveAnswerMode" className="select select-bordered">
          <option value="">Not applicable</option>
          <option value="generic">Generic</option>
          <option value="profile_specific">Profile-specific</option>
        </select>
      </label>
      <div className="md:col-span-2 grid sm:grid-cols-3 gap-2">
        <label className="label cursor-pointer justify-start gap-2">
          <input name="recruiterSearchAccess" type="checkbox" className="checkbox" />
          <span className="label-text">Recruiter search</span>
        </label>
        <label className="label cursor-pointer justify-start gap-2">
          <input name="recruiterContactAccess" type="checkbox" className="checkbox" />
          <span className="label-text">Recruiter contact</span>
        </label>
        <label className="label cursor-pointer justify-start gap-2">
          <input name="recruiterExportAccess" type="checkbox" className="checkbox" />
          <span className="label-text">Recruiter export</span>
        </label>
      </div>
    </>
  );
}

export default function PlansAdmin() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setPlans(await api<Plan[]>("admin/commercial/plans"));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not load plans");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function submitPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      await api("admin/commercial/plans", {
        method: "POST",
        body: JSON.stringify({
          key: String(form.get("key")),
          audience: String(form.get("audience")),
          displayName: String(form.get("displayName")),
          description: String(form.get("description") || "") || undefined,
          state: String(form.get("state")),
          isDefault: form.get("isDefault") === "on",
          version: planVersionFromForm(form),
        }),
      });
      formElement.reset();
      setMessage(
        "Plan created. Paid plans use application-owned pricing and become purchasable when enabled.",
      );
      await refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not create plan");
    } finally {
      setSaving(false);
    }
  }

  async function submitVersion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const planId = String(form.get("planId"));
    try {
      await api(`admin/commercial/plans/${encodeURIComponent(planId)}/versions`, {
        method: "POST",
        body: JSON.stringify({ version: planVersionFromForm(form) }),
      });
      formElement.reset();
      setMessage(
        "A new immutable plan version was created. Existing subscribers remain attached to their previous version unless explicitly migrated.",
      );
      await refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not create plan version");
    } finally {
      setSaving(false);
    }
  }

  async function updatePlan(planId: string, state: Plan["state"]) {
    setError("");
    setMessage("");
    try {
      await api(`admin/commercial/plans/${encodeURIComponent(planId)}`, {
        method: "PATCH",
        body: JSON.stringify({ state }),
      });
      await refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not update plan");
    }
  }

  async function retrySync(planId: string, versionId: string) {
    setError("");
    setMessage("");
    setSaving(true);
    try {
      await api(
        `admin/commercial/plans/${encodeURIComponent(planId)}/versions/${encodeURIComponent(versionId)}/sync`,
        { method: "POST" },
      );
      setMessage("Plan readiness was re-evaluated without changing historical versions.");
      await refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not re-evaluate plan readiness");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <div>
        <h1 className="text-4xl font-bold">Plans</h1>
        <p className="opacity-70">
          Plans are owner-managed database configuration. No deployment or environment-variable
          change is required to create a price, billing period, trial, entitlement set, or
          coming-soon plan.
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

      <form className="card bg-base-200 border border-base-300" onSubmit={submitPlan}>
        <div className="card-body grid md:grid-cols-2 gap-4">
          <h2 className="card-title md:col-span-2">Create logical plan</h2>
          <label className="form-control">
            <span className="label-text">Internal key</span>
            <input
              name="key"
              required
              className="input input-bordered"
              placeholder="candidate.premium"
            />
          </label>
          <label className="form-control">
            <span className="label-text">Display name</span>
            <input name="displayName" required className="input input-bordered" />
          </label>
          <label className="form-control">
            <span className="label-text">Audience</span>
            <select name="audience" className="select select-bordered">
              <option value="candidate">Candidate</option>
              <option value="recruiter">Recruiter</option>
            </select>
          </label>
          <label className="form-control">
            <span className="label-text">State</span>
            <select name="state" className="select select-bordered">
              <option value="disabled">Disabled</option>
              <option value="enabled">Enabled</option>
              <option value="coming_soon">Coming soon</option>
            </select>
          </label>
          <BillingFields />
          <label className="label cursor-pointer justify-start gap-2">
            <input name="isDefault" type="checkbox" className="checkbox" />
            <span className="label-text">Default plan for this audience</span>
          </label>
          <label className="form-control md:col-span-2">
            <span className="label-text">Description</span>
            <textarea name="description" className="textarea textarea-bordered" maxLength={1200} />
          </label>
          <div className="md:col-span-2">
            <button type="submit" disabled={saving} className="btn btn-primary">
              {saving ? "Saving…" : "Create plan"}
            </button>
          </div>
        </div>
      </form>

      {plans.length > 0 && (
        <form className="card bg-base-200 border border-base-300" onSubmit={submitVersion}>
          <div className="card-body grid md:grid-cols-2 gap-4">
            <h2 className="card-title md:col-span-2">Publish a new plan version</h2>
            <p className="text-sm opacity-70 md:col-span-2">
              Use this for price, cadence, trial, or entitlement changes. Historical versions stay
              immutable for grandfathering and auditability.
            </p>
            <label className="form-control md:col-span-2">
              <span className="label-text">Plan</span>
              <select name="planId" className="select select-bordered" required>
                {plans.map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.displayName} ({plan.audience})
                  </option>
                ))}
              </select>
            </label>
            <BillingFields />
            <div className="md:col-span-2">
              <button type="submit" disabled={saving} className="btn btn-primary">
                {saving ? "Saving…" : "Create new version and sync"}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Plan</th>
              <th>Audience</th>
              <th>State</th>
              <th>Latest billing</th>
              <th>Payment readiness</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {plans.map((plan) => {
              const version = plan.versions[0];
              return (
                <tr key={plan.id}>
                  <td>
                    <div className="font-semibold">{plan.displayName}</div>
                    <div className="text-xs opacity-60">{plan.key}</div>
                  </td>
                  <td>{plan.audience}</td>
                  <td>{plan.state}</td>
                  <td>
                    {version
                      ? `v${version.version} · ${version.billingMode} · ${version.amountMinor / 100} ${version.currency}${version.intervalUnit ? ` / ${version.intervalCount} ${version.intervalUnit}` : ""}`
                      : "—"}
                  </td>
                  <td>
                    <div className="flex items-center gap-2">
                      <span>{version?.providerSyncStatus ?? "—"}</span>
                      {version?.providerSyncStatus === "error" && (
                        <button
                          type="button"
                          className="btn btn-xs btn-outline"
                          disabled={saving}
                          onClick={() => void retrySync(plan.id, version.id)}
                        >
                          Retry
                        </button>
                      )}
                    </div>
                  </td>
                  <td>
                    <select
                      aria-label={`State for ${plan.displayName}`}
                      className="select select-bordered select-sm"
                      value={plan.state}
                      onChange={(event) =>
                        void updatePlan(plan.id, event.target.value as Plan["state"])
                      }
                    >
                      <option value="disabled">Disabled</option>
                      <option value="enabled">Enabled</option>
                      <option value="coming_soon">Coming soon</option>
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
