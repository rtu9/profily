"use client";

import { type FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";

type CommissionPolicy = {
  id: string;
  key: string;
  percentageBps: number;
  fixedMinor: number;
  minimumMinor: number | null;
  maximumMinor: number | null;
  currency: string | null;
  effectiveFrom: string;
  effectiveUntil: string | null;
  enabled: boolean;
};

type Settings = {
  quoteTtlMinutes: number;
  requesterCanSetDeadline: boolean;
  defaultDeadlineHours: number | null;
  refundOnDeadlineMiss: boolean;
};

const defaultSettings: Settings = {
  quoteTtlMinutes: 30,
  requesterCanSetDeadline: false,
  defaultDeadlineHours: null,
  refundOnDeadlineMiss: true,
};

function optionalMinor(form: FormData, name: string): number | null {
  const value = String(form.get(name) ?? "").trim();
  return value ? Math.round(Number(value) * 100) : null;
}

export default function VerificationCommercialAdmin() {
  const [policies, setPolicies] = useState<CommissionPolicy[]>([]);
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function refresh() {
    try {
      const [policyRows, settingsRow] = await Promise.all([
        api<CommissionPolicy[]>("admin/verification/commission-policies"),
        api<Settings>("admin/verification/commercial-settings"),
      ]);
      setPolicies(policyRows);
      setSettings(settingsRow);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not load verification commercial settings",
      );
    }
  }

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function createPolicy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      await api("admin/verification/commission-policies", {
        method: "POST",
        body: JSON.stringify({
          key: String(form.get("key")),
          percentageBps: Math.round(Number(form.get("percentage") || 0) * 100),
          fixedMinor: Math.round(Number(form.get("fixedMajor") || 0) * 100),
          minimumMinor: optionalMinor(form, "minimumMajor"),
          maximumMinor: optionalMinor(form, "maximumMajor"),
          currency:
            String(form.get("currency") || "")
              .trim()
              .toUpperCase() || null,
          effectiveFrom: String(form.get("effectiveFrom") || new Date().toISOString()),
          effectiveUntil: String(form.get("effectiveUntil") || "").trim() || null,
          enabled: true,
        }),
      });
      event.currentTarget.reset();
      setMessage(
        "Commission policy created. Existing quotes remain unchanged; the new policy applies only to quotes in its effective window.",
      );
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create commission policy");
    }
  }

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      const next: Settings = {
        quoteTtlMinutes: Number(form.get("quoteTtlMinutes")),
        requesterCanSetDeadline: form.get("requesterCanSetDeadline") === "on",
        defaultDeadlineHours: String(form.get("defaultDeadlineHours") || "").trim()
          ? Number(form.get("defaultDeadlineHours"))
          : null,
        refundOnDeadlineMiss: form.get("refundOnDeadlineMiss") === "on",
      };
      await api("admin/verification/commercial-settings", {
        method: "PUT",
        body: JSON.stringify(next),
      });
      setSettings(next);
      setMessage("Verification commercial settings saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save settings");
    }
  }

  async function setPolicyEnabled(policy: CommissionPolicy, enabled: boolean) {
    setError("");
    setMessage("");
    try {
      await api(`admin/verification/commission-policies/${encodeURIComponent(policy.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ enabled }),
      });
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update policy");
    }
  }

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <div>
        <h1 className="text-4xl font-bold">Verification commercial policy</h1>
        <p className="opacity-70">
          Control the BGV commission, quote lifetime, deadline behavior and refund policy without
          redeploying.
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

      <form className="card bg-base-200 border border-base-300" onSubmit={createPolicy}>
        <div className="card-body grid md:grid-cols-3 gap-4">
          <h2 className="card-title md:col-span-3">Create commission-policy version</h2>
          <p className="text-sm opacity-70 md:col-span-3">
            Percentage is a markup on the verifier subtotal. Fixed/min/max values are per quote.
            Currency-specific policies override the global policy for that currency.
          </p>
          <label className="form-control">
            <span className="label-text">Internal key</span>
            <input
              name="key"
              required
              className="input input-bordered"
              placeholder="global-2026-q4"
            />
          </label>
          <label className="form-control">
            <span className="label-text">Percentage</span>
            <label className="input input-bordered flex items-center gap-2">
              <input
                name="percentage"
                type="number"
                min="0"
                max="100"
                step="0.01"
                defaultValue="10"
                className="grow"
              />
              <span>%</span>
            </label>
          </label>
          <label className="form-control">
            <span className="label-text">Currency scope</span>
            <input
              name="currency"
              maxLength={3}
              className="input input-bordered uppercase"
              placeholder="Blank = global"
            />
          </label>
          <label className="form-control">
            <span className="label-text">Fixed amount / quote</span>
            <input
              name="fixedMajor"
              type="number"
              min="0"
              step="0.01"
              defaultValue="0"
              className="input input-bordered"
            />
          </label>
          <label className="form-control">
            <span className="label-text">Minimum commission</span>
            <input
              name="minimumMajor"
              type="number"
              min="0"
              step="0.01"
              className="input input-bordered"
            />
          </label>
          <label className="form-control">
            <span className="label-text">Maximum commission</span>
            <input
              name="maximumMajor"
              type="number"
              min="0"
              step="0.01"
              className="input input-bordered"
            />
          </label>
          <label className="form-control">
            <span className="label-text">Effective from</span>
            <input name="effectiveFrom" type="datetime-local" className="input input-bordered" />
          </label>
          <label className="form-control">
            <span className="label-text">Effective until</span>
            <input name="effectiveUntil" type="datetime-local" className="input input-bordered" />
          </label>
          <div className="md:col-span-3">
            <button type="submit" className="btn btn-primary">
              Create policy
            </button>
          </div>
        </div>
      </form>

      <form className="card bg-base-200 border border-base-300" onSubmit={saveSettings}>
        <div className="card-body grid md:grid-cols-2 gap-4">
          <h2 className="card-title md:col-span-2">Quote and deadline policy</h2>
          <label className="form-control">
            <span className="label-text">Quote lifetime (minutes)</span>
            <input
              name="quoteTtlMinutes"
              type="number"
              min="5"
              max="1440"
              value={settings.quoteTtlMinutes}
              onChange={(event) =>
                setSettings({ ...settings, quoteTtlMinutes: Number(event.target.value) })
              }
              className="input input-bordered"
            />
          </label>
          <label className="form-control">
            <span className="label-text">Default deadline (hours)</span>
            <input
              name="defaultDeadlineHours"
              type="number"
              min="1"
              max={24 * 90}
              value={settings.defaultDeadlineHours ?? ""}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  defaultDeadlineHours: event.target.value ? Number(event.target.value) : null,
                })
              }
              className="input input-bordered"
              placeholder="Verifier offering SLA wins when present"
            />
          </label>
          <label className="label cursor-pointer justify-start gap-3">
            <input
              name="requesterCanSetDeadline"
              type="checkbox"
              className="checkbox"
              checked={settings.requesterCanSetDeadline}
              onChange={(event) =>
                setSettings({ ...settings, requesterCanSetDeadline: event.target.checked })
              }
            />
            <span className="label-text">Allow requester-defined deadline</span>
          </label>
          <label className="label cursor-pointer justify-start gap-3">
            <input
              name="refundOnDeadlineMiss"
              type="checkbox"
              className="checkbox"
              checked={settings.refundOnDeadlineMiss}
              onChange={(event) =>
                setSettings({ ...settings, refundOnDeadlineMiss: event.target.checked })
              }
            />
            <span className="label-text">Refund eligible amount when chargeable SLA is missed</span>
          </label>
          <div className="md:col-span-2">
            <button type="submit" className="btn btn-primary">
              Save settings
            </button>
          </div>
        </div>
      </form>

      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Policy</th>
              <th>Scope</th>
              <th>Commission</th>
              <th>Window</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {policies.map((policy) => (
              <tr key={policy.id}>
                <td>{policy.key}</td>
                <td>{policy.currency ?? "Global"}</td>
                <td>
                  {(policy.percentageBps / 100).toFixed(2)}% +{" "}
                  {(policy.fixedMinor / 100).toFixed(2)}
                  {policy.minimumMinor !== null
                    ? ` · min ${(policy.minimumMinor / 100).toFixed(2)}`
                    : ""}
                  {policy.maximumMinor !== null
                    ? ` · max ${(policy.maximumMinor / 100).toFixed(2)}`
                    : ""}
                </td>
                <td>
                  <div>{new Date(policy.effectiveFrom).toLocaleString()}</div>
                  <div className="text-xs opacity-60">
                    to{" "}
                    {policy.effectiveUntil
                      ? new Date(policy.effectiveUntil).toLocaleString()
                      : "open-ended"}
                  </div>
                </td>
                <td>
                  <input
                    aria-label={`Enable ${policy.key}`}
                    type="checkbox"
                    className="toggle toggle-sm"
                    checked={policy.enabled}
                    onChange={(event) => void setPolicyEnabled(policy, event.target.checked)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
