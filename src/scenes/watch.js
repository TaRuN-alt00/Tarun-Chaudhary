/**
 * The pocket watch.
 *
 * The case, the scrollwork and the paper were modelled for this page and rendered once per lamp
 * position, so every plate holds the same picture lit from a different side. Adding the plates
 * together in linear light moves the lamp for real, shadows included. The hands are not in the
 * plates: they are drawn here, in the plane of the dial, and so are the shadows they throw.
 */
import { createQuad, loadImage } from './gl.js';

const TAU = Math.PI * 2;
const PLATE = 4 / 3;
/** Centre of the dial in the plate, from the bottom left. */
const CENTRE = [0.71935, 0.46174];
/** Column-major maps from plate coordinates to the dial plane, at three heights above it. */
const DIAL = [8.933238, 0.624674, -0.0000007, -0.562078, 8.193978, -0.278838, -6.166634, -4.232861, 1.128752];
const HOUR = [8.891495, 0.621754, -0.0000005, -0.560747, 8.175327, -0.27951, -6.132572, -4.292577, 1.131469];
const MINUTE = [8.878971, 0.620878, 0.0000004, -0.560351, 8.16975, -0.279712, -6.122347, -4.310566, 1.132291];
/** Azimuth and elevation of each lamp, in degrees. The last one is the soft fill from above. */
const LAMPS = [[205, 20], [158, 26], [112, 34], [62, 34], [14, 30], [255, 64]].map(([azimuth, elevation]) => {
  const a = ((azimuth + 11) * Math.PI) / 180;
  const e = (elevation * Math.PI) / 180;
  return [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)];
});

// The light of each moment: the visitor's own hour, then candle, reading lamp, moon, screen, crown, sand, projector, bare bulb.
const COLOURS = [[0.72, 0.88, 1.08], [1.12, 0.80, 0.54], [0.58, 1.0, 0.84], [0.50, 0.74, 1.24], [0.74, 0.66, 1.26], [0.66, 0.92, 1.12], [1.32, 0.36, 0.28], [1.14, 0.86, 0.60], [0.92, 0.94, 0.96]];
// A second, weaker lamp of another colour stands across from the first.
const ACCENTS = [[1.3, 0.16, 0.12], [0.34, 0.60, 1.2], [1.25, 0.40, 0.20], [1.1, 0.52, 0.30], [1.3, 0.18, 0.20], [1.3, 0.30, 0.22], [0.40, 0.66, 1.2], [0.86, 0.22, 1.0], [1.35, 0.14, 0.10]];
const blend = (list, at) => {
  const i = Math.min(list.length - 1, Math.max(0, Math.floor(at)));
  const next = list[Math.min(list.length - 1, i + 1)];
  return list[i].map((value, n) => value + (next[n] - value) * (Math.min(list.length - 1, Math.max(0, at)) - i));
};

const FRAGMENT = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uP0,uP1,uP2,uP3,uP4,uP5,uScenes,uHands;
uniform mat3 uDial,uHourMap,uMinuteMap;
uniform vec3 uLamp[6];
uniform vec3 uW[6];      // the colour and the power of each lamp
uniform vec4 uView;      // plate = uv * zw + xy
uniform vec2 uAngles;    // hour, minute, clockwise from XII
uniform vec4 uWipe;      // from, to, angle, direction
uniform float uPortrait,uFold,uTime,uGlow,uAspect;
const float TAU=6.2831853;
const vec4 WELL=vec4(.585,.278,.269,.324);
float sum(vec3 c){ return dot(c,vec3(.333)); }
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec3 lin(vec3 c){ return c*c*(c*.305306+.682171)+c*.012523; }
// Half of the gold is taken out, so the metal shows the colour of the light that falls on it.
vec3 plate(sampler2D t,vec2 q){ vec3 c=lin(texture2D(t,q).rgb); return mix(vec3(dot(c,vec3(.30,.55,.15))),c,.72); }
vec3 plane(mat3 m,vec2 p){ vec3 q=m*vec3(p,1.); return vec3(q.xy/q.z,0.); }
vec2 turn(vec2 p,float a){ float s=sin(a),c=cos(a); return vec2(p.x*c-p.y*s,p.x*s+p.y*c); }
// Each hand is a small relief map: slope in xy, distance to the outline in z.
vec3 hand(vec2 p,float k){
  vec2 t=vec2((p.x+.16)/.32,(p.y+.36)/2.);
  if(t.x<.01||t.x>.99||t.y<.002||t.y>.998) return vec3(.5,.5,0.);
  return texture2D(uHands,vec2((t.x+k)*.5,1.-t.y)).rgb;
}
float veil(vec2 p,vec3 l){
  // Where a ray from this spot to the lamp passes each hand
  vec2 s=l.xy/max(l.z,.3);
  float a=hand(turn(p+s*.10,uAngles.x),1.).z,b=hand(turn(p+s*.13,uAngles.y),0.).z;
  return 1.-.86*max(smoothstep(.30,.66,a),smoothstep(.26,.68,b));
}
vec3 metal(vec3 h,float a,vec3 base){
  vec2 s=h.xy*2.-1.;
  vec3 n=normalize(vec3(turn(s,-a),sqrt(max(.04,1.-dot(s,s)))));
  vec3 v=vec3(-.02,-.58,.81),c=vec3(0.);
  for(int i=0;i<6;i++){
    if(sum(uW[i])<.004) continue;
    vec3 l=uLamp[i];
    float d=max(dot(n,l),0.),r=max(dot(n,normalize(l+v)),0.);
    c+=uW[i]*(d*.34+pow(r,26.)*2.1+pow(r,5.)*.36);
  }
  return base*c;
}
vec3 scene(float i,vec2 p){
  vec2 t=clamp((p-WELL.xy)/WELL.zw,.004,.996);
  return lin(texture2D(uScenes,(vec2(mod(i,4.),floor(i/4.))+vec2(t.x,1.-t.y))/vec2(4.,2.)).rgb);
}
void main(){
  vec2 p=vUv*uView.zw+uView.xy;
  vec2 q=vec2(p.x,1.-p.y);
  vec2 d=plane(uDial,p).xy;
  float r=length(d);
  float shade[6];
  for(int i=0;i<6;i++) shade[i]=(sum(uW[i])<.02||r>2.3)?1.:veil(d,uLamp[i]);
  vec3 c=plate(uP0,q)*uW[0]*shade[0]+plate(uP1,q)*uW[1]*shade[1]+plate(uP2,q)*uW[2]*shade[2]
    +plate(uP3,q)*uW[3]*shade[3]+plate(uP4,q)*uW[4]*shade[4]+plate(uP5,q)*uW[5]*shade[5];

  // The scrollwork over the well is swept open by the minute hand, and each new scene by its next turn.
  float inside=smoothstep(1.075,1.055,r);
  if(inside>0.){
    float a=fract(atan(d.x,d.y)/TAU);
    float e=.004/max(r,.05);
    float swept=uWipe.w>0.?smoothstep(e,-e,a-uWipe.z):smoothstep(-e,e,a-uWipe.z);
    vec3 before=uWipe.x<0.?c:scene(uWipe.x,p)*uGlow;
    vec3 after=uWipe.y<0.?c:scene(uWipe.y,p)*uGlow;
    float dim=mix(1.,shade[1],.55);
    c=mix(c,mix(before*(uWipe.x<0.?1.:dim),after*(uWipe.y<0.?1.:dim),swept),inside);
    // A blade of light rides on the hand
    float moving=smoothstep(0.,.04,uWipe.z)*smoothstep(1.,.96,uWipe.z);
    float lag=uWipe.w>0.?fract(uWipe.z-a):fract(a-uWipe.z);
    c+=inside*moving*exp(-lag*34.)*vec3(.30,.16,.06)*smoothstep(.05,.5,r);
  }

  vec2 hp=plane(uHourMap,p).xy,mp=plane(uMinuteMap,p).xy;
  float w=.018*uAspect;
  vec3 h=hand(turn(hp,uAngles.x),1.);
  c=mix(c,metal(h,uAngles.x,vec3(.90,.76,.56))+.003,smoothstep(.5-w,.5+w,h.z));
  float over=hand(turn(hp-vec2(-.012,.02),uAngles.y),0.).z;
  c*=1.-.5*smoothstep(.35,.6,over)*smoothstep(.45,.55,h.z);
  h=hand(turn(mp,uAngles.y),0.);
  c=mix(c,metal(h,uAngles.y,vec3(.94,.80,.60))+.003,smoothstep(.5-w,.5+w,h.z));
  float cap=length(mp);
  if(cap<.05){ vec3 n=normalize(vec3(mp/.05,.75)); c=vec3(.95,.74,.46)*(.03+uW[1]*pow(max(dot(n,normalize(uLamp[1]+vec3(0.,-.5,.8))),0.),18.)*1.6+.10*max(n.y,0.)); }

  // The crystal: one pale reflection that slides with the lamp
  if(r<1.8){
    vec2 g=d-vec2(-.62+uLamp[1].x*.2,.86);
    c+=.018*smoothstep(1.35,.2,length(g*vec2(.8,1.5)))*smoothstep(1.8,1.7,r)*(uW[0]+uW[1]+uW[2]+uW[3]);
  }

  // Darkness gathers where the words are.
  float words=mix(smoothstep(.56,.28,vUv.x)*.95,smoothstep(.40,.64,(1.-vUv.y)/uFold),uPortrait);
  c*=1.-words*mix(.97,1.,uPortrait);
  vec2 e=(p-vec2(.70,.47))*vec2(1.,.8);
  c*=1.-.93*smoothstep(.19,.54,length(e));
  c*=smoothstep(0.,.05,p.y)*smoothstep(1.,.95,p.y);
  c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);
  c=pow(c,vec3(1./2.2));
  c+=(hash(gl_FragCoord.xy+floor(uTime*18.))-.5)*.032;
  gl_FragColor=vec4(c,1.);
}`;

const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const ease = (t) => t * t * (3 - 2 * t);
const mod = (a, b) => ((a % b) + b) % b;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{still?: boolean, leadIn: number, count: number, small: boolean}} options
 */
export async function createWatch(canvas, { still = false, leadIn, count, small }) {
  const quad = createQuad(canvas, FRAGMENT, { alpha: false, patient: true });
  if (!quad) return null;
  await quad.settled();
  const folder = `./watch/${small ? 'small' : 'large'}`;
  const plates = [0, 0, 0, 0, 0, 0];
  let dirty = true;
  const place = async (name, src, options, index) => {
    quad.texture(name, await loadImage(src), options);
    if (index !== undefined) plates[index] = 1;
    dirty = true;
  };
  // The lamp it opens under comes first. The other positions follow while the reader arrives.
  await Promise.all([
    place('uP1', `${folder}/lamp-1.webp`, {}, 1), place('uP5', `${folder}/lamp-5.webp`, {}, 5),
    place('uHands', './watch/hands.webp', { mipmap: true }), place('uScenes', `${folder}/scenes.webp`, { mipmap: true }),
  ]);
  if (!still) for (const i of [2, 3, 0, 4]) place(`uP${i}`, `${folder}/lamp-${i}.webp`, {}, i).catch(() => {});

  const setup = () => {
    quad.setMatrix('uDial', DIAL);
    quad.setMatrix('uHourMap', HOUR);
    quad.setMatrix('uMinuteMap', MINUTE);
    quad.setArray('uLamp[0]', LAMPS.flat(), 3);
    dirty = true;
  };
  setup();
  quad.onRestore = setup;

  const state = { progress: 0, visible: true };
  const mouse = { x: 0, y: 0 };
  const shown = { at: null, x: 0, y: 0 };
  let maxDpr = 1.5;
  let slow = 0;

  // Each moment spends its first part travelling and the rest standing still.
  const TRAVEL = 0.52;
  /** -1 is the visitor's own time, 0 the first moment, 1 the second and so on. */
  function target(p) {
    if (still) return -1;
    if (p < leadIn) return -1;
    const at = clamp((p - leadIn) / (1 - leadIn), 0, 0.99999) * count;
    const index = Math.floor(at);
    return index - 1 + ease(clamp((at - index) / TRAVEL));
  }

  return {
    state,
    look(x, y) { mouse.x = x; mouse.y = y; },
    render(time, delta) {
      if (!state.visible) return;
      if (delta > 0.026) slow += 1;
      else slow = Math.max(0, slow - 0.5);
      if (slow > 24 && maxDpr > 0.7) { maxDpr *= 0.8; slow = 0; }
      const resized = quad.resize(maxDpr);

      const wanted = target(state.progress);
      if (shown.at === null) shown.at = wanted;
      const follow = 1 - Math.exp(-delta * 7);
      shown.at += (wanted - shown.at) * follow;
      if (Math.abs(wanted - shown.at) < 0.0004) shown.at = wanted;
      shown.x += (mouse.x - shown.x) * follow * 0.5;
      shown.y += (mouse.y - shown.y) * follow * 0.5;
      const { at } = shown;

      // Hands. Before the first moment, time runs backwards from the visitor's clock to nine.
      const now = new Date();
      const local = mod(now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600, 12);
      let hours;
      let wipe;
      if (at < 0) {
        const left = -at;
        const reach = mod(local - 9, 12) || 12;
        const turns = reach < 2 ? reach + 12 : reach;
        hours = 9 + left * turns;
        const last = clamp(left * turns);
        wipe = left * turns >= 1 ? [-1, -1, 0, -1] : [-1, 0, last, -1];
      } else {
        hours = 9 + at;
        const index = Math.min(count - 1, Math.floor(at));
        wipe = [index, Math.min(count - 1, index + 1), at - index, 1];
      }

      // One turn of the hand is one day: the lamp travels round, it gets dark, and light comes back.
      const s = at < 0 ? 0 : at % 1;
      const rest = clamp(at + 1);
      const orbit = s < 0.5 ? 1 + s * 6 : (s - 0.7) / 0.3;
      const day = s < 0.5 ? 1 - ease(clamp((s - 0.28) / 0.2)) : ease(clamp((s - 0.7) / 0.28));
      const night = 1 - day;
      const last = clamp(at - (count - 2));
      const flicker = still ? 1 : 1 + 0.035 * Math.sin(time * 9.1) * Math.sin(time * 5.3) + 0.03 * Math.sin(time * 2.3);
      const power = (0.74 - 0.16 * rest - 0.12 * last) * (0.05 + 0.95 * day) * flicker;
      const lamp = clamp(orbit + shown.x * 0.55 * day, 0, 4);
      const closeness = (i, position) => Math.max(0, 1 - Math.abs(position - i));
      const colour = blend(COLOURS, at + 1);
      const accent = blend(ACCENTS, at + 1);
      const across = lamp < 2 ? lamp + 2.2 : lamp - 2.2;
      const weights = [];
      for (let i = 0; i < 6; i += 1) {
        // Until a picture has loaded, the one under the first lamp stands in for it.
        let main = i === 5 ? 0 : closeness(i, lamp);
        if (i === 1) for (const other of [0, 2, 3, 4]) if (!plates[other]) main += closeness(other, lamp);
        const second = i === 5 ? 0 : closeness(i, across) * 0.30 * (0.35 + 0.65 * day);
        const fill = i === 5 ? 0.11 + 0.07 * night : 0;
        const on = plates[i] || i === 1 ? 1 : 0;
        weights.push(...[0, 1, 2].map((n) => on * (main * power * colour[n] + second * accent[n] + fill * [0.62, 0.80, 1.16][n])));
      }

      const quiet = Math.abs(wanted - at) < 0.0005 && Math.abs(mouse.x - shown.x) < 0.002;
      // While nothing moves, the candle still does, but twelve times a second is enough for it.
      const beat = still ? 0 : Math.floor(time * (quiet ? 12 : 1000));
      if (!dirty && !resized && beat === this.beat) return;
      this.beat = beat;
      dirty = false;

      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const portrait = width <= 860;
      // In calm mode the section is taller than the screen, and the watch belongs to its first screenful.
      const fold = portrait ? Math.min(height, innerHeight) : height;
      const near = ease(rest);
      // Size of the whole plate on screen, and where the centre of the dial sits.
      const cover = still ? Math.max(width, Math.min(height * PLATE, width * 1.12)) : Math.max(width, height * PLATE);
      const plate = (portrait ? width * 1.86 : cover) * (1 + (portrait ? 0.10 : 0.26) * near + 0.02 * last);
      const cx = (portrait ? 0.5 : CENTRE[0] + (0.705 - CENTRE[0]) * near) * width - shown.x * 7;
      const cy = (portrait ? 0.29 : 0.538 - 0.02 * near) * fold + shown.y * -5;
      const zx = width / plate;
      const zy = height / (plate / PLATE);
      quad.set('uView', CENTRE[0] - (cx / width) * zx, CENTRE[1] - (1 - cy / height) * zy, zx, zy);
      quad.set('uAspect', clamp(1400 / (plate * (canvas.width / width)), 0.5, 3));
      quad.setArray('uW[0]', weights, 3);
      quad.set('uAngles', (hours / 12) * TAU, mod(hours, 1) * TAU);
      quad.set('uWipe', ...wipe);
      quad.set('uGlow', (0.95 + 0.25 * night) * (still ? 1 : 1 + 0.05 * Math.sin(time * 7.7) * Math.sin(time * 3.1)));
      quad.set('uPortrait', portrait ? 1 : 0);
      quad.set('uFold', fold / height);
      quad.set('uTime', still ? 0 : time % 10);
      quad.draw();
    },
  };
}
