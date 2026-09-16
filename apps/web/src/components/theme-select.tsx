"use client";

import { useEffect, useState } from "react";
import { branding, type SupportedTheme } from "@/lib/branding";

export function ThemeSelect() {
  const [theme, setTheme] = useState<SupportedTheme>(branding.defaultTheme);
  useEffect(() => {
    const saved = localStorage.getItem(`${branding.slug}:theme`) as SupportedTheme | null;
    const next = saved && branding.supportedThemes.includes(saved) ? saved : branding.defaultTheme;
    setTheme(next);
    document.documentElement.dataset.theme = next;
  }, []);
  function update(next: SupportedTheme) {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    localStorage.setItem(`${branding.slug}:theme`, next);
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
    </label>
  );
}
