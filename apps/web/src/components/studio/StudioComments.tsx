"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DesignComment, StudioPoint } from "@buildora/shared";
import {
  addDesignComment,
  deleteDesignComment,
  listDesignComments,
  resolveDesignComment,
} from "@/lib/apiStudio";
import { useSession } from "@/store/useSession";

/** What the 3D engine offers this panel. Made at the end of `boot()`. */
export interface StudioPins {
  places(): {
    id: string;
    name: string;
    centre: StudioPoint;
    rooms: { name: string; point: StudioPoint }[];
  }[];
  activeFloorId(): string;
  showFloor(floorId: string): void;
  setPins(pins: { number: number; floorId: string; point: StudioPoint; active: boolean }[]): void;
}

/**
 * Comments on the design. The owner can't redraw the architect's work, so they
 * pin a note to a room instead; open notes show as numbered pins in 2D and 3D.
 */
export function StudioComments({
  projectId,
  studio,
  canEdit,
}: {
  projectId: string;
  studio: StudioPins;
  /** True for the architect, who may mark anyone's comment done. */
  canEdit: boolean;
}) {
  const userId = useSession((s) => s.user?.id);
  const [comments, setComments] = useState<DesignComment[]>([]);
  const [places, setPlaces] = useState<ReturnType<StudioPins["places"]>>([]);
  /** "floorId|room number", where -1 means the whole floor. */
  const [about, setAbout] = useState("");
  const [text, setText] = useState("");
  /** The comment whose pin is drawn larger. */
  const [picked, setPicked] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const panel = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      setComments(await listDesignComments(projectId));
      setError("");
    } catch {
      setError("Couldn't load the comments. Close this and open it again.");
    }
  }, [projectId]);

  useEffect(() => {
    load();
  }, [load]);

  // The number a comment shows in the list is the number on its pin.
  useEffect(() => {
    studio.setPins(
      comments.flatMap((c, i) =>
        c.resolved
          ? []
          : [{ number: i + 1, floorId: c.floorId, point: c.point, active: c.id === picked }]
      )
    );
  }, [comments, picked, studio]);

  function toggle() {
    if (!panel.current!.matches(":popover-open")) {
      // Read the rooms as they are drawn now, and start on the floor in view.
      setPlaces(studio.places());
      setAbout(`${studio.activeFloorId()}|-1`);
      load();
    }
    panel.current!.togglePopover();
  }

  /** Runs one change, then reloads so the list matches the database. */
  async function change(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
      await load();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const [floorId, index] = about.split("|");
    const floor = places.find((p) => p.id === floorId);
    if (!floor) return;
    const room = floor.rooms[Number(index)];
    const saved = await change(() =>
      addDesignComment(projectId, {
        floorId: floor.id,
        point: room?.point ?? floor.centre,
        roomName: room?.name,
        text,
      })
    );
    if (saved) setText("");
  }

  const open = comments.filter((c) => !c.resolved).length;

  return (
    <>
      <button type="button" className={`sb-btn cost ${open ? "on" : ""}`} onClick={toggle}>
        Comments <b>{open}</b>
      </button>

      {/* A manual popover floats above the studio and stays open while you orbit. */}
      <div ref={panel} popover="manual" className="comments" aria-label="Design comments">
        <div className="comments-head">
          <h3>Comments</h3>
          <button type="button" className="btn" onClick={toggle}>
            Close
          </button>
        </div>

        {error && (
          <p role="alert" className="over">
            {error}
          </p>
        )}
        {comments.length === 0 && !error && (
          <p>No comments yet. Say what you would like changed.</p>
        )}

        <ol>
          {comments.map((comment, i) => {
            const floor = places.find((p) => p.id === comment.floorId);
            const mine = comment.author.id === userId;
            return (
              <li key={comment.id} className={comment.resolved ? "done" : ""}>
                <button
                  type="button"
                  className="comment-body"
                  onClick={() => {
                    setPicked(comment.id);
                    studio.showFloor(comment.floorId);
                  }}
                >
                  <b>
                    {i + 1}. {floor?.name ?? "A removed floor"}
                    {comment.roomName && ` · ${comment.roomName}`}
                  </b>
                  <span>{comment.text}</span>
                  <small>
                    {mine ? "You" : comment.author.name} ·{" "}
                    {new Date(comment.createdAt).toLocaleDateString("en-GB")}
                    {comment.resolved && " · Done"}
                  </small>
                </button>
                <div className="comment-actions">
                  {(canEdit || mine) && (
                    <button
                      type="button"
                      className="btn"
                      disabled={busy}
                      onClick={() =>
                        change(() => resolveDesignComment(projectId, comment.id, !comment.resolved))
                      }
                    >
                      {comment.resolved ? "Reopen" : "Mark done"}
                    </button>
                  )}
                  {mine && (
                    <button
                      type="button"
                      className="btn"
                      disabled={busy}
                      onClick={() => change(() => deleteDesignComment(projectId, comment.id))}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>

        <form onSubmit={submit}>
          <select
            aria-label="What is it about?"
            value={about}
            onChange={(e) => setAbout(e.target.value)}
          >
            {places.map((floor) => (
              <optgroup key={floor.id} label={floor.name}>
                <option value={`${floor.id}|-1`}>{floor.name}: whole floor</option>
                {floor.rooms.map((room, i) => (
                  <option key={i} value={`${floor.id}|${i}`}>
                    {floor.name}: {room.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <textarea
            aria-label="Your comment"
            placeholder="For example: a bigger window here"
            rows={3}
            maxLength={500}
            required
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" className="btn primary" disabled={busy || !text.trim()}>
            Add comment
          </button>
        </form>
      </div>
    </>
  );
}
