/**
 * Two torn photographs of an eye, drawn entirely in a fragment shader.
 * The irises follow the visitor, the lids blink, and because nothing is a
 * bitmap the camera can fall into the pupil without losing sharpness.
 */
import { createQuad } from './gl.js';

const FRAGMENT = `
precision highp float;
uniform vec2 uRes, uGaze, uFocus;
uniform float uTime, uOpen, uPupil, uZoom, uPull;
uniform vec4 uA, uB;      // centre.xy, half-size.xy in pixels
uniform vec2 uRot;        // rotation of each strip
uniform vec2 uShow;       // visibility of each strip

float hash(float n){ return fract(sin(n*91.345)*47453.5453); }
float hash2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash2(i),hash2(i+vec2(1,0)),f.x),mix(hash2(i+vec2(0,1)),hash2(i+vec2(1,1)),f.x),f.y);
}
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.03+17.1; a*=.5; } return s; }

float almond(float x){ return pow(max(0.,1.-pow(abs(x),2.3)),.8); }
float tilt(float x){ return .07*x; }
float lower(float x){ return tilt(x)-.27*almond(x*.98); }
float upper(float x, float open){
  float a=.43*almond(x+.10*(1.-x*x));
  return tilt(x)+mix(-.25*almond(x),a,open);
}

// Hairs grown from the lid. The domain is bent so straight cells become curls.
float lashes(vec2 p, float s, float len, float n, float seed, float open, float px){
  float ink=0.;
  float x0=p.x, t=0.;
  for(int i=0;i<2;i++){
    float lid=s>0.?upper(x0,open):lower(x0);
    t=max(0.,(p.y-lid)*s)/len;
    x0=p.x-(p.x*.62+.10)*len*1.5*pow(t,1.45);
  }
  float lid=s>0.?upper(x0,open):lower(x0);
  float raw=(p.y-lid)*s;
  if(raw<-.004||abs(x0)>.97) return 0.;
  float g=x0*n+seed*7.3;
  float id=floor(g);
  float jitter=hash(id+seed)*.5-.25;
  float reach=.55+.45*hash(id*1.7+seed);
  float edge=smoothstep(.97,.7,abs(x0));
  float along=t/(reach*mix(.45,1.,edge));
  float lean=(hash(id*3.1+seed)-.5)*along*.6;
  float d=abs(fract(g)-.5-jitter-lean);
  float w=.21*(1.-along)*(1.-along*.4);
  float aa=px*n*.9;
  ink=smoothstep(w+aa,w-aa,d)*step(along,1.);
  return ink;
}

float iris(vec2 q, float r, float pupil){
  float a=atan(q.y,q.x), d=length(q)/r;
  float fibre=0.;
  fibre+=noise(vec2(a*22.,d*2.2))*.5;
  fibre+=noise(vec2(a*51.+4.,d*3.2))*.35;
  fibre+=noise(vec2(a*96.+9.,d*4.))*.25;
  float v=mix(.12,.82,smoothstep(.28,.85,fibre));
  float collar=smoothstep(.10,.0,abs(d-pupil-.17-.05*noise(vec2(a*9.,3.))));
  v+=collar*.22;
  v*=mix(.5,1.,smoothstep(pupil,pupil+.22,d));
  v*=1.-smoothstep(.76,1.,d)*.88;
  v+=.22*smoothstep(.55,1.,d)*smoothstep(.2,-.9,q.y/r)*(1.-smoothstep(.85,1.,d));
  return v*smoothstep(pupil-.02,pupil+.025,d);
}

float surface(vec2 p, float up, float lo){
  float pores=fbm(p*vec2(26.,34.)), broad=fbm(p*2.6+3.);
  float skin=.56+.26*(broad-.45)+.24*(pores-.45);
  skin+=.10*noise(p*110.)-.05;
  // Lid fold, brow bone and the hollow beside the nose.
  float over=p.y-upper(p.x,1.);
  float fold=over-.135-.03*p.x;
  skin-=.46*exp(-fold*fold*900.)*smoothstep(1.15,.4,abs(p.x));
  skin+=.20*exp(-pow(over-.065,2.)*420.)*smoothstep(1.,.2,abs(p.x+.1));
  skin+=.20*exp(-pow(over-.36,2.)*20.);
  skin-=.45*smoothstep(-.45,-1.15,p.x);
  skin-=.30*smoothstep(.72,1.3,p.x);
  float under=lo-p.y;
  skin-=.20*exp(-pow(under-.16-.05*p.x,2.)*300.)*smoothstep(1.,.3,abs(p.x));
  skin+=.12*exp(-pow(under-.055,2.)*600.);
  skin-=.10*smoothstep(.25,.7,under);
  skin-=.12*smoothstep(.52,.62,noise(vec2(p.x*7.+p.y*3.,p.y*30.+p.x*9.)))*smoothstep(.0,.4,abs(p.x));
  // Brow
  float bx=p.x*.96+.04;
  float bl=.80+.10*almond(bx*.9)-.05*bx;
  float hair=noise(vec2(p.x*62.-p.y*58.,p.y*9.+p.x*5.));
  float brow=smoothstep(.17,.03,abs(p.y-bl))*smoothstep(1.2,.75,abs(p.x));
  skin=mix(skin,.07+.25*hair*hair,brow*smoothstep(.22,.55,hair+.22*brow));
  return skin;
}

float eyeball(vec2 p, float up, float lo, vec2 gaze, float pupil){
  vec2 c=vec2(-.02,.045)+gaze*vec2(.24,.10);
  vec2 q=p-c;
  float ball=.80-.42*pow(abs(p.x)*.95,2.4)-.08*fbm(p*9.);
  float vein=1.-abs(noise(p*vec2(7.,15.)+2.*fbm(p*5.))*2.-1.);
  ball-=.16*smoothstep(.93,1.,vein)*smoothstep(.35,.8,abs(p.x));
  float R=.365;
  float inIris=smoothstep(R+.012,R-.012,length(q));
  ball-=.28*exp(-pow(max(0.,length(q)-R)*16.,1.3));
  if(inIris>0.) ball=mix(ball,iris(q,R,pupil),inIris);
  ball*=1.-.80*exp(-max(0.,up-p.y)*9.);
  ball*=1.-.30*exp(-max(0.,p.y-lo)*18.);
  // A window and a lamp reflected in the cornea
  vec2 w=(q-vec2(-.13,.135))*mat2(.98,.17,-.17,.98);
  float win=smoothstep(.066,.054,abs(w.x))*smoothstep(.052,.040,abs(w.y));
  win*=smoothstep(.004,.010,abs(w.x))*smoothstep(.003,.009,abs(w.y+.004));
  ball=mix(ball,1.,win*.95);
  ball=mix(ball,.9,.7*smoothstep(.028,.012,length(q-vec2(.12,-.15))));
  // Tear duct and wet rim
  ball=mix(ball,.50+.3*noise(p*40.),smoothstep(-.80,-.93,p.x));
  return ball;
}

float eye(vec2 p, vec2 gaze, float open, float pupil, float px){
  float up=upper(p.x,open), lo=lower(p.x);
  float soft=px*1.5+.003;
  float inside=smoothstep(-soft,soft,up-p.y)*smoothstep(-soft,soft,p.y-lo)*step(abs(p.x),1.02);
  // Skin and eyeball are both costly, so each is only worked out where it shows.
  float v=0.;
  if(inside<1.) v=surface(p,up,lo);
  if(inside>0.) v=mix(v,eyeball(p,up,lo,gaze,pupil),inside);
  v=mix(v,.86,.75*exp(-pow((p.y-lo+.012)*95.,2.))*step(abs(p.x),.93)*open);
  v=mix(v,.03,.93*exp(-pow(max(0.,abs(p.y-up-.012)-.008)*70.,2.))*step(abs(p.x),.98));
  float L=lashes(p,1.,.34,30.,1.,open,px);
  L=max(L,lashes(p,1.,.29,41.,5.,open,px));
  L=max(L,lashes(p,1.,.22,57.,9.,open,px)*.9);
  L=max(L,lashes(p,-1.,.15,33.,3.,open,px)*.85);
  L=max(L,lashes(p,-1.,.11,47.,8.,open,px)*.7);
  return mix(v,.025,L);
}

// One strip of torn paper with the eye printed on it.
vec4 strip(vec2 p, vec4 box, float rot, float show, float seed, float zoom){
  if(show<.001) return vec4(0);
  float s=sin(rot), c=cos(rot);
  vec2 l=mat2(c,s,-s,c)*(p-box.xy);
  vec2 m=l/box.w;
  float tear=(fbm(m*4.+seed)-.5)*.16+(noise(m*34.+seed)-.5)*.030+(noise(m*90.)-.5)*.012;
  vec2 e=box.zw-abs(l);
  float edge=min(e.x*1.,e.y)/box.w+tear;
  if(edge<-.12) return vec4(0,0,0,.0);
  float px=1./(box.z*zoom);
  float shadow=.0;
  float paper=smoothstep(.0,.012+px,edge);
  float ink=smoothstep(.035,.055,edge+(fbm(m*9.+seed*2.)-.5)*.05);
  vec2 q=l/box.z*1.16; q.y+=.13;
  float v=eye(q,uGaze,uOpen,uPupil,px*1.16);
  // Darkroom contrast, halftone and grain
  v=smoothstep(.05,.90,v); v=mix(v,v*v*(3.-2.*v),.6);
  vec2 h=mat2(.707,.707,-.707,.707)*l*(150./box.z);
  float dots=.5+.25*(cos(h.x*3.1416)+cos(h.y*3.1416));
  v=mix(v,smoothstep(.0,1.,v+(dots-.5)*.55),.42*smoothstep(2.6,1.2,zoom));
  v+=(hash2(floor(l*zoom)+fract(uTime)*61.)-.5)*.13;
  float dust=smoothstep(.86,.90,noise(m*95.+seed*5.))*smoothstep(.52,.72,fbm(m*3.+9.));
  v=mix(v,.8,dust*.45*smoothstep(3.,1.5,zoom));
  v=mix(.86+.14*noise(m*60.),v,ink);
  return vec4(clamp(v,0.,1.),paper*show,shadow,0.);
}

void main(){
  vec2 frag=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);
  vec2 origin=mix(uFocus,uRes*.5,uPull);
  vec2 p=uFocus+(frag-origin)/uZoom;
  // Shader space has y up inside a strip
  vec4 b=strip(vec2(p.x,-p.y),vec4(uB.x,-uB.y,uB.zw),uRot.y,uShow.y,4.7,uZoom);
  vec4 a=strip(vec2(p.x,-p.y),vec4(uA.x,-uA.y,uA.zw),uRot.x,uShow.x,1.3,uZoom);
  float v=mix(b.x,a.x,a.y);
  float alpha=max(a.y,b.y);
  vec3 col=mix(vec3(.030,.027,.025),vec3(.885,.850,.775),v);
  gl_FragColor=vec4(col*alpha,alpha);
}`;

const lerp = (a, b, t) => a + (b - a) * t;

export class EyeScene {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {(w:number,h:number)=>{a:number[],b:number[],rot:number[]}} layout strips in CSS pixels, plus anything else that view should carry
   */
  constructor(canvas, layout, { still = false } = {}) {
    this.canvas = canvas;
    this.layout = layout;
    this.still = still;
    this.quad = createQuad(canvas, FRAGMENT, { patient: true });
    this.ok = Boolean(this.quad);
    /** Animated from outside with GSAP. */
    this.state = { open: still ? 1 : 0, zoom: 1, pull: 0, showA: 1, showB: 1, slideA: 0, slideB: 0, pupil: 0.36 };
    this.gaze = { x: 0, y: 0, tx: 0, ty: 0 };
    this.visible = true;
    /** Where the camera is, for anything that has to fall into the eye together with it. */
    this.view = null;
    /** Optional: returns the screen position of something worth watching. */
    this.follow = null;
    this.nextBlink = 3;
    this.blink = 0;
    this.lastPointer = -10;
    // Fill-rate guard: lowered automatically if frames run long.
    this.maxDpr = 1.5;
    this.slow = 0;
  }

  look(clientX, clientY, time) {
    this.aim(clientX, clientY);
    this.lastPointer = time;
  }

  aim(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const cx = rect.left + this.box.a[0];
    const cy = rect.top + this.box.a[1];
    this.gaze.tx = Math.max(-1, Math.min(1, (clientX - cx) / (rect.width * 0.45)));
    this.gaze.ty = Math.max(-1, Math.min(1, (cy - clientY) / (rect.height * 0.45)));
  }

  /** Draws the first picture, which takes the longest, ahead of time. False while the shader is not ready for it. */
  warm() {
    if (this.ok && !this.quad.ready()) return false;
    this.render(0, 0);
    return true;
  }

  render(time, delta) {
    if (!this.ok || !this.visible || !this.quad.ready()) return;
    const { quad, state, gaze } = this;

    if (delta > 0.024) this.slow += 1;
    else this.slow = Math.max(0, this.slow - 0.5);
    if (this.slow > 24 && this.maxDpr > 0.6) {
      this.maxDpr = Math.max(0.6, this.maxDpr * 0.75);
      this.slow = 0;
    }

    quad.resize(this.maxDpr);
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const k = this.canvas.width / width;
    this.box = this.layout(width, height);

    // With no pointer to follow, the eye watches whoever is there, or searches the room on its own.
    const someone = !this.still && time - this.lastPointer > 1.6 ? this.follow?.() : null;
    if (someone) this.aim(...someone);
    else if (!this.still && time - this.lastPointer > 3) {
      const step = Math.floor(time / 1.7);
      gaze.tx = Math.sin(step * 12.9) * 0.75;
      gaze.ty = Math.sin(step * 7.3) * 0.4;
    }
    const ease = 1 - Math.exp(-delta * 9);
    gaze.x = lerp(gaze.x, gaze.tx * (1 - state.pull), ease);
    gaze.y = lerp(gaze.y, gaze.ty * (1 - state.pull), ease);

    if (!this.still && time > this.nextBlink) {
      this.blink = time;
      this.nextBlink = time + 2.6 + Math.random() * 4;
    }
    const since = time - this.blink;
    const lid = this.blink && since < 0.26 ? Math.abs(since / 0.13 - 1) : 1;
    const open = state.open * lerp(lid, 1, Math.min(1, state.pull * 3));

    const { a, b, rot } = this.box;
    const ax = a[0] + state.slideA * width;
    const bx = b[0] + state.slideB * width;
    // Iris centre in canvas space, matching the constants in the shader.
    const ex = ((-0.02 + gaze.x * 0.24) / 1.16) * a[2];
    const ey = ((0.045 - 0.13 + gaze.y * 0.1) / 1.16) * a[2];
    const s = Math.sin(rot[0]);
    const c = Math.cos(rot[0]);
    const fx = ax + c * ex + s * ey;
    const fy = a[1] + s * ex - c * ey;

    this.view = { box: this.box, zoom: state.zoom, pull: state.pull, x: fx, y: fy, paper: { x: ax, show: state.showA } };

    quad.set('uRes', this.canvas.width, this.canvas.height);
    quad.set('uGaze', gaze.x, gaze.y);
    quad.set('uFocus', fx * k, fy * k);
    quad.set('uTime', this.still ? 0 : Math.floor(time * 12) / 12 % 10);
    quad.set('uOpen', open);
    quad.set('uPupil', state.pupil + (this.still ? 0 : Math.sin(time * 0.9) * 0.015));
    quad.set('uZoom', state.zoom);
    quad.set('uPull', state.pull);
    quad.set('uA', ax * k, a[1] * k, a[2] * k, a[3] * k);
    quad.set('uB', bx * k, b[1] * k, b[2] * k, b[3] * k);
    quad.set('uRot', rot[0], rot[1]);
    quad.set('uShow', state.showA, state.showB);
    quad.draw();
  }
}
