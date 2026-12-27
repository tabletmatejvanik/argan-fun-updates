(function () {
'use strict';
const LUT_PRESETS = [
{
id: 'clean',
label: 'CLEAN',
lift: [0.008, 0.010, 0.014],
gamma: [1.01, 1.02, 1.03],
gain: [1.01, 1.01, 1.02],
sat: 1.06,
contrast: 1.02,
skyZenith: [0.16, 0.56, 0.96],
skyHorizon: [0.64, 0.88, 1.00],
sunColor: [1.00, 0.97, 0.86],
},
{
id: 'golden',
label: 'GOLDEN',
lift: [0.014, 0.008, 0.000],
gamma: [1.06, 1.01, 0.92],
gain: [1.09, 1.00, 0.86],
sat: 1.12,
contrast: 1.03,
skyZenith: [0.22, 0.46, 0.82],
skyHorizon: [1.00, 0.78, 0.50],
sunColor: [1.00, 0.85, 0.50],
},
{
id: 'morning',
label: 'MORNING',
lift: [0.004, 0.010, 0.016],
gamma: [0.99, 1.03, 1.06],
gain: [0.96, 1.03, 1.07],
sat: 1.05,
contrast: 1.02,
skyZenith: [0.14, 0.58, 0.90],
skyHorizon: [0.74, 0.95, 0.99],
sunColor: [0.98, 0.99, 0.93],
},
{
id: 'sunset',
label: 'SUNSET',
lift: [0.018, 0.006, 0.020],
gamma: [1.07, 0.96, 1.01],
gain: [1.10, 0.93, 1.05],
sat: 1.14,
contrast: 1.04,
skyZenith: [0.17, 0.24, 0.58],
skyHorizon: [1.00, 0.55, 0.46],
sunColor: [1.00, 0.68, 0.38],
},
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
const maxAniso = (() => {
try {
const ext = gl.getExtension('EXT_texture_filter_anisotropic');
return ext ? Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4) : 1;
} catch (_) { return 1; }
})();
return {
rawRenderer, vendor, shortName, rtCapable, tier, hasWebGPU, isSoftware, maxAniso,
rtSteps: tier === 'ultra' ? 14 : (tier === 'high' ? 10 : 6),
};
}
function hash2(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123; return s - Math.floor(s); }
function smoothNoise(x, y) {
const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
return hash2(ix, iy) + (hash2(ix + 1, iy) - hash2(ix, iy)) * ux + (hash2(ix, iy + 1) - hash2(ix, iy)) * uy +
(hash2(ix, iy) - hash2(ix + 1, iy) - hash2(ix, iy + 1) + hash2(ix + 1, iy + 1)) * ux * uy;
}
function fbm(x, y, oct = 3) {
let v = 0, a = 0.5, f = 1;
for (let i = 0; i < oct; i++) { v += a * smoothNoise(x * f, y * f); f *= 2.02; a *= 0.5; }
return v;
}
function createDampRoughnessMap(aniso) {
const size = 256, c = document.createElement('canvas'); c.width = c.height = size;
const ctx = c.getContext('2d'), img = ctx.createImageData(size, size), d = img.data;
for (let y = 0; y < size; y++) {
for (let x = 0; x < size; x++) {
const u = x / size, v = y / size;
const n = fbm(u * 8, v * 8, 3);
const damp = fbm(u * 4 + 1.3, v * 4 + 4.1, 3);
const pMix = damp > 0.63 ? Math.min(1, (damp - 0.63) * 7.5) : 0;
const rv = Math.round(((0.72 + n * 0.22) * (1 - pMix) + 0.18 * pMix) * 255);
const i = (y * size + x) * 4;
d[i] = d[i + 1] = d[i + 2] = rv; d[i + 3] = 255;
}
}
ctx.putImageData(img, 0, 0);
const t = new THREE.CanvasTexture(c);
t.wrapS = t.wrapT = THREE.RepeatWrapping;
t.repeat.set(2, 6); t.anisotropy = aniso;
return t;
}
function createSkylineFacadeMap(aniso, warm) {
const w = 128, h = 256, c = document.createElement('canvas'); c.width = w; c.height = h;
const ctx = c.getContext('2d');
const grad = ctx.createLinearGradient(0, 0, 0, h);
if (warm) { grad.addColorStop(0, '#9cb6d4'); grad.addColorStop(1, '#7c9aba'); }
else { grad.addColorStop(0, '#88aad0'); grad.addColorStop(1, '#688cb4'); }
ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
for (let y = 8; y < h - 8; y += 12) {
for (let x = 6; x < w - 6; x += 14) {
const lit = hash2(x * 0.13, y * 0.17) > 0.42;
ctx.fillStyle = lit ? 'rgba(222, 240, 255, 0.48)' : 'rgba(66, 94, 128, 0.30)';
ctx.fillRect(x, y, 9, 6);
}
}
const t = new THREE.CanvasTexture(c);
t.encoding = THREE.sRGBEncoding;
t.wrapS = t.wrapT = THREE.RepeatWrapping;
t.anisotropy = aniso;
return t;
}
function buildDaylightEnvMap(renderer) {
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
envScene.background = new THREE.Color(0x88cef8);
[
{ pos: [0, 14, 0], scale: [30, 1, 30], color: 0xe6f8ff, intensity: 1.45 },
{ pos: [14, 10, -14], scale: [10, 10, 1], color: 0xfff6dc, intensity: 2.2 },
{ pos: [0, -10, 0], scale: [30, 1, 30], color: 0x6b7488, intensity: 1.05 },
{ pos: [-14, 4, 0], scale: [1, 8, 26], color: 0xc2e2fa, intensity: 1.3 },
{ pos: [14, 4, 0], scale: [1, 8, 26], color: 0xffe8c8, intensity: 1.25 },
].forEach(p => {
const m = new THREE.Mesh(
new THREE.BoxGeometry(p.scale[0], p.scale[1], p.scale[2]),
new THREE.MeshBasicMaterial({ color: new THREE.Color(p.color).multiplyScalar(p.intensity) })
);
m.position.set(p.pos[0], p.pos[1], p.pos[2]);
envScene.add(m);
});
const rt = pmrem.fromScene(envScene, 0.036);
pmrem.dispose();
return rt.texture;
}
function createDaylightAtmosphereDome() {
const uniforms = {
uTime: { value: 0 },
uSunDir: { value: new THREE.Vector3(0.42, 0.44, -0.79).normalize() },
uZenith: { value: new THREE.Color(...LUT_PRESETS[0].skyZenith) },
uHorizon: { value: new THREE.Color(...LUT_PRESETS[0].skyHorizon) },
uSunColor: { value: new THREE.Color(...LUT_PRESETS[0].sunColor) },
uBgTint: { value: new THREE.Color(0x4cc4ff) },
};
const mat = new THREE.ShaderMaterial({
uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
fragmentShader: `
varying vec3 vDir;
uniform float uTime; uniform vec3 uSunDir;
uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunColor; uniform vec3 uBgTint;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453123); }
float noise(vec2 p){
vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x),f.y);
}
float fbm(vec2 p){ float v=0.0,a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.04; a*=0.5; } return v; }
void main(){
vec3 d = normalize(vDir);
float elev = max(0.0, d.y);
float bgLum = dot(uBgTint, vec3(0.2126, 0.7152, 0.0722));
float dayAmt = smoothstep(0.08, 0.55, bgLum);
vec3 nightZ = vec3(0.07, 0.11, 0.30);
vec3 nightH = vec3(0.24, 0.28, 0.54);
vec3 zen = mix(nightZ, uZenith, dayAmt);
vec3 hor = mix(nightH, uHorizon, dayAmt);
vec3 sky = mix(zen, hor, exp(-elev * 2.8));
float mu = max(0.0, dot(d, normalize(uSunDir)));
float g = 0.74;
float mieRaw = (1.0 - g*g) / pow(max(0.18, 1.0 + g*g - 2.0*g*mu), 1.5);
float mie = min(1.8, mieRaw);
sky = mix(sky, uSunColor, clamp(mie * (0.06 + 0.05 * dayAmt) * pow(mu, 1.6), 0.0, 0.42));
float sunAng = acos(clamp(mu, -1.0, 1.0));
if (sunAng < 0.055 && d.y > 0.03) {
sky = mix(sky, min(uSunColor * 1.02, vec3(1.0)), smoothstep(0.055, 0.036, sunAng) * 0.85);
}
if (d.y > 0.03) {
vec2 cuv = d.xz / (d.y + 0.24) * 0.52 + vec2(uTime * 0.007, uTime * 0.022);
float cl = fbm(cuv * 2.0);
float clEdge = fbm(cuv * 2.0 + vec2(0.08, 0.06));
float cMask = smoothstep(0.45, 0.73, cl) * smoothstep(0.03, 0.18, d.y) * smoothstep(0.92, 0.32, d.y);
float shade = clamp(0.75 + (cl - clEdge) * 1.6, 0.62, 1.0);
vec3 cBase = mix(vec3(0.44, 0.52, 0.74), vec3(0.84, 0.92, 0.99), dayAmt);
vec3 cTop = mix(vec3(0.62, 0.68, 0.86), vec3(1.0, 0.99, 0.97), dayAmt);
vec3 cCol = mix(cBase, cTop, shade);
sky = mix(sky, cCol, cMask * (0.50 + 0.28 * dayAmt));
}
gl_FragColor = vec4(clamp(sky, 0.0, 1.0), 1.0);
}`,
});
const mesh = new THREE.Mesh(new THREE.SphereGeometry(280, 28, 18), mat);
mesh.frustumCulled = false;
return { mesh, uniforms };
}
function createSunlitMotes(count = 420) {
const geo = new THREE.BufferGeometry();
const seeds = new Float32Array(count * 3);
for (let i = 0; i < count; i++) {
seeds[i * 3] = (Math.random() - 0.5) * 26.0;
seeds[i * 3 + 1] = 0.6 + Math.random() * 14.0;
seeds[i * 3 + 2] = Math.random() * 75.0;
}
geo.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
const uniforms = { uTime: { value: 0 }, uPixelRatio: { value: 1 } };
const mat = new THREE.ShaderMaterial({
uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
vertexShader: `
varying float vAlpha; uniform float uTime; uniform float uPixelRatio;
void main(){
vec3 p = position;
p.z = -mod(p.z - uTime * 9.0, 75.0) + 10.0;
p.y += sin(uTime * 1.1 + position.x) * 0.45;
p.x += cos(uTime * 0.7 + position.z) * 0.35;
vec4 mv = modelViewMatrix * vec4(p, 1.0);
float dist = max(1.0, -mv.z);
gl_PointSize = clamp((12.0 * uPixelRatio) / dist, 1.1, 5.2);
vAlpha = smoothstep(65.0, 10.0, dist) * 0.30;
gl_Position = projectionMatrix * mv;
}`,
fragmentShader: `
varying float vAlpha;
void main(){
float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard;
gl_FragColor = vec4(1.0, 0.96, 0.84, pow(1.0 - d * 2.0, 2.0) * vAlpha);
}`,
});
const points = new THREE.Points(geo, mat);
points.frustumCulled = false;
return { points, uniforms };
}
function createGPUBurstPool(maxCount = 260) {
const geo = new THREE.BufferGeometry();
const origin = new Float32Array(maxCount * 3), vel = new Float32Array(maxCount * 3), col = new Float32Array(maxCount * 3);
const birth = new Float32Array(maxCount).fill(-100), life = new Float32Array(maxCount).fill(0.45);
const aO = new THREE.BufferAttribute(origin, 3), aV = new THREE.BufferAttribute(vel, 3), aC = new THREE.BufferAttribute(col, 3);
const aB = new THREE.BufferAttribute(birth, 1), aL = new THREE.BufferAttribute(life, 1);
geo.setAttribute('position', aO); geo.setAttribute('aVel', aV); geo.setAttribute('aColor', aC);
geo.setAttribute('aBirth', aB); geo.setAttribute('aLife', aL);
const uniforms = { uTime: { value: 0 }, uPixelRatio: { value: 1 } };
const mat = new THREE.ShaderMaterial({
uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
vertexShader: `
attribute vec3 aVel; attribute vec3 aColor; attribute float aBirth; attribute float aLife;
varying vec3 vColor; varying float vAlpha; uniform float uTime; uniform float uPixelRatio;
void main(){
float age = uTime - aBirth;
if (age < 0.0 || age > aLife) { gl_Position = vec4(2.0,2.0,2.0,1.0); gl_PointSize = 0.0; vAlpha = 0.0; vColor = aColor; return; }
float t = age / aLife;
vec3 p = position + aVel * age + vec3(0.0, -7.5 * age * age, 0.0);
vec4 mv = modelViewMatrix * vec4(p, 1.0);
gl_PointSize = clamp((26.0 * (1.0 - t * 0.6) * uPixelRatio) / max(1.0, -mv.z), 1.5, 14.0);
vColor = aColor * 1.3; vAlpha = (1.0 - t) * (1.0 - t);
gl_Position = projectionMatrix * mv;
}`,
fragmentShader: `
varying vec3 vColor; varying float vAlpha;
void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vColor, pow(1.0 - d * 2.0, 1.8) * vAlpha); }`,
});
const points = new THREE.Points(geo, mat); points.frustumCulled = false;
let cursor = 0;
function spawn(x, y, z, hexCol, count = 4) {
const c = new THREE.Color(hexCol), now = uniforms.uTime.value;
for (let i = 0; i < count; i++) {
const idx = cursor; cursor = (cursor + 1) % maxCount;
origin[idx * 3] = x; origin[idx * 3 + 1] = y; origin[idx * 3 + 2] = z;
vel[idx * 3] = (Math.random() - 0.5) * 6.5;
vel[idx * 3 + 1] = 1.5 + Math.random() * 5.0;
vel[idx * 3 + 2] = (Math.random() - 0.5) * 6.5;
col[idx * 3] = c.r; col[idx * 3 + 1] = c.g; col[idx * 3 + 2] = c.b;
birth[idx] = now; life[idx] = 0.32 + Math.random() * 0.25;
}
aO.needsUpdate = aV.needsUpdate = aC.needsUpdate = aB.needsUpdate = aL.needsUpdate = true;
}
return { points, uniforms, spawn };
}
function upgradeMaterialsAndSkyline(scene, aniso) {
const dampMap = createDampRoughnessMap(aniso);
const facadeA = createSkylineFacadeMap(aniso, false);
const facadeB = createSkylineFacadeMap(aniso, true);
const seenMats = new Set();
let railsUpgraded = 0, ballastUpgraded = 0;
scene.traverse(obj => {
if (!obj.isMesh || !obj.material) return;
const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
for (const m of mats) {
if (!m || seenMats.has(m) || !m.isMeshStandardMaterial) continue;
seenMats.add(m);
if (m.metalness >= 0.65 && m.roughness <= 0.45) {
m.metalness = Math.min(0.94, m.metalness + 0.10);
m.roughness = Math.max(0.16, m.roughness * 0.76);
m.envMapIntensity = 1.2;
railsUpgraded++;
} else if (m.map && obj.geometry && obj.geometry.type === 'PlaneGeometry') {
if (!m.roughnessMap) {
m.roughnessMap = dampMap;
m.envMapIntensity = 0.80;
m.needsUpdate = true;
ballastUpgraded++;
}
}
}
});
const skyline = new THREE.Group();
const towerMat = new THREE.MeshStandardMaterial({ map: facadeA, roughness: 0.68, metalness: 0.18, envMapIntensity: 0.75 });
const glassMat = new THREE.MeshStandardMaterial({ map: facadeB, roughness: 0.30, metalness: 0.55, envMapIntensity: 1.05 });
const capMat = new THREE.MeshStandardMaterial({ color: 0x6f90b4, roughness: 0.72, metalness: 0.20 });
const specs = [
[-64, 34, 20, -184], [-46, 46, 17, -190], [-30, 32, 15, -196], [-18, 22, 13, -200],
[18, 24, 14, -200], [32, 38, 16, -194], [48, 50, 18, -188], [66, 36, 22, -182],
];
specs.forEach(([x, h, w, z], idx) => {
const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 14), idx % 2 === 0 ? towerMat : glassMat);
m.position.set(x, h * 0.5 - 4, z);
skyline.add(m);
if (h >= 34) {
const cap = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 4.5, 10), capMat);
cap.position.set(x, h - 1.8, z);
skyline.add(cap);
if (idx === 1 || idx === 6) {
const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.35, 9, 6), capMat);
spire.position.set(x, h + 4.8, z);
skyline.add(spire);
}
}
});
scene.add(skyline);
return { skyline, skylineCount: specs.length, railsUpgraded, ballastUpgraded };
}
function createPostPipeline(renderer, width, height, gpuInfo) {
const makeRT = (w, h) => new THREE.WebGLRenderTarget(
Math.max(16, Math.round(w)), Math.max(16, Math.round(h)),
{ minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, depthBuffer: true, stencilBuffer: false }
);
let sceneRT = makeRT(width, height), bloomRT1 = makeRT(width * 0.35, height * 0.35), bloomRT2 = makeRT(width * 0.35, height * 0.35);
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadGeo = new THREE.PlaneGeometry(2, 2);
const brightScene = new THREE.Scene();
const brightMat = new THREE.ShaderMaterial({
uniforms: { tScene: { value: sceneRT.texture }, uThreshold: { value: 0.90 } },
vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
fragmentShader: `
varying vec2 vUv; uniform sampler2D tScene; uniform float uThreshold;
void main(){
vec3 c = texture2D(tScene, vUv).rgb;
float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
float soft = clamp((lum - uThreshold) / 0.22, 0.0, 1.0);
gl_FragColor = vec4(c * soft * soft, 1.0);
}`,
depthTest: false, depthWrite: false,
});
brightScene.add(new THREE.Mesh(quadGeo, brightMat));
const blurScene = new THREE.Scene();
const blurMat = new THREE.ShaderMaterial({
uniforms: { tInput: { value: bloomRT1.texture }, uDir: { value: new THREE.Vector2(1 / Math.max(1, bloomRT1.width), 0) } },
vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
fragmentShader: `
varying vec2 vUv; uniform sampler2D tInput; uniform vec2 uDir;
void main(){
vec3 s = texture2D(tInput, vUv).rgb * 0.227027;
s += texture2D(tInput, vUv + uDir * 1.384615).rgb * 0.316216;
s += texture2D(tInput, vUv - uDir * 1.384615).rgb * 0.316216;
s += texture2D(tInput, vUv + uDir * 3.230769).rgb * 0.070270;
s += texture2D(tInput, vUv - uDir * 3.230769).rgb * 0.070270;
gl_FragColor = vec4(s, 1.0);
}`,
depthTest: false, depthWrite: false,
});
blurScene.add(new THREE.Mesh(quadGeo, blurMat));
const compScene = new THREE.Scene();
const compUniforms = {
tScene: { value: sceneRT.texture }, tBloom: { value: bloomRT1.texture },
uTime: { value: 0 }, uSpeed: { value: 0 }, uLatVel: { value: 0 },
uMotionBlur: { value: 1.0 }, uRTEnabled: { value: gpuInfo.rtCapable ? 1.0 : 0.0 },
uRTSteps: { value: gpuInfo.rtSteps || 10 },
uLift: { value: new THREE.Vector3(...LUT_PRESETS[0].lift) },
uGamma: { value: new THREE.Vector3(...LUT_PRESETS[0].gamma) },
uGain: { value: new THREE.Vector3(...LUT_PRESETS[0].gain) },
uSat: { value: LUT_PRESETS[0].sat }, uContrast: { value: LUT_PRESETS[0].contrast },
};
const compMat = new THREE.ShaderMaterial({
uniforms: compUniforms,
vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
fragmentShader: `
varying vec2 vUv;
uniform sampler2D tScene; uniform sampler2D tBloom;
uniform float uTime; uniform float uSpeed; uniform float uLatVel;
uniform float uMotionBlur; uniform float uRTEnabled; uniform float uRTSteps;
uniform vec3 uLift; uniform vec3 uGamma; uniform vec3 uGain;
uniform float uSat; uniform float uContrast;
vec3 traceTrackRT(vec2 uv, vec3 baseCol){
if (uv.y > 0.44) return baseCol;
float trackMask = smoothstep(0.44, 0.20, uv.y);
float depthT = clamp((0.44 - uv.y) / 0.44, 0.0, 1.0);
float halfW = mix(0.10, 0.42, depthT);
float span = smoothstep(halfW + 0.02, halfW - 0.05, abs(uv.x - 0.5));
float damp = sin(uv.x * 24.0 + cos(uv.y * 18.0 - uTime * 3.2)) * 0.5 + 0.5;
float wet = trackMask * span * mix(0.16, 0.58, damp);
if (wet < 0.01) return baseCol;
float mirrorY = clamp(0.88 - uv.y, 0.02, 0.98);
float steps = max(4.0, min(14.0, uRTSteps));
vec3 acc = vec3(0.0); float wSum = 0.0;
for (int i = 0; i < 14; i++) {
if (float(i) >= steps) break;
float t = float(i) / max(1.0, steps - 1.0);
vec3 s = texture2D(tScene, vec2(uv.x, clamp(mix(mirrorY, 0.46, t * 0.35), 0.02, 0.98))).rgb;
float w = exp(-t * 2.1);
acc += s * w; wSum += w;
}
vec3 refl = acc / max(0.001, wSum);
float fresnel = 0.10 + 0.90 * pow(1.0 - depthT, 2.5);
vec3 outCol = mix(baseCol, mix(baseCol, refl, 0.38), wet * fresnel * 0.48);
float dRun = length((uv - vec2(0.5, 0.24)) * vec2(2.2, 4.2));
outCol *= mix(0.85, 1.0, smoothstep(0.02, 0.14, dRun));
return outCol;
}
void main(){
vec2 dir = vUv - vec2(0.5, 0.50);
float radial = length(dir);
float blurAmt = uMotionBlur * clamp((uSpeed * 0.0028) * smoothstep(0.32, 0.96, radial), 0.0, 0.007);
vec2 latBlur = vec2(uLatVel * 0.0028 * uMotionBlur, 0.0);
vec2 stepVec = dir * blurAmt + latBlur;
vec3 col = vec3(0.0);
if (uMotionBlur > 0.01 && (blurAmt > 0.0003 || abs(uLatVel) > 0.08)) {
for (int i = 0; i < 6; i++) {
float fi = (float(i) / 5.0) - 0.5;
col += texture2D(tScene, clamp(vUv + stepVec * fi * 2.0, 0.001, 0.999)).rgb;
}
col /= 6.0;
} else { col = texture2D(tScene, vUv).rgb; }
if (uRTEnabled > 0.5) col = traceTrackRT(vUv, col);
col += texture2D(tBloom, vUv).rgb * 0.14;
col = max(vec3(0.0), col + uLift * 0.35 * (1.0 - col));
col = pow(max(vec3(0.0001), col), vec3(1.0) / max(vec3(0.25), uGamma));
col *= uGain;
float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
col = mix(vec3(luma), col, uSat);
col = max(vec3(0.0), (col - 0.5) * uContrast + 0.5);
col *= (1.0 - smoothstep(0.60, 1.06, radial) * 0.09);
gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`,
depthTest: false, depthWrite: false,
});
compScene.add(new THREE.Mesh(quadGeo, compMat));
function resize(w, h) {
sceneRT.dispose(); bloomRT1.dispose(); bloomRT2.dispose();
sceneRT = makeRT(w, h); bloomRT1 = makeRT(w * 0.35, h * 0.35); bloomRT2 = makeRT(w * 0.35, h * 0.35);
brightMat.uniforms.tScene.value = sceneRT.texture;
compUniforms.tScene.value = sceneRT.texture;
compUniforms.tBloom.value = bloomRT1.texture;
}
function render(origRender, scene, camera) {
renderer.setRenderTarget(sceneRT);
renderer.clear();
origRender.call(renderer, scene, camera);
renderer.setRenderTarget(bloomRT1);
origRender.call(renderer, brightScene, quadCam);
blurMat.uniforms.tInput.value = bloomRT1.texture;
blurMat.uniforms.uDir.value.set(1.25 / Math.max(1, bloomRT1.width), 0);
renderer.setRenderTarget(bloomRT2);
origRender.call(renderer, blurScene, quadCam);
blurMat.uniforms.tInput.value = bloomRT2.texture;
blurMat.uniforms.uDir.value.set(0, 1.25 / Math.max(1, bloomRT1.height));
renderer.setRenderTarget(bloomRT1);
origRender.call(renderer, blurScene, quadCam);
renderer.setRenderTarget(null);
origRender.call(renderer, compScene, quadCam);
}
function applyPreset(p) {
compUniforms.uLift.value.set(...p.lift);
compUniforms.uGamma.value.set(...p.gamma);
compUniforms.uGain.value.set(...p.gain);
compUniforms.uSat.value = p.sat;
compUniforms.uContrast.value = p.contrast;
}
return { render, resize, uniforms: compUniforms, applyPreset };
}
if (window.THREE && window.THREE.WebGLRenderer) {
const OrigWebGLRenderer = window.THREE.WebGLRenderer;
function WrappedWebGLRenderer(...ctorArgs) {
const inst = new OrigWebGLRenderer(...ctorArgs);
const origRender = inst.render.bind(inst);
let state = null;
inst.render = function (scene, camera) {
if (!scene || !camera || !scene.isScene || inst.getRenderTarget() !== null) {
return origRender(scene, camera);
}
if (!state) {
const gl = inst.getContext();
const gpuInfo = detectGPU(gl);
scene.environment = buildDaylightEnvMap(inst);
camera.far = 420;
camera.updateProjectionMatrix();
const sky = createDaylightAtmosphereDome();
scene.add(sky.mesh);
const motes = createSunlitMotes(gpuInfo.tier === 'low' ? 240 : 420);
scene.add(motes.points);
const bursts = createGPUBurstPool(260);
scene.add(bursts.points);
const upg = upgradeMaterialsAndSkyline(scene, gpuInfo.maxAniso);
const post = createPostPipeline(inst, gl.drawingBufferWidth || 800, gl.drawingBufferHeight || 600, gpuInfo);
let rtMode = 'auto', motionBlurOn = true, lutIdx = 0;
const rtBtn = document.getElementById('gfx-rt-btn');
const blurBtn = document.getElementById('gfx-blur-btn');
const lutBtn = document.getElementById('gfx-lut-btn');
const gpuPill = document.getElementById('gfx-gpu-pill');
function isRTOn() {
if (rtMode === 'on') return true;
if (rtMode === 'off') return false;
return Boolean(gpuInfo.rtCapable);
}
function syncControls() {
const rtOn = isRTOn();
const lut = LUT_PRESETS[lutIdx];
post.applyPreset(lut);
post.uniforms.uRTEnabled.value = rtOn ? 1.0 : 0.0;
post.uniforms.uMotionBlur.value = motionBlurOn ? 1.0 : 0.0;
sky.uniforms.uZenith.value.setRGB(...lut.skyZenith);
sky.uniforms.uHorizon.value.setRGB(...lut.skyHorizon);
sky.uniforms.uSunColor.value.setRGB(...lut.sunColor);
if (gpuPill) {
gpuPill.textContent = gpuInfo.shortName + (gpuInfo.hasWebGPU ? ' · WGPU' : '');
gpuPill.classList.toggle('hw-on', gpuInfo.rtCapable);
gpuPill.title =
`GPU: ${gpuInfo.rawRenderer}\nTier: ${gpuInfo.tier.toUpperCase()} | WebGPU: ${gpuInfo.hasWebGPU ? 'ano' : 'ne'}\n` +
`WebGL2 RT-Hybrid (auto na Adreno 640+, Intel Arc, NVIDIA, AMD, Apple): jemné Fresnel odrazy kolejí + contact AO pod běžcem.`;
}
if (rtBtn) {
rtBtn.textContent = rtMode === 'auto' ? `RT: ${rtOn ? 'ON' : 'AUTO'}` : `RT: ${rtMode.toUpperCase()}`;
rtBtn.classList.toggle('active', rtOn);
}
if (blurBtn) {
blurBtn.textContent = `BLUR: ${motionBlurOn ? 'ON' : 'OFF'}`;
blurBtn.classList.toggle('active', motionBlurOn);
}
if (lutBtn) lutBtn.textContent = lut.label;
}
if (rtBtn) rtBtn.addEventListener('click', e => { e.stopPropagation(); rtMode = rtMode === 'auto' ? 'on' : (rtMode === 'on' ? 'off' : 'auto'); syncControls(); });
if (blurBtn) blurBtn.addEventListener('click', e => { e.stopPropagation(); motionBlurOn = !motionBlurOn; syncControls(); });
if (lutBtn) lutBtn.addEventListener('click', e => { e.stopPropagation(); lutIdx = (lutIdx + 1) % LUT_PRESETS.length; syncControls(); });
syncControls();
const prevCamX = { v: camera.position.x };
const origAdd = THREE.Object3D.prototype.add;
THREE.Object3D.prototype.add = function (...args) {
for (const c of args) {
if (c && c.isMesh && c.geometry && c.geometry.type === 'BoxGeometry' && c.geometry.parameters && c.geometry.parameters.width === 1 && c.geometry.parameters.height === 1 && c.scale.x < 0.45) {
const hex = (c.material && c.material.color) ? c.material.color.getHex() : 0xffd426;
bursts.spawn(c.position.x, c.position.y, c.position.z, hex, 3);
}
}
return origAdd.apply(this, args);
};
state = {
gl, gpuInfo, sky, motes, bursts, upg, post, prevCamX,
lastW: gl.drawingBufferWidth || 800, lastH: gl.drawingBufferHeight || 600,
lastTime: performance.now(),
getDebug: () => ({
gpuInfo: { shortName: gpuInfo.shortName, tier: gpuInfo.tier, rtCapable: gpuInfo.rtCapable, hasWebGPU: gpuInfo.hasWebGPU, isSoftware: gpuInfo.isSoftware },
rtMode, rtEnabled: isRTOn(), motionBlur: motionBlurOn, lut: LUT_PRESETS[lutIdx].id,
upgraded: { rails: upg.railsUpgraded, ballast: upg.ballastUpgraded, skyline: upg.skylineCount },
}),
};
Object.defineProperty(window, '__SUBWAY_DEBUG', { get: () => state.getDebug() });
}
const now = performance.now();
const dt = Math.max(0.004, Math.min(0.1, (now - state.lastTime) / 1000));
state.lastTime = now;
const tSec = now / 1000;
const dw = state.gl.drawingBufferWidth || 800, dh = state.gl.drawingBufferHeight || 600;
if (dw !== state.lastW || dh !== state.lastH) {
state.lastW = dw; state.lastH = dh;
state.post.resize(dw, dh);
}
const latVel = (camera.position.x - state.prevCamX.v) / dt;
state.prevCamX.v = camera.position.x;
state.sky.mesh.position.set(camera.position.x, 0, camera.position.z);
state.sky.uniforms.uTime.value = tSec;
if (scene.background && scene.background.isColor) state.sky.uniforms.uBgTint.value.copy(scene.background);
state.motes.uniforms.uTime.value = tSec;
state.motes.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 1.75);
state.bursts.uniforms.uTime.value = tSec;
state.bursts.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 1.75);
state.upg.skyline.position.set(camera.position.x * 0.30, 0, camera.position.z);
state.post.uniforms.uTime.value = tSec;
state.post.uniforms.uSpeed.value = document.getElementById('title-overlay').classList.contains('hidden') ? 0.85 : 0.15;
state.post.uniforms.uLatVel.value = Math.max(-1.0, Math.min(1.0, latVel * 0.08));
state.post.render(origRender, scene, camera);
};
return inst;
}
WrappedWebGLRenderer.prototype = OrigWebGLRenderer.prototype;
Object.setPrototypeOf(WrappedWebGLRenderer, OrigWebGLRenderer);
window.THREE.WebGLRenderer = WrappedWebGLRenderer;
}
window.SubwayGFX = { LUT_PRESETS, detectGPU };
})();
