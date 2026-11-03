"use client";

import { type FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";

type Persona = "candidate" | "recruiter" | "verifier";
const verificationCategories = [
  "identity",
  "address",
  "education",
  "employment",
  "certification",
  "work_authorization",
  "other",
] as const;

export default function Onboarding() {
  const [role, setRole] = useState<Persona | null>(null);
  const [verifierSetup, setVerifierSetup] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [gmailInfo, setGmailInfo] = useState<{
    connected: boolean;
    email: string | null;
    status: string;
    scopes: string[];
  } | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "/api").replace(/\/$/, "");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setVerifierSetup(params.get("complete") === "verifier");
    const returnedPersona = params.get("persona");
    if (
      returnedPersona === "candidate" ||
      returnedPersona === "recruiter" ||
      returnedPersona === "verifier"
    ) {
      setSaving(true);
      void api<{ destination: string }>("auth/persona", {
        method: "POST",
        body: JSON.stringify({ persona: returnedPersona }),
      })
        .then((result) => window.location.assign(result.destination))
        .catch((cause) => {
          setError(cause instanceof Error ? cause.message : "Could not finish sign-in");
          setSaving(false);
        });
      return;
    }

    // Check for Gmail OAuth callback params
    const code = params.get("code");
    const state = params.get("state");
    if (code && state) {
      setSaving(true);
      void api<{ ok: boolean; email: string; status: string }>("auth/gmail/callback", {
        method: "POST",
        body: JSON.stringify({ code, state }),
      })
        .then((res) => {
          setSignedIn(true);
          setGmailInfo({
            connected: true,
            email: res.email,
            status: res.status,
            scopes: ["https://www.googleapis.com/auth/gmail.send"],
          });
          window.history.replaceState({}, document.title, window.location.pathname);
        })
        .catch((cause) => {
          setError(cause instanceof Error ? cause.message : "Gmail connection failed");
        })
        .finally(() => setSaving(false));
      return;
    }

    // Check current Gmail connection status
    void api<{
      connected: boolean;
      email: string | null;
      status: string;
      scopes: string[];
    }>("me/gmail")
      .then((data) => {
        setSignedIn(true);
        setGmailInfo(data);
      })
      .catch(() => {
        // Not signed in yet or session expired
        setSignedIn(false);
      });
  }, []);

  async function connectGmail() {
    setSaving(true);
    setError("");
    try {
      const res = await api<{ authorizationUrl: string }>("auth/gmail/connect");
      window.location.assign(res.authorizationUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start Gmail authorization");
      setSaving(false);
    }
  }

  async function disconnectGmail() {
    setSaving(true);
    setError("");
    try {
      await api("auth/gmail/disconnect", { method: "POST" });
      setGmailInfo({
        connected: false,
        email: null,
        status: "disconnected",
        scopes: [],
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not disconnect Gmail");
    } finally {
      setSaving(false);
    }
  }

  async function startGoogleSignIn() {
    if (!role) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`${apiBase}/auth/sign-in/social`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: "google",
          callbackURL: `${window.location.origin}/onboarding?persona=${encodeURIComponent(role)}`,
        }),
      });
      const body = (await response.json().catch(() => null)) as {
        url?: string;
        error?: { message?: string };
      } | null;
      if (!response.ok || !body?.url) {
        throw new Error(body?.error?.message ?? `HTTP ${response.status}`);
      }
      window.location.assign(body.url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start Google sign-in");
      setSaving(false);
    }
  }

  async function saveVerifier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      await api("me/verifier-profile", {
        method: "PUT",
        body: JSON.stringify({
          organizationName: String(form.get("organizationName") ?? ""),
          supportedLocations: String(form.get("supportedLocations") ?? "")
            .split(",")
            .map((value) => value.trim())
            .filter(Boolean),
          supportedCategories: form.getAll("supportedCategories").map(String),
        }),
      });
      window.location.assign("/verification");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save verifier profile");
      setSaving(false);
    }
  }

  if (verifierSetup) {
    return (
      <div className="max-w-3xl mx-auto p-4 sm:p-6">
        <h1 className="text-3xl sm:text-4xl font-bold mb-2">Complete verifier profile</h1>
        <p className="opacity-70 mb-6">
          Your verifier account remains pending until an administrator approves it.
        </p>
        {error && (
          <div className="alert alert-error mb-4" role="alert">
            <span>{error}</span>
          </div>
        )}
        <form className="card bg-base-200 border border-base-300" onSubmit={saveVerifier}>
          <div className="card-body gap-4">
            <label className="form-control">
              <span className="label-text">Organization name</span>
              <input
                name="organizationName"
                required
                minLength={2}
                maxLength={300}
                className="input input-bordered"
              />
            </label>
            <label className="form-control">
              <span className="label-text">Supported locations</span>
              <input
                name="supportedLocations"
                className="input input-bordered"
                placeholder="India, Singapore, Remote"
              />
              <span className="text-xs opacity-60 mt-1">Comma-separated.</span>
            </label>
            <fieldset>
              <legend className="label-text mb-2">Supported categories</legend>
              <div className="grid sm:grid-cols-2 gap-2">
                {verificationCategories.map((category) => (
                  <label key={category} className="label cursor-pointer justify-start gap-3">
                    <input
                      name="supportedCategories"
                      value={category}
                      type="checkbox"
                      className="checkbox"
                    />
                    <span>{category.replaceAll("_", " ")}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <button type="submit" className="btn btn-primary w-fit" disabled={saving}>
              {saving ? "Saving…" : "Submit for approval"}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto p-4 sm:p-6">
      {/* Gmail Outreach Connection card */}
      <div className="card bg-base-200 border border-base-300 mb-8">
        <div className="card-body gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="card-title text-xl">Gmail Outreach Sending</h2>
              <p className="text-sm opacity-75">
                Connect your personal Gmail account to enable personalized 1-to-1 outreach sending.
              </p>
            </div>
            {gmailInfo?.connected ? (
              <div className="badge badge-success gap-1">Connected</div>
            ) : (
              <div className="badge badge-neutral gap-1">Disconnected</div>
            )}
          </div>

          {gmailInfo?.connected ? (
            <div className="flex flex-col gap-3 mt-2">
              <div className="p-3 bg-base-100 rounded-lg border border-base-300 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs uppercase font-semibold opacity-60 block">
                    Sender Mailbox
                  </span>
                  <span className="font-mono text-sm">{gmailInfo.email}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="badge badge-outline text-xs">gmail.send</span>
                  <button
                    type="button"
                    className="btn btn-outline btn-error btn-xs"
                    disabled={saving}
                    onClick={() => void disconnectGmail()}
                  >
                    Disconnect
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between pt-1">
                <p className="text-xs opacity-70">
                  Grant scope is strictly limited to sending outgoing messages. We never read
                  incoming emails or inbox content.
                </p>
                <a href="/workspace" className="btn btn-primary btn-xs whitespace-nowrap">
                  Open Workspace →
                </a>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 mt-2">
              <p className="text-xs opacity-70">
                Requires an explicit, separate Google authorization grant for{" "}
                <code className="text-primary">gmail.send</code>.
              </p>
              {signedIn ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm w-fit"
                  disabled={saving}
                  onClick={() => void connectGmail()}
                >
                  {saving ? "Connecting…" : "Authorize Gmail Sending"}
                </button>
              ) : (
                <div className="text-xs opacity-60">
                  Please sign in with your Google account below before authorizing Gmail sending.
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <h1 className="text-2xl sm:text-3xl font-bold mb-2">Account identity</h1>
      <p className="opacity-70 mb-6">
        Sign in with Google through the protected SSO boundary. One identity can have exactly one
        role, and this choice is permanent for that identity.
      </p>
      <div className="grid sm:grid-cols-3 gap-3">
        {(["candidate", "recruiter", "verifier"] as Persona[]).map((persona) => (
          <button
            type="button"
            key={persona}
            aria-pressed={role === persona}
            className={`card bg-base-200 border text-left ${
              role === persona ? "border-primary ring-2 ring-primary" : "border-base-300"
            }`}
            onClick={() => setRole(persona)}
          >
            <div className="card-body p-5">
              <h2 className="card-title capitalize">{persona}</h2>
              <p>
                {persona === "candidate"
                  ? "Be discovered and use application automation when the deployment enables it."
                  : persona === "recruiter"
                    ? "Search and contact eligible candidates after approval."
                    : "Verify consented profile claims after approval."}
              </p>
            </div>
          </button>
        ))}
      </div>
      <div className="alert alert-warning mt-6">
        <span>
          Google access is limited to SSO identity scopes. Application and communication actions
          require their own configured, authorized provider boundaries.
        </span>
      </div>
      {error && (
        <div className="alert alert-error mt-6" role="alert">
          <span>{error}</span>
        </div>
      )}
      <button
        type="button"
        className={`btn btn-primary mt-6 ${!role ? "btn-disabled" : ""}`}
        aria-disabled={!role}
        disabled={!role || saving}
        onClick={() => void startGoogleSignIn()}
      >
        {saving ? "Connecting…" : "Continue with Google"}
      </button>
    </div>
  );
}
