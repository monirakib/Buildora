"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { UserRole, type PageInfo, type Project } from "@buildora/shared";
import { listMyProjectsPage } from "@/lib/apiProjects";
import { describeLoadError, type LoadErrorInfo } from "@/lib/loadError";
import { LoadError, LoadMore } from "@/components/ui/LoadError";
import { useSession } from "@/store/useSession";
import { Navbar } from "@/components/landing/Navbar";
import { Stagger } from "@/components/Stagger";
import {
  buildingTypeLabels,
  formatDate,
  projectStatusLabels,
  projectStatusStyles,
} from "@/components/app/projectStatus";
import { surfaceClass, surfaceHoverClass } from "@/components/ui/surface";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { ListSkeleton } from "@/components/ui/Skeleton";
import { ArrowRight, FolderKanban, Plus } from "lucide-react";
import { imageAt } from "@/lib/imageUrl";

const cardClass = `group block overflow-hidden ${surfaceClass} ${surfaceHoverClass} p-5 sm:p-6`;

export default function ProjectsPage() {
  const router = useRouter();
  const user = useSession((s) => s.user);
  const token = useSession((s) => s.token);

  const [projects, setProjects] = useState<Project[]>([]);
  const [pagination, setPagination] = useState<PageInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<LoadErrorInfo | null>(null);

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  /**
   * Page 1 replaces the list, later pages append to it. A failure is kept as
   * an error rather than becoming an empty list, so "no projects yet" is only
   * ever shown when the server actually said so.
   */
  const load = useCallback(
    async (page: number) => {
      if (!token) return;
      if (page === 1) setLoading(true);
      else setLoadingMore(true);
      setError(null);
      try {
        const result = await listMyProjectsPage(token, page);
        setProjects((list) => {
          if (page === 1) return result.projects;
          const seen = new Set(list.map((p) => p.id));
          return [...list, ...result.projects.filter((p) => !seen.has(p.id))];
        });
        setPagination(result.pagination);
      } catch (err) {
        setError(describeLoadError(err, "your projects"));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [token]
  );

  useEffect(() => {
    if (!mounted) return;
    if (!user || !token) {
      router.replace("/auth");
      return;
    }
    load(1);
  }, [mounted, user, token, router, load]);

  const isLandOwner = user?.role === UserRole.LAND_OWNER;

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />

      <main className="flex-1 px-5 pt-28 pb-16 sm:px-8">
        <div className="mx-auto w-full max-w-4xl">
          <PageHeader
            eyebrow="Projects"
            title={isLandOwner ? "Your projects" : "Projects you're engaged on"}
            description={
              isLandOwner
                ? "Every build you have posted, from brief to handover."
                : "The briefs you have won and the builds you are working on."
            }
            actions={
              isLandOwner ? (
                <Link href="/projects/new" className="btn-primary px-6 py-2.5 text-sm">
                  <Plus className="h-4 w-4" />
                  New project
                </Link>
              ) : undefined
            }
          />

          <div className="mt-8">
            {loading ? (
              <ListSkeleton rows={3} />
            ) : error && projects.length === 0 ? (
              <LoadError error={error} onRetry={() => load(1)} />
            ) : projects.length === 0 ? (
              <EmptyState
                icon={<FolderKanban className="h-7 w-7" />}
                title={isLandOwner ? "No projects yet" : "Nothing on your desk yet"}
                description={
                  isLandOwner
                    ? "Post your first brief and let verified architects come to you."
                    : "Browse the open briefs and send a proposal to get started."
                }
                action={
                  <Link
                    href={isLandOwner ? "/projects/new" : "/briefs"}
                    className="btn-primary px-6 py-2.5 text-sm"
                  >
                    {isLandOwner ? "Post a brief" : "Browse open briefs"}
                    <ArrowRight className="btn-arrow h-4 w-4" />
                  </Link>
                }
              />
            ) : (
              <Stagger as="ul" className="grid gap-5 sm:grid-cols-2" dependencies={[projects]}>
                {projects.map((p) => (
                  <li key={p.id}>
                    <Link href={`/projects/${p.id}`} className={cardClass}>
                      {/* The cover, or a warm placeholder, above the details. */}
                      <div className="zoom-media relative -mx-5 -mt-5 mb-5 aspect-[21/9] overflow-hidden rounded-t-3xl sm:-mx-6 sm:-mt-6">
                        {p.coverImageUrl ? (
                          /* eslint-disable-next-line @next/next/no-img-element -- Cloudinary-hosted */
                          <img
                            src={imageAt(p.coverImageUrl, 1200)}
                            alt=""
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="grid h-full w-full place-items-center bg-linear-to-br from-amber-300/50 via-stone-200/60 to-sky-200/50 dark:from-amber-400/20 dark:via-white/5 dark:to-sky-400/10">
                            <span className="display-title text-5xl text-stone-900/20 dark:text-white/15">
                              {p.title.charAt(0).toUpperCase()}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-lg font-bold">{p.title}</p>
                          <p className="mt-0.5 text-sm text-stone-600 dark:text-slate-400">
                            {p.areaName} · {buildingTypeLabels[p.buildingType] ?? p.buildingType} ·{" "}
                            {p.floors} floors · {p.landAreaKatha} katha
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${projectStatusStyles[p.status]}`}
                        >
                          {projectStatusLabels[p.status]}
                        </span>
                      </div>
                      <p className="mt-3 line-clamp-2 text-sm text-stone-700 dark:text-slate-300">
                        {p.description}
                      </p>
                      <p className="mt-3 text-xs text-stone-500 dark:text-slate-500">
                        {isLandOwner && p.pendingProposals != null && p.pendingProposals > 0 && (
                          <span className="mr-2 rounded-full bg-amber-400/90 px-2 py-0.5 font-bold text-stone-950">
                            {p.pendingProposals} proposal{p.pendingProposals > 1 ? "s" : ""} waiting
                          </span>
                        )}
                        {!isLandOwner && <>Client: {p.owner.name} · </>}
                        Created {formatDate(p.createdAt)}
                      </p>
                    </Link>
                  </li>
                ))}
              </Stagger>
            )}
            {/* A failed "show more" keeps what's already on screen. */}
            {!loading && error && projects.length > 0 && (
              <LoadError
                error={error}
                onRetry={() => load((pagination?.page ?? 0) + 1)}
                className="mt-6"
              />
            )}
            {!loading && !error && pagination?.hasMore && (
              <LoadMore
                loading={loadingMore}
                remaining={pagination.total - projects.length}
                onClick={() => load(pagination.page + 1)}
              />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
