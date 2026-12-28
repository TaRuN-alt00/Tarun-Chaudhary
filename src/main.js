import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { EyeScene } from './scenes/eye.js';
import { createBurn } from './scenes/burn.js';
import { createWall } from './scenes/wall.js';
import { createLineup } from './scenes/lineup.js';
import { createChess } from './scenes/chess.js';
import { createSound } from './scenes/sound.js';
import { createEnvelope } from './scenes/envelope.js';
import { setupLamp } from './scenes/lamp.js';
import { setupNote } from './note.js';

gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.config({ ignoreMobileResize: true });

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const root = document.documentElement;
const { opening } = window;
// Everything below keeps the browser busy for a moment. The film starts first, and then it does not notice.
await opening.rolling;
/** The visitor is already looking at the page, because this file took its time. Then nothing is hidden again. */
const late = opening.over;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const narrow = () => matchMedia('(max-width: 860px)').matches;
if (calm) root.classList.add('calm');

// ---------------------------------------------------------------------------
// One clock for everything: Lenis, ScrollTrigger and every scene share it.
// ---------------------------------------------------------------------------
const lenis = calm ? null : new Lenis({ lerp: 0.11, anchors: false });
if (lenis) {
  lenis.on('scroll', ScrollTrigger.update);
  lenis.on('scroll', ({ velocity }) => { sound.mood.rush = Math.min(1, Math.abs(velocity) / 60); });
  gsap.ticker.lagSmoothing(0);
}
const scenes = new Set();
/** Nothing is drawn while the opening covers the page, so the film has the machine to itself. */
let covered = false;
let warm = false;
let last = 0;
gsap.ticker.add((time) => {
  lenis?.raf(time * 1000);
  const delta = Math.min(0.1, time - last);
  last = time;
  if (!covered) for (const scene of scenes) scene.render(time, delta);
  else if (!warm) warm = eyes.warm();
});

function scrollTo(target, options = {}) {
  if (lenis) lenis.scrollTo(target, { duration: 1.5, force: true, ...options });
  else if (typeof target === 'number') window.scrollTo(0, target);
  else target.scrollIntoView();
}

/** Calls back with true or false as an element nears or leaves the viewport. */
function watchVisibility(element, callback, margin = '10%') {
  new IntersectionObserver(([entry]) => callback(entry.isIntersecting), { rootMargin: margin }).observe(element);
}
function once(element, callback, margin) {
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    callback();
  }, { rootMargin: margin });
  observer.observe(element);
}

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------
const bar = $('.bar');
const toggle = $('#menu-toggle');
function setMenu(open) {
  bar.classList.toggle('is-open', open);
  toggle.setAttribute('aria-expanded', String(open));
  toggle.textContent = open ? 'Close' : 'Index';
  if (lenis) open ? lenis.stop() : lenis.start();
}
toggle.addEventListener('click', () => setMenu(!bar.classList.contains('is-open')));
addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && bar.classList.contains('is-open')) {
    setMenu(false);
    toggle.focus();
  }
});
matchMedia('(max-width: 860px)').addEventListener('change', () => setMenu(false));

document.addEventListener('click', (event) => {
  const link = event.target.closest('a[href^="#"]');
  if (!link) return;
  const target = $(link.getAttribute('href'));
  if (!target) return;
  event.preventDefault();
  setMenu(false);
  history.replaceState(null, '', link.hash);
  scrollTo(target.id === 'top' ? 0 : target);
  target.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: true });
});

let lastY = 0;
/** A phone on its side has no height to spare, so there the menu leaves again by itself. */
const low = matchMedia('(orientation: landscape) and (max-height: 539px)');
let leaving;
addEventListener('scroll', () => {
  const y = scrollY;
  if (Math.abs(y - lastY) < 6) return;
  bar.classList.toggle('is-away', y > lastY && y > innerHeight * 0.5);
  lastY = y;
  clearTimeout(leaving);
  if (low.matches) leaving = setTimeout(() => bar.classList.toggle('is-away', scrollY > innerHeight * 0.5), 1600);
}, { passive: true });

for (const link of $$('.bar-nav a')) {
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }, { rootMargin: '-50% 0px -50%' }).observe($(link.hash));
}

// ---------------------------------------------------------------------------
// Sound, on until it is turned off
// ---------------------------------------------------------------------------
const sound = createSound();
const soundButton = $('#sound');
const memory = {
  get off() { try { return localStorage.getItem('sound') === 'off'; } catch { return false; } },
  set off(value) { try { localStorage.setItem('sound', value ? 'off' : 'on'); } catch { /* private windows may refuse */ } },
};
if ('AudioContext' in window) {
  soundButton.hidden = false;
  const show = () => soundButton.setAttribute('aria-pressed', String(sound.on));
  // Without a click, a tap or a key no browser lets a page be heard. The first one, wherever it lands, starts the sound.
  const signs = ['pointerdown', 'pointerup', 'touchend', 'keydown'];
  const wake = async (event) => {
    if (event && soundButton.contains(event.target)) return;
    if (!await sound.play()) return;
    rest();
    show();
  };
  const rest = () => { for (const sign of signs) removeEventListener(sign, wake, true); };
  soundButton.addEventListener('click', async () => {
    rest();
    memory.off = sound.on;
    if (sound.on) sound.stop();
    else await sound.play();
    show();
  });
  if (!memory.off) {
    for (const sign of signs) addEventListener(sign, wake, { capture: true, passive: true });
    wake();
  }
  scenes.add(sound);
}

// He notices when you leave.
const title = document.title;
document.addEventListener('visibilitychange', () => { document.title = document.hidden ? 'He saw you leave' : title; });

// ---------------------------------------------------------------------------
// 1. The eye, the lit ground and the man
// ---------------------------------------------------------------------------
const hero = $('.hero');
const figure = $('.figure');
/** The torn strip hangs askew by this angle in radians, with its right end down. */
const TILT = 0.12;
/** The top of his hat, measured without the movements that scrolling adds. */
let hat;
/**
 * One strip of torn paper with his eye on it, in CSS pixels. It is as large as it can be between the menu and his hat,
 * and it never touches either.
 */
function heroLayout(w, h) {
  if (hat?.w !== w || hat.h !== h) hat = { w, h, x: figure.offsetLeft + figure.offsetWidth * 0.47, y: figure.offsetTop };
  const phone = narrow();
  const roof = phone ? 54 : 50;
  const floor = hat.y - (phone ? 8 : 14);
  const slope = Math.tan(TILT);
  const ratio = (phone ? 0.46 : 0.43) / Math.cos(TILT);
  const room = floor - roof;
  const half = phone
    ? Math.min(Math.max(w * 0.56, h * 0.24), w * 0.7, (room - slope * hat.x) / (2 * ratio))
    : Math.min(w * 0.33, (room + slope * (w - hat.x)) / (2 * ratio + 1.84 * slope));
  const x = phone ? w * 0.54 : w - half * 0.84;
  const highest = roof + ratio * half + slope * Math.min(x, half);
  const lowest = floor - ratio * half - slope * (hat.x - x);
  const y = Math.min(lowest, Math.max(phone ? 0 : h * 0.32, highest));
  return { a: [x, y, half, half * (phone ? 0.46 : 0.43)], b: [0, -9999, 10, 10], rot: [TILT, 0] };
}
const eyes = new EyeScene($('#eyes'), heroLayout, { still: calm });
eyes.state.showB = 0;
scenes.add(eyes);

/** With nobody at the mouse the eye watches him: this is where his face is. */
eyes.follow = () => {
  if (scrollY > innerHeight * 0.2) return null;
  const { left, top, width, height } = figure.getBoundingClientRect();
  return [left + width * 0.48, top + height * 0.1];
};
watchVisibility(hero, (seen) => { eyes.visible = seen; }, '0px');

/** The light swings a little with the cursor, and his shadow with it. */
const swing = calm ? null : gsap.quickTo('.hero-stage', '--swing', { duration: 1.4, ease: 'power3.out' });
addEventListener('pointermove', (event) => {
  if (event.pointerType === 'mouse' && eyes.visible && eyes.box) {
    eyes.look(event.clientX, event.clientY, gsap.ticker.time);
    swing?.((event.clientX / innerWidth) * 2 - 1);
  }
}, { passive: true });

opening.target = () => {
  const [x, y] = heroLayout(innerWidth, $('.hero-stage').clientHeight).a;
  return scrollY < innerHeight ? [x, y] : [innerWidth / 2, innerHeight / 2];
};
/** Holds the page still while the film runs. */
function cover(playing) {
  covered = true;
  lenis?.stop();
  return playing.then(() => {
    covered = false;
    lenis?.start();
  });
}
const opened = late ? opening.first : cover(opening.first);
if (!calm) {
  const replay = $('#replay');
  replay.hidden = false;
  replay.addEventListener('click', (event) => {
    event.stopPropagation(); // a click ends the film, and this one is meant to start it
    const playing = opening.replay();
    lenis?.scrollTo(0, { immediate: true, force: true });
    cover(playing);
  });
}

if (!calm) {
  if (!late) {
    const lines = $$('.hero h1 .line');
    const words = $$('.hero h1 .line > span');
    gsap.set(words, { opacity: 0 });
    gsap.set(lines, { '--bar': 1 });
    gsap.set('.hero-lede, .hero-copy .action', { opacity: 0, y: 14 });
    // The bars over the name are lifted while the black opens, and the light over him struggles once before it holds.
    const arrival = gsap.timeline({ paused: true });
    opened.then(() => arrival.play());
    arrival
      .set(words, { opacity: 1 }, 0.1)
      .set(lines, { '--from': '100%' }, 0.1)
      .to(lines, { '--bar': 0, duration: 0.42, stagger: 0.07, ease: 'power3.inOut' }, 0.1)
      .to('.hero-lede, .hero-copy .action', { opacity: 1, y: 0, duration: 0.4, stagger: 0.06, ease: 'power3.out' }, 0.2)
      .set('.ground, .figure', { opacity: 0.2 }, 0.3).set('.ground, .figure', { opacity: 0.9 }, 0.36).set('.ground, .figure', { opacity: 0.4 }, 0.44)
      .to('.ground, .figure', { opacity: 1, duration: 0.25, ease: 'power2.out' }, 0.48)
      .call(() => sound.cue('paper'), null, 0.3);
  }
  opened.then(() => gsap.to(eyes.state, { open: 1, duration: 0.7, delay: 0.1, ease: 'expo.out' }));

  ScrollTrigger.create({
    trigger: hero, start: 'top top', end: 'bottom top',
    onUpdate: ({ progress }) => { sound.mood.beat = Math.min(1, progress * 1.8); sound.mood.dread = progress; },
    onLeave: () => { sound.mood.beat = 0; sound.mood.dread = 0.2; },
  });
  gsap.timeline({ scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom bottom', scrub: true } })
    .fromTo('.hero-copy', { x: 0, autoAlpha: 1 }, { x: () => -innerWidth * 0.16, autoAlpha: 0, duration: 0.22, ease: 'power1.in' }, 0.02)
    .fromTo('.hero-scene', { scale: 1, autoAlpha: 1 }, { scale: 1.6, autoAlpha: 0, duration: 0.26, ease: 'power2.in' }, 0.02)
    // He walks out below while the eye comes closer, so the two never meet.
    .fromTo('.figure', { scale: 1, xPercent: 0, yPercent: 0, autoAlpha: 1 }, { scale: 1.3, xPercent: 16, yPercent: 78, duration: 0.2, ease: 'power1.in' }, 0.01)
    .to('.figure, .ground b', { autoAlpha: 0, duration: 0.07 }, 0.12)
    .fromTo(eyes.state, { pull: 0 }, { pull: 1, duration: 0.34, ease: 'power2.inOut' }, 0.04)
    .fromTo(eyes.state, { zoom: 1 }, { zoom: 90, duration: 0.6, ease: 'expo.in' }, 0.04)
    .fromTo(eyes.state, { pupil: 0.36 }, { pupil: 0.6, duration: 0.45, ease: 'power1.in' }, 0.12)
    .fromTo('.hero-inside', { opacity: 0, scale: 0.92 }, { opacity: 1, scale: 1, duration: 0.12, ease: 'power2.out' }, 0.55)
    .to('.hero-inside', { opacity: 0, duration: 0.1 }, 0.9);
}

// ---------------------------------------------------------------------------
// 2. The subject
// ---------------------------------------------------------------------------
if (!calm) {
  let burned = 0;
  let burn = null;
  ScrollTrigger.create({
    trigger: '.portrait', start: 'top 55%', end: 'top 2%',
    onUpdate: ({ progress }) => {
      if (Math.abs(progress - burned) > 0.004 && progress < 1) sound.cue('burn', Math.min(1, Math.abs(progress - burned) * 20));
      burned = progress;
      if (burn) burn.state.burn = progress;
      $('.portrait').classList.toggle('is-burnt', progress > 0.55);
    },
  });
  once($('.portrait'), async () => {
    // The photograph underneath has to be there before the one on top can burn.
    const photo = $('.portrait img');
    photo.loading = 'eager';
    await photo.decode().catch(() => {});
    burn = createBurn($('#portrait'), './textures/photo.webp');
    if (!burn) return;
    burn.state.burn = burned;
    scenes.add(burn);
    watchVisibility($('.portrait'), (seen) => { burn.state.visible = seen; });
  }, '150%');
  gsap.fromTo('.subject .sub', { xPercent: -14 }, { xPercent: 4, ease: 'none', scrollTrigger: { trigger: '.subject', start: 'top bottom', end: 'bottom top', scrub: true } });
  gsap.fromTo('.subject .ject', { xPercent: 16 }, { xPercent: -5, ease: 'none', scrollTrigger: { trigger: '.subject', start: 'top bottom', end: 'bottom top', scrub: true } });
  gsap.fromTo('.subject-branch', { yPercent: 9, rotation: -2.5, transformOrigin: '0% 90%' }, { yPercent: -7, rotation: 2, ease: 'none', scrollTrigger: { trigger: '.subject', start: 'top bottom', end: 'bottom top', scrub: true } });
  gsap.fromTo('.portrait', { rotation: 7, y: 60 }, { rotation: 2.4, y: -30, ease: 'none', scrollTrigger: { trigger: '.portrait', start: 'top bottom', end: 'bottom top', scrub: true } });
  // Black bars are lifted one by one when the facts come into view.
  const bars = $$('.redact');
  gsap.set(bars, { '--bar': 1 });
  ScrollTrigger.batch(bars, { start: 'top 82%', once: true, onEnter: (batch) => gsap.to(batch, { '--bar': 0, duration: 0.7, stagger: 0.14, delay: 0.25, ease: 'power3.inOut' }) });
}

// ---------------------------------------------------------------------------
// 3. The evidence wall
// ---------------------------------------------------------------------------
if (!calm) {
  const evidence = $('.evidence');
  evidence.classList.add('is-live');
  const open = new Set();
  const wall = createWall(evidence, {
    onChange({ panels, intro, ending, next, count, narrow: sheet }) {
      if (next >= 0) sound.cue('pluck', next);
      const base = sheet ? { yPercent: 0 } : { yPercent: -50 };
      panels.forEach((panel, i) => {
        if (i === next) {
          open.add(panel);
          gsap.killTweensOf(panel);
          gsap.fromTo(panel, { ...base, autoAlpha: 0, x: sheet ? 0 : 90, y: sheet ? 70 : 0, rotation: sheet ? 1.5 : 5 }, { autoAlpha: 1, x: 0, y: 0, rotation: sheet ? 0 : 0.8, duration: 0.65, ease: 'power3.out', overwrite: true });
        } else if (open.delete(panel)) {
          gsap.to(panel, { autoAlpha: 0, x: sheet ? 0 : 50, y: sheet ? 40 : 0, duration: 0.28, ease: 'power2.in', overwrite: true });
        }
      });
      gsap.to(intro, { autoAlpha: next === -1 ? 1 : 0, y: next === -1 ? 0 : -30, duration: 0.45, overwrite: true });
      gsap.to(ending, { autoAlpha: next === count ? 1 : 0, y: next === count ? 0 : 30, duration: 0.7, overwrite: true });
    },
  });
  let at = 0;
  const trigger = ScrollTrigger.create({
    trigger: evidence, start: 'top top', end: 'bottom bottom',
    onUpdate: ({ progress }) => { at = progress; wall.setProgress(progress); },
    onRefresh: ({ progress }) => { at = progress; wall.resize(); wall.setProgress(progress); },
  });
  // Turning a phone changes every height on the page. Whoever does it in here stays with the same project. The browser
  // moves the page before it is measured again, so the place has to be noted down at once.
  const landscape = matchMedia('(orientation: landscape)');
  let lies = landscape.matches;
  let stood = 0;
  addEventListener('resize', () => {
    if (landscape.matches === lies) return;
    lies = landscape.matches;
    stood ||= at < 1 ? at : 0;
  });
  ScrollTrigger.addEventListener('refresh', () => {
    if (stood) scrollTo(trigger.start + (trigger.end - trigger.start) * stood, { immediate: true });
    stood = 0;
  });
  wall.goTo = (p) => scrollTo(trigger.start + (trigger.end - trigger.start) * p, { duration: 1.8 });
  scenes.add(wall);
  watchVisibility(evidence, (seen) => wall.setVisible(seen), '5%');
  once(evidence, () => wall.load(), '150%');
}

// ---------------------------------------------------------------------------
// 4. The timeline
// ---------------------------------------------------------------------------
const timeline = $('.hours');
const moments = $$('.moments li');
/** The first stretch of scroll shows the visitor's own time; the rest is shared by the moments. */
const LEAD_IN = 0.06;
if (!calm) timeline.classList.add('is-live');
let watch;
let hoursProgress = 0;
once(timeline, async () => {
  try {
    const { createWatch } = await import('./scenes/watch.js');
    watch = await createWatch($('#watch'), { still: calm, leadIn: LEAD_IN, count: moments.length, small: narrow() });
  } catch (error) {
    console.warn('The pocket watch could not be drawn.', error);
  }
  // Without WebGL the section keeps its dark ground and all of its text.
  if (!watch) return;
  watch.state.progress = hoursProgress;
  scenes.add(watch);
  $('#watch').classList.add('is-ready');
  watchVisibility(timeline, (seen) => { watch.state.visible = seen; });
}, '160%');
// The music's speed in each room: it drags at the photograph, holds the beat of the watch, and hurries at the end.
for (const [room, pace] of [['.hero', 0.94], ['.subject', 0.9], ['.evidence', 1], ['.hours', 1], ['.tools', 1.03], ['.identities', 1.06], ['.contact', 0.92]]) {
  watchVisibility($(room), (seen) => { if (seen) sound.mood.pace = pace; }, '-49%');
}
watchVisibility(timeline, (seen) => { sound.mood.tick = seen ? 1 : 0; }, '-20%');
if (!calm) {
  let now = -1;
  const show = (progress) => {
    hoursProgress = progress;
    if (watch) watch.state.progress = progress;
    // The text changes as the hands arrive, a third of the way into each moment.
    const at = ((progress - LEAD_IN) / (1 - LEAD_IN)) * moments.length;
    const next = Math.max(0, Math.min(moments.length - 1, Math.floor(at - 0.3)));
    if (next === now) return;
    if (now >= 0) sound.cue('open');
    now = next;
    moments.forEach((item, i) => {
      item.classList.toggle('is-now', i === now);
      item.classList.toggle('is-past', i < now);
    });
  };
  show(0);
  ScrollTrigger.create({ trigger: timeline, start: 'top top', end: 'bottom bottom', onUpdate: ({ progress }) => show(progress), onRefresh: ({ progress }) => show(progress) });
  timeline.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse') watch?.look((event.clientX / innerWidth) * 2 - 1, (event.clientY / innerHeight) * 2 - 1);
  }, { passive: true });
}

// ---------------------------------------------------------------------------
// 5. The tools: a walk along the chess board
// ---------------------------------------------------------------------------
const tools = $('.tools');
const moves = $$('.moves li');
const board = createChess($('#board'), { tall: innerWidth < innerHeight, still: calm });
if (board) {
  scenes.add(board);
  if (calm) board.state.at = 1;
  once(tools, async () => {
    try {
      await board.load();
      $('.tools-stage').classList.add('is-ready');
    } catch (error) {
      console.warn('The chess game could not be loaded.', error);
    }
  }, '180%');
  watchVisibility(tools, (seen) => { board.state.visible = seen; });
}
if (!calm) {
  tools.classList.add('is-live');
  const kits = moves.map((move) => $$('.kit span', move));
  for (const kit of kits) gsap.set(kit, { '--bar': 1 });
  let now = -1;
  const read = (next) => {
    if (next === now) return;
    now = next;
    moves.forEach((move, i) => {
      move.classList.toggle('is-now', i === now);
      move.classList.toggle('is-past', i < now);
    });
    // At the end the shade over the right half lifts, because the fallen king lies there.
    tools.classList.toggle('is-mate', now === moves.length - 1);
    if (now < 0) return;
    sound.cue('piece');
    gsap.fromTo(kits[now], { '--bar': 1 }, { '--bar': 0, duration: 0.55, delay: 0.25, stagger: 0.05, ease: 'power3.inOut', overwrite: true });
  };
  const ease = gsap.parseEase('sine.inOut');
  /** How long the last piece is looked at, as a share of the way between two pieces */
  const STAY = 0.4;
  const walk = (progress) => {
    // Each piece slows the camera down for a while. It never stands still, because a scroll that moves nothing feels stuck.
    const place = progress * (moves.length - 1 + STAY);
    const stop = Math.min(moves.length - 1, Math.floor(place));
    const rest = 0.3;
    const part = place - stop;
    const step = stop < moves.length - 1 ? part * 0.35 + ease(Math.max(0, (part - rest) / (1 - rest))) * 0.65 : 0;
    if (board) board.state.at = (stop + step) / (moves.length - 1);
    read(Math.min(moves.length - 1, step > 0.62 ? stop + 1 : stop));
  };
  const path = ScrollTrigger.create({ trigger: tools, start: 'top top', end: 'bottom bottom', onUpdate: ({ progress }) => walk(progress), onRefresh: ({ progress }) => walk(progress) });
  // The first group is read out as the board comes into view, not while it is still below the screen.
  once(tools, () => { now = -1; walk(path.progress); }, '-40% 0px -40%');
}

// ---------------------------------------------------------------------------
// 6. The identities
// ---------------------------------------------------------------------------
const row = $('.lineup');
const suspects = $$('.suspect');
row.classList.add('is-live');
const lineup = createLineup($('#lineup'), suspects, { still: calm });
let chosen = -1;
function choose(index) {
  if (index === chosen) return;
  chosen = index;
  suspects.forEach((suspect, i) => {
    suspect.classList.toggle('is-lit', i === index);
    $('.suspect-name', suspect).setAttribute('aria-expanded', String(i === index));
  });
  if (lineup?.choose(index)) sound.cue('flash');
}
if (lineup) {
  scenes.add(lineup);
  watchVisibility(row, (seen) => { lineup.state.visible = seen; });
  once(row, () => lineup.load(), '120%');
  row.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    const lit = suspects[chosen]?.getBoundingClientRect();
    if (lit) lineup.point(Math.min(1, Math.max(0, (event.clientX - lit.left) / lit.width)), Math.min(1, Math.max(0, (event.clientY - lit.top) / lit.height)));
  }, { passive: true });
}
suspects.forEach((suspect, i) => {
  let resting;
  suspect.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'mouse' && !narrow()) resting = setTimeout(() => choose(i), 110);
  });
  suspect.addEventListener('pointerleave', () => clearTimeout(resting));
  $('.suspect-name', suspect).addEventListener('click', () => choose(i));
  $('.suspect-name', suspect).addEventListener('focus', () => { if (!narrow()) choose(i); });
  // Stacked on a phone, each one is lit as it crosses the middle of the screen.
  new IntersectionObserver(([entry]) => { if (entry.isIntersecting && narrow()) choose(i); }, { rootMargin: '-46% 0px -46%' }).observe(suspect);
});
// The row waits in the dark until it is properly in view. The mask is the first to be seen.
once(row, () => { if (chosen < 0 && !narrow()) choose(2); }, '-45% 0px -45%');

// ---------------------------------------------------------------------------
// 7. The interrogation
// ---------------------------------------------------------------------------
const contact = $('.contact');
once(contact, () => {
  // The strip has to clear the heading, so it is sized from where the heading starts.
  let room;
  const measure = () => { room = Math.max(120, $('.contact-copy').offsetTop + $('#contact-title').offsetTop); };
  measure();
  new ResizeObserver(measure).observe(contact);
  const eye = new EyeScene($('#last-eye'), (w, h) => {
    const small = narrow();
    const half = small ? Math.min(w * 0.62, 300) : Math.min(w * 0.33, (room - 40) / 0.98);
    return { a: [small ? w * 0.52 : w * 0.30, small ? room * 0.54 : 24 + room * 0.5, half, half * (small ? 0.36 : 0.4)], b: [0, -9999, 10, 10], rot: [-0.05, 0] };
  }, { still: calm });
  eye.state.open = 1;
  eye.state.showB = 0;
  eye.visible = false;
  // While someone is writing, he reads along.
  const page = $('#note-text');
  eye.follow = () => {
    if (document.activeElement !== page) return null;
    const { left, top, width, height } = page.getBoundingClientRect();
    const typed = page.value.slice(0, page.selectionEnd);
    const line = typed.slice(typed.lastIndexOf('\n') + 1).length;
    return [left + width * Math.min(1, (line % 44) / 44), top + Math.min(height, (typed.length / 44) * 34)];
  };
  scenes.add(eye);
  watchVisibility(contact, (seen) => { eye.visible = seen; }, '0px');
  addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse' && eye.visible && eye.box) eye.look(event.clientX, event.clientY, gsap.ticker.time);
  }, { passive: true });
}, '60%');

if (!calm) {
  gsap.timeline({ scrollTrigger: { trigger: contact, start: 'top 75%', end: 'top 5%', scrub: true } })
    .from('.shard-red', { xPercent: 45, ease: 'power2.out' }, 0)
    .from('.shard-bone', { xPercent: 30, ease: 'power2.out' }, 0.15);
  gsap.from('.stamp', { scale: 2.6, opacity: 0, duration: 0.32, ease: 'power4.in', scrollTrigger: { trigger: contact, start: 'top 22%', once: true }, onComplete: () => sound.cue('stamp') });
  gsap.from('.sheet', { y: 160, rotation: 9, duration: 1.2, ease: 'power3.out', clearProps: 'transform', scrollTrigger: { trigger: '.sheet', start: 'top 88%', once: true } });
}

const sheet = $('.sheet');
const envelope = createEnvelope(sheet, { still: calm });
for (const sign of ['focusin', 'pointerenter']) sheet.addEventListener(sign, () => envelope.prepare(), { once: true });
setupNote(sheet, {
  onKey: () => sound.cue('key'),
  onSend: () => envelope.lay(),
  onSent: (letter) => envelope.seal(letter, (name) => sound.cue(name)),
  onAgain: () => envelope.take(),
});

setupLamp({
  onSolved() {
    $('#stamp').textContent = 'Solved';
    $('#contact-title').textContent = 'You found him';
    $('#verdict').textContent = 'Five prints, all his. The last page is still blank. Write the ending yourself.';
  },
});

// These letters are first needed further down. They come after everything the first screen needs, and they change
// heights, so measure again once they have settled.
import('./styles/below.css').then(() => document.fonts.ready).then(() => {
  ScrollTrigger.refresh();
  // Whoever came for a section still stands at its top.
  const section = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
  if (section && Math.abs(section.getBoundingClientRect().top) < innerHeight / 2) section.scrollIntoView();
});
