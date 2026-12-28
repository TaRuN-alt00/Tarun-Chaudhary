/**
 * The sent note goes into the envelope from Tarun's photograph. The photograph was laid flat, the corners it cut
 * off were completed, and it was taken apart into the inside of the envelope, its front, its flap, the string and
 * the wax. Every part lies on the page in the same perspective, so that a sheet of paper, the visitor's own words
 * on it, can go between them.
 */
import { gsap } from 'gsap';

const FILES = './envelope';
// The envelope is 1000 wide and 804 high. x runs to the right and y down from its fold, z rises from its paper.
const [WIDE, HIGH] = [1000, 804];
// Its pictures are a little larger than it is.
const MARGIN = 30;
// How far away the camera is. At that distance one unit is one pixel of the scene.
const FAR = 2900;
/** The middle of the seal, and the stamp that presses it: the middle of its foot in its picture, and its size */
const SEAL = [530, 387];
const STAMP = { foot: [132, 270], scale: 0.6 };
/** How the envelope lies while it is open, and once it is sealed: leaned back, turned, and how far down */
const OPEN = { lean: 30, spin: -9, down: 150 };
const CLOSED = { lean: 15, spin: -6, down: -86 };
/** It lies a little to the left of the page it came from, clear of the edge of the window. */
const REST = -22;

const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const times = (a, k) => a.map((v) => v * k);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => times(a, 1 / Math.hypot(...a));

/** The camera, from how the envelope lies. Gives the place of a point and the direction of a line as the camera sees them. */
function camera({ lean, spin, down, aside }) {
  const [a, b] = [(lean * Math.PI) / 180, (spin * Math.PI) / 180];
  const along = ([x, y, z]) => {
    const across = Math.cos(b) * x - Math.sin(b) * y;
    const up = Math.sin(b) * x + Math.cos(b) * y;
    return [across, Math.cos(a) * up - Math.sin(a) * z, -Math.sin(a) * up - Math.cos(a) * z];
  };
  const place = ([x, y, z]) => add(along([x - WIDE / 2, y - HIGH / 2, z]), [aside, down, FAR]);
  return { along, place };
}

/** Lays an element into the scene: its corner, and what one of its own pixels to the right and down are, seen from the camera. */
function pose(element, corner, right, down) {
  const k = 1 / corner[2];
  const row = ([x, y, z]) => [FAR * x * k, FAR * y * k, 0, z * k];
  const m = [...row(right), ...row(down), 0, 0, 1, 0, FAR * corner[0] * k, FAR * corner[1] * k, 0, 1];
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
  const parts = { closed: scene.querySelector('.closed'), seal: scene.querySelector('.seal'), ground: scene.querySelector('.ground') };
  let ready;
  let whole = false;
  let show;
  const view = { ...CLOSED, aside: REST, jolt: 0 };
  let k = 1;

  /** Puts the scene in the middle of the page and everything that is in it already where the camera sees it. */
  function aim() {
    // It is a little wider than the page that was written on, but it leaves the window and the links above it free.
    k = Math.min(box.clientWidth * 1.07, innerWidth * 0.9, box.clientHeight * (innerWidth > 860 ? 1.36 : 1.1)) / WIDE;
    const jolt = [-4, 9].map((v) => v * view.jolt);
    scene.style.transform = `translate(${box.clientWidth / 2 + jolt[0]}px,${box.clientHeight / 2 + jolt[1]}px) scale(${k})`;
    const { along, place } = camera(view);
    const right = along([1, 0, 0]);
    const down = along([0, 1, 0]);
    const lay = (part, x, y, z) => part && pose(part, place([x, y, z]), right, down);
    lay(parts.ground, 12, 30, -14);
    for (const name of ['open', 'front', 'closed']) lay(parts[name], -MARGIN, -MARGIN, 0);
    lay(parts.seal, 400, 258, 2);
    return { along, place, right, down };
  }
  function settle() {
    aim();
    // What is said about it stands below its lowest corner.
    const { place } = camera({ ...CLOSED, aside: 0 });
    const low = Math.max(...[[0, HIGH, 0], [WIDE, HIGH, 0]].map(place).map(([, y, z]) => (FAR * y) / z));
    sheet.style.setProperty('--under', `${Math.round(low * k)}px`);
  }
  new ResizeObserver(() => { if (sheet.matches('.is-sent')) settle(); }).observe(box);

  /** Fetches the parts as soon as someone starts to write. */
  function prepare() {
    ready ??= (async () => {
      if (still) return;
      const parcel = document.createDocumentFragment();
      const open = picture('open', 'open', parcel, WIDE + 2 * MARGIN, HIGH + 2 * MARGIN);
      parts.shade = make('shade', parcel);
      parts.flap = STRIPS.map(([from, to]) => {
        const strip = make('flap', parcel);
        strip.style.height = `${to - from}px`;
        strip.style.backgroundPosition = `0 ${-from}px`;
        return strip;
      });
      parts.cast = make('cast', parcel);
      parts.letter = make('letter', parcel);
      parts.front = make('front', parcel);
      make('', parts.front);
      const rest = [picture('wax', 'wax', parcel, 260, 260), picture('stamp', 'stamp', parcel, 264, 392), ...['flap', 'lining', 'front', 'shade'].map((file) => {
        const image = new Image();
        image.src = `${FILES}/${file}.webp`;
        return image.decode();
      })];
      [parts.open, parts.wax, parts.stamp] = await Promise.all([open, ...rest]);
      await Promise.all([parts.closed, parts.seal].map((image) => { image.loading = 'eager'; return image.decode(); }));
      parts.ground.after(parcel);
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
    sheet.classList.remove('is-sealed', 'is-taken');
    parts.letter?.replaceChildren();
    for (const name of ['closed', 'seal']) parts[name].removeAttribute('style');
    Object.assign(view, CLOSED, { aside: REST, jolt: 0 });
  }

  /** The envelope is taken away, and a blank page is left. */
  function take() {
    const sealed = sheet.matches('.is-sealed');
    reset();
    if (!sealed || still) return;
    sheet.classList.add('is-taken');
    show = gsap.to(view, { aside: 1700, spin: 9, duration: 0.6, ease: 'power2.in', onUpdate: aim, onComplete: reset });
  }

  /**
   * @param {{note: string, name: string}} letter
   * @param {(name: string) => void} cue called when something can be heard
   */
  function seal(letter, cue) {
    reset();
    settle();
    if (!whole) {
      sheet.classList.add('is-sealed');
      cue('stamp');
      return;
    }

    const [width, height] = write(letter);
    box.classList.add('is-playing');

    // The page begins exactly where the form was, facing the visitor.
    const from = { middle: [0, 0, FAR], right: [1, 0, 0], down: [0, 1, 0], unit: 1 / k };
    const fits = Math.min(850 / width, 700 / (height / 2));
    const half = (height / 2) * fits;
    // It comes to rest so deep that its first lines can still be read in the mouth of the envelope.
    const deep = Math.min(HIGH - 30, half + 24);

    const s = { come: 0, fold: 0, turn: 0, slide: 0, flap: 1, string: 0, wax: 0, stamp: 1, view: 0 };
    const light = (part, value) => { part.style.filter = `brightness(${value.toFixed(3)})`; };

    function draw() {
      for (const way of ['lean', 'spin', 'down']) view[way] = mix(OPEN[way], CLOSED[way], s.view);
      // The envelope is pushed under the page from the right.
      view.aside = REST + (1 - s.come) * 1500;
      view.spin += (1 - s.come) * 16;
      const { along, place, right, down } = aim();

      // The page: turned to lie like the envelope, folded once, pushed in
      const x = unit(mix3(from.right, right, s.turn));
      const flat = mix3(from.down, down, s.turn);
      const y = unit(add(flat, x, -dot(flat, x)));
      const away = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
      const px = mix(from.unit, fits, s.turn);
      const over = add(place([500, -26, 90 * (1 - s.slide) + 4]), [REST - view.aside, 0, 0]);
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
      // Its shadow, for as long as it is held above the table
      const tall = height * mix(1, 0.5, s.fold);
      pose(parts.cast, add(add(left, y, (-height / 2) * px), [-22 / k, 40 / k, 0]), times(x, (px * width) / 100), times(y, (px * tall) / 100));
      parts.cast.style.opacity = 1 - s.slide;

      // The flap: from lying open behind the envelope to lying on it
      const open = s.flap * 164;
      const bend = 13 * Math.sin((Math.PI * Math.min(open, 150)) / 150);
      let edge = [0, 4, 0.5];
      parts.flap.forEach((strip, i) => {
        const a = ((open + bend * (i - 1)) * Math.PI) / 180;
        const lean = [0, Math.cos(a), Math.sin(a)];
        pose(strip, place(edge), right, along(lean));
        edge = add(edge, lean, 140);
        // The lamp of the photograph stands behind the envelope. Past the upright we look at the inside.
        const facing = 0.5 * Math.sin(a) + 0.77 * Math.cos(a);
        const inside = a > Math.PI / 2;
        strip.classList.toggle('is-inside', inside);
        light(strip, inside ? 0.4 + 0.75 * Math.max(0, -facing) : 0.35 + 0.65 * (facing / 0.77));
      });
      const above = open < 90;
      box.classList.toggle('is-closing', above);
      const a = (open * Math.PI) / 180;
      const cast = [0.5 * Math.sin(a), Math.cos(a) + 0.62 * Math.sin(a), 0];
      pose(parts.shade, place(add([-40, 0, 0.3], cast, -40)), times(right, 1080 / 270), times(along(cast), 520 / 130));
      parts.shade.style.opacity = above ? 0.55 : 0.6;

      // The string is drawn tight from both ends.
      const reach = mix(-4, 52, s.string);
      parts.closed.style.opacity = s.string > 0 ? 1 : 0;
      const mask = s.string < 1 ? `linear-gradient(#000 ${reach - 5}%,#0000 ${reach}%,#0000 ${100 - reach}%,#000 ${105 - reach}%)` : 'none';
      parts.closed.style.webkitMaskImage = mask;
      parts.closed.style.maskImage = mask;

      const drop = 0.12 + 0.88 * s.wax;
      parts.wax.style.opacity = Math.min(1, s.wax * 5);
      pose(parts.wax, place([SEAL[0] - 130 * drop, SEAL[1] - 129 * drop, 1.5]), times(right, drop), times(down, drop));
      const at = place([...SEAL, 0]);
      const size = STAMP.scale * (1 + 0.4 * s.stamp);
      parts.stamp.style.opacity = Math.min(1, (1 - s.stamp) * 9);
      parts.stamp.style.transform = `translate(${(FAR * at[0]) / at[2] - STAMP.foot[0]}px,${(FAR * at[1]) / at[2] - STAMP.foot[1] - s.stamp * 800}px) scale(${size})`;
    }

    gsap.set(parts.seal, { opacity: 0 });
    show = gsap.timeline({ onUpdate: draw, onComplete: () => box.classList.remove('is-playing') });
    show
      .to(s, { come: 1, duration: 0.86, ease: 'power3.out' }, 0.08)
      .to(s, { fold: 1, duration: 0.72, ease: 'power2.inOut' }, 0.16)
      .to(s, { turn: 1, duration: 0.86, ease: 'power3.inOut' }, 0.2)
      .call(cue, ['paper'], 0.6)
      .to(s, { slide: 1, duration: 0.72, ease: 'power2.inOut' }, 0.98)
      .to(s, { view: 1, duration: 1.6, ease: 'sine.inOut' }, 1.1)
      .to(s, { flap: 0, duration: 0.6, ease: 'power2.in' }, 1.66)
      .call(cue, ['paper'], 2.22)
      .to(s, { string: 1, duration: 0.3, ease: 'power2.in' }, 2.28)
      .to(s, { wax: 1, duration: 0.6, ease: 'power3.out' }, 2.46)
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

  return { prepare, lay, seal, take };
}
