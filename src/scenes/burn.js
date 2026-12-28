/** The faceless photograph burns away from the middle and uncovers the one beneath it. */
import { createQuad } from './gl.js';

const FRAGMENT = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uPhoto;
uniform float uBurn, uHeat, uTime;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.1+11.3; a*=.5; } return s; }
void main(){
  vec2 p=(vUv-vec2(.5,.60))*vec2(1.12,1.);
  float d=length(p)+(fbm(vUv*5.)-.5)*.17+(fbm(vUv*22.)-.5)*.045;
  float edge=d-(uBurn*1.16-.10);
  if(edge<0.){ gl_FragColor=vec4(0.); return; }
  // Heat makes the emulsion shimmer just ahead of the hole.
  vec2 warp=(vec2(fbm(vUv*9.+uTime),fbm(vUv*9.-uTime))-.5)*.02*uHeat*smoothstep(.14,.0,edge);
  vec3 c=texture2D(uPhoto,vec2(vUv.x,1.-vUv.y)+warp).rgb;
  float near=smoothstep(0.,.09,edge);
  c=mix(c*vec3(.55,.36,.2),c,smoothstep(.02,.16,edge));
  c*=mix(.08,1.,near);
  float ash=smoothstep(.016,.004,edge)*(.35+.5*noise(vUv*160.));
  c+=ash*vec3(.72,.66,.55);
  float ember=exp(-edge*70.)*(.55+.45*noise(vUv*34.+uTime*2.));
  c+=uHeat*ember*vec3(1.6,.42,.06)+uHeat*exp(-edge*16.)*vec3(.34,.08,.01);
  gl_FragColor=vec4(c,1.);
}`;

export function createBurn(canvas, src) {
  const quad = createQuad(canvas, FRAGMENT);
  if (!quad) return null;
  const { gl } = quad;
  const image = new Image();
  const state = { burn: 0, heat: 0, ready: false, visible: false };

  function upload() {
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
  }
  image.onload = () => {
    upload();
    state.ready = true;
    canvas.classList.add('is-live');
  };
  image.src = src;
  quad.onRestore = upload;

  let shown = 0;
  let drawn = '';
  return {
    state,
    render(time, delta) {
      if (!state.ready || !state.visible) return;
      const previous = shown;
      shown += (state.burn - shown) * (1 - Math.exp(-delta * 5));
      const speed = Math.abs(shown - previous) / Math.max(delta, 0.001);
      state.heat += (Math.min(1, speed * 5) - state.heat) * (1 - Math.exp(-delta * 4));
      const resized = quad.resize(1.5);
      // Skip the draw entirely while nothing is changing.
      const key = `${shown.toFixed(4)}|${state.heat < 0.004 ? 0 : time}`;
      if (key === drawn && !resized) return;
      drawn = key;
      quad.set('uBurn', shown);
      quad.set('uHeat', state.heat);
      quad.set('uTime', time);
      quad.draw();
    },
  };
}
