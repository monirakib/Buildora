"use client";

import { useSyncExternalStore } from "react";
import { toBanglaDigits } from "@buildora/shared";
import { useLocale, type Locale } from "@/store/useLocale";
import { bn, en, serverTextBn, type MessageKey } from "./messages";

type Vars = Record<string, string | number>;

const getLocale = () => useLocale.getState().locale;
/** The server always renders English; it can't see the visitor's choice. */
const getServerLocale = (): Locale => "en";

/**
 * The current language. `useSyncExternalStore` renders the server's English
 * during hydration and switches straight after, so a Bangla reader never
 * causes a hydration mismatch (they see English for a moment on first load).
 */
export function useLocaleValue(): Locale {
  return useSyncExternalStore(useLocale.subscribe, getLocale, getServerLocale);
}

/**
 * Translation helpers for the current language:
 *
 * - `t(key, vars)`: a message from the dictionary, with `{name}` filled in.
 *   Numbers passed in are written with Bangla digits in Bangla.
 * - `num(value)`: a number with lakh/crore grouping, in Bangla digits in Bangla.
 * - `server(text)`: an English label sent by the API, translated when we have it.
 * - `date(iso)` and `timeAgo(iso)`: dates in the reader's language.
 */
export function useT() {
  const locale = useLocaleValue();
  const isBn = locale === "bn";

  const num = (value: number | string): string => {
    const text = typeof value === "number" ? value.toLocaleString("en-IN") : value;
    return isBn ? toBanglaDigits(text) : text;
  };

  const t = (key: MessageKey, vars?: Vars): string => {
    const template = (isBn ? bn : en)[key];
    return template.replace(/\{(\w+)\}/g, (match, name: string) => {
      const value = vars?.[name];
      if (value === undefined) return match;
      return typeof value === "number" ? num(value) : value;
    });
  };

  const server = (text: string): string => {
    if (!isBn) return text;
    const exact = serverTextBn[text];
    if (exact) return exact;
    // The few labels the API builds around a count.
    const total = /^(\d+) in total$/.exec(text);
    if (total) return t("dash.inTotal", { count: Number(total[1]) });
    const orders = /^(\d+) orders$/.exec(text);
    if (orders) return t("dash.ordersCount", { count: Number(orders[1]) });
    const joined = /^(\d+) joined today$/.exec(text);
    if (joined) return t("dash.joinedToday", { count: Number(joined[1]) });
    return text;
  };

  const date = (iso: string): string =>
    new Date(iso).toLocaleDateString(isBn ? "bn-BD" : undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });

  const timeAgo = (iso: string): string => {
    const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (seconds < 60) return t("time.justNow");
    if (seconds < 3600) return t("time.minutesAgo", { count: Math.floor(seconds / 60) });
    if (seconds < 86400) return t("time.hoursAgo", { count: Math.floor(seconds / 3600) });
    if (seconds < 86400 * 14) return t("time.daysAgo", { count: Math.floor(seconds / 86400) });
    return date(iso);
  };

  return { locale, t, num, server, date, timeAgo };
}
