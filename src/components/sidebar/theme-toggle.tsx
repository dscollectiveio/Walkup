"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

const KEY = "walkup.theme";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}
const isDark = () => document.documentElement.dataset.theme === "dark";
const serverIsDark = () => false;

/**
 * Light/Dark. A saved choice wins; otherwise the system preference. The
 * inline script in layout.tsx applies the same rule before first paint, so
 * this only reads what's already on <html> and flips it.
 */
export function ThemeToggle({ className = "", showLabel = false, onDark = false }: { className?: string; showLabel?: boolean; onDark?: boolean }) {
  const dark = useSyncExternalStore(subscribe, isDark, serverIsDark);

  function toggle() {
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* private mode: the choice just doesn't persist */
    }
  }

  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className={`flex h-11 shrink-0 md:h-7 items-center justify-center gap-1.5 rounded-md ${onDark ? "text-paper hover:bg-ink-mid" : "text-nav-muted hover:bg-nav-hover hover:text-nav-text"} transition-colors ${showLabel ? "px-2" : "w-11 md:w-7"} ${className}`}
    >
      {dark ? <Sun size={15} strokeWidth={1.6} aria-hidden="true" /> : <Moon size={15} strokeWidth={1.6} aria-hidden="true" />}
      {showLabel ? <span className="text-[12px]">{dark ? "Light" : "Dark"}</span> : null}
    </button>
  );
}
