"use client";

import { useEffect, useState } from "react";

type Theme = "light" | "dark";

function systemTheme(): Theme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem("dcm-theme");
    } catch {
      // Keep the system theme when browser storage is unavailable.
    }
    const initial = saved === "light" || saved === "dark" ? saved : systemTheme();
    setTheme(initial);
    document.documentElement.dataset.theme = initial;
  }, []);

  function toggleTheme() {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      window.localStorage.setItem("dcm-theme", next);
    } catch {
      // The current page still adopts the selected theme.
    }
  }

  return (
    <button className="theme-button" type="button" onClick={toggleTheme} aria-label={`Activar tema ${theme === "light" ? "oscuro" : "claro"}`} aria-pressed={theme === "dark"}>
      <span aria-hidden="true">{theme === "light" ? "Oscuro" : "Claro"}</span>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        {theme === "light" ? (
          <path d="M20.5 15.2A8.5 8.5 0 0 1 8.8 3.5 8.5 8.5 0 1 0 20.5 15.2Z" />
        ) : (
          <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></>
        )}
      </svg>
    </button>
  );
}
