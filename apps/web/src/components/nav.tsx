import Link from "next/link";
import { branding } from "@/lib/branding";
export function Nav() {
  return (
    <div className="navbar bg-base-200 border-b border-base-300 sticky top-0 z-20">
      <div className="navbar-start">
        <Link className="btn btn-ghost text-xl" href="/">
          {branding.name}
        </Link>
      </div>
      <div className="navbar-end gap-2">
        <Link className="btn btn-ghost btn-sm" href="/candidate">
          Candidate
        </Link>
        <Link className="btn btn-ghost btn-sm" href="/recruiter">
          Recruiter
        </Link>
        <Link className="btn btn-ghost btn-sm" href="/verification">
          Verification
        </Link>
        <Link className="btn btn-ghost btn-sm" href="/admin">
          Admin
        </Link>
      </div>
    </div>
  );
}
