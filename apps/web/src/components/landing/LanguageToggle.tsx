"use client";

import { useLocale } from "@/store/useLocale";
import { useT } from "@/lib/i18n/useT";

/**
 * Switches the interface between English and Bangla. It shows the language
 * you would switch *to*, written in that language, which is what someone who
 * can't read the current one needs to recognise.
 */
export function LanguageToggle({
  tone = "dark",
  className = "inline-flex",
}: {
  tone?: "dark" | "light";
  /** Display classes, so a caller can hide it at some sizes. */
  className?: string;
}) {
  const setLocale = useLocale((s) => s.setLocale);
  const { locale, t } = useT();

  return (
    <button
      type="button"
      onClick={() => setLocale(locale === "bn" ? "en" : "bn")}
      aria-label={t("lang.switchLabel")}
      title={t("lang.switchLabel")}
      lang={locale === "bn" ? "en" : "bn"}
      className={`${className} h-9 items-center rounded-full border px-3 text-sm font-bold backdrop-blur transition-colors ${
        tone === "dark"
          ? "border-white/25 bg-white/15 text-white hover:bg-white/25 dark:border-white/15 dark:bg-white/10 dark:hover:bg-white/20"
          : "border-stone-300 bg-white/70 text-stone-800 hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/20"
      }`}
    >
      {t("lang.switchTo")}
    </button>
  );
}
