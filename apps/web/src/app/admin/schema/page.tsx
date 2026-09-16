"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";

type Field = {
  id: string;
  key: string;
  label: string;
  description: string | null;
  state: "enabled" | "disabled" | "mandatory";
  type: string;
  visibility: string;
  optionsText: string | null;
  verificationCategory: string | null;
  allowRecruiterFilter: boolean;
  allowJobMatching: boolean;
  sortOrder: number;
  schemaVersion: number;
};

const states = ["enabled", "disabled", "mandatory"] as const;
const types = [
  "text",
  "textarea",
  "number",
  "date",
  "email",
  "phone",
  "url",
  "pdf_url",
  "boolean",
  "select",
  "multi_select",
] as const;
const visibilities = [
  "recruiter_searchable",
  "recruiter_visible",
  "application_only",
  "verification_only",
  "private",
  "protected",
] as const;

function toPayload(form: FormData) {
  return {
    key: String(form.get("key") ?? "").trim(),
    label: String(form.get("label") ?? "").trim(),
    description: String(form.get("description") ?? "").trim() || undefined,
    state: String(form.get("state") ?? "enabled"),
    type: String(form.get("type") ?? "text"),
    visibility: String(form.get("visibility") ?? "private"),
    options: String(form.get("options") ?? "")
      .split("\n")
      .map((value) => value.trim())
      .filter(Boolean),
    verificationCategory: String(form.get("verificationCategory") ?? "").trim() || null,
    allowRecruiterFilter: form.get("allowRecruiterFilter") === "on",
    allowJobMatching: form.get("allowJobMatching") === "on",
    sortOrder: Number(form.get("sortOrder") ?? 0),
  };
}

export default function SchemaAdmin() {
  const [fields, setFields] = useState<Field[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setFields(await api<Field[]>("admin/schema"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load profile schema");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await api("admin/schema", {
        method: "POST",
        body: JSON.stringify(toPayload(new FormData(form))),
      });
      form.reset();
      setMessage("Profile field created.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create field");
    } finally {
      setSaving(false);
    }
  }

  async function setState(field: Field, state: Field["state"]) {
    setError("");
    setMessage("");
    try {
      await api(`admin/schema/${encodeURIComponent(field.id)}`, {
        method: "PUT",
        body: JSON.stringify({
          key: field.key,
          label: field.label,
          description: field.description || undefined,
          state,
          type: field.type,
          visibility: field.visibility,
          options: field.optionsText ? JSON.parse(field.optionsText) : [],
          verificationCategory: field.verificationCategory,
          allowRecruiterFilter: field.allowRecruiterFilter,
          allowJobMatching: field.allowJobMatching,
          sortOrder: field.sortOrder,
        }),
      });
      setMessage(`${field.label} updated.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update field");
    }
  }

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      <div>
        <h1 className="text-3xl sm:text-4xl font-bold">Profile schema</h1>
        <p className="opacity-70">
          Define candidate fields and explicitly control recruiter visibility and job-matching use.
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

      <form className="card bg-base-200 border border-base-300" onSubmit={create}>
        <div className="card-body grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          <h2 className="card-title md:col-span-2 lg:col-span-3">Create field</h2>
          <label className="form-control">
            <span className="label-text">Key</span>
            <input
              name="key"
              required
              pattern="[a-z][a-z0-9_.-]*"
              className="input input-bordered"
              placeholder="skills.primary"
            />
          </label>
          <label className="form-control">
            <span className="label-text">Label</span>
            <input name="label" required maxLength={120} className="input input-bordered" />
          </label>
          <label className="form-control">
            <span className="label-text">State</span>
            <select name="state" className="select select-bordered" defaultValue="enabled">
              {states.map((state) => (
                <option key={state} value={state}>
                  {state}
                </option>
              ))}
            </select>
          </label>
          <label className="form-control">
            <span className="label-text">Type</span>
            <select name="type" className="select select-bordered" defaultValue="text">
              {types.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>
          <label className="form-control">
            <span className="label-text">Visibility</span>
            <select name="visibility" className="select select-bordered" defaultValue="private">
              {visibilities.map((visibility) => (
                <option key={visibility} value={visibility}>
                  {visibility}
                </option>
              ))}
            </select>
          </label>
          <label className="form-control">
            <span className="label-text">Sort order</span>
            <input
              name="sortOrder"
              type="number"
              defaultValue="0"
              className="input input-bordered"
            />
          </label>
          <label className="form-control md:col-span-2 lg:col-span-3">
            <span className="label-text">Description</span>
            <input name="description" maxLength={600} className="input input-bordered" />
          </label>
          <label className="form-control md:col-span-2">
            <span className="label-text">Select options (one per line)</span>
            <textarea name="options" className="textarea textarea-bordered" />
          </label>
          <label className="form-control">
            <span className="label-text">Verification category</span>
            <input name="verificationCategory" maxLength={80} className="input input-bordered" />
          </label>
          <label className="label cursor-pointer justify-start gap-3">
            <input name="allowRecruiterFilter" type="checkbox" className="checkbox" />
            <span className="label-text">Allow recruiter filter</span>
          </label>
          <label className="label cursor-pointer justify-start gap-3">
            <input name="allowJobMatching" type="checkbox" className="checkbox" />
            <span className="label-text">Allow job matching</span>
          </label>
          <div className="md:col-span-2 lg:col-span-3">
            <button type="submit" disabled={saving} className="btn btn-primary">
              {saving ? "Creating…" : "Create field"}
            </button>
          </div>
        </div>
      </form>

      <section className="card bg-base-200 border border-base-300">
        <div className="card-body">
          <h2 className="card-title">Existing fields</h2>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Field</th>
                  <th>Type</th>
                  <th>Visibility</th>
                  <th>Matching</th>
                  <th>Version</th>
                  <th>State</th>
                </tr>
              </thead>
              <tbody>
                {fields.map((field) => (
                  <tr key={field.id}>
                    <td>
                      <div className="font-medium">{field.label}</div>
                      <div className="font-mono text-xs opacity-60">{field.key}</div>
                    </td>
                    <td>{field.type}</td>
                    <td>{field.visibility}</td>
                    <td>
                      {field.allowRecruiterFilter ? "Recruiter filter · " : ""}
                      {field.allowJobMatching ? "Job match" : ""}
                    </td>
                    <td>{field.schemaVersion}</td>
                    <td>
                      <select
                        className="select select-bordered select-sm"
                        aria-label={`State for ${field.label}`}
                        value={field.state}
                        onChange={(event) =>
                          void setState(field, event.target.value as Field["state"])
                        }
                      >
                        {states.map((state) => (
                          <option key={state} value={state}>
                            {state}
                          </option>
                        ))}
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
