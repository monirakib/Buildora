"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Mic, Square } from "lucide-react";
import type { DiaryVoiceDraft } from "@buildora/shared";
import { draftDiaryFromVoice } from "@/lib/apiSiteDiary";

/** Long enough for a day's report, short enough to stay a quick note. */
const MAX_SECONDS = 90;

/**
 * Formats the browser can record, best first. Chrome, Firefox and Android
 * record WebM; Safari and iPhones record MP4.
 */
const FORMATS = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"];

/**
 * "Speak your report": records the supervisor's voice, sends it to the API
 * and hands the draft back to the diary form, which the supervisor then
 * checks and saves. The recording itself is never kept, here or on the server.
 */
export function VoiceDiaryButton({
  token,
  projectId,
  onDraft,
}: {
  token: string;
  projectId: string;
  onDraft: (draft: DiaryVoiceDraft) => void;
}) {
  const [state, setState] = useState<"idle" | "recording" | "reading">("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  // If the form closes mid-recording, let go of the microphone and drop the
  // recording rather than send it.
  useEffect(() => {
    return () => {
      if (timer.current) clearInterval(timer.current);
      if (recorder.current) {
        recorder.current.onstop = null;
        recorder.current.stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  // Stop on our own at the limit, as if the button had been pressed.
  useEffect(() => {
    if (seconds >= MAX_SECONDS) stop();
  }, [seconds]);

  // The diary form only appears after a click, so this never runs on the
  // server and can look at the browser directly.
  const supported =
    typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
  if (!supported) return null;

  async function start() {
    setError(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("Allow the microphone to speak your report");
      return;
    }

    const mimeType = FORMATS.find((f) => MediaRecorder.isTypeSupported(f));
    const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      if (timer.current) clearInterval(timer.current);
      void send(new Blob(chunks, { type: rec.mimeType }));
    };

    recorder.current = rec;
    rec.start();
    setSeconds(0);
    setState("recording");
    timer.current = setInterval(() => setSeconds((s) => s + 1), 1000);
  }

  function stop() {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }

  async function send(recording: Blob) {
    setState("reading");
    try {
      onDraft(await draftDiaryFromVoice(token, projectId, recording));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read the recording");
    } finally {
      setState("idle");
    }
  }

  return (
    <div className="mt-3">
      {state === "idle" && (
        <button
          type="button"
          onClick={start}
          className="inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-400/10 px-4 py-2 text-sm font-bold text-amber-800 transition hover:bg-amber-400/20 dark:text-amber-300"
        >
          <Mic className="h-4 w-4" />
          Speak your report (বাংলায় বলুন)
        </button>
      )}
      {state === "recording" && (
        <button
          type="button"
          onClick={stop}
          className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-rose-700"
        >
          <Square className="h-4 w-4 fill-current" />
          Stop · {seconds}s of {MAX_SECONDS}s
        </button>
      )}
      {state === "reading" && (
        <p className="inline-flex items-center gap-2 text-sm text-stone-600 dark:text-slate-400">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Listening to the report…
        </p>
      )}
      <p className="mt-1 text-xs text-stone-500 dark:text-slate-400">
        Say what was done, how many of each trade worked, materials used and any problems. The form
        fills in for you to check; the recording isn&apos;t kept.
      </p>
      {error && <p className="mt-2 alert alert-danger">{error}</p>}
    </div>
  );
}
