"use client";

import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";

export default function Onboarding() {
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
  const gmailExchangeStarted = useRef(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // Check for Gmail OAuth callback params
    const code = params.get("code");
    const state = params.get("state");
    if (code && state && !gmailExchangeStarted.current) {
      gmailExchangeStarted.current = true;
      // Remove one-time OAuth parameters BEFORE the network call. Failure
      // paths must not retain the code/state in history or outgoing referrers.
      window.history.replaceState({}, document.title, window.location.pathname);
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
        })
        .catch((cause) => {
          setError(cause instanceof Error ? cause.message : "Gmail connection failed");
        })
        .finally(() => setSaving(false));
      return;
    }
    if (gmailExchangeStarted.current) return;
    if (params.has("error")) {
      window.history.replaceState({}, document.title, window.location.pathname);
      setError("Gmail permission was not granted. You can retry from this page.");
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
      .catch((cause) => {
        setSignedIn(false);
        if (!(cause instanceof ApiError && cause.status === 401)) {
          setError("We could not check your connection. Please refresh and try again.");
        }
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
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`${apiBase}/auth/sign-in/social`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: "google",
          callbackURL: `${window.location.origin}/onboarding`,
        }),
      });
      const body = (await response.json().catch(() => null)) as {
        url?: string;
        error?: { message?: string };
      } | null;
      if (!response.ok || !body?.url) {
        throw new Error("Google sign-in is unavailable. Please try again in a moment.");
      }
      window.location.assign(body.url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start Google sign-in");
      setSaving(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto p-4 sm:p-6">
      <h1 className="text-3xl font-bold mb-3">Set up your outreach</h1>
      <p className="opacity-75 mb-6">
        Sign in, connect Gmail sending, then add your background and outreach instructions. Nothing
        is sent until you enable automation.
      </p>
      {!signedIn && (
        <section className="card bg-base-200 border border-base-300 mb-6">
          <div className="card-body gap-4">
            <h2 className="card-title">1. Sign in with Google</h2>
            <p>
              Use the Google account you want to connect. Signing in identifies you; permission to
              send email is a separate step.
            </p>
            <button
              type="button"
              className="btn btn-primary w-fit"
              disabled={saving}
              onClick={() => void startGoogleSignIn()}
            >
              {saving ? "Connecting…" : "Continue with Google"}
            </button>
          </div>
        </section>
      )}
      <div className="card bg-base-200 border border-base-300 mb-8">
        <div className="card-body gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="card-title text-xl">2. Connect Gmail sending</h2>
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
                  Please sign in with your Google account above before authorizing Gmail sending.
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="alert alert-error mt-6" role="alert">
          <span>{error}</span>
        </div>
      )}
      <section className="mt-6">
        <h2 className="text-xl font-semibold">3. Tell us what you want to achieve</h2>
        <p className="mt-2 opacity-75">
          In your workspace, add your background, audience, goal and tone. Review your instructions
          before enabling outreach.
        </p>
        {gmailInfo?.connected && (
          <a href="/workspace" className="btn btn-primary mt-4">
            Set up my workspace
          </a>
        )}
      </section>
    </div>
  );
}
