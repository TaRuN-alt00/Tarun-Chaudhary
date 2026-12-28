/**
 * The chess game. A camera walks along the board, from the first pawn to the fallen king, and the visitor's
 * scroll is what moves it. The walk is stored as single pictures, too far apart to be shown one after the other
 * without a jerk. So the picture between two of them is worked out for wherever the scroll stands: the camera's
 * path is known, near.webp holds how near every point is to it, and from both follows where each point has to go.
 *
 * All pictures wait compressed. Only the few around the current one are kept unpacked, and they are unpacked
 * from their bytes: from an image element the browser would do it in the middle of the scroll.
 */
import { createQuad } from './gl.js';

export const FRAMES = 69;
const KEEP = 7;
/** Further apart than this, two pictures have too little in common to work out what lies between. */
const REACH = 6;

// The camera that took the pictures, as in the 3D scene: where it stops, in metres, and how wide it sees.
const STOPS = [[-0.2095, -0.0865, 0.034], [-0.1195, -0.084, 0.044], [-0.0235, -0.0865, 0.038], [0.0755, -0.0865, 0.054], [0.1685, -0.075, 0.056]];
const WIDE = Math.tan((15 * Math.PI) / 180);
const HIGH = (WIDE * 9) / 16;

const FRAGMENT = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uA, uB, uNear;
uniform mat3 uTurnA, uTurnB;
uniform vec3 uMoveA, uMoveB;
uniform vec2 uCellA, uCellB;
uniform vec4 uCrop;
uniform float uPart, uShare;

const vec2 GRID = vec2(9., 8.);
const vec2 EDGE = .5 / vec2(160., 90.);

float nearness(vec2 cell, vec2 at) { return texture2D(uNear, (cell + clamp(at, EDGE, 1. - EDGE)) / GRID).r * 4.6; }

/** Where a point of one picture is found in the other. */
vec2 moved(vec2 at, float near, mat3 turn, vec3 move) {
  vec3 q = turn * vec3(at, 1.) + near * move;
  return q.xy / q.z;
}

/** The point of a picture that has come to this place after its part of the way. */
vec2 origin(vec2 at, vec2 cell, mat3 turn, vec3 move, float part) {
  vec2 from = at;
  for (int i = 0; i < 3; i++) from = at - part * (moved(from, nearness(cell, from), turn, move) - from);
  return from;
}

void main() {
  vec2 at = uCrop.xy + vec2(vUv.x, 1. - vUv.y) * uCrop.zw;
  // The upright pictures are the left part of the wide ones, and the nearness is kept for the wide ones.
  vec2 whole = vec2(at.x * uShare, at.y);
  vec2 a = uPart > 0. ? origin(whole, uCellA, uTurnA, uMoveA, uPart) : whole;
  vec3 color = texture2D(uA, vec2(a.x / uShare, a.y)).rgb;
  if (uPart > 0.) {
    vec2 b = origin(whole, uCellB, uTurnB, uMoveB, 1. - uPart);
    color = mix(color, texture2D(uB, vec2(b.x / uShare, b.y)).rgb, smoothstep(0., 1., uPart));
  }
  gl_FragColor = vec4(color, 1.);
}`;

const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => a.map((v) => v / Math.hypot(...a));

/** Position and axes of the camera at one of the pictures. */
function cameraAt(frame) {
  const t = frame / (FRAMES - 1);
  const place = t * (STOPS.length - 1) + 1e-9;
  const i = Math.min(STOPS.length - 2, Math.floor(place));
  const part = place - i;
  const [x, y, z] = STOPS[i].map((v, k) => v + (STOPS[i + 1][k] - v) * part);
  const swing = Math.sin(Math.PI * part);
  const position = [x + 0.075 - 0.03 * t, y - 0.315 - 0.035 * swing, z + 0.03 + 0.025 * swing];
  const back = unit(sub(position, [x + 0.04, y + 0.02, z + 0.01]));
  const right = unit(cross([0, 0, 1], back));
  return { position, axes: [right, cross(back, right), back] };
}

/** How the picture changes from one camera to another: a turn that all points share, and a move that grows with nearness. */
function change(from, to) {
  const seen = (v) => to.axes.map((axis) => dot(axis, v));
  // From the picture to the scene, and back to the picture. Both count from the top left corner, 0 to 1.
  const out = (u, v, w) => from.position.map((_, k) => from.axes[0][k] * WIDE * (2 * u - w) + from.axes[1][k] * HIGH * (w - 2 * v) - from.axes[2][k] * w);
  const back = ([x, y, z]) => [x / (2 * WIDE) - z / 2, -y / (2 * HIGH) - z / 2, -z];
  return {
    turn: [...back(seen(out(1, 0, 0))), ...back(seen(out(0, 1, 0))), ...back(seen(out(0, 0, 1)))],
    move: back(seen(sub(from.position, to.position))),
  };
}

/** @returns {null | object} */
export function createChess(canvas, { tall = false, still = false } = {}) {
  if (!('createImageBitmap' in window)) return null;
  const quad = createQuad(canvas, FRAGMENT, { alpha: false, patient: true });
  // Without WebGL the nearest picture is shown as it is.
  const pen = quad ? null : canvas.getContext('2d', { alpha: false });
  if (!quad && !pen) return null;
  const folder = `./chess/${tall ? 'tall' : 'wide'}`;
  const size = tall ? [720, 720] : [1440, 810];
  const bytes = new Array(FRAMES);
  /** Unpacked pictures: a texture each, or a bitmap without WebGL */
  const ready = new Map();
  const unpacked = new Map();
  const opening = new Set();
  const state = { visible: false, at: 0 };
  let near = null;
  let sheet = null;
  let drawn = '';
  let direction = 1;
  let last = 0;
  let loading;

  async function fetchBytes(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    return response.blob();
  }
  async function fetchFrame(i) { bytes[i] = await fetchBytes(`${folder}/${String(i).padStart(2, '0')}.webp`); }
  async function fetchNear() { near = await createImageBitmap(await fetchBytes('./chess/near.webp')); }

  /** Coarse steps first, so there is something to show wherever the visitor lands. */
  function load() {
    if (loading) return loading;
    const order = [];
    for (const step of [17, 4, 2, 1]) for (let i = 0; i < FRAMES; i += step) if (!order.includes(i)) order.push(i);
    const queue = still ? [FRAMES - 1] : order;
    loading = fetchFrame(queue.shift());
    const work = async () => { while (queue.length) await fetchFrame(queue.shift()).catch(() => {}); };
    loading.then(() => {
      if (quad && !still) fetchNear().catch(() => {});
      work(); work(); work(); work();
    }, () => {});
    return loading;
  }

  function open(i) {
    if (!bytes[i] || ready.has(i) || unpacked.has(i) || opening.has(i) || opening.size >= 3) return;
    opening.add(i);
    createImageBitmap(bytes[i]).then((bitmap) => unpacked.set(i, bitmap), () => {}).finally(() => opening.delete(i));
  }

  /** Hands one picture at most to the graphics card per tick, the nearest first. */
  function keep(want) {
    let next = -1;
    for (const i of unpacked.keys()) if (next < 0 || Math.abs(i - want) < Math.abs(next - want)) next = i;
    if (next >= 0) {
      const bitmap = unpacked.get(next);
      unpacked.delete(next);
      ready.set(next, quad ? quad.store(bitmap) : bitmap);
      if (quad) bitmap.close();
    }
    for (const [i, picture] of ready) {
      if (ready.size < 3 || Math.abs(i - want) <= KEEP + 2) continue;
      if (quad) quad.gl.deleteTexture(picture); else picture.close();
      ready.delete(i);
    }
  }

  function crop(width, height) {
    // Cover the stage. The piece stands left of the middle, so the picture is cut around it.
    const [full, high] = size;
    const scale = Math.max(width / full, height / high);
    const w = width / scale;
    const h = height / scale;
    const left = full * (tall ? 0.45 : 0.27) - w * (tall ? 0.48 : 0.27);
    return [Math.max(0, Math.min(full - w, left)), (high - h) * 0.42, w, h];
  }

  /** The picture at this place, worked out from the one before and the one after it. */
  function glide(exact, before, after, resized) {
    let a = before < 0 ? after : before;
    let b = after < 0 ? before : after;
    if (b - a > REACH || !near) a = b = exact - a < b - exact ? a : b;
    const part = a === b ? 0 : (exact - a) / (b - a);
    const key = `${a} ${b} ${part.toFixed(4)}`;
    if (!resized && key === drawn) return;
    drawn = key;
    const [x, y, w, h] = crop(canvas.width, canvas.height);
    quad.set('uCrop', x / size[0], y / size[1], w / size[0], h / size[1]);
    quad.set('uShare', size[0] / size[1] / (16 / 9));
    quad.set('uPart', part);
    if (part) {
      sheet ??= quad.store(near);
      quad.use('uNear', 0, sheet);
      const one = cameraAt(a);
      const two = cameraAt(b);
      for (const [name, frame, { turn, move }] of [['A', a, change(one, two)], ['B', b, change(two, one)]]) {
        quad.setMatrix(`uTurn${name}`, turn);
        quad.set(`uMove${name}`, ...move);
        quad.set(`uCell${name}`, frame % 9, Math.floor(frame / 9));
      }
    }
    quad.use('uA', 1, ready.get(a));
    quad.use('uB', 2, ready.get(b));
    quad.draw();
  }

  function show(best, resized) {
    if (!resized && String(best) === drawn) return;
    drawn = String(best);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(ready.get(best), ...crop(canvas.width, canvas.height), 0, 0, canvas.width, canvas.height);
  }

  function resize() {
    if (quad) return quad.resize(1.5);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = Math.round(canvas.clientWidth * dpr);
    const height = Math.round(canvas.clientHeight * dpr);
    if (canvas.width === width && canvas.height === height) return false;
    canvas.width = width;
    canvas.height = height;
    return true;
  }

  if (quad) {
    quad.onRestore = () => {
      ready.clear();
      sheet = null;
      drawn = '';
    };
  }

  return {
    state,
    load,
    render() {
      if (!state.visible || (quad && !quad.ready())) return;
      const exact = state.at * (FRAMES - 1);
      const want = Math.round(exact);
      if (exact !== last) direction = exact > last ? 1 : -1;
      last = exact;
      // Unpack ahead of the way the visitor is going.
      open(want);
      for (let n = 1; n <= KEEP; n += 1) { open(want + n * direction); if (n < 4) open(want - n * direction); }
      keep(want);
      if (!ready.size) return;

      let before = -1;
      let after = -1;
      for (const i of ready.keys()) {
        if (i <= exact && i > before) before = i;
        if (i >= exact && (after < 0 || i < after)) after = i;
      }
      const resized = resize();
      if (quad) glide(exact, before, after, resized);
      else show(after < 0 || (before >= 0 && exact - before < after - exact) ? before : after, resized);
    },
  };
}
