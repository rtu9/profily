import Link from "next/link";

const modules = [
  [
    "Profile schema",
    "Create fields; enabled, disabled or mandatory; types, limits, visibility and matching.",
    "/admin",
  ],
  [
    "Plans",
    "Create runtime plans with arbitrary Dodo-supported periods and version pricing without redeploying.",
    "/admin/plans",
  ],
  [
    "Coupons",
    "Create Dodo-backed promotions with validity, usage and subscription-cycle limits.",
    "/admin/coupons",
  ],
  [
    "Dodo integration",
    "Configure the owner's Dodo credentials and explicitly gate BGV charging after provider approval.",
    "/admin/integrations",
  ],
  [
    "BGV commission & SLA",
    "Version commission policy, quote lifetime, requester deadlines and refund behavior without redeployment.",
    "/admin/verification-commercial",
  ],
  [
    "Verifier payouts",
    "Reconcile verifier payables and submit Dodo-only provider disbursement batches when the Dodo Distribution capability is available.",
    "/admin/payouts",
  ],
  [
    "Job feed & application health",
    "Monitor upstream job synchronization, application-site health, blueprint drift and circuit breakers.",
    "/admin",
  ],
  [
    "Queue policy",
    "Public per-candidate cap, worker concurrency, application deadline and retry policy.",
    "/admin",
  ],
  [
    "AI",
    "AgentOrbit endpoint/key/model and Premium model policy; secrets remain server-side.",
    "/admin",
  ],
  [
    "Moderation",
    "Recruiter/verifier approval, reports, suspensions, outreach abuse controls and audit logs.",
    "/admin",
  ],
] as const;

export default function Admin() {
  return (
    <div className="max-w-6xl mx-auto p-6">
      <h1 className="text-4xl font-bold">Admin control plane</h1>
      <p className="opacity-70 mb-6">
        Commercial policy, field schema, queues, job feeds, plans and safety controls are
        data-driven.
      </p>
      <div className="grid md:grid-cols-2 gap-4">
        {modules.map(([title, description, href]) => (
          <div key={title} className="card bg-base-200 border border-base-300">
            <div className="card-body">
              <h2 className="card-title">{title}</h2>
              <p>{description}</p>
              <Link href={href} className="btn btn-sm btn-outline w-fit">
                Configure
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
