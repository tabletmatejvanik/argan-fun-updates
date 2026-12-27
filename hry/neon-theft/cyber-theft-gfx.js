(function () {
'use strict';
const LUT_PRESETS = [
{
id: 'cyber',
label: 'CYBER',
lift: [0.00, 0.010, 0.025],
gamma: [1.00, 1.02, 1.05],
gain: [1.05, 1.02, 1.10],
sat: 1.18,
contrast: 1.08,
tint: [0.0, 0.94, 1.0],
fogHex: 0x101530,
skyZenith: [0.018, 0.024, 0.085],
skyHorizon: [0.22, 0.06, 0.34],
sunColor: [1.0, 0.72, 0.24],
},
{
id: 'blade',
label: 'BLADE',
lift: [0.005, 0.016, 0.028],
gamma: [1.04, 1.00, 0.95],
gain: [1.14, 0.97, 0.86],
sat: 1.16,
contrast: 1.12,
tint: [1.0, 0.42, 0.12],
fogHex: 0x1c1018,
skyZenith: [0.025, 0.032, 0.06],
skyHorizon: [0.38, 0.12, 0.14],
sunColor: [1.0, 0.48, 0.14],
},
{
id: 'sunset',
label: 'OUTRUN',
lift: [0.018, 0.004, 0.030],
gamma: [1.05, 0.96, 1.04],
gain: [1.12, 0.92, 1.14],
sat: 1.26,
contrast: 1.10,
tint: [1.0, 0.0, 0.55],
fogHex: 0x240a34,
skyZenith: [0.035, 0.014, 0.10],
skyHorizon: [0.46, 0.08, 0.32],
sunColor: [1.0, 0.32, 0.55],
},
{
id: 'matrix',
label: 'EMERALD',
lift: [0.00, 0.018, 0.008],
gamma: [0.92, 1.05, 0.95],
gain: [0.90, 1.14, 0.98],
sat: 1.14,
contrast: 1.10,
tint: [0.0, 1.0, 0.52],
fogHex: 0x061b17,
skyZenith: [0.008, 0.03, 0.024],
skyHorizon: [0.03, 0.22, 0.16],
sunColor: [0.22, 1.0, 0.62],
},
];
function detectGPU(gl) {
let rawRenderer = 'WebGL';
let vendor = '';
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
let shortName = 'WebGL';
let rtCapable = false;
let tier = 'medium';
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
const maxAniso = (() => {
try {
const ext = gl.getExtension('EXT_texture_filter_anisotropic');
return ext ? Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4) : 1;
} catch (_) { return 1; }
})();
return {
rawRenderer, vendor, shortName, rtCapable, tier, hasWebGPU, isSoftware, maxAniso,
rtSteps: tier === 'ultra' ? 16 : (tier === 'high' ? 11 : 7),
};
}
function hash2(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123; return s - Math.floor(s); }
function smoothNoise(x, y) {
const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function fbm(x, y, oct = 4) {
let v = 0, amp = 0.5, freq = 1;
for (let i = 0; i < oct; i++) { v += amp * smoothNoise(x * freq, y * freq); freq *= 2.02; amp *= 0.5; }
return v;
}
function heightToNormalTexture(heightData, size, strength) {
const c = document.createElement('canvas'); c.width = c.height = size;
const ctx = c.getContext('2d'), img = ctx.createImageData(size, size), d = img.data;
const h = (x, y) => heightData[((y + size) % size) * size + ((x + size) % size)];
for (let y = 0; y < size; y++) {
for (let x = 0; x < size; x++) {
const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
const inv = 1.0 / Math.sqrt(dx * dx + dy * dy + 1.0);
const i = (y * size + x) * 4;
d[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
d[i + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
d[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
d[i + 3] = 255;
}
}
ctx.putImageData(img, 0, 0);
const t = new THREE.CanvasTexture(c);
t.wrapS = t.wrapT = THREE.RepeatWrapping;
return t;
}
function createWetRoadRoughnessMap(rx, ry, aniso) {
const size = 256, c = document.createElement('canvas'); c.width = c.height = size;
const ctx = c.getContext('2d'), img = ctx.createImageData(size, size), d = img.data;
for (let y = 0; y < size; y++) {
for (let x = 0; x < size; x++) {
const u = x / size, v = y / size;
const n = fbm(u * 10, v * 10, 4);
const pud = fbm(u * 4.5 + 2.7, v * 4.5 + 5.1, 3);
const pMix = pud > 0.54 ? Math.min(1, (pud - 0.54) * 8.5) : 0;
const rv = Math.round(Math.max(0, Math.min(1, (0.58 + n * 0.28) * (1 - pMix) + 0.06 * pMix)) * 255);
const i = (y * size + x) * 4;
d[i] = d[i + 1] = d[i + 2] = rv; d[i + 3] = 255;
}
}
ctx.putImageData(img, 0, 0);
const t = new THREE.CanvasTexture(c);
t.wrapS = t.wrapT = THREE.RepeatWrapping;
t.repeat.set(rx, ry);
t.anisotropy = aniso;
return t;
}
function createArmorPBRTextures(aniso) {
const size = 256, hData = new Float32Array(size * size);
const cCan = document.createElement('canvas'), rCan = document.createElement('canvas');
cCan.width = rCan.width = size; cCan.height = rCan.height = size;
const cCtx = cCan.getContext('2d'), rCtx = rCan.getContext('2d');
const cImg = cCtx.createImageData(size, size), rImg = rCtx.createImageData(size, size);
for (let y = 0; y < size; y++) {
for (let x = 0; x < size; x++) {
const u = x / size, v = y / size;
const st = smoothNoise(u * 4, v * 64) * 0.5 + 0.5;
const cx = x % 64, cy = y % 64;
const br = (cx < 3 || cx > 60 || cy < 3 || cy > 60) ? 1 : 0;
const rv0 = ((cx === 8 || cx === 55) && (cy === 8 || cy === 55)) ? 1 : 0;
hData[y * size + x] = 0.55 + st * 0.16 - br * 0.4 + rv0 * 0.3;
const i = (y * size + x) * 4, b = 38 + st * 32 - br * 18 + rv0 * 38;
cImg.data[i] = Math.max(0, Math.min(255, b * 0.90));
cImg.data[i + 1] = Math.max(0, Math.min(255, b));
cImg.data[i + 2] = Math.max(0, Math.min(255, b * 1.22));
cImg.data[i + 3] = 255;
const rv = Math.round(Math.max(0.14, Math.min(0.88, 0.28 + (1 - st) * 0.18 + br * 0.35)) * 255);
rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = rv; rImg.data[i + 3] = 255;
}
}
cCtx.putImageData(cImg, 0, 0); rCtx.putImageData(rImg, 0, 0);
const map = new THREE.CanvasTexture(cCan), roughnessMap = new THREE.CanvasTexture(rCan);
const normalMap = heightToNormalTexture(hData, size, 3.8);
if (THREE.SRGBColorSpace) map.colorSpace = THREE.SRGBColorSpace;
[map, roughnessMap, normalMap].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; });
return { map, roughnessMap, normalMap };
}
function buildCityEnvMap(renderer) {
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
envScene.background = new THREE.Color(0x0c0e24);
[
{ pos: [14, 10, 12], scale: [14, 6, 1], color: 0xffd27a, intensity: 4.5 },
{ pos: [0, 7, -16], scale: [22, 4, 1], color: 0xff007f, intensity: 3.8 },
{ pos: [-14, 6, 0], scale: [1, 4, 24], color: 0x00f0ff, intensity: 4.2 },
{ pos: [14, 5, -6], scale: [1, 3, 20], color: 0xff007f, intensity: 3.2 },
{ pos: [0, 16, 0], scale: [28, 1, 28], color: 0x263478, intensity: 2.4 },
].forEach(p => {
const m = new THREE.Mesh(
new THREE.BoxGeometry(p.scale[0], p.scale[1], p.scale[2]),
new THREE.MeshBasicMaterial({ color: new THREE.Color(p.color).multiplyScalar(p.intensity) })
);
m.position.set(p.pos[0], p.pos[1], p.pos[2]);
envScene.add(m);
});
const rt = pmrem.fromScene(envScene, 0.04);
pmrem.dispose();
return rt.texture;
}
function createAtmosphereSkyDome(radius = 520) {
const uniforms = {
uTime: { value: 0 },
uSunDir: { value: new THREE.Vector3(0.58, 0.24, 0.78).normalize() },
uZenith: { value: new THREE.Color(...LUT_PRESETS[0].skyZenith) },
uHorizon: { value: new THREE.Color(...LUT_PRESETS[0].skyHorizon) },
uSunColor: { value: new THREE.Color(...LUT_PRESETS[0].sunColor) },
};
const mat = new THREE.ShaderMaterial({
uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
fragmentShader: `
varying vec3 vDir;
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453123); }
float noise(vec2 p){
vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x),f.y);
}
float fbm(vec2 p){ float v=0.0,a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.03; a*=0.5; } return v; }
void main(){
vec3 d = normalize(vDir);
float elev = max(0.0, d.y);
vec3 sky = mix(uZenith, uHorizon, exp(-elev * 3.8));
float mu = max(0.0, dot(d, normalize(uSunDir)));
float g = 0.78;
float mie = (1.0 - g*g) / pow(max(0.10, 1.0 + g*g - 2.0*g*mu), 1.5);
sky += uSunColor * mie * 0.14;
float sunAng = acos(clamp(mu, -1.0, 1.0));
if (sunAng < 0.085 && d.y > 0.02) {
float edge = smoothstep(0.085, 0.076, sunAng);
float cut = d.y < 0.24 ? smoothstep(0.32, 0.45, sin(d.y * 165.0 + uTime * 1.1) * 0.5 + 0.5) : 1.0;
sky = mix(sky, uSunColor * 1.35, edge * cut);
}
if (d.y > 0.04) {
vec2 cuv = d.xz / (d.y + 0.25) * 0.55 + vec2(uTime * 0.012, uTime * 0.008);
float cl = fbm(cuv * 2.2);
float mask = smoothstep(0.46, 0.80, cl) * smoothstep(0.04, 0.26, d.y) * smoothstep(0.92, 0.35, d.y);
sky += mix(uHorizon * 1.5, uSunColor * 0.9, mu * 0.6) * mask * 0.28;
}
if (d.y > 0.16) {
vec2 suv = floor(d.xz / (d.y + 0.08) * 145.0);
float st = hash(suv);
if (st > 0.995) {
float tw = 0.65 + 0.35 * sin(uTime * 2.8 + st * 420.0);
sky += vec3(0.75, 0.88, 1.0) * tw * smoothstep(0.16, 0.48, d.y) * 0.8;
}
}
sky += uHorizon * exp(-abs(d.y) * 14.0) * 0.52;
gl_FragColor = vec4(sky, 1.0);
}`,
});
const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), mat);
mesh.frustumCulled = false;
mesh.name = '__ct_skydome';
return { mesh, uniforms };
}
function createGPURainSystem(count = 1500) {
const geo = new THREE.BufferGeometry();
const seeds = new Float32Array(count * 3), colors = new Float32Array(count * 3);
const pal = [[0.0, 0.92, 1.0], [1.0, 0.1, 0.6], [0.7, 0.82, 1.0], [1.0, 0.85, 0.3]];
for (let i = 0; i < count; i++) {
seeds[i * 3] = (Math.random() - 0.5) * 95.0;
seeds[i * 3 + 1] = Math.random() * 34.0;
seeds[i * 3 + 2] = (Math.random() - 0.5) * 95.0;
const c = pal[i % pal.length];
colors[i * 3] = c[0]; colors[i * 3 + 1] = c[1]; colors[i * 3 + 2] = c[2];
}
geo.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
const uniforms = { uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uPixelRatio: { value: 1 } };
const mat = new THREE.ShaderMaterial({
uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
vertexShader: `
attribute vec3 aColor; varying vec3 vColor; varying float vAlpha;
uniform float uTime; uniform vec3 uCenter; uniform float uPixelRatio;
void main(){
vec3 p = position;
p.x = uCenter.x + mod(p.x - uCenter.x + 47.5, 95.0) - 47.5;
p.z = uCenter.z + mod(p.z - uCenter.z + 47.5, 95.0) - 47.5;
p.y = mod(p.y - uTime * 11.5, 34.0);
vec4 mv = modelViewMatrix * vec4(p, 1.0);
float dist = max(1.0, -mv.z);
gl_PointSize = clamp((19.0 * uPixelRatio) / dist, 1.4, 8.5);
vColor = aColor;
vAlpha = smoothstep(52.0, 8.0, dist) * 0.45;
gl_Position = projectionMatrix * mv;
}`,
fragmentShader: `
varying vec3 vColor; varying float vAlpha;
void main(){
vec2 uv = gl_PointCoord - 0.5; uv.x *= 1.8;
float d = length(uv); if (d > 0.5) discard;
gl_FragColor = vec4(vColor * 1.35, pow(1.0 - d * 2.0, 1.8) * vAlpha);
}`,
});
const points = new THREE.Points(geo, mat);
points.frustumCulled = false; points.name = '__ct_rain';
return { points, uniforms };
}
function createGPUBurstPool(maxCount = 512) {
const geo = new THREE.BufferGeometry();
const origin = new Float32Array(maxCount * 3), vel = new Float32Array(maxCount * 3), col = new Float32Array(maxCount * 3);
const birth = new Float32Array(maxCount).fill(-100), life = new Float32Array(maxCount).fill(0.5);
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
vec3 p = position + aVel * age + vec3(0.0, -9.0 * age * age, 0.0);
if (p.y < 0.1) p.y = 0.1;
vec4 mv = modelViewMatrix * vec4(p, 1.0);
gl_PointSize = clamp((42.0 * (1.0 - t * 0.65) * uPixelRatio) / max(1.0, -mv.z), 1.8, 28.0);
vColor = aColor * (1.8 - t * 0.6); vAlpha = (1.0 - t) * (1.0 - t);
gl_Position = projectionMatrix * mv;
}`,
fragmentShader: `
varying vec3 vColor; varying float vAlpha;
void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vColor, pow(1.0 - d * 2.0, 1.6) * vAlpha); }`,
});
const points = new THREE.Points(geo, mat);
points.frustumCulled = false; points.name = '__ct_bursts';
let cursor = 0;
function spawn(x, y, z, hexCol, count = 8) {
const c = new THREE.Color(hexCol), now = uniforms.uTime.value, n = Math.min(count, 48);
for (let i = 0; i < n; i++) {
const idx = cursor; cursor = (cursor + 1) % maxCount;
origin[idx * 3] = x + (Math.random() - 0.5) * 0.3;
origin[idx * 3 + 1] = y + (Math.random() - 0.5) * 0.2;
origin[idx * 3 + 2] = z + (Math.random() - 0.5) * 0.3;
vel[idx * 3] = (Math.random() - 0.5) * 14.0;
vel[idx * 3 + 1] = 2.5 + Math.random() * 9.5;
vel[idx * 3 + 2] = (Math.random() - 0.5) * 14.0;
col[idx * 3] = c.r; col[idx * 3 + 1] = c.g; col[idx * 3 + 2] = c.b;
birth[idx] = now; life[idx] = 0.4 + Math.random() * 0.4;
}
aO.needsUpdate = aV.needsUpdate = aC.needsUpdate = aB.needsUpdate = aL.needsUpdate = true;
}
return { points, uniforms, spawn };
}
function enhanceCityFromScene(scene, armorTex) {
const buildings = [], ramps = [];
let roadMesh = null, oldSun = null;
scene.traverse(obj => {
if (!obj.isMesh || !obj.geometry || !obj.geometry.parameters) return;
const p = obj.geometry.parameters;
const t = obj.geometry.type;
if (t === 'PlaneGeometry' && p.width >= 800 && p.width <= 900) {
roadMesh = obj;
} else if (t === 'SphereGeometry' && Math.abs((p.radius || 0) - 22) < 1) {
oldSun = obj;
} else if (t === 'BoxGeometry' && p.width >= 23 && p.width <= 29 && p.depth >= 23 && p.depth <= 29 && p.height >= 20) {
buildings.push({ x: obj.position.x, z: obj.position.z, w: p.width, d: p.depth, h: p.height });
} else if (t === 'BoxGeometry' && Math.abs(p.width - 5.2) < 0.15 && Math.abs(p.depth - 9.5) < 0.15) {
ramps.push({ x: obj.position.x, z: obj.position.z, yaw: obj.rotation.y });
}
});
if (oldSun) oldSun.visible = false;
if (roadMesh && roadMesh.material) {
const wetRough = createWetRoadRoughnessMap(16, 16, 8);
roadMesh.material.roughnessMap = wetRough;
roadMesh.material.roughness = 0.92;
roadMesh.material.metalness = 0.36;
roadMesh.material.envMapIntensity = 1.25;
roadMesh.material.needsUpdate = true;
}
const enhGroup = new THREE.Group();
enhGroup.name = '__ct_city_enh';
const steelMat = new THREE.MeshStandardMaterial({
color: 0x1e2640, map: armorTex.map, roughnessMap: armorTex.roughnessMap, normalMap: armorTex.normalMap,
metalness: 0.78, roughness: 0.34,
});
const cyanMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
const pinkMat = new THREE.MeshBasicMaterial({ color: 0xff007f });
const amberMat = new THREE.MeshBasicMaterial({ color: 0xffbe0b });
const greenMat = new THREE.MeshBasicMaterial({ color: 0x00ff88 });
const beacons = [];
const hvacGeo = new THREE.BoxGeometry(5.5, 2.2, 4.2);
const spireGeo = new THREE.CylinderGeometry(0.10, 0.32, 11.0, 6);
const beaconGeo = new THREE.SphereGeometry(0.58, 8, 6);
const holoGeo = new THREE.BoxGeometry(0.45, 9.5, 4.0);
for (let i = 0; i < buildings.length; i++) {
const b = buildings[i], roofY = b.h + 0.7;
const ac = new THREE.Mesh(hvacGeo, steelMat);
ac.position.set(b.x + ((i % 2 === 0 ? 1 : -1) * b.w * 0.18), roofY + 1.1, b.z - b.d * 0.14);
enhGroup.add(ac);
if (b.h >= 34 && i % 2 === 0) {
const spire = new THREE.Mesh(spireGeo, steelMat);
spire.position.set(b.x, roofY + 5.5, b.z);
enhGroup.add(spire);
const bm = new THREE.MeshBasicMaterial({ color: i % 4 === 0 ? 0xff0055 : 0x00f0ff });
const beacon = new THREE.Mesh(beaconGeo, bm);
beacon.position.set(b.x, roofY + 11.2, b.z);
enhGroup.add(beacon);
beacons.push({ mat: bm, phase: i * 0.8, isRed: i % 4 === 0 });
}
if (i % 3 === 0) {
const sMat = i % 6 === 0 ? pinkMat : (i % 9 === 0 ? amberMat : cyanMat);
const side = i % 2 === 0 ? 1 : -1;
const sign = new THREE.Mesh(holoGeo, sMat);
sign.position.set(b.x + side * (b.w * 0.5 + 0.9), 9.0 + (i % 5) * 2.2, b.z + b.d * 0.22);
enhGroup.add(sign);
}
}
const pillarGeo = new THREE.BoxGeometry(0.95, 11.5, 1.0);
const beamGeo = new THREE.BoxGeometry(19.6, 1.05, 1.2);
const stripGeo = new THREE.BoxGeometry(18.2, 0.26, 0.35);
const BLOCK = 52, GRID = 16;
for (let gx = 2; gx < GRID - 1; gx += 3) {
for (let gz = 2; gz < GRID - 1; gz += 3) {
const g = new THREE.Group();
const accent = (gx + gz) % 2 === 0 ? cyanMat : pinkMat;
const pL = new THREE.Mesh(pillarGeo, steelMat); pL.position.set(-9.4, 5.75, 0);
const pR = new THREE.Mesh(pillarGeo, steelMat); pR.position.set(9.4, 5.75, 0);
const beam = new THREE.Mesh(beamGeo, steelMat); beam.position.set(0, 11.3, 0);
const sF = new THREE.Mesh(stripGeo, accent); sF.position.set(0, 10.65, 0.55);
const sB = new THREE.Mesh(stripGeo, accent); sB.position.set(0, 10.65, -0.55);
g.add(pL, pR, beam, sF, sB);
g.position.set(gx * BLOCK, 0, gz * BLOCK - 14);
enhGroup.add(g);
}
}
const ringGeo = new THREE.TorusGeometry(4.4, 0.16, 8, 28);
for (const r of ramps) {
const halo = new THREE.Mesh(ringGeo, greenMat);
halo.position.set(r.x, 4.4, r.z);
halo.rotation.y = r.yaw;
enhGroup.add(halo);
}
scene.add(enhGroup);
return {
buildingsCount: buildings.length,
rampsCount: ramps.length,
hasRoad: Boolean(roadMesh),
update(t) {
for (let i = 0; i < beacons.length; i++) {
const b = beacons[i], on = Math.sin(t * 3.8 + b.phase) > 0.2;
if (b.isRed) b.mat.color.setHex(on ? 0xff1144 : 0x330511);
else b.mat.color.setHex(on ? 0x00f0ff : 0x053344);
}
}
};
}
function createPostPipeline(renderer, width, height, gpuInfo) {
const makeRT = (w, h) => new THREE.WebGLRenderTarget(
Math.max(16, Math.round(w)), Math.max(16, Math.round(h)),
{ minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, depthBuffer: true, stencilBuffer: false }
);
let sceneRT = makeRT(width, height), bloomRT1 = makeRT(width * 0.4, height * 0.4), bloomRT2 = makeRT(width * 0.4, height * 0.4);
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadGeo = new THREE.PlaneGeometry(2, 2);
const brightScene = new THREE.Scene();
const brightMat = new THREE.ShaderMaterial({
uniforms: { tScene: { value: sceneRT.texture }, uThreshold: { value: 0.72 } },
vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
fragmentShader: `
varying vec2 vUv; uniform sampler2D tScene; uniform float uThreshold;
void main(){
vec3 c = texture2D(tScene, vUv).rgb;
float peak = max(c.r, max(c.g, c.b));
float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
float soft = clamp((peak * 0.72 + lum * 0.28 - uThreshold) / 0.28, 0.0, 1.0);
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
uTime: { value: 0 }, uSpeed: { value: 0 }, uTurnVel: { value: 0 },
uExposure: { value: 1.15 }, uBloomStrength: { value: 0.44 },
uMotionBlur: { value: 1.0 }, uRTEnabled: { value: gpuInfo.rtCapable ? 1.0 : 0.0 },
uRTSteps: { value: gpuInfo.rtSteps || 11 }, uPlayerUV: { value: new THREE.Vector2(0.5, 0.42) },
uResolution: { value: new THREE.Vector2(width, height) },
uLift: { value: new THREE.Vector3(...LUT_PRESETS[0].lift) },
uGamma: { value: new THREE.Vector3(...LUT_PRESETS[0].gamma) },
uGain: { value: new THREE.Vector3(...LUT_PRESETS[0].gain) },
uSat: { value: LUT_PRESETS[0].sat }, uContrast: { value: LUT_PRESETS[0].contrast },
uAccent: { value: new THREE.Vector3(...LUT_PRESETS[0].tint) },
};
const compMat = new THREE.ShaderMaterial({
uniforms: compUniforms,
vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
fragmentShader: `
varying vec2 vUv;
uniform sampler2D tScene; uniform sampler2D tBloom;
uniform float uTime; uniform float uSpeed; uniform float uTurnVel;
uniform float uExposure; uniform float uBloomStrength;
uniform float uMotionBlur; uniform float uRTEnabled; uniform float uRTSteps;
uniform vec2 uPlayerUV; uniform vec2 uResolution;
uniform vec3 uLift; uniform vec3 uGamma; uniform vec3 uGain;
uniform float uSat; uniform float uContrast; uniform vec3 uAccent;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
vec3 traceStreetRT(vec2 uv, vec3 baseCol){
if (uv.y > 0.56) return baseCol;
float streetMask = smoothstep(0.56, 0.28, uv.y);
float lum = dot(baseCol, vec3(0.2126, 0.7152, 0.0722));
float asphaltMask = smoothstep(0.42, 0.04, lum);
float pud = sin(uv.x * 20.0 + cos(uv.y * 15.0 - uTime * 0.8) * 1.3) * 0.5 + 0.5;
float wet = streetMask * asphaltMask * mix(0.36, 1.0, pud);
if (wet < 0.01) return baseCol;
float mirrorY = clamp(1.08 - uv.y, 0.02, 0.98);
float wave = sin(uv.y * 115.0 + uTime * 5.0) * 0.0008;
float steps = max(4.0, min(18.0, uRTSteps));
vec3 acc = vec3(0.0); float wSum = 0.0;
for (int i = 0; i < 18; i++) {
if (float(i) >= steps) break;
float t = float(i) / max(1.0, steps - 1.0);
float sy = clamp(mix(mirrorY, 0.60, t * 0.30) + wave, 0.02, 0.98);
float sx = clamp(uv.x + wave * 0.5, 0.01, 0.99);
vec3 s = texture2D(tScene, vec2(sx, sy)).rgb;
float w = exp(-t * 2.1);
acc += s * w; wSum += w;
}
vec3 refl = acc / max(0.001, wSum);
float fresnel = 0.16 + 0.84 * pow(1.0 - clamp((0.56 - uv.y) / 0.56, 0.0, 1.0), 2.1);
vec3 outCol = mix(baseCol, baseCol * 0.76 + refl * 0.92, wet * fresnel * 0.64);
float dP = length((uv - uPlayerUV) * vec2(1.5, 2.8));
outCol *= mix(0.72, 1.0, smoothstep(0.015, 0.09, dP));
return outCol;
}
void main(){
vec2 center = vec2(0.5, 0.48);
vec2 dir = vUv - center;
float radial = length(dir);
float blurAmt = uMotionBlur * clamp((uSpeed * 0.0042) * smoothstep(0.24, 0.90, radial), 0.0, 0.012);
vec2 latBlur = vec2(uTurnVel * 0.0055 * uMotionBlur, 0.0);
vec2 stepVec = dir * blurAmt + latBlur;
float ca = (0.0006 + uSpeed * 0.0008) * smoothstep(0.24, 0.92, radial);
vec3 col = vec3(0.0);
if (uMotionBlur > 0.01 && (blurAmt > 0.0003 || abs(uTurnVel) > 0.06)) {
for (int i = 0; i < 6; i++) {
float fi = (float(i) / 5.0) - 0.5;
vec2 suv = clamp(vUv + stepVec * fi * 2.0, 0.001, 0.999);
if (i == 0 || i == 5) {
col.r += texture2D(tScene, clamp(suv + dir * ca, 0.001, 0.999)).r;
col.g += texture2D(tScene, suv).g;
col.b += texture2D(tScene, clamp(suv - dir * ca, 0.001, 0.999)).b;
} else { col += texture2D(tScene, suv).rgb; }
}
col /= 6.0;
} else {
col.r = texture2D(tScene, clamp(vUv + dir * ca, 0.001, 0.999)).r;
col.g = texture2D(tScene, vUv).g;
col.b = texture2D(tScene, clamp(vUv - dir * ca, 0.001, 0.999)).b;
}
if (uRTEnabled > 0.5) col = traceStreetRT(vUv, col);
col += texture2D(tBloom, vUv).rgb * uBloomStrength;
col = aces(col * uExposure);
col = max(vec3(0.0), col + uLift * 0.45 * (1.0 - col));
col = pow(max(vec3(0.0001), col), vec3(1.0) / max(vec3(0.2), uGamma));
col *= uGain;
float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
col = mix(vec3(luma), col, uSat);
col = max(vec3(0.0), (col - 0.5) * uContrast + 0.5);
col *= (1.0 - smoothstep(0.45, 0.98, radial) * 0.34);
float grain = (hash(vUv * uResolution + fract(uTime * 11.3)) - 0.5) * 0.012;
col = clamp(col + grain, 0.0, 1.0);
col = pow(col, vec3(1.0 / 2.2));
gl_FragColor = vec4(col, 1.0);
}`,
depthTest: false, depthWrite: false,
});
compScene.add(new THREE.Mesh(quadGeo, compMat));
function resize(w, h) {
sceneRT.dispose(); bloomRT1.dispose(); bloomRT2.dispose();
sceneRT = makeRT(w, h); bloomRT1 = makeRT(w * 0.4, h * 0.4); bloomRT2 = makeRT(w * 0.4, h * 0.4);
brightMat.uniforms.tScene.value = sceneRT.texture;
compUniforms.tScene.value = sceneRT.texture;
compUniforms.tBloom.value = bloomRT1.texture;
compUniforms.uResolution.value.set(w, h);
}
function render(origRender, scene, camera) {
renderer.setRenderTarget(sceneRT);
renderer.clear();
origRender.call(renderer, scene, camera);
renderer.setRenderTarget(bloomRT1);
origRender.call(renderer, brightScene, quadCam);
blurMat.uniforms.tInput.value = bloomRT1.texture;
blurMat.uniforms.uDir.value.set(1.5 / Math.max(1, bloomRT1.width), 0);
renderer.setRenderTarget(bloomRT2);
origRender.call(renderer, blurScene, quadCam);
blurMat.uniforms.tInput.value = bloomRT2.texture;
blurMat.uniforms.uDir.value.set(0, 1.5 / Math.max(1, bloomRT1.height));
renderer.setRenderTarget(bloomRT1);
origRender.call(renderer, blurScene, quadCam);
blurMat.uniforms.tInput.value = bloomRT1.texture;
blurMat.uniforms.uDir.value.set(2.3 / Math.max(1, bloomRT1.width), 0);
renderer.setRenderTarget(bloomRT2);
origRender.call(renderer, blurScene, quadCam);
blurMat.uniforms.tInput.value = bloomRT2.texture;
blurMat.uniforms.uDir.value.set(0, 2.3 / Math.max(1, bloomRT1.height));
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
compUniforms.uAccent.value.set(...p.tint);
}
return { render, resize, uniforms: compUniforms, applyPreset };
}
// Safe non-invasive Three.js WebGLRenderer hook so game.js stays 100% untouched!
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
const gfxSelect = document.getElementById('gfx-quality');
const qMode = gfxSelect ? gfxSelect.value : 'normal';
if (qMode === 'pixelated') {
return origRender(scene, camera);
}
if (!state) {
const renderer = inst;
const gl = renderer.getContext();
const gpuInfo = detectGPU(gl);
const armorTex = createArmorPBRTextures(gpuInfo.maxAniso);
const envMap = buildCityEnvMap(renderer);
scene.environment = envMap;
camera.far = 960;
camera.updateProjectionMatrix();
const sky = createAtmosphereSkyDome(520);
scene.add(sky.mesh);
const rain = createGPURainSystem(gpuInfo.tier === 'low' ? 850 : 1550);
scene.add(rain.points);
const bursts = createGPUBurstPool(512);
scene.add(bursts.points);
const enhanced = enhanceCityFromScene(scene, armorTex);
const post = createPostPipeline(renderer, gl.drawingBufferWidth || 900, gl.drawingBufferHeight || 500, gpuInfo);
let rtMode = 'auto', motionBlurOn = true, lutIdx = 0;
const rtBtn = document.getElementById('gfx-rt-btn');
const blurBtn = document.getElementById('gfx-blur-btn');
const lutBtn = document.getElementById('gfx-lut-btn');
const gpuPill = document.getElementById('gfx-gpu-pill');
function isRTActive(qm) {
if (rtMode === 'on') return true;
if (rtMode === 'off') return false;
if (qm === 'rt' || qm === 'ptt') return true;
return Boolean(gpuInfo.rtCapable);
}
function syncControls() {
const qm = gfxSelect ? gfxSelect.value : 'normal';
const rtOn = isRTActive(qm);
const lut = LUT_PRESETS[lutIdx];
post.applyPreset(lut);
post.uniforms.uRTEnabled.value = rtOn ? 1.0 : 0.0;
post.uniforms.uRTSteps.value = qm === 'ptt' ? Math.min(18, gpuInfo.rtSteps + 4) : gpuInfo.rtSteps;
post.uniforms.uBloomStrength.value = qm === 'ptt' ? 0.56 : 0.44;
post.uniforms.uExposure.value = qm === 'ptt' ? 1.32 : (qm === 'rt' ? 1.24 : 1.18);
post.uniforms.uMotionBlur.value = motionBlurOn ? 1.0 : 0.0;
if (scene.fog) scene.fog.color.setHex(lut.fogHex);
if (scene.background && scene.background.setHex) scene.background.setHex(lut.fogHex);
sky.uniforms.uZenith.value.setRGB(...lut.skyZenith);
sky.uniforms.uHorizon.value.setRGB(...lut.skyHorizon);
sky.uniforms.uSunColor.value.setRGB(...lut.sunColor);
if (gpuPill) {
gpuPill.textContent = `GPU: ${gpuInfo.shortName}${gpuInfo.hasWebGPU ? ' · WGPU' : ''}`;
gpuPill.classList.toggle('hw-on', gpuInfo.rtCapable);
gpuPill.title =
`Renderer: ${gpuInfo.rawRenderer}\nTier: ${gpuInfo.tier.toUpperCase()} | WebGPU API: ${gpuInfo.hasWebGPU ? 'ano' : 'ne'}\n` +
`Pozn.: Prohlížeč přes WebGL2 nemá přímý přístup k DXR/Vulkan RT jádrům; na podporovaných GPU ` +
`(Adreno 640+, Intel Arc, NVIDIA, AMD, Apple) se automaticky zapíná GPU akcelerovaný RT-Hybrid ` +
`(ray-marched odrazy mokrých ulic + Fresnel + SDF contact AO).`;
}
if (rtBtn) {
rtBtn.textContent = rtMode === 'auto' ? `RT: AUTO (${rtOn ? 'ON' : 'OFF'})` : `RT: ${rtMode.toUpperCase()}`;
rtBtn.classList.toggle('active', rtOn);
}
if (blurBtn) {
blurBtn.textContent = `BLUR: ${motionBlurOn ? 'ON' : 'OFF'}`;
blurBtn.classList.toggle('active', motionBlurOn);
}
if (lutBtn) lutBtn.textContent = `LUT: ${lut.label}`;
}
if (rtBtn) rtBtn.addEventListener('click', e => { e.stopPropagation(); rtMode = rtMode === 'auto' ? 'on' : (rtMode === 'on' ? 'off' : 'auto'); syncControls(); });
if (blurBtn) blurBtn.addEventListener('click', e => { e.stopPropagation(); motionBlurOn = !motionBlurOn; syncControls(); });
if (lutBtn) lutBtn.addEventListener('click', e => { e.stopPropagation(); lutIdx = (lutIdx + 1) % LUT_PRESETS.length; syncControls(); });
if (gfxSelect) gfxSelect.addEventListener('change', syncControls);
syncControls();
const prevCamPos = camera.position.clone();
const prevCamDir = new THREE.Vector3();
camera.getWorldDirection(prevCamDir);
const curDir = new THREE.Vector3();
const origAdd = THREE.Object3D.prototype.add;
THREE.Object3D.prototype.add = function (...args) {
for (const child of args) {
if (child && child.isMesh && child.geometry && child.geometry.parameters) {
const gp = child.geometry.parameters;
if (child.geometry.type === 'BoxGeometry' && Math.abs((gp.width || 0) - 0.38) < 0.02 && Math.abs((gp.height || 0) - 0.38) < 0.02) {
const col = (child.material && child.material.color) ? child.material.color.getHex() : 0xffaa00;
bursts.spawn(child.position.x, child.position.y, child.position.z, col, 2);
}
}
}
return origAdd.apply(this, args);
};
state = {
renderer, gl, gpuInfo, sky, rain, bursts, enhanced, post, prevCamPos, prevCamDir, curDir,
lastW: gl.drawingBufferWidth || 900, lastH: gl.drawingBufferHeight || 500,
lastTime: performance.now(), syncControls,
getDebug: () => ({
gpuInfo: { shortName: gpuInfo.shortName, tier: gpuInfo.tier, rtCapable: gpuInfo.rtCapable, hasWebGPU: gpuInfo.hasWebGPU, isSoftware: gpuInfo.isSoftware, rawRenderer: gpuInfo.rawRenderer },
rtMode, rtEnabled: isRTActive(gfxSelect ? gfxSelect.value : 'normal'),
motionBlur: motionBlurOn, lut: LUT_PRESETS[lutIdx].id,
quality: gfxSelect ? gfxSelect.value : 'normal',
city: { buildings: enhanced.buildingsCount, ramps: enhanced.rampsCount, hasRoad: enhanced.hasRoad },
}),
};
Object.defineProperty(window, '__CYBER_THEFT_DEBUG', { get: () => state.getDebug() });
}
const now = performance.now();
const dt = Math.max(0.004, Math.min(0.1, (now - state.lastTime) / 1000));
state.lastTime = now;
const tSec = now / 1000;
const dw = state.gl.drawingBufferWidth || 900, dh = state.gl.drawingBufferHeight || 500;
if (dw !== state.lastW || dh !== state.lastH) {
state.lastW = dw; state.lastH = dh;
state.post.resize(dw, dh);
}
// Compute camera velocity & turn rate for subtle velocity-driven motion blur
const moveSpeed = camera.position.distanceTo(state.prevCamPos) / dt;
state.prevCamPos.copy(camera.position);
camera.getWorldDirection(state.curDir);
const turnRate = state.curDir.clone().cross(state.prevCamDir).y / dt;
state.prevCamDir.copy(state.curDir);
state.sky.mesh.position.set(camera.position.x, 0, camera.position.z);
state.sky.uniforms.uTime.value = tSec;
state.rain.uniforms.uTime.value = tSec;
state.rain.uniforms.uCenter.value.set(camera.position.x, camera.position.y, camera.position.z);
state.rain.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 1.75);
state.bursts.uniforms.uTime.value = tSec;
state.bursts.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 1.75);
state.enhanced.update(tSec);
state.post.uniforms.uTime.value = tSec;
state.post.uniforms.uSpeed.value = Math.min(1.6, moveSpeed / 22.0);
state.post.uniforms.uTurnVel.value = Math.max(-1.0, Math.min(1.0, turnRate * 0.42));
const prevTM = inst.toneMapping;
inst.toneMapping = THREE.NoToneMapping;
state.post.render(origRender, scene, camera);
inst.toneMapping = prevTM;
};
return inst;
}
WrappedWebGLRenderer.prototype = OrigWebGLRenderer.prototype;
Object.setPrototypeOf(WrappedWebGLRenderer, OrigWebGLRenderer);
window.THREE.WebGLRenderer = WrappedWebGLRenderer;
}
window.CyberTheftGFX = { LUT_PRESETS, detectGPU };
})();
