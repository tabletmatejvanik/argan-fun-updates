(function () {
'use strict';

// Ensure xonolite-canvas preserves drawing buffer so our WebGL2 compositor
// can safely read every rendered WASM frame with zero flicker or black frames.
const origGetContext = HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext = function (type, attrs) {
  if (this && this.id === 'xonolite-canvas' && (type === 'webgl2' || type === 'webgl')) {
    const merged = Object.assign({}, attrs || {}, { preserveDrawingBuffer: true });
    return origGetContext.call(this, type, merged);
  }
  return origGetContext.call(this, type, attrs);
};

const LUT_PRESETS = [
  {
    id: 'arena',
    label: 'ARENA',
    lift: [0.00, 0.006, 0.012],
    gamma: [1.02, 1.01, 1.03],
    gain: [1.05, 1.04, 1.06],
    sat: 1.14,
    contrast: 1.06,
    bloom: 0.42,
  },
  {
    id: 'cyber',
    label: 'CYBER',
    lift: [0.006, 0.002, 0.018],
    gamma: [0.99, 1.02, 1.07],
    gain: [1.04, 1.05, 1.14],
    sat: 1.24,
    contrast: 1.10,
    bloom: 0.50,
  },
  {
    id: 'solar',
    label: 'SOLAR',
    lift: [0.014, 0.005, 0.00],
    gamma: [1.07, 1.01, 0.94],
    gain: [1.14, 1.03, 0.88],
    sat: 1.18,
    contrast: 1.08,
    bloom: 0.46,
  },
  {
    id: 'emerald',
    label: 'EMERALD',
    lift: [0.00, 0.012, 0.008],
    gamma: [0.95, 1.06, 1.01],
    gain: [0.90, 1.12, 1.04],
    sat: 1.20,
    contrast: 1.07,
    bloom: 0.48,
  },
];

// Per-map atmospheric scattering tints: 0 = Xon-Dance, 1 = Glowplant, 2 = Space
const MAP_ATMO = [
  { zenith: [0.03, 0.16, 0.24], horizon: [0.10, 0.34, 0.42], mie: [0.22, 0.95, 0.88], particle: [0.28, 0.96, 0.78] },
  { zenith: [0.02, 0.15, 0.12], horizon: [0.08, 0.32, 0.22], mie: [0.42, 1.00, 0.52], particle: [0.46, 1.00, 0.48] },
  { zenith: [0.05, 0.07, 0.28], horizon: [0.16, 0.20, 0.52], mie: [0.55, 0.78, 1.00], particle: [0.56, 0.82, 1.00] },
];

function detectGPU(gl) {
  let rawRenderer = 'WebGL', vendor = '';
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      rawRenderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || rawRenderer);
      vendor = String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || '');
    } else {
      rawRenderer = String(gl.getParameter(gl.RENDERER) || rawRenderer);
    }
  } catch (_) {}
  const low = rawRenderer.toLowerCase();
  const isSoftware = /swiftshader|llvmpipe|software|mesa offscreen|basic render driver/.test(low);
  const isNvidia = /nvidia|geforce|rtx|gtx|quadro/.test(low);
  const isIntelArc = /intel.*arc|arc\(tm\)|arc a\d|arc b\d|xe\s*graphics|alchemist|battlemage/.test(low);
  const isAdreno = /adreno/.test(low);
  const isAmd = /amd|radeon|rx\s*\d/.test(low);
  const isApple = /apple\s*m\d|apple\s*gpu|apple\s*a1[4-9]/.test(low);
  let adrenoGen = 0;
  const am = low.match(/adreno[^\d]*(\d{3,4})/);
  if (am) adrenoGen = parseInt(am[1], 10) || 0;
  let shortName = 'WebGL', rtCapable = false, tier = 'medium';
  if (isSoftware) {
    shortName = 'SW'; rtCapable = false; tier = 'low';
  } else if (isNvidia) {
    const nm = rawRenderer.match(/(RTX\s*\d{3,4}\s*(?:Ti|SUPER)?|GTX\s*\d{3,4}\s*(?:Ti)?)/i);
    shortName = nm ? nm[1].replace(/\s+/g, ' ').toUpperCase() : 'NVIDIA';
    rtCapable = true; tier = /rtx/i.test(low) ? 'ultra' : 'high';
  } else if (isIntelArc) {
    const im = rawRenderer.match(/(Arc\s*[AB]?\d{3,4}\w?)/i);
    shortName = im ? 'Intel ' + im[1] : 'Intel Arc';
    rtCapable = true; tier = /arc/i.test(low) ? 'ultra' : 'high';
  } else if (isAdreno) {
    shortName = adrenoGen ? `Adreno ${adrenoGen}` : 'Adreno';
    rtCapable = adrenoGen === 0 || adrenoGen >= 640;
    tier = adrenoGen >= 730 ? 'ultra' : (adrenoGen >= 640 ? 'high' : 'medium');
  } else if (isAmd) {
    const rm = rawRenderer.match(/(RX\s*\d{4}\s*(?:XT|XTX)?)/i);
    shortName = rm ? 'AMD ' + rm[1] : 'AMD Radeon';
    rtCapable = true; tier = /rx\s*[6789]\d{3}/i.test(low) ? 'ultra' : 'high';
  } else if (isApple) {
    const apm = rawRenderer.match(/(Apple\s*M\d\w*|Apple\s*GPU)/i);
    shortName = apm ? apm[1] : 'Apple GPU';
    rtCapable = true; tier = /m[234]/i.test(low) ? 'ultra' : 'high';
  } else {
    shortName = rawRenderer.replace(/ANGLE\s*\(|\)/gi, '').slice(0, 18).trim() || 'GPU';
  }
  const hasWebGPU = Boolean(typeof navigator !== 'undefined' && navigator.gpu);
  return {
    rawRenderer, vendor, shortName, rtCapable, tier, hasWebGPU, isSoftware,
    rtSteps: tier === 'ultra' ? 16 : (tier === 'high' ? 12 : 8),
  };
}

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error('XonoliteGFX shader error: ' + log);
  }
  return sh;
}

function createProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const p = gl.createProgram();
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p);
    gl.deleteProgram(p);
    throw new Error('XonoliteGFX link error: ' + log);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return p;
}

function createProceduralPBRTexture(gl) {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const hash = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };
  const noise = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy), b = hash(ix + 1, iy);
    const c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  const fbm = (x, y) => {
    let v = 0, a = 0.5, f = 1;
    for (let i = 0; i < 3; i++) { v += a * noise(x * f, y * f); f *= 2.02; a *= 0.5; }
    return v;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const brush = fbm(u * 24, v * 5) * 0.65 + fbm(u * 8, v * 8) * 0.35;
      const damp = fbm(u * 4 + 2.1, v * 4 + 5.7);
      const puddle = damp > 0.60 ? Math.min(1, (damp - 0.60) * 6.5) : 0;
      const roughness = Math.max(0.08, Math.min(0.95, (0.55 + brush * 0.3) * (1 - puddle) + 0.10 * puddle));
      const nx = (fbm((x + 1) / size * 12, v * 12) - fbm((x - 1) / size * 12, v * 12)) * 2.4;
      const ny = (fbm(u * 12, (y + 1) / size * 12) - fbm(u * 12, (y - 1) / size * 12)) * 2.4;
      const i = (y * size + x) * 4;
      data[i] = Math.round((nx * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round(roughness * 255);
      data[i + 3] = Math.round(puddle * 255);
    }
  }
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  return tex;
}

function createRT(gl, w, h) {
  const tw = Math.max(16, Math.round(w));
  const th = Math.max(16, Math.round(h));
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fbo, tex, w: tw, h: th };
}

function disposeRT(gl, rt) {
  if (!rt) return;
  gl.deleteTexture(rt.tex);
  gl.deleteFramebuffer(rt.fbo);
}

const QUAD_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D tSrc;
uniform float uThreshold;
void main() {
  vec3 c = texture(tSrc, vUv).rgb;
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float soft = clamp((lum - uThreshold) / 0.24, 0.0, 1.0);
  // Suppress blooming very close to bottom HUD strip
  float hudMask = smoothstep(0.05, 0.14, vUv.y);
  fragColor = vec4(c * soft * soft * hudMask, 1.0);
}`;

const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D tSrc;
uniform vec2 uDir;
void main() {
  vec3 s = texture(tSrc, vUv).rgb * 0.227027;
  s += texture(tSrc, vUv + uDir * 1.384615).rgb * 0.316216;
  s += texture(tSrc, vUv - uDir * 1.384615).rgb * 0.316216;
  s += texture(tSrc, vUv + uDir * 3.230769).rgb * 0.070270;
  s += texture(tSrc, vUv - uDir * 3.230769).rgb * 0.070270;
  fragColor = vec4(s, 1.0);
}`;

const COMP_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D tSrc;
uniform sampler2D tBloom;
uniform sampler2D tPBR;
uniform vec2 uTexel;
uniform float uTime;
uniform float uRTEnabled;
uniform float uRTSteps;
uniform float uBloomStr;
uniform vec3 uLift;
uniform vec3 uGamma;
uniform vec3 uGain;
uniform float uSat;
uniform float uContrast;
uniform vec3 uAtmoZenith;
uniform vec3 uAtmoHorizon;
uniform vec3 uAtmoMie;

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

void main() {
  vec3 base = texture(tSrc, vUv).rgb;
  vec2 uvP = vUv * vec2(3.6, 2.8) + vec2(0.0, uTime * 0.012);
  vec4 pbr = texture(tPBR, uvP);
  float rough = pbr.b;
  float puddle = pbr.a;

  // Screen-space micro-normal / PBR metallic sheen & contact AO
  float lC = luma(base);
  float lR = luma(texture(tSrc, vUv + vec2(uTexel.x, 0.0)).rgb);
  float lU = luma(texture(tSrc, vUv + vec2(0.0, uTexel.y)).rgb);
  vec2 grad = vec2(lR - lC, lU - lC);
  float edgeMag = length(grad);
  // Smoothly protect bottom weapon/HP strip from harsh edge darkening (no hard top-right rectangle!)
  float uiFree = smoothstep(0.08, 0.18, vUv.y);

  // Procedural PBR specular bevel micro-highlight on arena trims
  vec3 microN = normalize(vec3((pbr.rg - 0.5) * 0.45 + grad * 3.0, 1.0));
  vec3 lightDir = normalize(vec3(0.32, 0.62, 0.72));
  float spec = pow(max(0.0, dot(reflect(-lightDir, microN), vec3(0.0, 0.0, 1.0))), mix(18.0, 64.0, 1.0 - rough));
  vec3 col = base + uAtmoMie * spec * (0.04 + 0.08 * (1.0 - rough)) * smoothstep(0.10, 0.45, lC) * uiFree;

  // Contact AO subtly anchors edges & crevices
  float ao = 1.0 - smoothstep(0.02, 0.24, edgeMag) * 0.14 * uiFree;
  col *= ao;

  // GPU-accelerated RT-Hybrid floor reflections (auto on Adreno 640+, Intel Arc, NVIDIA, AMD, Apple)
  if (uRTEnabled > 0.5 && vUv.y < 0.46 && vUv.y > 0.10) {
    float floorMask = smoothstep(0.46, 0.24, vUv.y) * smoothstep(0.10, 0.17, vUv.y);
    float depthT = clamp((0.46 - vUv.y) / 0.36, 0.0, 1.0);
    float wet = floorMask * mix(0.28, 0.85, puddle) * (1.0 - rough * 0.55);
    float mirrorY = clamp(0.92 - vUv.y, 0.02, 0.98);
    float steps = max(4.0, min(16.0, uRTSteps));
    vec3 acc = vec3(0.0);
    float wSum = 0.0;
    float ripX = (pbr.r - 0.5) * 0.008 * (1.0 - rough);
    for (int i = 0; i < 16; i++) {
      if (float(i) >= steps) break;
      float t = float(i) / max(1.0, steps - 1.0);
      vec2 suv = vec2(clamp(vUv.x + ripX, 0.002, 0.998), clamp(mix(mirrorY, 0.50, t * 0.42), 0.002, 0.998));
      vec3 s = texture(tSrc, suv).rgb;
      float brightBoost = 1.0 + smoothstep(0.35, 0.85, luma(s)) * 1.4;
      float w = exp(-t * 1.85) * brightBoost;
      acc += s * w;
      wSum += w;
    }
    vec3 refl = acc / max(0.001, wSum);
    float fresnel = 0.16 + 0.84 * pow(1.0 - depthT, 2.2);
    col = mix(col, mix(col, refl * 1.18, 0.62), wet * fresnel * 0.64);
  }

  // Atmospheric Scattering (Rayleigh + Mie horizon haze, map-aware)
  float horizBand = exp(-abs(vUv.y - 0.56) * 5.2);
  vec2 sunPos = vec2(0.72, 0.78);
  float sunD = length((vUv - sunPos) * vec2(1.1, 1.0));
  float mieGlow = exp(-sunD * 3.1) * 0.14;
  float rayleighTop = smoothstep(0.42, 0.98, vUv.y) * 0.08;
  col += (uAtmoHorizon * horizBand * 0.14 + uAtmoZenith * rayleighTop + uAtmoMie * mieGlow) * (1.0 - smoothstep(0.55, 0.95, lC) * 0.5) * uiFree;

  // Dual-pass Neon / Plasma Bloom
  col += texture(tBloom, vUv).rgb * uBloomStr;

  // 3-Way Lift / Gamma / Gain Color Grading
  col = max(vec3(0.0), col + uLift * 0.45 * (1.0 - col));
  col = pow(max(vec3(0.0001), col), vec3(1.0) / max(vec3(0.25), uGamma));
  col *= uGain;
  float gLum = luma(col);
  col = mix(vec3(gLum), col, uSat);
  col = max(vec3(0.0), (col - 0.5) * uContrast + 0.5);

  // Subtle arena focus vignette
  float rad = length(vUv - vec2(0.5, 0.52));
  col *= (1.0 - smoothstep(0.58, 1.06, rad) * 0.16);

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const PARTICLE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aSeed; // x, y, speed, size
uniform float uTime;
uniform float uDpr;
out float vAlpha;
void main() {
  float x = fract(aSeed.x + sin(uTime * 0.35 + aSeed.y * 6.2831) * 0.03 + uTime * aSeed.z * 0.015);
  float y = fract(aSeed.y + uTime * aSeed.z * 0.045);
  vec2 clip = vec2(x, y) * 2.0 - 1.0;
  gl_Position = vec4(clip, 0.0, 1.0);
  gl_PointSize = aSeed.w * uDpr * (0.75 + 0.35 * sin(uTime * 2.4 + aSeed.x * 20.0));
  vAlpha = smoothstep(0.08, 0.24, y) * smoothstep(0.96, 0.78, y) * (0.40 + 0.28 * sin(uTime * 1.9 + aSeed.x * 13.0));
}`;

const PARTICLE_FS = `#version 300 es
precision highp float;
in float vAlpha;
out vec4 fragColor;
uniform vec3 uColor;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  float glow = pow(1.0 - d * 2.0, 2.2);
  fragColor = vec4(uColor * (1.2 + glow * 0.8), glow * vAlpha);
}`;

function initGFX() {
  const srcCanvas = document.getElementById('xonolite-canvas');
  if (!srcCanvas) return;

  const gfxCanvas = document.createElement('canvas');
  gfxCanvas.id = 'xonolite-gfx-canvas';
  Object.assign(gfxCanvas.style, {
    position: 'fixed',
    inset: '0',
    width: '100vw',
    height: '100dvh',
    pointerEvents: 'none',
    zIndex: '2',
    display: 'block',
  });
  srcCanvas.insertAdjacentElement('afterend', gfxCanvas);

  const gl = gfxCanvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
  });
  if (!gl) {
    gfxCanvas.remove();
    return;
  }

  const gpuInfo = detectGPU(gl);
  const quadProg = createProgram(gl, QUAD_VS, BRIGHT_FS);
  const blurProg = createProgram(gl, QUAD_VS, BLUR_FS);
  const compProg = createProgram(gl, QUAD_VS, COMP_FS);
  const partProg = createProgram(gl, PARTICLE_VS, PARTICLE_FS);

  // Fullscreen quad VAO
  const quadVAO = gl.createVertexArray();
  gl.bindVertexArray(quadVAO);
  const quadVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  // GPU particle system VAO
  const pCount = gpuInfo.tier === 'low' ? 180 : 340;
  const pSeeds = new Float32Array(pCount * 4);
  for (let i = 0; i < pCount; i++) {
    pSeeds[i * 4] = Math.random();
    pSeeds[i * 4 + 1] = Math.random();
    pSeeds[i * 4 + 2] = 0.25 + Math.random() * 0.95;
    pSeeds[i * 4 + 3] = 1.6 + Math.random() * 3.8;
  }
  const partVAO = gl.createVertexArray();
  gl.bindVertexArray(partVAO);
  const partVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, partVBO);
  gl.bufferData(gl.ARRAY_BUFFER, pSeeds, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // Source frame texture + procedural PBR map
  const srcTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, srcTex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const pbrTex = createProceduralPBRTexture(gl);

  let bloomRT1 = createRT(gl, 320, 180);
  let bloomRT2 = createRT(gl, 320, 180);

  // Cache uniform locations
  const uBrightSrc = gl.getUniformLocation(quadProg, 'tSrc');
  const uBrightThr = gl.getUniformLocation(quadProg, 'uThreshold');
  const uBlurSrc = gl.getUniformLocation(blurProg, 'tSrc');
  const uBlurDir = gl.getUniformLocation(blurProg, 'uDir');
  const U = {
    tSrc: gl.getUniformLocation(compProg, 'tSrc'),
    tBloom: gl.getUniformLocation(compProg, 'tBloom'),
    tPBR: gl.getUniformLocation(compProg, 'tPBR'),
    uTexel: gl.getUniformLocation(compProg, 'uTexel'),
    uTime: gl.getUniformLocation(compProg, 'uTime'),
    uRTEnabled: gl.getUniformLocation(compProg, 'uRTEnabled'),
    uRTSteps: gl.getUniformLocation(compProg, 'uRTSteps'),
    uBloomStr: gl.getUniformLocation(compProg, 'uBloomStr'),
    uLift: gl.getUniformLocation(compProg, 'uLift'),
    uGamma: gl.getUniformLocation(compProg, 'uGamma'),
    uGain: gl.getUniformLocation(compProg, 'uGain'),
    uSat: gl.getUniformLocation(compProg, 'uSat'),
    uContrast: gl.getUniformLocation(compProg, 'uContrast'),
    uAtmoZenith: gl.getUniformLocation(compProg, 'uAtmoZenith'),
    uAtmoHorizon: gl.getUniformLocation(compProg, 'uAtmoHorizon'),
    uAtmoMie: gl.getUniformLocation(compProg, 'uAtmoMie'),
  };
  const uPartTime = gl.getUniformLocation(partProg, 'uTime');
  const uPartDpr = gl.getUniformLocation(partProg, 'uDpr');
  const uPartColor = gl.getUniformLocation(partProg, 'uColor');

  let rtMode = 'auto';
  let lutIdx = 0;
  let lastW = 0, lastH = 0;

  const rtBtn = document.getElementById('gfx-rt-btn');
  const lutBtn = document.getElementById('gfx-lut-btn');
  const gpuPill = document.getElementById('gfx-gpu-pill');

  const isRTOn = () => (rtMode === 'on' ? true : (rtMode === 'off' ? false : gpuInfo.rtCapable));

  function syncControls() {
    const rtOn = isRTOn();
    const lut = LUT_PRESETS[lutIdx];
    if (gpuPill) {
      gpuPill.textContent = gpuInfo.shortName + (gpuInfo.hasWebGPU ? ' · WGPU' : '');
      gpuPill.classList.toggle('active', gpuInfo.rtCapable);
      gpuPill.title =
        `GPU: ${gpuInfo.rawRenderer}\nTier: ${gpuInfo.tier.toUpperCase()} | WebGPU: ${gpuInfo.hasWebGPU ? 'ano' : 'ne'}\n` +
        `WebGL2 RT-Hybrid (auto na Adreno 640+, Intel Arc, NVIDIA, AMD, Apple): odrazy podlahy arény + contact AO.`;
    }
    if (rtBtn) {
      rtBtn.textContent = rtMode === 'auto' ? `RT: ${rtOn ? 'ON' : 'AUTO'}` : `RT: ${rtMode.toUpperCase()}`;
      rtBtn.classList.toggle('active', rtOn);
    }
    if (lutBtn) lutBtn.textContent = `LUT: ${lut.label}`;
  }

  if (rtBtn) rtBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    rtMode = rtMode === 'auto' ? 'on' : (rtMode === 'on' ? 'off' : 'auto');
    syncControls();
  });
  if (lutBtn) lutBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    lutIdx = (lutIdx + 1) % LUT_PRESETS.length;
    syncControls();
  });
  syncControls();

  function getActiveMapIdx() {
    const st = window.__xonoliteStats;
    if (st && typeof st.mapIdx === 'number') return Math.max(0, Math.min(2, st.mapIdx | 0));
    return 0;
  }

  Object.defineProperty(window, '__XONOLITE_DEBUG', {
    get: () => ({
      gpuInfo: {
        shortName: gpuInfo.shortName,
        tier: gpuInfo.tier,
        rtCapable: gpuInfo.rtCapable,
        hasWebGPU: gpuInfo.hasWebGPU,
        isSoftware: gpuInfo.isSoftware,
      },
      rtMode,
      rtEnabled: isRTOn(),
      lut: LUT_PRESETS[lutIdx].id,
      mapIdx: getActiveMapIdx(),
      particles: pCount,
      canvasSize: [lastW, lastH],
    }),
  });

  function resizeIfNeeded() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const w = Math.max(32, Math.round(window.innerWidth * dpr));
    const h = Math.max(32, Math.round(window.innerHeight * dpr));
    if (w !== lastW || h !== lastH) {
      lastW = w; lastH = h;
      gfxCanvas.width = w; gfxCanvas.height = h;
      disposeRT(gl, bloomRT1);
      disposeRT(gl, bloomRT2);
      bloomRT1 = createRT(gl, w * 0.35, h * 0.35);
      bloomRT2 = createRT(gl, w * 0.35, h * 0.35);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (!srcCanvas.width || !srcCanvas.height) return;
    resizeIfNeeded();

    const tSec = now * 0.001;
    const mapIdx = getActiveMapIdx();
    const atmo = MAP_ATMO[mapIdx] || MAP_ATMO[0];
    const lut = LUT_PRESETS[lutIdx];

    // Upload live WASM WebGL2 canvas frame
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, srcCanvas);

    // 1) Bright-pass -> bloomRT1
    gl.bindVertexArray(quadVAO);
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomRT1.fbo);
    gl.viewport(0, 0, bloomRT1.w, bloomRT1.h);
    gl.useProgram(quadProg);
    gl.uniform1i(uBrightSrc, 0);
    gl.uniform1f(uBrightThr, 0.72);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 2) Separable Gaussian blur H & V
    gl.useProgram(blurProg);
    gl.uniform1i(uBlurSrc, 0);

    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomRT2.fbo);
    gl.bindTexture(gl.TEXTURE_2D, bloomRT1.tex);
    gl.uniform2f(uBlurDir, 1.4 / bloomRT1.w, 0.0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomRT1.fbo);
    gl.bindTexture(gl.TEXTURE_2D, bloomRT2.tex);
    gl.uniform2f(uBlurDir, 0.0, 1.4 / bloomRT1.h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 3) Final composite: PBR sheen + AO + RT-Hybrid + Atmospheric Scattering + Bloom + Grading
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, lastW, lastH);
    gl.useProgram(compProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform1i(U.tSrc, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bloomRT1.tex);
    gl.uniform1i(U.tBloom, 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, pbrTex);
    gl.uniform1i(U.tPBR, 2);

    gl.uniform2f(U.uTexel, 1.0 / lastW, 1.0 / lastH);
    gl.uniform1f(U.uTime, tSec);
    gl.uniform1f(U.uRTEnabled, isRTOn() ? 1.0 : 0.0);
    gl.uniform1f(U.uRTSteps, gpuInfo.rtSteps);
    gl.uniform1f(U.uBloomStr, lut.bloom);
    gl.uniform3fv(U.uLift, lut.lift);
    gl.uniform3fv(U.uGamma, lut.gamma);
    gl.uniform3fv(U.uGain, lut.gain);
    gl.uniform1f(U.uSat, lut.sat);
    gl.uniform1f(U.uContrast, lut.contrast);
    gl.uniform3fv(U.uAtmoZenith, atmo.zenith);
    gl.uniform3fv(U.uAtmoHorizon, atmo.horizon);
    gl.uniform3fv(U.uAtmoMie, atmo.mie);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 4) Additive GPU atmospheric energy particles
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.bindVertexArray(partVAO);
    gl.useProgram(partProg);
    gl.uniform1f(uPartTime, tSec);
    gl.uniform1f(uPartDpr, Math.min(window.devicePixelRatio || 1, 1.75));
    gl.uniform3fv(uPartColor, atmo.particle);
    gl.drawArrays(gl.POINTS, 0, pCount);
    gl.disable(gl.BLEND);
  }

  requestAnimationFrame(frame);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initGFX);
} else {
  initGFX();
}

window.XonoliteGFX = { LUT_PRESETS, detectGPU };
})();
