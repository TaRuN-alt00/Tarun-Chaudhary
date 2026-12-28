/**
 * Minimal WebGL helper for full-canvas fragment shaders.
 * Returns null when WebGL is unavailable so callers can keep their CSS fallback.
 * With `patient` the shader is compiled next to everything else that is going on, and the caller asks ready() before it draws.
 */
const VERTEX = `attribute vec2 a;varying vec2 vUv;void main(){vUv=a*.5+.5;gl_Position=vec4(a,0.,1.);}`;

export function createQuad(canvas, fragment, { alpha = true, patient = false } = {}) {
  const options = { alpha, antialias: false, depth: false, premultipliedAlpha: true, powerPreference: 'high-performance' };
  // WebGL 2 only for mipmaps on textures of any size. The shaders work in both.
  const gl = canvas.getContext('webgl2', options) || canvas.getContext('webgl', options);
  if (!gl) return null;
  const modern = 'texStorage2D' in gl;

  let program;
  let locations;
  /** name -> { unit, image, mipmap }, kept so a lost context can be rebuilt */
  const textures = new Map();

  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  let shaders;
  let ready = false;

  /** Hands the shaders to the driver, and asks nothing yet: every question makes the browser wait for the answer. */
  function compile() {
    ready = false;
    program = gl.createProgram();
    shaders = [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]].map(([type, source]) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      return shader;
    });
    gl.bindAttribLocation(program, 0, 'a');
    gl.linkProgram(program);
  }

  function init() {
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(shaders.map((shader) => gl.getShaderInfoLog(shader)).join('\n') || gl.getProgramInfoLog(program));
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    locations = new Map();
    ready = true;
  }

  const locate = (name) => {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
    return locations.get(name);
  };

  function upload(image, mipmap) {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    const smooth = mipmap && modern;
    if (smooth) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, smooth ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    return texture;
  }

  compile();
  if (!patient) init();

  const quad = {
    gl,
    onRestore: null,
    /** False while the driver is still busy with the shader. */
    ready() {
      if (!ready && (!parallel || gl.isContextLost() || gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR))) init();
      return ready;
    },
    /** Waits for the shader without holding anything up. */
    async settled() { while (!quad.ready()) await new Promise((resolve) => { setTimeout(resolve, 30); }); },
    set(name, ...values) { gl[`uniform${values.length}f`](locate(name), ...values); },
    setMatrix(name, values) { gl.uniformMatrix3fv(locate(name), false, values); },
    setArray(name, values, size = 1) { gl[`uniform${size}fv`](locate(name), values); },
    /** Bind a decoded image to a sampler and keep it for as long as the canvas lives. */
    texture(name, image, { mipmap = false } = {}) {
      const unit = textures.get(name)?.unit ?? textures.size;
      textures.set(name, { unit, image, mipmap });
      gl.activeTexture(gl.TEXTURE0 + unit);
      upload(image, mipmap);
      gl.uniform1i(locate(name), unit);
    },
    /** Upload an image without binding it to a sampler; see use(). */
    store: upload,
    use(name, unit, texture) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(locate(name), unit);
    },
    /** Match the drawing buffer to the element. Returns true when it changed. */
    resize(maxDpr) {
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width === width && canvas.height === height) return false;
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
      return true;
    },
    draw() {
      if (!gl.isContextLost()) gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };

  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => {
    compile();
    init();
    gl.viewport(0, 0, canvas.width, canvas.height);
    for (const [name, { image, mipmap }] of textures) quad.texture(name, image, { mipmap });
    quad.onRestore?.();
  });

  return quad;
}

/**
 * Load a picture and unpack it away from the page's own thread. An image element would be unpacked a second time
 * while it is handed to the graphics card, and hold up the scroll for as long as that takes.
 */
export async function loadImage(src) {
  const response = await fetch(src);
  if (!response.ok) throw new Error(`${src} answered ${response.status}`);
  return createImageBitmap(await response.blob(), { premultiplyAlpha: 'none' });
}
