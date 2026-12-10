export type ThemeMode = "day" | "night";

export const FRAME_COUNT = 242;

export function frameSrc(mode: ThemeMode, index: number): string {
  return `/frames/${mode}/${String(index + 1).padStart(3, "0")}.webp`;
}

/**
 * What we know about the visitor that decides how many frames are worth
 * downloading. Each frame set is about 50 MB, so loading every frame of both
 * themes (the original behaviour) cost a phone on mobile data a lot of
 * money and time for an animation it may only glance at.
 */
export type FrameBudget = {
  /** The browser's "Data Saver" setting (navigator.connection.saveData). */
  saveData: boolean;
  /** "slow-2g" | "2g" | "3g" | "4g", when the browser reports it. */
  effectiveType?: string;
  /** The visitor asked their system to cut down on motion. */
  reducedMotion: boolean;
  /** Viewport width in CSS pixels. */
  width: number;
};

/**
 * Load every Nth frame. 1 means all of them. The painter shows the nearest
 * frame that did load, so skipping frames makes the scrub a little steppier
 * but never breaks it.
 */
export function chooseFrameStride(budget: FrameBudget): number {
  let stride = 1;
  // A phone-sized canvas can't show the detail anyway.
  if (budget.width < 768) stride = Math.max(stride, 2);
  if (budget.effectiveType === "3g") stride = Math.max(stride, 4);
  if (budget.effectiveType === "2g" || budget.effectiveType === "slow-2g") {
    stride = Math.max(stride, 8);
  }
  if (budget.saveData) stride = Math.max(stride, 6);
  // Reduced motion: a handful of key frames still tells the story.
  if (budget.reducedMotion) stride = Math.max(stride, 8);
  return stride;
}

/**
 * The frame numbers to download, closest to `focus` first. Loading outward from
 * where the visitor is means that after switching theme halfway down the page
 * they see the right part of the scene almost at once, instead of waiting for
 * the sequence to arrive from frame 0.
 */
export function framesToLoad(stride: number, focus = 0): number[] {
  const wanted: number[] = [];
  for (let i = 0; i < FRAME_COUNT; i += stride) wanted.push(i);
  // The last frame is the closing shot, so always keep it.
  if (wanted[wanted.length - 1] !== FRAME_COUNT - 1) wanted.push(FRAME_COUNT - 1);
  return wanted.sort((a, b) => Math.abs(a - focus) - Math.abs(b - focus));
}

/** Reads the browser's hints. Only call this in the browser, never during server rendering. */
export function readFrameBudget(): FrameBudget {
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
  ).connection;
  return {
    saveData: connection?.saveData === true,
    effectiveType: connection?.effectiveType,
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    width: window.innerWidth,
  };
}
