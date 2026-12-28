/**
 * Five scenes, each photographed under five separate lamps and once by the light inside it. The lamps are mixed here in
 * linear light, so the visitor's cursor really moves the light. One canvas draws all five.
 */
import { createQuad, loadImage } from './gl.js';

const FRAGMENT = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uL0,uL1,uL2,uL3,uL4,uL5;
uniform float uW[6];
uniform vec4 uView;
uniform float uTime,uFlash,uOn,uSide,uFloor;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec3 lin(vec3 c){ return c*c*(c*.305306+.682171)+c*.012523; }
void main(){
  vec2 p=vUv*uView.zw+uView.xy;
  vec2 q=vec2(p.x,1.-p.y);
  vec3 c=lin(texture2D(uL0,q).rgb)*uW[0]*vec3(1.,.90,.76)
    +lin(texture2D(uL1,q).rgb)*uW[1]*mix(vec3(1.5,.10,.07),vec3(1.,.20,.13),uOn)
    +lin(texture2D(uL2,q).rgb)*uW[2]*vec3(1.,.88,.72)
    +lin(texture2D(uL3,q).rgb)*uW[3]*vec3(1.,.86,.68)
    +lin(texture2D(uL4,q).rgb)*uW[4]*vec3(1.,.86,.68);
  if(uW[5]>0.) c+=lin(texture2D(uL5,q).rgb)*uW[5]*vec3(1.,.93,.84);
  c*=1.+uFlash*1.6;
  c+=uFlash*uFlash*vec3(.10,.10,.11);
  // The words sit in the dark: beside the object when there is room, below it when there is not.
  float beside=smoothstep(.80,.46,vUv.x)*smoothstep(.74,.50,vUv.y)*uOn;
  c*=mix(smoothstep(uFloor,uFloor+.27,p.y),mix(.12,1.,smoothstep(.02,.34,vUv.y))*(1.-.95*beside),uSide);
  c*=mix(1.,smoothstep(0.,.20,p.x),uSide*uOn);
  c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);
  c=pow(c,vec3(1./2.2));
  c+=(hash(gl_FragCoord.xy+floor(uTime*18.))-.5)*.035;
  gl_FragColor=vec4(c,1.);
}`;

const RATIO = 5 / 6;

/** How much of the lamps each scene takes: warm and red in the dark, warm and red when
 *  it is chosen. Then how far the picture steps aside for the words, and how far it is
 *  raised on a phone, where the words stand below it. */
const LIGHT = {
  lead: [1, 1, 1, 1, 0.13],
  creative: [0.8, 1.1, 0.55, 0.7, 0.05],
  actor: [0.9, 0.6, 0.72, 0.42, 0.12],
  pilot: [0.35, 0.9, 0.42, 1.15, 0.06],
  volunteer: [0.1, 0.9, 0.1, 0.85, 0.17, 0.2],
};

/** How each scene's own light behaves: broken screens, a searchlight in fog, a door that breathes. */
const GLOWS = {
  screens: (t) => 0.86 + 0.14 * Math.sin(t * 31) * Math.sin(t * 17.3) - (Math.sin(t * 1.7) > 0.985 ? 0.7 : 0),
  searchlight: (t) => 0.93 + 0.07 * Math.sin(t * 0.8) - (Math.sin(t * 1.3 + 2) > 0.992 ? 0.45 : 0),
  door: (t) => 1.25 + 0.15 * Math.sin(t * 0.9),
  stage: () => 0,
};

/**
 * @param {HTMLCanvasElement} canvas
 * @param {HTMLElement[]} panels in the order of the pictures
 */
export function createLineup(canvas, panels, { still = false } = {}) {
  const quad = createQuad(canvas, FRAGMENT, { alpha: true, patient: true });
  if (!quad) return null;
  const { gl } = quad;
  const items = panels.map((panel) => ({ panel, name: panel.dataset.evidence, glow: panel.dataset.glow, images: null, lamps: null, on: 0, want: 0, flash: 0, x: 0, y: 0 }));
  const pointer = { x: 0.2, y: 0.4 };
  const state = { visible: false };
  let lastFlash = -10;
  let clock = 0;
  let dirty = true;

  async function load(item) {
    item.images = await Promise.all((item.glow ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4]).map((i) => loadImage(`./evidence/objects/${item.name}-${i}.webp`)));
    item.lamps = item.images.map((image) => quad.store(image, false));
    dirty = true;
  }
  quad.onRestore = () => {
    for (const item of items) if (item.images) item.lamps = item.images.map((image) => quad.store(image, false));
    dirty = true;
  };
  gl.enable(gl.SCISSOR_TEST);

  return {
    state,
    /** The mask is seen first, so it loads first. A panel whose pictures fail keeps its plain photograph. */
    async load() {
      for (const i of [2, 1, 3, 0, 4]) await load(items[i]).then(() => items[i].panel.classList.add('is-ready'), () => {});
    },
    point(x, y) { pointer.x = x; pointer.y = y; },
    /** Light one panel and leave the others in the dark. Returns true when the flash fired. */
    choose(index) {
      items.forEach((item, i) => { item.want = i === index ? 1 : 0; });
      // Never more than one flash a second, however fast someone runs along the row.
      if (still || index < 0 || clock - lastFlash < 1) return false;
      lastFlash = clock;
      items[index].flash = 1;
      return true;
    },
    render(time, delta) {
      clock = time;
      if (!state.visible || !quad.ready()) return;
      const resized = quad.resize(1.5);
      let moving = resized || dirty;
      for (const item of items) {
        const previous = item.on;
        item.on += (item.want - item.on) * (1 - Math.exp(-delta * (item.want ? 4.5 : 3)));
        item.flash = item.flash < 0.004 ? 0 : item.flash * Math.exp(-delta * 6.5);
        item.x += (pointer.x - item.x) * (1 - Math.exp(-delta * 6));
        item.y += (pointer.y - item.y) * (1 - Math.exp(-delta * 6));
        if (Math.abs(item.on - previous) > 0.0005 || item.flash || Math.abs(pointer.x - item.x) > 0.003 || Math.abs(pointer.y - item.y) > 0.003) moving = true;
      }
      // At rest only the grain and the slow lamp move, and half the frames are enough for them.
      const beat = Math.floor(time * 24);
      if (!moving && (still || beat === this.beat)) return;
      this.beat = beat;
      dirty = false;

      const base = canvas.getBoundingClientRect();
      const k = canvas.width / base.width;
      const stacked = base.width <= 860;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.scissor(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      items.forEach((item, i) => {
        if (!item.lamps) return;
        const box = item.panel.getBoundingClientRect();
        if (box.bottom < 0 || box.top > innerHeight) return;
        const x = Math.round((box.left - base.left) * k);
        const y = Math.round((base.bottom - box.bottom) * k);
        const w = Math.round(box.width * k);
        const h = Math.round(box.height * k);
        gl.viewport(x, y, w, h);
        gl.scissor(x, y, w, h);
        // Cover the panel, then lean in a little when it is chosen.
        const ratio = box.width / box.height;
        const zoom = 1.06 - 0.06 * item.on + 0.02 * Math.sin(time * 0.3 + i);
        const tall = stacked && ratio < RATIO;
        const zw = (ratio < RATIO && !tall ? ratio / RATIO : 1) / zoom;
        const zh = (ratio < RATIO && !tall ? 1 : RATIO / ratio) / zoom;
        const [warm, red, warmLit, redLit, aside, raise = 0] = LIGHT[item.name] ?? LIGHT.lead;
        const shift = ((item.x - 0.5) * 0.02 - (tall ? 0 : aside)) * item.on;
        quad.set('uView', 0.5 - zw / 2 + shift, tall ? 1 - zh - raise : Math.min(1 - zh, 0.5 - zh / 2 + 0.06 * (1 - zh)), zw, zh);
        quad.set('uSide', tall ? 0 : 1);
        quad.set('uFloor', 0.19 - raise * 1.15);
        const drift = still ? 0.5 : 0.5 + 0.5 * Math.sin(time * 0.55 + i * 1.3);
        const { on } = item;
        const left = 1 - item.x;
        const up = 1 - item.y;
        const own = !item.glow || still ? 1 : GLOWS[item.glow](time);
        quad.setArray('uW[0]', [
          warm * (0.05 + 0.10 * drift) * (1 - on) + warmLit * on * (0.45 + 0.75 * left),
          red * (0.14 + 0.16 * (1 - drift)) * (1 - on) + redLit * on * (0.35 + 0.65 * item.x),
          warmLit * on * (0.10 + 0.55 * up * up) + item.flash * 0.3,
          warmLit * on * (0.04 + 0.46 * left * left) + item.flash * 0.9,
          warmLit * on * (0.04 + 0.46 * item.x * item.x) + item.flash * 0.7,
          item.glow ? (0.30 + 0.75 * on) * own : 0,
        ]);
        quad.set('uFlash', item.flash);
        quad.set('uOn', on);
        quad.set('uTime', still ? 0 : time % 10);
        item.lamps.forEach((texture, n) => quad.use(`uL${n}`, n, texture));
        quad.draw();
      });
    },
  };
}
