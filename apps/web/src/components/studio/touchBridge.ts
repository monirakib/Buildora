/**
 * Lets a finger drive the 2D floor plan. A Buildora addition, not part of the
 * original studio.
 *
 * The engine's plan view listens for mouse events only (mousedown on the
 * canvas, mousemove / mouseup on the window). On a phone, a tap still arrives
 * as the browser's emulated mouse click, but a *drag* — moving a wall, dragging
 * furniture, panning the plan — never does, because the browser treats a moving
 * finger as a scroll. With `touch-action: none` on the canvas (see
 * design3d.mobile.css) the finger's pointer events reach us instead, and this
 * replays them as the mouse events the engine already understands. The engine
 * itself is untouched.
 *
 * One finger at a time: the primary pointer drives, others are ignored, so a
 * stray second finger can't start a second drag. Zooming uses the plan's own
 * +/− buttons. A quick double tap becomes the `dblclick` the engine uses to
 * finish a wall run.
 *
 * Returns a function that removes every listener it added.
 */
export function bridgeTouchToMouse(canvas: HTMLElement): () => void {
  let activePointer: number | null = null;
  let lastTap = { at: 0, x: 0, y: 0 };

  const fire = (type: string, e: PointerEvent) => {
    canvas.dispatchEvent(
      new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        view: window,
        clientX: e.clientX,
        clientY: e.clientY,
        screenX: e.screenX,
        screenY: e.screenY,
        button: 0,
        buttons: type === "mouseup" || type === "dblclick" ? 0 : 1,
      })
    );
  };

  const onDown = (e: PointerEvent) => {
    // A real mouse already speaks the engine's language.
    if (e.pointerType === "mouse" || !e.isPrimary || activePointer !== null) return;
    activePointer = e.pointerId;
    // Suppresses the browser's own emulated mousedown for this touch, so the
    // engine doesn't see the same press twice.
    e.preventDefault();
    canvas.setPointerCapture?.(e.pointerId);
    fire("mousedown", e);
  };

  const onMove = (e: PointerEvent) => {
    if (e.pointerId !== activePointer) return;
    e.preventDefault();
    fire("mousemove", e);
  };

  const onUp = (e: PointerEvent) => {
    if (e.pointerId !== activePointer) return;
    activePointer = null;
    fire("mouseup", e);
    if (e.type !== "pointerup") return;
    const now = performance.now();
    const near = Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 24;
    if (now - lastTap.at < 320 && near) {
      fire("dblclick", e);
      lastTap = { at: 0, x: 0, y: 0 };
    } else {
      lastTap = { at: now, x: e.clientX, y: e.clientY };
    }
  };

  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  return () => {
    canvas.removeEventListener("pointerdown", onDown);
    canvas.removeEventListener("pointermove", onMove);
    canvas.removeEventListener("pointerup", onUp);
    canvas.removeEventListener("pointercancel", onUp);
  };
}

/**
 * Whether this browser can run the studio's 3D view at all.
 *
 * three.js dropped WebGL 1 in r163, so WebGL 2 is the requirement, not merely
 * "some WebGL". Checked before the engine boots because the engine creates its
 * renderer partway through setting itself up: without WebGL it throws there,
 * after it has already attached listeners, and the loading screen used to sit
 * at "Loading the 3D engine…" forever.
 *
 * The probe context is released straight away; browsers cap live contexts.
 */
export function supportsWebGL2(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}
