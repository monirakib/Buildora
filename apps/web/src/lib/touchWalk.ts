// The sums behind walking through the 3D design on a touch screen: a thumbstick
// to move and a finger drag to look. The 3D studio does the drawing.

/** How far, in pixels, the thumb can pull the stick from its middle. */
export const STICK_RADIUS = 44;

/** Radians the view turns for each pixel a finger drags. */
const LOOK_PER_PIXEL = 0.005;
/** How far up or down you can look; short of straight up, which feels broken. */
const MAX_PITCH = 1.2;

/**
 * Turns the thumb's offset from the middle of the stick into movement:
 * `side` is -1 (left) to 1 (right), `forward` is -1 (back) to 1. A small push
 * walks slowly, and pushing past the edge is no faster than reaching it.
 */
export function stickValue(dx: number, dy: number) {
  const reach = Math.max(STICK_RADIUS, Math.hypot(dx, dy));
  // Screen y grows downwards, so pushing up is a negative dy.
  return { side: dx / reach, forward: (0 - dy) / reach };
}

/**
 * The view angles after a finger has dragged (dx, dy) pixels. The view turns the
 * way the finger moves, as in a phone game: drag right to look right, drag up to
 * look up.
 */
export function dragLook(yaw: number, pitch: number, dx: number, dy: number) {
  // Both are subtracted: in three.js a bigger yaw turns left, and screen y grows
  // downwards while a bigger pitch looks up.
  const tilted = pitch - dy * LOOK_PER_PIXEL;
  return {
    yaw: yaw - dx * LOOK_PER_PIXEL,
    pitch: Math.max(-MAX_PITCH, Math.min(MAX_PITCH, tilted)),
  };
}

/**
 * The camera's up-and-down view angle in degrees, for a screen of this shape
 * (width divided by height). The camera works out the side-to-side angle from
 * the shape, so a tall screen needs a bigger number or it only sees a narrow
 * slice of the room, which looks zoomed in.
 */
export function walkFov(aspect: number) {
  return aspect < 1 ? 90 : 60;
}

/**
 * A finger's movement on the screen, as the sideways view sees it. That view is
 * turned a quarter clockwise, so down the screen is its right, and right across
 * the screen is its up.
 */
export function toSideways(dx: number, dy: number) {
  return { dx: dy, dy: 0 - dx };
}

/**
 * Where to stand in a room so that the first thing seen is not a blank wall:
 * near one end of its longer side, looking down it. Points are [x, z] on the plan.
 */
export function startingView(corners: [number, number][]) {
  const xs = corners.map(([x]) => x);
  const zs = corners.map(([, z]) => z);
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [top, bottom] = [Math.min(...zs), Math.max(...zs)];
  const width = right - left;
  const depth = bottom - top;
  const across = (left + right) / 2;
  const down = (top + bottom) / 2;

  return width >= depth
    ? { from: [left + width * 0.2, down], to: [right, down] }
    : { from: [across, bottom - depth * 0.2], to: [across, top] };
}
