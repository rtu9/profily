"use client";

import { useEffect, useState } from "react";
import { branding, type SupportedTheme } from "@/lib/branding";

export function ThemeSelect() {
  const [theme, setTheme] = useState<SupportedTheme>(branding.defaultTheme);
  const [storageMessage, setStorageMessage] = useState("");

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(`${branding.slug}:theme`);
    } catch {
      setStorageMessage("Theme preference could not be read from browser storage.");
    }

    const next =
      saved && branding.supportedThemes.includes(saved as SupportedTheme)
        ? (saved as SupportedTheme)
        : branding.defaultTheme;
    setTheme(next);
    document.documentElement.dataset.theme = next;
  }, []);

  function update(next: SupportedTheme) {
    setTheme(next);
    document.documentElement.dataset.theme = next;

    try {
      window.localStorage.setItem(`${branding.slug}:theme`, next);
      setStorageMessage("");
    } catch {
      setStorageMessage("Theme changed for this visit but could not be saved.");
    }
  }

  return (
    <label className="form-control" aria-label="Theme">
      <select
        className="select select-bordered select-sm"
        value={theme}
        onChange={(event) => update(event.target.value as SupportedTheme)}
      >
        {branding.supportedThemes.map((item) => (
          <option key={item} value={item}>
            {item}
          </option>
        ))}
      </select>
      {storageMessage ? (
        <span className="sr-only" role="status" aria-live="polite">
          {storageMessage}
        </span>
      ) : null}
    </label>
  );
}
