"use client";

import { useState } from "react";
import { Camera, LoaderCircle, Sparkles, TriangleAlert, X } from "lucide-react";
import {
  PHOTO_CHECK_STALE_MS,
  PhotoCheckStatus,
  PhotoMatch,
  type Milestone,
} from "@buildora/shared";
import { uploadImage } from "@/lib/api";
import { imageAt } from "@/lib/imageUrl";

/** The server accepts at most this many photos on one claim. */
const MAX_PHOTOS = 6;

/**
 * What the contractor fills in to claim a stage finished: up to six site
 * photos (optional) and the button. Photos go to the normal image upload
 * first; the claim then carries their URLs.
 */
export function ClaimForm({
  token,
  busy,
  onClaim,
}: {
  token: string;
  busy: boolean;
  onClaim: (photoUrls: string[]) => void;
}) {
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function addPhotos(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).slice(0, MAX_PHOTOS - photoUrls.length);
    e.target.value = "";
    if (files.length === 0) return;
    setUploading(true);
    setError(null);
    try {
      // One at a time, so a failure says which photo and keeps the others.
      for (const file of files) {
        const url = await uploadImage(token, file);
        setPhotoUrls((list) => [...list, url]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "A photo didn't upload");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-stone-600 dark:text-slate-400">
        Add site photos of the finished stage (optional, up to {MAX_PHOTOS}). They are checked
        automatically and shown to the engineer before the inspection.
      </p>

      {photoUrls.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {photoUrls.map((url) => (
            <div key={url} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageAt(url, 128)}
                alt="Site photo"
                className="h-16 w-16 rounded-lg object-cover"
              />
              <button
                type="button"
                onClick={() => setPhotoUrls((list) => list.filter((u) => u !== url))}
                aria-label="Remove photo"
                className="absolute -top-1.5 -right-1.5 grid h-5 w-5 place-items-center rounded-full bg-stone-900 text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

      <div className="flex flex-wrap gap-2">
        {photoUrls.length < MAX_PHOTOS && (
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-stone-300 px-4 py-2 text-xs font-bold text-stone-700 transition hover:border-amber-500 hover:text-amber-700 dark:border-white/20 dark:text-slate-200">
            <Camera className="h-3.5 w-3.5" />
            {uploading ? "Uploading…" : photoUrls.length ? "Add more photos" : "Add site photos"}
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={uploading}
              onChange={addPhotos}
              className="hidden"
            />
          </label>
        )}
        <button
          type="button"
          disabled={busy || uploading}
          onClick={() => onClaim(photoUrls)}
          className="rounded-full btn-primary px-5 py-2 text-xs disabled:opacity-60"
        >
          Mark complete & request inspection
        </button>
      </div>
    </div>
  );
}

const verdictText: Record<PhotoMatch, string> = {
  [PhotoMatch.YES]: "Photos match the claimed stage",
  [PhotoMatch.NO]: "Photos don't match the claimed stage",
  [PhotoMatch.UNCLEAR]: "Photos don't show enough to tell",
};

const verdictStyle: Record<PhotoMatch, string> = {
  [PhotoMatch.YES]: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  [PhotoMatch.NO]: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  [PhotoMatch.UNCLEAR]: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
};

/**
 * The claim's photos and the AI pre-screen of them, as everyone on the
 * contract sees it. Labelled as advice on purpose: the engineer's signed
 * inspection is what decides, and the panel says so.
 */
export function PhotoCheckPanel({
  milestone,
  canRetry,
  busy,
  onRetry,
}: {
  milestone: Milestone;
  /** The contractor or engineer, while the stage waits for inspection. */
  canRetry: boolean;
  busy: boolean;
  onRetry: () => void;
}) {
  const check = milestone.photoCheck;
  if (milestone.claimPhotoUrls.length === 0) return null;

  // Still "pending" minutes later means the check stalled; treat it as failed
  // so the contractor or engineer can start it again.
  const stalled =
    check?.status === PhotoCheckStatus.PENDING &&
    Date.now() - Date.parse(check.checkedAt ?? "") > PHOTO_CHECK_STALE_MS;

  return (
    <div className="mt-3 space-y-2 border-t border-black/5 pt-3 dark:border-white/10">
      <p className="text-xs font-semibold">Claim photos</p>
      <div className="flex flex-wrap gap-2">
        {milestone.claimPhotoUrls.map((url) => (
          <a key={url} href={url} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageAt(url, 128)}
              alt="Claim photo"
              loading="lazy"
              decoding="async"
              className="h-16 w-16 rounded-lg object-cover"
            />
          </a>
        ))}
      </div>

      {check?.status === PhotoCheckStatus.PENDING && !stalled && (
        <p className="flex items-center gap-1.5 text-xs text-stone-600 dark:text-slate-400">
          <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
          Checking the photos…
        </p>
      )}

      {(check?.status === PhotoCheckStatus.FAILED || stalled) && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-rose-600 dark:text-rose-400">
            {stalled
              ? "The photo check is taking too long"
              : `Couldn't check the photos${check?.error ? `: ${check.error}` : ""}`}
          </span>
          {canRetry && (
            <button
              type="button"
              disabled={busy}
              onClick={onRetry}
              className="rounded-full border border-stone-300 px-3 py-1 font-bold transition hover:border-amber-500 disabled:opacity-60 dark:border-white/20"
            >
              Try again
            </button>
          )}
        </div>
      )}

      {check?.status === PhotoCheckStatus.DONE && check.matchesClaim && (
        <div className="rounded-xl bg-stone-500/5 p-3 text-xs dark:bg-white/5">
          <p className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-amber-600" />
            <span
              className={`rounded-full px-2.5 py-0.5 font-bold ${verdictStyle[check.matchesClaim]}`}
            >
              {verdictText[check.matchesClaim]}
            </span>
          </p>
          {check.stageSeen && (
            <p className="mt-2">
              <span className="font-semibold">Seen in the photos:</span> {check.stageSeen}
            </p>
          )}
          {check.reason && (
            <p className="mt-1 text-stone-600 dark:text-slate-400">{check.reason}</p>
          )}
          {check.hazards.length > 0 && (
            <ul className="mt-2 space-y-0.5">
              {check.hazards.map((hazard) => (
                <li
                  key={hazard}
                  className="flex items-start gap-1.5 text-amber-800 dark:text-amber-300"
                >
                  <TriangleAlert className="mt-0.5 h-3 w-3 shrink-0" />
                  {hazard}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-stone-500 italic dark:text-slate-500">
            AI pre-screen of the photos. The engineer&apos;s signed inspection decides.
          </p>
        </div>
      )}
    </div>
  );
}
