import Link from "next/link";

type Module = {
  title: string;
  description: string;
  href?: string;
  status?: string;
};

const modules: Module[] = [
  {
    title: "Outreach automation operations",
    description:
      "Global dispatch controls, emergency pause, tenant queue health, and multi-tenant lease monitoring.",
    href: "/admin/operations",
  },
  {
    title: "Profile schema",
    description:
      "Create profile fields and control field state, visibility, recruiter filtering and matching.",
    href: "/admin/schema",
  },
  {
    title: "Plans",
    description:
      "Create runtime plans with application-owned periods and version pricing without redeploying.",
    href: "/admin/plans",
  },
  {
    title: "Coupons",
    description:
      "Create application-enforced promotions with validity, usage and subscription-cycle limits.",
    href: "/admin/coupons",
  },
  {
    title: "Payment integrations",
    description:
      "Configure encrypted Razorpay/RazorpayX credentials and explicitly gate BGV collection and disbursement.",
    href: "/admin/integrations",
  },
  {
    title: "BGV commission & SLA",
    description:
      "Version commission policy, quote lifetime, requester deadlines and refund behavior without redeployment.",
    href: "/admin/verification-commercial",
  },
  {
    title: "Verifier payouts",
    description:
      "Reconcile verifier payables and submit RazorpayX disbursement batches under the capability gate.",
    href: "/admin/payouts",
  },
  {
    title: "Moderation and approvals",
    description:
      "Approve, suspend or reject recruiter and verifier accounts before they receive privileged product access.",
    href: "/admin/moderation",
  },
  {
    title: "Job feed & application health",
    description:
      "Job-feed and worker health are currently operated through deployment telemetry and provider/queue health signals.",
    status: "Operational tooling",
  },
  {
    title: "Queue policy",
    description:
      "Worker concurrency, deadlines and retry limits are deployment configuration until a dedicated runtime settings UI is added.",
    status: "Deployment configuration",
  },
  {
    title: "AI",
    description:
      "AgentOrbit endpoint/key/model selection remains server-side deployment configuration; secrets are never exposed to the browser.",
    status: "Deployment configuration",
  },
];

export default function Admin() {
  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6">
      <h1 className="text-3xl sm:text-4xl font-bold">Admin control plane</h1>
      <p className="opacity-70 mb-6">
        Commercial policy, schema, integrations, approvals and financial controls are managed here.
      </p>
      <div className="grid md:grid-cols-2 gap-4">
        {modules.map((module) => (
          <section key={module.title} className="card bg-base-200 border border-base-300">
            <div className="card-body">
              <h2 className="card-title">{module.title}</h2>
              <p>{module.description}</p>
              {module.href ? (
                <Link href={module.href} className="btn btn-sm btn-outline w-fit">
                  Configure
                </Link>
              ) : (
                <span className="badge badge-outline w-fit">{module.status}</span>
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
