// Board geometry on a 15 x 15 grid. Shared by the rules engine and the renderer.
//
// Corners are numbered clockwise from the bottom-left:
//   0 bottom-left, 1 top-left, 2 top-right, 3 bottom-right
// The shared track has 52 cells and is walked clockwise. Index 0 is the
// top-left corner's start cell.

export const TRACK_LEN = 52;
export const LAST_TRACK_POS = 50; // last relative position on the shared track
export const HOME_POS = 56;       // relative position of the home triangle
export const YARD_POS = -1;

/** Absolute track index of each corner's start cell. */
export const START = [39, 0, 13, 26];

/** Cells where tokens cannot be captured: the four starts and four stars. */
export const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const STAR_CELLS = [8, 21, 34, 47];

function buildTrack() {
  const t = [];
  for (let x = 1; x <= 5; x++) t.push([x, 6]);
  for (let y = 5; y >= 0; y--) t.push([6, y]);
  t.push([7, 0]);
  for (let y = 0; y <= 5; y++) t.push([8, y]);
  for (let x = 9; x <= 14; x++) t.push([x, 6]);
  t.push([14, 7]);
  for (let x = 14; x >= 9; x--) t.push([x, 8]);
  for (let y = 9; y <= 14; y++) t.push([8, y]);
  t.push([7, 14]);
  for (let y = 14; y >= 9; y--) t.push([6, y]);
  for (let x = 5; x >= 0; x--) t.push([x, 8]);
  t.push([0, 7]);
  t.push([0, 6]);
  return t;
}

/** Grid cell [col, row] for each absolute track index. */
export const TRACK = buildTrack();

/** The five coloured home-column cells per corner, from the track inwards. */
export const HOME_COLUMN = [
  [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
];

/** Top-left grid cell of each corner's 6 x 6 yard. */
export const YARD_ORIGIN = [[0, 9], [0, 0], [9, 0], [9, 9]];

const YARD_SPOTS = [[1.9, 1.9], [4.1, 1.9], [1.9, 4.1], [4.1, 4.1]];

// Resting spots for finished tokens, inside each corner's centre triangle.
const HOME_SPOTS = [
  [[6.85, 8.55], [7.5, 8.2], [8.15, 8.55], [7.5, 8.75]],
  [[6.45, 6.85], [6.8, 7.5], [6.45, 8.15], [6.25, 7.5]],
  [[6.85, 6.45], [7.5, 6.8], [8.15, 6.45], [7.5, 6.25]],
  [[8.55, 6.85], [8.2, 7.5], [8.55, 8.15], [8.75, 7.5]],
];

export function absIndex(corner, pos) {
  return pos >= 0 && pos <= LAST_TRACK_POS ? (START[corner] + pos) % TRACK_LEN : -1;
}

/**
 * Centre point (in grid units) of where token `k` of a corner stands at
 * relative position `pos`.
 */
export function pointOf(corner, pos, k = 0) {
  if (pos === YARD_POS) {
    const [ox, oy] = YARD_ORIGIN[corner];
    const [sx, sy] = YARD_SPOTS[k];
    return [ox + sx, oy + sy];
  }
  if (pos >= HOME_POS) return HOME_SPOTS[corner][k].slice();
  if (pos > LAST_TRACK_POS) {
    const [cx, cy] = HOME_COLUMN[corner][pos - LAST_TRACK_POS - 1];
    return [cx + 0.5, cy + 0.5];
  }
  const [cx, cy] = TRACK[absIndex(corner, pos)];
  return [cx + 0.5, cy + 0.5];
}
