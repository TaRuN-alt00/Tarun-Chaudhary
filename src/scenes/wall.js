/**
 * The evidence wall: a large board that a camera travels across, following a
 * red string from photograph to photograph. The camera is a pure function of
 * scroll progress, so it is always correct after a resize or a jump.
 *
 * The board is laid out at the size at which it is seen from close by, not at its full 4800 units, and everything on
 * it is a small layer of its own. A phone would otherwise have to paint one picture of 12,600 by 8,000 pixels.
 */
const SUBJECT = { x: 2400, y: 1500 };
const WORLD = { w: 4800, h: 3046 };
const INTRO_END = 0.07;
const FINALE = 0.88;
const PICTURE = 2600; // how many pixels wide the picture of the board is
const TORCH = 512; // the light is drawn this large and stretched
const TAGS = 66; // height of the exhibit index along the bottom edge

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10);

export function createWall(section, { onChange }) {
  const wall = section.querySelector('.wall');
  const world = section.querySelector('.world');
  const canvas = section.querySelector('.strings');
  const torch = section.querySelector('.torch');
  const intro = section.querySelector('.wall-intro');
  const ending = section.querySelector('.wall-end');
  const tags = section.querySelector('.tags');
  const panels = [...section.querySelectorAll('.exhibit')];
  const ctx = canvas.getContext('2d');

  const stops = panels.map((panel) => {
    const { x, y, r } = panel.dataset;
    return { x: +x, y: +y, r: +r };
  });
  const span = (FINALE - INTRO_END) / stops.length;

  /**
   * A silent looping recording laid over the still photograph. Nothing is
   * requested until load() is called, only one clip ever plays, and the still
   * stays in place if the clip cannot.
   */
  function createClip(frame, src) {
    const thrifty = navigator.connection?.saveData;
    if (!src || thrifty) return { load() {}, play() {}, stop() {}, drop() {} };
    let video = null;
    let wanted = false;
    const start = () => video.play().catch(() => {});
    return {
      load() {
        if (video) return;
        video = document.createElement('video');
        Object.assign(video, { muted: true, loop: true, playsInline: true, disablePictureInPicture: true, preload: 'auto', tabIndex: -1 });
        video.addEventListener('playing', () => video.classList.toggle('is-playing', wanted));
        video.src = src;
        frame.querySelector('img').after(video);
      },
      play() {
        if (wanted) return;
        wanted = true;
        this.load();
        start();
      },
      stop() {
        if (!wanted) return;
        wanted = false;
        video.classList.remove('is-playing');
        video.pause();
      },
      /** Gives its decoder back, of which a phone has only a few. */
      drop() {
        if (!video || wanted) return;
        video.remove();
        video.removeAttribute('src');
        video.load();
        video = null;
      },
    };
  }

  // --- Build the board from the article markup -----------------------------
  const board = document.createElement('div');
  board.className = 'board-wall';
  world.append(board);
  const put = (x, y, r) => `left:calc(${x}px * var(--k));top:calc(${y}px * var(--k));transform:rotate(${r}deg)`;
  const photos = panels.map((panel, i) => {
    const { x, y, r } = stops[i];
    const source = panel.querySelector('img');
    const frame = document.createElement('div');
    frame.className = 'pin-photo';
    frame.style.cssText = put(x, y, r);
    const image = new Image(900, 562);
    image.alt = '';
    image.decoding = 'async';
    image.dataset.src = source.getAttribute('src');
    const label = document.createElement('b');
    label.textContent = panel.querySelector('h3').textContent;
    frame.append(image, label);
    world.append(frame);
    return { frame, clip: createClip(frame, panel.dataset.clip) };
  });
  const him = document.createElement('div');
  him.className = 'pin-him';
  him.style.cssText = put(SUBJECT.x, SUBJECT.y, -2);
  const portrait = new Image(600, 600);
  portrait.alt = '';
  portrait.dataset.src = './textures/tarun.webp';
  him.append(portrait);
  world.append(him);

  /** Images are requested one viewport before the wall is reached. */
  function load() {
    world.classList.add('is-loaded');
    for (const image of world.querySelectorAll('img[data-src]')) {
      image.src = image.dataset.src;
      delete image.dataset.src;
    }
  }

  const buttons = panels.map((panel, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = panel.querySelector('h3').textContent.split(' ')[0];
    button.setAttribute('aria-label', `Go to ${panel.querySelector('h3').textContent}`);
    button.addEventListener('click', () => api.goTo?.(positionOf(i)));
    tags.append(button);
    return button;
  });

  // --- Strings --------------------------------------------------------------
  const pinOf = (i) => ({ x: stops[i].x + Math.sin((stops[i].r * Math.PI) / 180) * 330, y: stops[i].y - 330 });
  const strings = [];
  const addString = (from, to, sag) => strings.push({ from, to, sag, x: 0, y: 0, vx: 0, vy: 0, grown: 0 });
  for (let i = 0; i < stops.length - 1; i += 1) addString(pinOf(i), pinOf(i + 1), 150);
  const centrePin = { x: SUBJECT.x + 14, y: SUBJECT.y - 350 };
  for (let i = 0; i < stops.length; i += 1) addString(pinOf(i), centrePin, 60);

  /** How much of a string has been unrolled, from 0 to 1 */
  function unrolled(i) {
    if (i >= stops.length - 1) return smooth(clamp((progress - FINALE - 0.012 * (i - stops.length + 1)) / 0.05));
    const t = clamp(((progress - INTRO_END) / span - i - 1) / MOVE + 0.12);
    return t > 0.12 ? clamp(smooth(t) + 0.02) : 0;
  }
  /** A damped spring moves the middle of a string. The camera shoves it when it passes. */
  function swing(string, shove, step) {
    string.vx += (-string.x * 90 - string.vx * 5) * step + shove[0] * 6 * step;
    string.vy += (-string.y * 90 - string.vy * 5) * step + shove[1] * 6 * step;
    string.x += string.vx * step;
    string.y += string.vy * step;
  }

  /**
   * On a phone the strings hang on the board itself as finished drawings, which are only uncovered and swung. A
   * canvas of the size of the screen would have to be painted and handed over for every frame.
   */
  let threads = null;
  function hangThreads() {
    threads = strings.map(({ from, to, sag }) => {
      const [dx, dy] = [to.x - from.x, to.y - from.y];
      const long = Math.hypot(dx, dy);
      const turn = Math.atan2(dy, dx);
      // The world as the string sees it, which lies along its own x
      const own = (x, y) => [x * Math.cos(turn) + y * Math.sin(turn), y * Math.cos(turn) - x * Math.sin(turn)];
      const [bx, by] = own(0, sag);
      const top = Math.min(0, by / 2) - 40;
      const high = Math.abs(by / 2) + 80;
      const line = `M0 0Q${long / 2 + bx} ${by} ${long} 0`;
      const cover = document.createElement('div');
      cover.className = 'thread';
      cover.style.cssText = `left:calc(${from.x - 40}px * var(--k));top:calc(${from.y + top}px * var(--k));width:calc(${long + 80}px * var(--k));height:calc(${high}px * var(--k));transform-origin:calc(40px * var(--k)) calc(${-top}px * var(--k))`;
      cover.innerHTML = `<svg viewBox="-40 ${top} ${long + 80} ${high}"><path d="${line}" transform="translate(${own(-13, 23)})" stroke="#0008" stroke-width="11"/><path d="${line}" stroke="#8c0d16" stroke-width="9"/><path d="${line}" stroke="#e0404a" stroke-width="3" stroke-dasharray="10 8"/></svg>`;
      world.append(cover);
      return { cover, drawing: cover.firstChild, turn, long: long + 80, sag: Math.max(60, Math.abs(by)), shown: -1, bent: 1 };
    });
  }
  function moveThreads(cam, delta) {
    const step = Math.min(delta, 1 / 30);
    const shove = lastCam ? [0, clamp((lastCam.y - cam.y + (lastCam.x - cam.x) * 0.4) * 0.5, -60, 60)] : [0, 0];
    threads.forEach((thread, i) => {
      const grown = unrolled(i);
      if (grown <= 0 && thread.shown <= 0) return;
      swing(strings[i], shove, step);
      const bent = clamp(1 + strings[i].y / thread.sag, 0.6, 1.5);
      if (grown === thread.shown && Math.abs(bent - thread.bent) < 0.002) return;
      const { cover, drawing, turn, long } = thread;
      Object.assign(thread, { shown: grown, bent });
      cover.style.visibility = grown > 0 ? 'visible' : 'hidden';
      // The cover is pulled back along the string while the drawing under it stays where it is.
      const back = (1 - grown) * long * k;
      cover.style.overflow = grown < 1 ? 'hidden' : 'visible';
      cover.style.transform = `rotate(${turn}rad) scaleY(${bent.toFixed(4)}) translateX(${-back}px)`;
      drawing.style.transform = `translateX(${back}px)`;
    });
  }

  // --- Camera ---------------------------------------------------------------
  let width = 0;
  let height = 0;
  let dpr = 1;
  let layout = ''; // 'below': the report lies under the photograph; 'low': beside it on a phone on its side; 'beside'
  let narrow = false;
  let light = false; // a phone, either way up
  let k = 1; // pixels for one unit of the board

  function resize() {
    width = wall.clientWidth;
    height = wall.clientHeight;
    const before = layout;
    const small = window.matchMedia('(max-width: 860px)').matches;
    layout = window.matchMedia('(orientation: landscape) and (max-height: 539px)').matches ? 'low' : small ? 'below' : 'beside';
    narrow = layout === 'below';
    light = small || layout === 'low';
    if (before !== layout) active = null; // the report that is open has to be put in its new place
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    // A phone does without the canvas, see hangThreads().
    canvas.width = light ? 0 : Math.round(width * dpr);
    canvas.height = light ? 0 : Math.round(height * dpr);
    if (light && !threads) hangThreads();
    world.classList.toggle('has-threads', light);
    threads?.forEach((thread) => { thread.shown = -1; });
    k = Math.min(1, close(0).s * (1 + PUSH));
    world.style.setProperty('--k', k.toFixed(4));
    // The picture of the board is never drawn larger than it is.
    const drawn = Math.min(WORLD.w * k, PICTURE / (window.devicePixelRatio || 1));
    board.style.width = `${drawn}px`;
    board.style.height = `${(drawn * WORLD.h) / WORLD.w}px`;
    board.style.transform = `scale(${(WORLD.w * k) / drawn})`;
    fit();
  }

  /** Tighten a report step by step until it fits the space the screen leaves for it. */
  function fit() {
    const room = { below: height * 0.745 - TAGS, low: height - 16, beside: height - TAGS - 40 }[layout];
    for (const panel of panels) {
      let level = 0;
      panel.dataset.fit = level;
      while (panel.offsetHeight > room && level < (layout === 'low' ? 8 : 5)) {
        level += 1;
        panel.dataset.fit = level;
      }
    }
  }

  function close(i) {
    const place = { x: stops[i].x, y: stops[i].y, r: stops[i].r * 0.6 };
    // The photograph has the left side to itself, above the names.
    if (layout === 'low') return { ...place, s: Math.min((width * 0.42) / 980, (height - 74) / 690), fx: 0.22, fy: 0.5 - 20 / height };
    const s = narrow ? Math.min((width * 0.88) / 980, (height * 0.27) / 690) : Math.min((width * 0.5) / 980, (height * 0.76) / 690, 1);
    return { ...place, s, fx: narrow ? 0.5 : 0.31, fy: narrow ? 0.18 : 0.48 };
  }
  function wide(zoom) {
    const s = Math.max(width / WORLD.w, height / WORLD.h) * zoom;
    return { x: WORLD.w / 2, y: WORLD.h / 2, s, r: 0, fx: 0.5, fy: 0.5 };
  }
  function blend(a, b, t, lift = 0) {
    const k = smooth(t);
    const out = {};
    for (const key of Object.keys(a)) out[key] = lerp(a[key], b[key], k);
    out.s *= 1 - lift * Math.sin(Math.PI * k);
    return out;
  }

  const MOVE = 0.42; // share of each exhibit's scroll spent travelling
  const PUSH = 0.06; // and how much closer the camera comes in the rest of it, so that every scroll moves something
  function resting(i, t) {
    const cam = close(i);
    cam.s *= 1 + PUSH * t;
    return cam;
  }
  function cameraAt(p) {
    if (p < INTRO_END) return blend(wide(1.5), wide(1.35), p / INTRO_END);
    if (p < FINALE) {
      const at = (p - INTRO_END) / span;
      const i = Math.min(stops.length - 1, Math.floor(at));
      const t = at - i;
      if (t < MOVE) return blend(i ? resting(i - 1, 1) : wide(1.35), close(i), t / MOVE, i ? 0.3 : 0);
      return resting(i, (t - MOVE) / (1 - MOVE));
    }
    return blend(resting(stops.length - 1, 1), wide(narrow ? 1.0 : 1.02), clamp((p - FINALE) / 0.08));
  }
  const positionOf = (i) => INTRO_END + span * (i + 0.7);

  // --- State ----------------------------------------------------------------
  const pointer = { x: 0, y: 0, tx: 0, ty: 0, px: 0, py: 0, active: false };
  // A finger moves the page in jumps. The camera follows it softly; a mouse wheel is already softened by Lenis.
  const touch = window.matchMedia('(pointer: coarse)');
  let goal = 0;
  let progress = 0;
  let rest = 0; // how long the camera has been with the exhibit it is showing
  let active = null; // unknown at first, so that a page opened between two photographs is set up too
  let lastCam = null;
  let visible = false;

  wall.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    const rect = wall.getBoundingClientRect();
    pointer.tx = event.clientX - rect.left;
    pointer.ty = event.clientY - rect.top;
    pointer.active = true;
  }, { passive: true });
  wall.addEventListener('pointerleave', () => { pointer.active = false; });

  function setActive(next) {
    if (next === active) return;
    const previous = active;
    active = next;
    panels.forEach((panel, i) => { panel.inert = i !== next; });
    photos.forEach(({ frame }, i) => frame.classList.toggle('is-lit', i === next || next === stops.length));
    rest = 0;
    playClips();
    buttons.forEach((button, i) => (i === next ? button.setAttribute('aria-current', 'true') : button.removeAttribute('aria-current')));
    onChange({ panels, intro, ending, next, previous, count: stops.length, narrow });
  }

  function playClips() {
    photos.forEach(({ clip }, i) => { if (!visible || i !== active) clip.stop(); });
  }
  /** Nothing is started while the camera is on its way: first it arrives, then the recording runs, then the next one is fetched. */
  function watch(delta) {
    const before = rest;
    rest += delta;
    const passed = (moment) => before < moment && rest >= moment;
    if (passed(0.3)) photos[active]?.clip.play();
    if (passed(1.4) && active >= -1) {
      photos.forEach(({ clip }, i) => { if (Math.abs(i - active) > 1) clip.drop(); });
      photos[active + 1]?.clip.load();
    }
  }

  function drawStrings(cam, delta) {
    const cos = Math.cos((-cam.r * Math.PI) / 180);
    const sin = Math.sin((-cam.r * Math.PI) / 180);
    const project = (x, y) => {
      const dx = (x - cam.x) * cam.s;
      const dy = (y - cam.y) * cam.s;
      return [cam.fx * width + dx * cos - dy * sin, cam.fy * height + dx * sin + dy * cos];
    };
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = 'round';

    const shove = lastCam ? [clamp((lastCam.x - cam.x) * 0.9, -160, 160), clamp((lastCam.y - cam.y) * 0.9, -160, 160)] : [0, 0];
    const mvx = pointer.tx - pointer.px;
    const mvy = pointer.ty - pointer.py;
    const step = Math.min(delta, 1 / 30);

    strings.forEach((string, i) => {
      const grown = unrolled(i);
      if (grown <= 0) return;
      swing(string, shove, step);

      const { from, to } = string;
      const ex = lerp(from.x, to.x, grown);
      const ey = lerp(from.y, to.y, grown);
      const mx = (from.x + ex) / 2 + string.x;
      const my = (from.y + ey) / 2 + string.sag * grown + string.y;
      const a = project(from.x, from.y);
      const m = project(mx, my);
      const b = project(ex, ey);

      // Brushing a string with the pointer plucks it.
      if (pointer.active && Math.abs(mvx) + Math.abs(mvy) > 2) {
        for (let k = 1; k < 12; k += 1) {
          const t = k / 12;
          const qx = (1 - t) ** 2 * a[0] + 2 * (1 - t) * t * m[0] + t * t * b[0];
          const qy = (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * m[1] + t * t * b[1];
          if (Math.hypot(pointer.tx - qx, pointer.ty - qy) < 24) {
            string.vx = clamp(string.vx + mvx * 14, -900, 900);
            string.vy = clamp(string.vy + mvy * 14, -900, 900);
            break;
          }
        }
      }

      const weight = Math.max(1.6, 9 * cam.s);
      const path = (ox, oy) => {
        ctx.beginPath();
        ctx.moveTo(a[0] + ox, a[1] + oy);
        ctx.quadraticCurveTo(m[0] + ox, m[1] + oy, b[0] + ox, b[1] + oy);
        ctx.stroke();
      };
      ctx.strokeStyle = 'rgba(0,0,0,.5)';
      ctx.lineWidth = weight * 1.2;
      path(-weight * 1.5, weight * 2.6);
      ctx.strokeStyle = '#8c0d16';
      ctx.lineWidth = weight;
      path(0, 0);
      ctx.strokeStyle = '#e0404a';
      ctx.lineWidth = weight * 0.34;
      ctx.setLineDash([weight * 1.1, weight * 0.9]);
      path(-weight * 0.12, -weight * 0.2);
      ctx.setLineDash([]);
    });
    pointer.px = pointer.tx;
    pointer.py = pointer.ty;
  }

  const api = {
    goTo: null,
    load,
    resize,
    positionOf,
    setProgress(value) { goal = value; },
    setVisible(value) {
      visible = value;
      progress = goal;
      rest = 0;
      playClips();
    },
    render(time, delta) {
      if (!visible || !width) return;
      progress = touch.matches ? lerp(progress, goal, 1 - Math.exp(-delta * 7)) : goal;
      const cam = cameraAt(progress);
      // The slow sway of someone holding a torch.
      cam.x += Math.sin(time * 0.5) * 7;
      cam.y += Math.cos(time * 0.37) * 7;
      world.style.transform = `translate3d(${cam.fx * width}px,${cam.fy * height}px,0) rotate(${-cam.r}deg) scale(${cam.s / k}) translate(${-cam.x * k}px,${-cam.y * k}px)`;

      const finale = clamp((progress - FINALE) / 0.08);
      const restX = cam.fx * width;
      const restY = cam.fy * height;
      const goalX = pointer.active ? lerp(restX, pointer.tx, 0.55) : restX;
      const goalY = pointer.active ? lerp(restY, pointer.ty, 0.55) : restY;
      const ease = 1 - Math.exp(-delta * 7);
      pointer.x = lerp(pointer.x || goalX, goalX, ease);
      pointer.y = lerp(pointer.y || goalY, goalY, ease);
      torch.style.transform = `translate3d(${pointer.x}px,${pointer.y}px,0) scale(${((1 + finale * (narrow ? 0.8 : 0.5)) * 2 * Math.max(width, height)) / TORCH})`;

      (light ? moveThreads : drawStrings)(cam, delta);
      lastCam = cam;

      let next = -1;
      let arrived = true;
      if (progress >= FINALE + 0.04) next = stops.length;
      else if (progress >= INTRO_END && progress < FINALE + 0.005) {
        const at = (progress - INTRO_END) / span;
        const i = Math.min(stops.length - 1, Math.floor(at));
        const t = at - i;
        next = t > MOVE * 0.72 ? i : t < 0.1 && i > 0 ? i - 1 : -2;
        arrived = t > MOVE * 0.97 || t < 0.03;
      } else if (progress > 0.5) next = -2;
      setActive(next);
      if (arrived) watch(delta);
    },
  };
  resize();
  return api;
}
