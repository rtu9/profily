import { branding } from "@/lib/branding";
import { FeedbackActions } from "./feedback-actions";

export function Footer() {
  return (
    <footer className="border-t border-base-300 bg-base-200 mt-10">
      <div className="max-w-6xl mx-auto p-6 flex flex-col sm:flex-row gap-4 sm:items-center sm:justify-between">
        <p className="text-sm opacity-70">
          © {new Date().getFullYear()} {branding.name}
        </p>
        <FeedbackActions />
      </div>
    </footer>
  );
}
