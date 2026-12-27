(function () {
'use strict';

// XONOLITE MEGA REWORK v4 — True In-Engine WebGL2 Cook-Torrance GGX PBR
// + Procedural Rayleigh/Mie Sky Dome + Ringed Gas Giant + RT-Hybrid Post
// Preserves xonolite.wasm, physics, 12 weapons, 8 bots, HUD icons, audio & UI

const LUT_PRESETS = [
  { id: 'arena',   label: 'ARENA',   lift: [0.000, 0.006, 0.012], gamma: [1.02, 1.01, 1.04], gain: [1.04, 1.03, 1.06], sat: 1.16, contrast: 1.07, bloom: 0.34 },
  { id: 'cyber',   label: 'CYBER',   lift: [0.006, 0.002, 0.018], gamma: [1.00, 1.02, 1.07], gain: [1.06, 1.03, 1.14], sat: 1.24, contrast: 1.10, bloom: 0.40 },
  { id: 'solar',   label: 'SOLAR',   lift: [0.014, 0.005, 0.000], gamma: [1.06, 1.01, 0.94], gain: [1.14, 1.03, 0.89], sat: 1.18, contrast: 1.08, bloom: 0.36 },
  { id: 'emerald', label: 'EMERALD', lift: [0.000, 0.012, 0.007], gamma: [0.95, 1.06, 1.01], gain: [0.93, 1.13, 1.04], sat: 1.20, contrast: 1.08, bloom: 0.38 },
];

const MAP_ATMO = [
  { zenith: [0.02, 0.14, 0.24], horizon: [0.10, 0.36, 0.44], mie: [0.22, 0.95, 0.92], particle: [0.30, 1.00, 0.84] },
  { zenith: [0.02, 0.14, 0.10], horizon: [0.08, 0.34, 0.20], mie: [0.46, 1.00, 0.44], particle: [0.48, 1.00, 0.42] },
  { zenith: [0.04, 0.06, 0.26], horizon: [0.16, 0.18, 0.56], mie: [0.58, 0.78, 1.00], particle: [0.62, 0.84, 1.00] },
];

function detectGPU(gl) {
  let rawRenderer = 'WebGL', vendor = '';
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      rawRenderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || rawRenderer);
      vendor = String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || '');
    } else { rawRenderer = String(gl.getParameter(gl.RENDERER) || rawRenderer); }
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
  if (isSoftware) { shortName = 'SW'; rtCapable = false; tier = 'low'; }
  else if (isNvidia) {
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
  return { rawRenderer, vendor, shortName, rtCapable, tier, hasWebGPU, isSoftware, rtSteps: tier === 'ultra' ? 16 : (tier === 'high' ? 12 : 8) };
}

let rtMode = 'auto', lutIdx = 0;
let activeGpuInfo = { shortName: 'GPU', tier: 'medium', rtCapable: false, hasWebGPU: false, isSoftware: false, rtSteps: 10, rawRenderer: '' };
let hookedPrograms = { world: 0, sky: 0, fx: 0 };
const isRTOn = () => (rtMode === 'on' ? true : (rtMode === 'off' ? false : Boolean(activeGpuInfo.rtCapable)));
const getMapIdx = () => { const st = window.__xonoliteStats; return (st && typeof st.mapIdx === 'number') ? Math.max(0, Math.min(2, st.mapIdx | 0)) : 0; };

const UPGRADED_FS_WORLD = `#version 300 es
precision highp float;
precision highp int;
in vec3 vWorldPos; in vec3 vNormal; in vec2 vUv; in vec3 vColor; in float vEmissive;
uniform sampler2D uTex; uniform vec3 uCamPos; uniform vec3 uAmbTop; uniform vec3 uAmbBot;
uniform vec3 uFogColor; uniform float uFogDensity; uniform int uLightCount;
uniform vec4 uLightPosRad[16]; uniform vec4 uLightCol[16];
uniform float uGfxTime; uniform float uGfxMap; uniform float uGfxRT;
out vec4 FragColor;

float hash21(vec2 p){ p=fract(p*vec2(234.34,435.345)); p+=dot(p,p+34.23); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y); }
float fbm3(vec2 p){ float v=0.0,a=0.5; for(int i=0;i<3;i++){ v+=a*vnoise(p); p*=2.07; a*=0.5; } return v; }

const float PI = 3.14159265;
float D_GGX(float NdH, float r){ float a=r*r, a2=a*a, d=(NdH*NdH*(a2-1.0)+1.0); return a2/max(0.0001, PI*d*d); }
float G_Schlick(float NdX, float k){ return NdX/max(0.0001, NdX*(1.0-k)+k); }
float G_Smith(float NdV, float NdL, float r){ float k=(r+1.0); k=(k*k)*0.125; return G_Schlick(NdV,k)*G_Schlick(NdL,k); }
vec3 F_Schlick(float cosT, vec3 F0){ return F0 + (1.0-F0)*pow(clamp(1.0-cosT,0.0,1.0),5.0); }

vec3 sampleArenaEnv(vec3 R, float mapId, float time){
  float y = R.y*0.5+0.5;
  vec3 zCol, hCol, accCol;
  if (mapId > 1.5) { zCol=vec3(0.05,0.07,0.28); hCol=vec3(0.24,0.18,0.56); accCol=vec3(0.32,0.90,1.00); }
  else if (mapId > 0.5) { zCol=vec3(0.04,0.16,0.12); hCol=vec3(0.14,0.34,0.22); accCol=vec3(1.00,0.78,0.18); }
  else { zCol=vec3(0.06,0.18,0.30); hCol=vec3(0.14,0.32,0.44); accCol=vec3(0.18,0.96,1.00); }
  vec3 env = mix(hCol*0.65, zCol*1.4, smoothstep(0.35,0.95,y));
  float strip = smoothstep(0.86,0.98,abs(sin(R.x*9.0)))*smoothstep(0.1,0.7,R.y);
  float crossStrip = smoothstep(0.88,0.99,abs(sin(R.z*7.0+time*0.2)))*smoothstep(0.15,0.8,R.y);
  env += accCol*(strip*0.60+crossStrip*0.42);
  env += accCol*exp(-abs(R.y)*9.0)*0.48;
  return env;
}

void main(){
  vec4 tex = texture(uTex, vUv);
  vec3 rawAlbedo = tex.rgb * vColor;
  vec3 Ng = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorldPos);
  float dist = length(uCamPos - vWorldPos);

  vec3 absN = abs(Ng);
  vec2 triUv = (absN.y > 0.6) ? vWorldPos.xz : ((absN.x > 0.6) ? vWorldPos.zy : vWorldPos.xy);
  float micro = fbm3(triUv * 1.1);
  float fine = vnoise(triUv * 6.0);
  vec2 cell = fract(triUv * 0.5);
  float seam = min(min(cell.x, 1.0 - cell.x), min(cell.y, 1.0 - cell.y));
  float groove = 1.0 - smoothstep(0.0, 0.04, seam);

  float texLum = dot(tex.rgb, vec3(0.2126, 0.7152, 0.0722));
  float txR = dot(texture(uTex, vUv + vec2(0.004, 0.0)).rgb, vec3(0.2126, 0.7152, 0.0722));
  float txU = dot(texture(uTex, vUv + vec2(0.0, 0.004)).rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 bump = vec3((txR - texLum)*3.0 + (micro-0.5)*0.09 + (fine-0.5)*0.025, (txU - texLum)*3.0 + (micro-0.5)*0.09 - (fine-0.5)*0.025, 0.0);
  vec3 up = (abs(Ng.y) > 0.92) ? vec3(0,0,1) : vec3(0,1,0);
  vec3 T = normalize(cross(up, Ng));
  vec3 B = cross(Ng, T);
  vec3 N = normalize(Ng + (T*bump.x + B*bump.y)*smoothstep(95.0,6.0,dist));

  float maxC = max(tex.r, max(tex.g, tex.b));
  float minC = min(tex.r, min(tex.g, tex.b));
  float sat = (maxC - minC) / max(0.001, maxC);
  bool isFloor = Ng.y > 0.65;
  bool isCeil = Ng.y < -0.65;
  float emissiveMask = clamp(vEmissive + smoothstep(0.55, 0.90, sat) * smoothstep(0.32, 0.75, maxC) * 0.56, 0.0, 1.25);

  float puddle = isFloor ? smoothstep(0.52, 0.78, fbm3(vWorldPos.xz * 0.14 + vec2(1.7, -3.1))) : 0.0;
  float metallic = clamp((isFloor ? 0.52 : (isCeil ? 0.42 : 0.58)) + (1.0 - sat)*0.20 - groove*0.24, 0.05, 0.90);
  float roughness = clamp(mix(0.42, 0.24, texLum) + micro*0.12 + groove*0.26 - puddle*(uGfxRT > 0.5 ? 0.26 : 0.12), 0.10, 0.88);

  float ao = mix(1.0, 0.64, groove*0.65) * mix(0.88, 1.0, smoothstep(0.04, 0.42, texLum));
  vec3 albedo = mix(rawAlbedo, rawAlbedo * rawAlbedo * 1.45, 0.30) * mix(0.94, 1.05, fine);
  vec3 F0 = mix(vec3(0.04), albedo, metallic);

  float hemi = N.y * 0.5 + 0.5;
  vec3 lit = albedo * (1.0 - metallic*0.42) * mix(uAmbBot, uAmbTop, hemi) * (0.95 * ao);

  vec3 keyDir = normalize(vec3(0.48, 0.82, 0.38));
  vec3 keyCol = (uGfxMap > 1.5) ? vec3(0.82, 0.90, 1.35) : ((uGfxMap > 0.5) ? vec3(1.15, 1.08, 0.82) : vec3(0.95, 1.05, 1.25));
  float NdV = max(dot(N, V), 0.001);
  float NdL = max(dot(N, keyDir), 0.0);
  if (NdL > 0.0) {
    vec3 H = normalize(V + keyDir);
    vec3 F = F_Schlick(max(dot(V, H), 0.0), F0);
    vec3 spec = (D_GGX(max(dot(N,H),0.0), roughness) * G_Smith(NdV, NdL, roughness) * F) / max(0.001, 4.0*NdV*NdL);
    lit += ((vec3(1.0)-F)*(1.0-metallic)*albedo*0.52 + spec*0.68) * keyCol * NdL;
  }

  for (int i = 0; i < 16; ++i) {
    if (i >= uLightCount) break;
    vec3 lp = uLightPosRad[i].xyz;
    float rad = max(uLightPosRad[i].w, 0.15);
    vec3 L = lp - vWorldPos;
    float d = length(L);
    if (d < rad) {
      vec3 ld = L / max(d, 0.001);
      float att = pow(1.0 - (d / rad), 1.85);
      float lNdL = max(dot(N, ld), 0.0);
      vec3 H = normalize(V + ld);
      vec3 F = F_Schlick(max(dot(V, H), 0.0), F0);
      vec3 spec = (D_GGX(max(dot(N,H),0.0), roughness) * G_Smith(NdV, max(lNdL,0.001), roughness) * F) / max(0.001, 4.0*NdV*max(lNdL,0.001));
      lit += ((vec3(1.0)-F)*(1.0-metallic*0.5)*albedo*(lNdL*0.92+0.14) + spec*0.90) * uLightCol[i].rgb * (att * 1.75);
    }
  }

  vec3 R = reflect(-V, N);
  vec3 env = sampleArenaEnv(R, uGfxMap, uGfxTime);
  vec3 Fenv = F_Schlick(NdV, F0);
  float envStr = mix(0.24, 0.76, (1.0 - roughness)) * (isFloor ? (uGfxRT > 0.5 ? 1.12 : 0.72) : 0.55);
  lit += env * Fenv * envStr * ao;

  float rim = pow(1.0 - NdV, 3.6);
  vec3 rimCol = (uGfxMap > 1.5) ? vec3(0.32,0.72,1.0) : ((uGfxMap > 0.5) ? vec3(0.28,1.0,0.52) : vec3(0.18,0.92,1.0));
  lit += rimCol * rim * (0.15 + 0.22*(1.0-roughness));

  float pulse = 0.88 + 0.16*sin(uGfxTime*3.8 + vWorldPos.x*0.4 + vWorldPos.z*0.4);
  float scan = smoothstep(0.92, 1.0, sin(vWorldPos.y*4.5 - uGfxTime*4.2));
  lit += albedo * (emissiveMask * (1.05*pulse + scan*0.24));

  float fog = 1.0 - exp(-dist * uFogDensity * 0.92);
  float mieSun = pow(max(0.0, dot(-V, keyDir)), 6.0);
  vec3 fogCol = uFogColor + rimCol * mieSun * 0.20;
  vec3 finalCol = mix(lit, fogCol, clamp(fog, 0.0, 0.88));
  finalCol = clamp((finalCol*(2.51*finalCol+0.03))/(finalCol*(2.43*finalCol+0.59)+0.14), 0.0, 1.0);
  FragColor = vec4(finalCol, tex.a);
}
`;

const UPGRADED_FS_SKY = `#version 300 es
precision highp float;
precision highp int;
in vec3 vDir; uniform sampler2D uTex; uniform float uGfxTime; uniform float uGfxMap;
out vec4 FragColor;

float hash31(vec3 p){ p=fract(p*0.1031); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
float hash21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float v=0.0,a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.04; a*=0.5; } return v; }

void main(){
  vec3 d = normalize(vDir);
  float elev = clamp(d.y, -1.0, 1.0);
  vec2 sph = vec2(atan(d.z, d.x), asin(clamp(d.y, -0.999, 0.999)));
  vec3 sky = vec3(0.0);

  if (uGfxMap > 1.5) {
    sky = mix(vec3(0.015,0.025,0.10), vec3(0.08,0.09,0.28), exp(-abs(elev)*2.8));
    vec2 nuv = sph * vec2(1.8, 2.4) + vec2(uGfxTime*0.008, 0.0);
    float n1 = fbm(nuv), n2 = fbm(nuv*1.9 + vec2(4.2,-1.3) + n1*0.8);
    sky += vec3(0.42,0.08,0.62)*smoothstep(0.42,0.88,n1*n2*1.65)*0.68;
    sky += vec3(0.05,0.52,0.88)*smoothstep(0.46,0.92,fbm(nuv*1.4-vec2(2.1,3.0)))*0.58;

    vec3 sunDir = normalize(vec3(0.55, 0.38, -0.74));
    float mu = max(0.0, dot(d, sunDir));
    sky += vec3(0.45,0.72,1.0)*pow(mu,16.0)*0.38;
    sky += vec3(1.0,0.96,0.88)*smoothstep(0.9990,0.9997,mu)*1.15;

    vec3 sc = floor(d*210.0);
    float st = hash31(sc);
    if (st > 0.991) {
      float twinkle = 0.65 + 0.35*sin(uGfxTime*3.2+st*900.0);
      vec3 sCol = mix(vec3(0.75,0.88,1.0), vec3(1.0,0.86,0.72), fract(st*17.3));
      sky += sCol*smoothstep(0.991,0.999,st)*1.5*twinkle;
    }

    vec3 pDir = normalize(vec3(-0.34, 0.24, -0.90));
    float pR = 0.20, pDot = dot(d, pDir);
    vec3 rel = d - pDir*pDot;
    float pDist = length(rel);
    if (pDot > 0.0 && pDist < pR) {
      float z = sqrt(max(0.0, pR*pR - pDist*pDist));
      vec3 pN = normalize(rel - pDir*z);
      float lit = max(0.0, dot(pN, sunDir));
      float band = fbm(vec2(pN.y*8.0, pN.x*2.0 + uGfxTime*0.01));
      vec3 pCol = mix(vec3(0.18,0.36,0.74), vec3(0.62,0.80,0.98), band);
      vec3 pAtmo = vec3(0.32,0.85,1.0)*pow(1.0-max(0.0,dot(pN,-pDir)),3.0)*0.65;
      sky = pCol*(0.28 + lit*1.10) + pAtmo;
    }
    vec3 pRight = normalize(cross(vec3(0,1,0), pDir));
    vec3 pUp = normalize(cross(pDir, pRight));
    vec2 ruv = vec2(dot(rel, pRight), dot(rel, pUp));
    float ct = cos(0.28), st_r = sin(0.28);
    ruv = vec2(ruv.x*ct - ruv.y*st_r, ruv.x*st_r + ruv.y*ct);
    float ringR = length(vec2(ruv.x, ruv.y*3.1));
    bool behindPlanet = ruv.y > 0.0;
    if (pDot > 0.0 && ringR > pR*1.22 && ringR < pR*2.25 && (!behindPlanet || pDist >= pR)) {
      float bands = 0.55 + 0.45*sin(ringR*155.0)*cos(ringR*62.0);
      float cassini = smoothstep(0.015, 0.032, abs(ringR - pR*1.72));
      float rAlpha = smoothstep(pR*1.22, pR*1.32, ringR)*smoothstep(pR*2.25, pR*2.02, ringR)*bands*cassini*0.72;
      vec3 rCol = mix(vec3(0.45,0.70,0.98), vec3(0.92,0.86,0.76), smoothstep(pR*1.22, pR*2.1, ringR));
      sky = mix(sky, rCol, rAlpha);
    }
  } else if (uGfxMap > 0.5) {
    sky = mix(vec3(0.02,0.10,0.08), vec3(0.08,0.28,0.16), exp(-abs(elev)*2.6));
    float aur = fbm(vec2(sph.x*3.0 + uGfxTime*0.05, elev*4.5));
    sky += vec3(0.18,0.95,0.48)*smoothstep(0.45,0.85,aur)*smoothstep(-0.1,0.35,elev)*0.58;
    sky += vec3(1.0,0.72,0.14)*exp(-abs(elev)*8.0)*0.26;
  } else {
    sky = mix(vec3(0.02,0.07,0.18), vec3(0.10,0.32,0.44), exp(-abs(elev)*2.5));
    vec3 sunDir = normalize(vec3(0.45, 0.28, -0.84));
    float mu = max(0.0, dot(d, sunDir));
    sky += vec3(0.16,0.88,0.96)*pow(mu,6.0)*0.45;
    sky += vec3(1.0,0.62,0.22)*exp(-abs(elev-0.04)*9.0)*(0.25+0.5*mu);
    float cl = fbm(sph*vec2(2.6,4.0)+vec2(uGfxTime*0.02,0.0));
    sky = mix(sky, vec3(0.18,0.44,0.58), smoothstep(0.48,0.82,cl)*smoothstep(0.0,0.25,elev)*0.52);
    float ringArc = exp(-abs(d.y - 0.38 - d.x*0.15)*42.0);
    sky += vec3(0.18,0.95,1.0)*ringArc*0.58;
  }

  vec2 tuv = vec2(sph.x/6.2831853+0.5, 0.5-sph.y/3.1415926);
  sky += texture(uTex, tuv).rgb * 0.14;
  FragColor = vec4(clamp(sky, 0.0, 1.0), 1.0);
}
`;

const UPGRADED_FS_FX = `#version 300 es
precision highp float;
precision highp int;
in vec4 vColor; out vec4 FragColor;
void main(){
  vec3 boosted = vColor.rgb * 1.14;
  FragColor = vec4(clamp(boosted, 0.0, 1.0), vColor.a * 0.86);
}
`;

const origGetContext = HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext = function (type, attrs) {
  if (this && this.id === 'xonolite-canvas' && (type === 'webgl2' || type === 'webgl')) {
    const merged = Object.assign({}, attrs || {}, { preserveDrawingBuffer: true });
    const gl = origGetContext.call(this, type, merged);
    if (gl && !gl.__xnReworkHooked) {
      gl.__xnReworkHooked = true;
      const shaderKind = new WeakMap(), progUniforms = new WeakMap(), attachedKinds = new WeakMap();
      const origShaderSource = gl.shaderSource.bind(gl);
      gl.shaderSource = function (sh, src) {
        if (typeof src === 'string') {
          if (src.includes('uLightPosRad') && src.includes('vEmissive')) { shaderKind.set(sh, 'world'); return origShaderSource(sh, UPGRADED_FS_WORLD); }
          if (src.includes('vDir') && src.includes('asin(clamp(d.y')) { shaderKind.set(sh, 'sky'); return origShaderSource(sh, UPGRADED_FS_SKY); }
          if (src.includes('in vec4 vColor;') && src.includes('FragColor = vColor;') && !src.includes('uTex')) { shaderKind.set(sh, 'fx'); return origShaderSource(sh, UPGRADED_FS_FX); }
        }
        return origShaderSource(sh, src);
      };
      const origAttachShader = gl.attachShader.bind(gl);
      gl.attachShader = function (prog, sh) { const k = shaderKind.get(sh); if (k) attachedKinds.set(prog, k); return origAttachShader(prog, sh); };
      const origLinkProgram = gl.linkProgram.bind(gl);
      gl.linkProgram = function (prog) {
        const res = origLinkProgram(prog), k = attachedKinds.get(prog);
        if (k) {
          hookedPrograms[k] = (hookedPrograms[k] || 0) + 1;
          progUniforms.set(prog, { uGfxTime: gl.getUniformLocation(prog, 'uGfxTime'), uGfxMap: gl.getUniformLocation(prog, 'uGfxMap'), uGfxRT: gl.getUniformLocation(prog, 'uGfxRT') });
        }
        return res;
      };
      const origUseProgram = gl.useProgram.bind(gl);
      gl.useProgram = function (prog) {
        const res = origUseProgram(prog);
        if (prog && progUniforms.has(prog)) {
          const u = progUniforms.get(prog);
          if (u.uGfxTime !== null) gl.uniform1f(u.uGfxTime, performance.now() * 0.001);
          if (u.uGfxMap !== null) gl.uniform1f(u.uGfxMap, getMapIdx());
          if (u.uGfxRT !== null) gl.uniform1f(u.uGfxRT, isRTOn() ? 1.0 : 0.0);
        }
        return res;
      };
    }
    return gl;
  }
  return origGetContext.call(this, type, attrs);
};

function compileShader(gl, type, src) {
  const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { const l = gl.getShaderInfoLog(sh); gl.deleteShader(sh); throw new Error('XonoliteGFX shader: ' + l); }
  return sh;
}
function createProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc), fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { const l = gl.getProgramInfoLog(p); gl.deleteProgram(p); throw new Error('XonoliteGFX link: ' + l); }
  gl.deleteShader(vs); gl.deleteShader(fs); return p;
}
function createRT(gl, w, h) {
  const tw = Math.max(16, Math.round(w)), th = Math.max(16, Math.round(h));
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); return { fbo, tex, w: tw, h: th };
}
function disposeRT(gl, rt) { if (!rt) return; gl.deleteTexture(rt.tex); gl.deleteFramebuffer(rt.fbo); }

const QUAD_VS = `#version 300 es
precision highp float; layout(location=0) in vec2 aPos; out vec2 vUv;
void main(){ vUv=aPos*0.5+0.5; gl_Position=vec4(aPos,0,1); }`;

const BRIGHT_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 fragColor;
uniform sampler2D tSrc; uniform float uThreshold;
void main(){
  vec3 c=texture(tSrc,vUv).rgb;
  float peak=max(c.r,max(c.g,c.b)), lum=dot(c,vec3(0.2126,0.7152,0.0722));
  float soft=clamp((peak*0.68+lum*0.32-uThreshold)/0.25,0.0,1.0);
  fragColor=vec4(c*soft*soft*smoothstep(0.08,0.16,vUv.y),1.0);
}`;

const BLUR_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 fragColor;
uniform sampler2D tSrc; uniform vec2 uDir;
void main(){
  vec3 s=texture(tSrc,vUv).rgb*0.227027;
  s+=texture(tSrc,vUv+uDir*1.384615).rgb*0.316216; s+=texture(tSrc,vUv-uDir*1.384615).rgb*0.316216;
  s+=texture(tSrc,vUv+uDir*3.230769).rgb*0.070270; s+=texture(tSrc,vUv-uDir*3.230769).rgb*0.070270;
  fragColor=vec4(s,1.0);
}`;

const COMP_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 fragColor;
uniform sampler2D tSrc; uniform sampler2D tBloom;
uniform float uTime; uniform float uRTEnabled; uniform float uRTSteps;
uniform float uBloomStr; uniform vec3 uLift; uniform vec3 uGamma; uniform vec3 uGain;
uniform float uSat; uniform float uContrast;
float luma(vec3 c){ return dot(c,vec3(0.2126,0.7152,0.0722)); }
void main(){
  vec3 col=texture(tSrc,vUv).rgb;
  vec2 dir=vUv-vec2(0.5); float rad=length(dir);
  float ca=0.0009*smoothstep(0.35,0.96,rad);
  if(ca>0.0001){ col.r=mix(col.r,texture(tSrc,clamp(vUv+dir*ca,0.001,0.999)).r,0.55); col.b=mix(col.b,texture(tSrc,clamp(vUv-dir*ca,0.001,0.999)).b,0.55); }
  if(uRTEnabled>0.5 && vUv.y<0.46 && vUv.y>0.12){
    float floorMask=smoothstep(0.46,0.24,vUv.y)*smoothstep(0.12,0.19,vUv.y);
    float depthT=clamp((0.46-vUv.y)/0.34,0.0,1.0);
    float mirrorY=clamp(0.92-vUv.y,0.02,0.98);
    float wave=sin(vUv.x*38.0+cos(vUv.y*24.0-uTime*2.2))*0.0010;
    float steps=max(4.0,min(16.0,uRTSteps));
    vec3 acc=vec3(0.0); float wSum=0.0;
    for(int i=0;i<16;i++){
      if(float(i)>=steps) break;
      float t=float(i)/max(1.0,steps-1.0);
      vec3 s=texture(tSrc,vec2(clamp(vUv.x+wave,0.002,0.998),clamp(mix(mirrorY,0.50,t*0.40),0.002,0.998))).rgb;
      float w=exp(-t*1.9)*(1.0+smoothstep(0.35,0.85,luma(s))*1.6);
      acc+=s*w; wSum+=w;
    }
    vec3 refl=acc/max(0.001,wSum);
    float fresnel=0.14+0.86*pow(1.0-depthT,2.2);
    col=mix(col,col*0.86+refl*0.92,floorMask*fresnel*0.32);
  }
  col+=texture(tBloom,vUv).rgb*uBloomStr;
  col=max(vec3(0.0),col+uLift*0.45*(1.0-col));
  col=pow(max(vec3(0.0001),col),vec3(1.0)/max(vec3(0.25),uGamma));
  col*=uGain;
  float l=luma(col); col=mix(vec3(l),col,uSat);
  col=max(vec3(0.0),(col-0.5)*uContrast+0.5);
  col*=(1.0-smoothstep(0.60,1.08,rad)*0.15);
  fragColor=vec4(clamp(col,0.0,1.0),1.0);
}`;

const PARTICLE_VS = `#version 300 es
precision highp float; layout(location=0) in vec4 aSeed;
uniform float uTime; uniform float uDpr; out float vAlpha;
void main(){
  float x=fract(aSeed.x+sin(uTime*0.4+aSeed.y*6.2831)*0.04+uTime*aSeed.z*0.018);
  float y=fract(aSeed.y+uTime*aSeed.z*0.055);
  gl_Position=vec4(vec2(x,y)*2.0-1.0,0,1);
  gl_PointSize=aSeed.w*uDpr*(0.75+0.35*sin(uTime*2.8+aSeed.x*20.0));
  vAlpha=smoothstep(0.10,0.26,y)*smoothstep(0.95,0.78,y)*(0.42+0.28*sin(uTime*2.1+aSeed.x*13.0));
}`;
const PARTICLE_FS = `#version 300 es
precision highp float; in float vAlpha; out vec4 fragColor; uniform vec3 uColor;
void main(){ float d=length(gl_PointCoord-0.5); if(d>0.5) discard; float g=pow(1.0-d*2.0,2.0); fragColor=vec4(uColor*(1.25+g*0.85),g*vAlpha); }`;

function initPost() {
  const srcCanvas = document.getElementById('xonolite-canvas');
  if (!srcCanvas) return;
  const gfxCanvas = document.createElement('canvas');
  gfxCanvas.id = 'xonolite-gfx-canvas';
  Object.assign(gfxCanvas.style, { position: 'fixed', inset: '0', width: '100vw', height: '100dvh', pointerEvents: 'none', zIndex: '2', display: 'block' });
  srcCanvas.insertAdjacentElement('afterend', gfxCanvas);
  const gl = gfxCanvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) { gfxCanvas.remove(); return; }
  activeGpuInfo = detectGPU(gl);
  const brightProg = createProgram(gl, QUAD_VS, BRIGHT_FS);
  const blurProg = createProgram(gl, QUAD_VS, BLUR_FS);
  const compProg = createProgram(gl, QUAD_VS, COMP_FS);
  const partProg = createProgram(gl, PARTICLE_VS, PARTICLE_FS);

  const quadVAO = gl.createVertexArray(); gl.bindVertexArray(quadVAO);
  const quadVBO = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const pCount = activeGpuInfo.tier === 'low' ? 180 : 340;
  const pSeeds = new Float32Array(pCount * 4);
  for (let i = 0; i < pCount; i++) {
    pSeeds[i*4] = Math.random(); pSeeds[i*4+1] = Math.random();
    pSeeds[i*4+2] = 0.28 + Math.random()*1.05; pSeeds[i*4+3] = 1.5 + Math.random()*3.8;
  }
  const partVAO = gl.createVertexArray(); gl.bindVertexArray(partVAO);
  const partVBO = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, partVBO);
  gl.bufferData(gl.ARRAY_BUFFER, pSeeds, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const srcTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, srcTex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  let bloomRT1 = createRT(gl, 320, 180), bloomRT2 = createRT(gl, 320, 180);
  const uBrightSrc = gl.getUniformLocation(brightProg, 'tSrc'), uBrightThr = gl.getUniformLocation(brightProg, 'uThreshold');
  const uBlurSrc = gl.getUniformLocation(blurProg, 'tSrc'), uBlurDir = gl.getUniformLocation(blurProg, 'uDir');
  const U = {
    tSrc: gl.getUniformLocation(compProg, 'tSrc'), tBloom: gl.getUniformLocation(compProg, 'tBloom'),
    uTime: gl.getUniformLocation(compProg, 'uTime'), uRTEnabled: gl.getUniformLocation(compProg, 'uRTEnabled'),
    uRTSteps: gl.getUniformLocation(compProg, 'uRTSteps'), uBloomStr: gl.getUniformLocation(compProg, 'uBloomStr'),
    uLift: gl.getUniformLocation(compProg, 'uLift'), uGamma: gl.getUniformLocation(compProg, 'uGamma'),
    uGain: gl.getUniformLocation(compProg, 'uGain'), uSat: gl.getUniformLocation(compProg, 'uSat'),
    uContrast: gl.getUniformLocation(compProg, 'uContrast'),
  };
  const uPartTime = gl.getUniformLocation(partProg, 'uTime'), uPartDpr = gl.getUniformLocation(partProg, 'uDpr'), uPartColor = gl.getUniformLocation(partProg, 'uColor');
  const rtBtn = document.getElementById('gfx-rt-btn'), lutBtn = document.getElementById('gfx-lut-btn'), gpuPill = document.getElementById('gfx-gpu-pill');

  function syncControls() {
    const rtOn = isRTOn(), lut = LUT_PRESETS[lutIdx];
    if (gpuPill) {
      gpuPill.textContent = activeGpuInfo.shortName + (activeGpuInfo.hasWebGPU ? ' · WGPU' : '');
      gpuPill.classList.toggle('active', activeGpuInfo.rtCapable);
      gpuPill.title = `GPU: ${activeGpuInfo.rawRenderer}\nTier: ${activeGpuInfo.tier.toUpperCase()} | WebGPU: ${activeGpuInfo.hasWebGPU ? 'ano' : 'ne'}\nIn-Engine GGX PBR + Procedural Sky + RT-Hybrid (Adreno 640+, Intel Arc, NVIDIA, AMD, Apple).`;
    }
    if (rtBtn) { rtBtn.textContent = rtMode === 'auto' ? `RT: ${rtOn ? 'ON' : 'AUTO'}` : `RT: ${rtMode.toUpperCase()}`; rtBtn.classList.toggle('active', rtOn); }
    if (lutBtn) lutBtn.textContent = `LUT: ${lut.label}`;
  }
  if (rtBtn) rtBtn.addEventListener('click', (e) => { e.stopPropagation(); rtMode = rtMode === 'auto' ? 'on' : (rtMode === 'on' ? 'off' : 'auto'); syncControls(); });
  if (lutBtn) lutBtn.addEventListener('click', (e) => { e.stopPropagation(); lutIdx = (lutIdx + 1) % LUT_PRESETS.length; syncControls(); });
  syncControls();

  let lastW = 0, lastH = 0;
  Object.defineProperty(window, '__XONOLITE_DEBUG', {
    get: () => ({
      engineRework: 'v4-pbr-ggx-sky', hookedPrograms: Object.assign({}, hookedPrograms),
      gpuInfo: { shortName: activeGpuInfo.shortName, tier: activeGpuInfo.tier, rtCapable: activeGpuInfo.rtCapable, hasWebGPU: activeGpuInfo.hasWebGPU, isSoftware: activeGpuInfo.isSoftware },
      rtMode, rtEnabled: isRTOn(), lut: LUT_PRESETS[lutIdx].id, mapIdx: getMapIdx(), particles: pCount, canvasSize: [lastW, lastH],
    }),
  });
  function resizeIfNeeded() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const w = Math.max(32, Math.round(window.innerWidth * dpr)), h = Math.max(32, Math.round(window.innerHeight * dpr));
    if (w !== lastW || h !== lastH) {
      lastW = w; lastH = h; gfxCanvas.width = w; gfxCanvas.height = h;
      disposeRT(gl, bloomRT1); disposeRT(gl, bloomRT2);
      bloomRT1 = createRT(gl, w * 0.35, h * 0.35); bloomRT2 = createRT(gl, w * 0.35, h * 0.35);
    }
  }
  function frame(now) {
    requestAnimationFrame(frame);
    if (!srcCanvas.width || !srcCanvas.height) return;
    resizeIfNeeded();
    const tSec = now * 0.001, atmo = MAP_ATMO[getMapIdx()] || MAP_ATMO[0], lut = LUT_PRESETS[lutIdx];
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, srcCanvas);
    gl.bindVertexArray(quadVAO);
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomRT1.fbo); gl.viewport(0, 0, bloomRT1.w, bloomRT1.h);
    gl.useProgram(brightProg); gl.uniform1i(uBrightSrc, 0); gl.uniform1f(uBrightThr, 0.78);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.useProgram(blurProg); gl.uniform1i(uBlurSrc, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomRT2.fbo); gl.bindTexture(gl.TEXTURE_2D, bloomRT1.tex); gl.uniform2f(uBlurDir, 1.5/bloomRT1.w, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomRT1.fbo); gl.bindTexture(gl.TEXTURE_2D, bloomRT2.tex); gl.uniform2f(uBlurDir, 0, 1.5/bloomRT1.h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomRT2.fbo); gl.bindTexture(gl.TEXTURE_2D, bloomRT1.tex); gl.uniform2f(uBlurDir, 2.3/bloomRT1.w, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomRT1.fbo); gl.bindTexture(gl.TEXTURE_2D, bloomRT2.tex); gl.uniform2f(uBlurDir, 0, 2.3/bloomRT1.h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, lastW, lastH);
    gl.useProgram(compProg);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, srcTex); gl.uniform1i(U.tSrc, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, bloomRT1.tex); gl.uniform1i(U.tBloom, 1);
    gl.uniform1f(U.uTime, tSec); gl.uniform1f(U.uRTEnabled, isRTOn() ? 1.0 : 0.0); gl.uniform1f(U.uRTSteps, activeGpuInfo.rtSteps);
    gl.uniform1f(U.uBloomStr, lut.bloom); gl.uniform3fv(U.uLift, lut.lift); gl.uniform3fv(U.uGamma, lut.gamma);
    gl.uniform3fv(U.uGain, lut.gain); gl.uniform1f(U.uSat, lut.sat); gl.uniform1f(U.uContrast, lut.contrast);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.bindVertexArray(partVAO); gl.useProgram(partProg);
    gl.uniform1f(uPartTime, tSec); gl.uniform1f(uPartDpr, Math.min(window.devicePixelRatio || 1, 1.75)); gl.uniform3fv(uPartColor, atmo.particle);
    gl.drawArrays(gl.POINTS, 0, pCount); gl.disable(gl.BLEND);
  }
  requestAnimationFrame(frame);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initPost); else initPost();
window.XonoliteGFX = { LUT_PRESETS, detectGPU };
})();