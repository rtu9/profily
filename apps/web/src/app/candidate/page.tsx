"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Stat } from "@/components/stat";
import { api } from "@/lib/api";
import { demoDb } from "@/lib/demo-db";

type ApplicationRow = {
  id: string;
  company: string;
  title: string;
  status: string;
  appliedAt: string;
};

type Dashboard = {
  recruiterDiscoverable: boolean;
  autoApplyEnabled: boolean;
  profileCompletion: number;
  currentAttestations: number;
  applications: ApplicationRow[];
};

type FieldDefinition = {
  id: string;
  key: string;
  label: string;
  description: string | null;
  state: "enabled" | "disabled" | "mandatory";
  type: string;
  visibility: string;
};

type CandidateProfile = {
  fieldValues: Array<{ fieldDefinitionId: string; valueText: string }>;
};

const demoMode = process.env.NEXT_PUBLIC_APP_MODE === "demo";

export default function Candidate() {
  const [isProductionMode] = useState(
    () => typeof window !== "undefined" && window.location.search.includes("mode=production"),
  );
  const [isExplicitDemo] = useState(
    () => typeof window !== "undefined" && window.location.search.includes("mode=demo"),
  );
  const isDemo = isExplicitDemo || (demoMode && !isProductionMode);

  const [data, setData] = useState<Dashboard | null>(null);
  const [definitions, setDefinitions] = useState<FieldDefinition[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [savingField, setSavingField] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      if (isDemo) {
        const db = await demoDb();
        const result = await db.query<{
          id: string;
          company: string;
          title: string;
          status: string;
          applied_at: string;
        }>("select * from application order by applied_at desc");
        setData({
          recruiterDiscoverable: true,
          autoApplyEnabled: false,
          profileCompletion: 82,
          currentAttestations: 3,
          applications: result.rows.map((row) => ({
            id: row.id,
            company: row.company,
            title: row.title,
            status: row.status,
            appliedAt: row.applied_at,
          })),
        });
        return;
      }

      const [dashboard, schema, profile] = await Promise.all([
        api<Dashboard>("candidate/dashboard"),
        api<FieldDefinition[]>("schema"),
        api<CandidateProfile>("candidate/profile"),
      ]);
      setData(dashboard);
      setDefinitions(schema.filter((field) => field.state !== "disabled"));
      setValues(
        Object.fromEntries(
          profile.fieldValues.map((field) => [field.fieldDefinitionId, field.valueText]),
        ),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load dashboard");
    }
  }, [isDemo]);

  useEffect(() => {
    void load();
  }, [load]);

  async function updateSetting(key: "recruiterDiscoverable" | "autoApplyEnabled", value: boolean) {
    setError("");
    if (isDemo) {
      setData((current) => (current ? { ...current, [key]: value } : current));
      return;
    }
    try {
      setData(
        await api<Dashboard>("candidate/dashboard", {
          method: "PATCH",
          body: JSON.stringify({ [key]: value }),
        }),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save setting");
    }
  }

  async function saveField(field: FieldDefinition) {
    if (isDemo) return;
    setSavingField(field.id);
    setError("");
    setMessage("");
    try {
      await api(`candidate/profile/fields/${encodeURIComponent(field.id)}`, {
        method: "PUT",
        body: JSON.stringify({
          fieldDefinitionId: field.id,
          value: values[field.id] ?? "",
        }),
      });
      setMessage(`${field.label} saved.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `Could not save ${field.label}`);
    } finally {
      setSavingField(null);
    }
  }

  const visibleFields = useMemo(
    () => [...definitions].sort((a, b) => a.label.localeCompare(b.label)),
    [definitions],
  );

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:justify-between gap-4 sm:items-start">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold">Candidate dashboard</h1>
          <p className="opacity-70">
            Your profile, recruiter visibility, automation preferences and application history.
          </p>
        </div>
        {data && (
          <label className="label cursor-pointer gap-3 self-start">
            <span>Discoverable</span>
            <input
              type="checkbox"
              className="toggle toggle-success"
              checked={data.recruiterDiscoverable}
              onChange={(event) =>
                void updateSetting("recruiterDiscoverable", event.target.checked)
              }
            />
          </label>
        )}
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

      {!data ? (
        <span className="loading loading-spinner" role="status" aria-label="Loading dashboard" />
      ) : (
        <>
          <div className="grid sm:grid-cols-3 gap-3">
            <Stat
              title="Profile"
              value={`${data.profileCompletion}%`}
              desc="Structured fields complete"
            />
            <Stat
              title="Current attestations"
              value={String(data.currentAttestations)}
              desc="Non-stale verified claims"
            />
            <Stat
              title="Applications"
              value={String(data.applications.length)}
              desc="Recent application history"
            />
          </div>

          <div className="card bg-base-200">
            <div className="card-body">
              <h2 className="card-title">Automation controls</h2>
              <label className="label cursor-pointer justify-start gap-4">
                <input
                  type="checkbox"
                  className="toggle toggle-primary"
                  checked={data.autoApplyEnabled}
                  onChange={(event) => void updateSetting("autoApplyEnabled", event.target.checked)}
                />
                <span className="label-text">Auto-apply enabled</span>
              </label>
              <p className="text-sm opacity-70">
                Discoverability and auto-apply are independent. Exclusions are applied before queue
                creation.
              </p>
            </div>
          </div>

          {!isDemo && (
            <details className="card bg-base-200 border border-base-300" open>
              <summary className="card-title cursor-pointer p-6">Structured profile</summary>
              <div className="card-body pt-0 grid md:grid-cols-2 gap-4">
                {visibleFields.map((field) => (
                  <div key={field.id} className="form-control gap-2">
                    <div>
                      <label className="label-text font-medium" htmlFor={`field-${field.id}`}>
                        {field.label}
                        {field.state === "mandatory" ? " *" : ""}
                      </label>
                      <div className="text-xs opacity-60">
                        {field.visibility.replaceAll("_", " ")}
                      </div>
                    </div>
                    <input
                      id={`field-${field.id}`}
                      className="input input-bordered w-full"
                      required={field.state === "mandatory"}
                      value={values[field.id] ?? ""}
                      onChange={(event) =>
                        setValues((current) => ({
                          ...current,
                          [field.id]: event.target.value,
                        }))
                      }
                      aria-describedby={field.description ? `field-help-${field.id}` : undefined}
                    />
                    {field.description && (
                      <p id={`field-help-${field.id}`} className="text-xs opacity-70">
                        {field.description}
                      </p>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm btn-outline w-fit"
                      disabled={savingField === field.id}
                      onClick={() => void saveField(field)}
                    >
                      {savingField === field.id ? "Saving…" : "Save field"}
                    </button>
                  </div>
                ))}
                {visibleFields.length === 0 && (
                  <p className="opacity-70 md:col-span-2">
                    No profile fields are currently enabled by the administrator.
                  </p>
                )}
              </div>
            </details>
          )}

          <div className="overflow-x-auto">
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
                {data.applications.map((application) => (
                  <tr key={application.id}>
                    <td>{application.company}</td>
                    <td>{application.title}</td>
                    <td>
                      <span className="badge badge-outline">{application.status}</span>
                    </td>
                    <td>{new Date(application.appliedAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.applications.length === 0 && (
              <p className="p-6 text-center opacity-70">No applications yet.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
