"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";

interface DispatcherSettings {
  batchSize: number;
  intervalSeconds: number;
  runIntervalHours: number;
  leaseSeconds: number;
  maxAttempts: number;
  dailyResearchSessions?: number;
  dailySends?: number;
}

interface TenantItem {
  identityId: string;
  email: string;
  tier: string;
  timezone: string;
  automationEnabled: boolean;
  gmailStatus: string;
  nextEligibleRunAt: string | null;
  lastRunAt: string | null;
  consecutiveFailures: number;
  todaySendsCount: number;
  todayResearchCount: number;
}

interface JobItem {
  id: string;
  identityId: string;
  tenantEmail: string;
  status: string;
  stage: string;
  attemptCount: number;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  leaseExpiresAt: string | null;
  createdAt: string;
}

interface OperationsData {
  emergencyStop: boolean;
  settings: DispatcherSettings;
  tenants: TenantItem[];
  recentJobs: JobItem[];
}

export default function AdminOperationsPage() {
  const [data, setData] = useState<OperationsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<"unauthenticated" | "forbidden" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const loadOperations = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api<OperationsData>("admin/outreach/operations");
      setData(res);
      setAuthError(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes("401") ||
        msg.includes("Authentication required") ||
        msg.includes("unauthorized")
      ) {
        setAuthError("unauthenticated");
      } else if (
        msg.includes("403") ||
        msg.includes("Forbidden") ||
        msg.includes("forbidden") ||
        msg.includes("Permission denied")
      ) {
        setAuthError("forbidden");
      } else {
        setActionError(msg);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOperations();
  }, [loadOperations]);

  async function handleToggleEmergencyStop(targetState: boolean) {
    setBusyAction("emergency-stop");
    setActionError(null);
    setActionMessage(null);
    try {
      await api("admin/outreach/emergency-stop", {
        method: "POST",
        body: JSON.stringify({ enabled: targetState }),
      });
      setActionMessage(
        targetState
          ? "Global emergency stop activated. All background dispatching is paused."
          : "Global emergency stop deactivated. Background dispatching resumed.",
      );
      await loadOperations();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "Failed to toggle emergency stop");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleToggleTenantPause(identityId: string, currentEnabled: boolean) {
    setBusyAction(`tenant-${identityId}`);
    setActionError(null);
    setActionMessage(null);
    const newEnabled = !currentEnabled;
    try {
      await api(`admin/outreach/tenants/${encodeURIComponent(identityId)}/pause`, {
        method: "POST",
        body: JSON.stringify({ enabled: newEnabled }),
      });
      setActionMessage(newEnabled ? "Tenant automation resumed." : "Tenant automation paused.");
      await loadOperations();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "Failed to toggle tenant pause");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRunDispatcherTick() {
    setBusyAction("dispatcher-tick");
    setActionError(null);
    setActionMessage(null);
    try {
      const res = await api<{ dispatchedCount: number; emergencyStop: boolean }>(
        "internal/outreach/dispatcher/tick",
        {
          method: "POST",
          body: JSON.stringify({ batchSize: 10 }),
        },
      );
      setActionMessage(
        `Dispatcher tick executed: ${res.dispatchedCount} tenant(s) claimed and dispatched.`,
      );
      await loadOperations();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "Failed to run dispatcher tick");
    } finally {
      setBusyAction(null);
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-[50vh]">
        <span
          className="loading loading-spinner loading-lg text-primary"
          aria-label="Loading operations data"
        ></span>
      </div>
    );
  }

  if (authError === "unauthenticated") {
    return (
      <div className="max-w-xl mx-auto p-4 sm:p-8 text-center my-12">
        <div className="card bg-base-200 border border-base-300">
          <div className="card-body items-center gap-4 py-8">
            <div className="badge badge-warning badge-outline">Authentication Required</div>
            <h1 className="text-2xl font-bold text-base-content">Admin Operations</h1>
            <p className="text-sm opacity-75 max-w-sm">
              Please sign in with your Google account to access operational control screens.
            </p>
            <Link href="/onboarding" className="btn btn-primary btn-sm md:btn-md mt-2">
              Sign in on Onboarding
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (authError === "forbidden") {
    return (
      <div className="max-w-xl mx-auto p-4 sm:p-8 text-center my-12">
        <div className="card bg-base-200 border border-error/30">
          <div className="card-body items-center gap-4 py-8">
            <div className="badge badge-error badge-outline">Access Denied</div>
            <h1 className="text-2xl font-bold text-error">Admin Privileges Required</h1>
            <p className="text-sm opacity-75 max-w-sm">
              This operational screen is restricted to platform administrators. Your account does
              not have admin permissions.
            </p>
            <Link href="/workspace" className="btn btn-outline btn-sm md:btn-md mt-2">
              Return to Workspace
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isEmergencyStop = data?.emergencyStop ?? false;

  return (
    <main className="container mx-auto px-4 py-8 max-w-6xl space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Link href="/admin" className="text-xs opacity-60 hover:underline">
              Admin
            </Link>
            <span className="text-xs opacity-40">/</span>
            <span className="text-xs opacity-80">Operations</span>
          </div>
          <h1 className="text-3xl font-bold tracking-tight">Outreach Operations</h1>
          <p className="text-sm text-base-content/70 mt-1">
            Multi-tenant background dispatcher, queue worker health, lease recovery, and emergency
            safety controls.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => void loadOperations()}
            className="btn btn-outline btn-sm"
            disabled={busyAction !== null}
          >
            Refresh
          </button>
          <button
            id="btn-run-dispatcher-tick"
            onClick={handleRunDispatcherTick}
            className="btn btn-primary btn-sm"
            disabled={busyAction !== null || isEmergencyStop}
          >
            {busyAction === "dispatcher-tick" ? (
              <span className="loading loading-spinner loading-xs"></span>
            ) : null}
            Run Dispatcher Batch Now
          </button>
        </div>
      </div>

      {/* Emergency Stop Banner */}
      {isEmergencyStop ? (
        <div
          id="emergency-stop-alert"
          className="alert alert-error shadow-lg flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4"
          role="alert"
        >
          <div>
            <div className="font-bold text-lg flex items-center gap-2">
              <span className="badge badge-sm badge-error border-white">HALTED</span>
              Global Emergency Stop is ACTIVE
            </div>
            <div className="text-sm opacity-90">
              All background dispatching and queue workers are paused platform-wide. No tenant
              outreach will execute.
            </div>
          </div>
          <button
            id="btn-toggle-emergency-stop"
            onClick={() => handleToggleEmergencyStop(false)}
            className="btn btn-sm btn-outline border-white text-white hover:bg-white hover:text-error"
            disabled={busyAction === "emergency-stop"}
          >
            {busyAction === "emergency-stop" ? (
              <span className="loading loading-spinner loading-xs"></span>
            ) : null}
            Resume Global Operations
          </button>
        </div>
      ) : (
        <div className="alert alert-info shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <div className="font-semibold text-sm">Global Dispatcher Active</div>
            <div className="text-xs opacity-80">
              Background scheduler runs periodically to claim due tenants within bounded batches.
            </div>
          </div>
          <button
            id="btn-toggle-emergency-stop"
            onClick={() => handleToggleEmergencyStop(true)}
            className="btn btn-sm btn-error btn-outline"
            disabled={busyAction === "emergency-stop"}
          >
            {busyAction === "emergency-stop" ? (
              <span className="loading loading-spinner loading-xs"></span>
            ) : null}
            Activate Emergency Stop
          </button>
        </div>
      )}

      {/* Notifications */}
      {actionMessage && (
        <div className="alert alert-success text-sm py-2" role="status">
          <span>{actionMessage}</span>
        </div>
      )}
      {actionError && (
        <div className="alert alert-error text-sm py-2" role="alert">
          <span>{actionError}</span>
        </div>
      )}

      {/* Dispatcher Policy Settings Card */}
      {data?.settings && (
        <div className="card bg-base-200 border border-base-300">
          <div className="card-body p-4 sm:p-6">
            <h2 className="card-title text-base">Scheduler Configuration (Owner Managed)</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-2">
              <div className="bg-base-100 p-3 rounded-box border border-base-300">
                <div className="text-xs opacity-60">Batch Size</div>
                <div className="text-xl font-bold mt-1">{data.settings.batchSize}</div>
                <div className="text-[11px] opacity-50">tenants / tick</div>
              </div>
              <div className="bg-base-100 p-3 rounded-box border border-base-300">
                <div className="text-xs opacity-60">Tick Interval</div>
                <div className="text-xl font-bold mt-1">{data.settings.intervalSeconds}s</div>
                <div className="text-[11px] opacity-50">global cadence</div>
              </div>
              <div className="bg-base-100 p-3 rounded-box border border-base-300">
                <div className="text-xs opacity-60">Tenant Run Interval</div>
                <div className="text-xl font-bold mt-1">{data.settings.runIntervalHours}h</div>
                <div className="text-[11px] opacity-50">elapsed hours</div>
              </div>
              <div className="bg-base-100 p-3 rounded-box border border-base-300">
                <div className="text-xs opacity-60">Lease Duration</div>
                <div className="text-xl font-bold mt-1">{data.settings.leaseSeconds}s</div>
                <div className="text-[11px] opacity-50">atomic claim lock</div>
              </div>
              <div className="bg-base-100 p-3 rounded-box border border-base-300">
                <div className="text-xs opacity-60">Max Attempts</div>
                <div className="text-xl font-bold mt-1">{data.settings.maxAttempts}</div>
                <div className="text-[11px] opacity-50">then dead-letter</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tenants Table */}
      <div className="card bg-base-200 border border-base-300">
        <div className="card-body p-4 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="card-title text-lg">
                Tenant Schedulers ({data?.tenants?.length ?? 0})
              </h2>
              <p className="text-xs opacity-70">
                Monitors per-tenant schedules, Gmail connection readiness, and automation states.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="table table-sm w-full">
              <thead>
                <tr>
                  <th>Tenant Email</th>
                  <th>Tier</th>
                  <th>Gmail</th>
                  <th>Automation</th>
                  <th>Today&apos;s Usage</th>
                  <th>Next Eligible Run</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data?.tenants && data.tenants.length > 0 ? (
                  data.tenants.map((t) => (
                    <tr key={t.identityId} id={`tenant-row-${t.identityId}`}>
                      <td className="font-medium text-xs sm:text-sm">{t.email}</td>
                      <td>
                        <span className="badge badge-ghost badge-xs sm:badge-sm">
                          {t.tier || "Free"}
                        </span>
                      </td>
                      <td>
                        {t.gmailStatus === "connected" ? (
                          <span className="badge badge-success badge-xs sm:badge-sm">
                            Connected
                          </span>
                        ) : (
                          <span className="badge badge-ghost badge-xs sm:badge-sm opacity-60">
                            Disconnected
                          </span>
                        )}
                      </td>
                      <td>
                        {t.automationEnabled ? (
                          <span className="badge badge-success badge-xs sm:badge-sm">Active</span>
                        ) : (
                          <span className="badge badge-warning badge-xs sm:badge-sm">Paused</span>
                        )}
                      </td>
                      <td className="text-xs">
                        <div>
                          Sends: <span className="font-semibold">{t.todaySendsCount ?? 0}</span> / 3
                        </div>
                        <div className="opacity-70">
                          Research:{" "}
                          <span className="font-semibold">{t.todayResearchCount ?? 0}</span> / 2
                        </div>
                      </td>
                      <td className="text-xs">
                        {t.nextEligibleRunAt ? (
                          <span title={new Date(t.nextEligibleRunAt).toISOString()}>
                            {new Date(t.nextEligibleRunAt).toLocaleString()}
                          </span>
                        ) : (
                          <span className="opacity-50">Immediate / Not run</span>
                        )}
                      </td>
                      <td>
                        <button
                          id={`btn-pause-${t.identityId}`}
                          onClick={() => handleToggleTenantPause(t.identityId, t.automationEnabled)}
                          className={`btn btn-xs ${
                            t.automationEnabled
                              ? "btn-warning btn-outline"
                              : "btn-success btn-outline"
                          }`}
                          disabled={busyAction === `tenant-${t.identityId}`}
                        >
                          {busyAction === `tenant-${t.identityId}` ? (
                            <span className="loading loading-spinner loading-xs"></span>
                          ) : t.automationEnabled ? (
                            "Pause"
                          ) : (
                            "Resume"
                          )}
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="text-center py-6 opacity-60 text-sm">
                      No outreach tenants found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Recent Runs and Leases Table */}
      <div className="card bg-base-200 border border-base-300">
        <div className="card-body p-4 sm:p-6">
          <div className="mb-4">
            <h2 className="card-title text-lg">
              Recent Runs & Leases ({data?.recentJobs?.length ?? 0})
            </h2>
            <p className="text-xs opacity-70">
              Audit log of atomic stage leases, queue worker execution checkpoints, and poison
              message handling.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="table table-sm w-full">
              <thead>
                <tr>
                  <th>Run ID</th>
                  <th>Tenant</th>
                  <th>Status</th>
                  <th>Stage</th>
                  <th>Attempts</th>
                  <th>Lease Expiry</th>
                  <th>Created At</th>
                </tr>
              </thead>
              <tbody>
                {data?.recentJobs && data.recentJobs.length > 0 ? (
                  data.recentJobs.map((r) => (
                    <tr key={r.id}>
                      <td className="font-mono text-xs" title={r.id}>
                        {r.id.slice(0, 8)}…
                      </td>
                      <td className="text-xs">{r.tenantEmail}</td>
                      <td>
                        {r.status === "completed" && (
                          <span className="badge badge-success badge-xs">completed</span>
                        )}
                        {r.status === "claimed" && (
                          <span className="badge badge-info badge-xs">claimed</span>
                        )}
                        {r.status === "queued" && (
                          <span className="badge badge-warning badge-xs">queued</span>
                        )}
                        {r.status === "dead_letter" && (
                          <span className="badge badge-error badge-xs">dead_letter</span>
                        )}
                        {r.status === "failed" && (
                          <span className="badge badge-error badge-xs">failed</span>
                        )}
                      </td>
                      <td className="text-xs font-mono">{r.stage}</td>
                      <td className="text-xs">{r.attemptCount}</td>
                      <td className="text-xs font-mono">
                        {r.leaseExpiresAt ? (
                          new Date(r.leaseExpiresAt) > new Date() ? (
                            <span className="text-info font-medium">
                              Active (until {new Date(r.leaseExpiresAt).toLocaleTimeString()})
                            </span>
                          ) : (
                            <span className="opacity-50">Expired</span>
                          )
                        ) : (
                          <span className="opacity-40">None</span>
                        )}
                      </td>
                      <td className="text-xs opacity-70">
                        {new Date(r.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="text-center py-6 opacity-60 text-sm">
                      No outreach runs recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Strict Privacy Invariant Notice */}
      <div className="card bg-base-100 border border-base-300">
        <div className="card-body p-4 sm:p-5 flex flex-row items-center gap-4">
          <div className="badge badge-info badge-outline shrink-0">Privacy Guard</div>
          <p className="text-xs opacity-75">
            <strong>Tenant Privacy Invariant:</strong> Refresh tokens, client secrets, mailbox
            bodies, recipient contact details, and private prompts/context are strictly excluded
            from Operations and Admin views, APIs, and logs.
          </p>
        </div>
      </div>
    </main>
  );
}
