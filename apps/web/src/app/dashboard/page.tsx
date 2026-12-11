"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  ClipboardList,
  FileText,
  Gavel,
  HardHat,
  Inbox,
  Info,
  Landmark,
  Megaphone,
  MessageSquare,
  PhoneMissed,
  Receipt,
  ShieldCheck,
  ShoppingCart,
  TrendingUp,
  Wallet,
  Wrench,
} from "lucide-react";
import { NotificationType, UserRole, type DashboardSummary } from "@buildora/shared";
import { useSession } from "@/store/useSession";
import { Navbar } from "@/components/landing/Navbar";
import { VerifyBanner } from "@/components/app/VerifyGate";
import { Stagger } from "@/components/Stagger";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { Alert } from "@/components/ui/Alert";
import { Skeleton } from "@/components/ui/Skeleton";
import { surfaceClass } from "@/components/ui/surface";
import { projectStatusStyles } from "@/components/app/projectStatus";
import { fetchDashboardSummary } from "@/lib/apiDashboard";
import { imageAt } from "@/lib/imageUrl";
import { gsap, prefersReducedMotion, useGSAP } from "@/lib/gsap";
import { useT } from "@/lib/i18n/useT";
import type { MessageKey } from "@/lib/i18n/messages";

type Translate = ReturnType<typeof useT>;

/** "Good morning" / "afternoon" / "evening", from the visitor's own clock. */
function greeting(t: Translate["t"]): string {
  const h = new Date().getHours();
  if (h < 5) return t("dash.goodNight");
  if (h < 12) return t("dash.goodMorning");
  if (h < 17) return t("dash.goodAfternoon");
  return t("dash.goodEvening");
}

/**
 * The line under the greeting. The API writes it in English, so in Bangla it
 * is rebuilt from the same first to-do, or the API's fallback is translated.
 */
function headlineIn(summary: DashboardSummary, { locale, t, server }: Translate): string {
  if (locale !== "bn") return summary.headline;
  const top = summary.attention.find((a) => a.count > 0);
  if (!top) return server(summary.headline);
  return t(top.count === 1 ? "dash.waitingOne" : "dash.waitingMany", {
    count: top.count,
    label: server(top.label),
  });
}

/** "৳12,40,000" for money, "3" for counts, in the reader's digits. */
function statValue(value: number, unit: "count" | "bdt" | undefined, tr: Translate) {
  // Keyed by language so a switch redraws the figure in the new digits; the
  // counter writes its text directly, outside React.
  const figure = <AnimatedNumber key={tr.locale} value={value} format={(n) => tr.num(n)} />;
  return unit === "bdt" ? (
    <>
      <span className="text-[0.55em] font-semibold text-stone-500 dark:text-slate-400">৳</span>
      {figure}
    </>
  ) : (
    figure
  );
}

const activityIcon: Record<NotificationType, React.ComponentType<{ className?: string }>> = {
  [NotificationType.MESSAGE]: MessageSquare,
  [NotificationType.INQUIRY]: Inbox,
  [NotificationType.PROPOSAL]: FileText,
  [NotificationType.CONTRACT]: FileText,
  [NotificationType.MEETING]: CalendarClock,
  [NotificationType.TENDER]: Gavel,
  [NotificationType.BID]: Gavel,
  [NotificationType.MILESTONE]: HardHat,
  [NotificationType.SITE_DIARY]: ClipboardList,
  [NotificationType.PAYMENT]: Wallet,
  [NotificationType.ORDER]: ShoppingCart,
  [NotificationType.VERIFICATION]: ShieldCheck,
  [NotificationType.CALL]: PhoneMissed,
  [NotificationType.PROMOTION]: Megaphone,
  [NotificationType.SYSTEM]: Info,
  [NotificationType.PRICE_ALERT]: TrendingUp,
  [NotificationType.RFQ]: Receipt,
  [NotificationType.LAND_TAX]: Landmark,
  [NotificationType.AFTERCARE]: Wrench,
};

/** The quiet links at the foot of the page, per role. */
function shortcutsFor(role: UserRole): { href: string; label: MessageKey }[] {
  const common: { href: string; label: MessageKey }[] = [
    { href: "/messages", label: "nav.messages" },
    { href: "/permits", label: "nav.permitTools" },
    { href: "/marketplace", label: "nav.marketplace" },
    { href: "/account", label: "nav.account" },
  ];
  switch (role) {
    case UserRole.LAND_OWNER:
      return [
        { href: "/projects/new", label: "dash.postBrief" },
        { href: "/architects", label: "nav.findAnArchitect" },
        { href: "/engineers", label: "nav.findAnEngineer" },
        { href: "/contractors", label: "nav.findAContractor" },
        { href: "/meetings", label: "nav.meetings" },
        ...common,
      ];
    case UserRole.ADMIN:
      return [
        { href: "/admin", label: "nav.adminConsole" },
        { href: "/supervisor", label: "nav.verificationQueue" },
        { href: "/admin/permits", label: "nav.permitData" },
        { href: "/admin/pricing", label: "dash.priceSheet" },
        ...common,
      ];
    case UserRole.CONTRACTOR:
      return [
        { href: "/tenders", label: "dash.tenders" },
        { href: "/briefs", label: "nav.openBriefs" },
        { href: "/marketplace/sell", label: "nav.myListings" },
        { href: "/profile/professional", label: "nav.profile" },
        ...common,
      ];
    case UserRole.STRUCTURAL_ENGINEER:
      return [
        { href: "/engineer", label: "nav.inspections" },
        { href: "/briefs", label: "nav.openBriefs" },
        { href: "/profile/professional", label: "nav.profile" },
        ...common,
      ];
    case UserRole.SUPPLIER:
      return [
        { href: "/marketplace/sell", label: "nav.myListings" },
        { href: "/marketplace/orders", label: "dash.incomingOrders" },
        { href: "/profile/professional", label: "nav.profile" },
        ...common,
      ];
    default:
      return [
        { href: "/briefs", label: "nav.openBriefs" },
        { href: "/inquiries", label: "dash.clientRequests" },
        { href: "/meetings", label: "nav.meetings" },
        { href: "/profile/professional", label: "nav.profile" },
        ...common,
      ];
  }
}

const sectionLabel =
  "text-[0.7rem] font-bold tracking-[0.22em] text-stone-500 uppercase dark:text-slate-400";

/** Hairline-separated list row, the page's one repeating shape. */
const rowClass =
  "group flex items-center gap-4 border-b border-black/8 py-4 transition-colors duration-200 hover:border-amber-400/70 dark:border-white/10";

/** What stands in for the page while the summary is on its way. */
function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading your dashboard">
      <Skeleton className="h-3 w-28" />
      <Skeleton className="mt-5 h-12 w-2/3 max-w-lg" />
      <Skeleton className="mt-4 h-4 w-1/2 max-w-md" />
      <div className="mt-12 grid gap-8 border-y border-black/8 py-8 sm:grid-cols-2 lg:grid-cols-4 dark:border-white/10">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i}>
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-3 h-10 w-20" />
            <Skeleton className="mt-2 h-3 w-28" />
          </div>
        ))}
      </div>
      <div className="mt-12 grid gap-12 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div>
          <Skeleton className="h-3 w-20" />
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="mt-4 h-14 w-full" />
          ))}
        </div>
        <div>
          <Skeleton className="h-3 w-20" />
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="mt-4 h-10 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * The dashboard: one screen that answers "where do things stand" for whoever
 * is signed in.
 *
 * Editorial rather than tiled. Figures sit on a ruled band under the masthead,
 * lists are hairline-separated rows, and the only colour is the amber on
 * whatever needs the user. Every number comes from the summary endpoint,
 * which counts the real collections; nothing here is a placeholder.
 */
export default function DashboardPage() {
  const router = useRouter();
  const user = useSession((s) => s.user);
  const token = useSession((s) => s.token);
  const tr = useT();
  const { t, num, server, date, timeAgo, locale } = tr;
  const dateLocale = locale === "bn" ? "bn-BD" : undefined;

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Session hydrates from localStorage on the client — wait for mount before
  // trusting `user`, then bounce anyone who isn't signed in.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (mounted && !user) router.replace("/auth");
  }, [mounted, user, router]);

  useEffect(() => {
    if (!token) return;
    fetchDashboardSummary(token)
      .then(setSummary)
      // An empty message falls back to a translated one when shown.
      .catch((err) => setError(err instanceof Error ? err.message : ""));
  }, [token]);

  // The masthead rises line by line once the summary is in.
  const headRef = useRef<HTMLDivElement>(null);
  useGSAP(
    () => {
      const el = headRef.current;
      if (!el || !summary || prefersReducedMotion()) return;
      gsap.fromTo(
        el.querySelectorAll("[data-line]"),
        { opacity: 0, y: 16 },
        { opacity: 1, y: 0, duration: 0.7, stagger: 0.09, ease: "power3.out", clearProps: "all" }
      );
    },
    { scope: headRef, dependencies: [summary] }
  );

  if (!mounted || !user) {
    return (
      <div className="flex min-h-screen flex-col">
        <Navbar />
        <main className="flex-1 px-5 pt-28 pb-16 sm:px-8">
          <div className="mx-auto w-full max-w-5xl">
            <DashboardSkeleton />
          </div>
        </main>
      </div>
    );
  }

  const isAdmin = user.role === UserRole.ADMIN;
  const isLandOwner = user.role === UserRole.LAND_OWNER;
  const needsYou = summary?.attention.filter((a) => a.count > 0) ?? [];

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />

      <main className="flex-1 px-5 pt-28 pb-20 sm:px-8">
        <div className="mx-auto w-full max-w-5xl">
          {error !== null && <Alert className="mb-8">{error || t("dash.loadError")}</Alert>}

          {!summary ? (
            <DashboardSkeleton />
          ) : (
            <>
              {/* ---------- Masthead ---------- */}
              <div ref={headRef}>
                <p data-line className={sectionLabel}>
                  {t("nav.yourDashboard")}
                </p>
                <h1
                  data-line
                  className="display-title mt-4 text-4xl text-stone-900 sm:text-6xl dark:text-white"
                >
                  {t("dash.greeting", { greeting: greeting(t), name: summary.firstName })}
                </h1>
                <p
                  data-line
                  className="mt-4 max-w-xl text-lg leading-relaxed text-stone-600 dark:text-slate-400"
                >
                  {headlineIn(summary, tr)}
                </p>
              </div>

              {!isAdmin && (
                <div className="mt-8">
                  <VerifyBanner role={user.role} />
                </div>
              )}

              {/* ---------- Figures ---------- */}
              <Stagger
                className="mt-12 grid gap-x-8 gap-y-8 border-y border-black/8 py-8 sm:grid-cols-2 lg:grid-cols-4 dark:border-white/10"
                dependencies={[summary]}
              >
                {summary.stats.map((s) => {
                  const inner = (
                    <>
                      <p className={sectionLabel}>{server(s.label)}</p>
                      <p className="display-title mt-2 text-4xl text-stone-900 sm:text-5xl dark:text-white">
                        {statValue(s.value, s.unit, tr)}
                      </p>
                      {s.hint && (
                        <p className="mt-1.5 text-sm text-stone-500 dark:text-slate-400">
                          {server(s.hint)}
                        </p>
                      )}
                    </>
                  );
                  return s.href ? (
                    <Link key={s.key} href={s.href} className="group block">
                      {inner}
                      <span className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-amber-700 opacity-0 transition-opacity duration-200 group-hover:opacity-100 dark:text-amber-400">
                        {t("dash.open")} <ArrowUpRight className="h-3.5 w-3.5" />
                      </span>
                    </Link>
                  ) : (
                    <div key={s.key}>{inner}</div>
                  );
                })}
              </Stagger>

              <div className="mt-12 grid gap-12 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-16">
                {/* ---------- Left: what needs you, then the projects ---------- */}
                <div className="flex flex-col gap-12">
                  {needsYou.length > 0 && (
                    <section>
                      <p className={sectionLabel}>{t("dash.needsYou")}</p>
                      <Stagger as="ul" className="mt-3 flex flex-col" dependencies={[summary]}>
                        {needsYou.map((a) => (
                          <li key={a.key}>
                            <Link href={a.href} className={rowClass}>
                              <span className="display-title w-12 shrink-0 text-3xl text-amber-700 dark:text-amber-400">
                                {num(a.count)}
                              </span>
                              <span className="flex-1 text-base font-semibold">
                                {server(a.label)}
                              </span>
                              <ArrowRight className="btn-arrow h-4 w-4 text-stone-400 group-hover:text-amber-700 dark:group-hover:text-amber-400" />
                            </Link>
                          </li>
                        ))}
                      </Stagger>
                    </section>
                  )}

                  <section>
                    <div className="flex items-baseline justify-between">
                      <p className={sectionLabel}>
                        {isAdmin ? t("dash.latestProjects") : t("dash.projects")}
                      </p>
                      <Link
                        href="/projects"
                        className="link-underline text-xs font-bold text-stone-500 hover:text-amber-700 dark:text-slate-400 dark:hover:text-amber-400"
                      >
                        {isAdmin ? t("dash.allProjects") : t("dash.seeAll")}
                      </Link>
                    </div>
                    {summary.projects.length === 0 ? (
                      <div className={`${surfaceClass} mt-4 p-6 sm:p-8`}>
                        <p className="display-title text-2xl sm:text-3xl">
                          {isLandOwner ? t("dash.noProjects") : t("dash.nothingOnDesk")}
                        </p>
                        <p className="mt-2 max-w-md text-sm leading-relaxed text-stone-600 dark:text-slate-400">
                          {isLandOwner ? t("dash.noProjectsOwner") : t("dash.noProjectsPro")}
                        </p>
                        <Link
                          href={isLandOwner ? "/projects/new" : "/briefs"}
                          className="btn-primary mt-5 px-6 py-2.5 text-sm"
                        >
                          {isLandOwner ? t("dash.postBrief") : t("nav.openBriefs")}
                          <ArrowRight className="btn-arrow h-4 w-4" />
                        </Link>
                      </div>
                    ) : (
                      <Stagger as="ul" className="mt-3 flex flex-col" dependencies={[summary]}>
                        {summary.projects.map((p) => (
                          <li key={p.id}>
                            <Link href={`/projects/${p.id}`} className={rowClass}>
                              <span className="h-14 w-20 shrink-0 overflow-hidden rounded-xl bg-linear-to-br from-amber-300/50 to-stone-200/60 dark:from-amber-400/20 dark:to-white/5">
                                {p.coverImageUrl && (
                                  /* eslint-disable-next-line @next/next/no-img-element -- Cloudinary-hosted */
                                  <img
                                    src={imageAt(p.coverImageUrl, 320)}
                                    alt=""
                                    loading="lazy"
                                    className="h-full w-full object-cover"
                                  />
                                )}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-lg font-semibold">{p.title}</p>
                                <p className="mt-0.5 text-sm text-stone-500 dark:text-slate-400">
                                  {t("dash.updated", { area: p.areaName, date: date(p.updatedAt) })}
                                </p>
                              </div>
                              <span
                                className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${projectStatusStyles[p.status]}`}
                              >
                                {t(`status.${p.status}`)}
                              </span>
                              <ArrowRight className="btn-arrow h-4 w-4 shrink-0 text-stone-400 group-hover:text-amber-700 dark:group-hover:text-amber-400" />
                            </Link>
                          </li>
                        ))}
                      </Stagger>
                    )}
                  </section>
                </div>

                {/* ---------- Right: coming up, then the activity feed ---------- */}
                <div className="flex flex-col gap-12">
                  {summary.upcoming.length > 0 && (
                    <section>
                      <p className={sectionLabel}>{t("dash.comingUp")}</p>
                      <Stagger as="ul" className="mt-3 flex flex-col" dependencies={[summary]}>
                        {summary.upcoming.map((u) => {
                          const d = new Date(u.at);
                          return (
                            <li key={u.id}>
                              <Link href={u.href} className={`${rowClass} py-3.5`}>
                                <span className="w-12 shrink-0 text-center">
                                  <span className="display-title block text-2xl leading-none">
                                    {num(d.getDate())}
                                  </span>
                                  <span className="mt-1 block text-[0.65rem] font-bold tracking-wider text-stone-500 uppercase dark:text-slate-400">
                                    {d.toLocaleDateString(dateLocale, { month: "short" })}
                                  </span>
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-sm font-semibold">
                                    {u.title}
                                  </span>
                                  <span className="block truncate text-xs text-stone-500 dark:text-slate-400">
                                    {u.detail} ·{" "}
                                    {d.toLocaleTimeString(dateLocale, {
                                      hour: "numeric",
                                      minute: "2-digit",
                                    })}
                                  </span>
                                </span>
                              </Link>
                            </li>
                          );
                        })}
                      </Stagger>
                    </section>
                  )}

                  <section>
                    <p className={sectionLabel}>{t("dash.activity")}</p>
                    {summary.activity.length === 0 ? (
                      <p className="mt-3 text-sm text-stone-500 dark:text-slate-400">
                        {t("dash.noActivity")}
                      </p>
                    ) : (
                      <Stagger as="ul" className="mt-3 flex flex-col" dependencies={[summary]}>
                        {summary.activity.map((n) => {
                          const Icon = activityIcon[n.type] ?? Info;
                          const inner = (
                            <>
                              <span
                                className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full ${
                                  n.readAt
                                    ? "bg-stone-900/5 text-stone-500 dark:bg-white/5 dark:text-slate-400"
                                    : "bg-amber-400/20 text-amber-700 dark:text-amber-300"
                                }`}
                              >
                                <Icon className="h-3.5 w-3.5" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span
                                  className={`block truncate text-sm ${n.readAt ? "font-medium" : "font-bold"}`}
                                >
                                  {n.title}
                                </span>
                                <span className="block truncate text-xs text-stone-500 dark:text-slate-400">
                                  {n.body}
                                </span>
                                <span className="mt-0.5 block text-[0.68rem] text-stone-400 dark:text-slate-500">
                                  {timeAgo(n.createdAt)}
                                </span>
                              </span>
                            </>
                          );
                          const cls = `${rowClass} items-start py-3`;
                          return (
                            <li key={n.id}>
                              {n.link ? (
                                <Link href={n.link} className={cls}>
                                  {inner}
                                </Link>
                              ) : (
                                <div className={cls}>{inner}</div>
                              )}
                            </li>
                          );
                        })}
                      </Stagger>
                    )}
                  </section>
                </div>
              </div>

              {/* ---------- Shortcuts ---------- */}
              <nav
                aria-label={t("dash.shortcuts")}
                className="mt-16 border-t border-black/8 pt-6 dark:border-white/10"
              >
                <p className={sectionLabel}>{t("dash.goTo")}</p>
                <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
                  {shortcutsFor(user.role).map((s) => (
                    <li key={s.href}>
                      <Link
                        href={s.href}
                        className="link-underline text-sm font-semibold text-stone-700 hover:text-amber-700 dark:text-slate-300 dark:hover:text-amber-400"
                      >
                        {t(s.label)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
