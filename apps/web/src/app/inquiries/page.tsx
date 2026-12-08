"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { InquiryStatus, UserRole, type Inquiry } from "@buildora/shared";
import { appendPage, LoadMore } from "@/components/ui/LoadMore";
import { answerInquiry, listMyInquiries } from "@/lib/api";
import { openConversation } from "@/lib/apiMessages";
import { useSession } from "@/store/useSession";
import { Navbar } from "@/components/landing/Navbar";
import { professionalCopy } from "@/components/professionals/roleCopy";
import { ListSkeleton } from "@/components/ui/Skeleton";

const statusStyles: Record<InquiryStatus, string> = {
  [InquiryStatus.SENT]: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  [InquiryStatus.READ]: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  [InquiryStatus.ACCEPTED]: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  [InquiryStatus.DECLINED]: "bg-stone-500/15 text-stone-600 dark:text-slate-400",
};

const statusLabels: Record<InquiryStatus, string> = {
  [InquiryStatus.SENT]: "Sent",
  [InquiryStatus.READ]: "Seen",
  [InquiryStatus.ACCEPTED]: "Accepted",
  [InquiryStatus.DECLINED]: "Declined",
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function InquiriesPage() {
  const router = useRouter();
  const user = useSession((s) => s.user);
  const token = useSession((s) => s.token);
  // False until the login has been restored after a page load (see SessionSync).
  const bootstrapped = useSession((s) => s.bootstrapped);

  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [nextPage, setNextPage] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The card whose button was pressed, and what went wrong with it. Kept apart
  // from `error` above, which replaces the whole list.
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<{ id: string; message: string } | null>(null);

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!mounted || !bootstrapped) return;
    if (!user || !token) {
      router.replace("/auth");
      return;
    }
    (async () => {
      try {
        const result = await listMyInquiries(token);
        setInquiries(result.inquiries);
        setNextPage(result.hasMore ? 2 : null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Couldn't load your requests");
      } finally {
        setLoading(false);
      }
    })();
  }, [bootstrapped, mounted, user, token, router]);

  async function loadMore(page: number) {
    const result = await listMyInquiries(token!, page);
    setInquiries((shown) => appendPage(shown, result.inquiries));
    setNextPage(result.hasMore ? page + 1 : null);
  }

  async function answer(q: Inquiry, status: InquiryStatus.ACCEPTED | InquiryStatus.DECLINED) {
    if (
      status === InquiryStatus.DECLINED &&
      !window.confirm(`Decline the request from ${q.landOwner.name}? This can't be undone.`)
    ) {
      return;
    }
    setBusyId(q.id);
    setActionError(null);
    try {
      const updated = await answerInquiry(token!, q.id, status);
      // Swap just this card for the saved copy.
      setInquiries((shown) => shown.map((item) => (item.id === updated.id ? updated : item)));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Couldn't answer the request";
      setActionError({ id: q.id, message });
    } finally {
      setBusyId(null);
    }
  }

  async function startChat(inquiryId: string, otherUserId: string) {
    setBusyId(inquiryId);
    setActionError(null);
    try {
      const conversation = await openConversation(token!, otherUserId);
      router.push(`/messages?c=${conversation.id}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Couldn't open the conversation";
      setActionError({ id: inquiryId, message });
      setBusyId(null);
    }
  }

  const isLandOwner = user?.role === UserRole.LAND_OWNER;

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />

      <main className="flex-1 px-5 pt-28 pb-16 sm:px-8">
        <div className="mx-auto w-full max-w-3xl">
          <p className="animate-rise-in text-[0.7rem] font-bold tracking-[0.22em] text-stone-500 uppercase dark:text-slate-400">
            {isLandOwner ? "Your requests" : "Client requests"}
          </p>
          <h1 className="display-title animate-rise-in [animation-delay:70ms] mt-2 text-4xl sm:text-5xl">
            {isLandOwner ? "Professionals you've contacted" : "Land owners who reached out"}
          </h1>

          <div className="mt-8">
            {loading ? (
              <ListSkeleton rows={3} />
            ) : error ? (
              <p className="alert alert-danger">{error}</p>
            ) : inquiries.length === 0 ? (
              <div className="rounded-2xl border border-white/50 bg-white/55 p-8 text-center backdrop-blur-xl dark:border-white/10 dark:bg-white/5">
                <p className="text-stone-600 dark:text-slate-400">
                  {isLandOwner ? "You haven't contacted anyone yet." : "No client requests yet."}
                </p>
                {isLandOwner && (
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                    <Link
                      href="/architects"
                      className="rounded-full btn-primary px-6 py-2.5 text-sm"
                    >
                      Find an architect
                    </Link>
                    <Link
                      href="/engineers"
                      className="rounded-full border border-stone-300/80 px-6 py-2.5 text-sm font-bold text-stone-700 transition hover:border-amber-500 hover:text-amber-700 dark:border-white/15 dark:text-slate-300 dark:hover:text-amber-400"
                    >
                      Find an engineer
                    </Link>
                    <Link
                      href="/contractors"
                      className="rounded-full border border-stone-300/80 px-6 py-2.5 text-sm font-bold text-stone-700 transition hover:border-amber-500 hover:text-amber-700 dark:border-white/15 dark:text-slate-300 dark:hover:text-amber-400"
                    >
                      Find a contractor
                    </Link>
                  </div>
                )}
              </div>
            ) : (
              <ul className="flex flex-col gap-4">
                {inquiries.map((q) => {
                  // Land owner sees who they contacted; professional sees who contacted them.
                  const other = isLandOwner ? q.professional : q.landOwner;
                  const otherCompany = isLandOwner ? q.professional.company : undefined;
                  const waiting =
                    q.status === InquiryStatus.SENT || q.status === InquiryStatus.READ;
                  const busy = busyId === q.id;
                  return (
                    <li
                      key={q.id}
                      className="rounded-2xl border border-white/50 bg-white/55 p-5 shadow-xl shadow-black/5 backdrop-blur-xl sm:p-6 dark:border-white/10 dark:bg-white/5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-bold">{other.name}</p>
                          {otherCompany && (
                            <p className="text-sm text-stone-600 dark:text-slate-400">
                              {otherCompany}
                            </p>
                          )}
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${statusStyles[q.status]}`}
                        >
                          {/* "Sent" is the sender's word; to the receiver it's new. */}
                          {!isLandOwner && q.status === InquiryStatus.SENT
                            ? "New"
                            : statusLabels[q.status]}
                        </span>
                      </div>
                      <p className="mt-3 text-sm whitespace-pre-line text-stone-700 dark:text-slate-300">
                        {q.message}
                      </p>
                      <p className="mt-3 text-xs text-stone-500 dark:text-slate-500">
                        {formatDate(q.createdAt)}
                        {isLandOwner && (
                          <>
                            {" · "}
                            <Link
                              href={`/${professionalCopy(q.professional.role).basePath}/${q.professional.id}`}
                              className="font-semibold text-amber-700 underline underline-offset-2 dark:text-amber-400"
                            >
                              View profile
                            </Link>
                          </>
                        )}
                      </p>
                      {q.status !== InquiryStatus.DECLINED && (
                        <div className="mt-4 flex flex-wrap gap-2">
                          {!isLandOwner && waiting && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => answer(q, InquiryStatus.ACCEPTED)}
                                className="btn-primary rounded-full px-5 py-2 text-sm"
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => answer(q, InquiryStatus.DECLINED)}
                                className="btn-secondary rounded-full px-5 py-2 text-sm"
                              >
                                Decline
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => startChat(q.id, other.id)}
                            className="btn-secondary rounded-full px-5 py-2 text-sm"
                          >
                            Message
                          </button>
                        </div>
                      )}
                      {actionError?.id === q.id && (
                        <p role="alert" className="alert alert-danger mt-3">
                          {actionError.message}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <LoadMore nextPage={nextPage} onLoad={loadMore} />
          </div>
        </div>
      </main>
    </div>
  );
}
