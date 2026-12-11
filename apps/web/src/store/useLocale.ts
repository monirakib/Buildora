import { create } from "zustand";

export type Locale = "en" | "bn";

interface LocaleState {
  locale: Locale;
  setLocale: (locale: Locale) => void;
}

const STORAGE_KEY = "buildora-locale";

function applyLocale(locale: Locale) {
  // The `lang` attribute tells screen readers which voice to use and lets the
  // browser pick the right line breaking for Bangla.
  document.documentElement.lang = locale;
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Storage unavailable (private mode): the choice just won't persist.
  }
}

/**
 * The interface language. Like the theme, the inline script in layout.tsx
 * sets `<html lang>` from localStorage before the page paints, and the store
 * reads it back so React agrees with the DOM.
 */
export const useLocale = create<LocaleState>()((set) => ({
  locale: typeof document !== "undefined" && document.documentElement.lang === "bn" ? "bn" : "en",
  setLocale: (locale) => {
    applyLocale(locale);
    set({ locale });
  },
}));
