/**
 * The sent note goes into the envelope from Tarun's photograph. The photograph was taken apart into its table,
 * the inside of the envelope, its front, its flap, the string and the wax. Every part is laid back into it with
 * the camera of the photograph, so that a sheet of paper, the visitor's own words on it, can go between them.
 */
import { gsap } from 'gsap';

const FILES = './envelope';
const PHOTO = [832, 1248];
// The camera, worked out from the four corners of the envelope. The envelope is 1000 wide and 804 high, y runs
// down from its fold and z rises from its paper.
const FOCUS = 2900.1;
const CENTRE = [416, 624];
const TURN = [[0.87103, 0.49106, -0.0132], [-0.41834, 0.72743, -0.54391], [0.25749, -0.47928, -0.83904]];
const AT = [-655.2, -43.5, 3119.7];
const HIGH = 804;
/** The middle of the seal, and how far down in the photograph the finished picture is centred */
const SEAL = [415, 641];
const SETTLED = 711;

const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const times = (a, k) => a.map((v) => v * k);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => times(a, 1 / Math.hypot(...a));
const along = (v) => TURN.map((row) => dot(row, v));
const place = (p) => add(along(p), AT);

/** Lays an element into the photograph: its corner, and what one of its own pixels to the right and down are, seen from the camera. */
function pose(element, corner, right, down) {
  const see = ([x, y, z]) => [FOCUS * x + CENTRE[0] * z, FOCUS * y + CENTRE[1] * z, z];
  const [r, d, o] = [see(right), see(down), see(corner)];
  const k = 1 / o[2];
  const m = [r[0] * k, r[1] * k, 0, r[2] * k, d[0] * k, d[1] * k, 0, d[2] * k, 0, 0, 1, 0, o[0] * k, o[1] * k, 0, 1];
  element.style.transform = `matrix3d(${m.map((v) => +v.toFixed(8)).join()})`;
}

const make = (name, parent, tag = 'div') => {
  const element = document.createElement(tag);
  element.className = name;
  parent.append(element);
  return element;
};
async function picture(name, file, parent, width, height) {
  const image = make(name, parent, 'img');
  Object.assign(image, { alt: '', width, height, src: `${FILES}/${file}.webp` });
  await image.decode();
  return image;
}

/** The flap bends a little while it moves, so it is made of three strips. */
const STRIPS = [[0, 141], [140, 281], [280, 420]];

export function createEnvelope(sheet, { still = false } = {}) {
  const box = sheet.querySelector('.envelope');
  const scene = box.querySelector('.scene');
  const parts = {};
  let ready;
  let whole = false;
  let show;
  let size = [1, 1];
  const view = { y: SETTLED, zoom: 1, jolt: 0 };

  function aim() {
    size = [box.clientWidth, box.clientHeight];
    const k = scale();
    // Never past the edge of the photograph
    const half = size[1] / 2 / k;
    const y = Math.min(PHOTO[1] - half, Math.max(half, view.y));
    const jolt = [-4, 9].map((v) => v * view.jolt);
    scene.style.transform = `translate(${size[0] / 2 + jolt[0]}px,${size[1] / 2 + jolt[1]}px) scale(${k}) translate(${-PHOTO[0] / 2}px,${-y}px)`;
    return y;
  }
  const scale = () => (Math.max(size[0], size[1] * 0.78) / PHOTO[0]) * view.zoom;
  new ResizeObserver(() => { if (sheet.matches('.is-sent')) aim(); }).observe(box);

  /** Fetches the parts as soon as someone starts to write. */
  function prepare() {
    ready ??= (async () => {
      if (still) return;
      const parcel = document.createDocumentFragment();
      const open = picture('open', 'open', parcel, ...PHOTO);
      parts.shade = make('shade', parcel);
      parts.flap = STRIPS.map(([from, to]) => {
        const strip = make('flap', parcel);
        strip.style.height = `${to - from}px`;
        strip.style.backgroundPosition = `0 ${-from}px`;
        return strip;
      });
      parts.letter = make('letter', parcel);
      parts.front = make('front', parcel);
      make('', parts.front);
      const rest = [picture('wax', 'wax', parcel, 232, 232), picture('stamp', 'stamp', parcel, 264, 440), ...['flap', 'lining', 'front', 'shade'].map((file) => {
        const image = new Image();
        image.src = `${FILES}/${file}.webp`;
        return image.decode();
      })];
      [parts.open, parts.wax, parts.stamp] = await Promise.all([open, ...rest]);
      parts.closed = scene.querySelector('.closed');
      parts.seal = scene.querySelector('.seal');
      await Promise.all([parts.closed, parts.seal].map((image) => { image.loading = 'eager'; return image.decode(); }));
      scene.prepend(parcel);
      whole = true;
    })().catch(() => {});
    return ready;
  }

  /** Has the envelope lie ready before the note arrives. On a slow connection the sealed picture alone has to do. */
  const lay = () => Promise.race([prepare(), new Promise((resolve) => { setTimeout(resolve, 1500); })]);

  /** The page as it lies there, with what was written on it, in two halves that can be folded. */
  function write({ note, name }) {
    const [width, height] = [sheet.clientWidth, sheet.clientHeight];
    const page = document.createElement('div');
    page.className = 'page';
    page.style.cssText = `width:${width}px;height:${height}px`;
    const copy = (from, text) => {
      const style = getComputedStyle(from);
      const element = make('', page);
      element.style.cssText = `left:${from.offsetLeft}px;top:${from.offsetTop}px;width:${from.offsetWidth}px;height:${from.offsetHeight}px;padding:${style.padding};font:${style.font};text-transform:${style.textTransform};background:${style.backgroundImage}`;
      element.textContent = text;
    };
    copy(sheet.querySelector('h3'), sheet.querySelector('h3').textContent);
    copy(sheet.querySelector('textarea'), note);
    copy(sheet.querySelector('.field-sign label'), 'Signed');
    copy(sheet.querySelector('[name=signed]'), name || 'nobody');
    parts.halves = [page, page.cloneNode(true)].map((half, i) => {
      const fold = document.createElement('div');
      fold.className = 'half';
      fold.style.cssText = `width:${width}px;height:${height / 2}px`;
      half.style.top = `${(-i * height) / 2}px`;
      fold.append(half);
      return fold;
    });
    parts.letter.replaceChildren(parts.halves[1], parts.halves[0]);
    return [width, height];
  }

  function reset() {
    show?.kill();
    show = null;
    box.classList.remove('is-playing');
    sheet.classList.remove('is-sealed');
    parts.letter?.replaceChildren();
    for (const name of ['closed', 'seal']) scene.querySelector(`.${name}`).removeAttribute('style');
    Object.assign(view, { y: SETTLED, zoom: 1, jolt: 0 });
  }

  /**
   * @param {{note: string, name: string}} letter
   * @param {(name: string) => void} cue called when something can be heard
   */
  function seal(letter, cue) {
    reset();
    aim();
    if (!whole) {
      sheet.classList.add('is-sealed');
      cue('stamp');
      return;
    }

    const [width, height] = write(letter);
    box.classList.add('is-playing');
    Object.assign(view, { y: 0, zoom: 1.03 });
    const start = aim();

    // The page begins exactly where the form was, facing the visitor, a little above the table.
    const far = 2900;
    const small = far / FOCUS / scale();
    const from = { middle: [0, ((start - CENTRE[1]) * far) / FOCUS, far], right: [1, 0, 0], down: [0, 1, 0], unit: small };
    const fits = Math.min(850 / width, 700 / (height / 2));
    const half = (height / 2) * fits;
    const right = along([1, 0, 0]);
    const down = along([0, 1, 0]);
    // It comes to rest so deep that its first lines can still be read in the mouth of the envelope.
    const deep = Math.min(HIGH - 30, half + 24);

    const s = { fold: 0, turn: 0, slide: 0, flap: 1, string: 0, wax: 0, stamp: 1, view: 0 };
    const light = (part, value) => { part.style.filter = `brightness(${value.toFixed(3)})`; };

    function draw() {
      view.y = mix(start, SETTLED, s.view);
      view.zoom = mix(1.03, 1, s.view);
      aim();

      // The page: turned into the photograph, folded once, pushed in
      const x = unit(mix3(from.right, right, s.turn));
      const flat = mix3(from.down, down, s.turn);
      const y = unit(add(flat, x, -dot(flat, x)));
      const away = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
      const px = mix(from.unit, fits, s.turn);
      const over = place([500, -26, 90 * (1 - s.slide) + 4]);
      const middle = add(mix3(from.middle, over, s.turn), down, (deep + 26) * s.slide);
      const left = add(middle, x, (-width / 2) * px);
      pose(parts.halves[0], add(left, y, (-height / 2) * px), times(x, px), times(y, px));
      const angle = Math.PI * s.fold;
      const back = add(times(y, Math.cos(angle)), away, Math.sin(angle));
      pose(parts.halves[1], left, times(x, px), times(back, px));
      parts.halves[1].style.visibility = s.fold > 0.97 ? 'hidden' : '';
      parts.letter.style.zIndex = s.slide > 0 ? 2 : 6; // above everything until it goes in
      light(parts.halves[0], mix(1, 0.86, s.turn) - 0.1 * s.slide);
      light(parts.halves[1], mix(1, 0.86, s.turn) * (1 - 0.6 * Math.sin(angle)));

      // The flap: from lying open behind the envelope to lying on it
      const open = s.flap * 164;
      const bend = 13 * Math.sin((Math.PI * Math.min(open, 150)) / 150);
      let edge = [0, 0, 0.5];
      parts.flap.forEach((strip, i) => {
        const a = ((open + bend * (i - 1)) * Math.PI) / 180;
        const lean = [0, Math.cos(a), Math.sin(a)];
        pose(strip, place(edge), right, along(lean));
        edge = add(edge, lean, 140);
        // The lamp of the photograph stands behind the envelope, to the left. Past the upright we look at the inside.
        const facing = 0.5 * Math.sin(a) + 0.77 * Math.cos(a);
        const inside = a > Math.PI / 2;
        strip.classList.toggle('is-inside', inside);
        light(strip, inside ? 0.4 + 0.75 * Math.max(0, -facing) : 0.35 + 0.65 * (facing / 0.77));
      });
      const above = open < 90;
      box.classList.toggle('is-closing', above);
      const a = (open * Math.PI) / 180;
      const cast = [0.5 * Math.sin(a), Math.cos(a) + 0.62 * Math.sin(a), 0];
      const [sx, sy] = [1080 / 270, 520 / 130];
      pose(parts.shade, place(add([-40, 0, 0.3], cast, -40)), times(right, sx), times(along(cast), sy));
      parts.shade.style.opacity = above ? 0.55 : 0.6;

      // The string is drawn tight from both ends.
      const reach = mix(27, 52, s.string);
      parts.closed.style.opacity = s.string > 0 ? 1 : 0;
      const mask = s.string < 1 ? `linear-gradient(144.4deg,#000 ${reach - 3}%,#0000 ${reach}%,#0000 ${100 - reach}%,#000 ${103 - reach}%)` : 'none';
      parts.closed.style.webkitMaskImage = mask;
      parts.closed.style.maskImage = mask;

      parts.wax.style.opacity = Math.min(1, s.wax * 5);
      parts.wax.style.transform = `translate(${SEAL[0] - 119}px,${SEAL[1] - 117}px) scale(${0.12 + 0.88 * s.wax})`;
      const height3 = s.stamp;
      parts.stamp.style.opacity = Math.min(1, (1 - height3) * 4);
      parts.stamp.style.transform = `translate(${SEAL[0] - 132}px,${SEAL[1] - 326 - height3 * 430}px) scale(${0.57 * (1 + 0.4 * height3)})`;
    }

    gsap.set(parts.seal, { opacity: 0 });
    show = gsap.timeline({ onUpdate: draw, onComplete: () => box.classList.remove('is-playing') });
    show
      .to(s, { fold: 1, duration: 0.72, ease: 'power2.inOut' }, 0.16)
      .to(s, { turn: 1, duration: 0.86, ease: 'power3.inOut' }, 0.2)
      .call(cue, ['paper'], 0.6)
      .to(s, { slide: 1, duration: 0.72, ease: 'power2.inOut' }, 0.98)
      .to(s, { view: 1, duration: 1.6, ease: 'sine.inOut' }, 1.1)
      .to(s, { flap: 0, duration: 0.6, ease: 'power2.in' }, 1.66)
      .call(cue, ['paper'], 2.22)
      .to(s, { string: 1, duration: 0.3, ease: 'power2.in' }, 2.28)
      .to(s, { wax: 1, duration: 0.5, ease: 'power2.out' }, 2.56)
      .to(s, { stamp: 0, duration: 0.42, ease: 'power3.in' }, 2.86)
      .call(() => {
        gsap.set(parts.seal, { opacity: 1 });
        s.wax = 0;
        sheet.classList.add('is-sealed');
        cue('stamp');
      }, null, 3.28)
      .to(view, { keyframes: { jolt: [0, 1, -0.6, 0.25, 0] }, duration: 0.26, ease: 'none' }, 3.28)
      .to(s, { stamp: 1, duration: 0.55, ease: 'power2.in' }, 3.5);
    draw();
  }

  return { prepare, lay, seal, reset };
}
