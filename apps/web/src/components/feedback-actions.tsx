"use client";

import { useEffect, useState } from "react";
import { branding } from "@/lib/branding";

function xHandle(url: string | null): string | null {
  if (!url) return null;
  try {
    const part = new URL(url).pathname.split("/").filter(Boolean)[0];
    return part ? `@${part}` : null;
  } catch {
    return null;
  }
}

export function FeedbackActions() {
  const [pageUrl, setPageUrl] = useState("");
  useEffect(() => setPageUrl(window.location.href), []);

  const handle = xHandle(branding.xUrl);
  const template = `Feedback for ${branding.name}${handle ? ` (${handle})` : ""}: `;
  const xIntent =
    branding.xUrl && pageUrl
      ? `https://x.com/intent/post?text=${encodeURIComponent(template)}&url=${encodeURIComponent(pageUrl)}`
      : null;
  const linkedinIntent =
    branding.linkedinUrl && pageUrl
      ? `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(pageUrl)}`
      : null;

  if (!branding.contactEmail && !branding.xUrl && !branding.linkedinUrl) return null;

  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Feedback options">
      <span className="text-sm opacity-70">Feedback</span>
      {branding.contactEmail && (
        <a
          className="link link-hover text-sm"
          href={`mailto:${branding.contactEmail}?subject=${encodeURIComponent(`${branding.name} feedback`)}&body=${encodeURIComponent(template)}`}
        >
          Email
        </a>
      )}
      {xIntent && (
        <a
          className="link link-hover text-sm"
          href={xIntent}
          target="_blank"
          rel="noopener noreferrer"
        >
          X
        </a>
      )}
      {linkedinIntent && (
        <a
          className="link link-hover text-sm"
          href={linkedinIntent}
          target="_blank"
          rel="noopener noreferrer"
        >
          LinkedIn
        </a>
      )}
    </div>
  );
}
