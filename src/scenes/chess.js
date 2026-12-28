/**
 * The chess game. A camera walks along the board, from the first pawn to the fallen king, and the visitor's
 * scroll is what moves it. The walk is stored as single pictures. All of them wait compressed; only the few
 * around the current one are kept decoded, so a long section does not fill the memory.
 */
import { loadImage } from './gl.js';

export const FRAMES = 69;
const NEAR = 7;

/** @returns {null | object} */
export function createChess(canvas, { tall = false, still = false } = {}) {
  const pen = canvas.getContext('2d', { alpha: false });
  if (!pen || !('createImageBitmap' in window)) return null;
  const folder = `./chess/${tall ? 'tall' : 'wide'}`;
  const images = new Array(FRAMES);
  const ready = new Map();
  const opening = new Set();
  const state = { visible: false, at: 0 };
  let drawn = -1;
  let direction = 1;
  let loading;

  async function fetchFrame(i) {
    images[i] = await loadImage(`${folder}/${String(i).padStart(2, '0')}.webp`);
  }

  /** Coarse steps first, so there is something to show wherever the visitor lands. */
  function load() {
    if (loading) return loading;
    const order = [];
    for (const step of [17, 4, 2, 1]) for (let i = 0; i < FRAMES; i += step) if (!order.includes(i)) order.push(i);
    const queue = still ? [FRAMES - 1] : order;
    const first = fetchFrame(queue.shift());
    const work = async () => { while (queue.length) await fetchFrame(queue.shift()).catch(() => {}); };
    loading = first;
    first.then(() => Promise.all([work(), work(), work(), work()]), () => {});
    return loading;
  }

  function open(i) {
    if (!images[i] || ready.has(i) || opening.has(i) || opening.size >= 3) return;
    opening.add(i);
    createImageBitmap(images[i]).then((bitmap) => ready.set(i, bitmap), () => {}).finally(() => opening.delete(i));
  }

  return {
    state,
    load,
    render() {
      if (!state.visible) return;
      const exact = state.at * (FRAMES - 1);
      const want = Math.round(exact);
      if (this.last !== undefined && exact !== this.last) direction = exact > this.last ? 1 : -1;
      this.last = exact;
      // Decode ahead of the way the visitor is going.
      open(want);
      for (let n = 1; n <= NEAR; n += 1) { open(want + n * direction); if (n < 4) open(want - n * direction); }
      for (const [i, bitmap] of ready) if (Math.abs(i - want) > NEAR + 2 && i !== drawn) { bitmap.close(); ready.delete(i); }

      let best = -1;
      for (const i of ready.keys()) if (best < 0 || Math.abs(i - want) < Math.abs(best - want)) best = i;
      if (best < 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const width = Math.round(canvas.clientWidth * dpr);
      const height = Math.round(canvas.clientHeight * dpr);
      const resized = canvas.width !== width || canvas.height !== height;
      if (!resized && best === drawn) return;
      if (resized) { canvas.width = width; canvas.height = height; }
      drawn = best;
      const picture = ready.get(best);
      // Cover the stage. The piece stands left of the middle, so the picture is cut around it.
      const scale = Math.max(width / picture.width, height / picture.height);
      const w = width / scale;
      const h = height / scale;
      pen.imageSmoothingQuality = 'high';
      pen.drawImage(picture, Math.max(0, Math.min(picture.width - w, picture.width * (tall ? 0.45 : 0.27) - w * (tall ? 0.48 : 0.27))), (picture.height - h) * 0.42, w, h, 0, 0, width, height);
    },
  };
}
