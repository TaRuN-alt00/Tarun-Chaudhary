/**
 * The sent note goes into the envelope from Tarun's photograph. The photograph was laid flat, the corners it cut
 * off were completed, and it was taken apart into the inside of the envelope, its front, its flap, the string and
 * the wax. Every part lies on the page in the same perspective, so that a letter, the visitor's own words in it,
 * can go between them.
 */
import { gsap } from 'gsap';

// The names of these files change with their content, so a page that is still open never gets the parts of another version.
const FILES = import.meta.glob('../envelope/*.webp', { eager: true, query: '?url', import: 'default' });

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
const OPEN = { lean: 24, spin: -5, down: 150 };
const CLOSED = { lean: 14, spin: -5, down: -70 };
/** The flap bends a little while it moves, so it is made of three strips. */
const STRIPS = [[0, 141], [140, 281], [280, 420]];
/** The longest step the scene takes in one frame, in milliseconds */
const STEP = 64;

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
const fetched = async (name) => {
  const response = await fetch(FILES[`../envelope/${name}.webp`]);
  if (!response.ok) throw new Error(`${name} did not arrive`);
  return createImageBitmap(await response.blob());
};
/** A picture that is already unpacked, so that it never appears a moment too late. */
function plate(name, parent, image, { from = 0, to = image.height } = {}) {
  const canvas = make(name, parent, 'canvas');
  canvas.width = image.width;
  canvas.height = to - from;
  canvas.getContext('2d').drawImage(image, 0, -from);
  return canvas;
}

export function createEnvelope(sheet, { still = false } = {}) {
  const box = sheet.querySelector('.envelope');
  const scene = box.querySelector('.scene');
  // The finished envelope is there from the start, for a page that cannot or should not move.
  const parts = { ground: scene.querySelector('.ground'), whole: scene.querySelector('.whole'), mark: scene.querySelector('.mark') };
  let ready;
  let complete = false;
  let show;
  const view = { ...CLOSED, aside: 0, jolt: 0 };
  let k = 1;

  /** Puts the scene in the middle of the page and the envelope to where the camera sees it. */
  function aim() {
    // As wide as the page that was written on, as long as it leaves what stands around it free.
    k = Math.min(box.clientWidth, innerWidth * 0.86, box.clientHeight * 1.2) / WIDE;
    const jolt = [-4, 9].map((v) => v * view.jolt);
    scene.style.transform = `translate(${box.clientWidth / 2 + jolt[0]}px,${box.clientHeight / 2 + jolt[1]}px) scale(${k})`;
    const { along, place } = camera(view);
    const right = along([1, 0, 0]);
    const down = along([0, 1, 0]);
    const lay = (part, x, y, z) => part && pose(part, place([x, y, z]), right, down);
    lay(parts.ground, 12, 30, -14);
    for (const name of ['whole', 'open', 'front', 'closed']) lay(parts[name], -MARGIN, -MARGIN, 0);
    for (const name of ['mark', 'seal']) lay(parts[name], 400, 258, 2);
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
      const names = ['open', 'front', 'flap', 'lining', 'shade', 'closed', 'wax', 'seal', 'stamp'];
      const images = Object.fromEntries(await Promise.all(names.map(async (name) => [name, await fetched(name)])));
      const parcel = document.createDocumentFragment();
      parts.open = plate('open', parcel, images.open);
      parts.shade = plate('shade', parcel, images.shade);
      parts.flap = STRIPS.map(([from, to]) => ['flap', 'lining'].map((side) => plate('flap', parcel, images[side], { from, to })));
      parts.cast = make('cast', parcel);
      parts.letter = make('letter', parcel);
      parts.front = plate('front', parcel, images.open);
      // The front is the picture of the open envelope without its mouth. Its edge throws a shadow on what is inside.
      const front = parts.front.getContext('2d');
      front.globalCompositeOperation = 'destination-in';
      front.drawImage(images.front, 0, 0);
      const cut = await createImageBitmap(parts.front);
      front.globalCompositeOperation = 'destination-over';
      Object.assign(front, { shadowColor: '#0a0603c0', shadowBlur: 16, shadowOffsetX: -1, shadowOffsetY: -6 });
      front.drawImage(cut, 0, 0);
      for (const name of ['closed', 'wax', 'seal', 'stamp']) parts[name] = plate(name, parcel, images[name]);
      parts.ground.after(parcel);
      complete = true;
    })().catch(() => {});
    return ready;
  }

  /** Has the envelope lie ready before the note arrives. On a slow connection the sealed picture alone has to do. */
  const lay = () => Promise.race([prepare(), new Promise((resolve) => { setTimeout(resolve, 1500); })]);

  /** The page as it lies there, with what was written on it, in three parts that can be folded like a letter. */
  function write({ note, name }) {
    const [width, height] = [sheet.clientWidth, sheet.clientHeight];
    const page = document.createElement('div');
    page.className = 'page';
    page.style.cssText = `width:${width}px;height:${height}px`;
    const copy = (from, text) => {
      const style = getComputedStyle(from);
      const spot = from.getBoundingClientRect();
      const corner = sheet.getBoundingClientRect();
      const element = make('', page);
      element.style.cssText = `left:${spot.left - corner.left}px;top:${spot.top - corner.top}px;width:${spot.width}px;height:${spot.height}px;padding:${style.padding};font:${style.font};text-transform:${style.textTransform};background:${style.backgroundImage}`;
      element.textContent = text;
    };
    copy(sheet.querySelector('h3'), sheet.querySelector('h3').textContent);
    copy(sheet.querySelector('textarea'), note);
    copy(sheet.querySelector('.field-sign label'), 'Signed');
    copy(sheet.querySelector('[name=signed]'), name || 'nobody');
    const third = height / 3;
    // From the top of the page down. The top is folded last, so it lies above the others.
    const [upper, middle, lower] = [0, 1, 2].map((i) => {
      const part = document.createElement('div');
      part.className = 'part';
      part.style.cssText = `width:${width}px;height:${third}px`;
      const front = page.cloneNode(true);
      front.style.top = `${-i * third}px`;
      part.append(front);
      if (i !== 1) make('back', part);
      return part;
    });
    make('', upper.lastChild).textContent = 'For him';
    parts.letter.replaceChildren(middle, lower, upper);
    parts.pages = { upper, middle, lower };
    return [width, third];
  }

  /** However long a frame takes, the scene goes on from where it was and leaves nothing out. */
  const steady = (time, delta) => { if (show && delta > STEP) show.startTime(show.startTime() + (delta - STEP) / 1000); };

  function reset() {
    show?.kill();
    show = null;
    gsap.ticker.remove(steady);
    box.classList.remove('is-playing', 'is-whole');
    sheet.classList.remove('is-sealed', 'is-taken');
    parts.letter?.replaceChildren();
    Object.assign(view, CLOSED, { aside: 0, jolt: 0 });
  }

  /** The envelope is taken away, and a blank page is left. */
  function take() {
    if (!sheet.matches('.is-sealed') || still) {
      reset();
      return;
    }
    show?.kill();
    box.classList.add('is-whole');
    sheet.classList.replace('is-sealed', 'is-taken');
    Object.assign(view, CLOSED, { jolt: 0 });
    show = gsap.to(view, { aside: 1700, spin: 9, duration: 0.6, ease: 'power2.in', onUpdate: aim, onComplete: reset });
    gsap.ticker.add(steady, false, true);
  }

  /**
   * @param {{note: string, name: string}} letter
   * @param {(name: string) => void} cue called when something can be heard
   */
  function seal(letter, cue) {
    reset();
    settle();
    if (!complete) {
      sheet.classList.add('is-sealed');
      cue('stamp');
      return;
    }

    const [width, third] = write(letter);
    const { upper, middle, lower } = parts.pages;
    box.classList.add('is-playing');

    // The page begins exactly where the form was, facing the visitor. Folded, it fits into the envelope.
    const fits = Math.min(840 / width, 330 / third);
    const tall = third * fits;
    const deep = tall + 14 + 40;

    const s = { lower: 0, upper: 0, carry: 0, come: 0, slide: 0, flap: 1, string: 0, wax: 0, stamp: 1, view: 0 };
    const light = (part, value) => { part.style.filter = `brightness(${value.toFixed(3)})`; };

    function drawLetter({ along, place }) {
      const right = along([1, 0, 0]);
      const down = along([0, 1, 0]);
      const x = unit(mix3([1, 0, 0], right, s.carry));
      const flat = mix3([0, 1, 0], down, s.carry);
      const y = unit(add(flat, x, -dot(flat, x)));
      // Out of the paper, towards the visitor
      const up = [x[2] * y[1] - x[1] * y[2], x[0] * y[2] - x[2] * y[0], x[1] * y[0] - x[0] * y[1]];
      const px = mix(1 / k, fits, s.carry);
      // First where it was written, then above the mouth of the envelope, then in it
      const above = add(place([500, -14 - tall / 2, 60 * (1 - s.slide) + 4]), [-view.aside, 0, 0]);
      const centre = add(mix3([0, 0, FAR], above, s.carry), down, deep * s.slide);
      const left = add(centre, x, (-width / 2) * px);
      const high = third * px;
      const paper = mix(1, 0.9, s.carry) - 0.12 * s.slide;

      pose(middle, add(left, y, -high / 2), times(x, px), times(y, px));
      light(middle, paper * (1 - 0.16 * Math.sin(Math.PI * Math.max(s.lower / 2, s.upper / 2))));

      const turned = (part, value, hinge, away) => {
        const angle = Math.PI * value;
        const reach = add(times(away, Math.cos(angle)), up, Math.sin(angle));
        const behind = angle > Math.PI / 2;
        part.classList.toggle('is-turned', behind);
        light(part, paper * (behind ? mix(0.62, 0.97, -Math.cos(angle)) : mix(0.7, 1, Math.cos(angle))));
        return [hinge, reach];
      };
      const [low, fromLow] = turned(lower, s.lower, add(left, y, high / 2), y);
      pose(lower, low, times(x, px), times(fromLow, px));
      const [top, fromTop] = turned(upper, s.upper, add(left, y, -high / 2), times(y, -1));
      pose(upper, add(top, fromTop, high), times(x, px), times(fromTop, -px));
      parts.letter.style.zIndex = s.slide > 0 ? 2 : 6; // in front of the envelope until it goes in

      // Its shadow on the table
      const over = Math.max(0, Math.cos(Math.PI * s.upper));
      const under = Math.max(0, Math.cos(Math.PI * s.lower));
      const corner = add(add(left, y, -high * (0.5 + over)), mix3([-22 / k, 40 / k, 0], [-14, 26, 0], s.carry));
      pose(parts.cast, corner, times(x, (px * width) / 100), times(y, (high * (1 + over + under)) / 100));
      parts.cast.style.opacity = Math.max(0, 1 - 1.6 * s.slide);
    }

    function draw() {
      for (const way of ['lean', 'spin', 'down']) view[way] = mix(OPEN[way], CLOSED[way], s.view);
      // The open envelope is pushed under the folded letter from the right.
      view.aside = (1 - s.come) * 1700;
      view.spin += (1 - s.come) * 10;
      const eye = aim();
      const { along, place, right, down } = eye;
      drawLetter(eye);

      // The flap: from lying open behind the envelope to lying on it
      const open = s.flap * 164;
      // Its tip stays behind a little, but the whole flap stands upright at the same moment.
      const bend = 12 * Math.abs(Math.sin((Math.PI * open) / 90));
      let edge = [0, mix(4, 8, s.flap), 0.5]; // a little below the fold, so that nothing shines through there
      // The lamp of the photograph stands behind the envelope. Past the upright we look at the inside.
      const a = (open * Math.PI) / 180;
      const facing = 0.5 * Math.sin(a) + 0.77 * Math.cos(a);
      const above = open < 90;
      parts.flap.forEach((sides, i) => {
        const tilt = ((open + bend * (i - 1)) * Math.PI) / 180;
        const lean = [0, Math.cos(tilt), Math.sin(tilt)];
        sides.forEach((side, j) => {
          pose(side, place(edge), right, along(lean));
          side.style.opacity = +(above !== Boolean(j));
          light(side, j ? 0.4 + 0.75 * Math.max(0, -facing) : 0.35 + 0.65 * (Math.max(0, facing) / 0.77));
        });
        edge = add(edge, lean, 140);
      });
      box.classList.toggle('is-closing', above);
      const cast = [0.5 * Math.sin(a), Math.cos(a) + 0.62 * Math.sin(a), 0];
      pose(parts.shade, place(add([-40, 0, 0.3], cast, -40)), times(right, 1080 / 270), times(along(cast), 520 / 130));
      parts.shade.style.opacity = above ? 0.55 : 0.6;

      // The string is drawn tight from both ends.
      const reach = mix(-4, 52, s.string);
      parts.closed.style.opacity = s.string > 0 ? 1 : 0;
      const mask = s.string > 0 && s.string < 1 ? `linear-gradient(#000 ${reach - 5}%,#0000 ${reach}%,#0000 ${100 - reach}%,#000 ${105 - reach}%)` : 'none';
      parts.closed.style.webkitMaskImage = mask;
      parts.closed.style.maskImage = mask;

      const drop = 0.12 + 0.88 * s.wax;
      parts.wax.style.opacity = Math.min(1, s.wax * 5);
      pose(parts.wax, place([SEAL[0] - 130 * drop, SEAL[1] - 129 * drop, 1.5]), times(right, drop), times(down, drop));
      const at = place([...SEAL, 0]);
      const size = STAMP.scale * (1 + 0.4 * s.stamp);
      parts.stamp.style.opacity = Math.min(1, (1 - s.stamp) * 9);
      parts.stamp.style.transform = `translate3d(${(FAR * at[0]) / at[2] - STAMP.foot[0]}px,${(FAR * at[1]) / at[2] - STAMP.foot[1] - s.stamp * 800}px,0) scale(${size})`;
    }

    parts.seal.style.opacity = 0;
    show = gsap.timeline({ onUpdate: draw, onComplete: () => gsap.ticker.remove(steady) });
    show
      // The letter is folded in three: first its lower part, then its upper part over it.
      .to(s, { lower: 1, duration: 0.62, ease: 'power2.inOut' }, 0.12)
      .call(cue, ['paper'], 0.3)
      .to(s, { upper: 1, duration: 0.62, ease: 'power2.inOut' }, 0.66)
      .call(cue, ['paper'], 0.86)
      // It is lifted, and the open envelope comes under it.
      .to(s, { carry: 1, duration: 0.7, ease: 'power2.inOut' }, 1.18)
      .to(s, { come: 1, duration: 0.85, ease: 'power3.out' }, 1.32)
      // It goes in, and only then the envelope is closed.
      .to(s, { slide: 1, duration: 0.72, ease: 'power2.inOut' }, 2.16)
      .call(cue, ['paper'], 2.3)
      .to(s, { flap: 0, duration: 0.6, ease: 'power2.in' }, 2.94)
      .to(s, { view: 1, duration: 1.1, ease: 'sine.inOut' }, 2.8)
      .call(cue, ['paper'], 3.48)
      .to(s, { string: 1, duration: 0.3, ease: 'power2.in' }, 3.58)
      .to(s, { wax: 1, duration: 0.6, ease: 'power3.out' }, 3.76)
      .to(s, { stamp: 0, duration: 0.42, ease: 'power3.in' }, 4.1)
      .call(() => {
        parts.seal.style.opacity = 1;
        s.wax = 0;
        sheet.classList.add('is-sealed');
        cue('stamp');
      }, null, 4.52)
      .to(view, { keyframes: { jolt: [0, 1, -0.6, 0.25, 0] }, duration: 0.26, ease: 'none' }, 4.52)
      .to(s, { stamp: 1, duration: 0.55, ease: 'power2.in' }, 4.74);
    draw();
    gsap.ticker.add(steady, false, true);
  }

  return { prepare, lay, seal, take };
}
