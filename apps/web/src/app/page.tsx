import Link from "next/link";
import { branding } from "@/lib/branding";

const demoMode = process.env.NEXT_PUBLIC_APP_MODE === "demo";

export default function Home() {
  return (
    <div>
      <section className="hero min-h-[72vh] bg-base-200">
        <div className="hero-content text-center">
          <div className="max-w-3xl">
            <div className="badge badge-primary badge-outline mb-5">
              Hiring without the apply button
            </div>
            <h1 className="text-5xl md:text-7xl font-bold">{branding.tagline || branding.name}</h1>
            <p className="py-6 text-lg opacity-80">
              Candidates maintain one structured profile. Recruiters discover eligible people
              through explicit filters. Automated application workers handle eligible jobs
              synchronized from the configured external job feed for opted-in candidates.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/onboarding" className="btn btn-primary">
                Create profile
              </Link>
              <Link href="/recruiter" className="btn btn-outline">
                {demoMode ? "Explore recruiter demo" : "Recruiter search"}
              </Link>
            </div>
          </div>
        </div>
      </section>
      <section className="max-w-6xl mx-auto p-6 grid md:grid-cols-3 gap-4">
        <div className="card bg-base-200">
          <div className="card-body">
            <h2 className="card-title">Candidates</h2>
            <p>
              One authoritative structured profile, application automation, verification
              attestations, exclusions, and history.
            </p>
          </div>
        </div>
        <div className="card bg-base-200">
          <div className="card-body">
            <h2 className="card-title">Recruiters</h2>
            <p>
              Deterministic field filters, normalized keyword search, ranked candidates, outreach
              and scoped verification requests.
            </p>
          </div>
        </div>
        <div className="card bg-base-200">
          <div className="card-body">
            <h2 className="card-title">Verifiers</h2>
            <p>
              Consent-based verification tickets with scoped access, evidence, discrepancy reasons
              and expiring attestations.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
