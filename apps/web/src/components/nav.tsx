import Link from "next/link";
import { branding } from "@/lib/branding";
import { ThemeSelect } from "./theme-select";

const links = [
  ["How it works", "/#how-it-works"],
  ["Use cases", "/#use-cases"],
  ["Workspace", "/workspace"],
  ["Drafts", "/drafts"],
  ["Connect Gmail", "/onboarding"],
] as const;

export function Nav() {
  return (
    <nav
      className="navbar bg-base-200 border-b border-base-300 sticky top-0 z-20 px-2 md:px-4"
      aria-label="Primary navigation"
    >
      <div className="navbar-start min-w-0">
        <Link className="btn btn-ghost text-lg md:text-xl truncate max-w-48 md:max-w-none" href="/">
          {branding.name}
        </Link>
      </div>
      <div className="navbar-end gap-2">
        <div className="hidden lg:flex items-center gap-1">
          {links.map(([label, href]) => (
            <Link key={href} className="btn btn-ghost btn-sm" href={href}>
              {label}
            </Link>
          ))}
          <ThemeSelect />
        </div>
        <details className="dropdown dropdown-end lg:hidden">
          <summary className="btn btn-ghost btn-sm" aria-label="Open navigation menu">
            Menu
          </summary>
          <div className="dropdown-content mt-3 z-30 p-3 shadow bg-base-200 border border-base-300 rounded-box w-56">
            <div className="flex flex-col gap-1">
              {links.map(([label, href]) => (
                <Link key={href} className="btn btn-ghost btn-sm justify-start" href={href}>
                  {label}
                </Link>
              ))}
              <div className="pt-2">
                <ThemeSelect />
              </div>
            </div>
          </div>
        </details>
      </div>
    </nav>
  );
}
