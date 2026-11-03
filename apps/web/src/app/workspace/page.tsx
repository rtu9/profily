"use client";

import { detectUnresolvedPlaceholders } from "@app/domain";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { SafeMarkdown } from "@/components/safe-markdown";
import { api } from "@/lib/api";

const COMMON_TIMEZONES = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
];

interface VersionRecord {
  id: string;
  version: number;
  instructionsMarkdown: string;
  contextText: string;
  createdAt: string;
}

export default function WorkspacePage() {
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Form states
  const [instructionsMarkdown, setInstructionsMarkdown] = useState("");
  const [contextText, setContextText] = useState("");
  const [timezone, setTimezone] = useState("UTC");
  const [automationEnabled, setAutomationEnabled] = useState(false);
  const [version, setVersion] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [gmailConnected, setGmailConnected] = useState(false);
  const [limits, setLimits] = useState({ dailyResearchSessions: 2, dailySends: 3 });

  // Versions modal/list
  const [versions, setVersions] = useState<VersionRecord[]>([]);
  const [showVersionsModal, setShowVersionsModal] = useState(false);

  // Derived execution preview
  const { previewSubject, previewBody } = useMemo(() => {
    let body = instructionsMarkdown;
    if (body.includes("{{USER_CONTEXT}}") && contextText) {
      body = body.replaceAll("{{USER_CONTEXT}}", contextText);
    }
    body = body
      .replaceAll("{{NAME}}", "Alex Rivera")
      .replaceAll("{{name}}", "Alex Rivera")
      .replaceAll("{{COMPANY}}", "Acme Cloud")
      .replaceAll("{{company}}", "Acme Cloud")
      .replaceAll("{{TITLE}}", "VP of Engineering")
      .replaceAll("{{title}}", "VP of Engineering")
      .replaceAll("{{DOMAIN}}", "acmecloud.example")
      .replaceAll("{{domain}}", "acmecloud.example");

    let subject = "Connecting with Alex Rivera at Acme Cloud";
    const headingMatch = body.match(/^#\s+(.+)$/m) || body.match(/^(?:Subject|Re):\s*(.+)$/im);
    if (headingMatch?.[1]) {
      subject = headingMatch[1].trim();
    }

    return { previewSubject: subject, previewBody: body };
  }, [instructionsMarkdown, contextText]);

  // Derived unresolved placeholders - always in sync!
  const placeholders = useMemo(() => {
    return detectUnresolvedPlaceholders(`${previewBody}\n${contextText}`);
  }, [previewBody, contextText]);

  const loadPromptContext = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await api<{
        instructionsMarkdown: string;
        contextText: string;
        timezone: string;
        automationEnabled: boolean;
        version: number;
        updatedAt: string | null;
        placeholders: string[];
        limits: { dailyResearchSessions: number; dailySends: number };
        gmailConnected: boolean;
      }>("me/prompt-context");

      setSignedIn(true);
      setInstructionsMarkdown(data.instructionsMarkdown);
      setContextText(data.contextText);
      setTimezone(data.timezone || "UTC");
      setAutomationEnabled(data.automationEnabled);
      setVersion(data.version);
      setUpdatedAt(data.updatedAt);
      setGmailConnected(data.gmailConnected);
      if (data.limits) setLimits(data.limits);
    } catch {
      setSignedIn(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPromptContext();
  }, [loadPromptContext]);

  async function handleSave() {
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await api<{
        instructionsMarkdown: string;
        contextText: string;
        timezone: string;
        automationEnabled: boolean;
        version: number;
        updatedAt: string;
        placeholders: string[];
        limits: { dailyResearchSessions: number; dailySends: number };
      }>("me/prompt-context", {
        method: "PUT",
        body: JSON.stringify({
          instructionsMarkdown,
          contextText,
          timezone,
        }),
      });

      setVersion(res.version);
      setUpdatedAt(res.updatedAt);
      setAutomationEnabled(res.automationEnabled);
      if (res.limits) setLimits(res.limits);
      setSuccessMsg(`Version v${res.version} saved successfully.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Failed to save prompt context");
    } finally {
      setSaving(false);
    }
  }

  async function loadVersions() {
    try {
      const res = await api<{ versions: VersionRecord[] }>("me/prompt-context/versions");
      setVersions(res.versions || []);
      setShowVersionsModal(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Failed to load version history");
    }
  }

  async function handleRestoreVersion(targetVer: number) {
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await api<{
        restoredFromVersion: number;
        instructionsMarkdown: string;
        contextText: string;
        timezone: string;
        automationEnabled: boolean;
        version: number;
        updatedAt: string;
        placeholders: string[];
      }>("me/prompt-context/restore", {
        method: "POST",
        body: JSON.stringify({ version: targetVer }),
      });

      setInstructionsMarkdown(res.instructionsMarkdown);
      setContextText(res.contextText);
      setTimezone(res.timezone);
      setVersion(res.version);
      setUpdatedAt(res.updatedAt);
      setAutomationEnabled(res.automationEnabled);
      setShowVersionsModal(false);
      setSuccessMsg(
        `Restored content from v${res.restoredFromVersion}. New current version is v${res.version}.`,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Failed to restore version");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleAutomation() {
    setToggling(true);
    setError(null);
    setSuccessMsg(null);
    const nextState = !automationEnabled;

    try {
      const res = await api<{ automationEnabled: boolean }>("me/automation/toggle", {
        method: "POST",
        body: JSON.stringify({ enabled: nextState }),
      });
      setAutomationEnabled(res.automationEnabled);
      setSuccessMsg(
        res.automationEnabled
          ? "Automation enabled. Scheduled runs will execute within your daily limits."
          : "Automation paused. No new outreach dispatches will be claimed.",
      );
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : "Failed to toggle automation";
      if (msg === "unresolved_placeholders") {
        setError(
          "Cannot enable automation with unresolved placeholders. Please resolve all template tags and markers first.",
        );
      } else if (msg === "gmail_not_connected") {
        setError(
          "Cannot enable automation without an active Gmail connection. Please connect Gmail first.",
        );
      } else {
        setError(msg);
      }
    } finally {
      setToggling(false);
    }
  }

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto p-4 sm:p-6">
        <div className="skeleton h-8 w-64 mb-4"></div>
        <div className="skeleton h-4 w-96 mb-8"></div>
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="skeleton h-96 w-full rounded-box"></div>
          <div className="skeleton h-96 w-full rounded-box"></div>
        </div>
      </div>
    );
  }

  if (!signedIn) {
    return (
      <div className="max-w-xl mx-auto p-4 sm:p-8 text-center my-12">
        <div className="card bg-base-200 border border-base-300">
          <div className="card-body items-center gap-4 py-8">
            <div className="badge badge-warning badge-outline">Authentication Required</div>
            <h1 className="text-2xl font-bold text-base-content">Outreach Workspace</h1>
            <p className="text-sm opacity-75 max-w-sm">
              Please sign in with your Google account and connect Gmail to access your personalized
              outreach workspace.
            </p>
            <Link href="/onboarding" className="btn btn-primary btn-sm md:btn-md mt-2">
              Sign in on Onboarding
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-base-300">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-base-content">
              Outreach Workspace
            </h1>
            {version > 0 && <span className="badge badge-outline text-xs">v{version}</span>}
          </div>
          <p className="text-sm opacity-75 mt-1">
            Configure generic objective instructions, business context, and explicit automation
            controls.
          </p>
        </div>

        {/* Global Status Badges & Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {gmailConnected ? (
            <div className="badge badge-success gap-1 text-xs">Gmail Connected</div>
          ) : (
            <Link href="/onboarding" className="badge badge-neutral gap-1 text-xs link link-hover">
              Gmail Disconnected • Connect
            </Link>
          )}

          <div className="badge badge-outline text-xs">
            Free: {limits.dailyResearchSessions} sessions • {limits.dailySends} sends/day
          </div>

          <Link href="/drafts" className="btn btn-outline btn-xs gap-1">
            View Drafts →
          </Link>
        </div>
      </div>

      {/* Notifications */}
      {error && (
        <div className="alert alert-error" role="alert">
          <span>{error}</span>
        </div>
      )}
      {successMsg && (
        <div className="alert alert-success" role="status">
          <span>{successMsg}</span>
        </div>
      )}

      {/* Main Grid: Left Column Editor, Right Column Preview & Automation Controls */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/* Left Column: Markdown & Context Editor */}
        <div className="space-y-4">
          <div className="card bg-base-200 border border-base-300">
            <div className="card-body p-4 sm:p-6 gap-4">
              <div className="flex items-center justify-between">
                <h2 className="card-title text-lg text-base-content">Instructions & Context</h2>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => void loadVersions()}
                >
                  Version history
                </button>
              </div>

              {/* Instructions Markdown Textarea */}
              <div className="form-control">
                <label className="label py-1" htmlFor="instructions-editor">
                  <span className="label-text font-medium">Instructions (Markdown)</span>
                  <span className="label-text-alt text-xs opacity-60">
                    {instructionsMarkdown.length} / 50,000
                  </span>
                </label>
                <textarea
                  id="instructions-editor"
                  className="textarea textarea-bordered h-44 font-mono text-sm leading-relaxed"
                  placeholder="# Reaching out to engineering leaders&#10;&#10;Hi {{NAME}},&#10;&#10;{{USER_CONTEXT}}&#10;&#10;Best regards,&#10;Your Name"
                  value={instructionsMarkdown}
                  onChange={(e) => setInstructionsMarkdown(e.target.value)}
                />
                <span className="text-xs opacity-60 mt-1">
                  Supported tokens: <code className="text-xs">{"{{USER_CONTEXT}}"}</code>,{" "}
                  <code className="text-xs">{"{{NAME}}"}</code>,{" "}
                  <code className="text-xs">{"{{COMPANY}}"}</code>,{" "}
                  <code className="text-xs">{"{{TITLE}}"}</code>.
                </span>
              </div>

              {/* Context Textarea */}
              <div className="form-control">
                <label className="label py-1" htmlFor="context-editor">
                  <span className="label-text font-medium">Objective & Background Context</span>
                  <span className="label-text-alt text-xs opacity-60">
                    {contextText.length} / 50,000
                  </span>
                </label>
                <textarea
                  id="context-editor"
                  className="textarea textarea-bordered h-28 text-sm leading-relaxed"
                  placeholder="Describe your background, product or initiative, target audience guidelines, and relevance criteria."
                  value={contextText}
                  onChange={(e) => setContextText(e.target.value)}
                />
              </div>

              {/* Timezone Selector */}
              <div className="form-control">
                <label className="label py-1" htmlFor="timezone-select">
                  <span className="label-text font-medium">Timezone (IANA)</span>
                </label>
                <select
                  id="timezone-select"
                  className="select select-bordered select-sm w-full"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                >
                  {!COMMON_TIMEZONES.includes(timezone) && (
                    <option value={timezone}>{timezone} (Current)</option>
                  )}
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
                <span className="text-xs opacity-60 mt-1">
                  Daily sending quotas reset according to your configured IANA timezone.
                </span>
              </div>

              {/* Save Button & Metadata */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-base-300">
                <div className="text-xs opacity-60">
                  {updatedAt
                    ? `Last saved: ${new Date(updatedAt).toLocaleTimeString()}`
                    : "Not saved yet"}
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={saving || instructionsMarkdown.trim().length < 10}
                  onClick={() => void handleSave()}
                >
                  {saving ? "Saving…" : "Save Workspace"}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Preview & Automation Control */}
        <div className="space-y-4">
          {/* Automation Control Card */}
          <div className="card bg-base-200 border border-base-300">
            <div className="card-body p-4 sm:p-6 gap-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="card-title text-lg text-base-content">Automation Control</h2>
                  <p className="text-xs opacity-75">
                    Explicitly enable or pause background research and personalized email dispatch.
                  </p>
                </div>
                <div
                  className={`badge ${
                    automationEnabled ? "badge-success" : "badge-neutral"
                  } gap-1 text-xs`}
                >
                  {automationEnabled ? "Active" : "Paused"}
                </div>
              </div>

              <div className="p-3 bg-base-100 rounded-lg border border-base-300 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <span className="text-sm font-medium block">
                    {automationEnabled
                      ? "Outreach automation is running"
                      : "Outreach automation is paused"}
                  </span>
                  <span className="text-xs opacity-70 block">
                    {automationEnabled
                      ? "Jobs are claimed daily per your IANA timezone window."
                      : "No outreach drafts will be generated or dispatched."}
                  </span>
                </div>

                <button
                  type="button"
                  className={`btn btn-sm ${
                    automationEnabled ? "btn-warning btn-outline" : "btn-primary"
                  }`}
                  disabled={toggling || saving}
                  onClick={() => void handleToggleAutomation()}
                >
                  {toggling
                    ? "Updating…"
                    : automationEnabled
                      ? "Pause Automation"
                      : "Enable Automation"}
                </button>
              </div>

              {/* Placeholder warning / readiness alert */}
              {placeholders.length > 0 ? (
                <div className="alert alert-warning text-xs py-2.5" role="alert">
                  <div>
                    <span className="font-semibold block mb-1">
                      Unresolved placeholders detected ({placeholders.length})
                    </span>
                    <div className="flex flex-wrap gap-1 mb-1">
                      {placeholders.map((p, i) => (
                        <span key={i} className="badge badge-sm badge-outline font-mono">
                          {p}
                        </span>
                      ))}
                    </div>
                    <span className="opacity-80">
                      Automation cannot be enabled while unresolved placeholders or TODO markers
                      remain.
                    </span>
                  </div>
                </div>
              ) : instructionsMarkdown.trim().length >= 10 ? (
                <div className="alert alert-success text-xs py-2.5" role="status">
                  <span>✓ All placeholders resolved. Workspace instructions are valid.</span>
                </div>
              ) : null}
            </div>
          </div>

          {/* Live Draft Preview Card */}
          <div className="card bg-base-200 border border-base-300">
            <div className="card-body p-4 sm:p-6 gap-3">
              <div className="flex items-center justify-between border-b border-base-300 pb-2">
                <div>
                  <h2 className="card-title text-lg text-base-content">Execution Preview</h2>
                  <p className="text-xs opacity-75">
                    Realistic 1-to-1 draft formatted with your instructions and sample contact
                    evidence.
                  </p>
                </div>
                <div className="badge badge-outline text-xs">Sample Lead</div>
              </div>

              {/* Simulated Email Envelope */}
              <div className="bg-base-100 p-3 rounded-lg border border-base-300 space-y-1.5 text-xs">
                <div className="flex gap-2">
                  <span className="font-semibold opacity-60 w-16">To:</span>
                  <span className="font-mono">
                    Alex Rivera &lt;alex.rivera@acmecloud.example&gt;
                  </span>
                </div>
                <div className="flex gap-2">
                  <span className="font-semibold opacity-60 w-16">Role:</span>
                  <span>VP of Engineering at Acme Cloud</span>
                </div>
                <div className="flex gap-2">
                  <span className="font-semibold opacity-60 w-16">Subject:</span>
                  <span className="font-semibold text-base-content">{previewSubject}</span>
                </div>
              </div>

              {/* Rendered Safe Markdown Body */}
              <div className="p-4 bg-base-100 rounded-lg border border-base-300 min-h-[160px]">
                <SafeMarkdown content={previewBody} />
              </div>

              {/* Source Evidence Mockup */}
              <div className="text-xs opacity-60 pt-1">
                Evidence: Discovered from Acme Cloud public engineering leadership directory.
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Version History Modal */}
      {showVersionsModal && (
        <div className="modal modal-open" role="dialog" aria-modal="true">
          <div className="modal-box bg-base-200 border border-base-300 max-w-xl">
            <h3 className="font-bold text-lg mb-2">Version History</h3>
            <p className="text-xs opacity-75 mb-4">
              Inspect and restore previous versions of your instructions and context.
            </p>
            {versions.length === 0 ? (
              <p className="text-sm italic opacity-60">No previous versions saved yet.</p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {versions.map((ver) => (
                  <div
                    key={ver.id}
                    className="p-3 bg-base-100 rounded-lg border border-base-300 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="badge badge-sm badge-outline">v{ver.version}</span>
                        <span className="text-xs opacity-60">
                          {new Date(ver.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-xs opacity-80 line-clamp-1 mt-1 font-mono">
                        {ver.instructionsMarkdown.slice(0, 80)}…
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-xs"
                      disabled={saving}
                      onClick={() => void handleRestoreVersion(ver.version)}
                    >
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="modal-action">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowVersionsModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
