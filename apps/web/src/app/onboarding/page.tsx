"use client";
import { useState } from "react";
export default function Onboarding() {
  const [role, setRole] = useState<string | null>(null);
  return (
    <div className="max-w-3xl mx-auto p-6">
      <h1 className="text-4xl font-bold mb-2">Choose your account role</h1>
      <p className="opacity-70 mb-6">
        One Gmail identity can have exactly one role. This choice is permanent for that identity.
      </p>
      <div className="grid md:grid-cols-3 gap-3">
        {["candidate", "recruiter", "verifier"].map((x) => (
          <button
            type="button"
            key={x}
            className={`card bg-base-200 border text-left ${role === x ? "border-primary" : "border-base-300"}`}
            onClick={() => setRole(x)}
          >
            <div className="card-body">
              <h2 className="card-title capitalize">{x}</h2>
              <p>
                {x === "candidate"
                  ? "Be discovered and optionally auto-apply."
                  : x === "recruiter"
                    ? "Search and contact eligible candidates."
                    : "Verify consented profile claims."}
              </p>
            </div>
          </button>
        ))}
      </div>
      <div className="alert alert-warning mt-6">
        <span>
          Connecting Gmail grants mailbox access used for application OTP/reset flows and
          in-platform email. Public launch requires Google restricted-scope review.
        </span>
      </div>
      <button type="button" className="btn btn-primary mt-6" disabled={!role}>
        Continue with Gmail
      </button>
    </div>
  );
}
