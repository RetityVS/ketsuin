/* ============================================================
   KETSUIN — core: quality tiers, shared uniforms, shader patching
   ============================================================ */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { CARDS, CARD_BY_ID, CARD_CATS, MAX_BUILD_SLOTS, rollCardChoices } from './cards.js';
window.__kBooted = true;

const DEV = window.__dev || null;
const isTouch = matchMedia('(pointer:coarse)').matches || (navigator.maxTouchPoints > 1 && !matchMedia('(pointer:fine)').matches);
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

const TIERS = {
  phone:   { px: .92e6, maxDpr: 1.0, msaa: 0, worldShadow: false, shadow: 512,  leafShadow: false, refl: 0,   reflFreq: 0, shadowFreq: 4, bloom: 2, rays: false, handShadow: 0,    handMoonShadow: false, foliageK: .42, grassK: .30, mistK: 0,   partScale: .45, lampsMax: 2, dynMax: 2, postQ: 0, leaves: 1500, grass: 2600, mist: 5, hand: 0, skin: 1024, tex: 1024, dyn: 3, lamps: 2, parts: 3600, body: 1.3 },
  desktop: { px: 1.95e6, maxDpr: 1.5, msaa: 2, worldShadow: true,  shadow: 1024, leafShadow: false, refl: .34, reflFreq: 4, shadowFreq: 3, bloom: 4, rays: true,  handShadow: 1024, handMoonShadow: false, foliageK: .78, grassK: .72, mistK: .65, partScale: .78, lampsMax: 4, dynMax: 3, postQ: 1, leaves: 2800, grass: 5200, mist: 8, hand: 1, skin: 2048, tex: 2048, dyn: 4, lamps: 4, parts: 6000, body: 1 },
};
const GFX_PRESETS = {
  low:  { px: .85e6, maxDpr: 1.0, msaa: 0, worldShadow: false, shadow: 512,  leafShadow: false, refl: 0,   reflFreq: 0, shadowFreq: 4, bloom: 2, rays: false, handShadow: 0,    handMoonShadow: false, foliageK: .42, grassK: .30, mistK: 0,   partScale: .45, lampsMax: 2, dynMax: 2, postQ: 0, lamps: 2, dyn: 2, hand: 0, skin: 1024, tex: 1024, parts: 3000, leaves: 1500, grass: 2400, mist: 4 },
  mid:  { px: 1.85e6, maxDpr: 1.5, msaa: 2, worldShadow: true,  shadow: 1024, leafShadow: false, refl: .32, reflFreq: 4, shadowFreq: 4, bloom: 4, rays: true,  handShadow: 512,  handMoonShadow: false, foliageK: .78, grassK: .72, mistK: .65, partScale: .78, lampsMax: 3, dynMax: 3, postQ: 1, lamps: 3, dyn: 3, hand: 1, skin: 2048, tex: 2048, parts: 4800, leaves: 2400, grass: 4400, mist: 7 },
  high: { px: 3.40e6, maxDpr: 2.0, msaa: 4, worldShadow: true,  shadow: 2048, leafShadow: true,  refl: .44, reflFreq: 3, shadowFreq: 3, bloom: 5, rays: true,  handShadow: 1024, handMoonShadow: false, foliageK: 1.0, grassK: 1.0, mistK: 1.0, partScale: 1.0, lampsMax: 4, dynMax: 4, postQ: 1, lamps: 4, dyn: 4, hand: 1, skin: 2048, tex: 2048, parts: 6000, leaves: 2800, grass: 5200, mist: 8 },
};
const _userSavedGfx = (() => { try { const g = JSON.parse(localStorage.getItem('ketsuin.opts') || '{}').gfx; return GFX_PRESETS[g] ? g : null; } catch { return null; } })();
const _savedGfx = _userSavedGfx || (isTouch ? 'low' : 'mid');
const Q = { ...(isTouch ? TIERS.phone : TIERS.desktop), ...GFX_PRESETS[_savedGfx], ...(DEV?.q || {}) };

const TAU = Math.PI * 2, D2R = Math.PI / 180;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const pick = a => a[Math.random() * a.length | 0];
const easeOut = t => 1 - (1 - t) ** 3;
const easeBack = t => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
const seeded = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const $ = s => document.querySelector(s);

/* ---------- renderer ---------- */
const canvas = $('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: !!DEV?.depth });
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = !!(Q.worldShadow || Q.handShadow);
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.autoClear = false;
renderer.info.autoReset = false;

/* ---------- hardware & GPU auto-detection ---------- */
const GPU_HW = (() => {
  let raw = '', clean = 'WebGL', isDiscrete = false, isIntegrated = false, isSoftware = false, hasHalfFloatRT = false;
  try {
    const gl = renderer.getContext(), ext = gl?.getExtension('WEBGL_debug_renderer_info');
    raw = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
    clean = raw.replace(/^ANGLE\s*\([^,]+,\s*/i, '').replace(/\s*\(0x[0-9a-f]+\).*/i, '').replace(/\s*Direct3D.*/i, '').trim() || 'WebGL';
    isSoftware = /SwiftShader|llvmpipe|Microsoft Basic|Software Adapter/i.test(raw);
    isDiscrete = !isSoftware && (/RTX|GTX|GeForce|Radeon\s+RX|Radeon\s+Pro|Arc\s+[AB]\d|Quadro|FirePro|Tesla/i.test(raw) || (!isTouch && /Apple\s+(?:M[1-9]\b|GPU\b)/i.test(raw)));
    const isStrongIgpu = !isSoftware && !isDiscrete && /Radeon\s+[678][689]0M|Intel.*Arc\s+Graphics/i.test(raw);
    isIntegrated = !isDiscrete && !isStrongIgpu && (isSoftware || /Intel.*(UHD|Iris|HD Graphics|Graphics)|AMD Radeon\(TM\) Graphics|Radeon\s+(?:Vega|\d{3}M)|Mali|Adreno|PowerVR/i.test(raw));
    hasHalfFloatRT = !isSoftware && Boolean(
      renderer.capabilities.isWebGL2
        ? (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))
        : gl.getExtension('EXT_color_buffer_half_float')
    );
  } catch {}
  const maxSamples = (isSoftware || !hasHalfFloatRT) ? 0 : (renderer.capabilities.maxSamples || 0);
  const maxAniso = renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 0;
  const halfFloatType = hasHalfFloatRT ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const label = `${clean.slice(0, 28)} ${isDiscrete ? '[dGPU]' : isSoftware ? '[SW]' : '[iGPU]'}`;
  return { raw, clean, label, isDiscrete, isIntegrated, isSoftware, hasHalfFloatRT, halfFloatType, maxSamples, maxAniso, cores, mem };
})();
let _glLost = false;
const _autoGfx = _userSavedGfx || (isTouch || GPU_HW.isSoftware || GPU_HW.isIntegrated ? 'low' : GPU_HW.isDiscrete ? 'high' : 'mid');
if (!_userSavedGfx && _autoGfx !== _savedGfx) {
  Object.assign(Q, GFX_PRESETS[_autoGfx]);
  renderer.shadowMap.enabled = !!(Q.worldShadow || Q.handShadow);
}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, 1, .08, 900);
camera.rotation.order = 'YXZ';

/* ---------- uniforms shared by every material ---------- */
const MOON = V3(.30, .40, -.87).normalize();
const G = {
  uTime: { value: 0 },            // game time: slows with hit-stop and slow motion
  uReal: { value: 0 },            // wall-clock time
  uMoonDir: { value: MOON },
  uNoise: { value: null },
  uRealm: { value: new THREE.Vector4(0, 0, 0, -1) }, // centre + radius of the realm
  uRealmK: { value: 0 },          // 0 shrine .. 1 mirror sea
  uRealmType: { value: 0 },       // 0 Sea of Hands, 1 Malevolent Shrine, 2 Unlimited Void
  uMapMode: { value: 0 },         // 0 Shrine, 1 Shibuya Night
  uFogA: { value: new THREE.Color(.020, .032, .052) },
  uFogB: { value: new THREE.Color(.20, .27, .36) },
  uFogD: { value: .020 },
  uRain: { value: 0 },
  uFlash: { value: 0 },           // sky lightning
  uWind: { value: 1 },
};

const GL_FOG = /* glsl */`
uniform float uTime, uRealmK, uRealmType, uFogD, uRain, uFlash, uWind, uReal;
uniform vec3 uMoonDir, uFogA, uFogB;
uniform vec4 uRealm;
uniform sampler2D uNoise;
vec3 kFog(vec3 col, vec3 wp){
  vec3 d = wp - cameraPosition; float L = max(length(d), .001); d /= L;
  const float b = .13;
  float dy = abs(d.y) < 1e-3 ? 1e-3 : d.y;
  float od = uFogD * exp(-b * max(cameraPosition.y, 0.)) * (1. - exp(-b * dy * L)) / (b * dy);
  float n = texture2D(uNoise, wp.xz * .021 + vec2(uTime * .006, uTime * .004)).r;
  od *= mix(1., .35 + 1.5 * n, exp(-max(wp.y, 0.) * .5));
  float m = max(dot(d, uMoonDir), 0.);
  vec3 fc = mix(uFogA, uFogB, .16 * m + .42 * pow(m, 6.) + .5 * pow(m, 40.)) + uFlash * vec3(.10, .13, .2);
  vec3 rf = uRealmType > 1.5
    ? mix(vec3(.002, .006, .016), vec3(.16, .42, .62), pow(m, 4.) * .55)
    : (uRealmType > .5
      ? mix(vec3(.018, .002, .003), vec3(.58, .04, .05), pow(m, 4.) * .70)
      : mix(vec3(.010, .004, .006), vec3(.42, .10, .05), pow(m, 5.) * .55));
  fc = mix(fc, rf, uRealmK);
  return mix(col, fc, 1. - exp(-od * (1. - .55 * uRealmK)));
}
`;
THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG\n varying vec3 vFogV;\n#endif`;
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG\n vFogV = mvPosition.xyz;\n#endif`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\n varying vec3 vFogV;\n${GL_FOG}\n#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG\n gl_FragColor.rgb = kFog(gl_FragColor.rgb, cameraPosition + vFogV * mat3(viewMatrix));\n#endif`;
scene.fog = new THREE.Fog(0x000000, 1, 100); // switches USE_FOG on; maths above replaces it

/* Patch a built-in material with our uniforms and optional GLSL hooks. */
const GL_REALM_CUT = `{ float rd = distance(wPos, uRealm.xyz) - uRealm.w; if (uRealm.w > 0. && rd < 0.) discard;
  if (uRealm.w > 0.) { vec3 rc = uRealmType > 1.5 ? vec3(.55, 2.2, 3.8) : (uRealmType > .5 ? vec3(3.6, .25, .28) : vec3(3.2, .9, .35)); totalEmissiveRadiance += rc * exp(-rd * 2.2); } }`;
/* The circle of paper lanterns lights the court as one analytic ring light. */
const GL_RING = `{ vec3 wn = normal * mat3(viewMatrix); float R = length(wPos.xz) + 1e-3; vec3 q = vec3(wPos.xz / R * 23.4, 3.7).xzy; vec3 d = q - wPos; float L = dot(d, d); d /= sqrt(L);
  float k = (.35 + .65 * max(dot(wn, d) * .7 + .3, 0.)) / (1. + L * .085); outgoingLight += diffuseColor.rgb * vec3(1., .36, .115) * k * 1.9 * (1. - uRealmK); }`;
function patch(mat, key, o = {}) {
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, G, o.u || {});
    let v = s.vertexShader, f = s.fragmentShader;
    v = v.replace('#include <common>', `#include <common>\n${o.vPars || ''}`);
    if (o.vMain) v = v.replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.vMain}`);
    if (o.vNormal) v = v.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${o.vNormal}`);
    if (o.vEnd) v = v.replace('#include <fog_vertex>', `#include <fog_vertex>\n${o.vEnd}`);
    f = f.replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${o.fPars || ''}`);
    const wp = `vec3 wPos = cameraPosition - vViewPosition * mat3(viewMatrix);\n`;
    f = f.replace('#include <map_fragment>', `${wp}\n#include <map_fragment>`);
    if (o.fColor) f = f.replace('#include <color_fragment>', `#include <color_fragment>\n${o.fColor}`);
    if (o.fRough) f = f.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${o.fRough}`);
    if (o.fNormal) f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.fNormal}`);
    f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${o.fEmis || ''}\n${o.world ? GL_REALM_CUT : ''}`);
    f = f.replace('#include <opaque_fragment>', `${o.fOut || ''}\n${o.world ? GL_RING : ''}\n#include <opaque_fragment>`);
    s.vertexShader = v; s.fragmentShader = f;
    if (o.done) o.done(s);
  };
  return mat;
}
const stdMat = (p, key, o) => patch(new THREE.MeshStandardMaterial(p), key, o);
function patchFog(mat) {
  if (!mat || mat.fog === false || mat.isShaderMaterial || mat.userData?._fogPatched) return mat;
  if (mat.onBeforeCompile && mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return mat;
  mat.userData = { ...mat.userData, _fogPatched: true };
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => (prevKey ? prevKey() + '_kfog' : 'kfog_' + mat.type);
  mat.onBeforeCompile = s => { Object.assign(s.uniforms, G); };
  return mat;
}
function patchGroupFog(root) {
  if (!root) return;
  root.traverse(o => {
    if (!o.isMesh || !o.material) return;
    if (Array.isArray(o.material)) o.material.forEach(patchFog);
    else patchFog(o.material);
  });
}
const shader = (vs, fs, u = {}, p = {}) => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: { ...G, ...u }, ...p });
const PREMUL = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };

/* ---------- bảy ấn chú ---------- */
const SIGNS = [
  { id: 'pyre',    k: '炎', name: 'Hỏa',    spell: 'Hỏa Liên',                  col: new THREE.Color(1.0, .34, .07),  css: '#ff7a35', cost: 11, cd: .42 },
  { id: 'thunder', k: '雷', name: 'Lôi',    spell: 'Thiên Châm',                col: new THREE.Color(.36, .62, 1.0),  css: '#8fc4ff', cost: 5,  cd: .17 },
  { id: 'frost',   k: '氷', name: 'Băng',   spell: 'Hàn Nha',                   col: new THREE.Color(.34, .88, 1.0),  css: '#9df0ff', cost: 14, cd: .62 },
  { id: 'wood',    k: '木', name: 'Mộc',    spell: 'Mộc Độn · Cọc Gỗ',          col: new THREE.Color(.28, .82, .32),  css: '#4cd964', cost: 13, cd: .50 },
  { id: 'earth',   k: '土', name: 'Thổ',    spell: 'Thổ Độn · Thổ Lưu Bích',    col: new THREE.Color(.84, .56, .22),  css: '#d89b48', cost: 14, cd: .72 },
  { id: 'gale',    k: '風', name: 'Phong',  spell: 'Liêm Phong',                col: new THREE.Color(.42, 1.0, .68),  css: '#a6f7c8', cost: 7,  cd: .26 },
  { id: 'void',    k: '蒼', name: 'Thương', spell: 'Thuận Chuyển · Thương',     col: new THREE.Color(.14, .48, 1.0),  css: '#3b9eff', cost: 24, cd: 1.05 },
  { id: 'red',     k: '赫', name: 'Hách',   spell: 'Nghịch Chuyển · Hách',      col: new THREE.Color(1.0, .14, .18),  css: '#ff3648', cost: 22, cd: .90 },
];
const FUSIONS = {
  '0-1': { name: 'Long Mạch Lôi Quang',  tip: 'Tia plasma hỏa lôi xuyên phá liên tục' },
  '0-2': { name: 'Địa Mạch Phun Trào',   tip: 'Mạch nước sôi nổ tung dưới chân địch' },
  '0-3': { name: 'Hoa Thụ Giới Giáng Lâm', tip: 'Rừng hoa phấn đỏ trói chân và thiêu đốt' },
  '0-5': { name: 'Hồng Lốc Xoáy',        tip: 'Cơn lốc lửa truy đuổi và hút kẻ địch' },
  '0-6': { name: 'Thiên Thạch Giáng',    tip: 'Triệu hồi sao băng giáng xuống mục tiêu' },
  '0-7': { name: 'Thiên Chiếu · Hắc Viêm', tip: 'Ngọn lửa đen bất diệt (giữ chuột để bắn tia)' },
  '1-2': { name: 'Băng Lôi Thiên Phạt',  tip: 'Sét băng giáng từ trời xuống kẻ địch' },
  '1-3': { name: 'Mộc Long Thuật',       tip: 'Rồng gỗ quấn chặt, làm choáng và hút chú lực' },
  '1-5': { name: 'Lôi Bộ',               tip: 'Hóa tia sét lao xuyên qua chiến trường' },
  '1-6': { name: 'Thiên Điểu · Chidori', tip: 'Lưỡi kiếm lôi điện đâm xuyên mọi vật cản' },
  '1-7': { name: 'Kỳ Lân Lôi Long',      tip: 'Rồng sét khổng lồ giáng xuống từ tầng mây' },
  '2-3': { name: 'Thụ Giới Giáng Đản',   tip: 'Rừng cây băng giá trồi lên đâm xuyên và đóng băng' },
  '2-5': { name: 'Bạch Tĩnh Phong',      tip: 'Luồng gió lạnh đóng băng diện rộng phía trước' },
  '2-6': { name: 'Ngưng Đọng Thời Gian', tip: 'Thời gian ngừng trôi, chỉ mình bạn chuyển động' },
  '2-7': { name: 'Băng Bạo Phá',         tip: 'Đóng băng tức thì rồi kích nổ đẩy văng' },
  '3-5': { name: 'Mộc Độn · Bố Đại',     tip: 'Bàn tay gỗ khổng lồ ép nghiền mục tiêu' },
  '3-6': { name: 'Minh Thần Môn',        tip: 'Cổng thần đỏ giáng xuống trấn áp kẻ địch' },
  '3-7': { name: 'Chân Sổ Thiên Thủ',    tip: 'Phật gỗ nghìn tay giáng bão quyền liên hoàn' },
  '5-6': { name: 'Phong Độn · Loa Toàn Hoàn', tip: 'Phi tiêu gió xoáy cắt nát mọi thứ trong vòm cầu' },
  '5-7': { name: 'Thần La Thiên Chinh',  tip: 'Sóng xung kích đẩy văng mọi mục tiêu xung quanh' },
  '6-7': { name: 'Hư Thức · Tử',         tip: 'Khối lượng ảo xóa sổ mọi thứ trên đường bay' },
  '0-4': { name: 'Dung Độn · Hỏa Sơn Bích', tip: 'Trụ núi lửa phun dung nham thiêu đốt mặt đất' },
  '1-4': { name: 'Từ Độn · Hắc Thiết Giáp', tip: 'Khiên cát sắt giảm 60% sát thương & bắn phản kim điện từ' },
  '2-4': { name: 'Kim Cương Băng Giáp',  tip: 'Giáp đá băng miễn choáng & đóng băng kẻ đấm cận chiến' },
  '3-4': { name: 'Ngũ Trùng La Sinh Môn', tip: 'Triệu hồi cổng quỷ La Sinh Môn chặn chiêu & nghiền nát địch' },
  '4-5': { name: 'Sa Độn · Tuyệt Đối Phòng Ngự', tip: 'Vòm cát chặn toàn bộ sát thương rồi bóp nát xung quanh' },
  '4-6': { name: 'Địa Bộc Thiên Tinh',   tip: 'Hút địch vào tiểu hành tinh đá rồi đập sập chấn động' },
  '4-7': { name: 'Phản Trọng Lực Hệ Thống', tip: 'Đè bẹp mọi địch & đạn trong 10m xuống đất, phá Thủ tức thì' },
};
const fuseKey = (a, b) => a < b ? `${a}-${b}` : `${b}-${a}`;
/* ============================================================
   Materials baked on the GPU at load: stone, timber, tile, bark, ground
   ============================================================ */
const GL_NOISE = /* glsl */`
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float vn(vec2 p, vec2 per){ vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); 
  #define W(o) h21(mod(i+o,per)+.5)
  return mix(mix(W(vec2(0,0)),W(vec2(1,0)),f.x),mix(W(vec2(0,1)),W(vec2(1,1)),f.x),f.y); }
float fb(vec2 p, vec2 per, int o){ float a=.5,s=0.,n=0.; for(int i=0;i<o;i++){ s+=a*vn(p,per); n+=a; p=p*2.+17.; per*=2.; a*=.5; } return s/n; }
float rid(vec2 p, vec2 per, int o){ float a=.5,s=0.,n=0.; for(int i=0;i<o;i++){ float v=1.-abs(vn(p,per)*2.-1.); s+=a*v*v; n+=a; p=p*2.+11.; per*=2.; a*=.5; } return s/n; }
vec3 vo(vec2 p, vec2 per){ vec2 i=floor(p), f=fract(p); float a=9.,b=9.,id=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), c=mod(i+g,per); vec2 r=g+h22(c+.5)-f; float d=dot(r,r); if(d<a){b=a;a=d;id=h21(c+3.7);} else if(d<b)b=d; } return vec3(sqrt(a),sqrt(b),id); }
`;
const VS_Q = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const quadScene = new THREE.Scene(), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)).setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)), null);
quad.frustumCulled = false; quadScene.add(quad);
function blit(mat, target, clear) { quad.material = mat; renderer.setRenderTarget(target); if (clear) renderer.clear(); renderer.render(quadScene, quadCam); }
const fsMat = (fs, u = {}, p = {}) => new THREE.ShaderMaterial({ vertexShader: VS_Q, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, ...p });
const aniso = Math.min(16, GPU_HW.maxAniso || renderer.capabilities.getMaxAnisotropy());
function rtTex(w, h, type = THREE.UnsignedByteType, o = {}) {
  const rt = new THREE.WebGLRenderTarget(w, h, { type, format: THREE.RGBAFormat, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: aniso, ...o });
  return rt;
}
function bake(fs, w, h = w, type, o) { const rt = rtTex(w, h, type, o), m = fsMat(GL_NOISE + 'varying vec2 vUv;\n' + fs); blit(m, rt); m.dispose(); return rt.texture; }
// height + colour + roughness from one description (cached to prevent duplicate VRAM bakes & mid-game stalls)
const _bakeSetCache = new Map();
function bakeSet(size, body, bump) {
  const cKey = `${size}|${bump.toFixed(2)}|${body.length}|${body.slice(0, 48)}`;
  if (_bakeSetCache.has(cKey)) return _bakeSetCache.get(cKey);
  const hf = GPU_HW.halfFloatType, hgt = rtTex(size, size, hf, { generateMipmaps: false, minFilter: THREE.LinearFilter });
  const src = GL_NOISE + 'varying vec2 vUv;\n' + body, a = fsMat(src + 'void main(){ gl_FragColor=vec4(H(vUv),0.,0.,1.); }'); blit(a, hgt);
  const map = rtTex(size, size, THREE.UnsignedByteType), c = fsMat(src + 'uniform sampler2D tH; void main(){ vec3 c; float r; float h=texture2D(tH,vUv).r; C(vUv,h,c,r); gl_FragColor=vec4(c,1.); }', { tH: { value: hgt.texture } }); blit(c, map);
  const orm = rtTex(size, size), d = fsMat(src + `uniform sampler2D tH; void main(){ vec3 c; float r; float h=texture2D(tH,vUv).r; C(vUv,h,c,r);
    float ao=0.; for(int i=0;i<16;i++){ float a=float(i)*2.4; vec2 o=vec2(cos(a),sin(a))*float(i+1)*.0011; ao+=clamp((texture2D(tH,vUv+o).r-h)*5.,0.,1.); }
    gl_FragColor=vec4(1.-ao/16.*.95, r, 0., 1.); }`, { tH: { value: hgt.texture } }); blit(d, orm);
  const nrm = rtTex(size, size), n = fsMat(`varying vec2 vUv; uniform sampler2D tH; uniform vec2 px; void main(){ float s=${bump.toFixed(3)};
    #define h(x,y) texture2D(tH,vUv+px*vec2(x,y)).r
    float dx=(h(1,-1)+2.*h(1,0)+h(1,1))-(h(-1,-1)+2.*h(-1,0)+h(-1,1)), dy=(h(-1,1)+2.*h(0,1)+h(1,1))-(h(-1,-1)+2.*h(0,-1)+h(1,-1));
    vec3 n=normalize(vec3(-dx*s,-dy*s,1.)); gl_FragColor=vec4(n*.5+.5,1.); }`, { tH: { value: hgt.texture }, px: { value: new THREE.Vector2(1 / size, 1 / size) } }); blit(n, nrm);
  [a, c, d, n].forEach(m => m.dispose()); hgt.dispose();
  const out = { map: map.texture, normalMap: nrm.texture, roughnessMap: orm.texture, aoMap: orm.texture };
  _bakeSetCache.set(cKey, out);
  return out;
}

const TEX = {};
const BODY = {
  // irregular flagstones, worn and cracked, moss in the joints
  paving: /* glsl */`
  vec4 stone(vec2 uv, out vec2 id){ vec2 w=(vec2(fb(uv*8.,vec2(8.),3),fb(uv*8.+3.,vec2(8.),3))-.5)*.016; uv+=w; float R=7.; float y=uv.y*R, row=mod(floor(y),R); float n=3.+floor(h11(row+2.)*2.99); float x=(uv.x+h11(row*7.+1.))*n; float c=mod(floor(x),n);
    float fx=fract(x), j=h21(vec2(c,row))*.0; id=vec2(c+row*13., row); vec2 f=vec2(fx,fract(y)); vec2 d=min(f,1.-f)*vec2(1./n,1./R); return vec4(min(d.x,d.y), f, n); }
  float H(vec2 uv){ vec2 id; vec4 s=stone(uv,id); float e=s.x; float r=h21(id); vec2 t=(h22(id+4.)-.5)*.10; float top=.62+.16*r+dot(s.yz-.5,t);
    float g=fb(uv*24.,vec2(24.),5), fine=fb(uv*96.,vec2(96.),3); vec3 v=vo(uv*22.,vec2(22.)); float pit=smoothstep(.17,.03,v.x)*step(.62,v.z);
    float cr=0.; if(h21(id+9.)>.52){ float q=rid(uv*5.+h22(id)*3.,vec2(5.),4); cr=smoothstep(.945,.985,q); }
    float edge=smoothstep(.0008,.0075+.004*g,e); top+= (g-.5)*.13+(fine-.5)*.05-pit*.09-cr*.20; float gap=.16+.18*fb(uv*40.,vec2(40.),3); return mix(gap,top,edge); }
  void C(vec2 uv,float h,out vec3 c,out float r){ vec2 id; vec4 s=stone(uv,id); float k=h21(id+1.7), g=fb(uv*10.,vec2(10.),5), f=fb(uv*70.,vec2(70.),3);
    c=mix(vec3(.085,.092,.100),vec3(.175,.178,.176),k); c=mix(c,vec3(.150,.132,.108),smoothstep(.5,.8,h21(id+6.))*.6); c*=.62+.5*g+.35*(f-.5);
    float m=smoothstep(.42,.22,h)+smoothstep(.55,.75,fb(uv*6.+5.,vec2(6.),4))*smoothstep(.012,.0,s.x-.010)*.8; vec3 moss=mix(vec3(.020,.030,.010),vec3(.055,.070,.020),f); c=mix(c,moss,clamp(m,0.,1.)*.9);
    r=.80+.16*(f-.5)-.12*g+.1*clamp(m,0.,1.); }`,
  ground: /* glsl */`
  float H(vec2 uv){ vec3 a=vo(uv*46.,vec2(46.)), b=vo(uv*90.+.3,vec2(90.)); float g=fb(uv*8.,vec2(8.),5); return .35*g+.42*(1.-a.x)*step(.35,a.z)+.22*(1.-b.x); }
  void C(vec2 uv,float h,out vec3 c,out float r){ vec3 a=vo(uv*46.,vec2(46.)); float g=fb(uv*7.,vec2(7.),5), f=fb(uv*64.,vec2(64.),3); c=mix(vec3(.040,.036,.030),vec3(.105,.098,.088),a.z*.8)*(.45+h); vec3 moss=mix(vec3(.016,.026,.008),vec3(.050,.066,.018),f); c=mix(c,moss,smoothstep(.46,.60,g)); r=.93; }`,
  wood: /* glsl */`
  float P(vec2 uv,out float id,out float e){ float x=uv.x*6.; id=mod(floor(x),6.); float f=fract(x); e=min(f,1.-f); return f; }
  float H(vec2 uv){ float id,e; P(uv,id,e); vec2 q=vec2(uv.x*60.+fb(uv*vec2(6.,3.),vec2(6.,3.),3)*5., uv.y*3.+id*3.1); float g=fb(vec2(q.x,q.y),vec2(60.,3.)*8.,4); float kn=vo(uv*vec2(6.,4.),vec2(6.,4.)).x; float cr=smoothstep(.72,.86,fb(vec2(uv.x*90.,uv.y*2.+id),vec2(90.,2.),3)); return mix(.1,.62+.26*(g-.5)-cr*.28-.1*smoothstep(.16,.0,kn),smoothstep(.0,.05,e)); }
  void C(vec2 uv,float h,out vec3 c,out float r){ float id,e; P(uv,id,e); float g=fb(vec2(uv.x*70.,uv.y*4.),vec2(70.,4.),4), b=fb(uv*5.,vec2(5.),4); c=mix(vec3(.30,.215,.150),vec3(.62,.48,.36),g)*(.68+.5*h11(id+3.))*(.55+.8*b)*(.35+h); r=.62+.25*b; }`,
  tile: /* glsl */`
  float H(vec2 uv){ float x=fract(uv.x*8.)-.5, row=uv.y*8., y=fract(row); float bar=sqrt(max(0.,1.-pow(x/.27,2.)))*.62; float pan=.18+.45*x*x; float c=max(bar,pan); float lip=smoothstep(0.,.10,y)*.10+.9; float step1=(1.-y)*.16; return (c+step1)*lip*(.97+.03*h21(vec2(floor(uv.x*8.),floor(row))))+.02*fb(uv*40.,vec2(40.),3); }
  void C(vec2 uv,float h,out vec3 c,out float r){ float k=h21(vec2(mod(floor(uv.x*8.),8.),mod(floor(uv.y*8.),8.))), g=fb(uv*8.,vec2(8.),5); c=vec3(.042,.048,.058)*(.6+.7*k)*(.5+.9*g); c=mix(c,vec3(.030,.040,.016),smoothstep(.60,.72,g)*.8); c*=mix(.35,1.,smoothstep(.1,.5,h)); r=.40+.34*g; }`,
  rock: /* glsl */`
  float H(vec2 uv){ float a=fb(uv*5.,vec2(5.),6), b=rid(uv*4.,vec2(4.),5); vec3 v=vo(uv*34.,vec2(34.)); return .55*a+.3*b+.12*smoothstep(.0,.35,v.x); }
  void C(vec2 uv,float h,out vec3 c,out float r){ float g=fb(uv*9.,vec2(9.),5), f=fb(uv*80.,vec2(80.),3); c=mix(vec3(.10,.102,.105),vec3(.25,.245,.235),g)*(.55+.6*h)*(.8+.4*f); c=mix(c,vec3(.040,.054,.018),smoothstep(.56,.70,fb(uv*4.+2.,vec2(4.),5))*.8); c=mix(c,vec3(.30,.31,.27),smoothstep(.70,.76,fb(uv*14.+7.,vec2(14.),4))*.5); r=.88; }`,
  bark: /* glsl */`
  float H(vec2 uv){ vec2 q=uv*vec2(12.,4.); q.x+=(fb(uv*vec2(4.,8.),vec2(4.,8.),3)-.5)*2.; return .75*rid(q,vec2(12.,4.),5)+.25*fb(uv*40.,vec2(40.),4); }
  void C(vec2 uv,float h,out vec3 c,out float r){ float g=fb(uv*6.,vec2(6.),4); c=mix(vec3(.030,.022,.017),vec3(.125,.098,.076),h)*(.6+.7*g); r=.92; }`,
};

function bakeTextures() {
  TEX.noise = bake(`void main(){ vec2 u=vUv; gl_FragColor=vec4(smoothstep(.22,.78,fb(u*5.,vec2(5.),6)), fb(u*20.+3.,vec2(20.),5), smoothstep(.25,.75,fb(u*9.+7.,vec2(9.),5)), rid(u*5.+1.,vec2(5.),5)); }`, 512);
  G.uNoise.value = TEX.noise;
}
/* particle atlas, 4x2: glow, smoke, flame, spark, ink, shard, petal, ring */
function bakeAtlas() {
  TEX.atlas = bake(/* glsl */`
  void main(){ vec2 g=vUv*vec2(4.,2.); vec2 c=floor(g); float i=c.x+c.y*4.; vec2 p=fract(g)*2.-1.; float r=length(p), a=0., d=0.; float an=atan(p.y,p.x);
    float n=fb(p*3.+i*7.+20.,vec2(999.),5), n2=fb(p*7.+i*3.+40.,vec2(999.),5);
    float rim=smoothstep(1.,.72,r);
    if(i<.5){ a=pow(max(0.,1.-r),2.4)+.6*exp(-r*r*60.); }
    else if(i<1.5){ float q=r+(n-.5)*1.15+(n2-.5)*.35; a=smoothstep(.95,.05,q)*rim; d=n2; }
    else if(i<2.5){ vec2 s=p; s.x*=1.+.55*(p.y+1.)*.5; s.x+=(fb(vec2(p.x*2.,p.y*2.)+9.,vec2(999.),3)-.5)*.7*(p.y+1.)*.5; float q=length(s*vec2(1.25,.95)+vec2(0.,.12))+(n-.5)*.95; a=smoothstep(.92,.05,q)*rim; d=n2; }
    else if(i<3.5){ a=pow(max(0.,1.-abs(p.y)*1.5),3.)*pow(max(0.,1.-abs(p.x)),1.1); a=max(a,exp(-dot(p*vec2(1.4,7.),p*vec2(1.4,7.))*2.)); a*=rim; }
    else if(i<4.5){ float q=r+(fb(vec2(cos(an),sin(an))*2.2+30.,vec2(999.),4)-.5)*1.3; a=smoothstep(.62,.55,q)*rim; float dr=vo(p*3.+20.,vec2(999.)).x; a=max(a,smoothstep(.20,.14,dr)*step(.5,r)*rim); d=n; }
    else if(i<5.5){ vec2 q=abs(p); float s=q.x*1.5+q.y*.80+.18*p.x*sign(p.y); a=smoothstep(.80,.74,s); d=.35+.65*step(0.,p.x+p.y*.18)*(.7+.3*n); }
    else if(i<6.5){ vec2 q=p; q.x*=1.55; float w=.62*(1.-pow(abs(q.y),2.2)); a=smoothstep(.04,-.02,abs(q.x)-w); float notch=smoothstep(.0,.05,length(vec2(p.x,p.y-1.))-.24); a*=notch; d=.65+.35*p.y+.2*(n-.5)-.25*smoothstep(.06,.0,abs(p.x)); }
    else { a=exp(-pow((r-.78)*13.,2.))+.25*smoothstep(.2,.78,r)*step(r,.78); }
    gl_FragColor=vec4(clamp(a,0.,1.),clamp(d,0.,1.),n,1.); }`, 1024, 512, THREE.UnsignedByteType, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
}
/* brush kanji: strip of five signs + realm, used on hands, banners, seals */
const BRUSH = '"Yuji Boku","Yuji Syuku","Hiragino Mincho ProN","Noto Serif JP",serif';
function glyphTextures() {
  const mk = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); draw(x, w, h); const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = aniso; return t; };
  TEX.glyph = mk(256 * 9, 256, (x) => { x.fillStyle = '#000'; x.fillRect(0, 0, 2304, 256); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `190px ${BRUSH}`; [...SIGNS.map(s => s.k), '界'].forEach((k, i) => x.fillText(k, i * 256 + 128, 136)); });
  HU.uGlyph.value = TEX.glyph;
  // the great seal drawn on the ground
  TEX.seal = mk(1024, 1024, (x, W) => {
    x.fillStyle = '#000'; x.fillRect(0, 0, W, W); x.translate(W / 2, W / 2); x.strokeStyle = x.fillStyle = '#fff'; const ring = (r, w) => { x.lineWidth = w; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.stroke(); };
    ring(496, 7); ring(478, 2.5); ring(392, 4); ring(384, 1.5); ring(250, 5); ring(150, 2.5); ring(140, 1);
    const T = '天地玄黄宇宙洪荒日月盈昃辰宿列張寒来暑往秋収冬蔵'; x.font = `58px ${BRUSH}`; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let i = 0; i < 24; i++) { x.save(); x.rotate(i / 24 * TAU); x.translate(0, -436); x.fillText(T[i], 0, 2); x.restore(); }
    x.lineWidth = 3.5; for (let k = 0; k < 2; k++) { x.beginPath(); for (let i = 0; i <= 5; i++) { const a = i * 2 * TAU / 5 - Math.PI / 2 + k * Math.PI; x[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 384, Math.sin(a) * 384); } x.stroke(); }
    for (let i = 0; i < 72; i++) { x.save(); x.rotate(i / 72 * TAU); x.fillRect(-1, -384, i % 6 ? 1.5 : 4, i % 6 ? 12 : 26); x.fillRect(-1, -250, i % 3 ? 1.5 : 3, i % 3 ? 8 : 18); x.restore(); }
    for (let i = 0; i < 5; i++) { const a = i * TAU / 5 - Math.PI / 2; x.save(); x.translate(Math.cos(a) * 318, Math.sin(a) * 318); x.fillStyle = '#000'; x.beginPath(); x.arc(0, 0, 44, 0, TAU); x.fill(); x.fillStyle = '#fff'; x.lineWidth = 3; x.stroke(); x.rotate(a + Math.PI / 2); x.font = `54px ${BRUSH}`; x.fillText(SIGNS[i].k, 0, 3); x.restore(); }
  });
  // long prayer banner
  TEX.banner = mk(256, 1024, (x, w, h) => { x.fillStyle = '#7d1014'; x.fillRect(0, 0, w, h); x.fillStyle = '#5a0a0d'; for (let i = 0; i < 260; i++) x.fillRect(0, rnd(h), w, rnd(1, 2.5)); x.strokeStyle = '#e8dcc4'; x.lineWidth = 6; x.strokeRect(16, 16, w - 32, h - 32); x.fillStyle = '#efe5cf'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `168px ${BRUSH}`; [...'五印封魔'].forEach((k, i) => x.fillText(k, w / 2, 150 + i * 240)); });
  TEX.plaque = mk(256, 384, (x, w, h) => { x.fillStyle = '#100b08'; x.fillRect(0, 0, w, h); x.strokeStyle = '#b98d3f'; x.lineWidth = 14; x.strokeRect(12, 12, w - 24, h - 24); x.fillStyle = '#d9ab52'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `150px ${BRUSH}`; x.fillText('結', w / 2, 118); x.fillText('印', w / 2, 276); });
  // maple leaf clump
  TEX.leaf = mk(512, 512, (x, W) => {
    const r = seeded(11); x.clearRect(0, 0, W, W);
    const leaf = (cx, cy, s, a, c) => { x.save(); x.translate(cx, cy); x.rotate(a); x.scale(s, s); x.fillStyle = c; x.beginPath(); const L = [[0, 1], [.62, .86], [1.12, .60], [1.72, .42], [2.35, .30]]; const pts = []; for (let i = -3; i <= 3; i++) { const an = i * .56, len = [1, .93, .74, .46][Math.abs(i)]; pts.push([an, len]); if (i < 3) pts.push([an + .28, .33]); } pts.forEach(([an, l], i) => { const X = Math.sin(an) * l, Y = -Math.cos(an) * l; i ? x.lineTo(X, Y) : x.moveTo(X, Y); }); x.lineTo(.05, .28); x.lineTo(0, .7); x.lineTo(-.05, .28); x.closePath(); x.fill(); x.strokeStyle = 'rgba(255,190,140,.25)'; x.lineWidth = .025; for (let i = -2; i <= 2; i++) { x.beginPath(); x.moveTo(0, .2); x.lineTo(Math.sin(i * .56) * .7, -Math.cos(i * .56) * .7); x.stroke(); } x.restore(); };
    for (let i = 0; i < 74; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 190, k = r(); leaf(W / 2 + Math.cos(a) * d, W / 2 + Math.sin(a) * d, 34 + r() * 26, r() * TAU, `rgb(${150 + k * 95 | 0},${18 + k * 52 | 0},${14 + k * 16 | 0})`); }
  }); TEX.leaf.colorSpace = THREE.SRGBColorSpace;
  // far cedars
  TEX.cedar = mk(256, 512, (x, w, h) => { const r = seeded(5); x.clearRect(0, 0, w, h); x.fillStyle = '#0b1210'; x.fillRect(w / 2 - 4, 40, 8, h - 40); for (let i = 0; i < 62; i++) { const t = i / 62, y = 14 + t * (h - 90), L = 8 + t * 92 * (.75 + r() * .4); for (const s of [-1, 1]) { const g = 9 + r() * 14 + t * 14; x.fillStyle = `rgb(${9 + r() * 12 | 0},${16 + r() * 15 | 0},${14 + r() * 10 | 0})`; x.beginPath(); x.moveTo(w / 2, y - g * .5); x.quadraticCurveTo(w / 2 + s * L * .6, y - 3, w / 2 + s * L, y + g + r() * 8); for (let k = 5; k >= 0; k--) x.lineTo(w / 2 + s * L * k / 6, y + g * .7 + (k % 2 ? 9 : -2) + r() * 7); x.fill(); } } }); TEX.cedar.colorSpace = THREE.SRGBColorSpace;
}
/* ============================================================
   Effects: particles, ground marks, lightning, ice, debris, meshes
   ============================================================ */
const FXU = { uSealK: { value: 0 }, uSealCol: { value: new THREE.Color(1, .34, .12) } };
const P_GLOW = 0, P_SMOKE = 1, P_FLAME = 2, P_SPARK = 3, P_INK = 4, P_SHARD = 5, P_PETAL = 6, P_RING = 7;
const C = (r, g, b) => new THREE.Color(r, g, b);
const COL = { white: C(1, 1, 1), smoke: C(.035, .034, .038), ash: C(.012, .011, .013), steam: C(.42, .50, .58), dust: C(.075, .080, .088), ink: C(.004, .003, .006), hot: C(1, .78, .38), fire: C(1, .30, .045), ember: C(1, .20, .02), deep: C(.45, .03, .01), bolt: C(.45, .68, 1), ice: C(.55, .90, 1), frost: C(.28, .52, .66), wind: C(.55, 1, .78), void: C(.14, .48, 1), voidHot: C(.68, .92, 1), red: C(1, .12, .16), redHot: C(1, .78, .68), purple: C(.62, .12, 1), purpleHot: C(.96, .68, 1), blood: C(.9, .06, .05), gold: C(1, .62, .22), wood: C(.26, .78, .30), bark: C(.34, .21, .11), leaf: C(.20, .74, .28), amaterasu: C(.05, .01, .02), amaterasuEdge: C(.96, .10, .14), earth: C(.84, .56, .22), earthHot: C(1.0, .74, .28) };

function ring(n, stride, names, geo) {        // interleaved ring buffer with partial uploads
  const a = new Float32Array(n * stride), b = new THREE.InstancedInterleavedBuffer(a, stride, 1); b.setUsage(THREE.DynamicDrawUsage);
  names.forEach((k, i) => geo.setAttribute(k, new THREE.InterleavedBufferAttribute(b, 4, i * 4)));
  let cap = n, head = 0, lo = n, hi = 0, full = false; geo.instanceCount = cap; for (let i = 0; i < n; i++) a[i * stride + 3] = 1e9;
  b.onUpload(() => { full = false; });       // ranges pile up until the GPU has taken them
  return {
    a,
    setCap(c) {
      cap = Math.max(1, Math.min(n, c | 0));
      geo.instanceCount = cap;
      if (head >= cap) { head = 0; full = true; }
      lo = Math.min(lo, cap); hi = Math.min(hi, cap);
    },
    clear() {
      for (let i = 0; i < n; i++) a[i * stride + 3] = 1e9;
      head = 0; lo = 0; hi = cap; full = true;
      b.clearUpdateRanges(); b.needsUpdate = true;
    },
    next() { const i = head; head = (head + 1) % cap; if (!head) full = true; lo = Math.min(lo, i); hi = Math.max(hi, i + 1); return i * stride; },
    flush() { if (lo >= hi) return; if (full) b.clearUpdateRanges(); else b.addUpdateRange(lo * stride, (hi - lo) * stride); b.needsUpdate = true; lo = cap; hi = 0; }
  };
}
const quadGeo = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };

class Particles {
  constructor(n, parent, ground = true) {
    const g = quadGeo(); this.r = ring(n, 24, ['a0', 'a1', 'a2', 'a3', 'a4', 'a5'], g);
    this.mesh = new THREE.Mesh(g, shader(/* glsl */`
      attribute vec4 a0,a1,a2,a3,a4,a5; uniform float uTime,uFogD; varying vec2 vU; varying vec3 vA,vB; varying float vK,vT,vAdd,vF,vY;
      void main(){ float t=uTime-a0.w; if(t<0.||a1.w<=0.||t>=a1.w){ gl_Position=vec4(2.,2.,2.,1.); return; } float k=t/a1.w;
        vec3 v=a1.xyz, p, vel; float dr=a5.y;
        if(a5.z<0.){ float e=k*k*(1.6-.6*k); vec3 d=a0.xyz-v; vec3 ax=normalize(cross(d,vec3(.31,1.,.17))+1e-4); p=mix(a0.xyz,v,e)+ax*sin(e*3.1416)*length(d)*(-a5.z); vel=-d; }
        else { float s=dr>0.?(1.-exp(-dr*t))/dr:t; p=a0.xyz+v*s; p.y-=.5*a5.x*t*t/(1.+dr*t*.35); vec3 q=a0.xyz*2.3+a2.z; p+=a5.z*t*vec3(sin(uTime*2.1+q.x+t*3.),cos(uTime*1.7+q.y+t*2.),sin(uTime*1.9+q.z+t*4.)); vel=v*exp(-dr*t); vel.y-=a5.x*t; }
        ${ground ? 'p.y=max(p.y,.03);' : ''}
        float sz=mix(a2.x,a2.y,1.-(1.-k)*(1.-k)); vec4 mv=viewMatrix*vec4(p,1.); vec2 c=position.xy*sz; float ro=a2.z+a2.w*t;
        if(a5.w>0.){ vec3 vv=mat3(viewMatrix)*vel; vec2 dir=vv.xy-mv.xy/mv.z*vv.z; float l=length(dir); dir=l>1e-4?dir/l:vec2(1.,0.); c=dir*c.x*(1.+a5.w*l)+vec2(-dir.y,dir.x)*c.y; }
        else c=mat2(cos(ro),sin(ro),-sin(ro),cos(ro))*c;
        mv.xy+=c; gl_Position=projectionMatrix*mv; vU=position.xy+.5; vA=a3.rgb; vB=a4.rgb; vT=a3.w; vAdd=a4.w; vK=k; vY=p.y+c.y; vF=exp(-uFogD*.55*length(mv.xyz)); }`,
      /* glsl */`uniform sampler2D tA; varying vec2 vU; varying vec3 vA,vB; varying float vK,vT,vAdd,vF,vY;
      void main(){ vec2 cell=vec2(mod(vT,4.),floor(vT/4.+.01)); vec4 t=texture2D(tA,(cell+clamp(vU,.01,.99))/vec2(4.,2.)); float a; vec3 c=mix(vA,vB,smoothstep(0.,.85,vK));
        bool soft=vT>.5&&vT<2.5||vT>3.5&&vT<4.5; 
        if(soft){ float er=vK*vK*.86; a=smoothstep(er,er+.42,t.r); a*=smoothstep(0.,.07,vK); if(vT>1.5&&vT<2.5){ float h=clamp((t.r-er)*1.35,0.,1.)*(.55+.75*t.g); c=mix(c*vec3(.42,.105,.03),c*vec3(.95,.62,.40),smoothstep(.12,.62,h)); c=mix(c,c*1.7,smoothstep(.62,1.,h)); } else c*=.55+.9*t.g; }
        else if(vT>4.5&&vT<6.5){ a=smoothstep(.35,.6,t.r)*(1.-smoothstep(.75,1.,vK)); c*=t.g; }
        else a=t.r*smoothstep(0.,.05,vK)*(1.-smoothstep(.45,1.,vK));
        ${ground ? 'a*=smoothstep(-.02,.30,vY)*.92+.08;' : ''} a*=mix(1.,vF,.8); if(a<.004) discard; gl_FragColor=vec4(c*a,a*(1.-vAdd)); }`, { tA: { value: TEX.atlas } }, PREMUL));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 10; this.maxN = n; this.setCap(Q.partScale ?? 1); parent.add(this.mesh);
  }
  setCap(scale = 1) {
    this.r.setCap(Math.max(256, Math.min(this.maxN, Math.round(this.maxN * scale))));
  }
  add(px, py, pz, vx, vy, vz, life, s0, s1, type, cA, kA, cB, kB, add, o) {
    const i = this.r.next(), a = this.r.a, G_ = G.uTime.value;
    a[i] = px; a[i + 1] = py; a[i + 2] = pz; a[i + 3] = G_ + (o?.delay || 0); a[i + 4] = vx; a[i + 5] = vy; a[i + 6] = vz; a[i + 7] = life;
    a[i + 8] = s0; a[i + 9] = s1; a[i + 10] = o?.rot ?? Math.random() * TAU; a[i + 11] = o?.spin ?? rnd(-1, 1); a[i + 12] = cA.r * kA; a[i + 13] = cA.g * kA; a[i + 14] = cA.b * kA; a[i + 15] = type;
    a[i + 16] = cB.r * kB; a[i + 17] = cB.g * kB; a[i + 18] = cB.b * kB; a[i + 19] = add; a[i + 20] = o?.g || 0; a[i + 21] = o?.drag || 0; a[i + 22] = o?.turb || 0; a[i + 23] = o?.st || 0;
  }
}
let PT, HP;   // world particles, hand particles
const dirR = (o = V3()) => { const z = rnd(-1, 1), a = rnd(TAU), r = Math.sqrt(1 - z * z); return o.set(Math.cos(a) * r, z, Math.sin(a) * r); };
const _d = V3(), _p = V3(), _c = new THREE.Color(), _scratchAlive = [], _domSmokeC = C(.28, .02, .03);
/* spray n particles from a point */
function burst(n, p, o) {
  n = Math.max(1, Math.round(n * (Q.partScale ?? 1)));
  for (let i = 0; i < n; i++) {
    dirR(_d); if (o.up) _d.y = Math.abs(_d.y) * o.up + (o.lift || 0); if (o.flat !== undefined) _d.y *= o.flat;
    const s = rnd(o.v0 ?? 1, o.v1 ?? 4), r = o.r || 0; let vx = _d.x * s, vy = _d.y * s, vz = _d.z * s; if (o.dir) { vx += o.dir.x * o.dv; vy += o.dir.y * o.dv; vz += o.dir.z * o.dv; }
    PT.add(p.x + _d.x * r, p.y + _d.y * r, p.z + _d.z * r, vx, vy, vz, rnd(o.l0 ?? .4, o.l1 ?? .9), rnd(o.s0 ?? .2, o.s1 ?? .5), o.e ?? .1, o.t ?? P_GLOW, o.a, o.ka ?? 1, o.b ?? o.a, o.kb ?? 0, o.add ?? 1, o);
  }
}

/* ---------- ground marks ---------- */
const D_SCORCH = 0, D_FROST = 1, D_SHOCK = 2, D_INK = 3, D_SEAL = 4, D_CRACK = 5, D_SLASH = 6, D_WARN = 7;
const decals = {
  build() {
    const g = quadGeo(); g.rotateX(-Math.PI / 2); this.r = ring(72, 12, ['a0', 'a1', 'a2'], g);
    this.mesh = new THREE.Mesh(g, shader(/* glsl */`attribute vec4 a0,a1,a2; uniform float uTime; varying vec2 vU; varying float vK,vT,vTy,vI; varying vec3 vC,vW;
      void main(){ float t=uTime-a0.w; if(t<0.||a1.z<=0.||t>=a1.z){ gl_Position=vec4(2.,2.,2.,1.); return; } float k=t/a1.z; float s=a1.x, c=cos(a1.y), n=sin(a1.y); vec3 q=position*s; q.xz=mat2(c,n,-n,c)*q.xz; vW=a0.xyz+q; vU=position.xz*2.; vK=k; vT=t; vTy=a1.w; vC=a2.rgb; vI=a2.w; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); gl_Position.z-=.0006*gl_Position.w; }`,
      /* glsl */`uniform sampler2D uNoise,tSeal; uniform float uTime; varying vec2 vU; varying float vK,vT,vTy,vI; varying vec3 vC,vW;
      void main(){ float r=length(vU), an=atan(vU.y,vU.x); if(r>1.) discard; vec3 c=vec3(0.); float a=0.; vec4 n=texture2D(uNoise,vW.xz*.22), m=texture2D(uNoise,vW.xz*.7+.3); float out_=1.-smoothstep(.6,1.,vK);
        if(vTy<.5){ float e=r+(n.r-.5)*.55; a=smoothstep(.86,.25,e)*.86*out_; float g=pow(m.a,5.)*smoothstep(.75,.1,e)*exp(-vT*1.1)*7.; c=vec3(.004)*a+vC*g; }
        else if(vTy<1.5){ float e=r+(n.r-.5)*.7; float cr=pow(m.a,3.)*.9+pow(n.a,6.); float f=smoothstep(.88,.35,e)*smoothstep(0.,.12,vK); a=f*(.42+.4*cr)*out_; c=vC*(.20+.85*cr)*a; }
        else if(vTy<2.5){ float R=1.-pow(max(1.-vK,0.),3.); float x=(r-R*.93)/(.02+.10*(1.-vK)); float w=exp(-x*x)+.28*smoothstep(R*.4,R*.93,r)*step(r,R*.93)*(1.-vK); c=vC*w*pow(max(1.-vK,0.),1.6)*vI*(.6+.8*m.r); }
        else if(vTy<3.5){ float g=smoothstep(0.,.25,vK)*(1.-smoothstep(.72,1.,vK)); float e=r+(texture2D(uNoise,vU*.35+vec2(uTime*.05,-uTime*.04)).r-.5)*.5; float x=g*.82; a=smoothstep(x,x-.12,e); c=vC*smoothstep(.10,.0,abs(e-x+.04))*g*1.6*vI; }
        else if(vTy<4.5){ float g=smoothstep(0.,.16,vK)*(1.-smoothstep(.75,1.,vK)); float s=min(1.,.5+vK*4.); vec2 u=vU/s; float A=uTime*.5; mat2 R=mat2(cos(A),-sin(A),sin(A),cos(A)); float q=length(u); if(q<1.){ float t=texture2D(tSeal,(q<.65?R*u:u*R)*.5+.5).r; c=vC*(t*2.6+.09*smoothstep(1.,.2,q))*g*vI; } }
        else if(vTy<5.5){ float s=texture2D(uNoise,vec2(an*.95,.17+vI)).r*.6+texture2D(uNoise,vec2(an*2.9,.5)).g*.4; float w=fract(an*1.9099+n.r*.6); float ln=smoothstep(.10*(1.-r)+.012,.0,abs(w-.5)*r)*step(r,s*1.25); float cc=ln; a=cc*.9*out_; c=vC*cc*exp(-vT*1.4)*5.; }
        else if(vTy<6.5){ float x=abs(vU.x), y=abs(vU.y); float w=.022*(1.-x*x); float l=smoothstep(w,w*.3,y); a=l*.85*out_; c=vC*l*exp(-vT*3.)*8.; }
        else { float g=smoothstep(0.,.1,vK); float f=step(r,vK); float e=smoothstep(.03,.0,abs(r-.97)); c=vC*(e*1.6+f*.26*(.6+.4*sin(r*26.-uTime*14.)))*g*vI; a=0.; }
        if(a+c.r+c.g+c.b<.003) discard; gl_FragColor=vec4(c,a); }`, { tSeal: { value: TEX.seal } }, { ...PREMUL, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.layers.set(NOREFL); scene.add(this.mesh);
  },
  add(type, x, z, size, life, col, k = 1, rot = rnd(TAU), y = .018) { const i = this.r.next(), a = this.r.a; a.set([x, y + Math.random() * .006, z, G.uTime.value, size, rot, life, type, col.r, col.g, col.b, k], i); },
};

/* ---------- lightning ---------- */
const _bSide = V3(), _bDir = V3(), _bVw = V3();
const bolts = {
  N: isTouch ? 34 : 60, S: 22, list: [], _pool: [],
  build() {
    const V = this.N * (this.S + 1) * 2, g = new THREE.BufferGeometry(), I = []; this.pos = new Float32Array(V * 3); this.uv = new Float32Array(V * 2); this.col = new Float32Array(V * 3);
    for (let b = 0; b < this.N; b++) for (let i = 0; i < this.S; i++) { const o = (b * (this.S + 1) + i) * 2; I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(I);
    this.mesh = new THREE.Mesh(g, shader(`attribute vec3 color; varying vec3 vC; varying vec2 vU; void main(){ vC=color; vU=uv; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`, `varying vec3 vC; varying vec2 vU; void main(){ float x=abs(vU.x); float core=smoothstep(.20,.05,x), gl=exp(-x*4.2)-.015; vec3 c=vC*gl*1.5+(vC*.35+.65)*core*3.6*max(vC.b,max(vC.r,vC.g)); gl_FragColor=vec4(max(c,0.)*vU.y,0.); }`, {}, { ...ADD, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 12; scene.add(this.mesh);
  },
  _free(b) { if (b?.buf && this._pool.length < this.N) this._pool.push(b.buf); if (b) b.buf = b.off = b.pts = null; },
  add(a, b, o = {}) { if (this.list.length >= this.N) this._free(this.list.shift()); const x = { a: a.clone ? a.clone() : a, b: b.clone(), w: o.w || .16, life: o.life || .22, t: 0, col: o.col || COL.bolt, k: o.k || 3, jag: o.jag ?? .14, live: o.live, seed: Math.random() * 99, buf: null, pts: null, off: null, re: 0, arc: o.arc || 0 }; this.list.push(x); if (o.forks) for (let i = 0; i < o.forks; i++) { const t = rnd(.15, .8), s = V3().lerpVectors(x.a, x.b, t), L = x.a.distanceTo(x.b) * rnd(.10, .28), e = s.clone().add(dirR(_d).multiplyScalar(L)).addScaledVector(_bDir.subVectors(x.b, x.a).normalize(), L * .7); this.add(s, e, { ...o, forks: 0, w: x.w * .55, k: x.k * .6, life: x.life * rnd(.5, .9) }); } return x; },
  update(dt) {
    const prevUsed = this.used || 0;
    let wIdx = 0;
    for (let i = 0; i < this.list.length; i++) { const b = this.list[i]; if ((b.t += dt) < b.life) this.list[wIdx++] = b; else this._free(b); }
    this.list.length = wIdx;
    if (wIdx === 0 && prevUsed === 0) { this.mesh.visible = false; return; }
    const S = this.S, P = this.pos, U = this.uv, K = this.col, side = _bSide, dir = _bDir, vw = _bVw, cp = camera.position;
    const lim = Math.max(wIdx, prevUsed);
    for (let n = 0; n < lim; n++) {
      const b = this.list[n], o0 = n * (S + 1) * 2;
      if (!b) { for (let i = 0; i < (S + 1) * 2; i++) { P[(o0 + i) * 3] = P[(o0 + i) * 3 + 1] = P[(o0 + i) * 3 + 2] = 0; U[(o0 + i) * 2 + 1] = 0; } continue; }
      if (b.live) b.live(b); b.re -= dt;
      if (!b.pts || b.re <= 0) {
        b.re = .045; const L = b.a.distanceTo(b.b);
        if (!b.buf) { b.buf = this._pool.pop() || { off: Array.from({ length: S + 1 }, () => V3()), pts: Array.from({ length: S + 1 }, () => V3()) }; b.off = b.buf.off; b.pts = b.buf.pts; }
        for (let i = 0; i <= S; i++) {
          const e = Math.sin(Math.PI * i / S) ** .6;
          dirR(b.off[i]).multiplyScalar(L * b.jag * e * rnd(.15, .62));
          if (i > 0) b.off[i].addScaledVector(b.off[i - 1], i % 4 ? .62 : .2);
        }
      }
      dir.subVectors(b.b, b.a); for (let i = 0; i <= S; i++) { b.pts[i].copy(b.a).addScaledVector(dir, i / S).add(b.off[i]); if (b.arc) b.pts[i].y += Math.sin(Math.PI * i / S) * b.arc; }
      const f = (1 - b.t / b.life) ** .8 * (Math.random() < .12 ? .4 : 1) * b.k;
      for (let i = 0; i <= S; i++) { const p = b.pts[i], q = b.pts[Math.min(S, i + 1)], r = b.pts[Math.max(0, i - 1)]; dir.subVectors(q, r); vw.subVectors(p, cp); side.crossVectors(dir, vw).normalize().multiplyScalar(b.w * (b.live ? .22 + .78 * i / S : 1 - .55 * i / S) * (1 + vw.length() * .022)); for (let s = 0; s < 2; s++) { const v = (o0 / 2 + i) * 2 + s, m = s ? 1 : -1; P[v * 3] = p.x + side.x * m; P[v * 3 + 1] = p.y + side.y * m; P[v * 3 + 2] = p.z + side.z * m; U[v * 2] = m; U[v * 2 + 1] = i === S ? 0 : 1; K[v * 3] = b.col.r * f; K[v * 3 + 1] = b.col.g * f; K[v * 3 + 2] = b.col.b * f; } }
    }
    this.used = wIdx; const g = this.mesh.geometry.attributes; g.position.needsUpdate = g.uv.needsUpdate = g.color.needsUpdate = true; this.mesh.visible = wIdx > 0;
  },
};

/* ---------- ice crystals that grow, hold and shatter ---------- */
const iceField = {
  build() {
    const N = isTouch ? 150 : 260, mk = seed => { const r = seeded(seed), n = 6, P = [], ringP = (y, R, ph) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU + ph, q = R * (.78 + r() * .4); return [Math.cos(a) * q, y, Math.sin(a) * q]; }); const A = ringP(-.1, .15, 0), B = ringP(.62, .135, .2), T = [.03, 1, -.02]; for (let i = 0; i < n; i++) { const j = (i + 1) % n; P.push(...A[i], ...B[i], ...A[j], ...A[j], ...B[i], ...B[j], ...B[i], ...T, ...B[j]); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g; };
    const g = mk(3); this.ia = new Float32Array(N * 4).fill(-99); g.setAttribute('aI', this.attr = new THREE.InstancedBufferAttribute(this.ia, 4).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.InstancedMesh(g, stdMat({ color: 0x9fd4ea, roughness: .09, metalness: .0, envMapIntensity: 1.6, transparent: true }, 'ice', {
      vPars: 'attribute vec4 aI; varying vec3 vL; varying float vG; uniform float uTimeV;', u: { uTimeV: G.uTime },
      vMain: `{ float t=uTimeV-aI.x; float g=clamp(t/.16,0.,1.); g=1.+2.9*pow(g-1.,3.)+1.9*pow(g-1.,2.); float o=smoothstep(aI.y-.35,aI.y,t); g*=t<0.||t>aI.y?0.:1.; transformed*=vec3(mix(.5,1.,g)*(1.-o*.7),g*(1.-o),mix(.5,1.,g)*(1.-o*.7))*step(.001,g); vL=position; vG=aI.z; }`,
      fPars: 'varying vec3 vL; varying float vG;', fColor: `{ float n=texture2D(uNoise,vL.xy*1.3+vG).a, m=texture2D(uNoise,vL.zy*2.1+vG).r; diffuseColor.rgb=mix(vec3(.05,.17,.25),vec3(.62,.82,.90),smoothstep(.25,.95,vL.y)*.6+pow(n,4.)*.7); diffuseColor.a=.93; }`,
      fEmis: `{ float f=pow(1.-saturate(dot(normal,normalize(vViewPosition))),2.2); float n=texture2D(uNoise,vL.xy*1.3+vG).a; totalEmissiveRadiance+=vec3(.12,.42,.62)*(f*1.1+pow(n,7.)*1.6+.10); }` }), N);
    this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = false; this.mesh.layers.set(NOREFL); this.N = N; this.h = 0; scene.add(this.mesh);
    const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < N; i++) this.mesh.setMatrixAt(i, z);
  },
  add(p, h, w, tilt, az, life = 2.4, delay = 0) { const i = this.h; this.h = (i + 1) % this.N; _e.set(tilt * Math.cos(az), rnd(TAU), tilt * Math.sin(az), 'ZXY'); _m.compose(p, _q.setFromEuler(_e), _v1.set(w, h, w)); this.mesh.setMatrixAt(i, _m); this.ia.set([G.uTime.value + delay, life, Math.random(), 0], i * 4); this.mesh.instanceMatrix.needsUpdate = this.attr.needsUpdate = true; },
  clear() { if (!this.ia) return; this.ia.fill(-99); this.h = 0; this.attr.needsUpdate = true; },
};

/* ---------- tumbling debris: ice chunks and stone ---------- */
const debris = {
  build() {
    const N = isTouch ? 90 : 180, g = new THREE.IcosahedronGeometry(.5, 0), p = g.attributes.position, r = seeded(9), M = {}; for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(2)).join(); const s = M[k] ||= .6 + r() * .7; p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * .8, p.getZ(i) * s); } g.computeVertexNormals();
    this.a = ['d0', 'd1', 'd2'].map(k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); g.setAttribute(k, a); return a; });
    for (let i = 0; i < N; i++) this.a[0].array[i * 4 + 3] = 1e9;
    this.mesh = new THREE.InstancedMesh(g, stdMat({ color: 0xffffff, roughness: .5 }, 'debris', { u: { uTimeV: G.uTime }, vPars: 'attribute vec4 d0,d1,d2; uniform float uTimeV; varying vec4 vD2; varying vec3 vL;', vNormal: `float dt=uTimeV-d0.w; vec3 dax=normalize(d1.xyz+vec3(.1,.3,.2)); float da=dt*(4.+d2.w*7.)*exp(-dt*.5); mat3 dR; { float c=cos(da),s=sin(da); vec3 a=dax; dR=mat3(c+a.x*a.x*(1.-c),a.y*a.x*(1.-c)+a.z*s,a.z*a.x*(1.-c)-a.y*s,a.x*a.y*(1.-c)-a.z*s,c+a.y*a.y*(1.-c),a.z*a.y*(1.-c)+a.x*s,a.x*a.z*(1.-c)+a.y*s,a.y*a.z*(1.-c)-a.x*s,c+a.z*a.z*(1.-c)); } objectNormal=dR*objectNormal;`,
      vMain: `{ float L=max(.01,1.6+d2.w); float k=dt/L; float sz=(dt<0.||k>1.)?0.:d1.w*(1.-smoothstep(.7,1.,k)); vec3 v=d1.xyz; float y=d0.y+v.y*dt-9.5*dt*dt; float tl=(v.y+sqrt(max(0.,v.y*v.y+38.*d0.y)))/19.; if(dt>tl){ float t2=dt-tl, vy=(19.*tl-v.y)*.34; y=max(0.,vy*t2-9.5*t2*t2); } float s=(1.-exp(-1.5*dt))/1.5; transformed=dR*(position*sz)+vec3(d0.x+v.x*s,y+sz*.25,d0.z+v.z*s); vD2=d2; vL=position; }`,
      fPars: 'varying vec4 vD2; varying vec3 vL;', fColor: 'diffuseColor.rgb=vD2.rgb*(.6+.8*texture2D(uNoise,vL.xy*.7+vD2.w).r);', fRough: 'roughnessFactor=vD2.b>vD2.r*1.3?.08:.9;', fEmis: 'if(vD2.b>vD2.r*1.3) totalEmissiveRadiance+=vec3(.10,.34,.50)*pow(1.-saturate(dot(normal,normalize(vViewPosition))),2.);' }), N);
    this.mesh.frustumCulled = false; this.mesh.layers.set(NOREFL); this.N = N; this.h = 0; scene.add(this.mesh); for (let i = 0; i < N; i++) this.mesh.setMatrixAt(i, _m.identity());
  },
  add(n, p, sp, up, size, col) { for (let i = 0; i < n; i++) { const k = this.h; this.h = (k + 1) % this.N; dirR(_d); this.a[0].array.set([p.x + _d.x * .3, Math.max(.1, p.y + _d.y * .3), p.z + _d.z * .3, G.uTime.value], k * 4); this.a[1].array.set([_d.x * sp * rnd(.4, 1), Math.abs(_d.y) * up * rnd(.5, 1) + up * .3, _d.z * sp * rnd(.4, 1), size * rnd(.4, 1.2)], k * 4); this.a[2].array.set([col.r, col.g, col.b, Math.random()], k * 4); } this.a.forEach(a => a.needsUpdate = true); },
  clear() { if (!this.a) return; for (let i = 0; i < this.N; i++) this.a[0].array[i * 4 + 3] = 1e9; this.h = 0; this.a[0].needsUpdate = true; },
};

/* ---------- short-lived meshes ---------- */
function disposeMeshSafe(c) {
  if (c.geometry && !c.geometry.userData?._shared) c.geometry.dispose();
  if (c.material) {
    const mats = Array.isArray(c.material) ? c.material : [c.material];
    for (const m of mats) {
      if (!m || m.userData?._shared) continue;
      if (m.map?.userData?._owned) m.map.dispose();
      m.dispose();
    }
  }
}
const fx = {
  list: [], geo: {}, mats: {},
  add(o, life, upd, end, onClear) { scene.add(o); const f = { o, life, t: 0, upd, end, onClear }; this.list.push(f); if (upd) upd(0, 0, f); return f; },
  mat(k) { // same compiled WebGLProgram via customProgramCacheKey; own uniform instances
    const s = this.mats[k], m = new THREE.ShaderMaterial(), u = {}; THREE.Material.prototype.copy.call(m, s); m.userData = { ...m.userData, _shared: false }; m.vertexShader = s.vertexShader; m.fragmentShader = s.fragmentShader; m.customProgramCacheKey = () => 'fx_' + k;
    for (const n in s.uniforms) { const v = s.uniforms[n].value; u[n] = G[n] ? s.uniforms[n] : { value: v?.clone ? v.clone() : v }; } m.uniforms = u; return m;
  },
  update(dt) { for (let i = this.list.length - 1; i >= 0; i--) { const f = this.list[i]; f.t += dt; const k = f.t / f.life; if (k >= 1 || f.dead) { if (f.end) f.end(f); else if (f.onClear) f.onClear(f); scene.remove(f.o); f.o.traverse(disposeMeshSafe); this.list.splice(i, 1); } else if (f.upd) f.upd(k, dt, f); } },
  clear() { for (const f of this.list) { f.dead = true; f.end = null; } this.update(0); },
  build() {
    const VSN = `varying vec3 vN,vV,vL; varying vec2 vU; void main(){ vL=position; vU=uv; vec4 w=modelMatrix*vec4(position,1.); vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }`;
    const g = this.geo; g.ball = new THREE.IcosahedronGeometry(1, 4); g.sph = new THREE.SphereGeometry(1, 32, 22); g.cyl = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).rotateX(Math.PI / 2).translate(0, 0, .5); g.plane = new THREE.PlaneGeometry(2, 2); g.circle = new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2); g.rock = new THREE.DodecahedronGeometry(.30, 0);
    { const n = 36, p = [], u = [], ix = []; for (let i = 0; i <= n; i++) { const t = i / n * 2 - 1, a = t * 1.28, w = .42 * (1 - t * t) ** .75; for (let s = 0; s < 2; s++) { const R = 1 - s * w; p.push(Math.sin(a) * R, 0, Math.cos(a) * R - .7); u.push(i / n, s); } if (i < n) { const o = i * 2; ix.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); } } g.cres = new THREE.BufferGeometry(); g.cres.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.cres.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.cres.setIndex(ix); g.cres.computeVertexNormals(); }
    { const pts = []; for (let i = 0; i <= 24; i++) { const y = i / 24; pts.push(new THREE.Vector2(.18 + .82 * y ** 1.35, y)); } g.funnel = new THREE.LatheGeometry(pts, 32); }
    for (const k in g) g[k].userData._shared = true;
    const M = this.mats, D = { side: THREE.DoubleSide };
    M.fire = shader(`uniform float uTime,uSeed; uniform sampler2D uNoise; varying float vH; varying vec3 vN,vV; void main(){ vec3 p=position; float n=textureLod(uNoise,p.xy*.32+vec2(uSeed,uTime*.55),0.).r*.55+textureLod(uNoise,p.zy*.75+vec2(uSeed*2.,-uTime*.9),0.).r*.45; vH=n; p*=1.+(n-.45)*.85; vec4 w=modelMatrix*vec4(p,1.); vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }`,
      `varying float vH; varying vec3 vN,vV; uniform float uK; uniform vec3 uCol; void main(){ float f=max(dot(vN,vV),0.); float h=vH*.8+f*.55; vec3 c=mix(uCol*.35,uCol*2.6,smoothstep(.35,.75,h)); c=mix(c,vec3(1.,.80,.45)*7.,smoothstep(.72,1.10,h)); float a=smoothstep(.0,.42,f)*uK; gl_FragColor=vec4(c*a,a*.75); }`, { uSeed: { value: 0 }, uK: { value: 1 }, uCol: { value: C(1, .30, .05) } }, PREMUL);
    M.goukaBall = shader(`uniform float uTime,uSeed; uniform sampler2D uNoise; varying vec3 vN,vV,vL; varying float vB; void main(){ vec3 p=position; float n1=textureLod(uNoise,p.xy*.38+vec2(uSeed,-uTime*.62),0.).r; float n2=textureLod(uNoise,p.zy*.68+vec2(uSeed*1.7,uTime*.95),0.).g; float b=n1*.6+n2*.4; vB=b; vL=p; p*=1.+(b-.5)*.16; vec4 w=modelMatrix*vec4(p,1.); vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }`,
      `uniform float uTime,uSeed,uK; uniform sampler2D uNoise; varying vec3 vN,vV,vL; varying float vB; void main(){ vec3 nrm=normalize(vN), vw=normalize(vV); float f=max(dot(nrm,vw),0.); vec3 lp=normalize(vL); float t1=texture2D(uNoise,lp.xy*.48+vec2(uSeed,-uTime*.55)).r; float t2=texture2D(uNoise,lp.yz*.86+vec2(-uTime*.82,uSeed*1.3)).g; float t3=texture2D(uNoise,lp.xz*1.45+vec2(uTime*1.15,-uTime*.75)).r; float turb=t1*.48+t2*.34+t3*.18; float heat=clamp(f*.72+turb*.58+vB*.18-.18,0.,1.35); vec3 deep=vec3(1.15,.14,.01); vec3 mid=vec3(2.35,.78,.06); vec3 hot=vec3(3.1,2.05,.52); vec3 core=vec3(3.6,3.2,1.65); vec3 c=mix(deep,mid,smoothstep(.15,.52,heat)); c=mix(c,hot,smoothstep(.48,.86,heat)); c=mix(c,core,smoothstep(.84,1.18,heat)); float rim=smoothstep(.02,.34,f+(turb-.5)*.30); float a=rim*uK; gl_FragColor=vec4(c*a,clamp(a*.92,0.,1.)); }`, { uSeed: { value: 0 }, uK: { value: 1 } }, PREMUL);
    M.goukaGlow = shader(VSN, `varying vec3 vN,vV,vL; uniform float uK,uTime,uSeed; uniform sampler2D uNoise; void main(){ float f=max(dot(normalize(vN),normalize(vV)),0.); float n=texture2D(uNoise,normalize(vL).xy*.6+vec2(uSeed,-uTime*.45)).r; float g=pow(f,2.35)*(.78+.36*n)*uK; vec3 c=mix(vec3(1.35,.32,.02),vec3(2.1,1.15,.22),pow(f,1.5)); gl_FragColor=vec4(c*g,0.); }`, { uK: { value: 1 }, uSeed: { value: 0 } }, { ...ADD, depthWrite: false });
    M.goukaGround = shader(
      `varying vec2 vU; varying vec3 vW; void main(){ vU=uv*2.-1.; vec4 wp=modelMatrix*vec4(position,1.); vW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }`,
      `uniform sampler2D uNoise; uniform float uTime, uCool; varying vec2 vU; varying vec3 vW;
      void main(){
        float r = length(vU);
        float edgeN = texture2D(uNoise, vW.xz * .26 + vec2(uTime * .05, -uTime * .04)).r;
        float d = r + (edgeN - .5) * .36;
        if (d > .98) discard;
        float f1 = texture2D(uNoise, vW.xz * .38 + vec2(uTime * .28, -uTime * .34)).r;
        float f2 = texture2D(uNoise, vW.xz * .85 - vec2(uTime * .45, uTime * .26)).g;
        float flame = clamp((f1 * .62 + f2 * .52) * (1.15 - r * .48) - uCool * .82, 0., 1.);
        vec3 ash = vec3(.07, .03, .02);
        vec3 fireCol = mix(vec3(1.15, .18, .02), vec3(2.8, 1.25, .24), smoothstep(.22, .84, flame));
        vec3 col = mix(ash, fireCol, smoothstep(.08, .56, flame));
        float alpha = smoothstep(.98, .66, d) * (1. - smoothstep(.76, 1., uCool));
        if (alpha < .02) discard;
        gl_FragColor = vec4(col, alpha);
      }`, { uCool: { value: 0 } }, { transparent: true, depthWrite: false }
    );
    M.lavaPool = shader(
      `varying vec2 vU; varying vec3 vW; void main(){ vU=uv*2.-1.; vec4 wp=modelMatrix*vec4(position,1.); vW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }`,
      `uniform sampler2D uNoise; uniform float uTime, uCool; varying vec2 vU; varying vec3 vW;
      void main(){
        float r = length(vU);
        float edgeN = texture2D(uNoise, vW.xz * .48).r;
        float d = r + (edgeN - .5) * .42;
        if (d > .98) discard;
        float flow = texture2D(uNoise, vW.xz * .62 + vec2(uTime * .14, -uTime * .18)).r * .6 + texture2D(uNoise, vW.xz * 1.35 - vec2(uTime * .24, uTime * .16)).g * .4;
        float crust = smoothstep(.58, .96, d) + smoothstep(.28, .85, uCool) * .72;
        float molten = clamp(flow * 1.25 - crust * .85, 0., 1.);
        vec3 darkRock = vec3(.06, .045, .04);
        vec3 hotLava = mix(vec3(.95, .14, .01), vec3(2.4, 1.02, .16), smoothstep(.18, .85, molten));
        vec3 col = mix(darkRock, hotLava, smoothstep(.08, .55, molten));
        float alpha = smoothstep(.98, .72, d) * (1. - smoothstep(.78, 1., uCool));
        if (alpha < .02) discard;
        gl_FragColor = vec4(col, alpha);
      }`, { uCool: { value: 0 } }, { transparent: true, depthWrite: false }
    );
    M.shell = shader(VSN, `varying vec3 vN,vV,vL; uniform vec3 uCol; uniform float uK,uPow,uTime; uniform sampler2D uNoise; void main(){ float f=pow(max(1.-abs(dot(normalize(vN),vV)),0.),uPow); float n=texture2D(uNoise,vL.xy*.5+uTime*.1).a; gl_FragColor=vec4(uCol*f*uK*(.6+.9*n),0.); }`, { uCol: { value: C(1, 1, 1) }, uK: { value: 1 }, uPow: { value: 2.4 } }, { ...ADD, ...D });
    M.cres = shader(VSN, `varying vec2 vU; uniform vec3 uCol; uniform float uK,uTime; uniform sampler2D uNoise; void main(){ float e=clamp(1.-vU.y,0.,1.); float n=texture2D(uNoise,vec2(vU.x*2.+uTime*3.,vU.y*.5)).r; float tip=smoothstep(0.,.18,vU.x)*smoothstep(1.,.82,vU.x); float a=(pow(e,5.)*3.+pow(e,1.4)*smoothstep(.25,.75,n)*.9)*tip*uK; gl_FragColor=vec4((uCol*1.4+pow(e,8.)*vec3(2.4))*a,a*.12); }`, { uCol: { value: COL.wind.clone() }, uK: { value: 1 } }, { ...PREMUL, ...D });
    M.beam = shader(`varying vec2 vU; varying vec3 vN,vV; uniform float uTime,uW; uniform sampler2D uNoise; void main(){ vU=vec2(uv.x,position.z); vec3 p=position; float n=textureLod(uNoise,vec2(uv.x*2.,position.z*2.-uTime*2.4),0.).r; p.xy*=1.+(n-.5)*uW; p.xy*=smoothstep(0.,.05,position.z)*.7+.3; vec4 w=modelMatrix*vec4(p,1.); vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }`,
      `varying vec2 vU; varying vec3 vN,vV; uniform vec3 uCol,uCore; uniform float uTime,uK,uLen; uniform sampler2D uNoise; void main(){ float f=abs(dot(normalize(vN),vV)); float n=texture2D(uNoise,vec2(vU.x*1.+uTime*.3,vU.y*uLen*.10-uTime*3.6)).r, m=texture2D(uNoise,vec2(vU.x*3.-uTime*.4,vU.y*uLen*.24-uTime*5.)).a; float a=pow(max(f,0.),1.3)*(.35+.9*smoothstep(.3,.8,n)+pow(m,3.)*1.3); vec3 c=mix(uCol*2.2,uCore*6.,smoothstep(.75,1.7,a+f*.5)); gl_FragColor=vec4(c*a*uK*smoothstep(0.,.02,vU.y),0.); }`, { uCol: { value: C(1, .3, .1) }, uCore: { value: C(1, .9, .8) }, uK: { value: 1 }, uLen: { value: 20 }, uW: { value: .5 } }, { ...ADD, ...D });
    M.funnel = shader(`varying vec2 vU; varying vec3 vN,vV; uniform float uTime,uSeed; void main(){ vU=uv; vec3 p=position; float y=position.y; p.x+=sin(y*4.+uTime*3.+uSeed)*.16*y; p.z+=cos(y*3.4+uTime*2.6+uSeed)*.16*y; vec4 w=modelMatrix*vec4(p,1.); vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }`,
      `varying vec2 vU; varying vec3 vN,vV; uniform vec3 uCol,uCore; uniform float uTime,uK,uSeed; uniform sampler2D uNoise; void main(){ float n=texture2D(uNoise,vec2(vU.x*2.+uTime*1.15+vU.y*.8,vU.y*.9-uTime*.7+uSeed)).r, m=texture2D(uNoise,vec2(vU.x*4.+uTime*2.1+vU.y*1.6,vU.y*1.7-uTime*1.1)).r; float h=n*.62+m*.5; float a=smoothstep(.44+vU.y*.16,.80,h)*smoothstep(0.,.05,vU.y)*smoothstep(1.,.62,vU.y); float f=abs(dot(normalize(vN),vV)); a*=.35+.65*f; vec3 c=mix(uCol*.85,uCore*2.4,smoothstep(.80,1.10,h)); gl_FragColor=vec4(c*a*uK,a*.45*uK); }`, { uCol: { value: C(1, .115, .02) }, uCore: { value: C(1, .50, .14) }, uK: { value: 1 }, uSeed: { value: 0 } }, { ...PREMUL, ...D });
    M.hole = shader(VSN, `varying vec3 vN,vV; uniform float uK; uniform vec3 uCol; void main(){ float f=1.-abs(dot(normalize(vN),vV)); float rim=pow(max(f,0.),5.)*4.; gl_FragColor=vec4(uCol*rim*uK,uK); }`, { uK: { value: 1 }, uCol: { value: COL.void.clone() } }, PREMUL);
    M.disk = shader(`varying vec2 vU; void main(){ vU=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`, `varying vec2 vU; uniform float uTime,uK; uniform vec3 uCol,uCore; uniform sampler2D uNoise; void main(){ float r=length(vU), a=atan(vU.y,vU.x); if(r>1.) discard; float s=a*.159155*2.+uTime*(1.1/(r+.25))+r*1.6; float n=texture2D(uNoise,vec2(s,r*.7)).r*.6+texture2D(uNoise,vec2(s*2.,r*1.9)).a*.5; float m=smoothstep(.30,.40,r)*pow(max(1.-r,0.),1.35)*3.2; float q=m*smoothstep(.28,.9,n); vec3 c=mix(uCol*1.8,uCore*5.,smoothstep(.5,.34,r)*n); gl_FragColor=vec4(c*q*uK,q*.2*uK); }`, { uK: { value: 1 }, uCol: { value: COL.void.clone() }, uCore: { value: COL.voidHot.clone() } }, { ...PREMUL, ...D });
    M.cut = shader(`varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`, `varying vec2 vU; uniform float uK; uniform vec3 uCol; void main(){ float x=vU.x*2.-1., y=abs(vU.y*2.-1.); float w=(1.-x*x); float c=smoothstep(w*.16+.001,0.,y), g=exp(-y*9./max(w,.05))*w; gl_FragColor=vec4((vec3(1.)*c*4.+uCol*g*1.8)*uK,0.); }`, { uK: { value: 1 }, uCol: { value: COL.wind.clone() } }, { ...ADD, ...D });
    M.pillar = shader(VSN, `varying vec2 vU; varying vec3 vN,vV; uniform float uTime,uK; uniform vec3 uCol; uniform sampler2D uNoise; void main(){ float f=abs(dot(normalize(vN),vV)); float n=texture2D(uNoise,vec2(vU.x*2.,vU.y*1.2-uTime*1.9)).r*.6+texture2D(uNoise,vec2(vU.x*5.,vU.y*2.6-uTime*3.)).r*.5; float a=smoothstep(.40+vU.y*.30,.92,n)*pow(max(f,0.),1.6)*smoothstep(1.,.45,vU.y)*uK*.62; gl_FragColor=vec4(uCol*a*(.45+.8*n),a*.6); }`, { uK: { value: 1 }, uCol: { value: COL.steam.clone() } }, { ...PREMUL, ...D });
    for (const k in M) { M[k].customProgramCacheKey = () => 'fx_' + k; M[k].userData._shared = true; }
  },
};
const mesh = (g, m, p, s = 1) => { const o = new THREE.Mesh(fx.geo[g], m); if (p) o.position.copy(p); o.scale.setScalar(s); o.frustumCulled = false; o.renderOrder = 11; return o; };
const faceCam = o => o.quaternion.copy(camera.quaternion);

/* ---------- screen-space warps ---------- */
const warps = [];
function warp(pos, r0, r1, k, life, type = 0) { if (warps.length > 5) warps.shift(); const w = { pos, r0, r1, k, life, t: 0, type }; warps.push(w); return w; }
function updateWarps(dt) {
  for (let i = warps.length - 1; i >= 0; i--) { const w = warps[i]; w.t += dt; if (w.t >= w.life || w.dead) warps.splice(i, 1); }
  for (let i = 0; i < 6; i++) { const w = warps[i], u = PU.uDist.value[i]; if (!w) { u.w = 0; continue; } const k = w.t / w.life; _p.copy(w.pos).project(camera); if (_p.z > 1) { u.w = 0; continue; } const d = Math.max(.5, camera.position.distanceTo(w.pos)), s = 1 / (2 * d * Math.tan(camera.fov * D2R / 2)); u.set(_p.x * .5 + .5, _p.y * .5 + .5, lerp(w.r0, w.r1, easeOut(k)) * s, w.type ? w.k * smooth(0, .12, k) * (1 - smooth(.9, 1, k)) : w.k * (1 - k)); PU.uDistT.value[i] = w.type; }
}

/* ---------- impact feedback ---------- */
const feel = { trauma: 0, stop: 0, slow: 1, slowT: 0, impact: 0, fov: 0, lines: 0, white: 0, aberr: 0, blur: 0, roll: 0, flashes: !calm };
const shake = x => feel.trauma = Math.min(1, feel.trauma + x);
const hitStop = s => feel.stop = Math.max(feel.stop, s);
const slowmo = (k, s) => { feel.slow = k; feel.slowT = s; };
function impactFrame(pos, col, s = .085) { if (!feel.flashes) { feel.white = Math.max(feel.white, .10); return; } feel.impact = 1; feel.impactD = 1 / s; PU.uImpCol.value.copy(col).multiplyScalar(.9); if (pos) { _p.copy(pos).project(camera); PU.uImpC.value.set(clamp(_p.x * .5 + .5), clamp(_p.y * .5 + .5)); } else PU.uImpC.value.set(.5, .5); }

function buildVfx() { PT = new Particles(Q.parts, scene); HP = new Particles(500, handScene, false); decals.build(); bolts.build(); iceField.build(); debris.build(); fx.build(); }
function updateVfx(dt) { PT.r.flush(); HP.r.flush(); decals.r.flush(); bolts.update(dt); fx.update(dt); updateWarps(dt); }
/* ============================================================
   The shrine: sky, wet stone, timber halls, trees, weather
   ============================================================ */
let ARENA = 52;
const ONLINE_TEX_BASE = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r180/examples/textures/';
const ONLINE_TEX = {
  waternormals: 'waternormals.jpg',
  woodMap: 'hardwood2_diffuse.jpg',
  woodBump: 'hardwood2_bump.jpg',
  woodRough: 'hardwood2_roughness.jpg',
  brickMap: 'brick_diffuse.jpg',
  brickBump: 'brick_bump.jpg',
  brickRough: 'brick_roughness.jpg',
  grassMap: 'terrain/grasslight-big.jpg',
  asphaltMap: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_diff_1k.jpg',
  asphaltNorm: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_nor_gl_1k.jpg',
  asphaltRough: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_rough_1k.jpg',
};
const _onlineTexCache = new Map();
const _onlineLoader = new THREE.TextureLoader();
_onlineLoader.setCrossOrigin('anonymous');
function applyOnlineTex(mat, prop, key, rx = 1, ry = 1, isSrgb = false) {
  const raw = ONLINE_TEX[key] || key;
  const url = /^https?:\/\//.test(raw) ? raw : ONLINE_TEX_BASE + raw;
  const assign = tex => {
    const t = tex.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    if (isSrgb) t.colorSpace = THREE.SRGBColorSpace;
    t.userData._sharedTex = true;
    t.needsUpdate = true;
    mat[prop] = t;
    mat.needsUpdate = true;
  };
  if (_onlineTexCache.has(url)) {
    const cached = _onlineTexCache.get(url);
    if (cached) assign(cached);
    return;
  }
  _onlineTexCache.set(url, null);
  _onlineLoader.load(url, tex => {
    _onlineTexCache.set(url, tex);
    assign(tex);
  }, undefined, () => { _onlineTexCache.delete(url); });
}
let activeMapId = 'shrine';
const mapGroups = { shrineBase: new THREE.Group(), shrineExt: null, shibuya: null };
const mapColliders = { shrineBase: [], shrineExt: [], shibuya: [] };
function captureShrineBase() {
  if (mapGroups.shrineBase.parent) return;
  const keep = world.children.filter(c => c !== envFx.rain);
  for (const c of keep) mapGroups.shrineBase.add(c);
  world.add(mapGroups.shrineBase);
  mapColliders.shrineBase = colliders.map(c => ({ ...c }));
}
function buildShrineExt() {
  if (mapGroups.shrineExt) return;
  const grp = new THREE.Group();
  const cols = [];
  const addCol = (x, z, r) => cols.push({ x, z, r });
  const R = 75;
  // Outer grass ring with online PBR grass texture
  const outerGrassMat = new THREE.MeshStandardMaterial({ color: 0x263521, roughness: .95, metalness: 0 });
  applyOnlineTex(outerGrassMat, 'map', 'grassMap', 18, 18, true);
  const outerGrass = new THREE.Mesh(new THREE.RingGeometry(52, 88, 64), outerGrassMat);
  outerGrass.rotation.x = -Math.PI / 2; outerGrass.position.y = .02; outerGrass.receiveShadow = true;
  outerGrass.layers.set(NOREFL);
  grp.add(outerGrass);
  // Pond at Southwest (-42, 34) with waternormals
  const pondMat = new THREE.MeshStandardMaterial({ color: 0x0b2232, roughness: .14, metalness: .35, bumpScale: .08, envMapIntensity: 1.6 });
  applyOnlineTex(pondMat, 'normalMap', 'waternormals', 3, 3, false);
  const pond = new THREE.Mesh(new THREE.CircleGeometry(13.5, 36), pondMat);
  pond.rotation.x = -Math.PI / 2; pond.position.set(-42, .06, 34);
  const pondRim = new THREE.Mesh(new THREE.RingGeometry(13.2, 14.8, 36), new THREE.MeshStandardMaterial({ color: 0x3b3d40, roughness: .92 }));
  pondRim.rotation.x = -Math.PI / 2; pondRim.position.set(-42, .05, 34);
  grp.add(pond, pondRim);
  // Arched wooden bridge across the pond
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7b5236, roughness: .82, bumpScale: .05 });
  applyOnlineTex(woodMat, 'map', 'woodMap', 3, 1.5, true);
  applyOnlineTex(woodMat, 'bumpMap', 'woodBump', 3, 1.5, false);
  applyOnlineTex(woodMat, 'roughnessMap', 'woodRough', 3, 1.5, false);
  const railMat = new THREE.MeshStandardMaterial({ color: 0xb82818, roughness: .65 });
  for (let i = -5; i <= 5; i++) {
    const t = i / 5;
    const bx = -42 + i * 2.4, by = .18 + (1 - t * t) * 1.15;
    const plank = new THREE.Mesh(new THREE.BoxGeometry(2.45, .18, 4.2), woodMat);
    plank.position.set(bx, by, 34); plank.rotation.z = -t * .18;
    plank.castShadow = false; plank.receiveShadow = true; grp.add(plank);
    if (Math.abs(i) % 2 === 1) {
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(.18, 1.15, .18), railMat);
        post.position.set(bx, by + .58, 34 + s * 1.98); grp.add(post);
      }
    }
  }
  for (const s of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(25, .12, .14), railMat);
    r.position.set(-42, 1.45, 34 + s * 1.98); grp.add(r);
  }
  // Bell Tower (Shōrō) at Southeast (44, 36)
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x45474a, roughness: .9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: .72, metalness: .15 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0x9c7b38, roughness: .35, metalness: .88 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.4, 10.5), stoneMat);
  base.position.set(44, .7, 36); base.receiveShadow = base.castShadow = true; grp.add(base);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(9.6, .2, 9.6), woodMat);
  deck.position.set(44, 1.45, 36); grp.add(deck);
  for (const ox of [-3.6, 3.6]) for (const oz of [-3.6, 3.6]) {
    const pil = new THREE.Mesh(new THREE.CylinderGeometry(.28, .34, 5.4, 12), railMat);
    pil.position.set(44 + ox, 4.2, 36 + oz); pil.castShadow = true; grp.add(pil);
  }
  const twRoof = new THREE.Mesh(new THREE.ConeGeometry(8.2, 3.6, 4), roofMat);
  twRoof.position.set(44, 8.6, 36); twRoof.rotation.y = Math.PI / 4; twRoof.castShadow = true; grp.add(twRoof);
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(.75, 1.15, 2.2, 16), goldMat);
  bell.position.set(44, 4.6, 36); bell.castShadow = true; grp.add(bell);
  addCol(44, 36, 5.4);
  // Bamboo grove (InstancedMesh) around outer perimeter 58..73m
  const bamCount = 110;
  const bamGeo = new THREE.CylinderGeometry(.13, .19, 13.5, 6);
  const bamMat = new THREE.MeshStandardMaterial({ color: 0x2f5a2c, roughness: .72 });
  const bam = new THREE.InstancedMesh(bamGeo, bamMat, bamCount);
  const m4 = new THREE.Matrix4(), rng = seeded(88);
  let placed = 0;
  for (let i = 0; i < bamCount * 2 && placed < bamCount; i++) {
    const a = rng() * TAU, d = 58.5 + rng() * 14.5;
    const x = Math.sin(a) * d, z = Math.cos(a) * d;
    if (Math.abs(x) < 9 || Math.abs(z) < 9) continue;
    if (Math.hypot(x + 42, z - 34) < 16 || Math.hypot(x - 44, z - 36) < 11) continue;
    const hScale = .75 + rng() * .65;
    m4.makeRotationZ((rng() - .5) * .08).setPosition(x, 6.2 * hScale, z);
    m4.scale(V3(1, hScale, 1));
    bam.setMatrixAt(placed++, m4);
  }
  bam.count = placed; bam.castShadow = false; bam.receiveShadow = true; bam.layers.set(NOREFL); grp.add(bam);
  // 4 outer Torii gates at cardinal points
  const tSpots = [[0, -64, 0], [0, 64, 0], [-60, 0, Math.PI / 2], [60, 0, Math.PI / 2]];
  const blkMat = new THREE.MeshStandardMaterial({ color: 0x18161a, roughness: .6 });
  for (const [tx, tz, ry] of tSpots) {
    const tg = new THREE.Group();
    for (const s of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(.34, .42, 7.6, 12), railMat);
      col.position.set(s * 3.8, 3.8, 0); tg.add(col);
      addCol(tx + s * 3.8 * Math.cos(ry), tz - s * 3.8 * Math.sin(ry), .6);
    }
    const bar1 = new THREE.Mesh(new THREE.BoxGeometry(9.6, .5, .45), railMat); bar1.position.set(0, 6.2, 0);
    const bar2 = new THREE.Mesh(new THREE.BoxGeometry(11.4, .42, .85), blkMat); bar2.position.set(0, 7.8, 0);
    tg.add(bar1, bar2); tg.position.set(tx, 0, tz); tg.rotation.y = ry; grp.add(tg);
  }
  // Outer Tobari veil matching 75m arena
  const veil = new THREE.Mesh(
    new THREE.CylinderGeometry(R + 1.5, R + 1.5, 28, 64, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x5c2498, transparent: true, opacity: .14, side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  veil.position.y = 14; veil.layers.set(NOREFL); grp.add(veil);
  mergeStaticGroup(grp, new Set([outerGrass, veil]));
  patchGroupFog(grp);
  grp.visible = false;
  world.add(grp);
  mapGroups.shrineExt = grp;
  mapColliders.shrineExt = cols;
}
const shibuyaMixers = [];
let _tokyoLoadGen = 0;
function disposeObjectTree(root, disposeTex = false) {
  if (!root) return;
  const mats = new Set(), geos = new Set(), texs = new Set();
  root.traverse(o => {
    if (o.skeleton) o.skeleton.dispose();
    if (o.geometry && !o.geometry.userData?._shared) geos.add(o.geometry);
    if (o.material) {
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of list) if (m && !m.userData?._shared) mats.add(m);
    }
  });
  for (const m of mats) {
    if (disposeTex) {
      for (const k in m) {
        const v = m[k];
        if (v?.isTexture && !v.userData?._sharedTex) texs.add(v);
      }
    }
    m.dispose?.();
  }
  for (const t of texs) t.dispose?.();
  for (const g of geos) g.dispose?.();
}
function disposeShibuyaMap() {
  _tokyoLoadGen++;
  for (const mx of shibuyaMixers) { mx.stopAllAction(); mx.uncacheRoot(mx.getRoot()); }
  shibuyaMixers.length = 0;
  if (mapGroups.shibuya) {
    world.remove(mapGroups.shibuya);
    disposeObjectTree(mapGroups.shibuya, true);
    mapGroups.shibuya = null;
  }
  if (_shibuyaTex) {
    const walk = v => {
      if (!v) return;
      if (v.isTexture) v.dispose();
      else if (Array.isArray(v)) v.forEach(walk);
      else if (typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(_shibuyaTex);
    _shibuyaTex = null;
  }
}
function disposeShrineExt() {
  if (!mapGroups.shrineExt) return;
  world.remove(mapGroups.shrineExt);
  disposeObjectTree(mapGroups.shrineExt, false);
  mapGroups.shrineExt = null;
}
let _shibuyaTex = null;
function makeShibuyaTextures() {
  if (_shibuyaTex) return _shibuyaTex;
  const facades = [];
  const makeFacade = mode => {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 512;
    const ctx = cv.getContext('2d');
    const em = document.createElement('canvas'); em.width = 512; em.height = 512;
    const ex = em.getContext('2d');
    const r = seeded(mode === 0 ? 101 : mode === 1 ? 202 : mode === 2 ? 303 : 404);
    ctx.fillStyle = mode === 2 ? '#343a48' : mode === 1 ? '#232630' : mode === 3 ? '#1e1c24' : '#132030';
    ctx.fillRect(0, 0, 512, 512);
    ex.fillStyle = '#000'; ex.fillRect(0, 0, 512, 512);
    const cols = mode === 0 ? 14 : mode === 1 ? 8 : mode === 2 ? 12 : 6;
    const rows = mode === 0 ? 18 : mode === 1 ? 12 : mode === 2 ? 16 : 10;
    const cw = 512 / cols, ch = 512 / rows;

    if (mode === 0) {
      // QFront / Tsutaya glass curtain wall with warm lit interior floors & retail shelves
      for (let j = 0; j < rows; j++) {
        const floorLit = j >= rows - 3 || r() < .72;
        if (floorLit) {
          const glow = j >= rows - 2 ? '#fff2d0' : (r() < .5 ? '#ffdca0' : '#a8e2ff');
          ctx.fillStyle = j >= rows - 2 ? '#4a4030' : '#263448';
          ctx.fillRect(0, j * ch + 2, 512, ch - 4);
          const grad = ctx.createLinearGradient(0, j * ch, 0, (j + 1) * ch);
          grad.addColorStop(0, glow); grad.addColorStop(0.55, j >= rows - 2 ? '#ffcf86' : '#58708e'); grad.addColorStop(1, '#1a2230');
          ctx.fillStyle = grad; ctx.fillRect(0, j * ch + 3, 512, ch - 6);
          ex.fillStyle = glow;
          for (let i = 0; i < cols; i++) {
            if (r() < .78) ex.fillRect(i * cw + 3, j * ch + 4, cw - 6, ch * .52);
          }
          // Shelf/fixture silhouettes inside glass
          ctx.fillStyle = 'rgba(18,24,36,0.52)';
          for (let i = 0; i < cols; i++) {
            if (r() < .55) ctx.fillRect(i * cw + 4, j * ch + ch * .58, cw - 8, ch * .36);
          }
        } else {
          ctx.fillStyle = '#182a42'; ctx.fillRect(0, j * ch + 2, 512, ch - 4);
        }
        // Floor slab spandrel bar
        ctx.fillStyle = '#0e1622'; ctx.fillRect(0, j * ch, 512, 4);
      }
      // Tall vertical silver/steel mullions
      ctx.fillStyle = '#6c7c92';
      for (let i = 0; i <= cols; i++) ctx.fillRect(i * cw - 2, 0, 4, 512);
    } else if (mode === 1) {
      // Modern Tokyo office/commercial concrete piers + alternating warm/cool windows + blinds
      for (let j = 0; j < rows; j++) {
        const floorLit = r() < .52;
        const isGround = j >= rows - 1;
        for (let i = 0; i < cols; i++) {
          const px = i * cw + 6, py = j * ch + 6, pw = cw - 12, ph = ch - 12;
          const lit = isGround ? r() < .88 : (floorLit && r() < .72) || r() < .14;
          if (lit) {
            const pal = isGround ? ['#fff0c4', '#b8f0ff', '#ffe2ec'] : ['#ffd98e', '#fff0c8', '#9be4ff', '#d6e6ff', '#ffd0e0'];
            const col = pal[Math.floor(r() * pal.length)];
            ctx.fillStyle = col; ctx.fillRect(px, py, pw, ph);
            ex.fillStyle = col; ex.fillRect(px, py, pw, ph);
            // Blinds / curtain silhouette
            if (r() < .42 && !isGround) {
              const bh = ph * (.30 + r() * .35);
              ctx.fillStyle = 'rgba(20,24,34,0.60)'; ctx.fillRect(px, py, pw, bh);
              ex.fillStyle = 'rgba(0,0,0,0.65)'; ex.fillRect(px, py, pw, bh);
            }
          } else {
            ctx.fillStyle = '#18202c'; ctx.fillRect(px, py, pw, ph);
          }
        }
        ctx.fillStyle = '#12151e'; ctx.fillRect(0, j * ch, 512, 5);
      }
      ctx.fillStyle = '#383d4a';
      for (let i = 0; i <= cols; i++) ctx.fillRect(i * cw - 3, 0, 6, 512);
    } else if (mode === 2) {
      // Shibuya 109 / Modi vertical ribbed metallic concrete tower
      for (let i = 0; i < cols; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#505868' : '#3d4452';
        ctx.fillRect(i * cw, 0, cw * .46, 512);
        const litStrip = r() < .6;
        for (let j = 0; j < rows; j++) {
          const wx = i * cw + cw * .48, wy = j * ch + 4, ww = cw * .46, wh = ch - 8;
          const lit = (litStrip && r() < .55) || j === rows - 1;
          if (lit) {
            const col = j === rows - 1 ? '#ffe8b8' : (r() < .5 ? '#cfeaff' : '#ffeed0');
            ctx.fillStyle = col; ctx.fillRect(wx, wy, ww, wh);
            ex.fillStyle = col; ex.fillRect(wx, wy, ww, wh);
          } else {
            ctx.fillStyle = '#1e2838'; ctx.fillRect(wx, wy, ww, wh);
          }
        }
      }
      for (let j = 0; j < rows; j += 2) {
        ctx.fillStyle = '#242934'; ctx.fillRect(0, j * ch - 2, 512, 4);
      }
    } else {
      // Dense Center-Gai multi-tenant commercial facade (shopfronts, shutters, mid-rise signage bands)
      const bandColors = ['#183458', '#521828', '#144432', '#4c3210', '#2b1b4a'];
      for (let j = 0; j < rows; j++) {
        const isGround = j >= rows - 2;
        if (j === rows - 3 || j === rows - 6) {
          ctx.fillStyle = bandColors[Math.floor(r() * bandColors.length)];
          ctx.fillRect(0, j * ch, 512, ch * .52);
          ex.fillStyle = ctx.fillStyle; ex.fillRect(0, j * ch, 512, ch * .52);
        }
        for (let i = 0; i < cols; i++) {
          const px = i * cw + 6, py = j * ch + 6, pw = cw - 12, ph = ch - 12;
          if (isGround && r() < .35) {
            // Corrugated steel shutter
            ctx.fillStyle = '#3a3f48'; ctx.fillRect(px, py, pw, ph);
            ctx.fillStyle = '#242830';
            for (let sy = py + 4; sy < py + ph; sy += 6) ctx.fillRect(px, sy, pw, 2);
          } else if (isGround || r() < .58) {
            const pal = isGround ? ['#fff3cc', '#a8f0ff', '#ffc8e2', '#ffe0a0'] : ['#ffd88a', '#9ee2ff', '#ffe8cc', '#d4c4ff'];
            const col = pal[Math.floor(r() * pal.length)];
            ctx.fillStyle = col; ctx.fillRect(px, py, pw, ph);
            ex.fillStyle = col; ex.fillRect(px, py, pw, ph);
          } else {
            ctx.fillStyle = '#141720'; ctx.fillRect(px, py, pw, ph);
          }
        }
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.65)'; ctx.lineWidth = 4;
      for (let i = 0; i <= cols; i++) { ctx.beginPath(); ctx.moveTo(i * cw, 0); ctx.lineTo(i * cw, 512); ctx.stroke(); }
    }
    const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping;
    const emMap = new THREE.CanvasTexture(em); emMap.colorSpace = THREE.SRGBColorSpace; emMap.wrapS = emMap.wrapT = THREE.RepeatWrapping;
    return { map, emMap };
  };
  facades.push(makeFacade(0), makeFacade(1), makeFacade(2), makeFacade(3));

  const signDefs = [
    ['スーパーカメラ', '広告募集 0120-123', '#d81b1b', '#ffffff', '#ffffff', false],
    ['YOMIYA', 'MOONBUCKS COFFEE', '#0c1c28', '#38e8ff', '#e8fbff', false],
    ['ATTRACTIA', '呪術廻戦 · 渋谷事変', '#16040e', '#ff3b78', '#ffe6ee', false],
    ['SHIBUYA 109', 'TOKYO FASHION', '#140822', '#ff42b0', '#ffffff', false],
    ['NMK', '散財堂書店 · SHIBUYA', '#09142c', '#4aa8ff', '#ffffff', false],
    ['渋谷駅', 'SHIBUYA STATION', '#06152a', '#48e8ff', '#e8fbff', false],
    ['カラオケ箱', '24H OPEN · CENTER-GAI', '#0a1030', '#4888ff', '#f0f6ff', false],
    ['ラーメン 一蘭', '天然とんこつ', '#240806', '#ff4838', '#fff0b8', false],
    ['ドラッグ 薬局', 'TAX FREE · 24H', '#06201a', '#2ef0a8', '#e6fff6', false],
    ['WIN 10', '宝くじ · GAME CENTER', '#2a1604', '#ffaa22', '#fff6cc', false],
    ['カラオケ箱', '', '#0d34a8', '#ffffff', '#ff4040', true],
    ['居酒屋 · 呑み処', '', '#a81814', '#ffd848', '#fff6e0', true],
    ['黒澤美容外科', '', '#a81878', '#ffffff', '#ffe8f8', true],
  ];
  const signs = signDefs.map(([txt, sub, bg, border, fg, vert]) => {
    const cv = document.createElement('canvas');
    cv.width = vert ? 160 : 512; cv.height = vert ? 512 : 192;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = border; ctx.lineWidth = 10; ctx.strokeRect(8, 8, cv.width - 16, cv.height - 16);
    ctx.shadowColor = border; ctx.shadowBlur = 16;
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (vert) {
      ctx.font = 'bold 50px "Noto Sans JP","Yu Gothic","Meiryo",sans-serif';
      const chars = [...txt.replace(/\s+/g, '')];
      const step = Math.min(62, (cv.height - 56) / Math.max(1, chars.length));
      chars.forEach((ch, i) => ctx.fillText(ch, 80, 44 + i * step + step * .45));
    } else if (sub) {
      ctx.font = 'bold 58px "Noto Sans JP","Yu Gothic","Meiryo",sans-serif';
      ctx.fillText(txt, cv.width / 2, cv.height * .40);
      ctx.shadowBlur = 8;
      ctx.font = 'bold 28px "Noto Sans JP","Yu Gothic","Meiryo",sans-serif';
      ctx.fillStyle = border;
      ctx.fillText(sub, cv.width / 2, cv.height * .76);
    } else {
      ctx.font = 'bold 52px "Noto Sans JP","Yu Gothic","Meiryo",sans-serif';
      ctx.fillText(txt, cv.width / 2, cv.height / 2 + 2);
    }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    return { tex: t, vert, border };
  });

  // Hanging streetlamp banner texture ("SHIBUYA")
  const bncv = document.createElement('canvas'); bncv.width = 128; bncv.height = 256;
  const bx = bncv.getContext('2d');
  bx.fillStyle = '#9e1c20'; bx.fillRect(0, 0, 128, 256);
  bx.fillStyle = '#f2f0ec'; bx.fillRect(0, 0, 128, 22); bx.fillRect(0, 234, 128, 22);
  bx.save(); bx.translate(64, 128); bx.rotate(-Math.PI / 2);
  bx.fillStyle = '#ffffff'; bx.font = 'bold 42px sans-serif'; bx.textAlign = 'center'; bx.textBaseline = 'middle';
  bx.fillText('SHIBUYA', 0, 0); bx.restore();
  const bannerTex = new THREE.CanvasTexture(bncv); bannerTex.colorSpace = THREE.SRGBColorSpace;

  // Tokyo Toei green/white bus side texture
  const btcv = document.createElement('canvas'); btcv.width = 512; btcv.height = 160;
  const tx = btcv.getContext('2d');
  tx.fillStyle = '#f2f4f0'; tx.fillRect(0, 0, 512, 160);
  tx.fillStyle = '#2ea846'; tx.fillRect(0, 96, 512, 64);
  tx.fillStyle = '#ff8820'; tx.fillRect(0, 88, 512, 10);
  tx.fillStyle = '#182430'; tx.fillRect(14, 18, 484, 62);
  for (let i = 0; i < 6; i++) {
    tx.fillStyle = i === 0 ? '#ffe8a8' : '#ffd890';
    tx.fillRect(24 + i * 78, 24, 64, 48);
    tx.fillStyle = 'rgba(20,30,40,0.45)'; tx.fillRect(24 + i * 78, 54, 64, 18);
  }
  tx.fillStyle = '#fff2c2'; tx.font = 'bold 20px sans-serif'; tx.fillText('都営バス · 渋谷駅', 28, 134);
  const busTex = new THREE.CanvasTexture(btcv); busTex.colorSpace = THREE.SRGBColorSpace;

  // Lush green ivy texture for Shibuya Modi entrance arch
  const icv = document.createElement('canvas'); icv.width = 256; icv.height = 256;
  const ix = icv.getContext('2d');
  const ir = seeded(909);
  ix.fillStyle = '#163018'; ix.fillRect(0, 0, 256, 256);
  const leafCols = ['#225224', '#2e6c2c', '#3c8834', '#4fa23e', '#1a421e'];
  for (let i = 0; i < 420; i++) {
    ix.fillStyle = leafCols[Math.floor(ir() * leafCols.length)];
    const lx = ir() * 256, ly = ir() * 256, lr = 5 + ir() * 10;
    ix.beginPath(); ix.ellipse(lx, ly, lr, lr * .65, ir() * Math.PI, 0, Math.PI * 2); ix.fill();
  }
  const ivyTex = new THREE.CanvasTexture(icv); ivyTex.colorSpace = THREE.SRGBColorSpace; ivyTex.wrapS = ivyTex.wrapT = THREE.RepeatWrapping;

  // Striped yellow-black hazard barrier texture
  const hcv = document.createElement('canvas'); hcv.width = 256; hcv.height = 64;
  const hx = hcv.getContext('2d');
  hx.fillStyle = '#484d57'; hx.fillRect(0, 0, 256, 64);
  hx.fillStyle = '#e6b828';
  for (let i = -64; i < 320; i += 48) {
    hx.beginPath(); hx.moveTo(i, 0); hx.lineTo(i + 24, 0); hx.lineTo(i, 20); hx.lineTo(i - 24, 20); hx.closePath(); hx.fill();
  }
  hx.fillStyle = '#14171d';
  for (let i = -40; i < 320; i += 48) {
    hx.beginPath(); hx.moveTo(i, 0); hx.lineTo(i + 24, 0); hx.lineTo(i, 20); hx.lineTo(i - 24, 20); hx.closePath(); hx.fill();
  }
  const hazardTex = new THREE.CanvasTexture(hcv); hazardTex.colorSpace = THREE.SRGBColorSpace; hazardTex.wrapS = hazardTex.wrapT = THREE.RepeatWrapping;

  // Subway entrance sign texture
  const scv = document.createElement('canvas'); scv.width = 512; scv.height = 128;
  const sx = scv.getContext('2d');
  sx.fillStyle = '#0c1c30'; sx.fillRect(0, 0, 512, 128);
  sx.fillStyle = '#38d8ff'; sx.fillRect(0, 0, 128, 128);
  sx.fillStyle = '#081828'; sx.font = 'bold 62px sans-serif'; sx.textAlign = 'center'; sx.textBaseline = 'middle';
  sx.fillText('B5', 64, 68);
  sx.fillStyle = '#f2fbff'; sx.font = 'bold 46px "Noto Sans JP","Yu Gothic",sans-serif';
  sx.fillText('渋谷駅 SHIBUYA', 320, 68);
  const subwaySignTex = new THREE.CanvasTexture(scv); subwaySignTex.colorSpace = THREE.SRGBColorSpace;

  // Vending machine front texture
  const vcv = document.createElement('canvas'); vcv.width = 128; vcv.height = 256;
  const vx = vcv.getContext('2d');
  vx.fillStyle = '#e8eef5'; vx.fillRect(0, 0, 128, 256);
  vx.fillStyle = '#182438'; vx.fillRect(10, 14, 108, 132);
  const cans = ['#ff4050', '#38c8ff', '#48e080', '#ffd038', '#f0f6ff', '#ff7830'];
  for (let r = 0; r < 3; r++) {
    vx.fillStyle = '#cfe4ff'; vx.fillRect(12, 18 + r * 42, 104, 30);
    for (let c = 0; c < 6; c++) {
      vx.fillStyle = cans[(r * 5 + c) % cans.length];
      vx.fillRect(16 + c * 16, 23 + r * 42, 12, 20);
    }
  }
  vx.fillStyle = '#d42030'; vx.fillRect(10, 156, 108, 28);
  vx.fillStyle = '#202630'; vx.fillRect(18, 200, 92, 38);
  const vendTex = new THREE.CanvasTexture(vcv); vendTex.colorSpace = THREE.SRGBColorSpace;

  _shibuyaTex = { facades, signs, hazardTex, subwaySignTex, vendTex, bannerTex, busTex, ivyTex };
  return _shibuyaTex;
}
function loadLittlestTokyo(parentGrp) {
  parentGrp.userData._tokyoRequested = true;
  const gen = ++_tokyoLoadGen;
  const draco = new DRACOLoader();
  draco.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/libs/draco/gltf/');
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  loader.load(
    'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r180/examples/models/gltf/LittlestTokyo.glb',
    gltf => {
      draco.dispose();
      if (gen !== _tokyoLoadGen || mapGroups.shibuya !== parentGrp || !parentGrp.parent) {
        disposeObjectTree(gltf.scene, true);
        return;
      }
      const base = gltf.scene;
      const placements = [
        [-84, 0, -84, Math.PI * .22, .095],
        [84, 0, -84, -Math.PI * .22, .095],
      ];
      for (const [x, y, z, ry, sc] of placements) {
        const clone = SkeletonUtils.clone(base);
        clone.scale.setScalar(sc);
        clone.updateMatrixWorld(true);
        const bb = new THREE.Box3().setFromObject(clone);
        clone.position.set(x, y - bb.min.y, z);
        clone.rotation.y = ry;
        clone.traverse(o => {
          if (o.isMesh && o.material) {
            o.castShadow = false; o.receiveShadow = true;
            if (o.material.emissiveIntensity !== undefined) o.material.emissiveIntensity = Math.max(o.material.emissiveIntensity, .35);
            if (Array.isArray(o.material)) o.material.forEach(patchFog);
            else patchFog(o.material);
          }
        });
        parentGrp.add(clone);
        if (gltf.animations && gltf.animations.length) {
          const mx = new THREE.AnimationMixer(clone);
          mx.clipAction(gltf.animations[0]).play();
          shibuyaMixers.push(mx);
        }
      }
    },
    undefined,
    err => { console.warn('LittlestTokyo.glb không tải được (dùng kiến trúc Shibuya procedural):', err); draco.dispose(); }
  );
}
function buildShibuyaMap() {
  if (mapGroups.shibuya) return;
  const grp = new THREE.Group();
  const cols = [];
  const addCol = (x, z, r, h = 0) => cols.push({ x, z, r, h });
  const addBoxCol = (x, z, hx, hz, h = 0, ry = 0) => cols.push({ box: true, x, z, hx, hz, h, ry });
  const T = makeShibuyaTextures();
  const rng = seeded(2026);

  // Shared materials (zero extra PointLights; emissive + bloom + planar reflections)
  const facadeMats = T.facades.map(f => new THREE.MeshStandardMaterial({
    map: f.map, emissive: 0xffffff, emissiveMap: f.emMap, emissiveIntensity: 1.05,
    roughness: .38, metalness: .45, envMapIntensity: 1.35
  }));
  const glassCurtainMat = new THREE.MeshStandardMaterial({
    map: T.facades[0].map, emissive: 0xffffff, emissiveMap: T.facades[0].emMap, emissiveIntensity: 1.12,
    roughness: .16, metalness: .72, envMapIntensity: 1.6
  });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e222c, roughness: .42, metalness: .72 });
  const roofUnitMat = new THREE.MeshStandardMaterial({ color: 0x2c323e, roughness: .65, metalness: .45 });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x626a78, roughness: .72, metalness: .14 });
  const redBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff2838, toneMapped: false });
  const whiteRailMat = new THREE.MeshStandardMaterial({ color: 0xcad2de, roughness: .45, metalness: .55 });
  const ivyMat = new THREE.MeshStandardMaterial({ map: T.ivyTex, roughness: .88, metalness: .04 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4a428, roughness: .32, metalness: .76 });
  const hSigns = T.signs.filter(s => !s.vert);
  const vSigns = T.signs.filter(s => s.vert);
  const signMats = T.signs.map(s => new THREE.MeshBasicMaterial({ map: s.tex, toneMapped: false }));
  const signByIdx = i => signMats[i];
  const hSignMats = hSigns.map(s => signMats[T.signs.indexOf(s)]);

  // Helper: add low concrete sidewalk curb strips around a block edge
  const addCurb = (x, z, len, horiz) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(horiz ? len : .42, .20, horiz ? .42 : len), curbMat);
    m.position.set(x, .10, z); m.receiveShadow = true; grp.add(m);
  };
  // Low concrete curbs framing the 3 built inner blocks (NW, NE, SE) + SW Hachiko plaza road edges
  for (const [bx, bz] of [[-1, -1], [1, -1], [1, 1]]) {
    addCurb(bx * 27, bz * 12.15, 30, true);
    addCurb(bx * 27, bz * 41.85, 30, true);
    addCurb(bx * 12.15, bz * 27, 30, false);
    addCurb(bx * 41.85, bz * 27, 30, false);
  }
  addCurb(-27, 12.15, 30, true);
  addCurb(-12.15, 27, 30, false);

  // Helper: add rooftop AC units + optional antenna beacon
  const addRoofDetail = (parent, w, dep, roofY, idx) => {
    const ac = new THREE.Mesh(new THREE.BoxGeometry(w * .34, 2.0, dep * .34), roofUnitMat);
    ac.position.set(w * .16, roofY + 1.0, dep * .08); parent.add(ac);
    const ac2 = new THREE.Mesh(new THREE.BoxGeometry(w * .20, 1.3, dep * .22), darkMetal);
    ac2.position.set(-w * .22, roofY + .65, -dep * .14); parent.add(ac2);
    if (idx % 2 === 0) {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(.08, .18, 9, 6), darkMetal);
      ant.position.set(-w * .18, roofY + 4.5, 0);
      const bcn = new THREE.Mesh(new THREE.SphereGeometry(.28, 6, 6), redBeaconMat);
      bcn.position.set(-w * .18, roofY + 9.1, 0);
      parent.add(ant, bcn);
    }
  };

  // Helper: build a detailed commercial building with podium, main tower, setback, AC & optional collider
  const addBuilding = (x, z, w, dep, h, fIdx, rotY = 0, useCol = true, signIdx = -1, vSignIdx = -1) => {
    const bGrp = new THREE.Group();
    const baseH = 5.2;
    const base = new THREE.Mesh(new THREE.BoxGeometry(w * 1.02, baseH, dep * 1.02), darkMetal);
    base.position.y = baseH / 2; bGrp.add(base);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(w, h, dep), fIdx === 0 ? glassCurtainMat : facadeMats[fIdx % facadeMats.length]);
    shaft.position.y = baseH + h / 2; bGrp.add(shaft);
    const topH = Math.min(9, h * .28);
    const top = new THREE.Mesh(new THREE.BoxGeometry(w * .78, topH, dep * .78), facadeMats[(fIdx + 1) % facadeMats.length]);
    top.position.y = baseH + h + topH / 2; bGrp.add(top);
    addRoofDetail(bGrp, w, dep, baseH + h + topH, Math.abs(Math.round(x + z)));
    if (signIdx >= 0) {
      const sw = Math.min(w * .88, 10.5), sh = sw * .37;
      const hb = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), signByIdx(signIdx));
      hb.position.set(0, baseH + h * .52, dep / 2 + .18);
      const hf = new THREE.Mesh(new THREE.BoxGeometry(sw + .45, sh + .45, .22), darkMetal);
      hf.position.set(0, hb.position.y, dep / 2 + .06);
      bGrp.add(hf, hb);
    }
    if (vSignIdx >= 0) {
      const vH = 9.5, vW = 2.4;
      const vm = new THREE.Mesh(new THREE.BoxGeometry(vW, vH, .32), signByIdx(vSignIdx));
      vm.position.set(w / 2 + 1.55, baseH + 7.5, dep * .15);
      const brk = new THREE.Mesh(new THREE.BoxGeometry(1.4, .26, .26), darkMetal);
      brk.position.set(w / 2 + .6, baseH + 10.2, dep * .15);
      bGrp.add(vm, brk);
    }
    bGrp.position.set(x, 0, z); bGrp.rotation.y = rotY;
    grp.add(bGrp);
    if (useCol) {
      addBoxCol(x, z, (w * 1.02) / 2, (dep * 1.02) / 2, baseH + h, rotY);
      addBoxCol(x, z, (w * .78) / 2, (dep * .78) / 2, baseH + h + topH, rotY);
    }
    return bGrp;
  };

  // Helper: attach overhanging vertical Center-Gai sleeve signs along a facade edge
  const addVerticalSign = (x, y, z, w, h, ry, signIdx) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, .32), signByIdx(signIdx));
    m.position.set(x, y, z); m.rotation.y = ry;
    grp.add(m);
  };

  // =========================================================
  // 1) NW BLOCK — QFront / Yomiya Curved Glass Landmark
  // =========================================================
  const qf = addBuilding(-22, -22, 13.6, 13.6, 36, 0, 0, true, 1, -1);
  // Curved glass corner drum facing Scramble Crossing (0, 0)
  const qfDrum = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.8, 38, 18, 1, false, 0, Math.PI * .7), glassCurtainMat);
  qfDrum.position.set(4.1, 19, 4.1); qfDrum.rotation.y = -Math.PI * .10; qf.add(qfDrum);
  addCol(-17.9, -17.9, 5.85, 38);
  // Giant angled LED screen + bright YOMIYA fascia
  const qfScreen = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 6.4), signByIdx(1));
  qfScreen.position.set(5.4, 21.5, 5.4); qfScreen.rotation.y = Math.PI * .25; qf.add(qfScreen);
  const qfFascia = new THREE.Mesh(new THREE.BoxGeometry(11.2, 2.2, .35), signByIdx(5));
  qfFascia.position.set(5.1, 6.2, 5.1); qfFascia.rotation.y = Math.PI * .25; qf.add(qfFascia);
  addBuilding(-34.5, -22, 11.0, 13.0, 22, 1, 0, true, 8, -1);
  addBuilding(-22, -34.5, 13.0, 11.0, 26, 3, Math.PI / 2, true, 7, -1);
  addBuilding(-34.5, -34.5, 10.4, 10.4, 28, 1, 0, true, -1, -1);
  addBoxCol(-27.6, -27.6, 11.8, 11.8, 25);
  addVerticalSign(-14.6, 15, -29.5, 2.5, 11, 0, 12);

  // =========================================================
  // 2) NE BLOCK — Magnet / NMK Stacked Billboard Corner Tower
  // =========================================================
  const nmk = addBuilding(22, -22, 13.6, 13.6, 30, 1, 0, true, 4, -1);
  // Rooftop iconic red スーパーカメラ billboard facing Scramble
  const camBoard = new THREE.Mesh(new THREE.BoxGeometry(9.6, 6.2, .85), signByIdx(0));
  camBoard.position.set(-4.6, 36.2, 4.6); camBoard.rotation.y = -Math.PI * .25; nmk.add(camBoard);
  // Mid-height angled NMK screen
  const nmkMid = new THREE.Mesh(new THREE.PlaneGeometry(10.4, 5.8), signByIdx(4));
  nmkMid.position.set(-5.3, 18.0, 5.3); nmkMid.rotation.y = -Math.PI * .25; nmk.add(nmkMid);
  // Lower corner bright retail awning
  const nmkBot = new THREE.Mesh(new THREE.BoxGeometry(9.4, 2.0, .35), signByIdx(9));
  nmkBot.position.set(-4.8, 5.8, 4.8); nmkBot.rotation.y = -Math.PI * .25; nmk.add(nmkBot);
  addBuilding(34.5, -22, 11.0, 13.0, 21, 3, 0, true, 6, 10);
  addBuilding(22, -34.5, 13.0, 11.0, 25, 2, -Math.PI / 2, true, 8, -1);
  addBuilding(34.5, -34.5, 10.4, 10.4, 27, 1, 0, true, -1, 11);
  addBoxCol(27.6, -27.6, 11.8, 11.8, 24);
  // Overhanging vertical signs facing Center-Gai East side street
  addVerticalSign(41.4, 13.5, -18.5, 2.2, 9.5, Math.PI / 2, 10);
  addVerticalSign(41.4, 17.5, -27.5, 2.2, 10.5, Math.PI / 2, 11);

  // =========================================================
  // 3) SE BLOCK — Center-Gai / Attractia & Karaoke Corner
  // =========================================================
  const att = addBuilding(22, 22, 13.6, 13.6, 30, 3, 0, true, 2, -1);
  // Giant dark-bezel ATTRACTIA / 呪術廻戦 LED billboard facing Scramble Crossing
  const attBezel = new THREE.Mesh(new THREE.BoxGeometry(12.2, 8.0, .9), darkMetal);
  attBezel.position.set(-5.0, 20.5, -5.0); attBezel.rotation.y = -Math.PI * .75; att.add(attBezel);
  const attScreen = new THREE.Mesh(new THREE.PlaneGeometry(11.0, 6.8), signByIdx(2));
  attScreen.position.set(-5.36, 20.5, -5.36); attScreen.rotation.y = -Math.PI * .75; att.add(attScreen);
  // Curved blue-lit カラオケ箱 ground-floor glass entrance
  const kRing = new THREE.Mesh(new THREE.TorusGeometry(4.6, .18, 8, 20, Math.PI * .8), new THREE.MeshBasicMaterial({ color: 0x3898ff, toneMapped: false }));
  kRing.rotation.x = Math.PI / 2; kRing.rotation.z = Math.PI * .88; kRing.position.set(-4.2, 5.1, -4.2); att.add(kRing);
  const kSign = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.8, .3), signByIdx(6));
  kSign.position.set(-4.7, 5.9, -4.7); kSign.rotation.y = -Math.PI * .75; att.add(kSign);
  addBuilding(34.5, 22, 11.0, 13.0, 20, 3, 0, true, 6, 10);
  addBuilding(22, 34.5, 13.0, 11.0, 23, 1, Math.PI / 2, true, 7, -1);
  addBuilding(34.5, 34.5, 10.4, 10.4, 25, 3, 0, true, -1, 12);
  addBoxCol(27.6, 27.6, 11.8, 11.8, 23);
  // Dense Center-Gai vertical karaoke/ramen signs overhanging x=42..52 pedestrian alley
  addVerticalSign(41.5, 11.5, 17.5, 2.2, 8.8, Math.PI / 2, 10);
  addVerticalSign(41.5, 16.0, 25.0, 2.2, 10.5, Math.PI / 2, 11);
  addVerticalSign(41.5, 13.0, 33.5, 2.2, 9.2, Math.PI / 2, 12);
  addVerticalSign(41.5, 18.5, 38.0, 2.2, 8.5, Math.PI / 2, 10);

  // =========================================================
  // 4) SW QUADRANT — Open Walkable Hachiko Square Plaza
  // =========================================================
  // Detailed Subway Entrance (渋谷駅 B5) tucked at (-35, 35)
  const subGrp = new THREE.Group();
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x3888aa, roughness: .15, metalness: .65, transparent: true, opacity: .55 });
  const subBase = new THREE.Mesh(new THREE.BoxGeometry(8.8, 1.35, 5.0), darkMetal); subBase.position.y = .68;
  const subGlow = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 4.0), new THREE.MeshBasicMaterial({ color: 0xffd288, transparent: true, opacity: .45 }));
  subGlow.rotation.x = -Math.PI / 2; subGlow.position.y = .12;
  const subRoof = new THREE.Mesh(new THREE.BoxGeometry(9.2, .18, 5.4), glassMat); subRoof.position.y = 3.55;
  for (const ox of [-4.2, -1.4, 1.4, 4.2]) {
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(.18, 3.5, .18), darkMetal); p1.position.set(ox, 1.75, 2.45);
    const p2 = new THREE.Mesh(new THREE.BoxGeometry(.18, 3.5, .18), darkMetal); p2.position.set(ox, 1.75, -2.45);
    const rib = new THREE.Mesh(new THREE.BoxGeometry(.18, .18, 5.4), darkMetal); rib.position.set(ox, 3.56, 0);
    subGrp.add(p1, p2, rib);
  }
  const subSign = new THREE.Mesh(new THREE.BoxGeometry(5.4, 1.3, .28), new THREE.MeshBasicMaterial({ map: T.subwaySignTex, toneMapped: false }));
  subSign.position.set(0, 4.25, 2.55);
  subGrp.add(subBase, subGlow, subRoof, subSign);
  subGrp.position.set(-35, 0, 35); subGrp.rotation.y = Math.PI * .75; grp.add(subGrp);
  addBoxCol(-35, 35, 4.65, 2.75, 3.65, Math.PI * .75);

  // Stone planter beds in Hachiko Square (camp at (-28, 28) stays wide open!)
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x26201a, roughness: .95 });
  for (const [px, pz] of [[-20, 22], [-34, 21]]) {
    const bed = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.3, .55, 8), curbMat);
    bed.position.set(px, .28, pz); bed.receiveShadow = true; grp.add(bed);
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, .58, 8), soilMat);
    soil.position.set(px, .28, pz); grp.add(soil);
  }

  // 3 Detailed Green/White Tokyo Toei Buses
  const busSideMat = new THREE.MeshStandardMaterial({ map: T.busTex, emissive: 0xffffff, emissiveMap: T.busTex, emissiveIntensity: .42, roughness: .35, metalness: .25 });
  const busTopMat = new THREE.MeshStandardMaterial({ color: 0xe8ece8, roughness: .42, metalness: .18 });
  const busFrontMat = new THREE.MeshStandardMaterial({ color: 0x2ea846, roughness: .36, metalness: .20 });
  const busWinMat = new THREE.MeshStandardMaterial({ color: 0x101c2c, roughness: .1, metalness: .85 });
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xffffd8, toneMapped: false });
  const addToeiBus = (x, z, rotY) => {
    const bg = new THREE.Group();
    const bodyMats = [busFrontMat, busFrontMat, busTopMat, darkMetal, busSideMat, busSideMat];
    const body = new THREE.Mesh(new THREE.BoxGeometry(10.0, 2.85, 2.55), bodyMats);
    body.position.y = 1.80; bg.add(body);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(.12, 1.15, 2.25), busWinMat);
    ws.position.set(5.02, 2.25, 0); bg.add(ws);
    const ac = new THREE.Mesh(new THREE.BoxGeometry(3.6, .34, 1.6), busTopMat);
    ac.position.set(0, 3.38, 0); bg.add(ac);
    for (const oz of [-.82, .82]) {
      const hl = new THREE.Mesh(new THREE.CircleGeometry(.16, 8), hlMat); hl.rotation.y = Math.PI / 2; hl.position.set(5.04, 1.05, oz);
      const tl = new THREE.Mesh(new THREE.CircleGeometry(.14, 8), redBeaconMat); tl.rotation.y = -Math.PI / 2; tl.position.set(-5.04, 1.05, oz);
      bg.add(hl, tl);
    }
    for (const ox of [-3.1, 3.1]) for (const oz of [-1.22, 1.22]) {
      const wh = new THREE.Mesh(new THREE.CylinderGeometry(.48, .48, .28, 12), darkMetal);
      wh.rotation.x = Math.PI / 2; wh.position.set(ox, .48, oz); bg.add(wh);
    }
    bg.position.set(x, 0, z); bg.rotation.y = rotY;
    grp.add(bg);
    const swap = Math.abs(Math.sin(rotY)) > .7;
    addBoxCol(x, z, swap ? 1.35 : 5.1, swap ? 5.1 : 1.35, 3.2);
  };
  addToeiBus(-24, 8.5, 0);
  addToeiBus(-8.5, 24, Math.PI / 2);
  addToeiBus(26, -8.5, Math.PI);

  // =========================================================
  // 5) AVENUE-END ICONIC LANDMARKS
  // =========================================================
  // North Y-Fork: Shibuya 109 Cylindrical Tower (0, -68) — wide lanes pass left & right!
  const s109 = new THREE.Group();
  const s109Base = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 9.0, 7, 24), facadeMats[2]); s109Base.position.y = 3.5;
  const s109Core = new THREE.Mesh(new THREE.CylinderGeometry(7.6, 8.0, 44, 24), facadeMats[2]); s109Core.position.y = 29;
  const s109Crown = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.2, 4.2, 24), darkMetal); s109Crown.position.y = 53;
  const s109Band = new THREE.Mesh(new THREE.TorusGeometry(8.35, .32, 8, 32), new THREE.MeshBasicMaterial({ color: 0xff3ba8, toneMapped: false }));
  s109Band.rotation.x = Math.PI / 2; s109Band.position.y = 51.0;
  const s109Sign = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 4.2), signByIdx(3));
  s109Sign.position.set(0, 53.0, 8.45);
  const s109Screen = new THREE.Mesh(new THREE.PlaneGeometry(11.2, 6.2), signByIdx(2));
  s109Screen.position.set(0, 17, 8.15);
  // Gold geometric entrance canopy at Shibuya 109 base
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(8.8, .45, 3.8), goldMat); canopy.position.set(0, 5.2, 9.2);
  const cPostL = new THREE.Mesh(new THREE.BoxGeometry(.35, 5.2, .35), goldMat); cPostL.position.set(-4.0, 2.6, 10.8);
  const cPostR = cPostL.clone(); cPostR.position.x = 4.0;
  const s109Ant = new THREE.Mesh(new THREE.CylinderGeometry(.12, .24, 12, 6), darkMetal); s109Ant.position.y = 61;
  const s109Bcn = new THREE.Mesh(new THREE.SphereGeometry(.40, 8, 8), redBeaconMat); s109Bcn.position.y = 67.2;
  s109.add(s109Base, s109Core, s109Crown, s109Band, s109Sign, s109Screen, canopy, cPostL, cPostR, s109Ant, s109Bcn);
  s109.position.set(0, 0, -68); grp.add(s109);
  addCol(0, -68, 9.0, 55.2);
  addBoxCol(0, -58.8, 4.45, 2.0, 5.45);
  // Flanking side wings beside 109 (leaving navigable lanes on both sides)
  addBuilding(-24, -74, 16, 14, 34, 1, 0, true, 5, 12);
  addBuilding(24, -74, 16, 14, 36, 0, 0, true, 4, 10);

  // East Avenue: Shibuya Modi with lush green ivy entrance arch (74, 0)
  const modi = new THREE.Group();
  const mCore = new THREE.Mesh(new THREE.BoxGeometry(16, 40, 20), facadeMats[2]); mCore.position.y = 20;
  const mCurve = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.5, 40, 20, 1, false, Math.PI * .5, Math.PI), facadeMats[2]);
  mCurve.position.set(-5.2, 20, 0); modi.add(mCore, mCurve);
  // Lush green ivy-covered entrance arch facing West toward Scramble Crossing
  const ivyLeft = new THREE.Mesh(new THREE.BoxGeometry(4.8, 9.5, 3.8), ivyMat); ivyLeft.position.set(-9.4, 4.75, -5.2);
  const ivyRight = ivyLeft.clone(); ivyRight.position.z = 5.2;
  const ivyTop = new THREE.Mesh(new THREE.BoxGeometry(5.0, 4.2, 14.2), ivyMat); ivyTop.position.set(-9.4, 9.8, 0);
  // Glowing white MODE lettering panel above ivy arch
  const modeCv = document.createElement('canvas'); modeCv.width = 256; modeCv.height = 64;
  const mx = modeCv.getContext('2d');
  mx.fillStyle = '#0e1612'; mx.fillRect(0, 0, 256, 64);
  mx.fillStyle = '#ffffff'; mx.font = 'bold 46px sans-serif'; mx.textAlign = 'center'; mx.textBaseline = 'middle';
  mx.fillText('MODE', 128, 34);
  const modeTex = new THREE.CanvasTexture(modeCv); modeTex.colorSpace = THREE.SRGBColorSpace;
  const modeSign = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.8), new THREE.MeshBasicMaterial({ map: modeTex, toneMapped: false }));
  modeSign.position.set(-12.0, 9.8, 0); modeSign.rotation.y = -Math.PI / 2;
  const modiBill = new THREE.Mesh(new THREE.PlaneGeometry(10.8, 6.2), signByIdx(3));
  modiBill.position.set(-13.85, 22, 0); modiBill.rotation.y = -Math.PI / 2;
  modi.add(ivyLeft, ivyRight, ivyTop, modeSign, modiBill);
  modi.position.set(74, 0, 0); grp.add(modi);
  addBoxCol(74, 0, 8.1, 10.1, 40);
  addCol(68.8, 0, 8.55, 40);
  addBoxCol(64.6, 0, 2.55, 7.15, 12);

  // West Avenue: Detailed Derailed JR Yamanote Line Train Car at (-64, 4)
  const trainGrp = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xadb8c4, roughness: .28, metalness: .72 });
  const greenBand = new THREE.MeshStandardMaterial({ color: 0x62d242, roughness: .35, metalness: .22 });
  const winGlow = new THREE.MeshBasicMaterial({ color: 0xffe4a6, toneMapped: false });
  const frontGlass = new THREE.MeshStandardMaterial({ color: 0x101c2c, roughness: .1, metalness: .88 });
  const tBody = new THREE.Mesh(new THREE.BoxGeometry(17.5, 3.3, 3.15), steelMat); tBody.position.y = 2.05;
  const tRoof = new THREE.Mesh(new THREE.CylinderGeometry(1.58, 1.58, 17.4, 12, 1, false, 0, Math.PI), roofUnitMat);
  tRoof.rotation.set(0, 0, Math.PI / 2); tRoof.scale.set(1, .34, 1); tRoof.position.y = 3.68;
  const tBand = new THREE.Mesh(new THREE.BoxGeometry(17.58, .54, 3.24), greenBand); tBand.position.y = 1.48;
  trainGrp.add(tBody, tRoof, tBand);
  for (const sz of [-1, 1]) {
    for (let k = -3; k <= 3; k++) {
      if (k === -2 || k === 2) {
        const door = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.35, .12), darkMetal); door.position.set(k * 2.25, 1.9, sz * 1.58);
        const dw = new THREE.Mesh(new THREE.PlaneGeometry(.95, 1.1), winGlow); dw.position.set(k * 2.25, 2.35, sz * 1.65);
        if (sz < 0) dw.rotation.y = Math.PI;
        trainGrp.add(door, dw);
      } else {
        const wp = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 1.08), winGlow); wp.position.set(k * 2.25, 2.42, sz * 1.60);
        if (sz < 0) wp.rotation.y = Math.PI;
        trainGrp.add(wp);
      }
    }
  }
  const cabF = new THREE.Mesh(new THREE.BoxGeometry(.18, 1.45, 2.65), frontGlass); cabF.position.set(8.76, 2.45, 0);
  for (const oz of [-.95, .95]) {
    const hl = new THREE.Mesh(new THREE.CircleGeometry(.22, 10), hlMat); hl.rotation.y = Math.PI / 2; hl.position.set(8.79, 1.35, oz);
    const tl = new THREE.Mesh(new THREE.CircleGeometry(.16, 10), redBeaconMat); tl.rotation.y = -Math.PI / 2; tl.position.set(-8.79, 1.35, oz);
    trainGrp.add(hl, tl);
  }
  for (const ox of [-4.2, 4.2]) {
    const ac = new THREE.Mesh(new THREE.BoxGeometry(3.2, .48, 2.1), steelMat); ac.position.set(ox, 4.15, 0); trainGrp.add(ac);
  }
  const pantoBase = new THREE.Mesh(new THREE.BoxGeometry(1.6, .16, 1.6), darkMetal); pantoBase.position.set(0, 4.25, 0);
  const pantoArm1 = new THREE.Mesh(new THREE.BoxGeometry(1.8, .08, .08), steelMat); pantoArm1.position.set(-.4, 4.75, 0); pantoArm1.rotation.z = .55;
  const pantoArm2 = new THREE.Mesh(new THREE.BoxGeometry(1.8, .08, .08), steelMat); pantoArm2.position.set(.4, 4.75, 0); pantoArm2.rotation.z = -.55;
  const pantoTop = new THREE.Mesh(new THREE.BoxGeometry(.22, .10, 1.9), darkMetal); pantoTop.position.set(0, 5.2, 0);
  trainGrp.add(cabF, pantoBase, pantoArm1, pantoArm2, pantoTop);
  for (const ox of [-5.6, 5.6]) {
    const bog = new THREE.Mesh(new THREE.BoxGeometry(2.6, .65, 2.3), darkMetal); bog.position.set(ox, .45, 0); trainGrp.add(bog);
  }
  trainGrp.position.set(-64, 0, 4); trainGrp.rotation.set(0, .22, .06);
  grp.add(trainGrp);
  addBoxCol(-64, 4, 8.8, 1.65, 4.2, .22);

  // Udagawa Koban (modern dark curved Tokyo police box) beside the West side street
  const koban = new THREE.Group();
  const kBody = new THREE.Mesh(new THREE.BoxGeometry(5.2, 6.2, 5.2), darkMetal); kBody.position.y = 3.1;
  const kWin = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.2), new THREE.MeshBasicMaterial({ color: 0xffefc0, toneMapped: false }));
  kWin.position.set(2.62, 1.6, 0); kWin.rotation.y = Math.PI / 2;
  const kLamp = new THREE.Mesh(new THREE.SphereGeometry(.26, 8, 8), redBeaconMat); kLamp.position.set(2.65, 3.4, 0);
  koban.add(kBody, kWin, kLamp);
  koban.position.set(-55.5, 0, 24); grp.add(koban);
  addBoxCol(-55.5, 24, 2.8, 2.8, 6.2);

  // =========================================================
  // 6) INSTANCED STREET TREES + SAKURA CHERRY BLOSSOMS
  // =========================================================
  const greenTrees = [
    [-13.5, -24], [-13.5, -34], [13.5, -24], [13.5, -34],
    [13.5, 24], [13.5, 34], [-13.5, 34],
    [-24, -13.5], [-34, -13.5], [24, -13.5], [34, -13.5],
    [24, 13.5], [34, 13.5], [-24, 13.5], [-34, 13.5],
    [54, -13.5], [64, -13.5], [54, 13.5], [64, 13.5],
    [-54, -13.5], [-64, -13.5], [-54, 13.5],
    [-13.5, 54], [13.5, 54],
  ];
  const sakuraTrees = [[-20, 22], [-34, 21], [-22, 19.5], [-36, 23.5]];
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: .92 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2c6830, roughness: .84, metalness: .04 });
  const sakuraMat = new THREE.MeshStandardMaterial({ color: 0xf4a4c0, emissive: 0x521830, emissiveIntensity: .35, roughness: .78 });
  const allTrees = [...greenTrees, ...sakuraTrees];
  const trunkIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(.20, .30, 3.8, 7), trunkMat, allTrees.length);
  const gCanopyIM = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(2.15, 1), leafMat, greenTrees.length);
  const sCanopyIM = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(2.35, 1), sakuraMat, sakuraTrees.length);
  const dummy = new THREE.Object3D();
  allTrees.forEach(([tx, tz], i) => {
    dummy.position.set(tx, 1.9, tz); dummy.scale.set(1, .95 + (i % 3) * .12, 1); dummy.rotation.set(0, i * 1.1, 0);
    dummy.updateMatrix(); trunkIM.setMatrixAt(i, dummy.matrix);
    if (i < greenTrees.length) {
      dummy.position.set(tx, 4.6 + (i % 3) * .35, tz); dummy.scale.set(1 + (i % 2) * .18, .92 + (i % 3) * .10, 1);
      dummy.updateMatrix(); gCanopyIM.setMatrixAt(i, dummy.matrix);
    } else {
      const si = i - greenTrees.length;
      dummy.position.set(tx, 4.5 + (si % 2) * .3, tz); dummy.scale.set(1.15, .82, 1.15);
      dummy.updateMatrix(); sCanopyIM.setMatrixAt(si, dummy.matrix);
      addCol(tx, tz, .65);
    }
  });
  grp.add(trunkIM, gCanopyIM, sCanopyIM);

  // =========================================================
  // 7) CENTER-GAI STREETLAMPS, BANNERS, TRAFFIC LIGHTS & PROPS
  // =========================================================
  // 6 Twin-globe Center-Gai streetlamps with hanging red/white SHIBUYA banners
  const bannerMat = new THREE.MeshBasicMaterial({ map: T.bannerTex, side: THREE.DoubleSide, toneMapped: false });
  const globeMat = new THREE.MeshBasicMaterial({ color: 0xfff0cc, toneMapped: false });
  const noEntryMat = new THREE.MeshBasicMaterial({ color: 0xe62028, side: THREE.DoubleSide });
  const whiteBasicMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const cgLampCoords = [[42.5, 18], [51.5, 18], [42.5, 36], [51.5, 36], [42.5, 58], [51.5, 58]];
  for (const [lx, lz] of cgLampCoords) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(.12, .18, 6.2, 8), darkMetal); post.position.set(lx, 3.1, lz);
    const cross = new THREE.Mesh(new THREE.BoxGeometry(1.5, .12, .12), darkMetal); cross.position.set(lx, 6.0, lz);
    const gL = new THREE.Mesh(new THREE.SphereGeometry(.26, 8, 8), globeMat); gL.position.set(lx - .65, 6.25, lz);
    const gR = gL.clone(); gR.position.x = lx + .65;
    const ban = new THREE.Mesh(new THREE.PlaneGeometry(.72, 1.55), bannerMat);
    ban.position.set(lx + (lx < 47 ? .52 : -.52), 4.4, lz); ban.rotation.y = Math.PI / 2;
    grp.add(post, cross, gL, gR, ban);
    if (lz === 18) {
      const signPole = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, 2.8, 6), whiteRailMat); signPole.position.set(lx, 1.4, lz - 1.2);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(.34, 14), noEntryMat); disc.position.set(lx, 2.7, lz - 1.22);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(.48, .12, .05), whiteBasicMat); bar.position.set(lx, 2.7, lz - 1.24);
      grp.add(signPole, disc, bar);
    }
  }

  // 4 Scramble Crossing Traffic Light & Streetlamp Clusters (±13.2, ±13.2)
  const coneMat = new THREE.MeshBasicMaterial({ color: 0xcfe8ff, transparent: true, opacity: .075, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const lampOffMat = new THREE.MeshBasicMaterial({ color: 0x222830, toneMapped: false });
  const lampGreenMat = new THREE.MeshBasicMaterial({ color: 0x28ff88, toneMapped: false });
  const lampHeadMat = new THREE.MeshBasicMaterial({ color: 0xeaf4ff, toneMapped: false });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const px = sx * 13.2, pz = sz * 13.2;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.14, .22, 8.2, 10), darkMetal); pole.position.set(px, 4.1, pz);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(5.0, .16, .16), darkMetal); arm.position.set(px - sx * 2.4, 6.4, pz);
    const boxH = new THREE.Mesh(new THREE.BoxGeometry(1.35, .48, .36), darkMetal); boxH.position.set(px - sx * 4.2, 6.4, pz);
    const rLamp = new THREE.Mesh(new THREE.CircleGeometry(.14, 10), sx > 0 ? redBeaconMat : lampOffMat);
    const gLamp = new THREE.Mesh(new THREE.CircleGeometry(.14, 10), sx < 0 ? lampGreenMat : lampOffMat);
    rLamp.position.set(px - sx * 4.6, 6.4, pz - sz * .20); gLamp.position.set(px - sx * 3.8, 6.4, pz - sz * .20);
    if (sz > 0) { rLamp.rotation.y = gLamp.rotation.y = Math.PI; }
    const lampArm = new THREE.Mesh(new THREE.BoxGeometry(1.8, .12, .12), darkMetal); lampArm.position.set(px - sx * .9, 8.15, pz - sz * .6);
    const lampHead = new THREE.Mesh(new THREE.BoxGeometry(.7, .14, .36), lampHeadMat);
    lampHead.position.set(px - sx * 1.4, 8.05, pz - sz * .6);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(4.0, 8.0, 14, 1, true), coneMat);
    cone.position.set(px - sx * 1.4, 4.0, pz - sz * .6);
    grp.add(pole, arm, boxH, rLamp, gLamp, lampArm, lampHead, cone);
    addCol(px, pz, .58);
  }

  // Vending machines along inner block sidewalks
  const vendMat = new THREE.MeshStandardMaterial({ map: T.vendTex, emissive: 0xffffff, emissiveMap: T.vendTex, emissiveIntensity: .65, roughness: .35, metalness: .3 });
  for (const [vx, vz, ry] of [
    [-14.6, -18, Math.PI / 2], [-14.6, -20.2, Math.PI / 2],
    [14.6, -18, -Math.PI / 2], [14.6, 18, -Math.PI / 2],
    [40.6, 14.2, Math.PI / 2], [40.6, 16.4, Math.PI / 2],
  ]) {
    const vm = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.95, .75), vendMat);
    vm.position.set(vx, 1.05, vz); vm.rotation.y = ry; grp.add(vm);
  }

  // White Tokyo sidewalk guardrails along inner block road edges (leaving crosswalks & alleys clear!)
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1]]) {
    for (const [rx, rz, len, horiz] of [[sx * 31, sz * 12.6, 14, true], [sx * 12.6, sz * 31, 14, false]]) {
      const rTop = new THREE.Mesh(new THREE.BoxGeometry(horiz ? len : .12, .12, horiz ? .12 : len), whiteRailMat); rTop.position.set(rx, .98, rz);
      const rMid = rTop.clone(); rMid.position.y = .58;
      grp.add(rTop, rMid);
      for (let k = -1; k <= 1; k++) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(.12, .95, .12), whiteRailMat);
        p.position.set(rx + (horiz ? k * 5 : 0), .52, rz + (horiz ? 0 : k * 5));
        grp.add(p);
      }
    }
  }

  // =========================================================
  // 8) OUTER FRAMING BLOCKS, CONTINUOUS SKYLINE & ROADBLOCKS
  // =========================================================
  // Outer-block framing buildings outside x,z=±52 street corridors
  const outerFrames = [
    [-68, -68, 22, 22, 42, 1], [68, -68, 22, 22, 48, 0], [-68, 68, 22, 22, 36, 3], [68, 68, 22, 22, 44, 1],
    [-68, -30, 18, 18, 30, 0], [68, -30, 18, 18, 34, 3], [68, 30, 18, 18, 32, 3], [-68, 30, 18, 18, 28, 1],
    [-26, 68, 20, 18, 34, 1], [26, 68, 20, 18, 38, 3],
  ];
  outerFrames.forEach(([ox, oz, w, d, h, fi], idx) => {
    addBuilding(ox, oz, w, d, h, fi, 0, true, idx % hSigns.length, idx % 2 === 0 ? 10 + (idx % 3) : -1);
  });

  // Continuous 360-degree Tokyo skyline ring (38 multi-tier skyscrapers at r = 96..134m)
  for (let i = 0; i < 38; i++) {
    const a = (i / 38) * TAU;
    const dist = 98 + (i % 3) * 14 + rng() * 8;
    const x = Math.sin(a) * dist, z = Math.cos(a) * dist;
    const w = 16 + rng() * 12, dep = 14 + rng() * 10, h = 34 + rng() * 58;
    const bGrp = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(w, h, dep), facadeMats[i % facadeMats.length]);
    shaft.position.y = h / 2; bGrp.add(shaft);
    const topH = 8 + rng() * 16;
    const top = new THREE.Mesh(new THREE.BoxGeometry(w * .72, topH, dep * .72), facadeMats[(i + 1) % facadeMats.length]);
    top.position.y = h + topH / 2; bGrp.add(top);
    addRoofDetail(bGrp, w, dep, h + topH, i);
    if (i % 2 === 0) {
      const sw = w * .72, sh = sw * .34;
      const hb = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), hSignMats[i % hSignMats.length]);
      hb.position.set(0, 14 + rng() * (h * .45), -dep / 2 - .2); hb.rotation.y = Math.PI;
      bGrp.add(hb);
    }
    bGrp.position.set(x, 0, z); bGrp.rotation.y = a;
    grp.add(bGrp);
    if (dist < 108) addBoxCol(x, z, w / 2, dep / 2, h + topH, a);
  }

  // Natural street-end hazard barricades & traffic cones at ±84 (NO circular neon cage wall!)
  const barMat = new THREE.MeshStandardMaterial({ map: T.hazardTex, roughness: .82, metalness: .12 });
  const coneOrange = new THREE.MeshStandardMaterial({ color: 0xff4c18, roughness: .55 });
  for (const [bx, bz, ry] of [[84, 0, Math.PI / 2], [-84, 0, Math.PI / 2], [0, 84, 0], [0, -84, 0]]) {
    for (const off of [-6.5, 0, 6.5]) {
      const px = bx + (ry === 0 ? off : 0), pz = bz + (ry === 0 ? 0 : off);
      const br = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.35, .95), barMat);
      br.position.set(px, .68, pz); br.rotation.y = ry; br.receiveShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(5.4, .16, 1.1), curbMat);
      cap.position.set(px, 1.40, pz); cap.rotation.y = ry;
      grp.add(br, cap);
    }
    for (const off of [-9.8, 9.8]) {
      const tc = new THREE.Mesh(new THREE.ConeGeometry(.32, .85, 8), coneOrange);
      tc.position.set(bx + (ry === 0 ? off : 0), .42, bz + (ry === 0 ? 0 : off));
      grp.add(tc);
    }
  }

  // Merge static single-material meshes by (material, receiveShadow) to cut Shibuya draw calls ~460 -> ~30
  grp.updateMatrixWorld(true);
  const buckets = new Map();
  const toRemove = [];
  const oldGeos = new Set();
  grp.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || !o.geometry || !o.material || Array.isArray(o.material)) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    }
    const key = `${o.material.uuid}|${o.receiveShadow ? 1 : 0}`;
    let b = buckets.get(key);
    if (!b) { b = { mat: o.material, recv: !!o.receiveShadow, geos: [] }; buckets.set(key, b); }
    b.geos.push(g);
    toRemove.push(o);
    oldGeos.add(o.geometry);
  });
  for (const o of toRemove) o.parent?.remove(o);
  for (const g of oldGeos) g.dispose();
  for (let i = grp.children.length - 1; i >= 0; i--) {
    const ch = grp.children[i];
    if (ch.isGroup && ch.children.length === 0) grp.remove(ch);
  }
  for (const b of buckets.values()) {
    if (b.geos.length === 1) {
      const m = new THREE.Mesh(b.geos[0], b.mat); m.receiveShadow = b.recv; grp.add(m);
    } else {
      const merged = mergeGeometries(b.geos, false);
      for (const g of b.geos) g.dispose();
      if (merged) { const m = new THREE.Mesh(merged, b.mat); m.receiveShadow = b.recv; grp.add(m); }
    }
  }

  patchGroupFog(grp);

  // Stream real detailed Japanese diorama asset (LittlestTokyo.glb) only on discrete GPUs with mid/high preset
  if (!isTouch && !GPU_HW.isIntegrated && !GPU_HW.isSoftware && opts.gfx !== 'low') {
    loadLittlestTokyo(grp);
  }

  grp.visible = false;
  world.add(grp);
  mapGroups.shibuya = grp;
  mapColliders.shibuya = cols;
}
function setWorldMap(mapId, radius = 52) {
  captureShrineBase();
  activeMapId = mapId === 'shibuya' ? 'shibuya' : 'shrine';
  ARENA = radius;
  G.uMapMode.value = activeMapId === 'shibuya' ? 1 : 0;
  if (activeMapId === 'shibuya') {
    G.uFogA.value.setRGB(.022, .024, .052);
    G.uFogB.value.setRGB(.20, .16, .34);
    G.uFogD.value = .0055;
  } else {
    G.uFogA.value.setRGB(.020, .032, .052);
    G.uFogB.value.setRGB(.20, .27, .36);
    G.uFogD.value = .020;
  }
  colliders.length = 0;
  if (activeMapId === 'shibuya') {
    disposeShrineExt();
    buildShibuyaMap();
    mapGroups.shrineBase.visible = false;
    mapGroups.shibuya.visible = true;
    for (const c of mapColliders.shibuya) colliders.push(c);
  } else {
    disposeShibuyaMap();
    mapGroups.shrineBase.visible = true;
    for (const c of mapColliders.shrineBase) colliders.push(c);
    if (radius >= 70) {
      buildShrineExt();
      mapGroups.shrineExt.visible = true;
      for (const c of mapColliders.shrineExt) colliders.push(c);
    } else {
      disposeShrineExt();
    }
  }
  const shHalf = Math.max(56, Math.ceil(radius + 6));
  if (moon.shadow.camera.right !== shHalf) {
    Object.assign(moon.shadow.camera, { left: -shHalf, right: shHalf, top: shHalf, bottom: -shHalf, far: Math.max(170, shHalf * 2 + 65) });
    moon.shadow.camera.updateProjectionMatrix();
    moon.position.copy(MOON).multiplyScalar(Math.max(75, shHalf + 20));
    if (moon.castShadow) renderer.shadowMap.needsUpdate = true;
  }
}
const colliders = [];
const world = new THREE.Group(); scene.add(world);   // everything the realm can swallow
const NOREFL = 1;                       // layer hidden from the floor reflection
camera.layers.enable(NOREFL);

/* ---------- sky ---------- */
const GL_SKY = /* glsl */`
uniform float uTime, uRealmK, uRealmType, uFlash, uRain; uniform vec3 uMoonDir; uniform sampler2D uNoise; varying vec3 vD;
float hs(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float ridge(float a, float s, float o){ return texture2D(uNoise, vec2(a*s+o, o*.7)).a*.62 + texture2D(uNoise, vec2(a*s*3.1+o, o)).r*.28 + texture2D(uNoise, vec2(a*s*14.+o, .3)).g*.10; }
vec3 night(vec3 d){
  float y=max(d.y,0.), md=dot(d,uMoonDir), ang=acos(clamp(md,-1.,1.));
  vec3 c=mix(vec3(.040,.062,.092),vec3(.0055,.010,.022),pow(y,.42));
  c+=vec3(.16,.22,.30)*pow(max(md,0.),9.)*.55+vec3(.5,.6,.72)*pow(max(md,0.),120.)*.45;
  vec2 g=vec2(atan(d.x,d.z)*70.,d.y*95.), id=floor(g), f=fract(g)-.5; float s=hs(id); if(s>.965){ vec2 o=(vec2(hs(id+7.),hs(id+13.))-.5)*.7; c+=vec3(.75,.85,1.)*exp(-dot(f-o,f-o)*130.)*(s-.965)*26.*smoothstep(.05,.35,y)*(.7+.3*sin(uTime*2.+s*900.)); }
  const float MR=.088; vec3 mx=normalize(cross(vec3(0,1,0),uMoonDir)), my=cross(uMoonDir,mx); vec2 m=vec2(dot(d,mx),dot(d,my))/MR; float r=length(m);
  float disc=smoothstep(1.,.975,r)*step(0.,md);
  if(disc>0.){ float mar=texture2D(uNoise,m*.13+.37).r*.62+texture2D(uNoise,m*.31+.1).b*.38; float cr=texture2D(uNoise,m*.55+.6).g; float limb=sqrt(max(0.,1.-r*r)); vec3 mc=mix(vec3(.50,.54,.60),vec3(1.,.97,.90),smoothstep(.30,.72,mar))*(.82+.34*cr)*(.50+.5*pow(limb,.45)); c=mix(c,mc*1.28,disc); }
  // moonlit cloud
  vec2 p=d.xz/(d.y+.16); float w=uTime*.0035; float n=texture2D(uNoise,p*.060+vec2(w,w*.4)).r*.60+texture2D(uNoise,p*.17+vec2(-w*1.7,w)).r*.28+texture2D(uNoise,p*.52+w*3.).g*.18;
  float cov=mix(.52,.30,uRain); float den=smoothstep(cov,cov+.30,n)*smoothstep(.0,.16,y); float thin=smoothstep(cov+.30,cov,n);
  vec3 cl=mix(vec3(.012,.018,.030),vec3(.070,.095,.135),thin)+vec3(.62,.74,.92)*pow(max(md,0.),14.)*(thin*.9+.05)+vec3(.9,.95,1.)*pow(max(md,0.),160.)*thin;
  cl+=uFlash*vec3(.55,.68,1.)*(.3+n); c=mix(c,cl,den*.92);
  // mountains fade into valley mist
  float a=atan(d.x,-d.z); for(int i=0;i<3;i++){ float fi=float(i); float h=(.17-.042*fi)*ridge(a,.21+.13*fi,fi*.31+.13)*1.35+.012*fi-.01; float mk=smoothstep(.0025,-.0025,d.y-h); vec3 mc=mix(vec3(.034,.052,.076),vec3(.0065,.011,.017),fi*.5); float mist=smoothstep(h,h*.15-.02,d.y); mc=mix(mc,vec3(.060,.085,.115)+vec3(.12,.15,.19)*pow(max(md,0.),4.),mist*(.75-.12*fi)); c=mix(c,mc+uFlash*.05,mk); }
  return c;
}
vec3 mirror(vec3 d){            // the realm: a burning eclipse over a black sea
  float md=dot(d,uMoonDir), ang=acos(clamp(md,-1.,1.)); vec3 mx=normalize(cross(vec3(0,1,0),uMoonDir)), my=cross(uMoonDir,mx); vec2 m=vec2(dot(d,mx),dot(d,my)); float r=length(m), t=atan(m.y,m.x);
  vec3 c=mix(vec3(.050,.010,.006),vec3(.004,.0015,.004),pow(max(d.y,0.),.45));
  const float R=.20; float front=step(0.,md);
  float fl=texture2D(uNoise,vec2(t*.4775+uTime*.004,r*.9-uTime*.03)).r*.6+texture2D(uNoise,vec2(t*1.432-uTime*.006,r*2.2-uTime*.06)).b*.4;
  float co=exp(-max(r-R,0.)*(9.-6.*fl))*front; c+=vec3(1.,.30,.075)*co*co*2.6+vec3(1.,.72,.42)*exp(-abs(r-R)*95.)*5.5*front;
  float ray=pow(texture2D(uNoise,vec2(t*.955,.2+uTime*.004)).a,3.); c+=vec3(1.,.36,.12)*ray*exp(-r*3.)*1.1*front;
  c*=mix(1.,smoothstep(R*.985,R*1.01,r),front);
  vec2 g=vec2(atan(d.x,d.z)*52.,d.y*70.), id=floor(g), f=fract(g)-.5; float s=hs(id); if(s>.95) c+=vec3(1.,.72,.45)*exp(-dot(f,f)*110.)*(s-.95)*22.*smoothstep(0.,.3,d.y);
  vec2 p=d.xz/(d.y+.12); float n=texture2D(uNoise,p*.05+uTime*.004).r*texture2D(uNoise,p*.13-uTime*.003).r; c+=vec3(.36,.055,.020)*smoothstep(.18,.62,n)*smoothstep(0.,.2,d.y)*(1.-smoothstep(R,R+.05,R-r+R*.0)*front)*step(R,r*front+(1.-front));
  return c;
}
vec3 shrineSky(vec3 d){        // Malevolent Shrine: apocalyptic blood-crimson storm, lightning veins & pulsing blood eclipse
  float md=dot(d,uMoonDir); vec3 mx=normalize(cross(vec3(0,1,0),uMoonDir)), my=cross(uMoonDir,mx); vec2 m=vec2(dot(d,mx),dot(d,my)); float r=length(m), t=atan(m.y,m.x);
  vec3 c=mix(vec3(.22,.010,.016),vec3(.006,.0005,.0015),pow(max(d.y,0.),.38));
  // Horizon blood mist glow
  c+=vec3(.42,.022,.028)*exp(-abs(d.y)*6.5);
  // Swirling apocalyptic crimson storm clouds
  vec2 p=d.xz/(max(d.y,.0)+.15); float w=uTime*.016;
  float n1=texture2D(uNoise,p*.055+vec2(w,-w*.6)).r;
  float n2=texture2D(uNoise,p*.14+vec2(-w*1.7,w*1.1)).b;
  float n3=texture2D(uNoise,p*.36+vec2(w*2.4,w*.8)).g;
  float cld=n1*.55+n2*.32+n3*.13;
  float cldMask=smoothstep(.28,.76,cld)*smoothstep(-.04,.28,d.y);
  c=mix(c,vec3(.025,.002,.004),cldMask*.65);
  c+=vec3(.78,.045,.055)*smoothstep(.52,.88,cld)*smoothstep(-.02,.32,d.y)*(.75+.25*sin(uTime*1.8+n1*6.));
  // Jagged crimson lightning veins across high clouds
  float ltRidge=1.-abs(n2*2.-1.); float lt=pow(clamp(ltRidge,0.,1.),26.)*smoothstep(.45,.75,n1)*smoothstep(.12,.55,d.y);
  float ltPulse=pow(.5+.5*sin(uTime*7.3+n3*18.),8.);
  c+=vec3(1.,.24,.18)*lt*ltPulse*3.5;
  // Pulsing Blood Eclipse with radial crimson god-rays
  const float R=.17; float front=step(0.,md);
  float fl=texture2D(uNoise,vec2(t*.55+uTime*.008,r*.85-uTime*.05)).r*.6+texture2D(uNoise,vec2(t*1.65-uTime*.011,r*2.2-uTime*.08)).b*.4;
  float co=exp(-max(r-R,0.)*(6.2-3.8*fl))*front;
  float rays=pow(texture2D(uNoise,vec2(t*1.25,.25+uTime*.006)).a,3.2)*exp(-r*2.4)*front;
  c+=vec3(1.,.06,.05)*co*3.4+vec3(1.,.38,.24)*exp(-abs(r-R)*92.)*6.2*front+vec3(.95,.12,.08)*rays*1.6;
  c*=mix(1.,smoothstep(R*.975,R*1.008,r),front);
  return c;
}
vec3 voidSky(vec3 d){          // Unlimited Void: JJK anime infinite cosmos, cyan-violet nebulae, light-speed streaks & event horizon
  float md=dot(d,uMoonDir); vec3 mx=normalize(cross(vec3(0,1,0),uMoonDir)), my=cross(uMoonDir,mx); vec2 m=vec2(dot(d,mx),dot(d,my)); float r=length(m), t=atan(m.y,m.x);
  vec3 c=mix(vec3(.004,.014,.036),vec3(.0005,.0015,.006),pow(max(d.y,0.),.45));
  // Tilted galactic Milky Way / cosmic horizon band
  float galY=d.y*.82+d.x*.38-d.z*.24;
  float galBand=exp(-galY*galY*16.);
  vec2 gp=vec2(atan(d.x,d.z)*.65,galY*2.4);
  float gn1=texture2D(uNoise,gp+vec2(uTime*.008,-uTime*.004)).r;
  float gn2=texture2D(uNoise,gp*2.3-vec2(uTime*.012,uTime*.006)).b;
  vec3 nebCol=mix(vec3(.06,.48,.92),vec3(.48,.16,.88),smoothstep(.25,.75,gn2));
  c+=nebCol*galBand*smoothstep(.15,.72,gn1)*(.75+.35*gn2);
  // Deep cosmic nebulae clouds overhead
  vec2 p=d.xz/(max(d.y,.0)+.22);
  float neb=texture2D(uNoise,p*.045+uTime*.005).r*texture2D(uNoise,p*.11-uTime*.004).b;
  float neb2=texture2D(uNoise,p*.085+vec2(-uTime*.006,uTime*.003)).a;
  c+=mix(vec3(.04,.32,.68),vec3(.38,.12,.66),neb2)*smoothstep(.10,.52,neb)*smoothstep(-.08,.45,d.y)*1.25;
  // Dense dual-layer anime starfield (crisp pinpoint white, cyan & lavender stars)
  vec2 g1=vec2(atan(d.x,d.z)*95.,d.y*128.), id1=floor(g1), f1=fract(g1)-.5; float s1=hs(id1);
  if(s1>.905){ vec2 o1=(vec2(hs(id1+5.),hs(id1+11.))-.5)*.65; vec3 sc=mix(vec3(.65,.95,1.),vec3(.92,.82,1.),hs(id1+3.)); c+=sc*exp(-dot(f1-o1,f1-o1)*180.)*(s1-.905)*42.*(.65+.35*sin(uTime*3.4+s1*800.)); }
  vec2 g2=vec2(atan(d.x,d.z)*48.,d.y*64.), id2=floor(g2), f2=fract(g2)-.5; float s2=hs(id2+19.);
  if(s2>.962){ vec2 o2=(vec2(hs(id2+7.),hs(id2+17.))-.5)*.6; c+=vec3(1.,.98,1.)*exp(-dot(f2-o2,f2-o2)*120.)*(s2-.962)*55.*(.75+.25*sin(uTime*2.1+s2*500.)); }
  // Cosmic Event Horizon backdrop glow & radial light-speed anime rays
  const float R=.18; float front=step(0.,md);
  float swirl=texture2D(uNoise,vec2(t*.63+uTime*.09,r*1.6-uTime*.14)).r*.6+texture2D(uNoise,vec2(t*1.9-uTime*.12,r*3.2)).a*.5;
  float halo=exp(-max(r-R,0.)*(5.2-2.6*swirl))*front;
  c+=vec3(.18,.82,1.)*halo*2.4+vec3(.62,.36,1.)*halo*swirl*1.5+vec3(1.,.99,1.)*exp(-abs(r-R)*95.)*5.8*front;
  float streaks=pow(texture2D(uNoise,vec2(t*4.2,r*.35-uTime*.11)).a,4.2);
  c+=vec3(.65,.95,1.)*streaks*exp(-abs(r-R)*1.8)*2.8*front;
  // Subtle horizontal anamorphic horizon streak
  float hFlare=exp(-abs(m.y)*28.)*exp(-abs(m.x)*2.4)*front;
  c+=vec3(.55,.92,1.)*hFlare*1.4;
  c*=mix(1.,smoothstep(R*.96,R*1.005,r),front);
  return c;
}
void main(){ vec3 d=normalize(vD); vec3 c; float e=uRealmK*1.45-.12, q=d.y+(texture2D(uNoise,vec2(atan(d.x,d.z)*.32,d.y*.8)).r-.5)*.22; float k=smoothstep(e+.02,e-.02,q)*step(.001,uRealmK);
  vec3 rm = uRealmType > 1.5 ? voidSky(d) : (uRealmType > .5 ? shrineSky(d) : mirror(d));
  vec3 ec = uRealmType > 1.5 ? vec3(.8,2.4,3.8) : (uRealmType > .5 ? vec3(3.6,.3,.25) : vec3(3.,.9,.3));
  c = k>.999 ? rm : k<.001 ? night(d) : mix(night(d),rm,k); c+=ec*exp(-abs(q-e)*46.)*step(.001,uRealmK)*step(uRealmK,.999); gl_FragColor=vec4(c,1.); }`;
let sky;
function buildSky() {
  const m = shader(`varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`, GL_SKY, {}, { side: THREE.BackSide, depthWrite: false });
  sky = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 32), m); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
  const pm = new THREE.PMREMGenerator(renderer), s = new THREE.Scene(), domeMat = shader(`varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`, GL_SKY.replace('void main(){', 'uniform float kk; void main(){').replace('gl_FragColor=vec4(c,1.)', 'if(d.y<0.) c=mix(vec3(.018,.022,.028),c,smoothstep(-.25,0.,d.y)); gl_FragColor=vec4(min(c,vec3(3.)),1.)'), {}, { side: THREE.BackSide }), dome = new THREE.Mesh(sky.geometry, domeMat);
  dome.scale.setScalar(.1); s.add(dome); scene.environment = pm.fromScene(s, .02, .1, 100).texture; scene.environmentIntensity = 2.1;
  handScene.environment = scene.environment; domeMat.dispose(); pm.dispose();
}

/* ---------- lights ---------- */
const moon = new THREE.DirectionalLight(0xa9c4ff, 2.7);
const lamps = [], dyn = [];
function buildLights() {
  moon.castShadow = !!Q.worldShadow; moon.shadow.mapSize.set(Q.shadow, Q.shadow); Object.assign(moon.shadow.camera, { left: -56, right: 56, top: 56, bottom: -56, near: 10, far: 170 });
  moon.shadow.bias = -.0007; moon.shadow.normalBias = .06; moon.shadow.radius = 2.2; moon.position.copy(MOON).multiplyScalar(75); scene.add(moon, moon.target);
  const spots = [[-4.2, 4.2, -38], [4.2, 4.2, -38], [26, 4.0, -26], [-24, 3.2, -16]];
  for (let i = 0; i < Q.lamps; i++) { const l = new THREE.PointLight(0xff8a3c, i < 2 ? 64 : 46, 26, 1.75); l.position.set(...spots[i]); l.userData.i = l.intensity; scene.add(l); lamps.push(l); }
  for (let i = 0; i < Q.dyn; i++) { const l = new THREE.PointLight(0xffffff, 0, 24, 1.8); l.position.set(0, -50, 0); scene.add(l); dyn.push({ l, life: 0, max: 1, power: 0, prio: 0 }); }
}
/* short-lived spell lights share a fixed pool, so shaders never recompile */
function flashLight(pos, col, power, life, follow, prio = 1) {
  const cap = Math.min(dyn.length, Q.dynMax || dyn.length);
  let b = null; for (let i = 0; i < cap; i++) if (dyn[i].life <= 0) { b = dyn[i]; break; }
  if (!b) { for (let i = 0; i < cap; i++) { const d = dyn[i]; if (d.prio <= prio && (!b || d.power * d.life / d.max < b.power * b.life / b.max)) b = d; } if (!b) return null; }
  b.l.color.copy(col); b.l.position.copy(pos); b.power = power; b.life = b.max = life; b.follow = follow; b.prio = prio; b.hold = false; b.id = (b.id || 0) + 1; return b;
}
function updateLights(dt, t) {
  const dCap = Math.min(dyn.length, Q.dynMax || dyn.length);
  for (let i = 0; i < dyn.length; i++) { const d = dyn[i]; if (i < dCap && d.life > 0) { d.life -= dt; const k = Math.max(0, d.life / d.max); d.l.intensity = d.power * (d.hold ? 1 : k * k) * (.88 + .12 * Math.sin(t * 43 + d.power)); if (d.follow) d.l.position.copy(d.follow); } else { d.l.intensity = 0; d.follow = null; if (i >= dCap) d.life = 0; } }
  const rk = 1 - G.uRealmK.value, lCap = Math.min(lamps.length, Q.lampsMax || lamps.length);
  for (let i = 0; i < lamps.length; i++) { const l = lamps[i]; l.intensity = i < lCap ? l.userData.i * rk * (.86 + .10 * Math.sin(t * 7.3 + i * 4) + .07 * Math.sin(t * 17.1 + i)) : 0; }
}

/* ---------- floor with planar reflection ---------- */
const refl = { rt: null, cam: new THREE.PerspectiveCamera(), M: { value: new THREE.Matrix4() }, tex: { value: null }, on: { value: 0 }, plane: new THREE.Plane(), clip: new THREE.Vector4(), q: new THREE.Vector4(), frame: 0 };
refl.cam.layers.set(0);
let floor;
function buildFloor() {
  const p = bakeSet(Q.tex, BODY.paving, 3.6), g = bakeSet(Q.tex / 2, BODY.ground, 3.2);
  const u = { tP: { value: p.map }, tPn: { value: p.normalMap }, tPo: { value: p.roughnessMap }, tG: { value: g.map }, tGn: { value: g.normalMap }, tRefl: refl.tex, uReflM: refl.M, uReflOn: refl.on, tSeal: { value: TEX.seal }, uSealK: FXU.uSealK, uSealCol: FXU.uSealCol, uMapMode: G.uMapMode };
  const m = stdMat({ color: 0xffffff, roughness: 1, envMapIntensity: .55 }, 'floor', {
    u, fPars: /* glsl */`uniform sampler2D tP,tPn,tPo,tG,tGn,tRefl,tSeal; uniform mat4 uReflM; uniform float uSealK, uMapMode, uReflOn; uniform vec3 uSealCol; float gPud,gIn,gGr; vec3 gN;
      float rip(vec2 p,float t){ vec2 i=floor(p),f=fract(p)-.5; float h=fract(sin(dot(i,vec2(127.1,311.7)))*43758.5); float a=fract(t+h); float d=length(f-(vec2(h,fract(h*7.3))-.5)*.5); return sin((d-a*.45)*60.)*exp(-abs(d-a*.45)*26.)*(1.-a); }`,
    fColor: /* glsl */`{
      vec2 w=wPos.xz, uvP=vec2(w.x,-w.y)/6.2, uvG=vec2(w.x,-w.y)/3.7; float R=length(w), nb=texture2D(uNoise,w*.035).r, nc=texture2D(uNoise,w*.0105+.21).r;
      if(uMapMode > .5){
        float ax = abs(w.x), ay = abs(w.y);
        float inMain = max(step(ax, 12.0), step(ay, 12.0));
        float inSide = max(step(42.0, ax) * step(ax, 52.0), step(42.0, ay) * step(ay, 52.0));
        float isHachiko = step(-42.0, w.x) * step(w.x, -12.0) * step(12.0, w.y) * step(w.y, 42.0);
        float isCenterGai = step(42.0, w.x) * step(w.x, 52.0) * step(12.0, w.y) * step(w.y, 76.0);
        float isRoad = clamp(inMain + inSide, 0.0, 1.0) * (1.0 - isCenterGai) * (1.0 - isHachiko);
        float grain = texture2D(uNoise, w * .45).r * .5 + texture2D(uNoise, w * 1.4).g * .5;
        vec3 asphalt = vec3(.036, .038, .048) * (.72 + .56 * grain);
        // Red asphalt warning strips just outside the 4 Scramble crosswalks
        float redN = step(18.4, ay) * step(ay, 21.2) * step(ax, 11.8);
        float redE = step(18.4, ax) * step(ax, 21.2) * step(ay, 11.8);
        asphalt = mix(asphalt, vec3(.24, .06, .065) * (.80 + .35 * grain), clamp(redN + redE, 0.0, 1.0));
        // Concrete sidewalk tile grid
        vec2 tGrid = abs(fract(w * .45) - .5);
        float tileGroove = smoothstep(.44, .49, max(tGrid.x, tGrid.y));
        vec3 walkCol = mix(vec3(.078, .084, .100), vec3(.040, .043, .052), tileGroove) * (.85 + .30 * nb);
        // Warm pinkish-terracotta brick plaza paving (Hachiko Square & Center-Gai)
        vec2 bUv = vec2(w.x * .9 + step(.5, fract(w.y * .9)) * .45, w.y * 1.8);
        vec2 bG = abs(fract(bUv) - .5);
        float brickGroove = smoothstep(.42, .48, max(bG.x, bG.y));
        float brickVar = texture2D(uNoise, floor(bUv) * .17).r;
        vec3 brickCol = mix(vec3(.155, .100, .102), vec3(.075, .052, .055), brickGroove) * (.78 + .44 * brickVar);
        // Yellow tactile paving strips (点字ブロック) across Hachiko Square & road edges
        float tStrip1 = isHachiko * step(abs(w.x + w.y), .42);
        float tStrip2 = isHachiko * step(abs(w.x - (-13.6)), .34) * step(13.5, w.y) * step(w.y, 40.5);
        float tStrip3 = isHachiko * step(abs(w.y - 13.6), .34) * step(-40.5, w.x) * step(w.x, -13.5);
        float tStrip4 = isHachiko * step(abs((w.x + 28.0) * .7 - (w.y - 24.0) * .7), .36) * step(abs(w.x + 28.0), 12.0);
        float tactile = clamp(tStrip1 + tStrip2 + tStrip3 + tStrip4, 0.0, 1.0);
        float bumps = .82 + .18 * step(.35, fract(w.x * 6.0)) * step(.35, fract(w.y * 6.0));
        brickCol = mix(brickCol, vec3(.62, .50, .12) * bumps, tactile);
        float isBrick = clamp(isHachiko + isCenterGai, 0.0, 1.0);
        vec3 col = mix(walkCol, brickCol, isBrick);
        col = mix(col, asphalt, isRoad);
        // Central Shibuya Scramble Crossing zebra stripes (4 cardinal + 2 diagonal)
        float cwN = step(12.6, ay) * step(ay, 18.2) * step(ax, 11.2) * step(.48, fract((w.x + 12.0) * .55));
        float cwE = step(12.6, ax) * step(ax, 18.2) * step(ay, 11.2) * step(.48, fract((w.y + 12.0) * .55));
        float d1 = abs(w.x + w.y), d2 = abs(w.x - w.y);
        float cwD1 = step(d1, 2.3) * step(ax, 10.6) * step(ay, 10.6) * step(.5, fract((w.x - w.y) * .42));
        float cwD2 = step(d2, 2.3) * step(ax, 10.6) * step(ay, 10.6) * step(.5, fract((w.x + w.y) * .42));
        // Secondary crosswalks at outer street intersections (|x| or |y| in 42..52)
        float scwX = step(42.5, ax) * step(ax, 51.5) * step(12.2, ay) * step(ay, 16.0) * step(.5, fract((w.x + 1.0) * .65)) * (1.0 - isCenterGai);
        float scwY = step(42.5, ay) * step(ay, 51.5) * step(12.2, ax) * step(ax, 16.0) * step(.5, fract((w.y + 1.0) * .65));
        float stripe = clamp(cwN + cwE + cwD1 + cwD2 + scwX + scwY, 0.0, 1.0) * (.80 + .20 * grain);
        col = mix(col, vec3(.66, .70, .76), stripe);
        // Double yellow center lane dividers + dashed white lane lines on main avenues
        float ylN = step(abs(ax - .24), .09) * step(21.5, ay) * step(ay, 86.0);
        float ylE = step(abs(ay - .24), .09) * step(21.5, ax) * step(ax, 86.0);
        col = mix(col, vec3(.70, .52, .11), clamp(ylN + ylE, 0.0, 1.0));
        float wlN = step(abs(ax - 5.9), .08) * step(.42, fract(w.y * .18)) * step(21.5, ay) * step(ay, 86.0);
        float wlE = step(abs(ay - 5.9), .08) * step(.42, fract(w.x * .18)) * step(21.5, ax) * step(ax, 86.0);
        col = mix(col, vec3(.58, .62, .68), clamp(wlN + wlE, 0.0, 1.0));
        diffuseColor.rgb = col;
        gGr = 0.0;
        float pudBase = smoothstep(.30, .68, nc * .65 + nb * .35);
        gPud = pudBase * mix(mix(.26, .16, isBrick), 1.0, isRoad);
        vec3 n = vec3((grain - .5) * .12, (nb - .5) * .12, 1.0);
        n.xy *= mix(1.0, .06, gPud);
        float rr = uRain * (rip(w * 2.1, uTime * 1.4) + rip(w * 3.3 + 7., uTime * 1.7));
        n.xy += rr * .10 * (.25 + gPud);
        gIn = uRealm.w > 0. ? smoothstep(.0, .12, uRealm.w - distance(wPos, uRealm.xyz)) : 0.;
        if(gIn > 0.){ vec2 wv=vec2(texture2D(uNoise,w*.05+uTime*.012).g-.5,texture2D(uNoise,w*.05-uTime*.010+.5).g-.5)*.10; n=mix(n,normalize(vec3(wv,1.)),gIn); }
        gN = normalize(vec3(n.x, n.z, -n.y));
        roughnessFactor0 = mix(mix(mix(.56, .66, isBrick), .34, isRoad), .035, gPud);
        aoK = 1.0;
      } else {
        float pave = 1. - smoothstep(22.5, 25.5, R + (nb - .5) * 4.);
        pave = max(pave, (1. - smoothstep(4.2, 5.8, abs(w.x) + (nb - .5) * 1.4)) * (1. - smoothstep(50., 55., R)));
        pave = max(pave, (1. - smoothstep(3.6, 5.2, abs(w.y) + (nb - .5) * 1.4)) * (1. - smoothstep(48., 53., R)));
        pave = max(pave, 1. - smoothstep(10.5, 13.5, length(w - vec2(34., -34.)) + (nb - .5) * 2.5));
        pave = max(pave, 1. - smoothstep(2.2, 3.8, abs(R - 39.) + (nb - .5) * 1.8));
        gGr = 1. - pave;
        vec3 cP=texture2D(tP,uvP).rgb*(.72+.56*nb), cG=texture2D(tG,uvG).rgb; diffuseColor.rgb=mix(cP,cG,gGr);
        vec4 o=texture2D(tPo,uvP); gPud=smoothstep(.445-.14*uRain,.60-.14*uRain,nc*.62+nb*.38)*(1.-gGr*.75);
        vec3 nP=texture2D(tPn,uvP).xyz*2.-1., nG=texture2D(tGn,uvG).xyz*2.-1.; vec3 n=mix(nP,nG,gGr); n.xy*=mix(1.,.10,gPud);
        float rr=uRain*(rip(w*2.1,uTime*1.4)+rip(w*3.3+7.,uTime*1.7)); n.xy+=rr*.10*(.25+gPud);
        gIn=uRealm.w>0. ? smoothstep(.0,.12,uRealm.w-distance(wPos,uRealm.xyz)) : 0.;
        if(gIn>0.){ float d=length(w-cameraPosition.xz); vec2 wv=vec2(texture2D(uNoise,w*.05+uTime*.012).g-.5,texture2D(uNoise,w*.05-uTime*.010+.5).g-.5)*.10; vec2 q=w-uRealm.xz; float L=length(q); wv+=normalize(q+.001)*sin(L*3.-uTime*4.)*.045*exp(-L*.06); n=mix(n,normalize(vec3(wv,1.)),gIn); }
        gN=normalize(vec3(n.x,n.z,-n.y)); roughnessFactor0=mix(mix(o.g*.70,.94,gGr),.045,gPud); aoK=mix(o.r,1.,max(gGr,gIn)); 
        diffuseColor.rgb*=mix(.78,.42,gPud)*aoK;
      }
      vec3 realmFloor = uRealmType > 1.5 ? vec3(.001, .003, .008) : (uRealmType > .5 ? vec3(.024, .002, .003) : vec3(.002));
      diffuseColor.rgb=mix(diffuseColor.rgb,realmFloor,gIn); }`,
    fRough: 'roughnessFactor=mix(roughnessFactor0, uRealmType > 1.5 ? .025 : .045, gIn);',
    fNormal: 'normal=normalize((viewMatrix*vec4(gN,0.)).xyz);',
    fEmis: /* glsl */`{ if(uRealm.w>0.){ float rd=distance(wPos,uRealm.xyz)-uRealm.w; vec3 rc=uRealmType>1.5?vec3(.7,2.8,5.):(uRealmType>.5?vec3(5.,.3,.35):vec3(5.,1.5,.5)); totalEmissiveRadiance+=rc*exp(-abs(rd)*2.4)*step(uRealmK,.98);
      if(gIn>.01){ float dR=length(wPos.xz-uRealm.xz);
        if(uRealmType>1.5){ float ring=pow(max(0.,sin(dR*1.65-uTime*3.2)),16.)*exp(-dR*.028); float grid=smoothstep(.96,1.,sin(wPos.x*.75)*sin(wPos.z*.75))*exp(-dR*.035); totalEmissiveRadiance+=(vec3(.22,.82,1.)*ring*.42+vec3(.55,.38,1.)*grid*.16)*gIn; }
        else if(uRealmType>.5){ float br=pow(max(0.,sin(dR*1.2-uTime*2.4)),12.)*exp(-dR*.024); float vein=smoothstep(.76,.96,texture2D(uNoise,wPos.xz*.06+uTime*.015).a)*exp(-dR*.022); totalEmissiveRadiance+=(vec3(.85,.04,.06)*br*.36+vec3(.55,.02,.03)*vein*.32)*gIn; }
      } }
      vec2 s=wPos.xz/15.; float L=length(s); if(uSealK>.001&&L<1.){ float a=uTime*.06; mat2 r2=mat2(cos(a),-sin(a),sin(a),cos(a)); float t=texture2D(tSeal,(L<.65?s*r2:s*transpose(r2))*.5+.5).r; totalEmissiveRadiance+=uSealCol*t*uSealK*(.7+.6*texture2D(uNoise,s*.6+uTime*.05).r); } }`,
    fOut: `if(uMapMode < .5) ` + GL_RING + /* glsl */` if(uReflOn > .5){ vec4 rc=uReflM*vec4(wPos,1.); vec2 ruv=rc.xy/rc.w; float dist=length(vViewPosition); vec3 V=normalize(cameraPosition-wPos); ruv+=gN.xz*vec2(.055,.13)*mix(1.,.55,gPud)*clamp(6./dist,.25,1.);
      float ro=roughnessFactor, lod=clamp(ro*7.2-.2,0.,5.5); vec3 rf=textureLod(tRefl,ruv,lod).rgb; if(lod>1.) rf=(rf+textureLod(tRefl,ruv+vec2(0.,.022*lod*.5),lod).rgb+textureLod(tRefl,ruv-vec2(0.,.014*lod*.5),lod).rgb)/3.;
      float f=pow(1.-max(dot(V,gN),0.),5.); float F=.028+.972*f; float amt=F*mix(pow(1.-ro,2.2)*1.5,1.,max(gPud,gIn))*(1.-gGr*.7); outgoingLight+=rf*amt; }`,
    done: s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'float roughnessFactor0=1., aoK=1.;\n#include <map_fragment>'); },
  });
  floor = new THREE.Mesh(new THREE.CircleGeometry(200, 96), m); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.layers.set(NOREFL); scene.add(floor);
}
const _rfN = V3(0, 1, 0), _rfPos = V3(), _rfLook = V3(), _rfUp = V3(), _rfOrigin = V3(0, -.02, 0), _rfRot = new THREE.Matrix4();
function renderReflection() {
  const c = refl.cam;
  camera.getWorldPosition(_rfPos);
  _rfRot.extractRotation(camera.matrixWorld);
  _rfLook.set(0, 0, -1).applyMatrix4(_rfRot).add(_rfPos);
  _rfUp.set(0, 1, 0).applyMatrix4(_rfRot);
  _rfUp.y *= -1; _rfLook.y *= -1;
  c.position.set(_rfPos.x, -_rfPos.y, _rfPos.z); c.up.copy(_rfUp); c.lookAt(_rfLook); c.near = camera.near; c.far = camera.far; c.updateMatrixWorld(); c.projectionMatrix.copy(camera.projectionMatrix);
  // lookAt gives a true camera; mirroring lives in the texture lookup
  refl.M.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
  refl.plane.setFromNormalAndCoplanarPoint(_rfN, _rfOrigin).applyMatrix4(c.matrixWorldInverse);
  const cp = refl.clip.set(refl.plane.normal.x, refl.plane.normal.y, refl.plane.normal.z, refl.plane.constant), P = c.projectionMatrix, q = refl.q;
  q.x = (Math.sign(cp.x) + P.elements[8]) / P.elements[0]; q.y = (Math.sign(cp.y) + P.elements[9]) / P.elements[5]; q.z = -1; q.w = (1 + P.elements[10]) / P.elements[14];
  cp.multiplyScalar(2 / cp.dot(q)); P.elements[2] = cp.x; P.elements[6] = cp.y; P.elements[10] = cp.z + 1; P.elements[14] = cp.w;
  c.projectionMatrixInverse.copy(P).invert();
  renderer.setRenderTarget(refl.rt); renderer.clear(); renderer.render(scene, c);
}

/* ---------- building kit ---------- */
const kit = {};
const put = (k, g) => (kit[k] ||= []).push(g);
const place = (g, x, y, z, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V3(1, 1, 1)));
function box(w, h, d, s = .5) {            // box whose grain follows its longest side
  const g = new THREE.BoxGeometry(w, h, d), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, L = w >= h && w >= d ? 0 : h >= d ? 1 : 2, o = Math.random() * 7;
  for (let i = 0; i < p.count; i++) { const c = [p.getX(i), p.getY(i), p.getZ(i)], a = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))], ax = a[0] > .5 ? 0 : a[1] > .5 ? 1 : 2; const r = [0, 1, 2].filter(k => k !== ax); let v = r.includes(L) ? L : r[1], u = r.find(k => k !== v); uv.setXY(i, c[u] * s + o, c[v] * s + o); }
  return g;
}
function cyl(r0, r1, h, seg = 20, s = .5) { const g = new THREE.CylinderGeometry(r0, r1, h, seg, 1), uv = g.attributes.uv, R = Math.round(TAU * r1 * s * 6) / 6 || 1; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * R, uv.getY(i) * h * s); return g; }
const lathe = (pts, seg = 6) => { const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg); const f = g.toNonIndexed(); f.computeVertexNormals(); f.setIndex([...Array(f.attributes.position.count).keys()]); return f; };

function roof(a, b, ra, H, U, over, x, y, z, o = {}) {
  // swept hip roof: a,b half sizes at the eaves, ra half ridge length, U corner lift
  const sides = [[0, a, b, ra], [1, b, a, 0], [2, a, b, ra], [3, b, a, 0]], NU = 28, NV = 12, top = o.top || 0;
  const prof = v => H * (.42 * v + .58 * v * v);
  const pt = (s, u, v) => { const [k, hw, hd, rr] = sides[s]; const lift = U * Math.pow(Math.abs(u), 3.2) * (1 - v) ** 2, ex = 1 + .035 * Math.abs(u) ** 3 * (1 - v); const lx = lerp(hw * u, (k % 2 ? top : rr + top) * u, v) * ex, lz = lerp(hd, k % 2 ? rrOf(k) : top, v) * ex, yy = prof(v) + lift; return k === 0 ? [lx, yy, lz] : k === 2 ? [-lx, yy, -lz] : k === 1 ? [lz, yy, -lx] : [-lz, yy, lx]; };
  const rrOf = k => ra + top;
  for (const under of [0, 1]) for (let s = 0; s < 4; s++) {
    const P = [], T = [], I = [], hw = sides[s][1], len = Math.hypot(H, sides[s][2]);
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const u = i / NU * 2 - 1, v = j / NV, p = pt(s, u, v); P.push(p[0], p[1] - under * .22, p[2]); T.push(under ? u * hw * .4 : p[s % 2 ? 2 : 0] * .42, v * len * (under ? .4 : .42)); }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const p = j * (NU + 1) + i, q = p + NU + 1; under ? I.push(p, q, p + 1, q, q + 1, p + 1) : I.push(p, p + 1, q, q, p + 1, q + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); g.computeVertexNormals();
    const n = g.attributes.normal; if ((under ? -1 : 1) * n.getY(NU / 2 | 0) < 0) { for (let i = 0; i < I.length; i += 3) [I[i], I[i + 1]] = [I[i + 1], I[i]]; g.setIndex(I); g.computeVertexNormals(); }
    put(under ? 'wood' : 'tile', place(g, x, y, z));
  }
  // fascia, rafters, hips and ridge
  for (let s = 0; s < 4; s++) {
    for (let i = 0; i < 16; i++) { const p = pt(s, i / 8 - 1, 0), q = pt(s, (i + 1) / 8 - 1, 0), L = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); const g = box(L + .04, .24, .12); const m = new THREE.Matrix4().lookAt(V3(...p), V3(...q), V3(0, 1, 0)); g.rotateY(Math.PI / 2); g.applyMatrix4(m); put('red', place(g, x + (p[0] + q[0]) / 2, y + (p[1] + q[1]) / 2 - .12, z + (p[2] + q[2]) / 2)); }
    if (!o.lite) for (let i = 1; i < sides[s][1] * 2.2; i++) { const u = i / (sides[s][1] * 2.2) * 2 - 1, p = V3(...pt(s, u, .02)), q = V3(...pt(s, u * .98, .34)), L = p.distanceTo(q); const g = box(.09, .10, L); g.applyMatrix4(new THREE.Matrix4().lookAt(p, q, V3(0, 1, 0))); put('red', place(g, x + (p.x + q.x) / 2, y + (p.y + q.y) / 2 - .31, z + (p.z + q.z) / 2)); }
    for (let i = 0; i < 9; i++) { const p = V3(...pt(s, 1, i / 9)), q = V3(...pt(s, 1, (i + 1) / 9)), L = p.distanceTo(q); const g = box(.24, .30, L + .06, .42); g.applyMatrix4(new THREE.Matrix4().lookAt(p, q, V3(0, 1, 0))); put('tile', place(g, x + (p.x + q.x) / 2, y + (p.y + q.y) / 2 + .09, z + (p.z + q.z) / 2)); }
  }
  if (ra > .5) { put('tile', place(box(ra * 2 + .9, .55, .38, .42), x, y + H + .2, z)); put('tile', place(box(ra * 2 + 1.1, .14, .56, .42), x, y + H + .5, z)); for (const s of [-1, 1]) { put('tile', place(box(.26, 1.05, .8, .42), x + s * (ra + .5), y + H + .38, z)); put('gold', place(cyl(.17, .17, .1, 16), x + s * (ra + .66), y + H + .42, z, 0, 0, Math.PI / 2)); } }
}
function torii(x, z, s, ry = 0, plaque) {
  const t = (k, g, lx, ly, lz, rz = 0) => { place(g, lx * s, ly * s, lz * s, 0, 0, rz); put(k, place(g, x, 0, z, 0, ry)); };
  for (const e of [-1, 1]) { t('red', cyl(.27 * s, .34 * s, 6.2 * s, 24), e * 2.9, 3.1, 0, e * .035); t('black', cyl(.40 * s, .43 * s, .75 * s, 24), e * 3.0, .375, 0); t('stone', cyl(.56 * s, .62 * s, .22 * s, 24), e * 3.0, .11, 0); t('black', cyl(.36 * s, .36 * s, .16 * s, 24), e * 2.79, 6.2, 0); }
  t('red', box(7.0 * s, .42 * s, .30 * s), 0, 5.0, 0); t('black', box(.16 * s, .60 * s, .34 * s), -2.4, 5.0, .02); t('black', box(.16 * s, .60 * s, .34 * s), 2.4, 5.0, .02);
  for (const [k, w, h, d, y, c] of [['red', 8.2, .40, .46, 6.35, .34], ['black', 9.0, .28, .74, 6.72, .46]]) {
    const g = new THREE.BoxGeometry(w * s, h * s, d * s, 24, 1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i) / (w * s / 2); p.setY(i, p.getY(i) + c * s * Math.abs(u) ** 2.4); p.setX(i, p.getX(i) + p.getY(i) * .12 * Math.sign(u) * Math.abs(u) ** 8); } const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * .3, uv.getX(i) * w * s * .5); g.computeVertexNormals(); t(k, g, 0, y, 0);
  }
  t('red', box(.42 * s, .95 * s, .26 * s), 0, 5.68, 0);
  if (plaque) { const m = new THREE.Mesh(new THREE.PlaneGeometry(.95 * s, 1.35 * s), stdMat({ map: TEX.plaque, roughness: .5 }, 'plq', { world: 1 })); TEX.plaque.colorSpace = THREE.SRGBColorSpace; m.position.set(x, 5.72 * s, z + .30 * s); m.rotation.x = .10; world.add(m); }
  if (Math.hypot(x, z) < 52) for (const e of [-1, 1]) colliders.push({ x: x + e * 2.95 * s * Math.cos(ry), z: z - e * 2.95 * s * Math.sin(ry), r: .45 * s });
}
function rope(a, b, sag, r, z) {          // twisted shimenawa with paper streamers
  const c = new THREE.QuadraticBezierCurve3(V3(a[0], a[1], z), V3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - sag * 2, z), V3(b[0], b[1], z)), pts = c.getPoints(60);
  for (let k = 0; k < 3; k++) { const P = pts.map((p, i) => { const t = i / 60, R = r * (.35 + .65 * Math.sin(Math.PI * clamp(t, .03, .97))), an = k / 3 * TAU + t * 34; return V3(p.x, p.y + Math.sin(an) * R * .62, p.z + Math.cos(an) * R * .62); }); const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P), 110, r * .56, 7); put('straw', g); }
  for (let i = 1; i < 6; i++) { const p = c.getPoint(i / 6); for (let j = 0; j < 4; j++) { const g = new THREE.PlaneGeometry(.24, .30, 1, 1); put('paper', place(g, p.x + (j % 2 ? .10 : -.04), p.y - r - .16 - j * .25, p.z + .03 + j * .012, 0, 0, j % 2 ? .24 : -.24)); } }
}

function buildShrine() {
  const Z = -48;
  // stone podium and steps (playable right up to the stairs)
  put('stone', place(box(19, 1.2, 11, .3), 0, .6, Z)); put('stone', place(box(19.5, .22, 11.5, .3), 0, 1.24, Z));
  for (const cx of [-7.5, -2.5, 2.5, 7.5]) colliders.push({ x: cx, z: Z, r: 4.8, h: 10 });
  for (let i = 0; i < 5; i++) put('stone', place(box(6.4, .26, .5, .3), 0, .13 + i * .25, Z + 5.5 + (4 - i) * .46 + .3));
  for (const s of [-1, 1]) put('stone', place(box(.5, 1.0, 2.9, .3), s * 3.5, .5, Z + 6.8));
  const fl = 1.35; put('wood', place(box(17.4, .16, 9.2), 0, fl + .06, Z));
  const PX = [-7.8, -4.9, -2.1, 2.1, 4.9, 7.8];
  for (const px of PX) for (const pz of [4, -.4, -4.2]) { put('red', place(cyl(.24, .26, 4.7, 20), px, fl + 2.35, Z + pz)); put('stone', place(cyl(.40, .44, .16, 20), px, fl + .16, Z + pz)); if (pz > 3) for (let k = 0; k < 3; k++) { put('red', place(box(.5 + k * .42, .17, .22), px, fl + 4.35 + k * .22, Z + pz)); put('red', place(box(.22, .17, .5 + k * .42), px, fl + 4.35 + k * .22, Z + pz)); } }
  for (const pz of [4, -.4, -4.2]) { put('red', place(box(16.4, .34, .24), 0, fl + 4.15, Z + pz)); put('red', place(box(17, .28, .34), 0, fl + 4.98, Z + pz)); }
  for (const px of [-7.8, 7.8]) put('red', place(box(.24, .34, 8.6), px, fl + 4.15, Z));
  // glowing lattice screens
  for (let i = 0; i < 5; i++) { const a = PX[i], b = PX[i + 1], w = b - a - .46, mid = (a + b) / 2; put('shoji', place(new THREE.PlaneGeometry(w, 3.5), mid, fl + 2.0, Z - .4)); put('wood', place(box(w, .16, .16), mid, fl + .22, Z - .36)); put('wood', place(box(w, .20, .18), mid, fl + 3.84, Z - .36)); }
  for (const s of [-1, 1]) put('shoji', place(new THREE.PlaneGeometry(3.4, 3.5), s * 7.84, fl + 2.0, Z - 2.3, 0, s * Math.PI / 2));
  // veranda rail
  for (const s of [-1, 1]) for (const y of [.5, .85]) put('red', place(box(5.6, .09, .09), s * 5.7, fl + y, Z + 4.45));
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) put('red', place(box(.1, .95, .1), s * (3.0 + i * 1.08), fl + .45, Z + 4.45));
  put('wood', place(box(2.4, .85, .9), 0, fl + .55, Z + 3)); for (let i = 0; i < 9; i++) put('wood', place(box(.06, .06, .86), -1 + i * .25, fl + 1.0, Z + 3));
  roof(11.6, 8.0, 5.6, 5.2, 1.15, 0, 0, fl + 5.05, Z); roof(4.4, 3.6, 2.4, 1.9, .55, 0, 0, fl + 4.2, Z + 5.4, { lite: 1 });
  for (const s of [-1, 1]) for (const k of [-1, 1]) put('gold', place(box(.16, 2.2, .20), s * 5.7, fl + 11.1, Z + k * .1, k * .62)); for (let i = -2; i <= 2; i++) put('wood', place(cyl(.17, .17, 1.5, 12), i * 1.7, fl + 10.95, Z, Math.PI / 2));
  rope([-2.1, fl + 4.3], [2.1, fl + 4.3], .35, .26, Z + 4.35);
  // Five-Story Pagoda inside the Northeast playable plaza
  const px = 34, pz = -34; put('stone', place(box(13, 1.6, 13, .3), px, .8, pz)); colliders.push({ x: px, z: pz, r: 7.4, h: 18 }); let y = 1.6;
  for (let i = 0; i < 5; i++) { const k = 1 - i * .125, w = 6.6 * k, h = i ? 2.5 : 3.8; put('red', place(box(w, h, w), px, y + h / 2, pz)); for (const [dx, dz, r] of [[0, 1, 0], [1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2], [0, -1, Math.PI]]) put('shoji', place(new THREE.PlaneGeometry(w * .55, h * .62), px + dx * (w / 2 + .03), y + h * .5, pz + dz * (w / 2 + .03), 0, r)); for (const a of [-1, 1]) for (const b of [-1, 1]) put('red', place(cyl(.2, .2, h, 10), px + a * w * .5, y + h / 2, pz + b * w * .5)); put('red', place(box(w + 1.7, .12, w + 1.7), px, y + .1, pz)); put('red', place(box(w + 1.5, .5, w + 1.5), px, y + h + .1, pz)); roof(w * .5 + 3.0 * k + .3, w * .5 + 3.0 * k + .3, .02, i === 4 ? 3.2 : 1.9, .85 * k, 0, px, y + h + .15, pz, { lite: 1, top: i === 4 ? 0 : w * .36 }); y += h + (i === 4 ? 3.1 : 1.65); }
  put('gold', place(cyl(.09, .14, 7, 10), px, y + 3.2, pz)); for (let i = 0; i < 8; i++) put('gold', place(new THREE.TorusGeometry(.72 - i * .055, .07, 6, 20), px, y + 1.2 + i * .52, pz, Math.PI / 2)); put('gold', place(new THREE.SphereGeometry(.28, 12, 10), px, y + 6.8, pz));
  // Grand Torii gates & playable Senbon-Torii avenue
  torii(0, -23.5, 1.35, 0, true); torii(0, -37.5, 1.20, 0); torii(0, 26.5, 1.18); torii(0, 44.0, 1.28);
  torii(20.5, -20.5, 1.05, -Math.PI / 4);
  for (let i = 0; i < 10; i++) torii(-20 - i * 2.4 - i * i * .08, -8 - i * 2.9, .78, .66 + i * .03);
  // 4 JJK Cursed Sealing Monoliths at outer diagonal quadrants (stone obelisks with shimenawa rings)
  for (const [mx, mz] of [[-28, 26], [28, 26], [36, 4], [-38, 16]]) {
    put('stone', place(box(2.6, .8, 2.6, .35), mx, .4, mz));
    put('stone', place(cyl(.58, .82, 5.2, 8), mx, 3.2, mz));
    put('tile', place(box(1.9, .24, 1.9, .4), mx, 5.9, mz));
    put('straw', place(new THREE.TorusGeometry(.86, .16, 8, 20), mx, 3.6, mz, Math.PI / 2));
    put('gold', place(new THREE.TorusGeometry(.78, .06, 6, 20), mx, 4.8, mz, Math.PI / 2));
    colliders.push({ x: mx, z: mz, r: 1.45 });
  }
  // Expanded perimeter temple wall (WR = 56) with open cardinal gates
  const WR = 56, NW = 36; for (let i = 0; i < NW; i++) { const a = (i + .5) / NW * TAU, L = 2 * WR * Math.tan(Math.PI / NW) + .1, wx = Math.sin(a) * WR, wz = Math.cos(a) * WR; if (Math.abs(wx) < 9 && wz > 0) continue; if (wz < -42 && Math.abs(wx) < 16) continue; if (wx < -34 && wz < -24 && wz > -48) continue; const f = (k, g, y) => put(k, place(g, wx, y, wz, 0, a)); f('stone', box(L, .85, .9, .3), .42); f('plaster', box(L, 2.1, .55, .25), 1.85); f('wood', box(L, .14, .6), 2.35); f('wood', box(L, .18, .75), 2.9);
    for (const s of [-1, 1]) { const g = new THREE.PlaneGeometry(L, 1.05), uv = g.attributes.uv; for (let q = 0; q < 4; q++) uv.setXY(q, uv.getX(q) * L * .42, uv.getY(q) * .42); g.rotateX(-Math.PI / 2 + .62); g.translate(0, 3.22, .45); if (s < 0) g.rotateY(Math.PI); f('tile', g, 0); } f('tile', box(L, .26, .30, .42), 3.55); }
  // JJK Cursed Veil (Tobari — 帳) shimmering obsidian-violet barrier encircling the expanded arena
  const veil = new THREE.Mesh(
    new THREE.CylinderGeometry(53.5, 53.5, 26, 72, 1, true),
    shader(
      `varying vec3 vW; varying vec2 vU; void main(){ vU=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      `uniform sampler2D uNoise; uniform float uTime, uRealmK; varying vec3 vW; varying vec2 vU; void main(){
        float h = vU.y;
        float n1 = texture2D(uNoise, vec2(vU.x*14. + uTime*.012, h*2.5 - uTime*.04)).r;
        float n2 = texture2D(uNoise, vec2(vU.x*28. - uTime*.018, h*5. + uTime*.06)).g;
        float dist = distance(cameraPosition.xz, vW.xz);
        float near = smoothstep(18., 2.5, dist);
        float drip = smoothstep(.22, .85, n1*.65 + n2*.35);
        float edge = smoothstep(0., .12, h) * (1. - smoothstep(.55, 1., h));
        float baseGlow = exp(-h * 7.) * (.45 + near * 1.1);
        float a = (edge * (.08 + drip * .14) + baseGlow * .32) * (1. + near * 1.4) * (1. - uRealmK * .85);
        vec3 c = mix(vec3(.04, .01, .08), vec3(.42, .12, .72), drip * .55 + baseGlow * .8);
        c += vec3(.65, .28, 1.0) * smoothstep(.78, .96, n2) * near * .9;
        gl_FragColor = vec4(c * a, a);
      }`,
      {}, { transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.NormalBlending }
    )
  );
  veil.position.y = 13; veil.renderOrder = 5; world.add(veil);
  // prayer banners & JJK Ofuda talisman standards
  const bg = new THREE.PlaneGeometry(.95, 3.9, 6, 26); bg.translate(.52, -1.95, 0); TEX.banner.colorSpace = THREE.SRGBColorSpace;
  const bm = stdMat({ map: TEX.banner, side: THREE.DoubleSide, roughness: .85 }, 'banner', { world: 1, vMain: `float bw=uv.x*(.5+.5*(1.-uv.y)); transformed.z+=sin(uTimeV*2.4+uv.y*5.+uv.x*3.+modelMatrix[3].x)*.20*bw; transformed.x+=sin(uTimeV*1.7+uv.y*4.+modelMatrix[3].z)*.07*bw;`, vPars: 'uniform float uTimeV;', u: { uTimeV: G.uTime }, fEmis: `totalEmissiveRadiance+=diffuseColor.rgb*vec3(.9,.5,.4)*.35*pow(max(dot(normalize(wPos-cameraPosition),uMoonDir),0.),2.);` });
  for (const [x, z] of [[-6.5, -40.5], [6.5, -40.5], [-10.8, -38.5], [10.8, -38.5], [-8.8, 24], [8.8, 24], [-8.8, 41], [8.8, 41], [24, -24], [38, -22], [-26, 23], [26, 23]]) { const m = new THREE.Mesh(bg, bm); m.position.set(x, 4.6, z); m.castShadow = true; world.add(m); put('wood', place(cyl(.05, .07, 4.9, 10), x, 2.45, z)); put('wood', place(cyl(.03, .03, 1.1, 8), x + .5, 4.62, z, 0, 0, Math.PI / 2)); }

  const M = {}, set = (n, k, p, o = {}) => { const t = bakeSet(Q.tex / 2, BODY[n], k); return stdMat({ ...t, ...p }, 'k' + (o.key || n), { world: 1, ...o }); };
  M.stone = set('rock', 4, {}); const wd = bakeSet(Q.tex / 2, BODY.wood, 3.2);
  M.wood = stdMat({ ...wd, color: 0x4a3a30 }, 'kstd', { world: 1 }); M.red = stdMat({ ...wd, color: 0xc4311a, roughness: .72, normalScale: new THREE.Vector2(.6, .6), envMapIntensity: 1.3 }, 'kstd', { world: 1 }); M.black = stdMat({ ...wd, color: 0x1a1718, roughness: .6 }, 'kstd', { world: 1 });
  M.tile = set('tile', 4.5, { envMapIntensity: 1.5 }); M.gold = stdMat({ color: 0xb98a3a, metalness: .95, roughness: .34, envMapIntensity: 2 }, 'kflat', { world: 1 });
  M.plaster = stdMat({ color: 0x9a948a, roughness: .95 }, 'plaster', { world: 1, fColor: `float ps=texture2D(uNoise,vec2(wPos.x+wPos.z,wPos.y*1.4)*.12).r; diffuseColor.rgb*=.45+.7*ps; diffuseColor.rgb*=mix(.35,1.,smoothstep(.6,1.6,wPos.y+ps*.6));` });
  M.straw = stdMat({ color: 0xb79a5e, roughness: .95 }, 'kflat', { world: 1 }); M.paper = stdMat({ color: 0xe8e4da, roughness: .9, side: THREE.DoubleSide, emissive: 0x2a2620 }, 'kflat', { world: 1 });
  M.shoji = stdMat({ color: 0x1a120c, roughness: .8 }, 'shoji', { world: 1, vPars: 'varying vec2 vS;', vMain: 'vS=uv;', fPars: 'varying vec2 vS;', fEmis: /* glsl */`{ vec2 g=vS*vec2(6.,9.), f=abs(fract(g)-.5); float bar=max(smoothstep(.43,.46,f.x),smoothstep(.45,.475,f.y)); bar=max(bar,smoothstep(.485,.49,abs(vS.x-.5))); float n=texture2D(uNoise,vS*.4+wPos.xy*.03).r; float gl=(.55+.6*n)*(1.15-.55*vS.y)*(.92+.08*sin(uTime*9.+wPos.x*3.)*sin(uTime*5.3)); totalEmissiveRadiance+=vec3(1.,.40,.115)*gl*2.1*(1.-bar); }` });
  for (const k in kit) { const m = new THREE.Mesh(mergeGeometries(kit[k].map(g => { const n = new THREE.BufferGeometry(); n.setAttribute('position', g.attributes.position); n.setAttribute('normal', g.attributes.normal); n.setAttribute('uv', g.attributes.uv); n.setIndex(g.index); return n; })), M[k]); m.castShadow = !['shoji', 'paper'].includes(k); m.receiveShadow = true; world.add(m); delete kit[k]; }

  // stone lanterns across inner plaza, outer ring & cardinal avenues
  const body = mergeGeometries([place(lathe([[0, 0], [.52, 0], [.52, .18], [.40, .26], [.26, .34]]), 0, 0, 0), place(lathe([[.20, 0], [.17, .55], [.20, 1.05]], 12), 0, .32, 0), place(lathe([[.20, 0], [.44, .16], [.46, .28], [.30, .30]]), 0, 1.36, 0), place(lathe([[.34, 0], [.34, .04]]), 0, 1.64, 0), place(lathe([[.32, 0], [.72, .02], [.70, .10], [.36, .30], [.12, .42], [.0, .44]]), 0, 2.10, 0), place(lathe([[0, 0], [.10, .02], [.15, .12], [.08, .24], [0, .33]], 12), 0, 2.52, 0), ...[0, 1, 2, 3, 4, 5].map(i => place(box(.07, .46, .07, .4), Math.sin(i / 6 * TAU) * .29, 1.88, Math.cos(i / 6 * TAU) * .29))]);
  const spots = [];
  for (let i = 0; i < 12; i++) { const a = (i + .5) / 12 * TAU; const x = Math.sin(a) * 21.5, z = Math.cos(a) * 21.5; if (Math.abs(x) > 5 && Math.abs(z) > 4.5) spots.push([x, z]); }
  for (let i = 0; i < 12; i++) { const a = (i + .5) / 12 * TAU; const x = Math.sin(a) * 41.5, z = Math.cos(a) * 41.5; if (Math.abs(x) > 6 && !(x > 22 && z < -22)) spots.push([x, z]); }
  spots.push([-5.2, -16], [5.2, -16], [-5.2, -31], [5.2, -31], [-5.2, 18], [5.2, 18], [-5.2, 35], [5.2, 35], [24, -26], [28, -42]);
  const im = new THREE.InstancedMesh(body, M.stone, spots.length), gm = new THREE.InstancedMesh(new THREE.CylinderGeometry(.24, .24, .42, 6), stdMat({ color: 0x000000 }, 'fire', { world: 1, fEmis: `totalEmissiveRadiance+=vec3(1.,.42,.12)*(3.6+1.3*sin(uTime*11.+wPos.x*5.)*sin(uTime*7.1+wPos.z*3.));` }), spots.length), mt = new THREE.Matrix4();
  spots.forEach(([x, z], i) => { mt.makeRotationY(i * 1.3).setPosition(x, 0, z); im.setMatrixAt(i, mt); mt.setPosition(x, 1.88, z); gm.setMatrixAt(i, mt); colliders.push({ x, z, r: .55 }); }); im.castShadow = im.receiveShadow = true; world.add(im, gm);

  // strings of paper lanterns encircling the expanded courtyard
  const posts = 16, PR = 34.5, lp = [], lines = [], pg = []; for (let i = 0; i < posts; i++) { const a = (i + .5) / posts * TAU, b = (i + 1.5) / posts * TAU, A = V3(Math.sin(a) * PR, 5.4, Math.cos(a) * PR), B = V3(Math.sin(b) * PR, 5.4, Math.cos(b) * PR); pg.push(place(cyl(.07, .10, 5.7, 10), A.x, 2.85, A.z)); const c = new THREE.QuadraticBezierCurve3(A, A.clone().add(B).multiplyScalar(.5).setY(3.2), B); lines.push(new THREE.TubeGeometry(c, 20, .015, 4)); for (let k = 1; k < 6; k++) lp.push(c.getPoint(k / 6)); }
  const pm = new THREE.Mesh(mergeGeometries([...pg, ...lines]), M.black); pm.castShadow = true; world.add(pm);
  const lg = new THREE.LatheGeometry([[.08, .30], [.13, .30], [.13, .26], [.23, .19], [.27, .08], [.28, 0], [.27, -.08], [.23, -.19], [.13, -.26], [.13, -.31], [.08, -.31]].map(p => new THREE.Vector2(p[0], p[1])).reverse(), 18);
  const cl = new THREE.InstancedMesh(lg, stdMat({ color: 0x140504, roughness: .7 }, 'chochin', { world: 1, vPars: 'varying vec3 vL; uniform float uTimeV;', u: { uTimeV: G.uTime }, vMain: `vL=position; { float s=sin(uTimeV*1.6+instanceMatrix[3].x*2.+instanceMatrix[3].z)*.10; transformed.y-=.34; transformed.xy=mat2(cos(s),sin(s),-sin(s),cos(s))*transformed.xy; }`, fPars: 'varying vec3 vL;', fEmis: `{ float rib=.72+.28*smoothstep(.0,.35,abs(fract(vL.y*17.)-.5)); float cap=step(.255,abs(vL.y)); float nv=abs(dot(normalize(vNormal),normalize(vViewPosition))); totalEmissiveRadiance+=mix(vec3(1.,.21,.055)*rib*(.65+1.7*nv)*(1.35+.12*sin(uTime*8.+wPos.x*4.)),vec3(.004),cap); }` }), lp.length);
  lp.forEach((p, i) => cl.setMatrixAt(i, mt.makeTranslation(p.x, p.y, p.z))); world.add(cl);
}

/* ---------- trees, grass, weather ---------- */
function buildNature() {
  const r = seeded(21), T = [], leaves = [], bark = bakeSet(Q.tex / 2, BODY.bark, 5);
  const tube = (pts, r0, r1) => { const c = new THREE.CatmullRomCurve3(pts), thick = r0 > .12, seg = pts.length * (thick ? 4 : 2), g = new THREE.TubeGeometry(c, seg, 1, thick ? 12 : 5), p = g.attributes.position, uv = g.attributes.uv, n = thick ? 13 : 6, L = c.getLength(); for (let i = 0; i <= seg; i++) { const q = c.getPointAt(i / seg), R = lerp(r0, r1, (i / seg) ** .8) * (i === 0 && r0 > .3 ? 1.55 : i === 1 && r0 > .3 ? 1.2 : 1); for (let k = 0; k < n; k++) { const j = i * n + k; p.setXYZ(j, q.x + (p.getX(j) - q.x) * R, q.y + (p.getY(j) - q.y) * R, q.z + (p.getZ(j) - q.z) * R); uv.setXY(j, uv.getY(j) * Math.max(1, Math.round(r0 * 5)), i / seg * L * .5); } } T.push(g); return c; };
  const grow = (o, d, L, R, dep) => { const pts = [o.clone()]; const p = o.clone(), v = d.clone(); for (let i = 0; i < 4; i++) { v.x += (r() - .5) * .5; v.z += (r() - .5) * .5; v.y += (r() - .45) * .3; v.normalize(); p.addScaledVector(v, L / 4); pts.push(p.clone()); } tube(pts, R, R * .5); if (dep <= 0) { leaves.push(pts[4], pts[3]); return; } const n = dep === 3 ? 4 : 3; for (let i = 0; i < n; i++) { const a = r() * TAU, t = pts[2 + (r() * 3 | 0)], nd = v.clone().multiplyScalar(.55).add(V3(Math.cos(a), .18 + r() * .35, Math.sin(a))).normalize(); grow(t, nd, L * (.58 + r() * .2), R * .52, dep - 1); } if (dep < 3) leaves.push(pts[4]); };
  for (const [x, z, s] of [[-19.5, -16.5, 1.15], [19.5, 11.5, 1.05], [-24.5, 15, .95], [24, -14, 1.1], [-36, 4, 1.2], [38, -12, 1.15], [-34, -36, 1.1], [16, 36, 1.1], [-18, 38, 1.05], [42, 22, 1.15]]) { colliders.push({ x, z, r: .95 }); grow(V3(x, -.1, z), V3(-x * .012, 1, -z * .008).normalize(), 5.2 * s, .54 * s, 3); }
  const tm = new THREE.Mesh(mergeGeometries(T), stdMat({ ...bark }, 'kbark', { world: 1 })); tm.castShadow = tm.receiveShadow = true; world.add(tm);
  const N = Q.leaves, lg = new THREE.PlaneGeometry(1, 1), aN = new Float32Array(N * 3), lm = new THREE.InstancedMesh(lg, stdMat({ map: TEX.leaf, alphaTest: .42, side: THREE.DoubleSide, roughness: .95, envMapIntensity: 1 }, 'leaf', {
    world: 1, u: { uTimeV: G.uTime }, vPars: 'attribute vec3 aN; uniform float uTimeV;', vNormal: 'objectNormal=normalize(aN*mat3(instanceMatrix));', vMain: `{ vec3 c=instanceMatrix[3].xyz; transformed+=vec3(sin(uTimeV*1.3+c.x+c.y),cos(uTimeV*1.9+c.z*2.),sin(uTimeV*1.6+c.y*1.4))*.05*(1.+position.y); }`,
    fColor: `diffuseColor.rgb*=.30+1.15*texture2D(uNoise,wPos.xz*.11+wPos.y*.07).r;`,
    fEmis: `{ float bl=pow(max(dot(normalize(wPos-cameraPosition),uMoonDir),0.),2.5); totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.62,.45)*(.05+.20*bl); }`, fNormal: 'normal*=faceDirection;' }), N);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(); for (let i = 0; i < N; i++) { const c = leaves[r() * leaves.length | 0], o = V3(r() - .5, (r() - .5) * .62, r() - .5).multiplyScalar(2.5), s = .75 + r() * .75; e.set(r() * TAU, r() * TAU, r() * TAU); m4.compose(c.clone().add(o), q.setFromEuler(e), V3(s, s, s)); lm.setMatrixAt(i, m4); o.normalize(); o.y += .35; o.normalize(); aN.set([o.x, o.y, o.z], i * 3); }
  lg.setAttribute('aN', new THREE.InstancedBufferAttribute(aN, 3)); lm.castShadow = !!Q.leafShadow; lm.receiveShadow = true; lm.frustumCulled = false; lm.layers.set(NOREFL); lm.count = Math.round(N * (Q.foliageK ?? 1)); envFx.leaves = lm; envFx.leavesMax = N; world.add(lm);

  // cedar forest beyond the expanded perimeter wall
  const NC = 280, cm = new THREE.InstancedMesh(new THREE.PlaneGeometry(8, 17).translate(0, 8, 0), stdMat({ map: TEX.cedar, alphaTest: .4, side: THREE.DoubleSide, roughness: 1, envMapIntensity: .5 }, 'cedar', { world: 1, vNormal: 'objectNormal=vec3(0.,.4,.9);' }), NC);
  for (let i = 0; i < NC; i++) { const a = r() * TAU, d = 62 + r() ** .7 * 60, x = Math.sin(a) * d, z = Math.cos(a) * d, s = .65 + r() * .7; m4.compose(V3(x, -1, z), q.setFromEuler(e.set(0, Math.atan2(-x, -z), 0)), V3(s * (1.05 + r() * .5), s * (.8 + r() * .45), s)); cm.setMatrixAt(i, m4); } cm.layers.set(NOREFL); world.add(cm);

  // grass and moss tufts across the outer shrine grounds
  const bl = [], gg = new THREE.BufferGeometry(); for (let k = 0; k < 5; k++) { const a = k * 1.26, x = Math.cos(a) * .05, z = Math.sin(a) * .05, w = .017, h = .7 + (k % 3) * .16, bx = Math.cos(a * 2) * .22, bz = Math.sin(a * 2) * .22; bl.push(x - w, 0, z, x + w, 0, z, x + bx * .4, h * .6, z + bz * .4, x + w, 0, z, x + bx, h, z + bz, x + bx * .4 - w, h * .6, z + bz * .4); } gg.setAttribute('position', new THREE.Float32BufferAttribute(bl, 3)); gg.setAttribute('normal', new THREE.Float32BufferAttribute(bl.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  const gm = new THREE.InstancedMesh(gg, stdMat({ color: 0xffffff, side: THREE.DoubleSide, roughness: .8 }, 'grass', { world: 1, u: { uTimeV: G.uTime }, vPars: 'varying float vH; uniform float uTimeV;', vMain: `vH=position.y; { vec3 c=instanceMatrix[3].xyz; float s=sin(uTimeV*1.8+c.x*.7+c.z*.5)*.10+sin(uTimeV*4.1+c.x*3.)*.03; transformed.xz+=s*position.y*position.y*1.5; }`, fPars: 'varying float vH;', fColor: 'diffuseColor.rgb=mix(vec3(.010,.016,.006),vec3(.085,.105,.038),vH)*(.6+.8*texture2D(uNoise,wPos.xz*.08).r);', fNormal: 'normal*=faceDirection;' }), Q.grass);
  for (let i = 0; i < Q.grass; i++) { const a = r() * TAU, d = 24 + r() ** 1.15 * 30, x = Math.sin(a) * d, z = Math.cos(a) * d, s = .32 + r() * .48; const onPath = Math.abs(x) < 5.8 || Math.abs(z) < 5.0 || (z < -40 && Math.abs(x) < 12) || Math.hypot(x - 34, z + 34) < 12.5; if (onPath) { m4.makeScale(0, 0, 0); } else m4.compose(V3(x, 0, z), q.setFromEuler(e.set((r() - .5) * .3, r() * TAU, (r() - .5) * .3)), V3(s, s, s)); gm.setMatrixAt(i, m4); }
  gm.layers.set(NOREFL); gm.receiveShadow = true; gm.count = Math.round(Q.grass * (Q.grassK ?? 1)); envFx.grass = gm; envFx.grassMax = Q.grass; world.add(gm);

  // drifting leaves and embers
  const quadG = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
  const NP = isTouch ? 130 : 260, pg = quadG(), seed = new Float32Array(NP * 4).map(() => r()); pg.setAttribute('s', new THREE.InstancedBufferAttribute(seed, 4)); pg.instanceCount = Math.round(NP * (Q.foliageK ?? 1));
  const petals = envFx.petals = new THREE.Mesh(pg, shader(`attribute vec4 s; varying vec2 vU; varying float vK, vL; varying vec3 vW; uniform float uTime; uniform vec3 uMoonDir;
    void main(){ vec3 B=vec3(34.,11.,34.); vec3 p=s.xyz*B; p.y-=uTime*(.55+s.w*.5); p.x+=uTime*.55+sin(uTime*.9+s.w*30.)*.8; p.z+=cos(uTime*.7+s.x*30.)*.7; vec3 o=cameraPosition*vec3(1.,0.,1.); p=mod(p-o+B*vec3(.5,0.,.5),B)-B*vec3(.5,0.,.5)+o; 
      float a=uTime*(1.4+s.w*2.)+s.x*40., b=uTime*(1.+s.y*2.)+s.z*40.; mat3 R=mat3(cos(a),0.,sin(a),0.,1.,0.,-sin(a),0.,cos(a))*mat3(1.,0.,0.,0.,cos(b),-sin(b),0.,sin(b),cos(b)); vec3 v=R*(position*(.13+.09*s.w)*smoothstep(.9,2.6,distance(p,cameraPosition))); vec3 N=R*vec3(0.,0.,1.); vW=p+v; vU=position.xy+.5; vK=s.w; vL=abs(dot(N,uMoonDir)); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    `uniform sampler2D tA; varying vec2 vU; varying float vK, vL; varying vec3 vW; ${GL_FOG} void main(){ vec4 t=texture2D(tA,(vU+vec2(2.,1.))/vec2(4.,2.)); if(t.r<.4) discard; float bl=pow(max(dot(normalize(vW-cameraPosition),uMoonDir),0.),3.); vec3 c=mix(vec3(.42,.030,.018),vec3(.62,.13,.030),vK)*t.g*(.10+.55*vL+1.1*bl); c=mix(c,vec3(2.2,1.0,.35)*t.g*.5,uRealmK); gl_FragColor=vec4(kFog(c,vW),1.); }`, { tA: { value: TEX.atlas } }, { side: THREE.DoubleSide })); petals.frustumCulled = false; petals.layers.set(NOREFL); envFx.petalsMax = NP; scene.add(petals);

  // ground mist
  const MI = Q.mist, mg = quadG(), ms = new Float32Array(MI * 4).map(() => r()); mg.setAttribute('s', new THREE.InstancedBufferAttribute(ms, 4)); mg.instanceCount = Math.round(MI * (Q.mistK ?? 1));
  const mist = envFx.mist = new THREE.Mesh(mg, shader(`attribute vec4 s; varying vec2 vU; varying vec3 vW; varying float vS; void main(){ float a=s.x*6.283, d=12.+s.y*38.; vec3 c=vec3(sin(a)*d,1.1+s.z*1.1,cos(a)*d); vec3 f=c-cameraPosition; f.y=0.; f=normalize(f+1e-4); vec3 rt=vec3(-f.z,0.,f.x); vW=c+rt*position.x*(15.+9.*s.w)+vec3(0.,1.,0.)*position.y*(3.4+s.z*1.5); vU=position.xy+.5; vS=s.w; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    `varying vec2 vU; varying vec3 vW; varying float vS; ${GL_FOG} void main(){ vec2 p=vU*vec2(1.5,.45)+vS*9.; float n=texture2D(uNoise,p*.33+uTime*vec2(.010,.002)).r*.6+texture2D(uNoise,p*.9-uTime*vec2(.013,.004)).r*.4; vec2 e=smoothstep(0.,.32,vU)*smoothstep(1.,.62,vU); float L=length(vW-cameraPosition); float a=smoothstep(.32,.86,n)*e.x*e.y*.34*smoothstep(1.5,7.,L)*smoothstep(0.,.5,vW.y)*(1.-uRealmK); float m=max(dot(normalize(vW-cameraPosition),uMoonDir),0.); vec3 c=mix(vec3(.050,.068,.092),vec3(.34,.43,.54),pow(m,5.))+uFlash*vec3(.2,.26,.4); gl_FragColor=vec4(c*a,a); }`, {}, PREMUL)); mist.frustumCulled = false; mist.visible = (Q.mistK ?? 1) > 0; mist.renderOrder = 6; mist.layers.set(NOREFL); envFx.mistMax = MI; world.add(mist);

  // rain, for the storm
  const NR = isTouch ? 1100 : 2600, rg = quadG(), rs = new Float32Array(NR * 4).map(() => r()); rg.setAttribute('s', new THREE.InstancedBufferAttribute(rs, 4)); rg.instanceCount = Math.round(NR * (Q.foliageK ?? 1));
  const rain = envFx.rain = new THREE.Mesh(rg, shader(`attribute vec4 s; varying float vA; varying vec2 vU; uniform float uTime,uRain; void main(){ vec3 B=vec3(26.,13.,26.); vec3 p=s.xyz*B; p.y-=uTime*(17.+s.w*5.); p.x+=p.y*.0; vec3 o=cameraPosition*vec3(1.,0.,1.); p=mod(p-o+B*vec3(.5,0.,.5),B)-B*vec3(.5,0.,.5)+o; vec3 up=normalize(vec3(.10,1.,.04)); vec3 f=normalize(p-cameraPosition), rt=normalize(cross(f,up)); vec3 w=p+rt*position.x*.012+up*position.y*(.45+.35*s.w); vU=position.xy+.5; vA=step(s.w,uRain)*smoothstep(.6,2.5,distance(p,cameraPosition)); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`, `varying float vA; varying vec2 vU; uniform float uFlash; void main(){ float a=vA*.24*max(0.,1.-abs(vU.x-.5)*1.6)*smoothstep(0.,.3,vU.y)*smoothstep(1.,.6,vU.y); gl_FragColor=vec4(vec3(.62,.75,.95)*a*(1.+uFlash*4.),0.); }`, {}, ADD)); rain.frustumCulled = false; rain.visible = false; rain.renderOrder = 7; rain.layers.set(NOREFL); envFx.rainMax = NR; world.add(rain);
}
const envFx = {};
/* ============================================================
   Sculpting: signed-distance shapes -> smooth meshes (surface nets)
   ============================================================ */
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const cone = (px, py, pz, a, b, ra, rb) => {           // capsule with a radius at each end
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], x = px - a[0], y = py - a[1], z = pz - a[2];
  const t = clamp((x * bx + y * by + z * bz) / (bx * bx + by * by + bz * bz + 1e-9));
  return Math.hypot(x - bx * t, y - by * t, z - bz * t) - (ra + (rb - ra) * t);
};
const ell = (px, py, pz, c, r) => {
  const x = (px - c[0]) / r[0], y = (py - c[1]) / r[1], z = (pz - c[2]) / r[2];
  const k = Math.hypot(x, y, z); return (k - 1) * Math.min(r[0], r[1], r[2]) * (k > 1 ? 1 : .9);
};

function surfaceNets(f, mn, mx, h, refine = 2) {
  const B = 4, n = [0, 1, 2].map(i => Math.ceil((mx[i] - mn[i]) / h / B) * B + 1);
  const [nx, ny, nz] = n, F = new Float32Array(nx * ny * nz), I = (x, y, z) => x + nx * (y + ny * z);
  const X = i => mn[0] + i * h, Y = i => mn[1] + i * h, Z = i => mn[2] + i * h;
  F.fill(1);
  const live = [], R = B * h * .5 * 1.7321 * 1.25;
  for (let z = 0; z < nz - 1; z += B) for (let y = 0; y < ny - 1; y += B) for (let x = 0; x < nx - 1; x += B) {
    const c = f(X(x + B / 2), Y(y + B / 2), Z(z + B / 2));
    if (Math.abs(c) < R) live.push([x, y, z]);
    else if (c < 0) for (let k = 0; k <= B; k++) for (let j = 0; j <= B; j++) for (let i = 0; i <= B; i++) F[I(x + i, y + j, z + k)] = -1;
  }
  for (const [x, y, z] of live) for (let k = 0; k <= B; k++) for (let j = 0; j <= B; j++) for (let i = 0; i <= B; i++)
    F[I(x + i, y + j, z + k)] = f(X(x + i), Y(y + j), Z(z + k));
  const map = new Int32Array(nx * ny * nz).fill(-1), P = [], T = [];
  const cell = (x, y, z) => {
    let c = 0, sx = 0, sy = 0, sz = 0;
    const e = (ax, ay, az, bx, by, bz) => {
      const a = F[I(x + ax, y + ay, z + az)], b = F[I(x + bx, y + by, z + bz)];
      if (a < 0 === b < 0) return; const t = a / (a - b);
      sx += ax + (bx - ax) * t; sy += ay + (by - ay) * t; sz += az + (bz - az) * t; c++;
    };
    e(0,0,0,1,0,0); e(0,1,0,1,1,0); e(0,0,1,1,0,1); e(0,1,1,1,1,1);
    e(0,0,0,0,1,0); e(1,0,0,1,1,0); e(0,0,1,0,1,1); e(1,0,1,1,1,1);
    e(0,0,0,0,0,1); e(1,0,0,1,0,1); e(0,1,0,0,1,1); e(1,1,0,1,1,1);
    if (!c) return;
    map[I(x, y, z)] = P.length / 3; P.push(X(x + sx / c), Y(y + sy / c), Z(z + sz / c));
  };
  for (const [x, y, z] of live) for (let k = 0; k < B; k++) for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) cell(x + i, y + j, z + k);
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? T.push(a, c, b, a, d, c) : T.push(a, b, c, a, c, d); };
  for (const [bx, by, bz] of live) for (let k = 0; k < B; k++) for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
    const x = bx + i, y = by + j, z = bz + k; if (!x || !y || !z) continue;
    const s = F[I(x, y, z)] < 0;
    if (s !== F[I(x + 1, y, z)] < 0) quad(map[I(x, y - 1, z - 1)], map[I(x, y, z - 1)], map[I(x, y, z)], map[I(x, y - 1, z)], !s);
    if (s !== F[I(x, y + 1, z)] < 0) quad(map[I(x - 1, y, z - 1)], map[I(x - 1, y, z)], map[I(x, y, z)], map[I(x, y, z - 1)], !s);
    if (s !== F[I(x, y, z + 1)] < 0) quad(map[I(x - 1, y - 1, z)], map[I(x, y - 1, z)], map[I(x, y, z)], map[I(x - 1, y, z)], !s);
  }
  const pos = new Float32Array(P), nor = new Float32Array(P.length), e = h * .6;
  for (let i = 0; i < pos.length; i += 3) {
    let x = pos[i], y = pos[i + 1], z = pos[i + 2], gx, gy, gz;
    for (let r = 0; r <= refine; r++) {
      gx = f(x + e, y, z) - f(x - e, y, z); gy = f(x, y + e, z) - f(x, y - e, z); gz = f(x, y, z + e) - f(x, y, z - e);
      const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
      if (r < refine) { const d = clamp(f(x, y, z), -h, h); x -= gx * d; y -= gy * d; z -= gz * d; }
    }
    pos[i] = x; pos[i + 1] = y; pos[i + 2] = z; nor[i] = gx; nor[i + 1] = gy; nor[i + 2] = gz;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(pos.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(T), 1) : new THREE.BufferAttribute(new Uint16Array(T), 1));
  return g;
}
/* Generated by export.py: hand mesh, weights, joints, poses and soft-tissue shapes. Base mesh: MakeHuman (CC0), resculpted. */
let HD = null, _handBinBuf = null;
/* Skin maps, baked by bake.py from the hand itself */
const SKIN_IMG = {
  color: './assets/hand-color.webp',
  normal: './assets/hand-normal.jpg',
  mask: './assets/hand-mask.jpg',
};
/* ============================================================
   First-person hands: an anatomical mesh with real joints.
   The skin is posed on the CPU (dual quaternions + a little
   linear blending), pressed flat where it touches, and its
   normals are rebuilt every frame, so what is drawn is exactly
   what was checked for collisions.
   Right hand: wrist at the origin, +Y fingers, +Z palm, +X thumb.
   ============================================================ */
const handScene = new THREE.Scene();
const handCam = new THREE.PerspectiveCamera(52, 1, 2, 300);
const NCAP = 38;
const HU = {
  uEn: { value: 0 }, uEnCol: { value: new THREE.Color(1, .4, .1) }, uGlyph: { value: null }, uGlyphI: { value: 0 },
  uSkC: { value: null }, uSkN: { value: null }, uSkM: { value: null },
  uCa: { value: Array.from({ length: NCAP }, () => new THREE.Vector4(0, 1e3, 0, .5)) }, uCb: { value: Array.from({ length: NCAP }, () => new THREE.Vector4(0, 1e3 + 1, 0, 0)) },
};

/* ---------- data ---------- */
const _HB_T = { u2: Uint16Array, i2: Int16Array, u1: Uint8Array, f4: Float32Array };
const HB_ = n => { const [o, l, t] = HD.idx[n]; return new _HB_T[t](_handBinBuf, o, l); };
let HK = null, HREST = null, NV = 0, HW = null;
const NBONE = 22, SKIN_VOL = .35;
async function loadHandData() {
  if (HD && _handBinBuf) return;
  const [meta, bin] = await Promise.all([
    fetch('./assets/hand-meta.json').then(r => { if (!r.ok) throw new Error('Failed to load hand-meta.json (' + r.status + ')'); return r.json(); }),
    fetch('./assets/hand.bin').then(r => { if (!r.ok) throw new Error('Failed to load hand.bin (' + r.status + ')'); return r.arrayBuffer(); }),
  ]);
  HD = meta; _handBinBuf = bin;
  HK = Object.fromEntries(['J0', 'J1', 'TJ', 'T0', 'F0', 'TH0', 'FT', 'L', 'K', 'tip', 'RB', 'OB'].map(k => [k, HB_('k_' + k)]));
  HREST = Float32Array.from(HB_('P'), v => v * 32 / 32767);
  NV = HREST.length / 3;
  const c = HB_('Wc'), s = new Uint32Array(NV + 1);
  for (let i = 0; i < NV; i++) s[i + 1] = s[i] + c[i];
  HW = { s, i: HB_('Wi'), w: Float32Array.from(HB_('Ww'), v => v / 65535) };
  initPoses();
}

/* one Catmull-Clark step, kept as a sparse matrix so posed skin can be refined every frame */
function subdivide(F, nv, U, Ft) {
  const nf = F.length / 4, eid = new Map(), E = [], ef = [], ei = new Uint32Array(nf * 4);
  for (let f = 0; f < nf; f++) for (let k = 0; k < 4; k++) { const a = F[f * 4 + k], b = F[f * 4 + (k + 1) % 4], key = a < b ? a * 65536 + b : b * 65536 + a; let e = eid.get(key); if (e === undefined) { eid.set(key, e = E.length); E.push([a, b]); ef.push([]); } ef[e].push(f); ei[f * 4 + k] = e; }
  const ne = E.length, vf = Array.from({ length: nv }, () => []), ve = Array.from({ length: nv }, () => []);
  for (let f = 0; f < nf; f++) for (let k = 0; k < 4; k++) vf[F[f * 4 + k]].push(f); E.forEach(([a, b], e) => { ve[a].push(e); ve[b].push(e); });
  const st = [0], ix = [], wt = [], row = m => { for (const [i, w] of m) { ix.push(i); wt.push(w); } st.push(ix.length); }, add = (m, i, w) => m.set(i, (m.get(i) || 0) + w), face = (m, f, w) => { for (let k = 0; k < 4; k++) add(m, F[f * 4 + k], w / 4); };
  for (let v = 0; v < nv; v++) { const m = new Map(), n = ve[v].length, b = ve[v].filter(e => ef[e].length === 1); if (b.length) { add(m, v, .75); for (const e of b) add(m, E[e][0] === v ? E[e][1] : E[e][0], .25 / b.length); } else { for (const f of vf[v]) face(m, f, 1 / n / vf[v].length); for (const e of ve[v]) { add(m, E[e][0], 1 / n / n); add(m, E[e][1], 1 / n / n); } add(m, v, (n - 3) / n); } row(m); }
  for (let e = 0; e < ne; e++) { const m = new Map(), B = ef[e].length === 1; add(m, E[e][0], B ? .5 : .25); add(m, E[e][1], B ? .5 : .25); if (!B) for (const f of ef[e]) face(m, f, .25); row(m); }
  for (let f = 0; f < nf; f++) { const m = new Map(); face(m, f, 1); row(m); }
  const G2 = new Uint32Array(nf * 16); for (let f = 0; f < nf; f++) for (let k = 0; k < 4; k++) G2.set([F[f * 4 + k], nv + ei[f * 4 + k], nv + ne + f, nv + ei[f * 4 + (k + 3) % 4]], f * 16 + k * 4);
  // texture coordinates are split plainly
  const uv = Array.from(U), um = new Map(), T2 = new Uint32Array(nf * 16), mid = (a, b) => { const key = a < b ? a * 65536 + b : b * 65536 + a; let e = um.get(key); if (e === undefined) { um.set(key, e = uv.length / 2); uv.push((uv[a * 2] + uv[b * 2]) / 2, (uv[a * 2 + 1] + uv[b * 2 + 1]) / 2); } return e; };
  for (let f = 0; f < nf; f++) { const q = [0, 1, 2, 3].map(k => Ft[f * 4 + k]), m = q.map((a, k) => mid(a, q[(k + 1) % 4])), c = uv.length / 2; uv.push(q.reduce((s, a) => s + uv[a * 2], 0) / 4, q.reduce((s, a) => s + uv[a * 2 + 1], 0) / 4); for (let k = 0; k < 4; k++) T2.set([q[k], m[k], c, m[(k + 3) % 4]], f * 16 + k * 4); }
  return { F: G2, Ft: T2, U: Float32Array.from(uv), n: nv + ne + nf, st: Uint32Array.from(st), ix: Uint16Array.from(ix), wt: Float32Array.from(wt) };
}
const mulS = (S, x, c, out) => { const { st, ix, wt, n } = S; for (let r = 0; r < n; r++) for (let k = 0; k < c; k++) { let s = 0; for (let j = st[r], e = st[r + 1]; j < e; j++) s += wt[j] * x[ix[j] * c + k]; out[r * c + k] = s; } return out; };
const topoCache = {};
function handTopo(sub) {
  if (topoCache[sub]) return topoCache[sub];
  let F = HB_('Fv'), Ft = HB_('Ft'), U = Float32Array.from(HB_('U'), v => v / 65535), S = null, n = NV, th = Float32Array.from(HB_('th'), v => v / 255 * 3.2), cu = Float32Array.from(HB_('cu'), v => v / 255 * 3), own = HB_('own'), rest = HREST;
  if (sub) { S = subdivide(F, NV, U, Ft); F = S.F; Ft = S.Ft; U = S.U; n = S.n; th = mulS(S, th, 1, new Float32Array(n)); cu = mulS(S, cu, 1, new Float32Array(n)); rest = mulS(S, HREST, 3, new Float32Array(n * 3)); const o2 = new Uint8Array(n); for (let i = 0; i < n; i++) { let b = 0; for (let j = S.st[i]; j < S.st[i + 1]; j++) if (S.wt[j] > b) { b = S.wt[j]; o2[i] = own[S.ix[j]]; } } own = o2; }
  const map = [], uv = [], key = new Map(), nq = F.length / 4, q = new Uint32Array(nq * 4);
  for (let i = 0; i < F.length; i++) { const k = F[i] * 65536 + Ft[i]; let r = key.get(k); if (r === undefined) { key.set(k, r = map.length); map.push(F[i]); uv.push(U[Ft[i] * 2], U[Ft[i] * 2 + 1]); } q[i] = r; }
  const idx = new (map.length > 65535 ? Uint32Array : Uint16Array)(nq * 6); for (let i = 0; i < nq; i++) idx.set([q[i * 4], q[i * 4 + 1], q[i * 4 + 2], q[i * 4], q[i * 4 + 2], q[i * 4 + 3]], i * 6);
  const T = { S, F, n, nr: map.length, map: Uint32Array.from(map), rest, area: new Float32Array(n) }; { const N = new Float32Array(n * 3); quadNormals(T, rest, N, T.area); T.N0 = N; }
  const pick_ = (a, c) => { const o = new Float32Array(map.length * c); for (let i = 0; i < map.length; i++) for (let k = 0; k < c; k++) o[i * c + k] = a[map[i] * c + k]; return new THREE.BufferAttribute(o, c); };
  // occlusion the capsules would report on an open hand, taken off again in the shader
  const cp = new Float32Array(NCAP * 4); { const st = new Float32Array(35); st[1 + 5] = 1; st[6] = 1; restCapsules(cp); } const base = new Float32Array(n); for (let i = 0; i < n; i++) base[i] = capsuleAO(rest, T.N0, i, own[i], cp);
  T.stat = { uv: new THREE.BufferAttribute(Float32Array.from(uv), 2), aRest: pick_(rest, 3) }; const ax = new Float32Array(n * 4); for (let i = 0; i < n; i++) ax.set([th[i], cu[i], own[i], base[i]], i * 4); T.stat.aSkin = pick_(ax, 4); T.index = new THREE.BufferAttribute(idx, 1);
  return topoCache[sub] = T;
}
function quadNormals(T, P, N, area) {
  const F = T.F, n = T.n; N.fill(0);
  for (let i = 0, l = F.length; i < l; i += 4) {
    const a = F[i] * 3, b = F[i + 1] * 3, c = F[i + 2] * 3, d = F[i + 3] * 3, ux = P[c] - P[a], uy = P[c + 1] - P[a + 1], uz = P[c + 2] - P[a + 2], vx = P[d] - P[b], vy = P[d + 1] - P[b + 1], vz = P[d + 2] - P[b + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z; N[c] += x; N[c + 1] += y; N[c + 2] += z; N[d] += x; N[d + 1] += y; N[d + 2] += z;
  }
  for (let i = 0; i < n; i++) { const j = i * 3, l = Math.sqrt(N[j] * N[j] + N[j + 1] * N[j + 1] + N[j + 2] * N[j + 2]) || 1; area[i] = l; N[j] /= l; N[j + 1] /= l; N[j + 2] /= l; }
}

/* ---------- joints ---------- */
// pose state: wrist xyz, quaternion xyzw, 25 joint angles (deg), elbow xyz
const PLEN = 35;
const M3 = {
  mul(o, oi, a, ai, b, bi) { for (let r = 0; r < 3; r++) { const x = a[ai + r * 3], y = a[ai + r * 3 + 1], z = a[ai + r * 3 + 2]; for (let c = 0; c < 3; c++) o[oi + r * 3 + c] = x * b[bi + c] + y * b[bi + 3 + c] + z * b[bi + 6 + c]; } },
  rx(m, a) { const c = Math.cos(a), s = Math.sin(a); for (let r = 0; r < 9; r += 3) { const y = m[r + 1], z = m[r + 2]; m[r + 1] = c * y + s * z; m[r + 2] = c * z - s * y; } },
  ry(m, a) { const c = Math.cos(a), s = Math.sin(a); for (let r = 0; r < 9; r += 3) { const x = m[r], z = m[r + 2]; m[r] = c * x - s * z; m[r + 2] = s * x + c * z; } },
  rz(m, a) { const c = Math.cos(a), s = Math.sin(a); for (let r = 0; r < 9; r += 3) { const x = m[r], y = m[r + 1]; m[r] = c * x + s * y; m[r + 1] = c * y - s * x; } },
  quat(o, x, y, z, w) { o[0] = 1 - 2 * (y * y + z * z); o[1] = 2 * (x * y - w * z); o[2] = 2 * (x * z + w * y); o[3] = 2 * (x * y + w * z); o[4] = 1 - 2 * (x * x + z * z); o[5] = 2 * (y * z - w * x); o[6] = 2 * (x * z - w * y); o[7] = 2 * (y * z + w * x); o[8] = 1 - 2 * (x * x + y * y); },
  toQ(m, i, o, j) { // w x y z
    const a = m[i], e = m[i + 4], k = m[i + 8], t = a + e + k; let w, x, y, z;
    if (t > 0) { w = 1 + t; x = m[i + 7] - m[i + 5]; y = m[i + 2] - m[i + 6]; z = m[i + 3] - m[i + 1]; } else if (a > e && a > k) { w = m[i + 7] - m[i + 5]; x = 1 + a - e - k; y = m[i + 1] + m[i + 3]; z = m[i + 2] + m[i + 6]; } else if (e > k) { w = m[i + 2] - m[i + 6]; x = m[i + 1] + m[i + 3]; y = 1 - a + e - k; z = m[i + 5] + m[i + 7]; } else { w = m[i + 3] - m[i + 1]; x = m[i + 2] + m[i + 6]; y = m[i + 5] + m[i + 7]; z = 1 - a - e + k; }
    const l = Math.sqrt(w * w + x * x + y * y + z * z); o[j] = w / l; o[j + 1] = x / l; o[j + 2] = y / l; o[j + 3] = z / l;
  },
};
const _q9 = new Float64Array(9), _r9 = new Float64Array(9), _h9 = new Float64Array(9), _c9 = new Float64Array(9);
/* joint angles -> bone rotations R (22x9) and origins O (22x3, plus 5 fingertips) in the hand's own frame */
function poseBones(v, o, R, O) {
  const I9 = [1, 0, 0, 0, 1, 0, 0, 0, 1], q = _q9; R.set(I9, 18); O.fill(0, 0, 9);
  const step = (m, L, li) => { for (let k = 0; k < 3; k++) m[k] += q[k * 3] * L[li] + q[k * 3 + 1] * L[li + 1] + q[k * 3 + 2] * L[li + 2]; }, m = [0, 0, 0];
  for (let f = 0; f < 4; f++) {
    const a = o + f * 5; q.set(I9); M3.rx(q, v[a + 4] * D2R); R.set(q, (3 + f) * 9); for (let k = 0; k < 3; k++) O[(3 + f) * 3 + k] = m[k] = HK.J0[f * 3 + k];
    step(m, [HK.J1[f * 3] - HK.J0[f * 3], HK.J1[f * 3 + 1] - HK.J0[f * 3 + 1], HK.J1[f * 3 + 2] - HK.J0[f * 3 + 2]], 0); M3.rx(q, v[a] * D2R); M3.rz(q, -v[a + 1] * D2R); M3.mul(_r9, 0, q, 0, HK.T0, f * 9); q.set(_r9);
    const b = 10 + f * 3; R.set(q, b * 9); O.set(m, b * 3);
    for (let s = 1; s < 3; s++) { const l = ((f + 1) * 2 + s - 1); step(m, HK.L, l * 3); M3.rx(q, v[a + s + 1] * D2R - HK.F0[f * 3 + s]); M3.mul(_r9, 0, q, 0, HK.K, l * 9); q.set(_r9); R.set(q, (b + s) * 9); O.set(m, (b + s) * 3); }
    step(m, HK.tip, (f + 1) * 3); O.set(m, (NBONE + f + 1) * 3);
  }
  const t = o + 20; q.set(HK.FT); M3.rx(q, v[t] * D2R); M3.rz(q, v[t + 1] * D2R); M3.ry(q, v[t + 2] * D2R); m[0] = HK.TJ[0]; m[1] = HK.TJ[1]; m[2] = HK.TJ[2]; R.set(q, 63); O.set(m, 21);
  for (let s = 1; s < 3; s++) { step(m, HK.L, (s - 1) * 3); M3.rx(q, v[t + 2 + s] * D2R - HK.TH0[s - 1]); M3.mul(_r9, 0, q, 0, HK.K, (s - 1) * 9); q.set(_r9); R.set(q, (7 + s) * 9); O.set(m, (7 + s) * 3); }
  step(m, HK.tip, 0); O.set(m, NBONE * 3);
}
const WRIST = { dev: 26 * D2R, flex: 56 * D2R };
/* place the hand in camera space and grow the forearm towards the elbow, never past what a wrist can do */
function placeHand(s, R, O, fore) {
  const h = _h9; M3.quat(h, s[3], s[4], s[5], s[6]); const w0 = s[0], w1 = s[1], w2 = s[2];
  for (let b = 2; b < NBONE; b++) { M3.mul(_r9, 0, h, 0, R, b * 9); R.set(_r9, b * 9); }
  for (let b = 2; b < NBONE + 5; b++) { const x = O[b * 3], y = O[b * 3 + 1], z = O[b * 3 + 2]; O[b * 3] = w0 + h[0] * x + h[1] * y + h[2] * z; O[b * 3 + 1] = w1 + h[3] * x + h[4] * y + h[5] * z; O[b * 3 + 2] = w2 + h[6] * x + h[7] * y + h[8] * z; }
  for (let b = 0; b < 2; b++) { O[b * 3] = w0; O[b * 3 + 1] = w1; O[b * 3 + 2] = w2; }
  let Y0 = w0 - s[32], Y1 = w1 - s[33], Y2 = w2 - s[34]; const l = Math.hypot(Y0, Y1, Y2); Y0 /= l; Y1 /= l; Y2 /= l;
  const y0 = h[0] * Y0 + h[3] * Y1 + h[6] * Y2, y1 = h[1] * Y0 + h[4] * Y1 + h[7] * Y2, y2 = h[2] * Y0 + h[5] * Y1 + h[8] * Y2, soft = (v, m) => m * Math.tanh(v / m);
  const d = soft(Math.atan2(y0, Math.hypot(y1, y2)), WRIST.dev), f = soft(Math.atan2(y2, y1), WRIST.flex), a = Math.sin(d), b = Math.cos(d) * Math.cos(f), c = Math.cos(d) * Math.sin(f);
  const Y = [h[0] * a + h[1] * b + h[2] * c, h[3] * a + h[4] * b + h[5] * c, h[6] * a + h[7] * b + h[8] * c]; fore.set(Y[0], Y[1], Y[2]);
  const frame = (o, z0, z1, z2) => { const k = z0 * Y[0] + z1 * Y[1] + z2 * Y[2]; z0 -= Y[0] * k; z1 -= Y[1] * k; z2 -= Y[2] * k; const n = Math.hypot(z0, z1, z2); z0 /= n; z1 /= n; z2 /= n; o[0] = Y[1] * z2 - Y[2] * z1; o[3] = Y[2] * z0 - Y[0] * z2; o[6] = Y[0] * z1 - Y[1] * z0; o[1] = Y[0]; o[4] = Y[1]; o[7] = Y[2]; o[2] = z0; o[5] = z1; o[8] = z2; };
  frame(_r9, h[2], h[5], h[8]); R.set(_r9, 9); frame(_c9, 0, -.35, 1); if (_c9[2] * _r9[2] + _c9[5] * _r9[5] + _c9[8] * _r9[8] < -.2) _c9.set(_r9);
  const q = [0, 0, 0, 0, 0, 0, 0, 0]; M3.toQ(_c9, 0, q, 0); M3.toQ(_r9, 0, q, 4); const g = q[0] * q[4] + q[1] * q[5] + q[2] * q[6] + q[3] * q[7] < 0 ? -1 : 1, W = q[0] * g + q[4], X = q[1] * g + q[5], Yq = q[2] * g + q[6], Z = q[3] * g + q[7], n = Math.hypot(W, X, Yq, Z); M3.quat(_c9, X / n, Yq / n, Z / n, W / n); R.set(_c9, 0);
}
/* capsules round every bone: contact shadows, and keeping the hands apart when a sign is interrupted */
const CAPR = [1.02, .92, .78, .84, .76, .66, .88, .80, .68, .84, .76, .66, .74, .66, .57];   // thumb, index .. little; three bones each
function capsules(O, flip, hand, out, at) {
  for (let f = 0; f < 5; f++) for (let s = 0; s < 3; s++) { const b = f ? 10 + (f - 1) * 3 + s : 7 + s, a = b * 3, c = (s < 2 ? b + 1 : NBONE + f) * 3, k = s === 2 ? .82 : 1; out.set([O[a] * flip, O[a + 1], O[a + 2], CAPR[f * 3 + s], (O[a] + (O[c] - O[a]) * k) * flip, O[a + 1] + (O[c + 1] - O[a + 1]) * k, O[a + 2] + (O[c + 2] - O[a + 2]) * k, hand * 10 + f], (at + f * 3 + s) * 8); }
  for (let f = 0; f < 4; f++) { const a = (3 + f) * 3, c = (10 + f * 3) * 3; out.set([O[a] * flip, O[a + 1], O[a + 2], 1.15, O[c] * flip, O[c + 1], O[c + 2], hand * 10 + 5], (at + 15 + f) * 8); }
}
let _capRest; function restCapsules() { const R = new Float32Array(NBONE * 9), O = new Float32Array((NBONE + 5) * 3), v = new Float32Array(25); poseBones(v, 0, R, O); _capRest = new Float32Array(19 * 8); capsules(O, 1, 0, _capRest, 0); }
function capsuleAO(P, N, i, own, _) {
  let v = 1; const c = _capRest, j = i * 3; for (let k = 0; k < 19; k++) { const o = k * 8, id = c[o + 7]; if (id === own) continue; const bx = c[o + 4] - c[o], by = c[o + 5] - c[o + 1], bz = c[o + 6] - c[o + 2], px = P[j] - c[o], py = P[j + 1] - c[o + 1], pz = P[j + 2] - c[o + 2], h = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)), dx = px - bx * h, dy = py - by * h, dz = pz - bz * h, r = c[o + 3], l = Math.max(Math.hypot(dx, dy, dz), r), q = 1 - Math.max(0, -(dx * N[j] + dy * N[j + 1] + dz * N[j + 2])) * r * r / (l * l * l); v *= Math.sqrt(q * q * q); } return v;
}
const segDist = (A, i, B, j) => { // closest distance between two capsule axes
  const ux = A[i + 4] - A[i], uy = A[i + 5] - A[i + 1], uz = A[i + 6] - A[i + 2], vx = B[j + 4] - B[j], vy = B[j + 5] - B[j + 1], vz = B[j + 6] - B[j + 2], wx = A[i] - B[j], wy = A[i + 1] - B[j + 1], wz = A[i + 2] - B[j + 2], a = ux * ux + uy * uy + uz * uz, b = ux * vx + uy * vy + uz * vz, c = vx * vx + vy * vy + vz * vz, d = ux * wx + uy * wy + uz * wz, e = vx * wx + vy * wy + vz * wz, D = a * c - b * b; let s = D > 1e-6 ? clamp((b * e - c * d) / D) : 0, t = (b * s + e) / c; if (t < 0) { t = 0; s = clamp(-d / a); } else if (t > 1) { t = 1; s = clamp((b - d) / a); }
  return Math.hypot(wx + ux * s - vx * t, wy + uy * s - vy * t, wz + uz * s - vz * t);
};

/* ---------- rig ---------- */
const softCache = {}; const softShape = n => softCache[n] || (softCache[n] = { i: HB_(n + 'i'), d: Float32Array.from(HB_(n + 'd'), v => v / 30000) });
const _dq = new Float32Array(NBONE * 8), _mt = new Float32Array(NBONE * 12);
class HandRig {
  constructor(sub, mat, left) {
    const T = this.T = handTopo(sub), g = this.geo = new THREE.BufferGeometry(); this.left = left; this.flip = left ? -1 : 1;
    this.R = new Float32Array(NBONE * 9); this.O = new Float32Array((NBONE + 5) * 3); this.rp = HREST.slice(); this.dirty = [];
    this.P = new Float32Array(NV * 3); this.P2 = T.S ? new Float32Array(T.n * 3) : this.P; this.N = new Float32Array(T.n * 3); this.A = new Float32Array(T.n); this.fore = V3(0, 1, 0);
    const dyn = c => { const a = new THREE.BufferAttribute(new Float32Array(T.nr * c), c); a.setUsage(THREE.DynamicDrawUsage); return a; }; g.setAttribute('position', dyn(3)); g.setAttribute('normal', dyn(3)); g.setAttribute('aStrain', dyn(1)); for (const k in T.stat) g.setAttribute(k, T.stat[k]); g.setIndex(T.index); g.boundingSphere = new THREE.Sphere(V3(), 1e4);
    this.root = new THREE.Group(); if (left) this.root.scale.x = -1; this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.root.add(this.mesh);
  }
  /* s: pose state; soft: [[shape name, weight], ...] */
  apply(s, soft) {
    const { R, O, rp } = this; poseBones(s, 7, R, O); placeHand(s, R, O, this.fore);
    for (const sh of this.dirty) for (let k = 0, i = sh.i; k < i.length; k++) { const j = i[k] * 3; rp[j] = HREST[j]; rp[j + 1] = HREST[j + 1]; rp[j + 2] = HREST[j + 2]; } this.dirty.length = 0;
    if (soft) for (const [n, w] of soft) if (n && w > .003) { const sh = softShape(n), { i, d } = sh; this.dirty.push(sh); for (let k = 0; k < i.length; k++) { const j = i[k] * 3; rp[j] += d[k * 3] * w; rp[j + 1] += d[k * 3 + 1] * w; rp[j + 2] += d[k * 3 + 2] * w; } }
    this.skin(); return this;
  }
  skin() {
    const { R, O, rp, P, T } = this, D = _dq, M = _mt, m = _r9, RB = HK.RB, OB = HK.OB;
    for (let b = 0; b < NBONE; b++) {
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m[r * 3 + c] = R[b * 9 + r * 3] * RB[b * 9 + c * 3] + R[b * 9 + r * 3 + 1] * RB[b * 9 + c * 3 + 1] + R[b * 9 + r * 3 + 2] * RB[b * 9 + c * 3 + 2];
      const o = b * 3, k = b * 12; for (let r = 0; r < 3; r++) { M[k + r * 4] = m[r * 3]; M[k + r * 4 + 1] = m[r * 3 + 1]; M[k + r * 4 + 2] = m[r * 3 + 2]; M[k + r * 4 + 3] = O[o + r] - (m[r * 3] * OB[o] + m[r * 3 + 1] * OB[o + 1] + m[r * 3 + 2] * OB[o + 2]); }
      M3.toQ(m, 0, D, b * 8);
    }
    for (let b = 0; b < NBONE; b++) { const j = b * 8, k = b * 12; if (D[j] * D[16] + D[j + 1] * D[17] + D[j + 2] * D[18] + D[j + 3] * D[19] < 0) for (let i = 0; i < 4; i++) D[j + i] *= -1; const w = D[j], x = D[j + 1], y = D[j + 2], z = D[j + 3], X = M[k + 3], Y = M[k + 7], Z = M[k + 11]; D[j + 4] = .5 * (-X * x - Y * y - Z * z); D[j + 5] = .5 * (X * w + Y * z - Z * y); D[j + 6] = .5 * (Y * w + Z * x - X * z); D[j + 7] = .5 * (Z * w + X * y - Y * x); }
    const { s: St, i: Ix, w: Wt } = HW, kv = SKIN_VOL, ku = 1 - kv;
    for (let v = 0; v < NV; v++) {
      const j = v * 3, x = rp[j], y = rp[j + 1], z = rp[j + 2]; let a = St[v]; const e = St[v + 1];
      if (e - a === 1) { const k = Ix[a] * 12; P[j] = M[k] * x + M[k + 1] * y + M[k + 2] * z + M[k + 3]; P[j + 1] = M[k + 4] * x + M[k + 5] * y + M[k + 6] * z + M[k + 7]; P[j + 2] = M[k + 8] * x + M[k + 9] * y + M[k + 10] * z + M[k + 11]; continue; }
      let w = 0, X = 0, Y = 0, Z = 0, dw = 0, dx = 0, dy = 0, dz = 0, lx = 0, ly = 0, lz = 0;
      for (; a < e; a++) { const q = Wt[a], b = Ix[a], d = b * 8, k = b * 12; w += q * D[d]; X += q * D[d + 1]; Y += q * D[d + 2]; Z += q * D[d + 3]; dw += q * D[d + 4]; dx += q * D[d + 5]; dy += q * D[d + 6]; dz += q * D[d + 7]; lx += q * (M[k] * x + M[k + 1] * y + M[k + 2] * z + M[k + 3]); ly += q * (M[k + 4] * x + M[k + 5] * y + M[k + 6] * z + M[k + 7]); lz += q * (M[k + 8] * x + M[k + 9] * y + M[k + 10] * z + M[k + 11]); }
      const n = 1 / Math.sqrt(w * w + X * X + Y * Y + Z * Z); w *= n; X *= n; Y *= n; Z *= n; dw *= n; dx *= n; dy *= n; dz *= n;
      const cx = Y * z - Z * y + w * x, cy = Z * x - X * z + w * y, cz = X * y - Y * x + w * z;
      P[j] = ku * (x + 2 * (Y * cz - Z * cy) + 2 * (w * dx - dw * X + Y * dz - Z * dy)) + kv * lx; P[j + 1] = ku * (y + 2 * (Z * cx - X * cz) + 2 * (w * dy - dw * Y + Z * dx - X * dz)) + kv * ly; P[j + 2] = ku * (z + 2 * (X * cy - Y * cx) + 2 * (w * dz - dw * Z + X * dy - Y * dx)) + kv * lz;
    }
    const Q2 = this.P2; if (T.S) { const { st, ix, wt, n } = T.S; for (let r = 0; r < n; r++) { let a = 0, b = 0, c = 0; for (let i = st[r], l = st[r + 1]; i < l; i++) { const w = wt[i], p = ix[i] * 3; a += w * P[p]; b += w * P[p + 1]; c += w * P[p + 2]; } const o = r * 3; Q2[o] = a; Q2[o + 1] = b; Q2[o + 2] = c; } }
    quadNormals(T, Q2, this.N, this.A);
    const at = this.geo.attributes, p = at.position.array, nn = at.normal.array, sa = at.aStrain.array, N = this.N, mp = T.map; for (let i = 0; i < T.nr; i++) { const a = i * 3, b = mp[i] * 3; p[a] = Q2[b]; p[a + 1] = Q2[b + 1]; p[a + 2] = Q2[b + 2]; nn[a] = N[b]; nn[a + 1] = N[b + 1]; nn[a + 2] = N[b + 2]; sa[i] = this.A[mp[i]] / T.area[mp[i]]; }
    at.position.needsUpdate = at.normal.needsUpdate = at.aStrain.needsUpdate = true;
  }
  /* world position of a joint: finger 0 thumb .. 4 little; joint 0..2, 3 = fingertip */
  at(f, s, out) { const b = (s === 3 ? NBONE + f : f ? 10 + (f - 1) * 3 + s : 7 + s) * 3; return this.root.localToWorld(out.set(this.O[b], this.O[b + 1], this.O[b + 2])); }
}

/* ---------- skin ---------- */
const skinImage = async (src, srgb, plain) => {
  const cv = (im, m) => { const s = document.createElement('canvas'); s.width = s.height = m; const c = s.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(im, 0, 0, m, m); return s; }; let im;
  try { im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; }); if (im.width > Q.skin) im = cv(im, Q.skin); }
  catch { try { const [h, d] = src.split(','), bm = await createImageBitmap(new Blob([Uint8Array.from(atob(d), c => c.charCodeAt(0))], { type: h.slice(5, h.indexOf(';')) })); im = cv(bm, Math.min(bm.width, Q.skin)); } catch { im = document.createElement('canvas'); im.width = im.height = 4; const c = im.getContext('2d'); c.fillStyle = plain; c.fillRect(0, 0, 4, 4); } }
  const t = new THREE.Texture(im); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t;
};
async function loadSkin() { const [c, n, m] = await Promise.all([skinImage(SKIN_IMG.color, true, '#d3a184'), skinImage(SKIN_IMG.normal, false, '#8080ff'), skinImage(SKIN_IMG.mask, false, '#80ff00')]); HU.uSkC.value = c; HU.uSkN.value = n; HU.uSkM.value = m; }

const GL_HAND_V = /* glsl */`attribute float aStrain; attribute vec4 aSkin; attribute vec3 aRest; varying vec3 vRest; varying vec4 vSk; varying vec2 vHuv;
uniform vec4 uCa[${NCAP}], uCb[${NCAP}]; uniform float uFlip;
float capAO(vec3 p, vec3 n, float hand, float own){ float v = 1.; for (int i = 0; i < ${NCAP}; i++) { vec4 a = uCa[i], b = uCb[i]; if (abs(b.w-hand*10.-own) < .5) continue; vec3 ba = b.xyz-a.xyz, pa = p-a.xyz; vec3 d = pa - ba*clamp(dot(pa,ba)/dot(ba,ba), 0., 1.); float l = max(length(d), a.w); float o = 1. - max(0., -dot(d,n))*a.w*a.w/(l*l*l); v *= sqrt(o*o*o); } return v; }`;
const GL_HAND_VM = /* glsl */`vRest = aRest; vHuv = uv; { vec3 q = position, m = normal; q.x *= uFlip; m.x *= uFlip; float ao = capAO(q, m, step(uFlip, 0.), aSkin.z); vSk = vec4(aSkin.xy, aStrain, clamp(ao/max(aSkin.w, .15), 0., 1.)); }`;
const GL_HAND_F = /* glsl */`
uniform float uTime, uReal, uEn, uGlyphI, uFlip, uRain; uniform vec3 uEnCol; uniform sampler2D uNoise, uGlyph, uSkC, uSkN, uSkM;
varying vec3 vRest; varying vec4 vSk; varying vec2 vHuv;
vec3 skN; vec4 skM; float skAO, skNail, gSig, gVein;
`;
/* Skin lighting: diffuse light bleeds under the surface by a different distance per colour,
   thin parts let light through, and an oily film adds two layers of highlight. */
const GL_SKIN_LIGHT = /* glsl */`
float sgIrr(float mu, float la){ float e = exp(-la), e2 = e*e, r = 1./la, sc = 1.+2.*e2-r, bi = (e-e2)*r-e2, x = sqrt(max(1.-sc, 1e-4)), x0 = .36*mu, x1 = x/1.44, n = x0+x1; float y = abs(x0) <= x1 ? n*n/x : clamp(mu, 0., 1.); return max(sc*y+bi, 0.); }
void RE_Direct_Skin(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  vec3 L = directLight.direction, N = geometryNormal; float cu = clamp(vSk.y, .12, 1.8);
  vec3 la = clamp(1./(vec3(.40,.13,.055)*cu + .004), 1.3, 120.);
  vec3 irr = vec3(sgIrr(dot(L, normalize(mix(N, skN, .75))), la.r), sgIrr(dot(L, normalize(mix(N, skN, .40))), la.g), sgIrr(dot(L, normalize(mix(N, skN, .15))), la.b));
  float bk = clamp(-dot(L, skN)*.75+.25, 0., 1.); vec3 T = vec3(1., .24, .10)*exp(-vSk.x*vec3(.95, 2.1, 2.9))*bk*.55;
  float ao = mix(1., skAO, .45); reflectedLight.directDiffuse += directLight.color*(irr*ao*BRDF_Lambert(material.diffuseColor) + T*RECIPROCAL_PI*sqrt(material.diffuseColor));
  PhysicalMaterial b = material; b.roughness = min(1., material.roughness*1.7);
  float nl = clamp(dot(N, L), 0., 1.); if (nl > 0.) reflectedLight.directSpecular += nl*ao*directLight.color*(.72*BRDF_GGX(L, geometryViewDir, N, material) + .55*BRDF_GGX(L, geometryViewDir, N, b));
}
#undef RE_Direct
#define RE_Direct RE_Direct_Skin
`;
const GL_HAND_COL = /* glsl */`
{
  vec3 b = vRest; skM = texture2D(uSkM, vHuv); vec3 skin = texture2D(uSkC, vHuv).rgb;
  skNail = smoothstep(.36, .28, skM.r); float st = vSk.z*(1.-skNail) + skNail;
  // stretched skin blanches, folded skin gathers blood and shadow
  float tight = smoothstep(1.12, 1.75, st), fold = smoothstep(.88, .45, st);
  skin = mix(skin, skin*vec3(1.05,1.12,1.06), tight*.8); skin *= mix(vec3(1.), vec3(.90,.72,.66), fold);
  gVein = skM.b*smoothstep(.75, .1, b.z);
  vec2 q = (b.xy - vec2(-.25,4.75)); q.x *= uFlip; float r = length(q); gSig = 0.;
  if (b.z < .4 && r < 2.6) { float w = (texture2D(uNoise, b.xy*.23).g-.5)*.05; r += w; gSig = max(smoothstep(.060,.018,abs(r-2.05)), smoothstep(.045,.012,abs(r-1.80)));
    vec2 gu = (q+w)/2.9+.5; if (abs(gu.x-.5)<.5 && abs(gu.y-.5)<.5) gSig = max(gSig, texture2D(uGlyph, vec2((gu.x+uGlyphI)/9., gu.y)).r); }
  skin = mix(skin, skin*vec3(.10,.115,.16)+vec3(.004,.006,.010), gSig*(.80+.25*(texture2D(uNoise, b.xy*.9).g-.5)));
  diffuseColor.rgb = skin;
}`;
const GL_HAND_OUT = /* glsl */`
{
  float NoV = saturate(dot(normal, normalize(vViewPosition)));
  float flow = .35+.65*pow(.5+.5*sin(vRest.y*1.1 - uReal*9.), 3.), rim = pow(1.-NoV, 3.);
  float tip = smoothstep(14., 20., vRest.y);
  outgoingLight += uEnCol * uEn * (smoothstep(.45,1.,gVein)*flow*1.5*(1.-gSig)*smoothstep(.10,.6,uEn) + gSig*4.5 + (.05+.12*tip)*rim) * (.4+.6*skAO);
}`;
function handMaterial(flip) {
  return patch(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .5, metalness: 0, ior: 1.42, envMapIntensity: .9 }), 'hand', {
    u: { ...HU, uFlip: { value: flip } }, vPars: GL_HAND_V, vMain: GL_HAND_VM, fPars: GL_HAND_F, fColor: GL_HAND_COL,
    fRough: `roughnessFactor = clamp(skM.r + .05*smoothstep(.85,.5,vSk.z) - .10*smoothstep(1.2,1.8,vSk.z), .16, .8) * mix(1., .55, uRain*(1.-skNail)); skAO = vSk.w*skM.g;`,
    fNormal: `{ skN = normal; vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vHuv), s1 = dFdy(vHuv); vec3 p1 = cross(q1, normal), p0 = cross(normal, q0), T = p1*s0.x + p0*s1.x, B = p1*s0.y + p0*s1.y; float d = max(dot(T,T), dot(B,B)), k = d == 0. ? 0. : faceDirection*inversesqrt(d);
      vec3 m = texture2D(uSkN, vHuv).xyz*2.-1.; m.xy *= clamp(1.75-.75*vSk.z, .55, 1.6); normal = normalize(T*(m.x*k) + B*(m.y*k) + normal*m.z); }`,
    fOut: GL_HAND_OUT,
    done(s) { s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${GL_SKIN_LIGHT}`).replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= pow(vec3(max(skAO, .02)), vec3(.80, 1.12, 1.22)); reflectedLight.indirectSpecular *= skAO*mix(.35, 1., skAO);`); },
  });
}

/* ---------- poses ---------- */
const POSE = {};
function initPoses() {
  for (const n of HD.names) { const p = HD.poses[n]; POSE[n] = { name: n, R: Float32Array.from(p.R), L: Float32Array.from(p.L || p.R), dR: p.dR, dL: p.dL }; }
  // Thương (Blue): single bottom hand cupping the orb from below (no top hand clipping)
  const vdL = POSE.void.L.slice(); vdL[0] = 4.6; vdL[1] = -14.2; vdL[2] = -28.5;
  POSE.void = { name: 'void', R: POSE.down.R.slice(), L: vdL, dR: null, dL: null };
  const redR = POSE.point.R.slice(); redR[0] = 5.2; redR[1] = -9.4; redR[2] = -34; redR[27] = -6; redR[28] = 12; redR[29] = 4; redR[30] = 8; redR[31] = 10;
  POSE.red = { name: 'red', R: redR, L: POSE.down.L.slice(), dR: null, dL: null };
  const redFR = redR.slice(); redFR[1] += 2.2; redFR[2] += 3.5;
  POSE.redFire = { name: 'redFire', R: redFR, L: POSE.down.L.slice(), dR: null, dL: null };
  // Gojo Hollow Purple: 2 hands start low & wide -> slide inward to seal -> exclusive finger-flick pose
  const psR = POSE.raise.R.slice(), psL = POSE.raise.L.slice(); psR[0] = 12.2; psR[1] = -13.8; psR[2] = -31.0; psL[0] = 12.2; psL[1] = -13.8; psL[2] = -31.0;
  POSE.purpleSplit = { name: 'purpleSplit', R: psR, L: psL, dR: null, dL: null };
  const pmR = POSE.realm.R.slice(), pmL = POSE.realm.L.slice();
  [pmR, pmL].forEach(h => {
    h[0] = 2.4; h[1] = -13.2; h[2] = -30.5;
    h[7] = 4; h[8] = 0; h[9] = 2; h[10] = 2; h[11] = 0;
    h[12] = 4; h[13] = 0; h[14] = 2; h[15] = 2; h[16] = 0;
    h[17] = 82; h[18] = 4; h[19] = 88; h[20] = 36; h[21] = 4;
    h[22] = 86; h[23] = 4; h[24] = 86; h[25] = 34; h[26] = 8;
  });
  POSE.purpleMerge = { name: 'purpleMerge', R: pmR, L: pmL, dR: null, dL: null };
  const pfR = POSE.point.R.slice(); pfR[0] = 3.0; pfR[1] = -7.2; pfR[2] = -35.0; pfR[7] = 3; pfR[8] = 1; pfR[9] = 2; pfR[10] = 2; pfR[11] = 0; pfR[12] = 2; pfR[13] = -2; pfR[14] = 2; pfR[15] = 2; pfR[16] = 0; pfR[17] = 88; pfR[18] = 6; pfR[19] = 92; pfR[20] = 38; pfR[21] = 6; pfR[22] = 92; pfR[23] = 6; pfR[24] = 88; pfR[25] = 34; pfR[26] = 12; pfR[27] = 14; pfR[28] = -22; pfR[29] = 22; pfR[30] = 42; pfR[31] = 30;
  POSE.purpleFire = { name: 'purpleFire', R: pfR, L: POSE.down.L.slice(), dR: null, dL: null };
  // Gojo Hollow Purple finger-flick windup: middle finger cocked against thumb, index straight
  const pkR = pfR.slice(); pkR[0] = 3.6; pkR[1] = -8.6; pkR[2] = -30.5;
  pkR[7] = 2; pkR[8] = 2; pkR[9] = 2; pkR[10] = 2; pkR[11] = 0;
  pkR[12] = 66; pkR[13] = 8; pkR[14] = 74; pkR[15] = 30; pkR[16] = 2;
  pkR[27] = 18; pkR[28] = -26; pkR[29] = 24; pkR[30] = 36; pkR[31] = 22;
  POSE.purpleFlick = { name: 'purpleFlick', R: pkR, L: POSE.down.L.slice(), dR: null, dL: null };
  // Hashirama Mokuton: clean Gassho prayer stance (natural realm wrist/thumb, straight vertical fingers, slight clean gap)
  const wdR = POSE.realm.R.slice(), wdL = POSE.realm.L.slice();
  [wdR, wdL].forEach(h => {
    h[0] = 2.1; h[1] = -13.4; h[2] = -30.2;
    h[7] = 3; h[8] = 0; h[9] = 2; h[10] = 2; h[11] = 0;
    h[12] = 3; h[13] = 0; h[14] = 2; h[15] = 2; h[16] = 0;
    h[17] = 3; h[18] = 0; h[19] = 2; h[20] = 2; h[21] = 0;
    h[22] = 4; h[23] = 0; h[24] = 2; h[25] = 2; h[26] = 0;
    h[27] = 18; h[28] = 3; h[29] = -18; h[30] = 22; h[31] = 18;
  });
  POSE.wood = { name: 'wood', R: wdR, L: wdL, dR: null, dL: null };
  // Sasuke Kirin: right hand raised high straight toward storm clouds, fingers clawed upward
  const krR = POSE.raise.R.slice();
  krR[0] = 4.5; krR[1] = -1.2; krR[2] = -28.0;
  krR[7] = 10; krR[8] = 12; krR[9] = 18; krR[10] = 14; krR[11] = 2;
  krR[12] = 8; krR[13] = 2; krR[14] = 16; krR[15] = 12; krR[16] = 2;
  krR[17] = 10; krR[18] = -6; krR[19] = 18; krR[20] = 14; krR[21] = 2;
  krR[22] = 14; krR[23] = -14; krR[24] = 20; krR[25] = 14; krR[26] = 2;
  krR[27] = 8; krR[28] = 14; krR[29] = 10; krR[30] = 12; krR[31] = 12;
  POSE.kirinRaise = { name: 'kirinRaise', R: krR, L: POSE.down.L.slice(), dR: null, dL: null };
  // Sasuke Kirin drop: right hand slashes straight downward like a blade
  const kdR = POSE.point.R.slice();
  kdR[0] = 3.5; kdR[1] = -18.0; kdR[2] = -35.0;
  kdR[7] = 4; kdR[8] = 1; kdR[9] = 2; kdR[10] = 2; kdR[11] = 0;
  kdR[12] = 3; kdR[13] = 0; kdR[14] = 2; kdR[15] = 2; kdR[16] = 0;
  kdR[17] = 4; kdR[18] = -1; kdR[19] = 2; kdR[20] = 2; kdR[21] = 0;
  kdR[22] = 6; kdR[23] = -2; kdR[24] = 3; kdR[25] = 2; kdR[26] = 0;
  kdR[27] = 10; kdR[28] = -6; kdR[29] = 8; kdR[30] = 12; kdR[31] = 10;
  POSE.kirinDrop = { name: 'kirinDrop', R: kdR, L: POSE.down.L.slice(), dR: null, dL: null };
  // Amaterasu: Mangekyō focus seal (right hand raised near brow, index+middle upright together)
  const amR = POSE.pyre.R.slice();
  amR[0] = 4.0; amR[1] = -5.2; amR[2] = -31.0;
  amR[7] = 3; amR[8] = 1; amR[9] = 2; amR[10] = 2; amR[11] = 0;
  amR[12] = 4; amR[13] = -1; amR[14] = 2; amR[15] = 2; amR[16] = 0;
  amR[17] = 86; amR[18] = 6; amR[19] = 92; amR[20] = 38; amR[21] = 4;
  amR[22] = 90; amR[23] = 6; amR[24] = 90; amR[25] = 34; amR[26] = 10;
  amR[27] = 14; amR[28] = -20; amR[29] = 20; amR[30] = 38; amR[31] = 26;
  POSE.amaterasu = { name: 'amaterasu', R: amR, L: POSE.down.L.slice(), dR: null, dL: null };
  const chR = POSE.point.R.slice(), chL = POSE.down.L.slice(); chR[0] = 6.5; chR[1] = -10.5; chR[2] = -31; chL[0] = -1.5; chL[1] = -12.5; chL[2] = -29;
  POSE.chidori = { name: 'chidori', R: chR, L: chL, dR: null, dL: null };
  const rsR = POSE.raise.R.slice(); rsR[0] = 5.5; rsR[1] = -4.2; rsR[2] = -33;
  POSE.rasen = { name: 'rasen', R: rsR, L: POSE.down.L.slice(), dR: null, dL: null };
  const rcR = POSE.raise.R.slice(), rcL = POSE.void.L.slice(); rcR[0] = 5.2; rcR[1] = -4.5; rcR[2] = -32; rcL[0] = 4.5; rcL[1] = -6.2; rcL[2] = -31;
  POSE.rasenCharge = { name: 'rasenCharge', R: rcR, L: rcL, dR: null, dL: null };
  // Sukuna Malevolent Shrine: Enmaten (閻魔天印) - middle & ring upright pressed, index & pinky arched diamond
  const shR = POSE.realm.R.slice(), shL = POSE.realm.L.slice();
  [shR, shL].forEach(h => {
    h[0] = 2.4; h[1] = -13.0; h[2] = -30.5;
    h[7] = 26; h[8] = 4; h[9] = 68; h[10] = 52; h[11] = 6;
    h[12] = 6; h[13] = 0; h[14] = 2; h[15] = 2; h[16] = 4;
    h[17] = 6; h[18] = -1; h[19] = 2; h[20] = 2; h[21] = 4;
    h[22] = 30; h[23] = -5; h[24] = 68; h[25] = 52; h[26] = 2;
    h[27] = 18; h[28] = 2; h[29] = -18; h[30] = 22; h[31] = 22;
  });
  POSE.shrine = { name: 'shrine', R: shR, L: shL, dR: null, dL: null };
  // Gojo Unlimited Void: Taishakuten (帝釈天印) - one hand raised, middle crossed over upright index
  const uvR = POSE.pyre.R.slice();
  uvR[0] = 3.8; uvR[1] = -11.0; uvR[2] = -31.5;
  uvR[7] = 4; uvR[8] = -10; uvR[9] = 4; uvR[10] = 2; uvR[11] = 0;
  uvR[12] = 18; uvR[13] = 24; uvR[14] = 16; uvR[15] = 8; uvR[16] = 2;
  uvR[17] = 88; uvR[18] = 6; uvR[19] = 98; uvR[20] = 44; uvR[21] = 4;
  uvR[22] = 92; uvR[23] = 6; uvR[24] = 92; uvR[25] = 38; uvR[26] = 10;
  uvR[27] = 16; uvR[28] = -30; uvR[29] = 26; uvR[30] = 48; uvR[31] = 36;
  POSE.unvoid = { name: 'unvoid', R: uvR, L: POSE.down.L.slice(), dR: null, dL: null };
  // Sukuna Fuga: true archery bow-draw stance (left hand extended gripping vertical bow, right hand pulling bowstring back)
  const fdL = POSE.realm.L.slice(), fdR = POSE.realm.R.slice();
  fdL[0] = 5.8; fdL[1] = -8.8; fdL[2] = -36.5;
  fdL[3] = -0.4305; fdL[4] = -0.5610; fdL[5] = 0.4305; fdL[6] = 0.5610;
  fdL[7] = 68; fdL[8] = 2; fdL[9] = 76; fdL[10] = 38; fdL[11] = 4;
  fdL[12] = 72; fdL[13] = 0; fdL[14] = 80; fdL[15] = 40; fdL[16] = 4;
  fdL[17] = 76; fdL[18] = -2; fdL[19] = 82; fdL[20] = 40; fdL[21] = 4;
  fdL[22] = 78; fdL[23] = -4; fdL[24] = 82; fdL[25] = 38; fdL[26] = 6;
  fdL[27] = 22; fdL[28] = -26; fdL[29] = 18; fdL[30] = 36; fdL[31] = 28;
  fdR[0] = 8.2; fdR[1] = -8.4; fdR[2] = -25.5;
  fdR[3] = -0.4045; fdR[4] = -0.4821; fdR[5] = 0.4995; fdR[6] = 0.5953;
  fdR[7] = 38; fdR[8] = 2; fdR[9] = 52; fdR[10] = 26; fdR[11] = 2;
  fdR[12] = 40; fdR[13] = -2; fdR[14] = 54; fdR[15] = 26; fdR[16] = 2;
  fdR[17] = 86; fdR[18] = 4; fdR[19] = 90; fdR[20] = 38; fdR[21] = 4;
  fdR[22] = 88; fdR[23] = 4; fdR[24] = 90; fdR[25] = 36; fdR[26] = 8;
  fdR[27] = 18; fdR[28] = -22; fdR[29] = 16; fdR[30] = 32; fdR[31] = 22;
  POSE.fugaDraw = { name: 'fugaDraw', R: fdR, L: fdL, dR: null, dL: null };
  const frR = fdR.slice(); frR[0] = 11.5; frR[2] = -22.5;
  frR[7] = 6; frR[9] = 6; frR[10] = 4; frR[12] = 6; frR[14] = 6; frR[15] = 4;
  POSE.fugaRelease = { name: 'fugaRelease', R: frR, L: fdL.slice(), dR: null, dL: null };
  // Guard / Parry (F): two clenched fists crossed in an X-guard (forearms blocking forward)
  const gxR = POSE.crush.R.slice(), gxL = POSE.crush.L.slice();
  gxR[0] = -4.6; gxR[1] = -8.6; gxR[2] = -28.0;
  gxR[3] = -0.01901; gxR[4] = -0.20758; gxR[5] = 0.30265; gxR[6] = 0.93003;
  gxR[32] = 15.0; gxR[33] = -32.0; gxR[34] = -12.0;
  gxL[0] = -4.6; gxL[1] = -8.4; gxL[2] = -31.8;
  gxL[3] = -0.01901; gxL[4] = -0.20758; gxL[5] = 0.30265; gxL[6] = 0.93003;
  gxL[32] = 15.0; gxL[33] = -32.0; gxL[34] = -15.8;
  POSE.guardX = { name: 'guardX', R: gxR, L: gxL, dR: null, dL: null };
  // Thổ Độn (Ấn Tỵ 巳 — Snake Seal): interlocked clasped fingers, thumbs upright, clearly raised in frame
  const eaR = POSE.realm.R.slice(), eaL = POSE.realm.L.slice();
  [eaR, eaL].forEach(h => {
    h[0] = 2.35; h[1] = -11.2; h[2] = -29.2;
    h[7] = 44; h[8] = 2; h[9] = 52; h[10] = 28; h[11] = 2;
    h[12] = 48; h[13] = 0; h[14] = 56; h[15] = 30; h[16] = 2;
    h[17] = 52; h[18] = -2; h[19] = 58; h[20] = 32; h[21] = 2;
    h[22] = 54; h[23] = -4; h[24] = 58; h[25] = 30; h[26] = 4;
    h[27] = 8; h[28] = 6; h[29] = -4; h[30] = 10; h[31] = 8;
  });
  POSE.earth = { name: 'earth', R: eaR, L: eaL, dR: null, dL: null };
  // Thổ Lưu Bích Ground-Slam: wide splayed palms pressed down cleanly inside viewport
  const esR = POSE.slam.R.slice(), esL = POSE.slam.L.slice();
  [esR, esL].forEach(h => {
    h[0] = 6.2; h[1] = -11.8; h[2] = -30.5;
    h[32] = 19; h[33] = -30; h[34] = -4;
    h[7] = 8; h[8] = 8; h[9] = 6; h[10] = 4; h[11] = 0;
    h[12] = 6; h[13] = 2; h[14] = 6; h[15] = 4; h[16] = 0;
    h[17] = 8; h[18] = -4; h[19] = 6; h[20] = 4; h[21] = 0;
    h[22] = 12; h[23] = -10; h[24] = 8; h[25] = 4; h[26] = 0;
  });
  POSE.earthSlam = { name: 'earthSlam', R: esR, L: esL, dR: null, dL: null };
  // 0-7 Dung Độn · Hỏa Sơn Bích: Tiger/Horse volcanic seal (dead-center) -> double upward erupting palms
  const lvSR = POSE.realm.R.slice(), lvSL = POSE.realm.L.slice();
  [lvSR, lvSL].forEach(h => {
    h[0] = 2.0; h[1] = -7.8; h[2] = -28.0;
    h[7] = 3; h[8] = 0; h[9] = 2; h[10] = 2; h[11] = 0;
    h[12] = 3; h[13] = 0; h[14] = 2; h[15] = 2; h[16] = 0;
    h[17] = 86; h[18] = 4; h[19] = 92; h[20] = 38; h[21] = 4;
    h[22] = 90; h[23] = 4; h[24] = 90; h[25] = 36; h[26] = 8;
    h[27] = 12; h[28] = 2; h[29] = -14; h[30] = 16; h[31] = 12;
  });
  POSE.lavaSeal = { name: 'lavaSeal', R: lvSR, L: lvSL, dR: null, dL: null };
  const lvER = POSE.push2.R.slice(), lvEL = POSE.push2.L.slice();
  [lvER, lvEL].forEach(h => {
    h[0] = 7.2; h[1] = -5.2; h[2] = -31.5;
    h[7] = 18; h[8] = 12; h[9] = 24; h[10] = 16; h[11] = 2;
    h[12] = 16; h[13] = 3; h[14] = 22; h[15] = 14; h[16] = 2;
    h[17] = 18; h[18] = -6; h[19] = 24; h[20] = 16; h[21] = 2;
    h[22] = 22; h[23] = -14; h[24] = 26; h[25] = 16; h[26] = 2;
  });
  POSE.lavaErupt = { name: 'lavaErupt', R: lvER, L: lvEL, dR: null, dL: null };
  // 1-7 Từ Độn · Hắc Thiết Giáp (Shinki Iron Sand): right puppet-claw controlling ferromagnetic field, left guard
  const mgR = POSE.point.R.slice(), mgL = POSE.void.L.slice();
  mgR[0] = 4.2; mgR[1] = -6.4; mgR[2] = -28.5;
  mgR[7] = 28; mgR[8] = 12; mgR[9] = 34; mgR[10] = 22; mgR[11] = 2;
  mgR[12] = 24; mgR[13] = 2; mgR[14] = 32; mgR[15] = 20; mgR[16] = 2;
  mgR[17] = 30; mgR[18] = -8; mgR[19] = 36; mgR[20] = 24; mgR[21] = 2;
  mgR[22] = 34; mgR[23] = -14; mgR[24] = 38; mgR[25] = 24; mgR[26] = 2;
  mgR[27] = 16; mgR[28] = 10; mgR[29] = 8; mgR[30] = 24; mgR[31] = 18;
  mgL[0] = 4.8; mgL[1] = -9.6; mgL[2] = -28.5;
  POSE.magnetSeal = { name: 'magnetSeal', R: mgR, L: mgL, dR: null, dL: null };
  // 2-7 Kim Cương Băng Giáp (Domu Hardening): twin rock-hard clenched fists pressed knuckle-to-knuckle high at chest
  const dmR = POSE.crush.R.slice(), dmL = POSE.crush.L.slice();
  [dmR, dmL].forEach(h => {
    h[0] = 2.6; h[1] = -7.6; h[2] = -27.8;
    h[7] = 88; h[9] = 94; h[10] = 44;
    h[12] = 90; h[14] = 96; h[15] = 46;
    h[17] = 92; h[19] = 96; h[20] = 46;
    h[22] = 94; h[24] = 94; h[25] = 44;
  });
  POSE.diamondSeal = { name: 'diamondSeal', R: dmR, L: dmL, dR: null, dL: null };
  // 3-7 Ngũ Trùng La Sinh Môn (Kuchiyose Summoning): high summoning clap -> visible flat-palm ground slam
  const rsCR = POSE.realm.R.slice(), rsCL = POSE.realm.L.slice();
  [rsCR, rsCL].forEach(h => {
    h[0] = 2.2; h[1] = -6.8; h[2] = -28.2;
    h[7] = 8; h[8] = 6; h[9] = 6; h[10] = 4; h[11] = 0;
    h[12] = 6; h[13] = 1; h[14] = 6; h[15] = 4; h[16] = 0;
    h[17] = 8; h[18] = -4; h[19] = 6; h[20] = 4; h[21] = 0;
    h[22] = 10; h[23] = -9; h[24] = 8; h[25] = 4; h[26] = 0;
  });
  POSE.rashomonClap = { name: 'rashomonClap', R: rsCR, L: rsCL, dR: null, dL: null };
  const rsSR = POSE.slam.R.slice(), rsSL = POSE.slam.L.slice();
  [rsSR, rsSL].forEach(h => { h[0] = 4.6; h[1] = -11.6; h[2] = -30.0; h[32] = 19; h[33] = -30; h[34] = -4; });
  POSE.rashomonSlam = { name: 'rashomonSlam', R: rsSR, L: rsSL, dR: null, dL: null };
  // 4-7 Sa Độn · Tuyệt Đối Phòng Ngự (Gaara): raised cupping dome hand -> Sabaku Soso crushing fist
  const sdR = POSE.raise.R.slice();
  sdR[0] = 3.4; sdR[1] = -5.4; sdR[2] = -28.5;
  sdR[7] = 22; sdR[8] = 14; sdR[9] = 28; sdR[10] = 18; sdR[11] = 2;
  sdR[12] = 20; sdR[13] = 4; sdR[14] = 26; sdR[15] = 16; sdR[16] = 2;
  sdR[17] = 22; sdR[18] = -6; sdR[19] = 28; sdR[20] = 18; sdR[21] = 2;
  sdR[22] = 26; sdR[23] = -14; sdR[24] = 30; sdR[25] = 18; sdR[26] = 2;
  POSE.sandDome = { name: 'sandDome', R: sdR, L: POSE.down.L.slice(), dR: null, dL: null };
  const scR = POSE.crush.R.slice();
  scR[0] = 3.2; scR[1] = -6.2; scR[2] = -29.5;
  scR[7] = 92; scR[9] = 96; scR[10] = 46;
  scR[12] = 94; scR[14] = 98; scR[15] = 48;
  scR[17] = 94; scR[19] = 98; scR[20] = 48;
  scR[22] = 96; scR[24] = 96; scR[25] = 46;
  POSE.sandCrush = { name: 'sandCrush', R: scR, L: POSE.down.L.slice(), dR: null, dL: null };
  // 5-7 Địa Bộc Thiên Tinh (Pain Chibaku Tensei): center-frame cupped prayer around black singularity -> hands parted high skyward
  const cbCR = POSE.realm.R.slice(), cbCL = POSE.realm.L.slice();
  [cbCR, cbCL].forEach(h => {
    h[0] = 2.4; h[1] = -7.6; h[2] = -27.5;
    h[7] = 26; h[8] = 4; h[9] = 28; h[10] = 14; h[11] = 2;
    h[12] = 24; h[13] = 0; h[14] = 26; h[15] = 14; h[16] = 2;
    h[17] = 26; h[18] = -4; h[19] = 28; h[20] = 14; h[21] = 2;
    h[22] = 28; h[23] = -8; h[24] = 30; h[25] = 14; h[26] = 2;
  });
  POSE.chibakuClap = { name: 'chibakuClap', R: cbCR, L: cbCL, dR: null, dL: null };
  const cbOR = POSE.raise.R.slice(), cbOL = POSE.raise.L.slice();
  [cbOR, cbOL].forEach(h => {
    h[0] = 7.2; h[1] = -3.8; h[2] = -29.0;
    h[7] = 24; h[8] = 8; h[9] = 26; h[10] = 14; h[11] = 2;
    h[12] = 22; h[13] = 2; h[14] = 24; h[15] = 14; h[16] = 2;
    h[17] = 24; h[18] = -4; h[19] = 26; h[20] = 14; h[21] = 2;
    h[22] = 28; h[23] = -10; h[24] = 28; h[25] = 14; h[26] = 2;
  });
  POSE.chibakuOrb = { name: 'chibakuOrb', R: cbOR, L: cbOL, dR: null, dL: null };
  // 6-7 Phản Trọng Lực Hệ Thống (Kenjaku): wide flat palms pressing gravity downward clearly in frame
  const agR = POSE.slam.R.slice(), agL = POSE.slam.L.slice();
  [agR, agL].forEach(h => {
    h[0] = 7.6; h[1] = -8.4; h[2] = -29.5;
    h[32] = 19; h[33] = -28; h[34] = -4;
    h[7] = 4; h[8] = 6; h[9] = 4; h[10] = 2; h[11] = 0;
    h[12] = 4; h[13] = 1; h[14] = 4; h[15] = 2; h[16] = 0;
    h[17] = 4; h[18] = -3; h[19] = 4; h[20] = 2; h[21] = 0;
    h[22] = 6; h[23] = -8; h[24] = 5; h[25] = 2; h[26] = 0;
  });
  POSE.antiGravPress = { name: 'antiGravPress', R: agR, L: agL, dR: null, dL: null };
  // Dedicated center-frame handsigns for all remaining Fuses
  const dbR = POSE.push2.R.slice(), dbL = POSE.push2.L.slice();
  dbR[0] = 2.8; dbR[1] = -7.0; dbR[2] = -29.2; dbL[0] = 2.8; dbL[1] = -9.2; dbL[2] = -29.2;
  POSE.dragonBeam = { name: 'dragonBeam', R: dbR, L: dbL, dR: null, dL: null };
  const gsR = POSE.raise.R.slice(), gsL = POSE.raise.L.slice();
  [gsR, gsL].forEach(h => { h[0] = 5.4; h[1] = -6.8; h[2] = -28.8; h[7] = 6; h[12] = 6; h[17] = 84; h[19] = 90; h[22] = 88; h[24] = 88; });
  POSE.geyserSnap = { name: 'geyserSnap', R: gsR, L: gsL, dR: null, dL: null };
  const pbR = POSE.raise.R.slice(), pbL = POSE.raise.L.slice();
  [pbR, pbL].forEach(h => { h[0] = 6.6; h[1] = -7.4; h[2] = -28.6; h[7] = 14; h[8] = 14; h[12] = 12; h[13] = 4; h[17] = 14; h[18] = -6; h[22] = 18; h[23] = -16; });
  POSE.pollenBloom = { name: 'pollenBloom', R: pbR, L: pbL, dR: null, dL: null };
  const cyR = POSE.push2.R.slice(), cyL = POSE.push2.L.slice();
  cyR[0] = 6.2; cyR[1] = -5.6; cyR[2] = -29.0; cyL[0] = 6.2; cyL[1] = -9.8; cyL[2] = -28.5;
  POSE.cycloneSwirl = { name: 'cycloneSwirl', R: cyR, L: cyL, dR: null, dL: null };
  const mcR = POSE.realm.R.slice(), mcL = POSE.realm.L.slice();
  [mcR, mcL].forEach(h => { h[0] = 2.0; h[1] = -5.8; h[2] = -28.2; h[7] = 4; h[12] = 4; h[17] = 4; h[22] = 82; h[24] = 84; });
  POSE.meteorCall = { name: 'meteorCall', R: mcR, L: mcL, dR: null, dL: null };
  const sjR = POSE.raise.R.slice(), sjL = POSE.raise.L.slice();
  [sjR, sjL].forEach(h => { h[0] = 4.0; h[1] = -5.4; h[2] = -28.4; h[7] = 3; h[9] = 2; h[12] = 3; h[14] = 2; h[17] = 88; h[19] = 92; h[22] = 90; h[24] = 90; });
  POSE.stormJudge = { name: 'stormJudge', R: sjR, L: sjL, dR: null, dL: null };
  const wdSR = POSE.realm.R.slice(), wdSL = POSE.realm.L.slice();
  [wdSR, wdSL].forEach(h => { h[0] = 2.1; h[1] = -7.8; h[2] = -28.2; h[7] = 20; h[9] = 22; h[12] = 4; h[14] = 2; h[17] = 4; h[19] = 2; h[22] = 24; h[24] = 26; });
  POSE.woodDragonSeal = { name: 'woodDragonSeal', R: wdSR, L: wdSL, dR: null, dL: null };
  const ldR = POSE.point.R.slice(); ldR[0] = 3.2; ldR[1] = -7.4; ldR[2] = -30.5;
  ldR[7] = 2; ldR[9] = 2; ldR[12] = 2; ldR[14] = 2; ldR[17] = 4; ldR[19] = 2; ldR[22] = 6; ldR[24] = 4;
  POSE.lightningDash = { name: 'lightningDash', R: ldR, L: POSE.down.L.slice(), dR: null, dL: null };
  const fsR = POSE.realm.R.slice(), fsL = POSE.realm.L.slice();
  [fsR, fsL].forEach(h => { h[0] = 2.2; h[1] = -7.4; h[2] = -28.0; h[7] = 3; h[9] = 2; h[12] = 3; h[14] = 2; h[17] = 3; h[19] = 2; h[22] = 3; h[24] = 2; });
  POSE.forestSeal = { name: 'forestSeal', R: fsR, L: fsL, dR: null, dL: null };
  const fbR = POSE.push2.R.slice(), fbL = POSE.push2.L.slice();
  [fbR, fbL].forEach(h => { h[0] = 7.8; h[1] = -7.6; h[2] = -29.8; h[7] = 6; h[8] = 10; h[12] = 6; h[13] = 2; h[17] = 6; h[18] = -5; h[22] = 8; h[23] = -12; });
  POSE.frostBreath = { name: 'frostBreath', R: fbR, L: fbL, dR: null, dL: null };
  const tsR = POSE.push2.R.slice(), tsL = POSE.void.L.slice();
  tsR[0] = 1.6; tsR[1] = -6.4; tsR[2] = -27.5; tsR[7] = 3; tsR[9] = 2; tsR[12] = 3; tsR[14] = 2; tsR[17] = 3; tsR[19] = 2; tsR[22] = 4; tsR[24] = 2;
  tsL[0] = 5.4; tsL[1] = -10.8; tsL[2] = -29.0;
  POSE.timeStopSeal = { name: 'timeStopSeal', R: tsR, L: tsL, dR: null, dL: null };
  const isR = POSE.crush.R.slice(), isL = POSE.crush.L.slice();
  [isR, isL].forEach(h => { h[0] = 4.6; h[1] = -6.8; h[2] = -28.6; h[7] = 86; h[9] = 92; h[12] = 88; h[14] = 94; h[17] = 90; h[19] = 94; h[22] = 92; h[24] = 92; });
  POSE.iceShatter = { name: 'iceShatter', R: isR, L: isL, dR: null, dL: null };
  const htR = POSE.push2.R.slice(), htL = POSE.push2.L.slice();
  [htR, htL].forEach(h => { h[0] = 5.4; h[1] = -7.2; h[2] = -30.2; });
  POSE.hoteiSeal = { name: 'hoteiSeal', R: htR, L: htL, dR: null, dL: null };
  const trR = POSE.realm.R.slice(), trL = POSE.realm.L.slice();
  [trR, trL].forEach(h => { h[0] = 3.6; h[1] = -6.6; h[2] = -28.2; h[7] = 4; h[9] = 2; h[12] = 84; h[14] = 88; h[17] = 86; h[19] = 88; h[22] = 4; h[24] = 2; });
  POSE.toriiSeal = { name: 'toriiSeal', R: trR, L: trL, dR: null, dL: null };
  const snR = POSE.realm.R.slice(), snL = POSE.realm.L.slice();
  [snR, snL].forEach(h => { h[0] = 1.9; h[1] = -6.2; h[2] = -27.5; h[7] = 2; h[9] = 2; h[12] = 2; h[14] = 2; h[17] = 2; h[19] = 2; h[22] = 3; h[24] = 2; });
  POSE.senjuClap = { name: 'senjuClap', R: snR, L: snL, dR: null, dL: null };
  const spR = POSE.push2.R.slice(), spL = POSE.push2.L.slice();
  [spR, spL].forEach(h => { h[0] = 8.4; h[1] = -6.8; h[2] = -29.0; h[7] = 4; h[8] = 8; h[12] = 4; h[13] = 2; h[17] = 4; h[18] = -4; h[22] = 6; h[23] = -10; });
  POSE.shinraPush = { name: 'shinraPush', R: spR, L: spL, dR: null, dL: null };
  // Katon: Goukakyuu no Jutsu 5-seal sequence (Serpent -> Tiger -> Boar -> Horse -> Tiger)
  // 1. Serpent (Tỵ 巳): hands clasped together, all fingers interlocked tightly, thumbs upright
  const gkSR = POSE.realm.R.slice(), gkSL = POSE.realm.L.slice();
  [gkSR, gkSL].forEach(h => {
    h[0] = 2.0; h[1] = -7.8; h[2] = -28.0;
    h[7] = 52; h[8] = 2; h[9] = 62; h[10] = 34; h[11] = 2;
    h[12] = 56; h[13] = 0; h[14] = 66; h[15] = 36; h[16] = 2;
    h[17] = 58; h[18] = -2; h[19] = 68; h[20] = 36; h[21] = 2;
    h[22] = 60; h[23] = -4; h[24] = 66; h[25] = 34; h[26] = 4;
    h[27] = 10; h[28] = 4; h[29] = -12; h[30] = 12; h[31] = 10;
  });
  POSE.goukaSerpent = { name: 'goukaSerpent', R: gkSR, L: gkSL, dR: null, dL: null };
  // 2. Tiger (Dần 寅): index & middle fingers straight upright pressed together, ring & pinky interlocked
  const gkTR = POSE.realm.R.slice(), gkTL = POSE.realm.L.slice();
  [gkTR, gkTL].forEach(h => {
    h[0] = 1.9; h[1] = -7.4; h[2] = -27.8;
    h[7] = 2; h[8] = 0; h[9] = 2; h[10] = 2; h[11] = 0;
    h[12] = 2; h[13] = 0; h[14] = 2; h[15] = 2; h[16] = 0;
    h[17] = 86; h[18] = 4; h[19] = 92; h[20] = 38; h[21] = 4;
    h[22] = 90; h[23] = 4; h[24] = 90; h[25] = 36; h[26] = 8;
    h[27] = 14; h[28] = 2; h[29] = -16; h[30] = 18; h[31] = 14;
  });
  POSE.goukaTiger = { name: 'goukaTiger', R: gkTR, L: gkTL, dR: null, dL: null };
  // 3. Boar (Hợi 亥): clenched fists pressed together at knuckles, pitched forward/downward
  const gkBR = POSE.slam.R.slice(), gkBL = POSE.slam.L.slice();
  [gkBR, gkBL].forEach(h => {
    h[0] = 2.4; h[1] = -8.4; h[2] = -28.2;
    h[32] = 18; h[33] = -28; h[34] = -5;
    h[7] = 84; h[8] = 2; h[9] = 92; h[10] = 42; h[11] = 2;
    h[12] = 88; h[13] = 0; h[14] = 94; h[15] = 44; h[16] = 2;
    h[17] = 90; h[18] = -2; h[19] = 94; h[20] = 44; h[21] = 2;
    h[22] = 92; h[23] = -4; h[24] = 92; h[25] = 42; h[26] = 4;
    h[27] = 22; h[28] = -16; h[29] = 18; h[30] = 36; h[31] = 28;
  });
  POSE.goukaBoar = { name: 'goukaBoar', R: gkBR, L: gkBL, dR: null, dL: null };
  // 4. Horse (Ngọ 午): index fingers extended angled inward forming a triangle apex, other fingers curled tightly
  const gkHR = POSE.realm.R.slice(), gkHL = POSE.realm.L.slice();
  [gkHR, gkHL].forEach(h => {
    h[0] = 3.2; h[1] = -7.6; h[2] = -28.0;
    h[7] = 16; h[8] = 22; h[9] = 6; h[10] = 4; h[11] = 0;
    h[12] = 86; h[13] = 4; h[14] = 94; h[15] = 42; h[16] = 4;
    h[17] = 88; h[18] = 2; h[19] = 94; h[20] = 42; h[21] = 4;
    h[22] = 90; h[23] = 0; h[24] = 92; h[25] = 40; h[26] = 6;
    h[27] = 18; h[28] = -10; h[29] = -8; h[30] = 24; h[31] = 18;
  });
  POSE.goukaHorse = { name: 'goukaHorse', R: gkHR, L: gkHL, dR: null, dL: null };
  // 5. Final Tiger (Dần 寅) raised near chin to breathe fire + release follow-through
  const gkFR = gkTR.slice(), gkFL = gkTL.slice();
  [gkFR, gkFL].forEach(h => { h[0] = 1.9; h[1] = -5.8; h[2] = -27.0; });
  POSE.goukaTigerBreath = { name: 'goukaTigerBreath', R: gkFR, L: gkFL, dR: null, dL: null };
  const gkRR = gkTR.slice(), gkRL = gkTL.slice();
  [gkRR, gkRL].forEach(h => { h[0] = 4.6; h[1] = -6.8; h[2] = -30.4; });
  POSE.goukaRelease = { name: 'goukaRelease', R: gkRR, L: gkRL, dR: null, dL: null };
}
const TOUCHING = { realm: 1, shrine: 1, wood: 1, frost: 1, pyre: 1, thunder: 1, gale: 1, guardX: 1, earth: 1, lavaSeal: 1, diamondSeal: 1, rashomonClap: 1, chibakuClap: 1, meteorCall: 1, woodDragonSeal: 1, forestSeal: 1, toriiSeal: 1, senjuClap: 1, goukaSerpent: 1, goukaTiger: 1, goukaBoar: 1, goukaHorse: 1, goukaTigerBreath: 1 };
const PART = { void: [[.35, .85, 0], [.35, -.85, 0]] }, PART0 = [[1, 0, 0], [1, 0, 0]];   // the way the hands draw apart
const ease5 = x => { x = clamp(x); return x * x * x * (x * (6 * x - 15) + 10); };
/* a point on the way from one pose to the next: draw apart, change shape, come together */
function posePath(out, a, b, x, apart, da, db) {
  const u = ease5((x - .12) / .64), off = apart * ease5(x / .32) * (1 - ease5((x - .52) / .48)), m = ease5((x - .30) / .26);
  for (let i = 0; i < 3; i++) { out[i] = lerp(a[i], b[i], u) + off * lerp(da[i], db[i], m); out[32 + i] = lerp(a[32 + i], b[32 + i], u); }
  for (let f = 0; f < 5; f++) { const w = ease5((x - .10 - .025 * f) / .62); for (let i = 7 + f * 5, e = i + 5; i < e; i++) out[i] = lerp(a[i], b[i], w); }
  let d = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6], s = 1; if (d < 0) { d = -d; s = -1; } const th = Math.acos(Math.min(1, d)); let p = 1 - u, q = u; if (th > 1e-3) { const n = Math.sin(th); p = Math.sin((1 - u) * th) / n; q = Math.sin(u * th) / n; } let l = 0; for (let i = 3; i < 7; i++) { out[i] = a[i] * p + b[i] * s * q; l += out[i] * out[i]; } l = Math.sqrt(l); for (let i = 3; i < 7; i++) out[i] /= l;
}
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4(), _v1 = V3(), _v2 = V3(), _v3 = V3(), _caps = new Float32Array(NCAP * 8);

/* ---------- sleeve ---------- */
function buildSleeve() {
  const N = 72, M = 30, pos = [], uv = [], idx = [], r = seeded(7), ph = [0, 0, 0, 0, 0].map(() => r() * TAU);
  for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
    const v = j / M, a = i / N * TAU, open = (1 - v) ** 2, s = Math.sin(a), c = Math.cos(a);
    let R = 4.1 + .55 * open + 2.0 * v;
    R += .34 * Math.sin(a * 3 + ph[0] + v * 5) * (1 - v * .4) + .2 * Math.sin(a * 7 + ph[1] - v * 9) + .15 * Math.sin(a * 5 + v * 26 + ph[2]) + .10 * Math.sin(a * 11 + v * 17 + ph[3]);
    const sag = Math.max(0, -c) ** 1.5 * (6.2 * open + .9);
    if (j === 0) R -= .14;
    pos.push(s * R, -8.2 - v * 36 - .4 * Math.sin(a * 2 + 1) * open + Math.max(0, -c) * 1.1 * open, c * R * .98 - sag); uv.push(i / N, v);
  }
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal; for (let j = 0; j <= M; j++) { const a = j * (N + 1), b = a + N; const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z); n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); }
  return g;
}
const sleeveMat = () => patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .82, side: THREE.DoubleSide, envMapIntensity: .8 }), 'sleeve', {
  u: HU, vPars: 'varying vec2 vS;', vMain: 'vS = uv;',
  fPars: `uniform sampler2D uNoise; uniform float uEn; uniform vec3 uEnCol; varying vec2 vS; float gGold;`,
  fColor: /* glsl */`{
    vec2 q = vS*vec2(34., 30.); float weave = .86+.14*sin(vS.x*900.)*sin(vS.y*800.);
    // overlapping wave scales woven into the cloth
    vec2 p = vS*vec2(22., 24.); float row = floor(p.y); vec2 f = vec2(fract(p.x+.5*mod(row,2.))-.5, fract(p.y)); float d = length(f*vec2(1.,.8)); float sc = smoothstep(.05,.0,abs(fract(d*5.)-.5)-.18);
    float wear = texture2D(uNoise, vS*vec2(1.,.6)).r;
    vec3 c = mix(vec3(.0085,.0095,.014), vec3(.020,.022,.032), sc*.75)*(.7+.6*wear);
    float hem = 1.-smoothstep(.066,.068,vS.y);
    gGold = max(smoothstep(.0035,.002,abs(vS.y-.068)), smoothstep(.0035,.002,abs(vS.y-.012)));
    float zig = abs(fract(vS.x*26.)-.5)*2.; gGold = max(gGold, smoothstep(.10,.05,abs((vS.y-.04)/.020-zig+.5))*hem);
    c = mix(c, vec3(.19,.012,.014)*(.8+.4*wear), hem); c = mix(c, vec3(.62,.40,.14), gGold);
    if (!gl_FrontFacing) { c = vec3(.155,.010,.013)*(.6+.5*wear); gGold = 0.; }
    diffuseColor.rgb = c*weave; }`,
  fRough: 'roughnessFactor = mix(roughnessFactor, .32, gGold); metalnessFactor = gGold*.85;',
  fNormal: `normal = normalize(normal + (texture2D(uNoise, vS*vec2(3.,2.4)).rgb-.5)*.22);`,
  fOut: `outgoingLight += uEnCol*uEn*(gGold*1.2 + .05*pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.));`,
});

/* ---------- controller ---------- */
const hands = {
  t: 1, dur: .1, q: [], sway: V3(), swayV: V3(), bob: 0, kick: 0, tremble: 0, lift: 0, liftTo: 0, energy: .12, energyTo: .12, sign: 0, name: 'down', sw: {}, s0: {}, apart: 2,
  strike: { t: 1, dur: .22, ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, rx: 0, ry: 0, rz: 0, brx: 0, bry: 0, brz: 0 },
  swing(c) { Object.assign(this.strike, { t: 0, dur: .22, ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, rx: 0, ry: 0, rz: 0, brx: 0, bry: 0, brz: 0 }, c); },
  build() {
    const sg = buildSleeve(), sm = sleeveMat();
    this.rigs = [new HandRig(Q.hand, handMaterial(1), false), new HandRig(Q.hand, handMaterial(-1), true)];
    this.group = new THREE.Group(); handScene.add(this.group);
    this.rigs.forEach(r => { this.group.add(r.root); r.sleeve = new THREE.Mesh(sg, sm); r.sleeve.castShadow = r.sleeve.receiveShadow = true; r.sleeve.frustumCulled = false; r.root.add(r.sleeve); r.lag = V3(0, -1, 0); });
    const D = POSE.down; this.cur = [D.R.slice(), D.L.slice()]; this.from = [D.R.slice(), D.L.slice()]; this.tmp = [D.R.slice(), D.L.slice()]; this.to = D; this.da = this.db = PART0;
  },
  /* how far must the hands part to get from here to there? Known routes were measured on the full skin; interrupted ones are tried out on capsules. */
  plan(name, clean) {
    if (clean && HD.names.includes(this.name) && HD.names.includes(name)) { const a = HD.names.indexOf(this.name), b = HD.names.indexOf(name); return a === b ? 0 : HD.apart[a][b]; }
    const R = this.pR ||= new Float32Array(NBONE * 9), O = this.pO ||= new Float32Array((NBONE + 5) * 3), F = this.pF ||= V3(), C = [this.c0 ||= new Float32Array(152), this.c1 ||= new Float32Array(152)], P = [this.to.R, this.to.L];
    for (const ap of [2, 4, 6.5, 9.5, 13]) { let bad = false; for (let k = 1; k < 9 && !bad; k++) { const x = k / 10 + .04; for (let h = 0; h < 2; h++) { posePath(this.tmp[h], this.from[h], P[h], x, ap, this.da[h], this.db[h]); poseBones(this.tmp[h], 7, R, O); placeHand(this.tmp[h], R, O, F); capsules(O, h ? -1 : 1, h, C[h], 0); } for (let i = 0; i < 19 && !bad; i++) for (let j = 0; j < 19; j++) if (segDist(C[0], i * 8, C[1], j * 8) < C[0][i * 8 + 3] + C[1][j * 8 + 3] - .12) { bad = true; break; } } if (!bad) return ap; } return 13;
  },
  go(name, dur = .2, ease = 1) {
    const clean = this.t >= 1; this.from[0].set(this.cur[0]); this.from[1].set(this.cur[1]); this.s0 = { ...this.sw }; this.da = clean ? PART[this.name] || PART0 : PART0; this.db = PART[name] || PART0; this.to = POSE[name];
    this.apart = this.plan(name, clean); this.name = name; this.t = 0; this.still = 0; this.wasHeld = false; this.dur = dur * (this.apart > 6 ? 1.25 : 1); this.ease = ease;
  },
  // play a list of [pose, duration, ease], then fall back to the held sign
  play(list) { this.wait = 0; this.q = list.slice(); this.next(); },
  next() { const s = this.q.shift(); if (s) { if (s[0] === 'hold') this.wait = s[1]; else this.go(s[0], s[1], s[2] ?? 1); } },
  rest() { return SIGNS[this.sign].id; },
  setSign(i, fast) { this.sign = i; HU.uGlyphI.value = i; HU.uEnCol.value.copy(SIGNS[i].col); this.q = []; this.wait = 0; this.go(this.rest(), fast ? .30 : .42, 2); this.energy = 1.1; },
  update(dt, rt, look, speed, air) {
    if (this.t < 1) this.t = Math.min(1, this.t + dt / this.dur);
    if (this.t >= 1) { if (this.wait > 0) this.wait -= dt; if (!(this.wait > 0)) { if (this.q.length) this.next(); else if (this.name !== this.rest() && this.auto !== false && !player.guardOn) this.go(this.rest(), .38, 0); } }
    const x = this.ease === 1 ? 1 - (1 - this.t) ** 1.5 : this.t, T = this.to, touch = TOUCHING[T.name] ? 1 : 0;
    for (const k in this.sw) { this.sw[k] = (this.s0[k] || 0) * (1 - ease5(x / .25)); if (this.sw[k] < .002) delete this.sw[k]; } this.sw[T.name] = Math.max(this.sw[T.name] || 0, ease5((x - .72) / .28));
    // sway: hands trail the camera, bob with the stride, breathe at rest
    this.swayV.x += (-look.x * 46 - this.sway.x) * 150 * dt - this.swayV.x * 17 * dt; this.swayV.y += (look.y * 40 - this.sway.y) * 150 * dt - this.swayV.y * 17 * dt;
    this.sway.addScaledVector(this.swayV, dt); this.sway.clampLength(0, 4.5);
    this.bob += dt * (4 + speed * 1.15); const bk = clamp(speed / 7) * (air ? .2 : 1);
    this.kick = damp(this.kick, 0, 9, dt); this.lift = damp(this.lift, this.liftTo, this.liftTo < this.lift ? 5 : 16, dt);
    this.energy = damp(this.energy, this.energyTo, 5, rt); HU.uEn.value = this.energy * (1 + .12 * Math.sin(G.uReal.value * 31));
    const g = this.group, tr = this.tremble, R = G.uReal.value, S = this.strike;
    let sx = 0, sy = 0, sz = 0, srx = 0, sry = 0, srz = 0;
    if (S.t < 1) {
      S.t = Math.min(1, S.t + dt / S.dur);
      const k = S.t;
      if (k < .22) {
        const u = k / .22;
        sx = S.ax * u; sy = S.ay * u; sz = S.az * u; srx = S.rx * u; sry = S.ry * u; srz = S.rz * u;
      } else if (k < .52) {
        const u = easeOut((k - .22) / .30);
        sx = lerp(S.ax, S.bx, u); sy = lerp(S.ay, S.by, u); sz = lerp(S.az, S.bz, u);
        srx = lerp(S.rx, S.brx, u); sry = lerp(S.ry, S.bry, u); srz = lerp(S.rz, S.brz, u);
      } else {
        const u = 1 - smooth(.52, 1, k);
        sx = S.bx * u; sy = S.by * u; sz = S.bz * u; srx = S.brx * u; sry = S.bry * u; srz = S.brz * u;
      }
    }
    g.position.set((this.ox || 0) + sx + this.sway.x + Math.sin(this.bob) * .55 * bk + Math.sin(R * 47) * .10 * tr, sy + this.sway.y + this.lift - Math.abs(Math.cos(this.bob)) * .75 * bk + Math.sin(R * 1.5) * .16 + Math.sin(R * 53) * .10 * tr, sz + this.kick * 4.5 + (this.oz || 0));
    g.rotation.set(srx + this.sway.y * .016 + this.kick * .07, sry - this.sway.x * .016, srz + this.sway.x * .018 + Math.sin(this.bob) * .012 * bk);
    this.free = damp(this.free ?? 0, touch || this.t < 1 ? 0 : 1, touch ? 60 : 4, rt); const fr = this.free;   // fingers only drift when they are not pressed against the other hand
    // a held sign does not deform, so its skin is only rebuilt while something moves; drifting hands take turns
    const held = this.t >= 1; this.still = held && fr < .01 ? (this.still || 0) + 1 : 0; this.tick = (this.tick || 0) + 1;
    this.rigs.forEach((r, h) => {
      const c = this.cur[h], rest = this.still > 2 || (held && !this.still && this.wasHeld && (this.tick + h & 1)); posePath(c, this.from[h], h ? T.L : T.R, x, this.apart, this.da[h], this.db[h]);
      const s = this.tmp[h]; s.set(c); if (fr > .01) { s[1] += Math.sin(R * 1.3 + h * 2) * .10 * fr; for (let f = 0; f < 5; f++) { const k = (Math.sin(R * 1.1 + f * 1.7 + h) * 1.3 + Math.sin(R * 61 + f * 9) * .7 * tr) * fr; s[7 + f * 5] += k; if (f < 4) s[9 + f * 5] += k * .8; } }
      if (!rest) { const sl = this._sl || (this._sl = []); sl.length = 0; for (const n in this.sw) sl.push([POSE[n][h ? 'dL' : 'dR'], this.sw[n]]); r.apply(s, sl); capsules(r.O, r.flip, h, _caps, h * 19); }
      const S = r.sleeve, Y = _v1.copy(r.fore);
      const dn = _v2.set(-this.swayV.x * .012 * (h ? -1 : 1), 1, .25 - this.swayV.y * .01); r.lag.lerp(dn, 1 - Math.exp(-7 * dt));
      const Z = _v3.copy(r.lag); Z.addScaledVector(Y, -Z.dot(Y)).normalize();
      const X = (this._vx || (this._vx = V3())).crossVectors(Y, Z);
      _m.makeBasis(X, Y, Z); S.quaternion.setFromRotationMatrix(_m); S.position.set(r.O[0], r.O[1], r.O[2]);
    });
    this.wasHeld = held; for (let i = 0; i < NCAP; i++) { const o = i * 8; HU.uCa.value[i].fromArray(_caps, o); HU.uCb.value[i].fromArray(_caps, o + 4); }
  },
};
/* ============================================================
   Kegare: spirits of defilement. Ink bodies, porcelain faces.
   ============================================================ */
const KINDS = {
  husk:    { hp: 62,  speed: 3.5, dmg: 11, reach: 2.1, r: .5,  s: 1.0,  mask: 0, score: 1, mass: 1,   wind: .52, col: C(1, .13, .05), rag: 1 },
  drifter: { hp: 48,  speed: 2.7, dmg: 12, reach: 15,  r: .5,  s: 1.0,  mask: 1, score: 1.4, mass: .8, wind: .85, col: C(.60, .20, 1), fly: 1.5 },
  brute:   { hp: 300, speed: 2.5, dmg: 26, reach: 4.0, r: 1.0, s: 1.62, mask: 2, score: 4, mass: 3.4, wind: .95, col: C(1, .30, .04), rag: 1 },
  boss:    { hp: 4000, speed: 2.7, dmg: 26, reach: 6.6, r: 2.0, s: 3.6, mask: 3, score: 30, mass: 12, wind: 1.0, col: C(1, .10, .14), rag: 1, boss: 1 },
};
const YO = { geo: {}, masks: [], eyes: null };
const J0 = { hips: [0, 1.0, 0], spine: [0, 1.18, -.015], chest: [0, 1.40, 0], neck: [0, 1.62, .03], head: [0, 1.73, .07],
  shL: [.19, 1.52, 0], elL: [.42, 1.25, -.02], wrL: [.63, .97, .05], hpL: [.10, .96, 0], knL: [.13, .53, .03], anL: [.13, .10, -.03] };
const PAR = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', shL: 'chest', elL: 'shL', wrL: 'elL', hpL: 'hips', knL: 'hpL', anL: 'knL' };

function buildBody(o) {
  // joints, mirrored to the right side; the boss gets a second pair of arms
  const J = {}, P = {}, seg = [], T = o.thick;
  for (const k in J0) { const v = J0[k].slice(); if (/^(sh|el|wr)/.test(k)) v[0] = v[0] + (o.wide - 1) * .19; J[k] = v; if (PAR[k]) P[k] = PAR[k]; if (k.endsWith('L')) { const r = k.slice(0, 2) + 'R'; J[r] = [-v[0], v[1], v[2]]; P[r] = PAR[k].endsWith('L') ? PAR[k].slice(0, 2) + 'R' : PAR[k]; } }
  if (o.arms4) for (const s of [['L', 1], ['R', -1]]) { J['s2' + s[0]] = [s[1] * (.20 + (o.wide - 1) * .16), 1.34, -.08]; J['e2' + s[0]] = [s[1] * (.56 + (o.wide - 1) * .16), 1.42, -.16]; J['w2' + s[0]] = [s[1] * (.92 + (o.wide - 1) * .16), 1.52, -.08]; P['s2' + s[0]] = 'chest'; P['e2' + s[0]] = 's2' + s[0]; P['w2' + s[0]] = 'e2' + s[0]; }
  const S = (b, a, c, ra, rb, k = .05) => seg.push({ b, a, c, ra, rb, k, m: [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2], R: Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]) / 2 + Math.max(ra, rb) + .06 });
  const at = (p, x, y, z) => [p[0] + x, p[1] + y, p[2] + z];
  S('hips', [-.05, 1.0, 0], [.05, 1.0, 0], .115 * T, .115 * T, .08); S('spine', J.hips, J.spine, .10 * T, .085 * T, .08); S('spine', J.spine, [0, 1.30, 0], .085 * T, .10 * T, .08);
  S('chest', [-.07 * o.wide, 1.36, .0], [.07 * o.wide, 1.36, .0], .125 * T, .125 * T, .09); S('chest', [-.11 * o.wide, 1.50, -.02], [.11 * o.wide, 1.50, -.02], .088 * T, .088 * T, .08); if (o.belly) S('spine', [0, 1.13, .07], [0, 1.2, .09], .15 * T, .14 * T, .1);
  S('neck', [0, 1.52, 0], J.head, .052 * T, .046 * T, .05); S('head', at(J.head, 0, .03, -.03), at(J.head, 0, .10, -.02), .095, .09, .04);
  for (const [q, s] of [['L', 1], ['R', -1]]) {
    const arm = (a, e, w, k) => { S(a, J[a], J[e], .058 * k, .044 * k, .05); S(a, J[a], at(J[a], s * .02, .0, 0), .074 * k, .07 * k, .06); S(e, J[e], J[w], .050 * k, .032 * k, .045); const d = [J[w][0] - J[e][0], J[w][1] - J[e][1], J[w][2] - J[e][2]], l = Math.hypot(...d), u = d.map(v => v / l), h = at(J[w], u[0] * .07, u[1] * .07, u[2] * .07); S(w, J[w], h, .036 * k, .042 * k, .04);
      for (let f = 0; f < 4; f++) { const off = (f - 1.5) * .030 * k, b0 = at(h, 0, 0, off), b1 = at(b0, u[0] * .10 * k + s * .004, u[1] * .10 * k, off * .5 + .012), b2 = at(b1, u[0] * .13 * o.claw - s * .035, u[1] * .13 * o.claw - .02, off * .2 + .015); S(w, b0, b1, .017 * k, .0135 * k, .02); S(w, b1, b2, .0135 * k, .006, .015); } };
    arm('sh' + q, 'el' + q, 'wr' + q, o.armK); if (o.arms4) arm('s2' + q, 'e2' + q, 'w2' + q, o.armK * .9);
    S('hp' + q, J['hp' + q], J['kn' + q], .082 * T, .054 * T, .06); S('kn' + q, J['kn' + q], J['an' + q], .056 * T, .032 * T, .05); S('an' + q, J['an' + q], at(J['an' + q], 0, -.055, .12), .036 * T, .024 * T, .04);
    if (o.spikes) for (let i = 0; i < 3; i++) S('chest', [s * (.07 + i * .07) * o.wide, 1.52 + i * .012, -.09], [s * (.12 + i * .11) * o.wide, 1.74 - i * .05, -.20], .030, .006, .03);
  }
  for (let i = 0; i < 6; i++) S(i < 3 ? 'spine' : 'chest', [0, 1.06 + i * .085, -.095 * T], [0, 1.045 + i * .085, -.125 * T - .015], .020, .010, .025);
  const f = (x, y, z) => { let d = 1e9; for (const s of seg) { const q = Math.hypot(x - s.m[0], y - s.m[1], z - s.m[2]) - s.R; if (q > d + .02 || q > .30) { if (q < d) d = Math.min(d, q + .02); continue; } d = smin(d, cone(x, y, z, s.a, s.c, s.ra, s.rb), s.k); }
    if (z > -.05 && y > 1.12 && y < 1.5 && Math.abs(x) < .24) d += .007 * Math.sin(y * 92 + Math.abs(x) * 26) * smooth(.02, .07, Math.abs(x)) * smooth(1.12, 1.2, y) * (1 - smooth(1.42, 1.5, y)) * (o.belly ? .3 : 1); return d; };
  const X = o.arms4 ? 1.55 : 1.02 + (o.wide - 1) * .2, g = surfaceNets(f, [-X, -.03, -.36], [X, 1.98, .42], .0165 * Q.body, 1);
  const names = Object.keys(J), id = Object.fromEntries(names.map((n, i) => [n, i])), V = g.attributes.position.array, n = V.length / 3, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) { const x = V[v * 3], y = V[v * 3 + 1], z = V[v * 3 + 2], W = {}; for (const s of seg) { const q = Math.hypot(x - s.m[0], y - s.m[1], z - s.m[2]) - s.R; if (q > .16) continue; const d = Math.max(0, cone(x, y, z, s.a, s.c, s.ra, s.rb)); const w = 1 / (d + .012) ** 3; W[s.b] = Math.max(W[s.b] || 0, w); } const t = Object.entries(W).sort((a, b) => b[1] - a[1]).slice(0, 4), S0 = t.reduce((a, e) => a + e[1], 0) || 1; t.forEach((e, i) => { si[v * 4 + i] = id[e[0]]; sw[v * 4 + i] = e[1] / S0; }); if (!t.length) sw[v * 4] = 1; }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.boundingSphere = new THREE.Sphere(V3(0, 1, 0), 2.4);
  return { g, J, P, names };
}
function buildMask(kind, cell = .0056) {
  const R = Math.PI, f = (x, y, z) => {
    const ax = Math.abs(x); let d = ell(x, y, z, [0, 0, 0], kind === 1 ? [.098, .165, .080] : kind >= 2 ? [.122, .142, .088] : [.103, .146, .080]);
    d = smin(d, cone(ax, y, z, [.012, .050, .076], [.070, .072 + (kind >= 2 ? .02 : 0), .052], .013, .010), .02);
    d = smin(d, cone(x, y, z, [0, .045, .070], [0, -.018, kind >= 2 ? .100 : .090], .009, kind >= 2 ? .026 : .016), .018); d = smin(d, ell(ax, y, z, [.056, -.026, .052], [.034, .030, .028]), .03); d = smin(d, ell(x, y, z, [0, -.112, .046], [.040, .030, .034]), .03);
    const my = y + .070 - (kind === 1 ? -1 : 1) * x * x * (kind === 1 ? 5 : 7.5); d = smin(d, Math.hypot(Math.max(ax - (kind >= 2 ? .058 : .040), 0), my, (z - .068 + ax * ax * 5)) - .0125, .012);
    const sl = kind === 1 ? -.30 : .34, ey = y - .020 - (ax - .044) * sl, eye = Math.hypot((ax - .044) / .027, ey / (kind === 1 ? .0065 : .0095), (z - .07) / .06) - 1, mouth = Math.hypot(ax / (kind >= 2 ? .055 : .037), my / (kind >= 2 ? .0115 : .0062), (z - .07) / .05) - 1;
    d = Math.max(d, -eye * .0085, -mouth * .0075); d = Math.max(d, -ell(x, y, z, [0, 0, -.028], [.094, .135, .082]), -.012 - z);
    if (kind >= 2) { d = smin(d, Math.min(cone(ax, y, z, [.050, .108, .045], [.092, .172, .060], .021, .015), cone(ax, y, z, [.092, .172, .060], [.100, .262, .030], .015, .003)), .014); for (const [a, b, h, r] of [[.036, .044, .050, .0085], [.020, .021, .022, .0055]]) d = smin(d, cone(ax, y, z, [a, -.072 - (h > .04 ? 0 : -.004), .076], [b, -.072 + (h > .04 ? h : h * .8), .092], r, .0012), .004); }
    if (kind === 3) { d = smin(d, Math.min(cone(x, y, z, [0, .120, .060], [0, .215, .085], .016, .012), cone(x, y, z, [0, .215, .085], [0, .33, .055], .012, .002)), .014); }
    return d; };
  return surfaceNets(f, [-.14, -.17, -.05], [.14, kind >= 2 ? .35 : .20, .14], cell * (Q.body > 1 ? 1.3 : 1), 2);
}
function ragGeo(r0, r1, h, seg = 40, rows = 12) { const g = new THREE.CylinderGeometry(r0, r1, h, seg, rows, true); g.translate(0, -h / 2, 0); return g; }

const GL_DISSOLVE = /* glsl */`{ float dn=texture2D(uNoise,vL.xy*uDs+vL.zy*uDs*.7).r*.7+texture2D(uNoise,vL.zy*uDs*2.3).g*.3; float dd=dn-uDis*1.25+.12; if(uDis>.001&&dd<0.) discard; if(uDis>.001) totalEmissiveRadiance+=uDc*(exp(-dd*32.)*9.); 
  float fr=pow(1.-saturate(dot(normal,normalize(vViewPosition))),2.); totalEmissiveRadiance+=uHitC*uHit*uHit*(.10+1.7*fr);
  if(uIce>.001){ float ic=pow(texture2D(uNoise,vL.xy*uDs*1.4).a,4.); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.34,.56,.66)*(.6+ic),uIce*.88); roughnessFactor=mix(roughnessFactor,.12,uIce); totalEmissiveRadiance+=vec3(.10,.36,.54)*(fr*1.6+ic*1.3+.06)*uIce; } }`;
function yokaiMats(k, seed) {
  const u = { uDis: { value: 0 }, uHit: { value: 0 }, uHitC: { value: C(1, .6, .4) }, uIce: { value: 0 }, uDc: { value: C(1, .3, .05) }, uCurse: { value: KINDS[k].col }, uAgg: { value: 0 }, uSeed: { value: seed }, uTimeV: G.uTime, uKind: { value: KINDS[k].mask } };
  const U = 'uniform float uDis,uHit,uIce,uAgg,uSeed,uKind; uniform vec3 uHitC,uDc,uCurse; varying vec3 vL;', V = 'varying vec3 vL;';
  const body = stdMat({ color: 0xffffff, roughness: .34, envMapIntensity: 1.5 }, 'ybody', { u: { ...u, uDs: { value: .75 } }, vPars: V, vMain: 'vL=position;', fPars: U + 'uniform float uDs; float yv;',
    fColor: `{ float n=texture2D(uNoise,vL.xy*1.3+uSeed).r, r=texture2D(uNoise,vL.xy*.9+vL.zz*.6+uSeed).a; diffuseColor.rgb=mix(vec3(.010,.022,.050),vec3(.050,.085,.150),n*n); yv=smoothstep(.74,.92,r); }`,
    fRough: 'roughnessFactor=.26+.34*texture2D(uNoise,vL.xy*2.+vL.z).r; metalnessFactor=.86;',
    fNormal: `{ vec3 q=vec3(texture2D(uNoise,vL.xy*2.6).r,texture2D(uNoise,vL.zy*2.6).b,texture2D(uNoise,vL.xz*2.6).g)-.5; normal=normalize(normal+q*.42); }`,
    fEmis: `{ float fr=pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.); totalEmissiveRadiance+=uCurse*(yv*(.35+.65*sin(uTime*3.+vL.y*6.)*.5+uAgg*2.6+step(2.5,uKind)*1.6)*(1.-uIce)+fr*(.22+step(2.5,uKind)*.9))+vec3(.03,.07,.16)*fr; }` + GL_DISSOLVE });
  const mask = stdMat({ color: 0xffffff, roughness: .3, envMapIntensity: 2.6 }, 'ymask', { u: { ...u, uDs: { value: 3.2 } }, vPars: V, vMain: 'vL=position;', fPars: U + 'uniform float uDs;',
    fColor: /* glsl */`{ vec3 p=vL; float ax=abs(p.x), n=texture2D(uNoise,p.xy*2.1+uSeed).r, g=texture2D(uNoise,p.xy*7.+uSeed).g;
      vec3 base=uKind>2.5?vec3(.50,.33,.115):uKind>1.5?vec3(.36,.020,.014):vec3(.70,.665,.585); vec3 c=base*(.62+.5*n);
      float eye=length(vec2((ax-.044)/.040,(p.y-.022-(ax-.044)*.3)/.019)); vec3 paint=uKind>1.5?vec3(.012):vec3(.42,.012,.012);
      float mk=smoothstep(1.25,1.0,eye); float st=smoothstep(.0055,.003,abs(ax-.052-.10*(p.y+.02)*(p.y+.02)*8.))*step(p.y,-.005)*step(-.105,p.y); st=max(st,smoothstep(.007,.004,abs(p.y-.108+ax*.35))*step(ax,.055)*step(uKind,1.5)); float dot_=smoothstep(.0105,.008,length(vec2(ax-.034,p.y-.088)))*step(uKind,1.5); float lip=smoothstep(.016,.010,abs(p.y+.070-ax*ax*6.))*step(ax,uKind>1.5?.062:.043);
      c=mix(c,paint,max(max(mk*.92,st*.9),max(lip*.9,dot_*.85))); if(uKind>1.5&&p.y>.115) c=mix(c,vec3(.075,.062,.05)*(.6+g),smoothstep(.115,.135,p.y));
      float cr=smoothstep(.930,.965,texture2D(uNoise,p.xy*1.15+uSeed*3.+.2).a); c=mix(c,vec3(.008),cr); c*=mix(.5,1.,smoothstep(.0,.05,p.z)); c*=.82+.3*g; diffuseColor.rgb=c; }`,
    fRough: 'roughnessFactor=mix(.22,.6,texture2D(uNoise,vL.xy*3.+uSeed).r); metalnessFactor=uKind>2.5?.75:0.;',
    fEmis: `{ float cr=smoothstep(.925,.96,texture2D(uNoise,vL.xy*1.15+uSeed*3.+.2).a); totalEmissiveRadiance+=uCurse*cr*(.5+uAgg*4.)*(1.-uIce)+diffuseColor.rgb*(vec3(.085,.10,.13)+step(2.5,uKind)*vec3(.55,.30,.16)); }` + GL_DISSOLVE });
  const rag = stdMat({ color: 0xffffff, roughness: .95, side: THREE.DoubleSide }, 'yrag', { u: { ...u, uDs: { value: .8 }, uVel: { value: V3() } }, vPars: V + 'uniform float uTimeV,uSeed; uniform vec3 uVel; varying vec2 vS;', vMain: `vL=position; vS=uv; { float k=(1.-uv.y); transformed.xz*=1.+.09*sin(uv.x*69.1)*k+.10*sin(uv.x*25.13+uSeed*9.)*k; float w=k*k; transformed+=vec3(sin(uTimeV*3.1+uv.x*12.+position.y*4.),0.,cos(uTimeV*2.7+uv.x*15.))*.055*w-uVel*w; }`, fPars: U + 'uniform float uDs; varying vec2 vS;',
    fColor: `{ float t=texture2D(uNoise,vec2(vS.x*3.+uSeed,vS.y*.5)).r*.62+texture2D(uNoise,vec2(vS.x*9.,vS.y*1.4+uSeed)).g*.38; if(vS.y<t*.78-.10) discard; float n=texture2D(uNoise,vS*vec2(3.,1.)).r; vec3 a=uKind>.5&&uKind<1.5?vec3(.034,.022,.062):uKind>2.5?vec3(.095,.010,.014):uKind>1.5?vec3(.020,.024,.046):vec3(.026,.030,.040); float hem=smoothstep(.02,.0,abs(vS.y-.90)-.012); diffuseColor.rgb=mix(a*(.45+.95*n),vec3(.34,.22,.07),hem*step(1.5,uKind)*.8); }`,
    fNormal: 'normal=normalize(normal+(texture2D(uNoise,vS*vec2(5.,1.3)).rgb-.5)*.5);', fEmis: GL_DISSOLVE });
  return { u, body, mask, rag, vel: rag };
}
function buildYokai() {
  YO.husk = buildBody({ thick: .92, wide: 1.0, armK: .92, claw: 1.7 });
  YO.brute = buildBody({ thick: 1.42, wide: 1.55, armK: 1.95, claw: .9, belly: 1, spikes: 1 });
  YO.boss = buildBody({ thick: 1.16, wide: 1.42, armK: 1.45, claw: 1.2, arms4: 1, spikes: 1 });
  YO.masks = [0, 1, 2, 3].map(k => buildMask(k)); YO.small = [0, 1].map(k => buildMask(k, .0095));
  YO.eye = new THREE.SphereGeometry(1, 10, 8); YO.rag = ragGeo(.15, .43, 1.02, 56, 14); YO.robe = ragGeo(.10, .52, 1.75, 48, 20); YO.sleeve = ragGeo(.05, .20, .72, 24, 8);
  YO.hood = surfaceNets((x, y, z) => { let d = ell(x, y, z, [0, .03, -.03], [.165, .20, .17]); d = smin(d, cone(x, y, z, [0, .12, -.10], [0, .22, -.30], .085, .02), .09); d = smin(d, ell(x, y, z, [0, -.18, -.04], [.20, .12, .15]), .08); return Math.max(d, -ell(x, y, z, [0, .0, .13], [.115, .165, .19])); }, [-.25, -.34, -.42], [.25, .32, .2], .012 * Q.body, 1);
  [YO.husk.g, YO.brute.g, YO.boss.g, ...YO.masks, ...YO.small, YO.eye, YO.rag, YO.robe, YO.sleeve, YO.hood].forEach(g => { if (g) g.userData._shared = true; });
}

class Yokai {
  constructor(kind, pos) {
    const K = this.K = KINDS[kind]; this.kind = kind; this.seed = Math.random() * 10; this.root = new THREE.Group(); this.root.scale.setScalar(K.s * rnd(.95, 1.06)); this.root.rotation.order = 'YXZ';
    const M = this.M = yokaiMats(kind, this.seed); this.u = M.u; this.B = {};
    if (YO[kind]?.g) {
      const { g, J, P, names } = YO[kind], bones = names.map(n => { const b = new THREE.Bone(); b.name = n; return b; }); names.forEach((n, i) => { const p = P[n]; bones[i].position.set(J[n][0] - (p ? J[p][0] : 0), J[n][1] - (p ? J[p][1] : 0), J[n][2] - (p ? J[p][2] : 0)); if (p) bones[names.indexOf(p)].add(bones[i]); else this.root.add(bones[i]); this.B[n] = bones[i]; });
      this.body = new THREE.SkinnedMesh(g, M.body); this.body.castShadow = true; this.body.receiveShadow = false; this.body.frustumCulled = false; this.root.add(this.body); this.root.updateMatrixWorld(true);
      this.body.bind(new THREE.Skeleton(bones), this.body.matrixWorld); this.head = this.B.head; this.J = J;
      const rg = new THREE.Mesh(YO.rag, M.rag); rg.position.y = .06; rg.scale.set(kind === 'husk' ? 1 : 1.5, 1, kind === 'husk' ? .9 : 1.35); rg.castShadow = true; this.B.hips.add(rg);
    } else {                                     // drifter: hood, robe, empty sleeves
      this.head = new THREE.Group(); this.head.position.set(0, 1.62, .04); this.root.add(this.head); const hood = new THREE.Mesh(YO.hood, M.body); hood.castShadow = true; this.head.add(hood);
      this.robe = new THREE.Mesh(YO.robe, M.rag); this.robe.position.y = 1.50; this.robe.castShadow = true; this.root.add(this.robe);
      this.arms = [1, -1].map(s => { const a = new THREE.Group(); a.position.set(s * .15, 1.40, .02); const m = new THREE.Mesh(YO.sleeve, M.rag); m.castShadow = true; a.add(m); this.root.add(a); return a; });
    }
    const face = this.face = new THREE.Group(); face.position.set(0, .055, kind === 'drifter' ? .075 : .055); this.head.add(face); const mk = new THREE.Mesh(YO.masks[K.mask], M.mask); mk.castShadow = true; face.add(mk); if (K.mask >= 2) face.scale.setScalar(1.12);
    this.eyeM = new THREE.MeshBasicMaterial({ color: 0xffffff }); patch(this.eyeM, 'eye'); this.eyeM.onBeforeCompile = s => { Object.assign(s.uniforms, G); }; this.eyeM.customProgramCacheKey = () => 'eye';
    for (const s of [1, -1]) { const e = new THREE.Mesh(YO.eye, this.eyeM); e.position.set(s * .044, .020, .048); e.scale.set(.024, .011, .010); face.add(e); }
    if (K.boss) { this.halo = new THREE.Group(); this.halo.position.set(0, 1.62, -.26); this.root.add(this.halo); for (let i = 0; i < 7; i++) { const a = (i - 3) / 7 * Math.PI * 1.35, m = new THREE.Mesh(YO.small[i % 2], M.mask); m.position.set(Math.sin(a) * .56, Math.cos(a) * .56, 0); m.rotation.z = -a; m.scale.setScalar(.92); this.halo.add(m); } const rg = new THREE.Mesh(new THREE.TorusGeometry(.40, .010, 6, 64), stdMat({ color: 0xc89a3c, metalness: 1, roughness: .25, envMapIntensity: 2.4, emissive: 0xff5a14, emissiveIntensity: 2.6 }, 'kflat_nw')); this.halo.add(rg); }
    this.hpMax = this.hp = K.hp; this.pos = pos.clone(); this.vel = V3(); this.imp = V3(); this.yaw = 0; this.y = 0; this.vy = 0; this.phase = rnd(TAU); this.st = 'spawn'; this.t = 0; this.cool = rnd(.4, 1.6); this.stun = 0; this.froze = 0; this.burn = 0; this.twitch = 0; this.tw = [0, 0, 0]; this.lean = 0; this.sp = 0; this.dead = false; this.strafe = rnd() < .5 ? 1 : -1; this.r = K.r; this.h = 1.75 * K.s; this.slow = 0;
    scene.add(this.root); this.sync(0);
  }
  center(o = V3()) { return o.set(this.pos.x, this.y + this.h * .62, this.pos.z); }
  hand(q, o = V3()) { const b = this.B['wr' + q]; return b ? b.getWorldPosition(o) : this.center(o); }
  sync() { this.root.position.set(this.pos.x, this.y, this.pos.z); this.root.rotation.y = this.yaw; }
  leg(q, ph, amp, lift, crouch) {
    const B = this.B, L1 = .432, L2 = .434, z = Math.cos(ph) * amp, y = Math.max(0, -Math.sin(ph)) * lift, dy = -(.86 - crouch) + y, d = clamp(Math.hypot(z, dy), .2, L1 + L2 - .002);
    const kn = Math.PI - Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1)), al = Math.atan2(z, -dy) + Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
    B['hp' + q].rotation.x = -al; B['kn' + q].rotation.x = kn; B['an' + q].rotation.x = al - kn + (y > 0 ? .5 * y / lift : 0);
  }
  animate(dt, target) {
    const K = this.K, B = this.B, t = G.uTime.value + this.seed * 7, st = this.st, k = this.t; if (this.froze > 0) return;
    this.sp = damp(this.sp, Math.hypot(this.vel.x, this.vel.z), 8, dt); const run = clamp(this.sp / 3.4);
    if ((this.twitch -= dt) < 0) { this.twitch = rnd(.12, 1.4); this.tw = [rnd(-.3, .3), rnd(-.25, .25), rnd(-.55, .55)]; }
    const hd = this.head, tw = this.tw, dx = target.x - this.pos.x, dz = target.z - this.pos.z, yw = Math.atan2(dx, dz) - this.yaw, ay = clamp(Math.atan2(Math.sin(yw), Math.cos(yw)), -1, 1);
    hd.rotation.x = damp(hd.rotation.x, tw[0] - (K.boss ? -.32 : -.05) - this.lean * .5, 22, dt); hd.rotation.y = damp(hd.rotation.y, ay + tw[1], 14, dt); hd.rotation.z = damp(hd.rotation.z, tw[2] * (K.boss ? .3 : 1), 22, dt);
    // wind-up and strike curve shared by all bodies
    let up = 0, hit = 0; if (st === 'wind') up = easeOut(clamp(k / this.windT)); else if (st === 'strike') { up = 1 - clamp(k / .10); hit = clamp(k / .12) * (1 - smooth(.25, .6, k)); }
    this.u.uAgg.value = damp(this.u.uAgg.value, st === 'wind' ? 1 : 0, 9, dt); const ey = 9 + this.u.uAgg.value * 14 + (Math.random() < .02 ? 8 : 0); this.eyeM.color.copy(K.col).multiplyScalar(ey * (1 - this.u.uDis.value));
    if (this.robe) {
      this.robe.rotation.x = .10 + run * .32 - up * .2; this.arms.forEach((a, i) => { const s = i ? -1 : 1; a.rotation.x = -.55 - up * 1.9 + hit * .7 + Math.sin(t * 1.3 + i) * .12; a.rotation.z = s * (.55 + up * .35 + Math.sin(t * 1.1 + i * 2) * .1); }); this.root.rotation.z = Math.sin(t * .9) * .06; this.root.rotation.x = run * .12; return;
    }
    this.phase += dt * (this.sp / K.s) * 2.15 + dt * .15; const ph = this.phase, amp = .10 + .36 * run, cr = .06 + .05 * run + up * .10 + (this.stun > 0 ? .10 : 0) + hit * .08;
    B.hips.position.y = 1.0 - cr + Math.abs(Math.sin(ph)) * .035 * run; B.hips.rotation.y = Math.sin(ph) * .16 * run; this.leg('L', ph, amp * (.3 + .7 * run), .18 * run, cr); this.leg('R', ph + Math.PI, amp * (.3 + .7 * run), .18 * run, cr);
    this.lean = damp(this.lean, .16 + run * .30 - up * .42 + hit * .75 + (this.stun > 0 ? -.35 : 0), 14, dt); B.spine.rotation.x = this.lean * .55; B.chest.rotation.x = this.lean * .45 + Math.sin(t * 1.7) * .03; B.chest.rotation.y = -Math.sin(ph) * .2 * run + (this.side || 1) * (up * .45 - hit * .75); B.neck.rotation.x = -this.lean * .55;
    const both = K.mask >= 2; for (const [q, s] of [['L', 1], ['R', -1]]) { const me = both || (this.side || 1) === -s ? 1 : 0, sw = Math.sin(ph + (s > 0 ? Math.PI : 0)) * .42 * run; B['sh' + q].rotation.set(-.30 - run * .55 + sw - me * up * (both ? 2.35 : 1.5) + me * hit * (both ? 1.3 : 1.6), 0, s * (-.52 + run * .16 + me * up * .5 - me * hit * .25)); B['el' + q].rotation.set(-.55 - .35 * run - me * up * .7 + me * hit * .5, 0, 0); B['wr' + q].rotation.set(Math.sin(t * 5 + s) * .12 - me * up * .5 + me * hit * .8, 0, 0); }
    if (B.s2L) for (const [q, s] of [['L', 1], ['R', -1]]) { const sg = this.sign || 0; B['s2' + q].rotation.set(-.2 - sg * .75 + Math.sin(t * .9 + s) * .10, s * (-sg * 1.05), s * (.28 - sg * .25 + Math.sin(t * .7) * .08)); B['e2' + q].rotation.set(-sg * .3, s * (-sg * 1.25), s * (.55 + .2 * Math.sin(t * .8 + s) - sg * .3)); }
    if (this.halo) { this.halo.rotation.z = Math.sin(t * .4) * .08; this.halo.position.y = 1.62 - cr; this.halo.scale.setScalar(1 + .04 * Math.sin(t * 2)); }
    if (st === 'spawn') { const q = 1 - clamp(k / this.spawnT); B.spine.rotation.x += q * .9; hd.rotation.x += q * .6; B.shL.rotation.x -= q * 1.6; B.shR.rotation.x -= q * 1.6; }
  }
  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.dead = true;
    if (player.lastAttacker === this) player.lastAttacker = null;
    if (player.chaseTarget === this) { player.chaseTarget = null; player.chaseT = 0; }
    if (player.lockTarget === this) player.lockTarget = null;
    this.root.traverse(o => {
      if (o.skeleton) o.skeleton.dispose();
      if (o.geometry && !o.geometry.userData?._shared) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) if (m && !m.userData?._shared) m.dispose();
      }
    });
  }
}
/* ============================================================
   Spells: five signs, ten fusions, one realm
   ============================================================ */
const yok = [];                 // living spirits
const shots = [];               // player projectiles and standing effects
const orbs = [];                // hostile projectiles
const timers = [];
const after = (s, f) => timers.push({ t: s, f });
const player = { pos: V3(0, 0, 13), vel: V3(), imp: V3(), yaw: 0, pitch: .04, y: 0, vy: 0, hp: 100, ki: 100, realm: 0, dash: 2, dashT: 0, dashCd: 0, inv: 0, cd: 0, fcd: 0, sign: 0, prev: 3, alive: true, chain: 0, chainT: 0, stepT: 0, rooted: 0, slowT: 0, burnT: 0, burnTick: 0, amaterasuT: 0, amaterasuTick: 0, frozeT: 0, frozeImmT: 0, stunT: 0, shockT: 0, pullT: 0, timeStoppedT: 0, domainType: 'shrine', meleeStep: 0, meleeResetT: 0, zoneT: 0, bfStreak: 0, chainWinT: 0, chainDmgT: 0, chaseT: 0, chaseTarget: null, lockTarget: null, airStep: 0, airHangT: 0, guard: 100, guardOn: false, parryWinT: 0, parryCd: 0, guardBreakT: 0, subWinT: 0, subCd: 0, lastAttacker: null, cards: [], cardEcho: 0, earthArmorT: 0, earthArmorType: null, wall: { on: false, nx: 0, nz: 0, col: null, cd: 0, footT: 0, tilt: 0 } };
let mods; const freshMods = () => ({ hp: 100, hpBonus: 0, ki: 100, regen: 2.5, dash: 2, fcd: 1, dmg: 1, speed: 1, realm: 1, leech: 0, crit: .06, pyreR: 1, burn: 1, chains: 2, thunder: 1, fangs: 1, freeze: 1, blades: 1, pull: 1, pearls: 1, kiCost: 1, chargeSpd: 1, blackFlash: 0, hpRegen: 0, redPow: 1, fuseDmg: 1, fuseDur: 1, echo: 0, clashPow: 1, dashDr: 0, guardMax: 100, ironGuard: 0, earthDur: 1 });
const hasCard = id => player.cards.includes(id);
function recalcCardStats() {
  const baseHp = (pvp.active ? 350 : 100) + (mods.hpBonus || 0);
  const oldHp = mods.hp;
  mods.hp = hasCard('vow_phantom') ? Math.round(baseHp * .80) : baseHp;
  if (mods.hp < oldHp) player.hp = Math.min(player.hp, mods.hp);
  player.dash = Math.min(mods.dash, player.dash);
  player.guard = Math.min(mods.guardMax || 100, player.guard);
}
function renderBuildHud() {
  const box = el('build-hud');
  if (!box) return;
  let html = '';
  for (let i = 0; i < MAX_BUILD_SLOTS; i++) {
    const id = player.cards[i];
    const c = id ? CARD_BY_ID[id] : null;
    if (c) {
      const cat = CARD_CATS[c.cat];
      html += `<div class="bslot filled ${cat.cls}" data-slot="${i}" title="${c.name} [${cat.label}] — ${c.formula}">${c.k}<u>${i + 1}</u></div>`;
    } else {
      html += `<div class="bslot" data-slot="${i}" title="Ô thẻ trống (${i + 1}/${MAX_BUILD_SLOTS})">·<u>${i + 1}</u></div>`;
    }
  }
  box.innerHTML = html;
}
function procCard(id) {
  const idx = player.cards.indexOf(id);
  if (idx < 0) return;
  const now = performance.now();
  if (!procCard._t) procCard._t = {};
  if (now - (procCard._t[idx] || 0) < 80) return;
  procCard._t[idx] = now;
  const n = el('build-hud')?.children[idx];
  if (!n) return;
  if (n.animate) {
    n.animate([
      { transform: 'scale(1.28)', boxShadow: '0 0 18px 2px var(--cc,#e8ad4f),inset 0 0 0 1.5px #fff' },
      { transform: 'scale(1)', boxShadow: '0 3px 10px #0008' }
    ], { duration: 480, easing: 'cubic-bezier(.2,1.25,.4,1)' });
  } else {
    n.classList.remove('proc');
    requestAnimationFrame(() => n.classList.add('proc'));
  }
}
function equipCard(card, replaceIdx = -1) {
  if (!card) return;
  if (!card.slotted && card.apply) {
    card.apply(mods, player, pvp.active, recalcCardStats);
    hands.energy = Math.max(hands.energy, 1.8);
    feel.fov = Math.max(feel.fov, 3.8);
    hud.announce(card.k, card.name, 1.35, card.formula);
    return;
  }
  if (replaceIdx >= 0 && replaceIdx < player.cards.length) player.cards[replaceIdx] = card.id;
  else if (player.cards.length < MAX_BUILD_SLOTS) player.cards.push(card.id);
  else return;
  recalcCardStats();
  renderBuildHud();
  procCard(card.id);
  hands.energy = Math.max(hands.energy, 2.0);
  feel.fov = Math.max(feel.fov, 4.5);
  if (card.cat === 'vow') spawnVowSealFx(handPoint(), 1.25);
  hud.announce(card.k, card.name, 1.45, card.formula);
}

/* ---------- Sculta 3D Props (.glb preloader + native Ketsuin PBR Earth materials) ---------- */
const SCULTA_PROPS = {};
const _scultaEmissive = {
  ofuda_crimson: [0xff3b28, 1.2],
  seal_gold: [0xffc238, 1.1],
  wind_emerald: [0x38ff9e, 1.6],
  wind_silver: [0x9efce0, 0.35],
  frost_core: [0xbef6ff, 1.5],
  ice_crystal: [0x5cd8ff, 0.45],
  ice_deep: [0x2692ff, 0.35],
  vow_crimson: [0xff2858, 1.8],
  vow_gold: [0xffbe42, 0.9],
};
let _earthMats = null;
function getEarthMats() {
  if (_earthMats) return _earthMats;
  const mkProc = (key, a, b, rough, metal, rim, rimK, emisExtra = '') => stdMat(
    { color: 0xffffff, roughness: rough, metalness: metal, envMapIntensity: .82 },
    'ea_' + key,
    {
      world: 1,
      fColor: `{
        float n1 = texture2D(uNoise, wPos.xz * .38 + wPos.y * .14).r;
        float n2 = texture2D(uNoise, wPos.xy * .62 + wPos.z * .28).g;
        float cr = smoothstep(.78, .96, texture2D(uNoise, wPos.xz * .28 + wPos.y * .22).a);
        vec3 base = mix(vec3(${b}), vec3(${a}), clamp(n1 * .72 + n2 * .38, 0., 1.));
        base *= (1. - cr * .42) * (.76 + .24 * smoothstep(-.2, 2.2, wPos.y));
        diffuseColor.rgb = base;
      }`,
      fRough: `roughnessFactor = clamp(${rough.toFixed(2)} + (texture2D(uNoise, wPos.xz * .7 + wPos.y * .4).g - .5) * .20, .08, .98);`,
      fNormal: `{
        vec3 q = vec3(texture2D(uNoise, wPos.xy * .45).g, texture2D(uNoise, wPos.zy * .45).g, texture2D(uNoise, wPos.xz * .45).g) - .5;
        normal = normalize(normal + q * .26);
      }`,
      fEmis: `{
        float fr = pow(1. - abs(dot(normal, normalize(vViewPosition))), 2.6);
        totalEmissiveRadiance += vec3(${rim}) * fr * ${rimK.toFixed(2)};
        ${emisExtra}
      }`,
    }
  );
  _earthMats = {
    earth_basalt:     mkProc('basalt',  '.23,.20,.18', '.09,.085,.08', .88, .05, '.55,.40,.24', .22),
    earth_dark:       mkProc('dark',    '.13,.12,.11', '.05,.048,.048', .92, .06, '.45,.34,.20', .18),
    earth_trim:       mkProc('trim',    '.31,.26,.21', '.15,.13,.11', .82, .08, '.70,.50,.28', .28),
    earth_chakra:     stdMat({ color: 0xd87b1e, roughness: .28, metalness: .15, emissive: 0xff8c1a, emissiveIntensity: 1.45 }, 'ea_chakra', {
      world: 1, fEmis: `{ totalEmissiveRadiance *= .82 + .26 * sin(uTime * 4.5 + wPos.y * 2.5); }`
    }),
    volcano_basalt:   mkProc('vbas',    '.10,.085,.08', '.035,.03,.03', .90, .06, '1.0,.30,.06', .42,
      `float crk = smoothstep(.84, .97, texture2D(uNoise, wPos.xz * .55 + wPos.y * .45).a); totalEmissiveRadiance += vec3(1.1,.24,.03) * crk * (.7 + .3 * sin(uTime * 5.));`),
    volcano_magma:    stdMat({ color: 0x3b0b02, roughness: .22, metalness: .05 }, 'ea_magma', {
      world: 1, fEmis: `{
        float f = texture2D(uNoise, wPos.xz * .75 - vec2(0., uTime * .48)).r * .65 + texture2D(uNoise, wPos.xy * 1.1 + vec2(uTime * .22, -uTime * .35)).g * .35;
        vec3 col = mix(vec3(1.15,.18,.02), vec3(2.45,1.05,.16), smoothstep(.22, .82, f));
        totalEmissiveRadiance += col;
      }`
    }),
    iron_sand_metal:  mkProc('ironm',   '.11,.12,.16', '.04,.045,.06', .24, .92, '.36,.62,1.0', .55),
    iron_sand_edge:   stdMat({ color: 0x3868ff, roughness: .18, metalness: .4, emissive: 0x4a82ff, emissiveIntensity: 1.9 }, 'ea_irone', { world: 1 }),
    diamond_obsidian: mkProc('dobs',    '.12,.16,.22', '.05,.07,.10', .32, .64, '.48,.86,1.0', .55),
    diamond_ice:      mkProc('dice',    '.46,.84,1.0', '.16,.44,.64', .14, .22, '.76,.96,1.0', .95),
    rasho_iron:       mkProc('riron',   '.10,.095,.11', '.04,.038,.045', .38, .80, '.55,.22,.20', .28),
    rasho_crimson:    mkProc('rcrim',   '.24,.048,.044', '.09,.018,.018', .52, .26, '.88,.16,.12', .36),
    rasho_brass:      mkProc('rbrass',  '.56,.40,.16', '.26,.18,.07', .30, .88, '.95,.68,.24', .40),
    rasho_glow:       stdMat({ color: 0xff260c, roughness: .2, metalness: .1, emissive: 0xff280c, emissiveIntensity: 2.3 }, 'ea_rglow', {
      world: 1, fEmis: `{ totalEmissiveRadiance *= .85 + .22 * sin(uTime * 7.5); }`
    }),
    sand_stone:       mkProc('sand',    '.46,.37,.25', '.24,.19,.12', .90, .04, '.72,.58,.36', .24,
      `float band = .5 + .5 * sin(wPos.y * 13. + texture2D(uNoise, wPos.xz * .6).r * 3.5); diffuseColor.rgb *= .86 + .20 * band;`),
    sand_ribbon:      mkProc('sandr',   '.60,.49,.33', '.34,.27,.18', .84, .05, '.86,.70,.42', .34),
    chibaku_core:     stdMat({ color: 0x020203, roughness: .08, metalness: .95 }, 'ea_ccore', {
      world: 1, fEmis: `{ float fr = pow(1. - abs(dot(normal, normalize(vViewPosition))), 3.2); totalEmissiveRadiance += vec3(.88,.92,1.) * fr * 1.05; }`
    }),
    chibaku_rock:     mkProc('crock',   '.32,.25,.19', '.14,.11,.08', .92, .04, '.55,.44,.32', .16),
    chibaku_crust:    mkProc('ccrust',  '.48,.39,.29', '.22,.18,.13', .88, .04, '.65,.52,.36', .18),
    chibaku_glow:     stdMat({ color: 0x261d15, roughness: .95, metalness: .02 }, 'ea_cglow', { world: 1 }),
  };
  for (const k in _earthMats) _earthMats[k].userData._shared = true;
  return _earthMats;
}
{
  const sl = new GLTFLoader();
  const keys = [
    'sub_log', 'wind_shuriken', 'frost_crystal', 'vow_talisman',
    'earth_wall', 'rashomon_gate', 'chibaku_core',
    'volcano_vent', 'magma_bomb', 'iron_sand_wing', 'diamond_aegis', 'sand_sphere'
  ];
  for (const key of keys) {
    sl.load(`./models/${key}.glb`, gltf => {
      const root = gltf.scene;
      const emats = getEarthMats();
      root.traverse(c => {
        if (!c.isMesh) return;
        if (c.geometry) c.geometry.userData._shared = true;
        if (!c.material) return;
        c.castShadow = false; c.receiveShadow = false;
        const mName = c.material.name;
        if (emats[mName]) {
          c.material.dispose?.();
          c.material = emats[mName];
          return;
        }
        c.material.userData._shared = true;
        const em = _scultaEmissive[mName];
        if (em) {
          c.material.emissive = new THREE.Color(em[0]);
          c.material.emissiveIntensity = em[1];
        }
      });
      SCULTA_PROPS[key] = root;
    }, undefined, err => { console.warn(`Sculta prop ${key}.glb không tải được:`, err); });
  }
}
function cloneScultaProp(key, cloneMats = false) {
  const src = SCULTA_PROPS[key];
  if (!src) return null;
  const g = src.clone(true);
  if (cloneMats) {
    g.traverse(c => {
      if (c.isMesh && c.material) {
        c.material = c.material.clone();
        c.material.userData = { ...c.material.userData, _shared: false };
      }
    });
  }
  return g;
}
function disposeScultaClone(g, ownsMats = false) {
  if (!g) return;
  g.traverse(c => {
    if (!c.isMesh) return;
    if (c.geometry && !c.geometry.userData?._shared) c.geometry.dispose();
    if (ownsMats && c.material && !c.material.userData?._shared) c.material.dispose();
  });
}
let _lastVowFxT = 0;
function spawnVowSealFx(origin, sc = 1.0) {
  const now = G.uReal.value;
  if (now - _lastVowFxT < .65) return;
  _lastVowFxT = now;
  const m = cloneScultaProp('vow_talisman', true);
  if (!m) return;
  m.position.copy(origin);
  m.scale.setScalar(.15 * sc);
  m.lookAt(camera.position);
  fx.add(m, .65, (k, dt) => {
    const s = (.25 + .95 * easeOut(clamp(k * 2.6))) * sc;
    m.scale.setScalar(s);
    m.rotation.z += dt * 7.5;
    m.position.y += dt * .45;
    const op = 1 - smooth(.55, 1, k);
    m.traverse(c => { if (c.isMesh && c.material) { c.material.transparent = true; c.material.opacity = op; } });
  }, () => disposeScultaClone(m, true));
}
function spawnFrostCrystalWall(q) {
  const m = cloneScultaProp('frost_crystal', true);
  if (!m) return null;
  m.position.set(q.x, -1.6, q.z);
  m.rotation.y = rnd(TAU);
  m.scale.setScalar(1.05);
  scene.add(m);
  return m;
}
const FW = V3(), RT = V3(), HANDP = V3();
const realm = { on: false, t: 0, type: 'hands', shrine: false, slashT: 0, dmgT: 0 }, still = { t: 0 }, charge = { on: false, sign: -1, t: 0, max: 1.35, announced: false };
const fcharge = { on: false, key: null, t: 0, max: 1.65, voicePlayed: false, phase: 0, stopVoice: null };
const CHARGEABLE_FUSES = new Set(['0-7', '5-6', '6-7']);
let purpleHand = null, fugaHand = null, chidoriHand = null, rasenHand = null, amaterasuHand = null, shrineObj = null, voidObj = null;

function handPoint(o = V3()) { return o.copy(camera.position).addScaledVector(FW, .95).addScaledVector(RT, .10).add(_v1.set(0, -.20, 0)); }
function clampArena(p, r = ARENA) { const d = Math.hypot(p.x, p.z); if (d > r) { p.x *= r / d; p.z *= r / d; } return p; }
function resolveColliders(p, r, y = 0) {
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const c of colliders) {
      if (c.h > 0 && y >= c.h - .15) continue;
      if (c.box) {
        const dx0 = p.x - c.x, dz0 = p.z - c.z;
        const ry = c.ry || 0;
        const cs = ry ? Math.cos(ry) : 1, sn = ry ? Math.sin(ry) : 0;
        // World -> local box coordinates (inverse of rotationY(ry))
        const dx = dx0 * cs - dz0 * sn, dz = dx0 * sn + dz0 * cs;
        const cx = clamp(dx, -c.hx, c.hx), cz = clamp(dz, -c.hz, c.hz);
        const ox = dx - cx, oz = dz - cz;
        const d = Math.hypot(ox, oz);
        if (d < r) {
          let lx = dx, lz = dz;
          if (d > 1e-4) {
            lx = cx + (ox / d) * r;
            lz = cz + (oz / d) * r;
          } else {
            const px = c.hx - Math.abs(dx), pz = c.hz - Math.abs(dz);
            if (px < pz) lx = dx >= 0 ? c.hx + r : -c.hx - r;
            else lz = dz >= 0 ? c.hz + r : -c.hz - r;
          }
          // Local -> world coordinates (rotationY(ry))
          p.x = c.x + lx * cs + lz * sn;
          p.z = c.z - lx * sn + lz * cs;
          moved = true;
        }
      } else {
        const x = p.x - c.x, z = p.z - c.z, d = Math.hypot(x, z), m = c.r + r;
        if (d < m && d > .001) { p.x = c.x + x / d * m; p.z = c.z + z / d * m; moved = true; }
      }
    }
    if (!moved) break;
  }
}
function getFloorY(p, curY) {
  let fy = 0;
  for (const c of colliders) {
    if (!(c.h > 0) || curY < c.h - 1.15) continue;
    if (c.box) {
      const dx0 = p.x - c.x, dz0 = p.z - c.z;
      const ry = c.ry || 0;
      const cs = ry ? Math.cos(ry) : 1, sn = ry ? Math.sin(ry) : 0;
      const dx = dx0 * cs - dz0 * sn, dz = dx0 * sn + dz0 * cs;
      if (Math.abs(dx) <= c.hx + .38 && Math.abs(dz) <= c.hz + .38 && c.h > fy) fy = c.h;
    } else if (c.r >= 1.5) {
      if (Math.hypot(p.x - c.x, p.z - c.z) <= c.r + .38 && c.h > fy) fy = c.h;
    }
  }
  return fy;
}
function findWallSurface(p, y, attachDist = .85) {
  let best = null, bd = attachDist;
  const wallGap = .46;
  for (const c of colliders) {
    const isWall = (c.box && (c.h || 0) >= 2.2) || (!c.box && c.r >= 1.5 && (c.h || 0) >= 2.2);
    if (!isWall || y >= c.h - .25) continue;
    if (c.box) {
      const dx0 = p.x - c.x, dz0 = p.z - c.z;
      const ry = c.ry || 0;
      const cs = ry ? Math.cos(ry) : 1, sn = ry ? Math.sin(ry) : 0;
      const dx = dx0 * cs - dz0 * sn, dz = dx0 * sn + dz0 * cs;
      const cx = clamp(dx, -c.hx, c.hx), cz = clamp(dz, -c.hz, c.hz);
      const ox = dx - cx, oz = dz - cz;
      const d = Math.hypot(ox, oz);
      if (d <= bd) {
        let lnx = 0, lnz = 0;
        if (d > 1e-4) { lnx = ox / d; lnz = oz / d; }
        else {
          const px = c.hx - Math.abs(dx), pz = c.hz - Math.abs(dz);
          if (px < pz) lnx = dx >= 0 ? 1 : -1;
          else lnz = dz >= 0 ? 1 : -1;
        }
        const nx = lnx * cs + lnz * sn, nz = -lnx * sn + lnz * cs;
        const lsx = cx + lnx * wallGap, lsz = cz + lnz * wallGap;
        bd = d;
        best = { col: c, nx, nz, sx: c.x + lsx * cs + lsz * sn, sz: c.z - lsx * sn + lsz * cs, d };
      }
    } else {
      const dx = p.x - c.x, dz = p.z - c.z, dist = Math.hypot(dx, dz);
      const d = dist - c.r;
      if (d <= bd && dist > .1) {
        const nx = dx / dist, nz = dz / dist;
        bd = d;
        best = { col: c, nx, nz, sx: c.x + nx * (c.r + wallGap), sz: c.z + nz * (c.r + wallGap), d };
      }
    }
  }
  return best;
}
const _wQ = new THREE.Quaternion(), _wQ2 = new THREE.Quaternion(), _wM = new THREE.Matrix4();
const _wX = V3(), _wY = V3(), _wZ = V3(), _wE = new THREE.Euler(0, 0, 0, 'YXZ'), _wId = new THREE.Quaternion();
function wallFrameQuat(nx, nz, out = _wQ) {
  _wX.set(nz, 0, -nx);
  _wY.set(nx, 0, nz);
  _wZ.set(0, -1, 0);
  return out.setFromRotationMatrix(_wM.makeBasis(_wX, _wY, _wZ));
}
function detachWall(cd = .28) {
  if (!player.wall) return;
  player.wall.on = false;
  player.wall.col = null;
  player.wall.cd = Math.max(player.wall.cd || 0, cd);
}
function spawnWallChakraFx(p, y, nx, nz, big = false) {
  const wp = V3(p.x - nx * .35, Math.max(.2, y + .2), p.z - nz * .35);
  burst(big ? 12 : 5, wp, { t: P_SPARK, a: COL.ice, ka: big ? 6 : 4, b: COL.gold, kb: 2, s0: .025, s1: big ? .06 : .04, e: .01, v0: big ? 2.5 : 1, v1: big ? 7.5 : 3.5, st: .28, l0: .12, l1: big ? .34 : .22 });
}
function aim(max = 46, assist = .10) {        // what the reticle rests on: a spirit, the ground, or open air
  let best = null, bs = 1e9; const o = camera.position;
  for (const e of yok) { if (e.dead || (e.isPvp && e.isAlly)) continue; e.center(_p); _p.sub(o); const d = _p.length(); if (d > max) continue; const a = Math.acos(clamp(_p.dot(FW) / d, -1, 1)), lim = Math.atan(e.r * 1.25 / d) + assist * (isTouch ? 1.7 : 1); if (a < lim) { const s = a * 9 + d * .03; if (s < bs) { bs = s; best = e; } } }
  if (best) { const p = best.center(); return { e: best, p, d: p.distanceTo(o) }; }
  let d = max; if (FW.y < -.01) d = Math.min(d, (o.y - .05) / -FW.y); return { e: null, p: o.clone().addScaledVector(FW, d), d };
}
const ground = (p, r = ARENA + 3) => clampArena(V3(p.x, 0, p.z), r);
const near = (p, r) => yok.filter(e => !e.dead && Math.hypot(e.pos.x - p.x, e.pos.z - p.z) < r + e.r && Math.abs(e.y + e.h * .5 - p.y) < r + e.h * .6);
const falloff = p => clamp(1 - camera.position.distanceTo(p) / 34);

/* ---------- damage ---------- */
function hurt(e, dmg, o = {}) {
  if (e.dead || e.st === 'spawn' && e.t < .3) return;
  if (e.isPvp) {
    if (!pvp.active || !pvp.roundLive || e.dead || e.isAlly) return;
    const now = G.uReal.value;
    if (o.quiet && !o.melee && now - (e.pvpTickT || 0) < (o.fuse ? .32 : .24)) return;
    if (o.quiet && !o.melee) e.pvpTickT = now;
    let raw = dmg * mods.dmg * (o.fuse ? mods.fuseDmg : 1) * (!o.melee && player.chainDmgT > 0 ? 1.25 : 1);
    if (!o.melee && player.chainDmgT > 0 && hasCard('vow_cqc')) o = { ...o, guardDmg: Math.max(36, (o.guardDmg || 20) * 2) };
    if (o.sign === 0 && hasCard('fire_detonate') && !o.detonate) e._fireMark = G.uReal.value + 5.0;
    if (o.melee && hasCard('fire_detonate') && (e._fireMark || 0) > G.uReal.value) {
      e._fireMark = 0; procCard('fire_detonate');
      const fc = e.center(); fireBlast(fc, 3.6);
      blast(fc, 3.6, 34, { sign: 0, knock: 8, lift: 5.5, burn: 2.5, stun: .38, col: COL.fire, detonate: true });
      player.chainWinT = Math.max(player.chainWinT, 1.35);
    }
    if (!o.melee && !o.quiet && !e.dead) { player.chaseTarget = e; player.chaseT = Math.max(player.chaseT, 1.25); }
    let big = !!o.blackFlash;
    if (!o.melee && Math.random() < mods.crit) {
      big = true;
      raw *= mods.blackFlash > 0 ? 1.35 : 1.28;
      if (mods.blackFlash > 0) {
        player.ki = Math.min(mods.ki, player.ki + 10);
        player.realm = Math.min(100, player.realm + 4 * mods.realm);
        const bc = e.center();
        burst(10, bc, { t: P_SPARK, a: COL.blood, ka: 9, b: COL.ink, kb: 1, s0: .05, s1: .11, e: .01, v0: 4, v1: 12, st: .45, l0: .2, l1: .45 });
      }
    }
    if (e.froze > 0 && o.sign !== 2) { raw *= 1.30; e.froze = 0; big = true; }
    let scaled = pvp.scaleDmg(raw, o);
    if (scaled < 1) return;
    e.u.uHit.value = 1;
    player.realm = Math.min(100, player.realm + scaled * .12 * mods.realm * (realm.on ? 0 : 1));
    if (!o.quiet) { const c = e.center(); burst(big ? 10 : 5, c, { t: P_SPARK, a: o.col || COL.white, ka: 6, b: o.col || COL.fire, kb: 1, s0: .04, s1: .09, e: .01, v0: 3, v1: 10, st: .35, l0: .18, l1: .4 }); sfx.hit(c, big); }
    hud.hit(big);
    pvp.sendHit(scaled, o, e.pvpSlot);
    return;
  }
  if (pvp.active && e.pvpNpcId) {
    let raw = dmg * mods.dmg * (o.fuse ? mods.fuseDmg : 1) * (!o.melee && player.chainDmgT > 0 ? 1.25 : 1);
    if (!o.melee && player.chainDmgT > 0 && hasCard('vow_cqc')) o = { ...o, guardDmg: Math.max(36, (o.guardDmg || 20) * 2) };
    if (o.sign === 0 && hasCard('fire_detonate') && !o.detonate) e._fireMark = G.uReal.value + 5.0;
    if (o.melee && hasCard('fire_detonate') && (e._fireMark || 0) > G.uReal.value) {
      e._fireMark = 0; procCard('fire_detonate');
      const fc = e.center(); fireBlast(fc, 3.6);
      blast(fc, 3.6, 34, { sign: 0, knock: 8, lift: 5.5, burn: 2.5, stun: .38, col: COL.fire, detonate: true });
      player.chainWinT = Math.max(player.chainWinT, 1.35);
    }
    if (!o.melee && !o.quiet && !e.dead) { player.chaseTarget = e; player.chaseT = Math.max(player.chaseT, 1.25); }
    let big = !!o.blackFlash;
    if (!o.melee && Math.random() < mods.crit) { big = true; raw *= mods.blackFlash > 0 ? 1.65 : 1.5; }
    if (e.froze > 0 && o.sign !== 2) { raw *= 1.5; shatter(e); big = true; }
    if (!pvp.isHost) {
      e.u.uHit.value = 1; if (o.col) e.u.uHitC.value.copy(o.col);
      player.realm = Math.min(100, player.realm + raw * .035 * mods.realm * (realm.on ? 0 : 1));
      if (!o.quiet) { const c = e.center(); burst(big ? 10 : 5, c, { t: P_INK, a: COL.ink, ka: 1, b: COL.ink, kb: 1, add: 0, s0: .12, s1: .32, e: .48, v0: 1, v1: 5, g: 9, l0: .32, l1: .75, r: e.r * .5 }); sfx.hit(c, big); }
      hud.hit(big);
      pvp.send({ t: 'npcDmg', id: e.pvpNpcId, d: Math.round(raw * 10) / 10, st: o.stun || 0, fr: o.freeze || 0, bn: o.burn || 0 });
      return;
    }
    if (e.pvpBoss && pvp.bossNerfMult > 1) raw *= pvp.bossNerfMult;
    else if (e.pvpBoss && raw > 650) raw = 650;
    pvp.onNpcDamaged(e, raw, 'host');
    e.hp -= raw; e.u.uHit.value = 1; if (o.col) e.u.uHitC.value.copy(o.col);
    player.realm = Math.min(100, player.realm + raw * .035 * mods.realm * (realm.on ? 0 : 1));
    if (o.stun && !e.pvpBoss) e.stun = Math.max(e.stun, o.stun * (e.K.boss ? .1 : .45));
    if (o.burn) e.burn = Math.max(e.burn, o.burn * mods.burn);
    if (o.freeze) { if (e.K.boss) e.slow = Math.max(e.slow, 1.4); else { e.froze = Math.max(e.froze, o.freeze * .65); e.u.uIce.value = 1; } }
    if (!o.quiet) { const c = e.center(); burst(big ? 10 : 5, c, { t: P_INK, a: COL.ink, ka: 1, b: COL.ink, kb: 1, add: 0, s0: .12, s1: .32, e: .48, v0: 1, v1: 5, g: 9, l0: .32, l1: .75, r: e.r * .5 }); sfx.hit(c, big); }
    hud.hit(big || e.hp <= 0);
    if (e.hp <= 0) { e.pvpKiller = 'host'; kill(e, o); }
    return;
  }
  dmg *= mods.dmg * (!o.melee && player.chainDmgT > 0 ? 1.25 : 1); if (o.fuse) dmg *= mods.fuseDmg;
  if (o.sign === 0 && hasCard('fire_detonate') && !o.detonate) e._fireMark = G.uReal.value + 5.0;
  if (o.melee && hasCard('fire_detonate') && (e._fireMark || 0) > G.uReal.value) {
    e._fireMark = 0; procCard('fire_detonate');
    const fc = e.center(); fireBlast(fc, 3.6);
    blast(fc, 3.6, 34, { sign: 0, knock: 8, lift: 5.5, burn: 2.5, stun: .38, col: COL.fire, detonate: true });
    player.chainWinT = Math.max(player.chainWinT, 1.35);
  }
  if (!o.melee && !o.quiet && !e.dead) { player.chaseTarget = e; player.chaseT = 1.25; }
  let big = !!o.blackFlash;
  if (!o.melee && Math.random() < mods.crit) {
    big = true;
    if (mods.blackFlash > 0) {
      dmg *= 2 + mods.blackFlash * .5;
      player.ki = Math.min(mods.ki, player.ki + 18 * mods.blackFlash);
      player.realm = Math.min(100, player.realm + 7 * mods.blackFlash);
      const bc = e.center();
      burst(14, bc, { t: P_SPARK, a: COL.blood, ka: 9, b: COL.ink, kb: 1, s0: .05, s1: .12, e: .01, v0: 4, v1: 14, st: .5, l0: .22, l1: .5 });
      burst(8, bc, { t: P_INK, a: COL.ink, ka: 1, b: COL.blood, kb: 2, add: 0, s0: .22, s1: .45, e: .6, v0: 2, v1: 8, l0: .25, l1: .55 });
      impactFrame(bc, COL.blood, .05); shake(.22);
    } else dmg *= 2;
  }
  if (e.froze > 0 && o.sign !== 2) { dmg *= 2.4; shatter(e); big = true; }
  if (realm.on && realm.type === 'void' && !o.voidFin) { dmg *= 1.6; e.voidBank = (e.voidBank || 0) + dmg * .5; }
  if (still.t > 0 && !o.bank) { e.bank = (e.bank || 0) + dmg * 1.3; e.u.uHit.value = .8; hud.hit(false); return; }
  e.hp -= dmg; e.u.uHit.value = 1; if (o.col) e.u.uHitC.value.copy(o.col); player.realm = Math.min(100, player.realm + dmg * .042 * mods.realm * (realm.on ? 0 : 1));
  const m = 1 / e.K.mass; if (o.dir) { e.imp.x += o.dir.x * (o.knock || 0) * m; e.imp.z += o.dir.z * (o.knock || 0) * m; } if (o.lift) e.vy = Math.max(e.vy, o.lift * Math.min(1, m * 1.4)), e.air = true;
  if (o.stun) { e.stun = Math.max(e.stun, o.stun * (e.K.boss ? .12 : e.kind === 'brute' ? .45 : 1)); if (!e.K.boss && e.st === 'wind') { e.st = 'chase'; e.cool = .5; } }
  if (o.burn) e.burn = Math.max(e.burn, o.burn * mods.burn); if (o.amaterasu) e.amaterasu = true; if (o.slow) e.slow = Math.max(e.slow, o.slow); if (o.freeze) { if (e.K.boss) e.slow = Math.max(e.slow, 1.6); else { e.froze = Math.max(e.froze, o.freeze * mods.freeze * (e.kind === 'brute' ? .55 : 1)); e.u.uIce.value = 1; } }
  if (!o.quiet) { const c = e.center(); burst(big ? 12 : 5, c, { t: P_INK, a: COL.ink, ka: 1, b: COL.ink, kb: 1, add: 0, s0: .12, s1: .34, e: .5, v0: 1, v1: 5, g: 9, l0: .35, l1: .8, r: e.r * .5 }); sfx.hit(c, big); }
  hud.hit(big || e.hp <= 0); if (e.hp <= 0) kill(e, o);
}
function shatter(e) { const c = e.center(); e.froze = 0; e.u.uIce.value = 0; debris.add(e.kind === 'brute' ? 16 : 9, c, 6, 6, .20 * e.K.s, C(.36, .62, .74)); burst(14, c, { t: P_SHARD, a: COL.ice, ka: 1.6, b: COL.ice, kb: .6, add: .6, s0: .06, s1: .16, e: .05, v0: 2, v1: 8, g: 10, l0: .4, l1: .9 }); burst(6, c, { t: P_SMOKE, a: COL.steam, ka: .5, b: COL.steam, kb: .2, add: .2, s0: .6, s1: 1, e: 2, v0: .4, v1: 1.6, l0: .5, l1: 1 }); sfx.shatter(c); if (mods.leech) heal(mods.leech); }
function kill(e, o = {}) {
  e.dead = true; e.st = 'dead'; e.t = 0; const c = e.center(), s = e.K.s; e.u.uDc.value.copy(o.col || COL.fire).multiplyScalar(1);
  const localKill = !pvp.active || !e.pvpNpcId || (pvp.isHost && (e.pvpKiller == null || e.pvpKiller === 'host' || e.pvpKiller === pvp.mySlot));
  if (localKill) { player.realm = Math.min(100, player.realm + (realm.on ? 0 : 3.2 * e.K.score * mods.realm)); player.chain++; player.chainT = 4; game.kills++; if (mods.leech) heal(Math.max(4, Math.round(mods.leech * .7))); }
  else if (pvp.active && pvp.isHost && e.pvpNpcId && typeof e.pvpKiller === 'number') { const kp = pvp.slots[e.pvpKiller]?.pid; if (kp && kp !== 'host') pvp.send({ t: 'npcKillBonus', score: e.K.score || 1 }, kp); }
  burst(16 * s | 0, c, { t: P_INK, a: COL.ink, ka: 1, b: COL.ink, kb: 1, add: 0, s0: .2 * s, s1: .6 * s, e: .7 * s, v0: 1.5, v1: 7, g: 11, l0: .5, l1: 1.1, r: .3 * s }); burst(22 * s | 0, c, { t: P_GLOW, a: o.col || COL.fire, ka: 6, b: COL.deep, kb: 1, s0: .04, s1: .10, e: .01, v0: .4, v1: 3.4, g: -1.6, turb: .7, l0: .8, l1: 2, r: .6 * s });
  for (let i = 0; i < 12 * s; i++) PT.add(c.x + rnd(-.4, .4) * s, rnd(.2, 1.8) * s, c.z + rnd(-.4, .4) * s, rnd(-.4, .4), rnd(.5, 1.8), rnd(-.4, .4), rnd(.9, 1.9), .10, .5, P_SMOKE, COL.ash, 1, COL.ash, 1, 0, { turb: .5, g: -.6 });
  decals.add(D_SCORCH, e.pos.x, e.pos.z, 1.3 * s, 7, COL.void, 0); sfx.kill(c, s); flashLight(c, o.col || COL.fire, 24 * s, .35);
  if (e.amaterasu) {
    const ap = ground(e.pos); let at = .25;
    decals.add(D_SCORCH, ap.x, ap.z, 4.6, 3.2, COL.amaterasuEdge);
    fx.add(new THREE.Group(), 3.0, (k, dt) => {
      if (Math.random() < .8) {
        PT.add(ap.x + rnd(-1.6, 1.6), rnd(.08, .5), ap.z + rnd(-1.6, 1.6), rnd(-.4, .4), rnd(1.8, 3.8), rnd(-.4, .4), rnd(.35, .65), .65, .18, P_INK, COL.ink, 1, COL.ink, 1, 0);
        if (Math.random() < .45) PT.add(ap.x + rnd(-1.5, 1.5), rnd(.1, .45), ap.z + rnd(-1.5, 1.5), rnd(-.4, .4), rnd(1.6, 3.4), rnd(-.4, .4), rnd(.25, .48), .45, .12, P_FLAME, COL.amaterasuEdge, 2.2, COL.ink, .6, .7);
      }
      if ((at -= dt) <= 0) {
        at = .32;
        for (const n of near(ap, 3.0)) hurt(n, 16, { fuse: true, amaterasu: true, col: COL.amaterasuEdge, quiet: true });
      }
    });
  }
  if (pvp.active && e.pvpNpcId) {
    if (pvp.isHost) pvp.onNpcKilled(e, e.pvpKiller || 'host');
    if (e.K.boss) { game.boss = null; el('bossbar').classList.remove('on'); }
    return;
  }
  if (e.K.boss) { bossDown(e); } else if (e.kind === 'brute') { shake(.35); hitStop(.07); } else hitStop(.028);
}
const heal = n => { player.hp = Math.min(mods.hp, player.hp + n); };
function blast(p, r, dmg, o = {}) { const L = near(p, r); for (const e of L) { const dx = e.pos.x - p.x, dz = e.pos.z - p.z, d = Math.hypot(dx, dz) || 1; hurt(e, dmg * (1 - .45 * clamp(d / r)), { ...o, dir: V3(dx / d, 0, dz / d) }); } return L.length; }

/* ---------- shared looks ---------- */
function fireBlast(p, r, o = {}) {
  const k = r / 3.4, q = V3(p.x, Math.max(.25, p.y), p.z);
  burst(26 * k | 0, q, { t: P_FLAME, a: COL.hot, ka: 4.2, b: COL.ember, kb: .7, add: .85, s0: .8 * k, s1: 1.7 * k, e: 2.7 * k, v0: 1.4 * k, v1: 6.5 * k, drag: 3.4, g: -2.4, l0: .32, l1: .72, r: .3 * k, up: 1, lift: .1 });
  burst(13 * k | 0, q, { t: P_SMOKE, a: C(.16, .055, .025), ka: 1, b: COL.smoke, kb: .8, add: 0, s0: .9 * k, s1: 1.6 * k, e: 3.7 * k, v0: .8 * k, v1: 3.4 * k, drag: 2, g: -1.5, l0: 1, l1: 2.1, up: 1, lift: .3 });
  burst(34 * k | 0, q, { t: P_SPARK, a: COL.hot, ka: 9, b: COL.ember, kb: 2, s0: .035, s1: .075, e: .01, v0: 5 * k, v1: 17 * k, drag: 1.4, g: 13, st: .55, l0: .4, l1: 1.2, up: 1, lift: .15 });
  burst(12, q, { t: P_GLOW, a: COL.fire, ka: 5, b: COL.ember, kb: 1, s0: .05, s1: .1, e: .02, v0: 1, v1: 4, g: -2, turb: 1.2, l0: 1.2, l1: 2.6 }); PT.add(q.x, q.y + .3, q.z, 0, 0, 0, .16, 3.4 * k, 5.4 * k, P_GLOW, COL.hot, 5, COL.fire, 0, 1);
  if (p.y < 1.8 * k) { decals.add(D_SCORCH, p.x, p.z, r * 1.7, 9, COL.fire); decals.add(D_SHOCK, p.x, p.z, r * 2.3, .5, COL.fire, 3.2); debris.add(5 * k | 0, q, 5 * k, 6 * k, .15 * k, C(.09, .09, .095)); }
  flashLight(q.clone().setY(q.y + .8), C(1, .48, .16), 150 * k, .55); warp(q, .3, r * 1.7, 1.1 * k, .42); shake((.26 + .2 * k) * falloff(p)); sfx.boom(p, k);
}
function voidBlast(p, r, col = COL.void, hot = COL.voidHot) {
  const m = mesh('sph', fx.mat('shell'), p); m.material.uniforms.uCol.value.copy(col); fx.add(m, .4, k => { m.scale.setScalar(r * (.2 + .9 * easeOut(k))); m.material.uniforms.uK.value = 4.5 * (1 - k) ** 1.5; });
  burst(34, p, { t: P_SPARK, a: hot, ka: 8, b: col, kb: 1.5, s0: .05, s1: .11, e: .01, v0: 6, v1: 17, drag: 3, st: .5, l0: .3, l1: .8 }); burst(16, p, { t: P_INK, a: COL.ink, ka: 1, b: COL.ink, kb: 1, add: 0, s0: .4, s1: 1, e: 1.6, v0: 2, v1: 8, drag: 2.5, l0: .4, l1: .8 }); PT.add(p.x, p.y, p.z, 0, 0, 0, .2, r, r * 2, P_GLOW, hot, 4, col, 0, 1);
  decals.add(D_SHOCK, p.x, p.z, r * 2.4, .5, col, 3.4); decals.add(D_CRACK, p.x, p.z, r * 1.7, 6, col, Math.random()); flashLight(p, col, 150, .5); warp(p, .2, r * 1.9, 1.5, .45); shake(.45 * falloff(p)); sfx.implode(p);
}
function redBlast(p, r, push = 20, dmg = 58, o = {}) {
  const m = mesh('sph', fx.mat('shell'), p); m.material.uniforms.uCol.value.copy(COL.red); m.material.uniforms.uPow.value = 2.0; fx.add(m, .38, k => { m.scale.setScalar(r * (.22 + .95 * easeOut(k))); m.material.uniforms.uK.value = 5.2 * (1 - k) ** 1.4; });
  burst(36, p, { t: P_SPARK, a: COL.redHot, ka: 9, b: COL.red, kb: 2, s0: .05, s1: .12, e: .01, v0: 7, v1: 21, drag: 2.2, st: .55, l0: .28, l1: .78 });
  PT.add(p.x, p.y, p.z, 0, 0, 0, .22, r * 1.1, r * 2.3, P_GLOW, COL.redHot, 5, COL.red, 0, 1);
  decals.add(D_SHOCK, p.x, p.z, r * 2.6, .48, COL.red, 3.6); decals.add(D_CRACK, p.x, p.z, r * 1.5, 6, COL.red, Math.random());
  flashLight(p, COL.red, 190, .45); warp(p, .25, r * 2.1, 1.5, .42); shake(.48 * falloff(p)); sfx.boom(p, Math.min(2, r / 3.5));
  for (const orb of orbs) { const d = orb.p.distanceTo(p); if (d < r) { if (d < r * .65) orb.dead = true; else { orb.back = true; orb.v.copy(orb.p).sub(p).normalize().multiplyScalar(28); orb.life = 2; } } }
  const L = near(p, r);
  for (const e of L) {
    const dx = e.pos.x - p.x, dz = e.pos.z - p.z, d = Math.hypot(dx, dz) || 1;
    hurt(e, dmg * (1 - .38 * clamp(d / r)), { sign: 7, fuse: o.fuse, knock: push * (1 - .25 * clamp(d / r)), lift: o.lift ?? 4.5, stun: o.stun ?? .6, col: COL.red, dir: V3(dx / d, 0, dz / d) });
  }
  return L.length;
}
function iceBurst(p, n, R, h0, h1, life = 2.4, delay = 0) { for (let i = 0; i < n; i++) { const a = rnd(TAU), d = Math.sqrt(Math.random()) * R; iceField.add(V3(p.x + Math.cos(a) * d, -.05, p.z + Math.sin(a) * d), rnd(h0, h1) * (1 - .4 * d / (R + .01)), rnd(.7, 1.25) * (.5 + h1 * .35), .12 + d / (R + .01) * .42, a, life + rnd(.4), delay + rnd(.05)); } }
function strike(p, col = COL.bolt, w = .5) { const top = V3(p.x + rnd(-4, 4), 34, p.z + rnd(-4, 4)); bolts.add(top, V3(p.x, .05, p.z), { w, life: .34, col, k: 5, jag: .085, forks: 3 }); bolts.add(top, V3(p.x, .05, p.z), { w: w * .5, life: .22, col, k: 4, jag: .11 }); flashLight(V3(p.x, 2, p.z), C(.62, .78, 1), 210, .3); PT.add(p.x, .8, p.z, 0, 0, 0, .16, 3, 6, P_GLOW, COL.bolt, 4, COL.bolt, 0, 1); burst(18, V3(p.x, .3, p.z), { t: P_SPARK, a: COL.white, ka: 8, b: COL.bolt, kb: 2, s0: .03, s1: .07, e: .01, v0: 4, v1: 14, g: 14, st: .5, l0: .3, l1: .8, up: 1, lift: .2 }); decals.add(D_SCORCH, p.x, p.z, 2.6, 6, COL.bolt); decals.add(D_SHOCK, p.x, p.z, 4.5, .35, COL.bolt, 2.4); G.uFlash.value = Math.max(G.uFlash.value, feel.flashes ? .55 : .12); shake(.24 * falloff(p)); sfx.thunder(p); }

/* ---------- Hỏa Độn · Hào Hỏa Cầu Chi Thuật (Katon: Goukakyuu no Jutsu) ---------- */
const GOUKA_SEALS = [
  { at: .06, pose: 'goukaSerpent', name: 'Tỵ (巳)' },
  { at: .24, pose: 'goukaTiger', name: 'Dần (寅)' },
  { at: .44, pose: 'goukaBoar', name: 'Hợi (亥)' },
  { at: .64, pose: 'goukaHorse', name: 'Ngọ (午)' },
  { at: .82, pose: 'goukaTigerBreath', name: 'Dần (寅)' },
];

function spawnGoukaInferno(q, R, chargePct = 1, doDamage = true) {
  const burnDur = 4.8 + 2.4 * chargePct;
  const g = new THREE.Group();
  const groundMat = fx.mat('goukaGround');
  const coolU = groundMat.uniforms.uCool;
  const groundMesh = new THREE.Mesh(fx.geo.circle, groundMat);
  groundMesh.scale.setScalar(R);
  groundMesh.position.set(q.x, .06, q.z);
  const bloomBall = mesh('ball', fx.mat('goukaBall'), null, 1);
  bloomBall.material.uniforms.uSeed.value = Math.random() * 10;
  bloomBall.position.set(q.x, Math.max(1.2, R * .22), q.z);
  const bloomGlow = mesh('sph', fx.mat('goukaGlow'), null, 1);
  bloomGlow.material.uniforms.uSeed.value = Math.random() * 10;
  bloomGlow.position.copy(bloomBall.position);
  g.add(groundMesh, bloomBall, bloomGlow);
  scene.add(g);
  const plt = flashLight(V3(q.x, 3.6, q.z), C(1, .46, .08), 340 + 160 * chargePct, burnDur, null, 3);
  const pltId = plt?.id;
  if (plt) plt.hold = true;
  decals.add(D_SCORCH, q.x, q.z, R * 2.15, burnDur + 3.5, COL.fire);
  decals.add(D_CRACK, q.x, q.z, R * 1.45, burnDur + 2.5, COL.fire, Math.random());
  burst(Math.round(38 + 26 * chargePct), V3(q.x, .8, q.z), { t: P_FLAME, a: COL.hot, ka: 4.8, b: COL.ember, kb: .8, add: .92, s0: 1.4, s1: 2.9, e: 4.6, v0: 3.5, v1: 12.5, drag: 2.6, g: -2.8, l0: .45, l1: 1.05, r: R * .25, up: 1, lift: .22 });
  burst(Math.round(22 + 16 * chargePct), V3(q.x, 1.0, q.z), { t: P_SMOKE, a: C(.18, .06, .025), ka: 1, b: COL.smoke, kb: .8, add: 0, s0: 1.5, s1: 2.8, e: 5.5, v0: 1.8, v1: 6.2, drag: 1.9, g: -1.8, l0: 1.1, l1: 2.3, r: R * .28, up: 1, lift: .35 });
  burst(Math.round(44 + 28 * chargePct), V3(q.x, .9, q.z), { t: P_SPARK, a: COL.white, ka: 9, b: COL.fire, kb: 2, s0: .05, s1: .11, e: .015, v0: 7, v1: 22, drag: 1.3, g: 11, st: .5, l0: .5, l1: 1.35, up: 1, lift: .2 });
  let tick = .36;
  fx.add(g, burnDur, (k, dt) => {
    coolU.value = smooth(.64, 1, k);
    const heat = 1 - coolU.value;
    const bloomK = clamp(k * 7.2);
    bloomBall.visible = bloomGlow.visible = bloomK < 1;
    if (bloomBall.visible) {
      const sc = R * (.34 + .52 * easeOut(bloomK));
      const fade = 1 - smooth(.32, 1, bloomK);
      bloomBall.scale.setScalar(sc);
      bloomBall.material.uniforms.uK.value = 1.25 * fade;
      bloomGlow.scale.setScalar(sc * 1.45);
      bloomGlow.material.uniforms.uK.value = 1.45 * fade;
    }
    const count = Math.max(1, Math.round((heat > .35 ? 5 : 2) * (Q.partScale ?? 1)));
    for (let i = 0; i < count; i++) {
      const ang = rnd(TAU), rr = Math.sqrt(Math.random()) * R * .92;
      const fxX = q.x + Math.cos(ang) * rr, fxZ = q.z + Math.sin(ang) * rr;
      PT.add(fxX, .18, fxZ, rnd(-.9, .9), rnd(3.2, 8.8) * (.45 + .55 * heat), rnd(-.9, .9), rnd(.42, .85), rnd(1.0, 2.2) * (.5 + .5 * heat), .22, P_FLAME, COL.hot, 4.6 * heat, COL.ember, .75 * heat, .95, { g: -1.8 });
    }
    if (Math.random() < .75 * heat) {
      const ang = rnd(TAU), rr = Math.sqrt(Math.random()) * R * .95;
      PT.add(q.x + Math.cos(ang) * rr, rnd(.3, 2.5), q.z + Math.sin(ang) * rr, rnd(-2.5, 2.5), rnd(6, 15), rnd(-2.5, 2.5), rnd(.6, 1.25), .10, .02, P_SPARK, COL.white, 8, COL.fire, 1.4, 1, { st: .35 });
    }
    if (Math.random() < .45 * heat) {
      const ang = rnd(TAU), rr = Math.sqrt(Math.random()) * R * .88;
      PT.add(q.x + Math.cos(ang) * rr, rnd(.6, 2.2), q.z + Math.sin(ang) * rr, rnd(-1.2, 1.2), rnd(2.2, 5.2), rnd(-1.2, 1.2), rnd(.9, 1.6), 1.6, 4.2, P_SMOKE, COL.smoke, .8, COL.ash, .3, .12);
    }
    if (doDamage && heat > .08 && (tick -= dt) <= 0) {
      tick = .42;
      blast(V3(q.x, 1.1, q.z), R, 16 + 10 * chargePct, { sign: 0, fuse: true, burn: 3.0, col: COL.fire, quiet: true });
    }
  }, () => {
    if (plt && plt.id === pltId) { plt.hold = false; plt.life = .25; }
  });
}

function castGouka(chargePct = 1) {
  hands.auto = true;
  hands.play([['goukaTigerBreath', .05, 1, 0], ['goukaRelease', .16, 1, 0], ['hold', .34]]);
  hands.kick = 1.35;
  sfx.goukaFire();
  shake(.34 + .32 * chargePct);
  feel.fov = Math.max(feel.fov, 10 + 7 * chargePct);
  const ballR = lerp(1.75, 3.35, chargePct);
  const p = handPoint().addScaledVector(FW, 1.5);
  const t = aim(64, .12), dir = t.p.clone().sub(p).normalize(), v = dir.clone().multiplyScalar(23.0);
  const g = new THREE.Group();
  const core = mesh('ball', fx.mat('goukaBall'), null, ballR);
  core.material.uniforms.uSeed.value = Math.random() * 10;
  const glow = mesh('sph', fx.mat('goukaGlow'), null, ballR * 1.42);
  glow.material.uniforms.uSeed.value = Math.random() * 10;
  glow.material.uniforms.uK.value = 1.35;
  g.add(core, glow);
  g.position.copy(p);
  scene.add(g);
  const lt = flashLight(p, C(1, .50, .10), 250 + 130 * chargePct, 2.8, g.position, 3);
  if (lt) lt.hold = true;
  const id = lt?.id;
  let scorchTick = 0, age = 0;
  shots.push({
    p, v, life: 2.45, r: ballR * .82,
    upd(s, dt) {
      age += dt;
      g.position.copy(s.p);
      const grow = lerp(.42, 1, easeOut(clamp(age / .22)));
      const pulse = 1 + .045 * Math.sin(G.uTime.value * 22);
      const curR = ballR * grow;
      core.scale.setScalar(curR * pulse);
      glow.scale.setScalar(curR * 1.42 * (1 + .035 * Math.cos(G.uTime.value * 16)));
      // Brief breath jet connecting caster to the expanding fireball
      if (age < .32) {
        const mouth = handPoint().addScaledVector(FW, .65);
        for (let i = 0; i < 3; i++) {
          const f = Math.random();
          PT.add(
            lerp(mouth.x, s.p.x, f) + rnd(-.25, .25) * (1 + f * 2),
            lerp(mouth.y, s.p.y, f) + rnd(-.2, .2) * (1 + f * 2),
            lerp(mouth.z, s.p.z, f) + rnd(-.25, .25) * (1 + f * 2),
            dir.x * 10 + rnd(-1.5, 1.5), dir.y * 10 + rnd(.4, 2.4), dir.z * 10 + rnd(-1.5, 1.5),
            rnd(.18, .34), lerp(.45, curR * .65, f), .18, P_FLAME, COL.hot, 4.6, COL.ember, .7, .95, { g: -1.4 }
          );
        }
      }
      // Pure roaring flame surface & ember trail
      for (let i = 0; i < 6; i++) {
        const b = Math.random() * dt;
        const spread = curR * .72;
        PT.add(
          s.p.x - s.v.x * b + rnd(-spread, spread),
          s.p.y - s.v.y * b + rnd(-spread * .72, spread * .72),
          s.p.z - s.v.z * b + rnd(-spread, spread),
          -s.v.x * .14 + rnd(-2.2, 2.2), rnd(.8, 4.0), -s.v.z * .14 + rnd(-2.2, 2.2),
          rnd(.34, .66), curR * .68, .22, P_FLAME, COL.hot, 4.8, COL.ember, .78, .95, { g: -2.0 }
        );
      }
      if (Math.random() < .85) {
        PT.add(s.p.x + rnd(-curR, curR), s.p.y + rnd(-curR * .65, curR * .65), s.p.z + rnd(-curR, curR), rnd(-3.5, 3.5), rnd(1, 5.5), rnd(-3.5, 3.5), rnd(.45, .85), .10, .02, P_SPARK, COL.white, 8.5, COL.fire, 1.4, 1, { st: .35 });
      }
      if ((scorchTick -= dt) <= 0) {
        scorchTick = .14;
        for (const e of near(s.p, curR * 1.42)) hurt(e, 14 + 10 * chargePct, { sign: 0, burn: 3.5, stun: .22, col: COL.fire, quiet: true });
      }
    },
    hit(s, quiet) {
      scene.remove(g); g.traverse(disposeMeshSafe);
      if (lt && lt.id === id) { lt.hold = false; lt.life = .15; }
      if (quiet) return;
      const q = ground(s.p, ARENA - 1.5);
      const R = (8.2 + 5.8 * chargePct) * mods.pyreR;
      sfx.goukaBoom(q);
      debris.add(22, V3(q.x, .6, q.z), 12, 15, .32, C(.18, .09, .05));
      blast(V3(q.x, 1.4, q.z), R, 115 + 115 * chargePct, { sign: 0, fuse: true, burn: 5.5, knock: 16 + 8 * chargePct, lift: 4.5 + 3 * chargePct, stun: .85 + .45 * chargePct, guardDmg: 75 + 45 * chargePct, col: COL.fire });
      impactFrame(q, COL.fire, .11 + .04 * chargePct);
      hitStop(.06 + .035 * chargePct);
      shake(.80 + .35 * chargePct);
      feel.white = Math.max(feel.white, .28 + .20 * chargePct);
      feel.fov = Math.max(feel.fov, 13 + 6 * chargePct);
      spawnGoukaInferno(q, R, chargePct, true);
    }
  });
}

/* ---------- the five signs ---------- */
function castFuga(chargePct = 1) {
  if (fugaHand) fugaHand.visible = false;
  hands.auto = true; hands.play([['fugaRelease', .07, 1, 0], ['hold', .32]]); hands.kick = 1.6;
  sfx.fugaFire();
  const p = handPoint(), t = aim(55, .10), dir = t.p.clone().sub(p).normalize(), v = dir.clone().multiplyScalar(48);
  const g = new THREE.Group();
  const shaft = mesh('cyl', fx.mat('beam'), null);
  shaft.material.uniforms.uCol.value.copy(COL.fire); shaft.material.uniforms.uCore.value.copy(COL.white); shaft.material.uniforms.uW.value = .65;
  shaft.scale.set(.24, .24, 3.6); shaft.position.z = -1.8; shaft.material.uniforms.uLen.value = 3.6;
  const head = mesh('ball', fx.mat('fire'), null, .55); head.material.uniforms.uCol.value.copy(COL.hot); head.material.uniforms.uSeed.value = Math.random(); head.position.z = 1.9;
  const halo = mesh('sph', fx.mat('shell'), null, .9); halo.material.uniforms.uCol.value.copy(COL.fire); halo.material.uniforms.uK.value = 2.4; halo.position.z = 1.2;
  g.add(shaft, head, halo); g.position.copy(p); g.lookAt(_v1.copy(p).add(dir)); scene.add(g);
  const lt = flashLight(p, C(1, .52, .12), 180, 2.2, g.position, 3); if (lt) lt.hold = true; const id = lt?.id;
  shots.push({
    p, v, life: 1.6, r: .65,
    upd(s, dt) {
      g.position.copy(s.p); g.lookAt(_v1.copy(s.p).add(s.v));
      head.scale.setScalar(.52 + .12 * Math.sin(G.uTime.value * 45));
      for (let i = 0; i < 4; i++) {
        const b = Math.random() * dt;
        PT.add(s.p.x - s.v.x * b + rnd(-.25, .25), s.p.y - s.v.y * b + rnd(-.25, .25), s.p.z - s.v.z * b + rnd(-.25, .25),
          rnd(-2, 2), rnd(-.5, 3), rnd(-2, 2), rnd(.25, .55), .95, .18, P_FLAME, COL.hot, 4.6, COL.ember, .7, .9, { g: -3 });
      }
      PT.add(s.p.x, s.p.y, s.p.z, rnd(-3, 3), rnd(0, 4), rnd(-3, 3), rnd(.35, .7), .09, .02, P_SPARK, COL.white, 9, COL.fire, 1.5, 1, { st: .45 });
    },
    hit(s, quiet) {
      scene.remove(g); g.traverse(disposeMeshSafe);
      if (lt && lt.id === id) { lt.hold = false; lt.life = .15; }
      if (quiet) return;
      const q = ground(s.p).setY(.2);
      sfx.fugaBoom(q);
      const R = 11.5 * (.85 + .35 * chargePct);
      const pg = new THREE.Group();
      const core = mesh('cyl', fx.mat('beam'), null);
      core.rotation.x = -Math.PI / 2;
      core.material.uniforms.uCol.value.copy(COL.fire); core.material.uniforms.uCore.value.copy(COL.white); core.material.uniforms.uW.value = .95;
      const outer = mesh('funnel', fx.mat('funnel'), null);
      outer.material.uniforms.uCol.value.copy(COL.fire); outer.material.uniforms.uCore.value.copy(COL.hot);
      const dome = mesh('sph', fx.mat('shell'), null);
      dome.material.uniforms.uCol.value.copy(COL.hot); dome.material.uniforms.uPow.value = 1.8;
      pg.add(core, outer, dome); pg.position.copy(q);
      const plt = flashLight(V3(q.x, 4, q.z), C(1, .48, .12), 520, 2.4, null, 3); const pltId = plt?.id; if (plt) plt.hold = true;
      decals.add(D_SCORCH, q.x, q.z, 19, 10, COL.fire);
      decals.add(D_CRACK, q.x, q.z, 17, 9, COL.fire, Math.random());
      decals.add(D_SHOCK, q.x, q.z, 22, .75, COL.hot, 4.2);
      debris.add(28, V3(q.x, .6, q.z), 15, 18, .38, C(.14, .08, .06));
      blast(V3(q.x, 1.4, q.z), R, 260 + 160 * chargePct, { sign: 0, fuse: true, burn: 6, knock: 22, lift: 9, stun: 1.5, col: COL.fire });
      fireBlast(V3(q.x, .5, q.z), 9.0);
      impactFrame(q, COL.fire, .16); hitStop(.11); shake(1.0); feel.white = .55; feel.fov = 20; feel.aberr = 1.0;
      warp(V3(q.x, 1.4, q.z), .4, R * 1.6, 1.8, .65);
      let tick = .22, ticks = 0;
      fx.add(pg, 2.2, (k, dt) => {
        const grow = easeOut(clamp(k * 6)), fade = 1 - smooth(.62, 1, k);
        core.scale.set((3.8 + 3.4 * grow) * (1 - k * .25), (3.8 + 3.4 * grow) * (1 - k * .25), 44 * grow);
        core.material.uniforms.uLen.value = 44; core.material.uniforms.uK.value = 2.8 * fade;
        outer.scale.set(9.5 * grow * (.9 + .18 * Math.sin(G.uReal.value * 18)), 46 * grow, 9.5 * grow * (.9 + .18 * Math.cos(G.uReal.value * 16)));
        outer.material.uniforms.uK.value = 1.45 * fade;
        dome.scale.setScalar(14 * easeOut(clamp(k * 3.5)));
        dome.material.uniforms.uK.value = 3.2 * (1 - smooth(0, .55, k));
        for (let i = 0; i < 4; i++) {
          const a = rnd(TAU), r = rnd(1.5, 7.5) * grow, y = rnd(.2, 16) * grow;
          PT.add(q.x + Math.cos(a) * r, y, q.z + Math.sin(a) * r, -Math.sin(a) * 10, rnd(12, 26), Math.cos(a) * 10, rnd(.35, .75), 1.8, .5, P_FLAME, COL.hot, 4.4, COL.ember, .6, .95);
        }
        if (Math.random() < .85) {
          const a = rnd(TAU), r = rnd(2, 10);
          PT.add(q.x + Math.cos(a) * r, rnd(.3, 10), q.z + Math.sin(a) * r, rnd(-4, 4), rnd(14, 28), rnd(-4, 4), rnd(.6, 1.3), .12, .02, P_SPARK, COL.white, 9, COL.fire, 1.5, 1, { st: .4 });
        }
        feel.trauma = Math.max(feel.trauma, .28 * fade * falloff(q));
        if (ticks < 8 && (tick -= dt) <= 0) {
          tick = .22; ticks++;
          blast(V3(q.x, 1.4, q.z), 8.5, 26, { sign: 0, fuse: true, burn: 3, col: COL.fire, quiet: true });
        }
      }, () => { if (plt && plt.id === pltId) { plt.hold = false; plt.life = .25; } });
    }
  });
  scene.add(g);
}
const frostWalls = [];
const earthWalls = [];
function removeEarthWall(ew) {
  if (ew.mesh) { scene.remove(ew.mesh); disposeScultaClone(ew.mesh, !!ew.ownsMats); ew.mesh = null; }
  if (ew.col) {
    const ci = colliders.indexOf(ew.col);
    if (ci >= 0) colliders.splice(ci, 1);
    if (player.wall?.col === ew.col) detachWall(.15);
    ew.col = null;
  }
}
function spawnEarthWall(pos, yaw, opts = {}) {
  const isGate = !!opts.gate;
  const key = isGate ? 'rashomon_gate' : 'earth_wall';
  const sc = opts.scale || 1.0;
  const w = (isGate ? 4.8 : 4.4) * sc, h = (isGate ? 6.0 : 2.88) * sc, dep = (isGate ? .92 : .80) * sc;
  const dur = (opts.dur || (isGate ? 5.6 : 6.2)) * (mods.earthDur || 1);
  let ownsMats = false;
  let m = cloneScultaProp(key, false);
  if (!m) {
    ownsMats = true;
    m = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, dep),
      new THREE.MeshStandardMaterial({ color: isGate ? 0x380d0c : 0x2e2a26, roughness: .88, metalness: isGate ? .4 : .06 })
    );
    m.position.y = h / 2;
    const g = new THREE.Group(); g.add(m); m = g;
  } else if (sc !== 1.0) {
    m.scale.setScalar(sc);
  }
  const p = ground(pos, ARENA - 1);
  m.position.set(p.x, -h, p.z);
  m.rotation.y = yaw;
  scene.add(m);
  const swap = Math.abs(Math.sin(yaw)) > .7;
  const col = { box: true, x: p.x, z: p.z, hx: (swap ? dep : w) / 2, hz: (swap ? w : dep) / 2, h };
  colliders.push(col);
  const ew = { p: p.clone(), yaw, w, h, dep, t: dur, maxT: dur, age: 0, hp: isGate ? 240 : 120, isGate, mesh: m, col, mine: opts.mine !== false, ownsMats };
  earthWalls.push(ew);
  decals.add(D_CRACK, p.x, p.z, isGate ? 4.8 * sc : 3.8 * sc, dur + 1.5, isGate ? COL.blood : COL.earth, 0);
  burst(isGate ? 20 : 12, V3(p.x, .35, p.z), { t: P_SMOKE, a: COL.dust, ka: 1.4, b: isGate ? COL.blood : COL.earth, kb: .6, add: .15, s0: .55, s1: 1.3, e: 2.4, v0: 2, v1: 6.5, g: 5, l0: .45, l1: .9 });
  debris.add(isGate ? 16 : 10, V3(p.x, .5, p.z), 6.5, 7.5, .24, isGate ? C(.26, .08, .08) : C(.24, .21, .18));
  shake(isGate ? .38 : .22);
  if (isGate) sfx.rashomonGate(p, opts.gateIdx || 0);
  else sfx.dotonWall(p);
  for (const e of near(V3(p.x, h * .4, p.z), isGate ? 3.8 : 3.2)) {
    hurt(e, isGate ? 40 : 20, { sign: 4, fuse: isGate, knock: isGate ? 11 : 7, lift: isGate ? 4.8 : 2.2, stun: isGate ? .65 : .35, guardDmg: isGate ? 50 : 22, col: isGate ? COL.blood : COL.earth });
  }
  return ew;
}
function shatterEarthWall(ew, dir) {
  const idx = earthWalls.indexOf(ew);
  if (idx >= 0) earthWalls.splice(idx, 1);
  const origin = V3(ew.p.x, 1.8, ew.p.z);
  removeEarthWall(ew);
  hitStop(.05); shake(.38); sfx.dotonShatter(origin);
  debris.add(24, origin, 10, 12, .30, C(.42, .32, .22));
  burst(20, origin, { t: P_SPARK, a: COL.earthHot, ka: 8, b: COL.earth, kb: 2, s0: .04, s1: .10, e: .01, v0: 5, v1: 16, st: .35, l0: .18, l1: .42 });
  const fort = hasCard('earth_fortress');
  if (fort) procCard('earth_fortress');
  const count = fort ? 11 : 7;
  const rockMat = getEarthMats().earth_basalt;
  for (let i = 0; i < count; i++) {
    const spread = ((i / (count - 1)) - .5) * (fort ? .58 : .44);
    const v = dir.clone().applyAxisAngle(V3(0, 1, 0), spread);
    v.y += rnd(-.08, .12);
    v.normalize().multiplyScalar(42 + rnd(-4, 6));
    const rock = new THREE.Mesh(fx.geo.rock, rockMat);
    rock.scale.setScalar(rnd(.75, 1.2));
    rock.position.copy(origin).add(V3(rnd(-.8, .8), rnd(-.6, .8), rnd(-.8, .8)));
    scene.add(rock);
    shots.push({
      p: rock.position.clone(), v, life: .65, r: .52, pierce: fort, hs: new Set(),
      upd(s, dt) { rock.position.copy(s.p); rock.rotation.x += dt * 11; rock.rotation.z += dt * 9; },
      touch(e, s) { hurt(e, fort ? 34 : 28, { sign: 4, dir: s.v.clone().normalize(), knock: 11, stun: .52, guardDmg: fort ? 52 : 38, col: COL.earth }); },
      hit(s, quiet) { scene.remove(rock); if (!quiet && !fort) blast(s.p, 2.2, 26, { sign: 4, knock: 10, stun: .45, guardDmg: 38, col: COL.earth, quiet: true }); }
    });
  }
  hud.hint('土 · ĐẬP VỠ THỔ LƯU BÍCH — MƯA ĐÁ XUYÊN THỦ!', 1.5);
}
const CAST = [
  function pyre(chargePct = 0) {
    if (realm.on && realm.shrine && chargePct >= .28) { castFuga(chargePct); return; }
    if (chargePct >= .28) { castGouka(chargePct); return; }
    hands.play([['push2', .075, 1, 0], ['hold', .15]]); hands.kick = .7; after(.05, () => {
      const volley = hasCard('pyre_volley'), focus = hasCard('vow_focus'), cqc = hasCard('vow_cqc');
      const spd = (volley ? 15 : 34) * (focus ? 1.45 : 1);
      const life = (volley ? 3.4 : 2.2) * (cqc ? .55 : 1);
      const p = handPoint(), t = aim(cqc ? 32 : 60, .06), v = t.p.clone().sub(p).normalize().multiplyScalar(spd), m = mesh('ball', fx.mat('fire'), p, volley ? .46 : .30); m.material.uniforms.uSeed.value = Math.random(); const lt = flashLight(p, C(1, .46, .14), 46, 3, m.position, 2); if (lt) lt.hold = true; const id = lt?.id; sfx.fire();
      if (focus) procCard('vow_focus');
      shots.push({ p, v, life, volley, kicked: false, bigVolley: false, r: volley ? .52 : .35, upd(s, dt) { m.position.copy(s.p); m.scale.setScalar((s.bigVolley ? .56 : volley ? .46 : .30) + .05 * Math.sin(G.uTime.value * 30)); for (let i = 0; i < 3; i++) { const b = Math.random() * dt; PT.add(s.p.x - s.v.x * b + rnd(-.1, .1), s.p.y - s.v.y * b + rnd(-.1, .1), s.p.z - s.v.z * b + rnd(-.1, .1), s.v.x * .10 + rnd(-.7, .7), s.v.y * .1 + rnd(-.2, 1.2), s.v.z * .10 + rnd(-.7, .7), rnd(.22, .5), .52, .12, P_FLAME, COL.hot, 3.4, COL.ember, .6, .9, { g: -2 }); } if (Math.random() < .5) PT.add(s.p.x, s.p.y, s.p.z, rnd(-1, 1), rnd(0, 1.6), rnd(-1, 1), rnd(.5, 1.1), .05, .01, P_GLOW, COL.hot, 6, COL.ember, 1, 1, { turb: 1, g: -1 }); },
        hit(s, quiet) { scene.remove(m); m.material.dispose(); if (lt && lt.id === id) { lt.hold = false; lt.life = 0; } if (quiet) return; const R = 3.3 * mods.pyreR * (s.bigVolley ? 1.65 : 1); fireBlast(s.p, R); blast(s.p, R, s.bigVolley ? 68 : 44, { sign: 0, knock: s.bigVolley ? 13 : 7, burn: 3, col: COL.fire, stun: s.bigVolley ? .5 : .25, guardDmg: s.bigVolley ? 55 : focus ? 48 : 20 }); } }); scene.add(m);
    });
  },
  function thunder() {
    if (hands.name !== 'point') hands.play([['point', .05, 1, 0], ['hold', .22]]); else { hands.q = [['hold', .22]]; hands.t = Math.min(hands.t, .5); } hands.kick = .35;
    const maxR = hasCard('vow_cqc') ? 16 : 28, focus = hasCard('vow_focus');
    const p = handPoint(), t = aim(maxR, .16), end = t.e ? t.p : t.d < maxR ? t.p : camera.position.clone().addScaledVector(FW, maxR - 4); const live = b => handPoint(b.a);
    bolts.add(p, end, { w: focus ? .18 : .13, life: .20, k: 3.6, jag: .042, forks: focus ? 0 : 2, live }); bolts.add(p, end, { w: .06, life: .14, k: 3, jag: .075, live }); flashLight(end, C(.55, .74, 1), 60, .2); flashLight(p, C(.55, .74, 1), 16, .14); sfx.zap();
    burst(7, end, { t: P_SPARK, a: COL.white, ka: 8, b: COL.bolt, kb: 2, s0: .025, s1: .055, e: .01, v0: 3, v1: 10, g: 10, st: .5, l0: .2, l1: .5 }); PT.add(end.x, end.y, end.z, 0, 0, 0, .12, 1.1, 1.8, P_GLOW, COL.bolt, 4, COL.bolt, 0, 1);
    if (t.e) {
      let c = t.e; const seen = new Set([c]);
      if (hasCard('bolt_chase')) { c._boltMark = G.uReal.value + 4.0; player.chaseTarget = c; player.chaseT = Math.max(player.chaseT, 3.2); }
      hurt(c, (focus ? 22 : 15) * mods.thunder, { sign: 1, stun: .34, col: COL.bolt, dir: FW, knock: 1.2, guardDmg: focus ? 48 : 14 });
      if (!focus) {
        for (let i = 0; i < mods.chains; i++) { const from = c.center(); let n = null, bd = 7.5; for (const e of yok) if (!e.dead && !seen.has(e)) { const d = e.center(_p).distanceTo(from); if (d < bd) { bd = d; n = e; } } if (!n) break; seen.add(n); bolts.add(from, n.center(), { w: .10, life: .22, k: 3, forks: 1 }); hurt(n, 10 * mods.thunder, { sign: 1, stun: .28, col: COL.bolt, quiet: i > 1 }); c = n; }
      } else procCard('vow_focus');
    } else if (end.y < .3) decals.add(D_SCORCH, end.x, end.z, .9, 3, COL.bolt);
  },
  function frost() {
    hands.play([['raise', .10, 1, 0], ['hold', .24]]); sfx.ice(); const f = V3(FW.x, 0, FW.z).normalize(), t = aim(20, .12); if (t.e) f.set(t.p.x - player.pos.x, 0, t.p.z - player.pos.z).normalize();
    const wall = hasCard('frost_wall'), focus = hasCard('vow_focus'), cqc = hasCard('vow_cqc');
    const lanes = focus ? 1 : mods.fangs, steps = cqc ? 6 : 11;
    if (wall) procCard('frost_wall');
    for (let l = 0; l < lanes; l++) { const off = l === 0 ? 0 : (l % 2 ? 1 : -1) * Math.ceil(l / 2) * .34, a = Math.atan2(f.x, f.z) + off, d = V3(Math.sin(a), 0, Math.cos(a)), hitSet = new Set(), o = player.pos.clone();
      for (let i = 0; i < steps; i++) after(.07 + i * .032, () => { const q = V3(o.x + d.x * (2.0 + i * 1.25), 0, o.z + d.z * (2.0 + i * 1.25)); if (Math.hypot(q.x, q.z) > 27) return; const h = (1.0 + i * .095) * (wall ? 1.35 : 1); iceBurst(q, wall ? 4 : 3, wall ? .58 : .42, h * .7, h * 1.35, wall ? 3.2 : 2.3, 0); decals.add(D_FROST, q.x, q.z, 2.6, 5, COL.frost); burst(4, V3(q.x, .3, q.z), { t: P_SMOKE, a: COL.steam, ka: .55, b: COL.frost, kb: .2, add: .15, s0: .5, s1: .9, e: 1.9, v0: .4, v1: 1.6, l0: .5, l1: 1.1, up: 1 }); burst(3, V3(q.x, .5, q.z), { t: P_SHARD, a: COL.ice, ka: 1.5, b: COL.ice, kb: .7, add: .5, s0: .04, s1: .1, e: .03, v0: 2, v1: 6, g: 10, l0: .4, l1: .8, up: 1 }); if (wall && (i === 2 || i === 5)) frostWalls.push({ p: q.clone(), t: 3.2, age: 0, mesh: spawnFrostCrystalWall(q) }); if (i % 3 === 0) { flashLight(V3(q.x, 1, q.z), C(.4, .8, 1), 30, .4); shake(.07); sfx.crack(q); } for (const e of near(V3(q.x, .8, q.z), 1.05)) if (!hitSet.has(e)) { hitSet.add(e); hurt(e, 34, { sign: 2, freeze: 2.4, col: COL.ice, lift: 1.5, guardDmg: focus ? 48 : 22 }); } }); }
  },
  function wood() {
    hands.play([['wood', .09, 1, 0], ['hold', .22]]); sfx.woodCrack(handPoint());
    const f = FWf().clone(), o = player.pos.clone(), t = aim(24, .12), launch = hasCard('wood_launch');
    if (t.e) { f.set(t.p.x - o.x, 0, t.p.z - o.z).normalize(); }
    const hitSet = new Set();
    const steps = hasCard('vow_cqc') ? 5 : 8;
    for (let i = 0; i < steps; i++) {
      after(i * .038, () => {
        const d = 2.0 + i * 1.9, p = ground(V3(o.x + f.x * d + rnd(-.45, .45), 0, o.z + f.z * d + rnd(-.45, .45)));
        if (Math.hypot(p.x, p.z) > ARENA + 3) return;
        const h = 2.2 + i * .22 + rnd(-.2, .4), sp = buildWoodSpike(h, .34 + i * .025);
        sp.position.set(p.x, -h, p.z); sp.rotation.set(rnd(-.28, .28), rnd(TAU), rnd(-.22, .22));
        decals.add(D_CRACK, p.x, p.z, 2.2, 4.2, COL.wood, Math.random());
        burst(5, V3(p.x, .35, p.z), { t: P_SHARD, a: COL.bark, ka: 1.1, b: COL.leaf, kb: .8, add: .1, s0: .07, s1: .14, e: .04, v0: 2.5, v1: 7.5, g: 13, l0: .35, l1: .75, up: 1 });
        fx.add(sp, 1.55, k => {
          const rise = easeOut(clamp(k * 6)), sink = smooth(.72, 1, k);
          sp.position.y = lerp(-h, -.15, rise) - sink * h * .95;
        });
        if (i % 2 === 0) { sfx.woodCrack(p); shake(.08 * falloff(p)); }
        for (const e of near(V3(p.x, 1.0, p.z), 1.35)) if (!hitSet.has(e)) {
          hitSet.add(e);
          if (launch) { procCard('wood_launch'); if (!e.isPvp) { e.air = true; e.vy = Math.max(e.vy || 0, 9.5); } }
          hurt(e, 36, { sign: 3, slow: 2.2, stun: .38, lift: launch ? 7.5 : 3.6, col: COL.wood });
        }
      });
    }
  },
  function earthWallSign() {
    hands.play([['earth', .10, 1, 0], ['hold', .14], ['earthSlam', .12, 1, 0], ['hold', .26]]); hands.kick = .75;
    const f = FWf();
    const baseP = player.pos.clone().addScaledVector(f, 4.0);
    const yaw = player.yaw;
    if (hasCard('earth_fortress')) {
      procCard('earth_fortress');
      const r = RT;
      spawnEarthWall(baseP.clone().addScaledVector(r, -2.2), yaw + .30, { dur: 8.2 });
      spawnEarthWall(baseP.clone().addScaledVector(r,  2.2), yaw - .30, { dur: 8.2 });
    } else {
      spawnEarthWall(baseP, yaw, { dur: 6.2 });
    }
    while (earthWalls.length > 5) { const old = earthWalls.shift(); removeEarthWall(old); }
    feel.fov = Math.max(feel.fov, 3.5);
  },
  function gale() {
    const alt = CAST.alt = !CAST.alt; hands.play([[alt ? 'slashA' : 'slashB', .075, 1, 0], ['hold', .09]]); sfx.wind();
    const boom = hasCard('gale_boomerang'), focus = hasCard('vow_focus'), cqc = hasCard('vow_cqc');
    const t = aim(cqc ? 19 : 34, .08), n = focus ? 1 : mods.blades;
    const baseLife = (boom ? 1.05 : .72) * (cqc ? .55 : 1), spd = 38 * (focus ? 1.45 : 1);
    if (focus) procCard('vow_focus');
    for (let i = 0; i < n; i++) { const p = handPoint(), d = t.p.clone().sub(p).normalize().applyAxisAngle(V3(0, 1, 0), (i - (n - 1) / 2) * .13), m = mesh('cres', fx.mat('cres'), p, focus ? 1.55 : 1.25), roll = (alt ? 1 : -1) * rnd(.25, .6), hs = new Set(); scene.add(m);
      const shu = (boom || focus) ? cloneScultaProp('wind_shuriken') : null;
      if (shu) { shu.position.copy(p); shu.scale.setScalar(focus ? 1.15 : .92); scene.add(shu); }
      shots.push({ p, v: d.multiplyScalar(spd), life: baseLife, pierce: true, r: .9, hs, boomT: 0, boomBack: false, upd(s, dt) {
          if (boom) {
            s.boomT += dt;
            if (s.boomT >= .36 && !s.boomBack) { s.boomBack = true; s.hs.clear(); procCard('gale_boomerang'); }
            if (s.boomBack) { _v2.set(player.pos.x, 1.3 + player.y, player.pos.z).sub(s.p).normalize().multiplyScalar(34); s.v.lerp(_v2, Math.min(1, dt * 10)); }
          }
          m.position.copy(s.p); m.lookAt(_v1.copy(s.p).add(s.v)); m.rotateZ(roll); m.scale.setScalar(1.15 + (1 - s.life / baseLife) * .75); m.material.uniforms.uK.value = Math.min(1, s.life * 5);
          if (shu) { shu.position.copy(s.p); shu.rotation.y += dt * 24; shu.rotation.x = .22; }
          if (Math.random() < .8) { _d.set(rnd(-1, 1), rnd(-.25, .25), 0).applyQuaternion(m.quaternion).multiplyScalar(1.1); PT.add(s.p.x + _d.x, s.p.y + _d.y, s.p.z + _d.z, s.v.x * .3, s.v.y * .3 + .4, s.v.z * .3, .35, .05, .02, P_SPARK, COL.wind, 2.4, COL.wind, .3, 1, { st: .28, drag: 2 }); }
          for (const o of orbs) if (!o.dead && !o.back && o.p.distanceTo(s.p) < 1.5) { o.back = true; o.v.copy(o.from && !o.from.dead ? o.from.center(_v2).sub(o.p).normalize() : FW).multiplyScalar(26); o.life = 2; burst(12, o.p, { t: P_SPARK, a: COL.wind, ka: 6, b: COL.wind, kb: 1, s0: .04, s1: .08, e: .01, v0: 3, v1: 9, st: .4, l0: .2, l1: .5 }); sfx.parry(o.p); player.realm = Math.min(100, player.realm + 4); } },
        touch(e, s) {
          const kDir = s.boomBack ? V3(player.pos.x - e.pos.x, 0, player.pos.z - e.pos.z).normalize() : _v3.copy(s.v).normalize().clone();
          hurt(e, focus ? 30 : 21, { sign: 5, dir: kDir, knock: s.boomBack ? 11 : 8, stun: .16, col: COL.wind, guardDmg: focus ? 48 : 16 });
          const c = e.center(), q = mesh('plane', fx.mat('cut'), c); faceCam(q); q.rotateZ(roll + rnd(-.3, .3)); q.scale.set(1.5, .32, 1); fx.add(q, .16, k => q.material.uniforms.uK.value = (1 - k) * 1.6);
        }, hit() { scene.remove(m); m.material.dispose(); if (shu) scene.remove(shu); } }); }
  },
  function voidSign(chargePct = 0) {
    if (chargePct >= .28) {
      hands.play([['push2', .10, 1, 0], ['hold', .22], ['crush', .16, 1, 0], ['hold', .12]]);
      const pw = 1.15 + chargePct * 1.15;
      after(.08, () => pearl(handPoint(), aim(hasCard('vow_cqc') ? 15 : 26, .12), pw));
      if (chargePct >= .45) sfx.blueVoice();
      sfx.voidOpen(); shake(.28 * chargePct); feel.fov = Math.max(feel.fov, 8 * chargePct);
      return;
    }
    hands.play([['push2', .10, 1, 0], ['hold', .20], ['crush', .14, 1, 0], ['hold', .10]]);
    const n = hasCard('vow_focus') ? 1 : (mods.pearls || 1);
    for (let i = 0; i < n; i++) {
      const off = i - (n - 1) / 2;
      after(.08 + Math.abs(off) * .045, () => {
        const p = handPoint(), t = aim(hasCard('vow_cqc') ? 14 : 24, .10);
        if (n === 1) { pearl(p, t, 1); return; }
        const dir = t.p.clone().sub(p), dist = Math.max(4, dir.length());
        dir.normalize().applyAxisAngle(V3(0, 1, 0), off * .22);
        pearl(p.clone().addScaledVector(RT, off * .22), { p: p.clone().addScaledVector(dir, dist) }, 1);
      });
    }
    sfx.voidOpen();
  },
  function redSign(chargePct = 0) {
    hands.play([['redFire', .06, 1, 0], ['hold', .14]]); hands.kick = 1.0 + chargePct * .8;
    if (chargePct >= .28) {
      if (chargePct >= .45) sfx.redVoice();
      const c = player.pos.clone().addScaledVector(FWf(), 2.2).setY(1.35);
      redBlast(c, (6.5 + chargePct * 4.5) * mods.redPow, (26 + chargePct * 16) * mods.redPow, (90 + chargePct * 75) * mods.redPow, { lift: 7 + chargePct * 4, stun: 1.0 });
      impactFrame(c, COL.red, .11); hitStop(.06); feel.fov = 16; feel.lines = .9; feel.aberr = .9;
      return;
    }
    after(.04, () => {
      const ric = hasCard('red_ricochet'), focus = hasCard('vow_focus'), cqc = hasCard('vow_cqc');
      const p = handPoint(), t = aim(cqc ? 30 : 55, .07), v = t.p.clone().sub(p).normalize().multiplyScalar(42 * (focus ? 1.45 : 1));
      const g = new THREE.Group(), core = mesh('sph', fx.mat('hole'), null, .24), aura = mesh('ball', fx.mat('fire'), null, .34);
      core.material.uniforms.uCol.value.copy(COL.redHot); aura.material.uniforms.uCol.value.copy(COL.red); aura.material.uniforms.uSeed.value = Math.random();
      g.add(aura, core); g.position.copy(p); scene.add(g);
      const lt = flashLight(p, COL.red, 58, 3, g.position, 2); if (lt) lt.hold = true; const id = lt?.id; sfx.fire(p);
      shots.push({
        p, v, life: (ric ? 2.2 : 1.6) * (cqc ? .55 : 1), r: .42, bounces: ric ? 1 : 0, bounced: false,
        upd(s) {
          g.position.copy(s.p);
          const sc = 1 + .12 * Math.sin(G.uTime.value * 40); core.scale.setScalar(.24 * sc); aura.scale.setScalar(.34 * sc);
          PT.add(s.p.x + rnd(-.1, .1), s.p.y + rnd(-.1, .1), s.p.z + rnd(-.1, .1), rnd(-1, 1), rnd(-1, 1), rnd(-1, 1), rnd(.18, .36), .30, .04, P_SPARK, COL.redHot, 6, COL.red, .8, 1, { st: .25 });
        },
        hit(s, quiet) {
          scene.remove(g); g.traverse(disposeMeshSafe);
          if (lt && lt.id === id) { lt.hold = false; lt.life = 0; }
          if (quiet) return;
          const bm = s.bounced ? 1.3 : 1;
          redBlast(s.p, 4.4 * mods.redPow * bm, 18 * mods.redPow * bm, 56 * mods.redPow, { lift: 4.5, stun: .55, guardDmg: focus ? 52 : 28 });
        }
      });
    });
  },

];
function pearl(p, t, pw) {
  const g = new THREE.Group(), b = mesh('sph', fx.mat('hole'), null, .36), d = mesh('plane', fx.mat('disk'), null, 1.7), d2 = mesh('plane', fx.mat('disk'), null, 1.5); g.position.copy(p); g.add(b, d, d2); const tgt = t.p.clone(); tgt.y = Math.max(1.35, Math.min(tgt.y, 3)); clampArena(tgt, ARENA + 1); const D = p.distanceTo(tgt), w = warp(g.position, 1.0, 1.0, 1, 4, 1), lt = flashLight(p, C(.6, .28, 1), 55, 4, g.position, 2); let snd = 0;
  const vSlam = hasCard('void_slam');
  fx.add(g, D / 17 + 2.3, (k, dt, f) => { const mv = clamp(f.t / (D / 17)); if (mv < 1 || !f.fix) { g.position.lerpVectors(p, tgt, mv); if (mv >= 1) f.fix = true; } const s = (f.fix ? 1 + .7 * easeOut(clamp((f.t - D / 17) * 3)) : .62) * (1 - smooth(.955, 1, k) * .85); b.scale.setScalar(.36 * s * pw); faceCam(d); d.rotateX(1.18); d.scale.setScalar(1.95 * s * pw); faceCam(d2); d2.scale.setScalar(1.15 * s * pw); d2.material.uniforms.uK.value = .55; w.r0 = w.r1 = .62 * s * pw;
    const R = 8.5 * pw * mods.pull * (vSlam ? 1.2 : 1); for (let i = 0; i < 2; i++) { dirR(_d); const r = rnd(1.5, 4.5) * s; PT.add(g.position.x + _d.x * r, g.position.y + _d.y * r * .7, g.position.z + _d.z * r, g.position.x, g.position.y, g.position.z, rnd(.35, .7), .05, .10, P_SPARK, COL.void, 2, COL.voidHot, 7, 1, { turb: -.55, st: .10 }); }
    for (const e of yok) { if (e.dead || (e.isPvp && e.isAlly)) continue; const dx = g.position.x - e.pos.x, dz = g.position.z - e.pos.z, L = Math.hypot(dx, dz); if (L < R && L > .2) { const q = (1 - L / R) * (vSlam ? 46 : 34) * dt / e.K.mass; if (e.isPvp) { pvp.pushOppForce(dx / L * q * 1.35, dz / L * q * 1.35, 0, 'pull', e.pvpSlot); } else { e.imp.x += dx / L * q; e.imp.z += dz / L * q; if (L < 2) e.stun = Math.max(e.stun, .2); } } } for (const o of orbs) if (!o.back && o.p.distanceTo(g.position) < 3.5) { o.v.lerp(_v1.subVectors(g.position, o.p).multiplyScalar(6), .2); if (o.p.distanceTo(g.position) < .8) o.dead = true; }
    if ((snd -= dt) < 0) { snd = .3; blast(g.position, 2.8, 7, { sign: 6, col: COL.void, quiet: true }); } },
    () => { w.dead = true; if (lt) lt.life = 0; const R = 5.4 * pw; voidBlast(g.position.clone(), R); if (vSlam) { procCard('void_slam'); for (const e of near(g.position, R)) if (!e.isPvp) { e.vy = -16; e.slammed = true; } } const n = blast(g.position, R, 72 * pw, { sign: 6, knock: vSlam ? 5 : 13, lift: vSlam ? 0 : 4, stun: vSlam ? .75 : .5, guardDmg: vSlam ? 55 : 24, col: COL.void }); if (n > 1) { impactFrame(g.position, COL.void); hitStop(.05); } });
}

/* ---------- shared anime spell builders (PBR sculpted 3D) ---------- */
let _mokuMats = null;
function getMokuMats() {
  if (_mokuMats) return _mokuMats;
  const barkSet = bakeSet(Q.tex / 2, BODY.bark, 5);
  const woodSet = bakeSet(Q.tex / 2, BODY.wood, 3.2);
  const bark = stdMat({ ...barkSet, color: 0xb89674, roughness: .88, metalness: .04 }, 'mokuBark', {
    world: 1,
    fEmis: `{ float v=smoothstep(.66,.92,texture2D(uNoise,wPos.xz*.35+wPos.y*.22).a); totalEmissiveRadiance+=vec3(.08,.55,.16)*v*.45; }`
  });
  const barkDark = stdMat({ ...barkSet, color: 0x7a593f, roughness: .92, metalness: .05 }, 'mokuBarkD', { world: 1 });
  const carvedWood = stdMat({ ...woodSet, color: 0xc9965c, roughness: .62, metalness: .12 }, 'mokuCarved', {
    world: 1,
    fEmis: `{ float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.6); totalEmissiveRadiance+=vec3(.65,.42,.10)*rim*.38; }`
  });
  const gold = new THREE.MeshStandardMaterial({ color: 0xf0be59, roughness: .26, metalness: .74, emissive: 0x6b4308, emissiveIntensity: .55 });
  const jade = new THREE.MeshStandardMaterial({ color: 0x38d868, roughness: .35, metalness: .15, emissive: 0x1aa844, emissiveIntensity: 1.4 });
  const leaf = new THREE.MeshStandardMaterial({ map: TEX.leaf, color: 0x42c45a, alphaTest: .38, side: THREE.DoubleSide, roughness: .75, emissive: 0x0c3818, emissiveIntensity: .45 });
  const petal = new THREE.MeshStandardMaterial({ color: 0xd91c48, roughness: .42, side: THREE.DoubleSide, emissive: 0x6e0820, emissiveIntensity: .65 });
  const stamen = new THREE.MeshBasicMaterial({ color: 0xffd25a });
  const toriiRed = stdMat({ ...woodSet, color: 0xc41c1f, roughness: .36, metalness: .08, emissive: 0x3a0506, emissiveIntensity: .45 }, 'mokuToriiR', { world: 1 });
  const toriiDark = new THREE.MeshStandardMaterial({ color: 0x161214, roughness: .42, metalness: .35 });
  const eyeGlow = new THREE.MeshBasicMaterial({ color: 0x9bff7a });
  _mokuMats = { bark, barkDark, carvedWood, gold, jade, leaf, petal, stamen, toriiRed, toriiDark, eyeGlow };
  for (const k in _mokuMats) _mokuMats[k].userData._shared = true;
  return _mokuMats;
}
function taperedTube(pts, r0, r1, seg = 18, radSeg = 9, flare = 1.0, flute = 0) {
  const c = new THREE.CatmullRomCurve3(pts);
  const g = new THREE.TubeGeometry(c, seg, 1, radSeg, false);
  const p = g.attributes.position, uv = g.attributes.uv, n = radSeg + 1, L = c.getLength();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, q = c.getPointAt(t);
    const fl = t < .22 ? lerp(flare, 1, t / .22) : 1;
    const R = lerp(r0, r1, Math.pow(t, .78)) * fl;
    for (let k = 0; k < n; k++) {
      const j = i * n + k, ang = k / radSeg * TAU;
      const groove = flute ? 1 + Math.sin(ang * flute + t * 5.5) * .12 : 1;
      const rr = R * groove;
      p.setXYZ(j, q.x + (p.getX(j) - q.x) * rr, q.y + (p.getY(j) - q.y) * rr, q.z + (p.getZ(j) - q.z) * rr);
      uv.setXY(j, k / radSeg * Math.max(1, Math.round(r0 * 4)), t * L * .55);
    }
  }
  g.computeVertexNormals();
  return g;
}
let _blossomGeos = null;
function mkBlossomMesh(scale = 1) {
  const M = getMokuMats(), bg = new THREE.Group();
  if (!_blossomGeos) {
    const petalShape = new THREE.Shape();
    petalShape.moveTo(0, 0);
    petalShape.bezierCurveTo(.42, .25, .48, .92, 0, 1.28);
    petalShape.bezierCurveTo(-.48, .92, -.42, .25, 0, 0);
    const pGeo = new THREE.ShapeGeometry(petalShape, 5);
    const pp = pGeo.attributes.position;
    for (let i = 0; i < pp.count; i++) {
      const x = pp.getX(i), y = pp.getY(i);
      pp.setZ(i, Math.sin(y * 1.4) * .22 - x * x * .28);
    }
    pGeo.computeVertexNormals();
    pGeo.userData._shared = true;
    const cGeo = new THREE.SphereGeometry(.28, 8, 6);
    cGeo.userData._shared = true;
    _blossomGeos = { pGeo, cGeo };
  }
  const { pGeo, cGeo } = _blossomGeos;
  for (let layer = 0; layer < 2; layer++) {
    const count = layer === 0 ? 6 : 5;
    for (let i = 0; i < count; i++) {
      const pm = new THREE.Mesh(pGeo, M.petal);
      pm.rotation.order = 'YXZ';
      pm.rotation.y = (i / count + layer * .1) * TAU;
      pm.rotation.x = layer === 0 ? 1.18 : .76;
      pm.scale.setScalar((layer === 0 ? 1.0 : .68) * scale);
      bg.add(pm);
    }
  }
  const core = new THREE.Mesh(cGeo, M.stamen);
  core.scale.set(scale, .65 * scale, scale); core.position.y = .14 * scale;
  bg.add(core);
  return bg;
}
function mkRasenMesh(s = 1) {
  const rg = new THREE.Group();
  const core = mesh('sph', fx.mat('hole'), null, .48 * s);
  core.material.uniforms.uCol.value.copy(COL.white); core.material.uniforms.uK.value = 1.3;
  const glow = mesh('sph', fx.mat('shell'), null, .78 * s);
  glow.material.uniforms.uCol.value.copy(COL.ice); glow.material.uniforms.uPow.value = 1.5; glow.material.uniforms.uK.value = 2.6;
  const spinRing = mesh('plane', fx.mat('disk'), null, 2.3 * s);
  spinRing.material.uniforms.uCol.value.copy(COL.wind); spinRing.material.uniforms.uCore.value.copy(COL.white);
  spinRing.material.uniforms.uK.value = 1.6; spinRing.rotation.x = Math.PI / 2;
  const blurDisk = mesh('plane', fx.mat('disk'), null, 3.6 * s);
  blurDisk.material.uniforms.uCol.value.copy(COL.ice); blurDisk.material.uniforms.uCore.value.copy(COL.white);
  blurDisk.material.uniforms.uK.value = 0.85; blurDisk.rotation.x = Math.PI / 2;
  rg.add(core, glow, spinRing, blurDisk);
  // 4 iconic large swept wind-shuriken blades flat in the XZ spin plane
  for (let i = 0; i < 4; i++) {
    const holder = new THREE.Group();
    holder.rotation.y = i * Math.PI * .5;
    const cres = mesh('cres', fx.mat('cres'), null, 1.95 * s);
    cres.material.uniforms.uCol.value.copy(i % 2 ? COL.white : COL.ice);
    cres.material.uniforms.uK.value = 2.5;
    cres.position.set(.42 * s, 0, .92 * s);
    cres.rotation.set(0, -.42, .06);
    const blade = mesh('plane', fx.mat('cut'), null);
    blade.material.uniforms.uCol.value.copy(COL.ice);
    blade.material.uniforms.uK.value = 2.4;
    blade.rotation.x = Math.PI / 2;
    blade.rotation.z = Math.PI / 2 - .22;
    blade.position.set(.18 * s, .02 * s, 1.45 * s);
    blade.scale.set(1.65 * s, .46 * s, 1);
    holder.add(cres, blade);
    rg.add(holder);
  }
  return rg;
}
let _kirinCache = null;
function _getKirinTemplate() {
  if (_kirinCache) return _kirinCache;
  const bodyM = new THREE.MeshBasicMaterial({ color: 0xf4fcff });
  const glowM = new THREE.MeshBasicMaterial({ color: 0x38b6ff, transparent: true, opacity: .72, blending: THREE.AdditiveBlending, depthWrite: false });
  const hornM = new THREE.MeshBasicMaterial({ color: 0x9ceeff });
  bodyM.userData._shared = glowM.userData._shared = hornM.userData._shared = true;
  const head = new THREE.Group(); head.name = 'kirinHead';
  const skull = new THREE.Mesh(new THREE.SphereGeometry(1.38, 14, 10), bodyM); skull.scale.set(.95, .86, 1.55);
  const upperJaw = new THREE.Mesh(taperedTube([V3(0, .25, .6), V3(0, .32, 2.2), V3(0, .18, 3.85)], .88, .22, 10, 8), bodyM);
  const lowerJaw = new THREE.Mesh(taperedTube([V3(0, -.35, .5), V3(0, -.68, 1.9), V3(0, -.82, 3.2)], .62, .16, 8, 7), glowM);
  head.add(skull, upperJaw, lowerJaw);
  const eyeGeo = new THREE.SphereGeometry(.32, 10, 8), fangUGeo = new THREE.ConeGeometry(.15, .95, 6), fangLGeo = new THREE.ConeGeometry(.12, .72, 6);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, bodyM);
    eye.position.set(s * .76, .48, 1.35); head.add(eye);
    const fangU = new THREE.Mesh(fangUGeo, hornM); fangU.rotation.x = Math.PI; fangU.position.set(s * .45, -.18, 3.1);
    const fangL = new THREE.Mesh(fangLGeo, hornM); fangL.position.set(s * .38, -.55, 2.65);
    head.add(fangU, fangL);
    const ant1 = new THREE.Mesh(taperedTube([V3(s * .6, .75, .2), V3(s * 1.35, 1.85, -1.2), V3(s * 1.95, 2.65, -3.1), V3(s * 2.2, 3.4, -4.6)], .24, .04, 12, 6), hornM);
    const ant2 = new THREE.Mesh(taperedTube([V3(s * 1.35, 1.85, -1.2), V3(s * 2.3, 2.1, -2.0), V3(s * 2.85, 2.8, -2.7)], .14, .03, 8, 5), glowM);
    const whisk = new THREE.Mesh(taperedTube([V3(s * .55, -.08, 2.9), V3(s * 1.65, -.25, 2.5), V3(s * 2.6, .35, 1.2), V3(s * 3.1, -.2, -.6)], .10, .02, 12, 5), glowM);
    head.add(ant1, ant2, whisk);
  }
  const crest = new THREE.Mesh(taperedTube([V3(0, 1.0, .1), V3(0, 2.1, -1.3), V3(0, 2.4, -3.2)], .34, .04, 10, 6), bodyM);
  head.add(crest);
  const segTpls = [];
  for (let i = 0; i < 16; i++) {
    const t = i / 15, r = lerp(1.22, .24, t * t * .68 + t * .32);
    const sg = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), bodyM); core.scale.set(.95, .88, 1.65);
    const aura = new THREE.Mesh(new THREE.SphereGeometry(r * 1.42, 10, 8), glowM); aura.scale.set(1.05, .95, 1.55);
    const fin = new THREE.Mesh(taperedTube([V3(0, r * .6, .3), V3(0, r * 1.85, -.4), V3(0, r * 2.3, -1.3)], r * .24, .03, 6, 5), hornM);
    sg.add(aura, core, fin);
    segTpls.push(sg);
  }
  const markShared = o => { if (o.geometry) o.geometry.userData._shared = true; };
  head.traverse(markShared); segTpls.forEach(sg => sg.traverse(markShared));
  _kirinCache = { head, segTpls, mats: [bodyM, glowM, hornM] };
  return _kirinCache;
}
function buildKirinDragon() {
  const tpl = _getKirinTemplate(), grp = new THREE.Group();
  const head = tpl.head.clone(true);
  const skullShell = mesh('sph', fx.mat('shell'), null, 1.75);
  skullShell.material.uniforms.uCol.value.copy(COL.bolt); skullShell.material.uniforms.uPow.value = 1.6; skullShell.material.uniforms.uK.value = 3.2;
  skullShell.scale.set(1.05, .92, 1.65);
  head.add(skullShell);
  grp.add(head);
  const segs = tpl.segTpls.map(st => { const sg = st.clone(true); grp.add(sg); return sg; });
  return { grp, head, segs, dispose() { grp.traverse(disposeMeshSafe); } };
}
const _woodSpikeCache = { plain: [], flower: [] };
function _makeWoodSpikeTemplate(flower = false) {
  const h = 3.2, r = .38;
  const M = getMokuMats(), g = new THREE.Group();
  const bendX = rnd(-.42, .42), bendZ = rnd(-.42, .42);
  const pts = [
    V3(0, -.25, 0),
    V3(bendX * .35, h * .28, bendZ * .35),
    V3(bendX * .85, h * .62, bendZ * .85),
    V3(bendX * .55 + rnd(-.25, .25), h, bendZ * .55 + rnd(-.25, .25))
  ];
  const trunkGeo = taperedTube(pts, r * 1.05, r * .12, 12, 8, 1.55, 5);
  trunkGeo.userData._shared = true;
  const trunk = new THREE.Mesh(trunkGeo, M.bark);
  trunk.castShadow = false; trunk.receiveShadow = true;
  g.add(trunk);
  for (let i = 0; i < 2; i++) {
    const a0 = i * Math.PI + rnd(-.4, .4), vh = h * rnd(.52, .84);
    const vpts = [];
    for (let s = 0; s <= 5; s++) {
      const u = s / 5, ang = a0 + u * 3.6, rr = lerp(r * 1.15, r * .42, u);
      vpts.push(V3(lerp(0, bendX * .7, u) + Math.cos(ang) * rr, u * vh, lerp(0, bendZ * .7, u) + Math.sin(ang) * rr));
    }
    const vGeo = taperedTube(vpts, r * .28, r * .06, 9, 6);
    vGeo.userData._shared = true;
    g.add(new THREE.Mesh(vGeo, i ? M.barkDark : M.bark));
  }
  const bAng = rnd(TAU), by = h * rnd(.45, .68);
  const brGeo = taperedTube([
    V3(bendX * .5, by, bendZ * .5),
    V3(bendX * .5 + Math.cos(bAng) * r * 2.1, by + h * .16, bendZ * .5 + Math.sin(bAng) * r * 2.1),
    V3(bendX * .5 + Math.cos(bAng) * r * 3.4, by + h * .30, bendZ * .5 + Math.sin(bAng) * r * 3.4)
  ], r * .34, r * .07, 7, 5);
  brGeo.userData._shared = true;
  g.add(new THREE.Mesh(brGeo, M.barkDark));
  const top = pts[3];
  if (flower) {
    const bl = mkBlossomMesh(1.15);
    bl.position.set(top.x, top.y - .15, top.z);
    bl.rotation.set(rnd(-.25, .25), rnd(TAU), rnd(-.25, .25));
    g.add(bl);
  } else {
    const lGeo = new THREE.PlaneGeometry(r * 3.6, r * 3.6);
    lGeo.userData._shared = true;
    for (let k = 0; k < 3; k++) {
      const lm = new THREE.Mesh(lGeo, M.leaf);
      lm.position.set(top.x + rnd(-r * .5, r * .5), top.y - r * .5, top.z + rnd(-r * .5, r * .5));
      lm.rotation.set(rnd(-.5, .5), k * 1.05 + rnd(-.3, .3), rnd(-.4, .4));
      g.add(lm);
    }
  }
  mergeStaticGroup(g, null, true);
  return g;
}
function buildWoodSpike(h = 3.2, r = .38, opts = {}) {
  const bucket = opts.flower ? _woodSpikeCache.flower : _woodSpikeCache.plain;
  while (bucket.length < 3) bucket.push(_makeWoodSpikeTemplate(!!opts.flower));
  const clone = bucket[(Math.random() * bucket.length) | 0].clone(true);
  clone.scale.set(r / .38, h / 3.2, r / .38);
  return clone;
}
let _woodDragonCache = null;
function _getWoodDragonTemplate() {
  if (_woodDragonCache) return _woodDragonCache;
  const M = getMokuMats();
  const head = new THREE.Group();
  const skull = new THREE.Mesh(new THREE.SphereGeometry(1.38, 14, 10), M.bark); skull.scale.set(1.05, .88, 1.55);
  const snout = new THREE.Mesh(taperedTube([V3(0, .18, .6), V3(0, .24, 2.2), V3(0, .08, 3.8)], .95, .36, 10, 9, 1.0, 6), M.bark);
  const jaw = new THREE.Mesh(taperedTube([V3(0, -.38, .5), V3(0, -.76, 1.95), V3(0, -.88, 3.25)], .68, .24, 8, 8, 1.0, 4), M.barkDark);
  head.add(skull, snout, jaw);
  const eyeGeo = new THREE.SphereGeometry(.28, 10, 8);
  for (const s of [-1, 1]) {
    const brow = new THREE.Mesh(taperedTube([V3(s * .42, .68, 1.8), V3(s * .95, .86, 1.15), V3(s * 1.05, .62, .2)], .22, .12, 6, 5), M.barkDark);
    const eye = new THREE.Mesh(eyeGeo, M.eyeGlow);
    eye.position.set(s * .76, .46, 1.32);
    const horn = new THREE.Mesh(taperedTube([V3(s * .58, .72, .1), V3(s * 1.3, 1.85, -1.2), V3(s * 1.95, 2.75, -2.9), V3(s * 2.15, 3.4, -4.3)], .28, .05, 12, 7, 1.2, 4), M.carvedWood);
    const tine = new THREE.Mesh(taperedTube([V3(s * 1.3, 1.85, -1.2), V3(s * 2.2, 2.15, -1.9), V3(s * 2.65, 2.8, -2.4)], .15, .04, 7, 5), M.carvedWood);
    const barbel = new THREE.Mesh(taperedTube([V3(s * .56, -.08, 2.85), V3(s * 1.6, -.35, 2.3), V3(s * 2.45, .25, 1.0), V3(s * 2.85, -.3, -.8)], .13, .03, 10, 6), M.barkDark);
    head.add(brow, eye, horn, tine, barbel);
  }
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI * .7 + i / 6 * Math.PI * 1.4;
    const sp = new THREE.Mesh(taperedTube([V3(Math.sin(a) * .9, Math.cos(a) * .8, -.4), V3(Math.sin(a) * 1.8, Math.cos(a) * 1.65, -1.9)], .24, .04, 6, 5), i % 2 ? M.barkDark : M.carvedWood);
    head.add(sp);
  }
  const segTpls = [];
  for (let i = 0; i < 16; i++) {
    const t = i / 15, r = lerp(1.18, .28, t * t * .62 + t * .38);
    const sg = new THREE.Group();
    const core = new THREE.Mesh(new THREE.CylinderGeometry(r * .88, r * 1.08, r * 2.15, 10), i % 2 ? M.bark : M.barkDark);
    core.rotation.x = Math.PI / 2;
    const collar = new THREE.Mesh(new THREE.TorusGeometry(r * .98, r * .16, 6, 12), M.carvedWood);
    collar.position.z = r * .45;
    const spine = new THREE.Mesh(taperedTube([V3(0, r * .7, .4), V3(0, r * 1.65, -.3), V3(0, r * 2.0, -1.1)], r * .24, .04, 6, 5), M.jade);
    sg.add(core, collar, spine);
    segTpls.push(sg);
  }
  const markShared = o => { if (o.geometry) o.geometry.userData._shared = true; };
  head.traverse(markShared); segTpls.forEach(sg => sg.traverse(markShared));
  _woodDragonCache = { head, segTpls };
  return _woodDragonCache;
}
function buildWoodDragon() {
  const tpl = _getWoodDragonTemplate(), grp = new THREE.Group();
  const head = tpl.head.clone(true); grp.add(head);
  const segs = tpl.segTpls.map(st => { const sg = st.clone(true); grp.add(sg); return sg; });
  return { grp, head, segs, dispose() { grp.traverse(disposeMeshSafe); } };
}
let _hoteiGeosCache = null;
function _getHoteiGeos() {
  if (_hoteiGeosCache) return _hoteiGeosCache;
  const g = {
    forearm: taperedTube([V3(0, -1.6, .35), V3(0, .5, .15), V3(0, 2.0, 0)], .85, .62, 8, 8, 1.3, 5),
    palm: new THREE.SphereGeometry(1.15, 12, 10),
    sig: new THREE.RingGeometry(.38, .52, 16),
    p1L: new THREE.CapsuleGeometry(.19, 1.15 * .7, 5, 8),
    p1S: new THREE.CapsuleGeometry(.19, .95 * .7, 5, 8),
    p2L: new THREE.CapsuleGeometry(.15, 1.15 * .55, 5, 8),
    p2S: new THREE.CapsuleGeometry(.15, .95 * .55, 5, 8),
    tp1: new THREE.CapsuleGeometry(.22, .75, 5, 8),
  };
  for (const k in g) g[k].userData._shared = true;
  return _hoteiGeosCache = g;
}
let _myojinTplCache = null;
function _getMyojinTemplate() {
  if (_myojinTplCache) return _myojinTplCache;
  const M = getMokuMats(), g = new THREE.Group();
  const postGeo = new THREE.CylinderGeometry(.28, .36, 4.9, 16);
  const baseGeo = new THREE.CylinderGeometry(.42, .48, .65, 14);
  const collarGeo = new THREE.CylinderGeometry(.34, .34, .18, 14);
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, M.toriiRed); post.position.set(s * 2.15, 2.45, 0); post.rotation.z = s * .035;
    const base = new THREE.Mesh(baseGeo, M.toriiDark); base.position.set(s * 2.22, .32, 0);
    const collar = new THREE.Mesh(collarGeo, M.toriiDark); collar.position.set(s * 2.06, 4.78, 0);
    g.add(post, base, collar);
  }
  const nuki = new THREE.Mesh(new THREE.BoxGeometry(5.6, .34, .26), M.toriiRed); nuki.position.set(0, 3.85, 0); g.add(nuki);
  const wedgeGeo = new THREE.BoxGeometry(.16, .52, .32);
  for (const s of [-1, 1]) { const w = new THREE.Mesh(wedgeGeo, M.toriiDark); w.position.set(s * 2.08, 3.85, 0); g.add(w); }
  for (const [mat, w, h, d, y, curve] of [[M.toriiRed, 6.8, .38, .44, 4.92, .42], [M.toriiDark, 7.4, .26, .66, 5.26, .54]]) {
    const bg = new THREE.BoxGeometry(w, h, d, 20, 1, 1), bp = bg.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const u = bp.getX(i) / (w * .5);
      bp.setY(i, bp.getY(i) + curve * Math.pow(Math.abs(u), 2.3));
      bp.setX(i, bp.getX(i) + bp.getY(i) * .12 * Math.sign(u) * Math.pow(Math.abs(u), 6));
    }
    bg.computeVertexNormals();
    const bm = new THREE.Mesh(bg, mat); bm.position.y = y; g.add(bm);
  }
  const plq = new THREE.Mesh(new THREE.BoxGeometry(.68, .92, .22), M.toriiDark); plq.position.set(0, 4.38, .08);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(.76, 1.0, .14), M.gold); trim.position.set(0, 4.38, .04);
  g.add(plq, trim);
  const sealRing = new THREE.Mesh(new THREE.TorusGeometry(2.8, .12, 8, 28), M.gold);
  sealRing.name = 'sealRing'; sealRing.rotation.x = Math.PI / 2; sealRing.position.y = .15; sealRing.visible = false;
  g.add(sealRing);
  mergeStaticGroup(g, new Set([sealRing]), true);
  g.traverse(o => { if (o.geometry) o.geometry.userData._shared = true; });
  return _myojinTplCache = g;
}
let _senjuCache = null;
function _getSenjuTemplate() {
  if (_senjuCache) return _senjuCache;
  const M = getMokuMats(), statue = new THREE.Group();
  const ped = new THREE.Mesh(new THREE.LatheGeometry([
    new THREE.Vector2(5.4, 0), new THREE.Vector2(5.8, .8), new THREE.Vector2(4.6, 1.9), new THREE.Vector2(5.2, 2.7), new THREE.Vector2(4.2, 3.2)
  ], 18), M.barkDark);
  statue.add(ped);
  const petalGeo = new THREE.SphereGeometry(1.35, 8, 6);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * TAU, lp = new THREE.Mesh(petalGeo, M.carvedWood);
    lp.scale.set(.75, 1.35, .28); lp.position.set(Math.sin(a) * 4.8, 2.1, Math.cos(a) * 4.8); lp.rotation.set(.32, a, 0);
    statue.add(lp);
  }
  const torso = new THREE.Mesh(new THREE.LatheGeometry([
    new THREE.Vector2(4.1, 3.0), new THREE.Vector2(3.5, 5.2), new THREE.Vector2(2.8, 7.6),
    new THREE.Vector2(3.9, 10.6), new THREE.Vector2(3.4, 12.0), new THREE.Vector2(1.4, 12.6)
  ], 16), M.carvedWood);
  statue.add(torso);
  const sash = new THREE.Mesh(new THREE.TorusGeometry(3.45, .42, 8, 20), M.gold);
  sash.position.set(0, 8.8, .35); sash.rotation.set(.55, .2, .62); statue.add(sash);
  const pHandGeo = new THREE.SphereGeometry(.68, 10, 8);
  for (const s of [-1, 1]) {
    const pArm = new THREE.Mesh(taperedTube([V3(s * 3.5, 11.0, .2), V3(s * 3.8, 7.8, 1.8), V3(s * .65, 8.6, 3.6)], .72, .48, 10, 8), M.carvedWood);
    const pHand = new THREE.Mesh(pHandGeo, M.gold);
    pHand.scale.set(.38, 1.35, .72); pHand.position.set(s * .28, 9.6, 3.85);
    statue.add(pArm, pHand);
  }
  const headG = new THREE.Group(); headG.position.set(0, 14.3, .2);
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(2.05, 16, 14), M.carvedWood); cranium.scale.set(.92, 1.15, .96);
  const ushnisha = new THREE.Mesh(new THREE.SphereGeometry(1.05, 12, 10), M.gold); ushnisha.position.set(0, 2.25, -.15); ushnisha.scale.set(1, .88, 1);
  const crownBand = new THREE.Mesh(new THREE.TorusGeometry(1.72, .22, 8, 20), M.gold); crownBand.rotation.x = Math.PI / 2; crownBand.position.y = 1.25;
  const urna = new THREE.Mesh(new THREE.SphereGeometry(.26, 10, 8), M.stamen); urna.position.set(0, .55, 1.92);
  headG.add(cranium, ushnisha, crownBand, urna);
  const earGeo = new THREE.CapsuleGeometry(.28, 1.35, 5, 8), eyeGeo = new THREE.BoxGeometry(.65, .14, .18);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, M.carvedWood); ear.position.set(s * 1.95, -.25, -.1); headG.add(ear);
    const eye = new THREE.Mesh(eyeGeo, M.stamen); eye.position.set(s * .72, .15, 1.85); eye.rotation.z = s * -.12; headG.add(eye);
  }
  statue.add(headG);
  const haloOuter = new THREE.Mesh(new THREE.TorusGeometry(8.6, .34, 8, 36), M.gold); haloOuter.name = 'haloOuter'; haloOuter.position.set(0, 12.6, -1.6);
  const haloInner = new THREE.Mesh(new THREE.TorusGeometry(6.2, .22, 8, 28), M.gold); haloInner.name = 'haloInner'; haloInner.position.set(0, 12.6, -1.5);
  statue.add(haloOuter, haloInner);
  const fanFistGeo = new THREE.SphereGeometry(.55, 8, 6);
  for (let ringIdx = 0; ringIdx < 2; ringIdx++) {
    const nArms = ringIdx === 0 ? 16 : 20, rad = ringIdx === 0 ? 7.6 : 11.2, zOff = ringIdx === 0 ? -1.4 : -2.6;
    for (let i = 0; i < nArms; i++) {
      const ang = -Math.PI * .74 + i / (nArms - 1) * Math.PI * 1.48;
      const sx = Math.sin(ang), cy = Math.cos(ang);
      const armGeo = taperedTube([
        V3(sx * 3.2, 10.2 + cy * 2.2, zOff),
        V3(sx * rad * .72, 10.5 + cy * rad * .68, zOff + .45),
        V3(sx * rad, 10.6 + cy * rad, zOff + 1.1)
      ], .46, .28, 8, 6);
      const armM = new THREE.Mesh(armGeo, (i + ringIdx) % 2 ? M.carvedWood : M.gold);
      const fist = new THREE.Mesh(fanFistGeo, M.gold);
      fist.scale.set(1.1, .9, 1.2); fist.position.set(sx * rad, 10.6 + cy * rad, zOff + 1.25);
      statue.add(armM, fist);
    }
  }
  statue.traverse(o => { if (o.geometry) o.geometry.userData._shared = true; });
  const fistGeos = { knuckles: new THREE.SphereGeometry(1.1, 10, 8), wrist: new THREE.CylinderGeometry(.75, .95, 2.6, 10) };
  fistGeos.knuckles.userData._shared = fistGeos.wrist.userData._shared = true;
  return _senjuCache = { statueTpl: statue, fistGeos };
}
function spawnPurpleProjectile(start, dir, pct) {
  const coreSc = 1.6 + pct * 1.8, hitR = 4.2 + pct * 3.4, spd = 25 + pct * 8;
  const initDmg = 155 + pct * 235, tickDmg = 56 + pct * 82, finDmg = 175 + pct * 285, finR = 6.8 + pct * 6.0;
  const g = new THREE.Group();
  const core = mesh('sph', fx.mat('hole'), null, coreSc);
  const inner = mesh('sph', fx.mat('shell'), null, coreSc * 1.24);
  const sh = mesh('sph', fx.mat('shell'), null, coreSc * 1.58);
  const d1 = mesh('plane', fx.mat('disk'), null, coreSc * 2.85);
  const d2 = mesh('plane', fx.mat('disk'), null, coreSc * 2.35);
  const d3 = mesh('plane', fx.mat('disk'), null, coreSc * 1.95);
  core.material.uniforms.uCol.value.copy(COL.purpleHot); core.material.uniforms.uK.value = 1.5;
  inner.material.uniforms.uCol.value.copy(COL.white); inner.material.uniforms.uPow.value = 1.6;
  sh.material.uniforms.uCol.value.copy(COL.purple); sh.material.uniforms.uPow.value = 1.8;
  d1.material.uniforms.uCol.value.copy(COL.purple); d1.material.uniforms.uCore.value.copy(COL.purpleHot);
  d2.material.uniforms.uCol.value.copy(COL.purpleHot); d2.material.uniforms.uCore.value.copy(COL.white);
  d3.material.uniforms.uCol.value.copy(COL.void); d3.material.uniforms.uCore.value.copy(COL.redHot);
  g.add(core, inner, sh, d1, d2, d3);
  const cur = start.clone(); g.position.copy(cur);
  const lt = flashLight(cur, COL.purple, 380 + pct * 220, 3.4, g.position, 3); const ltId = lt?.id; if (lt) lt.hold = true;
  const w = warp(g.position, 1.4 + pct * .7, 2.6 + pct * 1.6, 1.8 + pct * .6, 2.8, 1);
  const hitSet = new Set(); let tick = 0, trail = 0, ringT = 0;
  const trailZones = [];
  const zLife = 4.4 * mods.fuseDur;
  fx.add(g, 2.5, (k, dt, f) => {
    if (Math.hypot(cur.x, cur.z) > ARENA + 12) { f.dead = true; return; }
    cur.addScaledVector(dir, spd * dt); g.position.copy(cur);
    const rt = G.uReal.value;
    faceCam(d1); d1.rotateZ(rt * 13);
    faceCam(d2); d2.rotateX(1.05); d2.rotateZ(-rt * 16);
    faceCam(d3); d3.rotateY(.95); d3.rotateZ(rt * 19);
    const fade = 1 - smooth(.88, 1, k);
    inner.material.uniforms.uK.value = (2.4 + pct * .8) * fade;
    sh.material.uniforms.uK.value = (3.4 + pct * 1.0) * fade;
    if (Math.random() < .85) {
      const a = dirR(V3()).multiplyScalar(coreSc * 1.45), b = dirR(V3()).multiplyScalar(coreSc * 1.45);
      bolts.add(cur.clone().add(a), cur.clone().add(b), { w: .18 + pct * .12, life: .11, col: Math.random() < .4 ? COL.white : COL.purpleHot, k: 6, forks: 1 });
    }
    if ((ringT -= dt) <= 0) {
      ringT = .14;
      const rg = mesh('sph', fx.mat('shell'), cur.clone(), coreSc * .9);
      rg.material.uniforms.uCol.value.copy(COL.purpleHot); rg.material.uniforms.uPow.value = 2.6;
      fx.add(rg, .32, rk => { rg.scale.setScalar(coreSc * (.9 + rk * 2.4)); rg.material.uniforms.uK.value = 2.8 * (1 - rk); });
    }
    for (let i = 0; i < 6; i++) {
      dirR(_d).multiplyScalar(rnd(.8, coreSc * 1.85));
      PT.add(cur.x + _d.x, cur.y + _d.y, cur.z + _d.z, -dir.x * 3 + rnd(-2, 2), rnd(-1.5, 2.5), -dir.z * 3 + rnd(-2, 2), rnd(.32, .68), .44 + pct * .18, .05, P_GLOW, i % 2 ? COL.purpleHot : COL.white, 7, COL.purple, .8, 1);
    }
    for (const orb of orbs) if (!orb.dead && orb.p.distanceTo(cur) < hitR + .8) orb.dead = true;
    if ((tick -= dt) <= 0) {
      tick = .08;
      for (const e of near(cur, hitR)) {
        if (!hitSet.has(e)) { hitSet.add(e); hurt(e, initDmg, { fuse: true, col: COL.purple, stun: .85, knock: 15, lift: 3.8 }); }
        else hurt(e, tickDmg, { fuse: true, col: COL.purple, stun: .5, knock: 12, lift: 2.6 });
      }
    }
    if ((trail -= dt) <= 0) {
      trail = .12;
      const zp = ground(cur);
      decals.add(D_CRACK, zp.x, zp.z, 5.6 + pct * 3.2, zLife, COL.purple, Math.random());
      decals.add(D_SCORCH, zp.x, zp.z, 5.0 + pct * 2.8, zLife, COL.purple);
      trailZones.push({ p: V3(zp.x, .8, zp.z), life: zLife, tick: .18 });
    }
    feel.trauma = Math.max(feel.trauma, (.28 + pct * .15) * falloff(cur));
  }, () => {
    w.dead = true; if (lt && lt.id === ltId) { lt.hold = false; lt.life = .25; }
    voidBlast(cur.clone(), finR, COL.purple, COL.purpleHot);
    blast(cur, finR, finDmg, { fuse: true, knock: 18, lift: 6.5, stun: 1.0, col: COL.purple });
    if (trailZones.length) {
      const zRad = 3.2 + pct * 1.5, zDmg = 22 + pct * 18;
      fx.add(new THREE.Group(), zLife, (zk, zdt, zf) => {
        let aliveZ = 0;
        for (let i = trailZones.length - 1; i >= 0; i--) {
          const z = trailZones[i]; z.life -= zdt;
          if (z.life <= 0) { trailZones.splice(i, 1); continue; }
          aliveZ++;
          if (Math.random() < .22) PT.add(z.p.x + rnd(-2.5, 2.5), .15, z.p.z + rnd(-2.5, 2.5), rnd(-.4, .4), rnd(1.0, 2.8), rnd(-.4, .4), rnd(.45, .85), .24, .05, P_GLOW, COL.purpleHot, 4.5, COL.purple, .4, 1);
          if ((z.tick -= zdt) <= 0) { z.tick = .30; blast(z.p, zRad, zDmg, { fuse: true, col: COL.purple, quiet: true }); }
        }
        if (!aliveZ) zf.dead = true;
      });
    }
  });
}

/* ---------- twenty-one fusions ---------- */
const FUSE = {
  '0-1'() {                      // Dragonvein Ray
    hands.auto = false; hands.go('dragonBeam', .12, 1, 0); hands.tremble = 1; const T = 1.55, g = new THREE.Group(), a = mesh('cyl', fx.mat('beam')), b = mesh('cyl', fx.mat('beam')); a.material.uniforms.uCol.value.set(1, .22, .05); a.material.uniforms.uCore.value.set(1, .80, .55); b.material.uniforms.uCol.value.set(.5, .62, 1); b.material.uniforms.uCore.value.set(1, 1, 1); b.material.uniforms.uW.value = .9; g.add(a, b); const lt = flashLight(V3(), C(1, .55, .3), 170, T + .2, V3(), 3); const ltId = lt?.id; if (lt) lt.hold = true; let tick = 0, tr = 0; const stop = sfx.beam(T); player.rooted = T;
    const end01 = () => { stop(); hands.auto = true; hands.tremble = 0; hands.go(hands.rest(), .3, 0); if (lt && lt.id === ltId) { lt.hold = false; lt.life = .1; } };
    fx.add(g, T, (k, dt, f) => { const p = handPoint().addScaledVector(FW, .3), L0 = 36; let L = L0; if (FW.y < 0) L = Math.min(L, p.y / -FW.y); const q = p.clone().addScaledVector(FW, L), en = Math.min(1, f.t * 9) * (1 - smooth(.86, 1, k)); g.position.copy(p); g.lookAt(q); a.scale.set(.62 * en, .62 * en, L); b.scale.set(.30 * en, .30 * en, L); a.material.uniforms.uLen.value = b.material.uniforms.uLen.value = L; feel.fov = Math.max(feel.fov, 5); feel.trauma = Math.max(feel.trauma, .30); feel.aberr = .5; hands.kick = .5; hands.energy = 1.8;
      if (lt?.follow) lt.follow.copy(p).addScaledVector(FW, Math.min(L * .6, 9)); burst(3, q, { t: P_FLAME, a: COL.hot, ka: 4, b: COL.ember, kb: .8, add: .9, s0: .6, s1: 1.2, e: 1.8, v0: 1, v1: 5, g: -3, l0: .2, l1: .5, up: 1 }); burst(3, q, { t: P_SPARK, a: COL.hot, ka: 9, b: COL.bolt, kb: 2, s0: .03, s1: .07, e: .01, v0: 4, v1: 14, g: 12, st: .5, l0: .3, l1: .8, up: 1 });
      if (Math.random() < .5) { const s = rnd(2, L * .8); bolts.add(p.clone().addScaledVector(FW, s), p.clone().addScaledVector(FW, Math.min(L, s + rnd(3, 8))).add(dirR().multiplyScalar(.9)), { w: .06, life: .10, k: 3 }); } if ((tr -= dt) < 0 && L < L0) { tr = .055; decals.add(D_SCORCH, q.x, q.z, 2.2, 7, COL.fire); }
      if ((tick -= dt) < 0) { tick = .10; for (const e of yok) { if (e.dead) continue; e.center(_v1); const s = clamp(_v2.subVectors(_v1, p).dot(FW), 0, L); if (_v2.copy(p).addScaledVector(FW, s).distanceTo(_v1) < e.r + 1.05 + e.h * .12) hurt(e, 17, { fuse: true, dir: FW, knock: 2.6, burn: 3, stun: .15, col: COL.fire }); } } }, end01, end01);
  },
  '0-2'() {                      // Boiling Earth
    hands.play([['lavaSeal', .12, 1, 0], ['hold', .22], ['geyserSnap', .14, 1, 0], ['hold', .42]]); let L = yok.filter(e => !e.dead && e.pos.distanceTo(player.pos) < 24).sort((a, b) => a.pos.distanceTo(player.pos) - b.pos.distanceTo(player.pos)).slice(0, 6).map(e => ground(e.pos)); const a = ground(aim(22).p); while (L.length < 4) L.push(ground(V3(a.x + rnd(-3.5, 3.5), 0, a.z + rnd(-3.5, 3.5)))); sfx.rumble();
    L.forEach((p, i) => { decals.add(D_CRACK, p.x, p.z, 4, 5, COL.fire, Math.random()); decals.add(D_WARN, p.x, p.z, 3.2, .40 + i * .07, COL.fire, .7); after(.40 + i * .07, () => { const m = mesh('cyl', fx.mat('pillar'), p); m.rotation.x = -Math.PI / 2; m.scale.set(1.1, 1.1, .1); fx.add(m, 1.15, k => { const h = easeOut(clamp(k * 4)); m.scale.set(1.0 + k * .8, 1.0 + k * .8, 9.5 * h); m.material.uniforms.uK.value = 1.5 * (1 - smooth(.55, 1, k)); }); const q = V3(p.x, .4, p.z); burst(16, q, { t: P_SMOKE, a: COL.steam, ka: .7, b: COL.steam, kb: .25, add: .45, s0: .8, s1: 1.4, e: 3.2, v0: 1, v1: 4, drag: 1, g: -3, l0: .7, l1: 1.6, dir: V3(0, 1, 0), dv: 7, up: 1 }); burst(12, q, { t: P_SPARK, a: COL.white, ka: 3, b: COL.steam, kb: 1, s0: .04, s1: .08, e: .02, v0: 3, v1: 7, g: 13, st: .3, l0: .7, l1: 1.4, dir: V3(0, 1, 0), dv: 9, up: 1 }); debris.add(6, q, 5, 11, .20, C(.10, .10, .105)); decals.add(D_SHOCK, p.x, p.z, 6, .4, COL.steam, 2); flashLight(V3(p.x, 1, p.z), C(1, .62, .4), 90, .45); warp(q, .3, 3.4, .7, .4); shake(.22 * falloff(p)); sfx.geyser(p); blast(V3(p.x, .9, p.z), 2.3, 62, { fuse: true, lift: 10.5, burn: 3, stun: 1.1, col: COL.steam }); }); });
  },
  '0-3'() {                      // Kajukai Kōrin (Blooming Crimson-Pollen Forest)
    hands.play([['forestSeal', .12, 1, 0], ['hold', .24], ['pollenBloom', .14, 1, 0], ['hold', .40]]); sfx.mokutonVoice();
    const p = ground(aim(28, .12).p), R = 10.0, dur = 5.5 * mods.fuseDur;
    hud.announce('花', 'Kajukai Kōrin', 2.0, 'Advent of a World of Flowering Trees');
    decals.add(D_CRACK, p.x, p.z, R * 1.9, dur, COL.wood, Math.random());
    const fg = new THREE.Group(), trees = [];
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * TAU + rnd(-.2, .2), rr = rnd(2.2, R * .78), h = rnd(3.8, 6.4);
      const t = buildWoodSpike(h, rnd(.40, .62), { flower: true });
      t.position.set(Math.cos(a) * rr, -h, Math.sin(a) * rr);
      t.rotation.set(rnd(-.16, .16), rnd(TAU), rnd(-.16, .16));
      fg.add(t); trees.push({ t, h, delay: i * .04 });
    }
    fg.position.copy(p);
    let tick = .2;
    fx.add(fg, dur, (k, dt, f) => {
      for (const o of trees) {
        const up = easeOut(clamp((f.t - o.delay) * 2.8)), down = smooth(.85, 1, k);
        o.t.position.y = lerp(-o.h, -.1, up) - down * o.h;
      }
      for (let i = 0; i < 4; i++) {
        const a = rnd(TAU), rr = rnd(0, R);
        PT.add(p.x + Math.cos(a) * rr, rnd(.5, 4.2), p.z + Math.sin(a) * rr, rnd(-1.4, 1.4), rnd(.6, 2.2), rnd(-1.4, 1.4), rnd(.7, 1.3), .45, .9, P_SMOKE, COL.red, 1.6, COL.gold, .8, .55, { turb: 1.4 });
        if (i === 0) PT.add(p.x + Math.cos(a) * rr, rnd(1.5, 5.2), p.z + Math.sin(a) * rr, rnd(-1.8, 1.8), rnd(-.6, .8), rnd(-1.8, 1.8), rnd(1.1, 2.0), .28, .22, P_PETAL, COL.redHot, 1.8, COL.gold, .9, .8, { turb: 1.8 });
      }
      if ((tick -= dt) <= 0) {
        tick = .35;
        for (const e of near(p, R)) hurt(e, 18, { fuse: true, burn: 2.5, slow: 1.5, col: COL.red, quiet: true });
      }
    });
    sfx.woodCrack(p); shake(.45 * falloff(p));
  },
  '0-5'() {                      // Crimson Cyclone
    hands.play([['slashA', .10, 1, 0], ['slashB', .12, 1, 0], ['cycloneSwirl', .12, 1, 0], ['hold', .40]]); const p = ground(player.pos.clone().addScaledVector(V3(FW.x, 0, FW.z).normalize(), 4.5)), g = new THREE.Group(), Ls = [[1.7, 8.5], [1.15, 9.5], [2.5, 6.0]].map(([r, h], i) => { const m = mesh('funnel', fx.mat('funnel')); m.material.uniforms.uSeed.value = i * .37; m.scale.set(r, h, r); g.add(m); return m; }); g.position.copy(p); const lt = flashLight(V3(p.x, 2, p.z), C(1, .30, .07), 85, 6, V3(), 3); const ltId = lt?.id; if (lt) lt.hold = true; const stop = sfx.cyclone(5.6); let tick = 0, sc = 0; const v = V3(FW.x, 0, FW.z).normalize().multiplyScalar(4);
    const end05 = () => { stop(); if (lt && lt.id === ltId) { lt.hold = false; lt.life = .2; } };
    fx.add(g, 5.6, (k, dt) => { let n = null, bestD2 = pvp.active ? 256 : Infinity; for (let i = 0; i < yok.length; i++) { const e = yok[i]; if (e.dead) continue; const dx = e.pos.x - p.x, dz = e.pos.z - p.z, d2 = dx * dx + dz * dz; if (d2 < bestD2) { bestD2 = d2; n = e; } } if (n) v.lerp(_v1.subVectors(n.pos, p).setY(0).normalize().multiplyScalar(5.2), 1 - Math.exp(-2 * dt)); p.addScaledVector(v, dt); clampArena(p); g.position.copy(p); const en = smooth(0, .07, k) * (1 - smooth(.88, 1, k)); g.scale.set(en, .3 + .7 * en, en); Ls.forEach(m => m.material.uniforms.uK.value = en * 1.1); if (lt?.follow) lt.follow.set(p.x, 2.4, p.z);
      for (let i = 0; i < 3; i++) { const a = rnd(TAU), y = rnd(.1, 6), r = .5 + y * .34, s = 9; PT.add(p.x + Math.cos(a) * r, y, p.z + Math.sin(a) * r, -Math.sin(a) * s + v.x, 3, Math.cos(a) * s + v.z, rnd(.25, .6), .7, .2, P_FLAME, COL.hot, 3.2, COL.ember, .5, .9); } PT.add(p.x + rnd(-2, 2), rnd(0, 3), p.z + rnd(-2, 2), rnd(-4, 4), rnd(3, 8), rnd(-4, 4), rnd(.8, 1.6), .06, .01, P_GLOW, COL.hot, 7, COL.ember, 1, 1, { turb: 2 });
      if ((sc -= dt) < 0) { sc = .22; decals.add(D_SCORCH, p.x, p.z, 3.4, 6, COL.fire); } feel.trauma = Math.max(feel.trauma, .16 * falloff(p)); for (const e of yok) { if (e.dead) continue; const dx = p.x - e.pos.x, dz = p.z - e.pos.z, L = Math.hypot(dx, dz) || 1; if (L < 7) { const q = 26 * (1 - L / 7) * dt / e.K.mass; const fx = (dx / L * .8 - dz / L * .9) * q, fz = (dz / L * .8 + dx / L * .9) * q; if (e.isPvp) pvp.pushOppForce(fx * 1.25, fz * 1.25, 0, 'pull'); else { e.imp.x += fx; e.imp.z += fz; } } }
      if ((tick -= dt) < 0) { tick = .24; blast(_v2.set(p.x, 1.5, p.z), 2.9, 17, { fuse: true, burn: 3, stun: .2, lift: 2.6, col: COL.fire, quiet: Math.random() < .5 }); } }, end05, end05);
  },
  '0-6'() {                      // Falling Star
    hands.play([['meteorCall', .14, 1, 0], ['hold', .38], ['crush', .12, 1, 0], ['hold', .42]]); const a = aim(34, .12), p = ground(a.e ? a.e.pos : a.p); decals.add(D_SEAL, p.x, p.z, 15, 1.9, COL.fire, 1.5); sfx.summon(); const g = new THREE.Group(), r = mesh('ball', fx.mat('fire'), null, 2.0), r2 = mesh('ball', fx.mat('fire'), null, 1.55); r2.material.uniforms.uCol.value.set(.9, .16, .40); r.material.uniforms.uSeed.value = .4; g.add(r2, r); const from = V3(p.x - MOON.x * 26 + 8, 46, p.z + 4), lt = flashLight(from, C(1, .45, .2), 480, 1.5, g.position, 3); const ltId = lt?.id; if (lt) lt.hold = true;
    g.visible = false; fx.add(g, 1.18, (k, dt, f) => { const t = clamp((f.t - .40) / .78); g.visible = t > 0; const e = t * t; g.position.lerpVectors(from, p, e); if (t > 0) { for (let i = 0; i < 6; i++) { dirR(_d).multiplyScalar(1.5); PT.add(g.position.x + _d.x, g.position.y + _d.y, g.position.z + _d.z, rnd(-1, 1), rnd(4, 10), rnd(-1, 1), rnd(.4, .9), 2.2, .8, P_FLAME, COL.hot, 3.4, COL.ember, .5, .9); } PT.add(g.position.x, g.position.y, g.position.z, rnd(-1, 1), 3, rnd(-1, 1), 1.4, 1.6, 4, P_SMOKE, C(.12, .05, .03), 1, COL.smoke, .7, 0); feel.trauma = Math.max(feel.trauma, .5 * t * falloff(p) + .1); } },
      () => { if (lt && lt.id === ltId) { lt.hold = false; lt.life = .3; } fireBlast(V3(p.x, .4, p.z), 8.2); fireBlast(V3(p.x, 1.6, p.z), 4); voidBlast(V3(p.x, .8, p.z), 6); decals.add(D_CRACK, p.x, p.z, 15, 9, COL.fire, .3); debris.add(34, V3(p.x, .5, p.z), 13, 15, .42, C(.09, .088, .092)); for (let i = 0; i < 26; i++) { const an = i / 26 * TAU; PT.add(p.x + Math.cos(an) * 2, .3, p.z + Math.sin(an) * 2, Math.cos(an) * 17, .8, Math.sin(an) * 17, rnd(.7, 1.2), 1.4, 4.4, P_SMOKE, COL.dust, 1.4, COL.smoke, 1, 0, { drag: 2.4 }); } blast(V3(p.x, 1, p.z), 9, 230, { fuse: true, knock: 17, lift: 9, burn: 5, stun: 1.2, col: COL.fire }); impactFrame(p, COL.fire, .12); hitStop(.10); shake(.95); feel.white = .55; G.uFlash.value = .5; });
  },
  '0-7'(pct = .2) {               // Amaterasu (tap: black flame cone / charge: Kagutsuchi Ray)
    if (amaterasuHand) { handScene.remove(amaterasuHand); amaterasuHand.traverse(c => c.material?.dispose()); amaterasuHand = null; }
    hands.auto = true; hands.tremble = 0;
    hands.play([['amaterasu', .06, 1, 0], ['push2', .08, 1, 0], ['hold', .22]]);
    sfx.amaterasuFire(handPoint());
    if (pct >= .45) {
      // Kagutsuchi Ray: piercing jet-black beam with crimson rim
      const T = .95 + pct * .45;
      hud.announce('天', 'Amaterasu · Kagutsuchi Ray', 1.8, 'Inextinguishable Black Flame Beam');
      const g = new THREE.Group();
      const outer = mesh('cyl', fx.mat('beam')); outer.material.uniforms.uCol.value.copy(COL.amaterasuEdge); outer.material.uniforms.uCore.value.copy(COL.ink); outer.material.uniforms.uW.value = 1.0;
      const coreM = new THREE.MeshBasicMaterial({ color: 0x050204 });
      const inner = new THREE.Mesh(new THREE.CylinderGeometry(.38, .38, 1, 10), coreM); inner.rotation.x = Math.PI / 2; inner.position.z = .5;
      g.add(outer, inner);
      const lt = flashLight(handPoint(), COL.amaterasuEdge, 220, T + .2, V3(), 3); const ltId = lt?.id; if (lt) lt.hold = true;
      impactFrame(null, COL.amaterasuEdge, .10); shake(.65); feel.aberr = .85; feel.fov = 14;
      let tick = 0, tr = 0; const initSet = new Set();
      fx.add(g, T, (k, dt, f) => {
        const p = handPoint().addScaledVector(FW, .4), L = 44, q = p.clone().addScaledVector(FW, L);
        const en = Math.min(1, f.t * 10) * (1 - smooth(.82, 1, k));
        g.position.copy(p); g.lookAt(q);
        const rw = (.85 + pct * .55) * en;
        outer.scale.set(rw * 1.45, rw * 1.45, L); outer.material.uniforms.uLen.value = L; outer.material.uniforms.uK.value = 2.8 * en;
        inner.scale.set(rw * .95, L, rw * .95);
        if (lt?.follow) lt.follow.copy(p).addScaledVector(FW, 10);
        for (let i = 0; i < 4; i++) {
          const s = rnd(2, L * .9), bp = p.clone().addScaledVector(FW, s);
          PT.add(bp.x + rnd(-.6, .6), bp.y + rnd(-.6, .6), bp.z + rnd(-.6, .6), rnd(-1, 1), rnd(1.5, 4.5), rnd(-1, 1), rnd(.32, .62), .85, .25, P_INK, COL.ink, 1, COL.ink, 1, 0);
          if (i % 2 === 0) PT.add(bp.x + rnd(-.5, .5), bp.y + rnd(-.5, .5), bp.z + rnd(-.5, .5), rnd(-1.5, 1.5), rnd(1, 3.5), rnd(-1.5, 1.5), rnd(.24, .48), .6, .15, P_FLAME, COL.amaterasuEdge, 2.8, COL.ink, .6, .7);
        }
        if ((tr -= dt) <= 0) {
          tr = .07;
          const sp = ground(p.clone().addScaledVector(FW, rnd(5, 22)));
          decals.add(D_SCORCH, sp.x, sp.z, 3.4, 6, COL.amaterasuEdge);
        }
        if ((tick -= dt) <= 0) {
          tick = .09;
          for (const e of yok) {
            if (e.dead) continue;
            e.center(_v1);
            const s = clamp(_v2.subVectors(_v1, p).dot(FW), 0, L);
            if (_v2.copy(p).addScaledVector(FW, s).distanceTo(_v1) < e.r + 1.45 + pct * .6) {
              const dmg = initSet.has(e) ? 38 : (initSet.add(e), 95 + pct * 120);
              hurt(e, dmg, { fuse: true, amaterasu: true, col: COL.amaterasuEdge, stun: .35, knock: 5, dir: FW });
            }
          }
        }
        feel.trauma = Math.max(feel.trauma, .24 * en);
      }, () => { coreM.dispose(); inner.geometry.dispose(); if (lt && lt.id === ltId) { lt.hold = false; lt.life = .2; } });
      return;
    }
    // Uncharged Amaterasu: wide cone spray of jet-black flames that burn until death
    hud.announce('天', 'Amaterasu', 1.7, 'Black Flames That Never Die');
    const o = player.pos.clone(), f = FWf().clone(), R = 18;
    const hitSet = new Set();
    impactFrame(null, COL.amaterasuEdge, .08); shake(.45); feel.fov = 10;
    for (let w = 0; w < 8; w++) {
      after(w * .075, () => {
        for (let i = 0; i < 12; i++) {
          const a = Math.atan2(f.x, f.z) + rnd(-.62, .62), s = rnd(10, 22);
          PT.add(o.x + Math.sin(a) * 1.1, rnd(.45, 2.0), o.z + Math.cos(a) * 1.1, Math.sin(a) * s, rnd(-.4, 2.2), Math.cos(a) * s, rnd(.55, 1.05), .85, 2.2, P_INK, COL.ink, 1, COL.ink, 1, 0, { drag: 1.5 });
          if (i % 2 === 0) PT.add(o.x + Math.sin(a) * 1.2, rnd(.5, 1.9), o.z + Math.cos(a) * 1.2, Math.sin(a) * s * 1.05, rnd(.2, 2.4), Math.cos(a) * s * 1.05, rnd(.4, .82), .75, 1.4, P_FLAME, COL.amaterasuEdge, 2.8, COL.ink, .6, .7, { drag: 1.4 });
        }
        const dp = ground(V3(o.x + f.x * (3.5 + w * 1.9), 0, o.z + f.z * (3.5 + w * 1.9)));
        decals.add(D_SCORCH, dp.x, dp.z, 3.8, 7, COL.amaterasuEdge);
        for (const e of yok) {
          if (e.dead || hitSet.has(e)) continue;
          const dx = e.pos.x - o.x, dz = e.pos.z - o.z, L = Math.hypot(dx, dz) || 1;
          if ((L < R && (dx * f.x + dz * f.z) / L > .72) || L < 2.6) {
            hitSet.add(e); hurt(e, 55, { fuse: true, amaterasu: true, col: COL.amaterasuEdge, stun: .45 });
          }
        }
      });
    }
  },
  '1-2'() {                      // Glass Thunder
    hands.play([['stormJudge', .12, 1, 0], ['hold', .34], ['crush', .10, 1, 0], ['hold', .40]]); sfx.summon(); let L = yok.filter(e => !e.dead && e.pos.distanceTo(player.pos) < (pvp.active ? 22 : 30)).slice(0, 9); const pts = L.map(e => ({ e })); const a = ground(aim(20).p); while (pts.length < 4) pts.push({ p: ground(V3(a.x + rnd(-5, 5), 0, a.z + rnd(-5, 5))) }); pts.forEach((o, i) => { const q0 = o.e ? o.e.pos : o.p; decals.add(D_SEAL, q0.x, q0.z, 3.4, .9 + i * .1, COL.ice, 1.3); after(.42 + i * .085, () => { const q = ground(o.e ? o.e.pos : o.p); strike(q, COL.ice, .42); iceBurst(q, 6, 1.0, .9, 2.3, 2.6); decals.add(D_FROST, q.x, q.z, 4.4, 6, COL.frost); blast(V3(q.x, 1, q.z), 1.7, 72, { sign: 2, fuse: true, freeze: 2.8, stun: .6, col: COL.ice }); }); });
  },
  '1-3'() {                      // Mokuryū (Hashirama's Wood Dragon)
    hands.play([['woodDragonSeal', .12, 1, 0], ['hold', .32], ['point', .12, 1, 0], ['hold', .35]]); sfx.mokutonVoice();
    const a = aim(28, .12), p = ground(a.e ? a.e.pos : a.p), start = player.pos.clone().addScaledVector(FWf(), 2.2);
    hud.announce('龍', 'Mokuryū · Wood Dragon', 2.0, 'Binds Foes & Drains Chakra');
    const wd = buildWoodDragon(), dragon = wd.grp;
    const pathPt = (u, out) => {
      const ang = u * TAU * 1.4, rad = (1 - u * .45) * 4.5;
      return out.set(lerp(start.x, p.x, u) + Math.cos(ang) * rad, .8 + Math.sin(u * Math.PI) * 5.2, lerp(start.z, p.z, u) + Math.sin(ang) * rad);
    };
    const _hp = V3(), _hn = V3(), _sp = V3(), _sn = V3();
    fx.add(dragon, 1.65, (k, dt) => {
      pathPt(k, _hp); pathPt(Math.min(1, k + .04), _hn);
      wd.head.position.copy(_hp); wd.head.lookAt(_hn);
      for (let i = 0; i < wd.segs.length; i++) {
        const st = Math.max(0, k - (i + 1) * .05);
        pathPt(st, _sp); pathPt(Math.min(1, st + .04), _sn);
        wd.segs[i].position.copy(_sp); wd.segs[i].lookAt(_sn);
      }
      if (Math.random() < .65) bolts.add(_hp.clone(), _hp.clone().add(dirR().multiplyScalar(2.6)), { w: .12, life: .12, col: COL.wood, k: 4 });
      PT.add(_hp.x + rnd(-1, 1), _hp.y + rnd(-1, 1), _hp.z + rnd(-1, 1), rnd(-2, 2), rnd(1, 4), rnd(-2, 2), .4, .22, .05, P_SHARD, COL.leaf, 2.2, COL.wood, .8, 1);
      feel.trauma = Math.max(feel.trauma, .24);
    }, () => {
      wd.dispose();
      sfx.woodCrack(p); sfx.thunder(p);
      decals.add(D_CRACK, p.x, p.z, 11, 6, COL.wood, Math.random());
      const hitN = blast(V3(p.x, 1.0, p.z), 7.5, 160, { fuse: true, stun: 1.5, lift: 5.5, knock: 10, col: COL.wood });
      if (hitN > 0) {
        player.ki = Math.min(mods.ki, player.ki + 45);
        player.realm = Math.min(100, player.realm + 18 * (realm.on ? 0 : 1));
      }
      for (let i = 0; i < 6; i++) {
        const ang = i / 6 * TAU, q = ground(V3(p.x + Math.cos(ang) * 3.8, 0, p.z + Math.sin(ang) * 3.8));
        const sp = buildWoodSpike(3.4, .36); sp.position.set(q.x, 0, q.z);
        fx.add(sp, 1.8, z => { sp.position.y = -smooth(.75, 1, z) * 3.6; });
      }
      impactFrame(p, COL.wood, .10); shake(.65);
    });
  },
  '1-5'() {                      // Storm Step
    const f = V3(FW.x, 0, FW.z).normalize(), a = player.pos.clone(), b = clampArena(a.clone().addScaledVector(f, 14), ARENA - .6), A = V3(a.x, 1.1, a.z), B = V3(b.x, 1.1, b.z); hands.play([['lightningDash', .08, 1, 0], ['hold', .24], ['slashA', .08, 1, 0], ['hold', .2]]);
    player.inv = .75; player.glide = { a, b, t: 0, d: .13 }; for (let i = 0; i < 4; i++) bolts.add(A, B, { w: .22 - i * .03, life: .5 + i * .08, k: 4.5, jag: .07 + i * .02, forks: 2 }); for (let i = 0; i < 7; i++) { const q = V3().lerpVectors(A, B, i / 6); burst(6, q, { t: P_SPARK, a: COL.white, ka: 8, b: COL.bolt, kb: 2, s0: .03, s1: .07, e: .01, v0: 2, v1: 9, g: 6, st: .4, l0: .3, l1: .9 }); decals.add(D_SCORCH, q.x, q.z, 1.7, 5, COL.bolt); } flashLight(V3().lerpVectors(A, B, .7), C(.6, .78, 1), 180, .45, null, 2); feel.fov = 26; feel.lines = 1; feel.blur = 1; feel.aberr = 1; sfx.step();
    const S = V3().subVectors(b, a), len = S.length() || 1; after(.15, () => { let n = 0; for (const e of yok.slice()) { if (e.dead) continue; const s = clamp(((e.pos.x - a.x) * S.x + (e.pos.z - a.z) * S.z) / len / len), dx = e.pos.x - a.x - S.x * s, dz = e.pos.z - a.z - S.z * s; if (Math.hypot(dx, dz) < 2.5 + e.r) { n++; const c = e.center(), q = mesh('plane', fx.mat('cut'), c); q.material.uniforms.uCol.value.copy(COL.bolt); faceCam(q); q.rotateZ(rnd(-1.2, 1.2)); q.scale.set(3.4, .5, 1); fx.add(q, .32, k => q.material.uniforms.uK.value = 2 * (1 - k)); hurt(e, 84, { fuse: true, stun: 1.2, col: COL.bolt, dir: f, knock: 4 }); } } if (n) { impactFrame(null, COL.bolt); slowmo(.25, .32); shake(.4); sfx.thunder(B); } });
  },
  '1-6'() {                      // Chidori
    if (chidoriHand) { handScene.remove(chidoriHand); chidoriHand.traverse(c => c.material?.dispose()); chidoriHand = null; }
    hands.auto = false; hands.go('chidori', .08, 1); hands.tremble = .9; player.inv = Math.max(player.inv, .85);
    HU.uEnCol.value.copy(COL.bolt); hands.energy = 2.6; sfx.chidori();
    hud.announce('千', 'Chidori', 1.4, 'One Thousand Birds');
    chidoriHand = new THREE.Group();
    const cc = mesh('sph', fx.mat('hole'), null, 1.35), cd = mesh('plane', fx.mat('disk'), null, 3.8), cs = mesh('sph', fx.mat('shell'), null, 2.0);
    cc.material.uniforms.uCol.value.copy(COL.white); cd.material.uniforms.uCol.value.copy(COL.bolt); cd.material.uniforms.uCore.value.copy(COL.white);
    cs.material.uniforms.uCol.value.copy(COL.bolt); cs.material.uniforms.uPow.value = 1.9;
    chidoriHand.add(cc, cd, cs); handScene.add(chidoriHand);
    fx.add(new THREE.Group(), .28, (k, dt) => {
      if (!chidoriHand) return;
      const tp = hands.rigs[0].at(2, 3, _t);
      chidoriHand.position.set(tp.x, tp.y + .4, tp.z - 1.0);
      const sc = .85 + .35 * Math.sin(G.uReal.value * 65);
      cc.scale.setScalar(1.25 * sc); cd.scale.setScalar(3.6 * sc); cd.rotation.z += dt * 28; cs.scale.setScalar(1.9 * sc); cs.material.uniforms.uK.value = 3.2;
      for (let i = 0; i < 3; i++) HP.add(chidoriHand.position.x + rnd(-2, 2), chidoriHand.position.y + rnd(-2, 2), chidoriHand.position.z, rnd(-32, 32), rnd(-32, 32), rnd(-10, 10), .12, 1.5, .35, P_SPARK, COL.white, 7, COL.bolt, 2.2, 1, { st: .04 });
      feel.trauma = Math.max(feel.trauma, .20);
    }, () => {
      if (chidoriHand) { handScene.remove(chidoriHand); chidoriHand.traverse(c => c.material?.dispose()); chidoriHand = null; }
      const f = FWf().clone(), a = player.pos.clone(), b = clampArena(a.clone().addScaledVector(f, 13.5), ARENA - .6);
      const A = V3(a.x, 1.2, a.z), B = V3(b.x, 1.2, b.z);
      hands.go('point', .05, 1); hands.kick = 1.5;
      player.glide = { a, b, t: 0, d: .14 };
      const bm = mesh('cyl', fx.mat('beam'), A);
      bm.material.uniforms.uCol.value.copy(COL.bolt); bm.material.uniforms.uCore.value.copy(COL.white); bm.material.uniforms.uW.value = 1.0;
      const dist = Math.max(1, A.distanceTo(B)); bm.lookAt(B);
      fx.add(bm, .36, k => { const w = .32 * (1 - k) + .02; bm.scale.set(w, w, dist); bm.material.uniforms.uLen.value = dist; bm.material.uniforms.uK.value = 2.6 * (1 - k); });
      for (let i = 0; i < 5; i++) bolts.add(A, B, { w: .26 - i * .035, life: .42 + i * .06, col: i % 2 ? COL.white : COL.bolt, k: 5, jag: .08 + i * .02, forks: 2 });
      for (let i = 0; i < 7; i++) { const q = V3().lerpVectors(A, B, i / 6); decals.add(D_SCORCH, q.x, q.z, 2.0, 5, COL.bolt); burst(6, q, { t: P_SPARK, a: COL.white, ka: 9, b: COL.bolt, kb: 2, s0: .035, s1: .08, e: .01, v0: 3, v1: 12, g: 8, st: .45, l0: .25, l1: .7 }); }
      flashLight(V3().lerpVectors(A, B, .7), C(.55, .82, 1), 240, .4, null, 3);
      feel.fov = 24; feel.lines = 1; feel.blur = .9; feel.aberr = 1;
      const S = V3().subVectors(b, a), len = S.length() || 1;
      after(.14, () => {
        let n = 0;
        for (const e of yok.slice()) {
          if (e.dead) continue;
          const s = clamp(((e.pos.x - a.x) * S.x + (e.pos.z - a.z) * S.z) / len / len);
          const dx = e.pos.x - a.x - S.x * s, dz = e.pos.z - a.z - S.z * s;
          if (Math.hypot(dx, dz) < 2.6 + e.r) {
            n++;
            const c = e.center(), q = mesh('plane', fx.mat('cut'), c);
            q.material.uniforms.uCol.value.copy(COL.bolt); faceCam(q); q.rotateZ(rnd(-1.1, 1.1)); q.scale.set(4.0, .55, 1);
            fx.add(q, .30, z => q.material.uniforms.uK.value = 2.4 * (1 - z));
            hurt(e, 115, { fuse: true, stun: 1.3, col: COL.bolt, dir: f, knock: 8 });
          }
        }
        const hitB = blast(B, 4.6, 55, { fuse: true, stun: .9, lift: 3.5, knock: 10, col: COL.bolt });
        const arcs = yok.filter(e => !e.dead && e.pos.distanceTo(B) < 8).slice(0, 4);
        for (const e of arcs) { bolts.add(B, e.center(), { w: .14, life: .28, col: COL.bolt, k: 4.5, forks: 2 }); hurt(e, 35, { fuse: true, stun: .6, col: COL.bolt }); }
        if (n || hitB) { impactFrame(B, COL.bolt, .10); hitStop(.07); shake(.55); sfx.thunder(B); }
      });
      after(.24, () => { hands.auto = true; hands.tremble = 0; hands.go(hands.rest(), .26, 0); });
    }, () => { hands.auto = true; hands.tremble = 0; if (chidoriHand) { handScene.remove(chidoriHand); chidoriHand.traverse(disposeMeshSafe); chidoriHand = null; } });
  },
  '2-3'() {                      // Jukai Kōtan (Deep Forest Emergence)
    hands.play([['forestSeal', .12, 1, 0], ['hold', .28], ['pollenBloom', .14, 1, 0], ['hold', .36]]); sfx.mokutonVoice();
    hud.announce('樹', 'Jukai Kōtan', 2.0, 'Deep Forest Emergence');
    const f = FWf().clone(), o = player.pos.clone();
    const hitSet = new Set();
    for (let i = 0; i < 16; i++) {
      const d = 2.6 + i * 1.0, a = Math.atan2(f.x, f.z) + rnd(-.62, .62);
      after(i * .03, () => {
        const q = ground(V3(o.x + Math.sin(a) * d, 0, o.z + Math.cos(a) * d));
        if (Math.hypot(q.x, q.z) > ARENA + 3) return;
        const h = rnd(2.8, 5.4), sp = buildWoodSpike(h, rnd(.32, .52));
        sp.position.set(q.x, -h, q.z); sp.rotation.set(rnd(-.2, .2), rnd(TAU), rnd(-.2, .2));
        decals.add(D_FROST, q.x, q.z, 3.8, 5.5, COL.frost);
        iceBurst(q, 2, .7, .8, 1.8, 2.8);
        fx.add(sp, 2.6, k => {
          const rise = easeOut(clamp(k * 7)), sink = smooth(.78, 1, k);
          sp.position.y = lerp(-h, -.1, rise) - sink * h;
        });
        if (i % 3 === 0) sfx.woodCrack(q);
        for (const e of near(V3(q.x, 1.2, q.z), 2.1)) if (!hitSet.has(e)) {
          hitSet.add(e); hurt(e, 95, { sign: 2, fuse: true, freeze: 2.8, lift: 5.5, col: COL.wood });
        }
      });
    }
    sfx.blizzard(); shake(.55);
  },
  '2-5'() {                      // White Silence
    hands.play([['frostBreath', .12, 1, 0], ['hold', .55]]); sfx.blizzard(); const f = V3(FW.x, 0, FW.z).normalize(), o = player.pos.clone(), R = 17; feel.fov = 9; shake(.3); flashLight(handPoint(), C(.5, .85, 1), 90, .8);
    for (let w = 0; w < 9; w++) after(w * .05, () => { for (let i = 0; i < 13; i++) { const a = Math.atan2(f.x, f.z) + rnd(-.72, .72), s = rnd(13, 26); PT.add(o.x + Math.sin(a) * 1.2, rnd(.4, 2.3), o.z + Math.cos(a) * 1.2, Math.sin(a) * s, rnd(-1, 2.4), Math.cos(a) * s, rnd(.6, 1.25), .7, 3.7, P_SMOKE, COL.steam, .42, COL.frost, .16, .62, { drag: 1.3 }); PT.add(o.x + Math.sin(a), rnd(.4, 2.2), o.z + Math.cos(a), Math.sin(a) * s * 1.2, rnd(-1, 2), Math.cos(a) * s * 1.2, rnd(.5, 1.1), .06, .03, P_SPARK, COL.ice, 4, COL.ice, 1, 1, { st: .10, drag: .8 }); } });
    for (let i = 0; i < 22; i++) { const d = 3 + i * .62, a = Math.atan2(f.x, f.z) + rnd(-.62, .62); after(.10 + d * .022, () => { const q = V3(o.x + Math.sin(a) * d, 0, o.z + Math.cos(a) * d); if (Math.hypot(q.x, q.z) > ARENA + 3) return; iceBurst(q, 2, .5, .5, 1.5, 3); decals.add(D_FROST, q.x, q.z, 4.2, 6, COL.frost); }); }
    for (const e of yok.slice()) { if (e.dead) continue; const dx = e.pos.x - o.x, dz = e.pos.z - o.z, L = Math.hypot(dx, dz) || 1; if (L < R && (dx * f.x + dz * f.z) / L > .62 || L < 2.5) after(.08 + L * .022, () => hurt(e, 38, { sign: 2, fuse: true, freeze: 3.8, col: COL.ice, dir: V3(dx / L, 0, dz / L), knock: 4 })); } for (const b of orbs) b.dead = true;
  },
  '2-6'() {                      // Stilled Hour (True Time Stop for all targets except caster)
    hands.play([['timeStopSeal', .12, 1, 0], ['hold', .58]]);
    const dur = pvp.active ? 3.2 : 4.6;
    still.t = dur;
    sfx.stopTime(); impactFrame(null, COL.ice, .11); shake(.3); feel.fov = -9;
    const m = mesh('sph', fx.mat('shell'), camera.position); m.material.uniforms.uCol.value.copy(COL.ice); fx.add(m, .8, k => { m.scale.setScalar(1 + 46 * easeOut(k)); m.material.uniforms.uK.value = 2.4 * (1 - k); });
    warp(camera.position.clone().addScaledVector(FW, 4), .5, 14, 1.6, .7);
    if (pvp.active) {
      if (pvp.isHost) {
        for (const b of pvp.actors.values()) if (b.isBot && !b.dead && b.pvpSlot !== pvp.mySlot) b.timeStoppedT = Math.max(b.timeStoppedT || 0, dur);
      }
      pvp.send({ t: 'timeStop', dur, fromSlot: pvp.mySlot });
    }
  },
  '3-5'() {                      // Mokuton: Hotei (Five Colossal Sculpted Wooden Hands)
    hands.play([['forestSeal', .12, 1, 0], ['hold', .26], ['hoteiSeal', .12, 1, 0], ['hold', .38]]); sfx.mokutonVoice();
    hud.announce('手', 'Mokuton: Hotei', 1.8, 'Five Crushing Hands');
    const M = getMokuMats(), G_ = _getHoteiGeos(), c = ground(aim(24, .12).p);
    const hg = new THREE.Group(), handsArr = [];
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * TAU, arm = new THREE.Group(), fingers = [];
      const forearm = new THREE.Mesh(G_.forearm, M.bark);
      const palm = new THREE.Mesh(G_.palm, M.carvedWood);
      palm.scale.set(1.08, 1.25, .44); palm.position.set(0, 2.95, 0);
      const sig = new THREE.Mesh(G_.sig, M.jade);
      sig.position.set(0, 2.95, -.52); sig.rotation.y = Math.PI;
      arm.add(forearm, palm, sig);
      for (let f = 0; f < 4; f++) {
        const fx0 = (f - 1.5) * .48, longF = (f === 1 || f === 2), fLen = longF ? 1.15 : .95;
        const base = new THREE.Group(); base.position.set(fx0, 4.15, -.05);
        const p1 = new THREE.Mesh(longF ? G_.p1L : G_.p1S, M.carvedWood);
        p1.position.y = fLen * .45;
        const tipG = new THREE.Group(); tipG.position.y = fLen * .9;
        const p2 = new THREE.Mesh(longF ? G_.p2L : G_.p2S, M.bark);
        p2.position.y = fLen * .35;
        tipG.add(p2); base.add(p1, tipG); arm.add(base);
        fingers.push({ base, tipG });
      }
      const thumb = new THREE.Group(); thumb.position.set(1.05, 2.75, -.15); thumb.rotation.z = -.65;
      const tp1 = new THREE.Mesh(G_.tp1, M.carvedWood); tp1.position.y = .45;
      thumb.add(tp1); arm.add(thumb);
      arm.position.set(Math.cos(a) * 6.8, -1, Math.sin(a) * 6.8);
      arm.rotation.y = -a + Math.PI / 2;
      hg.add(arm); handsArr.push({ arm, a, fingers, thumb });
    }
    hg.position.copy(c);
    let slammed = false;
    fx.add(hg, 1.45, k => {
      const pull = smooth(.20, .48, k), r = lerp(7.0, 1.5, pull), tilt = lerp(-.28, .55, pull), curl = lerp(.12, 1.05, pull);
      for (const h of handsArr) {
        h.arm.position.set(Math.cos(h.a) * r, lerp(-3.6, .1, easeOut(clamp(k * 5))) - smooth(.78, 1, k) * 4.5, Math.sin(h.a) * r);
        h.arm.rotation.x = tilt;
        for (const f of h.fingers) { f.base.rotation.x = -curl * .75; f.tipG.rotation.x = -curl * .85; }
        h.thumb.rotation.x = -curl * .6;
      }
      if (!slammed && k >= .46) {
        slammed = true;
        sfx.woodCrack(c); sfx.wind(c);
        decals.add(D_SHOCK, c.x, c.z, 13, .6, COL.wood, 3.2);
        debris.add(16, V3(c.x, .6, c.z), 7, 11, .28, COL.bark);
        blast(V3(c.x, 1.2, c.z), 7.5, 135, { fuse: true, stun: 1.4, lift: 5.5, col: COL.wood });
        impactFrame(c, COL.wood, .10); shake(.68);
      }
    });
  },
  '3-6'() {                      // Myōjinmon (Authentic Curved Crimson Shinto Torii Gates)
    hands.play([['toriiSeal', .12, 1, 0], ['hold', .30], ['antiGravPress', .12, 1, 0], ['hold', .38]]); sfx.mokutonVoice();
    hud.announce('門', 'Myōjinmon', 2.0, 'Gracious Deity Gates');
    const tpl = _getMyojinTemplate();
    const alive = yok.filter(e => !e.dead && e.pos.distanceTo(player.pos) < (pvp.active ? 22 : 30)).slice(0, 6);
    const pts = alive.length ? alive.map(e => ground(e.pos)) : [ground(aim(22).p)];
    pts.forEach((p, idx) => {
      after(idx * .09, () => {
        const g = tpl.clone(true);
        const sealRing = g.getObjectByName('sealRing');
        if (sealRing) sealRing.visible = false;
        g.position.set(p.x, 18, p.z); g.rotation.y = rnd(TAU);
        let hit = false;
        fx.add(g, 3.2, k => {
          const drop = easeOut(clamp(k * 9)), sink = smooth(.82, 1, k);
          g.position.y = lerp(18, 0, drop) - sink * 5.4;
          if (!hit && k >= .11) {
            hit = true; if (sealRing) sealRing.visible = true;
            sfx.slam(p); decals.add(D_SHOCK, p.x, p.z, 9.5, .55, COL.red, 3.2); decals.add(D_CRACK, p.x, p.z, 7, 5, COL.red, Math.random());
            blast(V3(p.x, 1.0, p.z), 4.6, 150, { fuse: true, stun: 2.6, col: COL.red });
            shake(.48 * falloff(p));
          }
        });
      });
    });
  },
  '3-7'() {                      // Shinsū Senju (Monumental Sculpted 1000-Armed Wooden Buddha)
    hands.play([['senjuClap', .14, 1, 0], ['hold', .46], ['hoteiSeal', .12, 1, 0], ['hold', .38]]); sfx.senjuVoice();
    hud.announce('仏', 'Shinsū Senju', 2.8, 'Senpō: Mokuton · Veritable 1000-Armed Kan\'on');
    const M = getMokuMats(), c = ground(aim(28, .12).p), back = FWf().clone();
    const { statueTpl, fistGeos } = _getSenjuTemplate();
    const statue = statueTpl.clone(true);
    const haloOuter = statue.getObjectByName('haloOuter'), haloInner = statue.getObjectByName('haloInner');
    statue.position.set(c.x + back.x * 8.2, -22, c.z + back.z * 8.2);
    statue.rotation.y = Math.atan2(-back.x, -back.z);
    fx.add(statue, 3.2, (k, dt) => {
      const up = easeOut(clamp(k * 4.5)), dn = smooth(.80, 1, k);
      statue.position.y = lerp(-22, 0, up) - dn * 24;
      if (haloOuter) haloOuter.rotation.z += dt * .45;
      if (haloInner) haloInner.rotation.z -= dt * .7;
    });
    // Barrage of 24 Sculpted Colossal Wooden Fists with Golden Shock Cones
    for (let i = 0; i < 24; i++) {
      after(.28 + i * .085, () => {
        const ang = rnd(TAU), rr = Math.sqrt(Math.random()) * 14, q = ground(V3(c.x + Math.cos(ang) * rr, 0, c.z + Math.sin(ang) * rr));
        const fistG = new THREE.Group();
        const knuckles = new THREE.Mesh(fistGeos.knuckles, M.carvedWood); knuckles.scale.set(1.15, .95, 1.05);
        const wrist = new THREE.Mesh(fistGeos.wrist, M.bark); wrist.position.y = 1.65;
        const coneFx = mesh('cyl', fx.mat('pillar'), null);
        coneFx.scale.set(1.3, 1.3, 4.2); coneFx.rotation.x = Math.PI / 2; coneFx.position.y = 2.6;
        coneFx.material.uniforms.uCol.value.copy(COL.gold); coneFx.material.uniforms.uK.value = 1.4;
        fistG.add(knuckles, wrist, coneFx);
        fistG.position.set(q.x + rnd(-2.2, 2.2), 18, q.z + rnd(-2.2, 2.2));
        fx.add(fistG, .22, fk => {
          fistG.position.lerp(_v1.set(q.x, .6, q.z), easeOut(fk));
        }, () => {
          decals.add(D_SHOCK, q.x, q.z, 5.4, .42, COL.gold, 2.8);
          decals.add(D_CRACK, q.x, q.z, 3.8, 3.5, COL.wood, Math.random());
          burst(6, V3(q.x, .4, q.z), { t: P_SMOKE, a: COL.dust, ka: .9, b: COL.gold, kb: .4, add: .2, s0: .6, s1: 1.4, e: 2.2, v0: 2, v1: 7, l0: .35, l1: .75 });
          blast(V3(q.x, 1.0, q.z), 3.6, 42, { fuse: true, knock: 9, lift: 3.5, stun: .5, col: COL.gold, quiet: i % 3 !== 0 });
          if (i % 4 === 0) sfx.slam(q);
          shake(.24 * falloff(q));
        });
      });
    }
    after(2.45, () => {
      redBlast(V3(c.x, 1.2, c.z), 14, 30, 180, { fuse: true, lift: 9, stun: 1.6 });
      impactFrame(c, COL.gold, .15); hitStop(.10); shake(.95); feel.white = .42;
    });
  },
  '5-6'(pct = .4) {               // Rasenshuriken (chargeable spinning 4-blade wind shuriken)
    if (rasenHand) { handScene.remove(rasenHand); rasenHand.traverse(c => c.material?.dispose()); rasenHand = null; }
    hands.play([['rasen', .06, 1, 0], ['push2', .07, 1, 0], ['hold', .16]]);
    const label = pct >= .9 ? 'MAX!' : Math.round(pct * 100) + '%';
    hud.announce('風', `Rasenshuriken · ${label}`, 1.7, 'Wind Style · Spinning Wind Blades');
    const p = handPoint(), dir = aim(40, .10).p.sub(p).normalize();
    const speed = 26 + pct * 10;
    const sc = 1.0 + pct * .75;
    const proj = mkRasenMesh(sc); proj.position.copy(p); scene.add(proj);
    const lt = flashLight(p, COL.ice, 120 + pct * 80, 1.6, proj.position, 2); if (lt) lt.hold = true; const id = lt?.id;
    sfx.rasenThrow();
    shots.push({
      p, v: dir.clone().multiplyScalar(speed), life: 1.35, r: 1.05 * sc,
      upd(s, dt) {
        proj.position.copy(s.p); proj.rotation.y += dt * (44 + pct * 18); proj.rotation.z = Math.sin(G.uReal.value * 18) * .06;
        for (let i = 0; i < 3; i++) {
          const a = rnd(TAU), rr = (1.2 + pct * .8) * rnd(.8, 1.3);
          PT.add(s.p.x + Math.cos(a) * rr, s.p.y + rnd(-.25, .25), s.p.z + Math.sin(a) * rr, -Math.sin(a) * 14, rnd(-1, 1), Math.cos(a) * 14, .28, .15, .03, P_SPARK, COL.white, 5, COL.ice, 1, 1, { st: .22 });
        }
      },
      hit(s, quiet) {
        scene.remove(proj); proj.traverse(disposeMeshSafe);
        if (lt && lt.id === id) { lt.hold = false; lt.life = .12; }
        if (quiet) return;
        const dp = ground(s.p).setY(1.4), R = 7.8 + pct * 5.8, dur = (2.6 + pct * 1.6) * mods.fuseDur;
        sfx.rasenExpand(dp);
        const dg = new THREE.Group();
        const dome = mesh('sph', fx.mat('shell'), null); dome.material.uniforms.uCol.value.copy(COL.ice); dome.material.uniforms.uPow.value = 1.9;
        const inner = mesh('sph', fx.mat('hole'), null); inner.material.uniforms.uCol.value.copy(COL.white);
        const disk = mesh('plane', fx.mat('disk'), null); disk.material.uniforms.uCol.value.copy(COL.wind); disk.material.uniforms.uCore.value.copy(COL.white); disk.rotation.x = Math.PI / 2;
        const centerShuriken = mkRasenMesh(1.6 + pct * 1.2);
        dg.add(dome, inner, disk, centerShuriken); dg.position.copy(dp);
        const dlt = flashLight(dp.clone().setY(3.0), C(.68, .96, 1), 240 + pct * 140, dur + .2, null, 3); const dltId = dlt?.id; if (dlt) dlt.hold = true;
        const w = warp(dp, .7, R * 1.4, 1.5 + pct * .6, dur * .9, 1);
        decals.add(D_SHOCK, dp.x, dp.z, R * 2.6, .65, COL.ice, 3.6);
        impactFrame(dp, COL.ice, .11); shake(.65 + pct * .3); feel.fov = Math.max(feel.fov, 10 + pct * 8);
        let tick = 0, cutAcc = 0;
        const slashRate = (26 + pct * 24) * (Q.partScale ?? 1), tickDmg = 24 + pct * 28, finDmg = 95 + pct * 165;
        fx.add(dg, dur, (k, dt) => {
          const grow = easeOut(clamp(k * 6)), fade = 1 - smooth(.82, 1, k);
          dome.scale.setScalar(R * grow); dome.material.uniforms.uK.value = (2.6 + pct * .9) * fade;
          inner.scale.setScalar(R * .22 * grow * (1 + .12 * Math.sin(G.uReal.value * 30))); inner.material.uniforms.uK.value = fade;
          disk.scale.setScalar(R * 1.12 * grow); disk.material.uniforms.uK.value = 1.6 * fade; disk.rotation.z += dt * 14;
          centerShuriken.rotation.y += dt * (36 + pct * 18);
          centerShuriken.scale.setScalar(grow * (1 + k * .65) * fade);
          cutAcc = Math.min(3, cutAcc + dt * slashRate);
          if (cutAcc >= 1) {
            _scratchAlive.length = 0;
            const rLim = R * 1.1;
            for (let i = 0; i < yok.length; i++) {
              const e = yok[i];
              if (!e.dead && Math.hypot(e.pos.x - dp.x, e.pos.z - dp.z) < rLim) _scratchAlive.push(e);
            }
            while (cutAcc >= 1) {
              cutAcc--;
              if (_scratchAlive.length && Math.random() < .55) {
                pick(_scratchAlive).center(_v1);
                _v1.x += rnd(-1.4, 1.4); _v1.y += rnd(-1, 1); _v1.z += rnd(-1.4, 1.4);
              } else {
                _v1.set(dp.x + rnd(-R, R) * .68, Math.max(.35, dp.y + rnd(-1.2, 3.8 + pct * 1.8)), dp.z + rnd(-R, R) * .68);
              }
              const q = mesh('plane', fx.mat('cut'), _v1);
              q.material.uniforms.uCol.value.copy(Math.random() < .5 ? COL.ice : Math.random() < .5 ? COL.wind : COL.white);
              faceCam(q); q.rotateZ(rnd(TAU));
              const L = rnd(2.4, 5.4 + pct * 2.4); fx.add(q, .14, z => { q.scale.set(L * easeOut(clamp(z * 3)), .30 * (1 - z), 1); q.material.uniforms.uK.value = 2.2 * (1 - z); });
            }
          }
          for (const orb of orbs) if (!orb.dead && orb.p.distanceTo(dp) < R * 1.05) orb.dead = true;
          for (const e of yok) {
            if (e.dead) continue;
            const dx = dp.x - e.pos.x, dz = dp.z - e.pos.z, d = Math.hypot(dx, dz);
            if (d < R * 1.25 && d > .3) { if (e.isPvp && e.isAlly) continue; const pq = (1 - d / (R * 1.25)) * (28 + pct * 18) * dt / e.K.mass; if (e.isPvp) pvp.pushOppForce(dx / d * pq * 1.2, dz / d * pq * 1.2, 0, 'pull', e.pvpSlot); else { e.imp.x += dx / d * pq; e.imp.z += dz / d * pq; } }
          }
          if ((tick -= dt) <= 0) { tick = .11; blast(dp, R, tickDmg, { fuse: true, stun: .24, col: COL.ice, quiet: true }); }
          feel.trauma = Math.max(feel.trauma, (.18 + pct * .12) * fade * falloff(dp));
        }, () => {
          w.dead = true; if (dlt && dlt.id === dltId) { dlt.hold = false; dlt.life = .15; }
          voidBlast(dp.clone(), R * .95, COL.ice, COL.white);
          blast(dp, R * 1.08, finDmg, { fuse: true, knock: 13 + pct * 6, lift: 5.5 + pct * 3, stun: .9, col: COL.ice });
          shake(.75 + pct * .25);
        });
      }
    });
  },
  '1-7'() {                      // Kirin (True 3D Electric Lightning Dragon - Sasuke sky-raise hand sign, NO ground magic circle)
    hands.play([['kirinRaise', .14, 1, 0], ['hold', .32], ['kirinDrop', .08, 1, 0], ['hold', .36]]);
    const a = aim(36, .12), p = ground(a.e ? a.e.pos : a.p);
    G.uFlash.value = .65; sfx.kirinCharge();
    hud.announce('麒', 'Kirin', 1.8, 'Begone with the thunderclap');
    // Crackling lightning shooting upward from Sasuke's raised hand toward storm clouds (zero ground seal/circle)
    for (let i = 0; i < 4; i++) {
      after(i * .10, () => {
        const hp = handPoint().add(V3(0, .5, 0));
        const sp = V3(p.x + rnd(-9, 9), 44, p.z + rnd(-9, 9));
        bolts.add(hp, V3(hp.x + rnd(-2, 2), 34, hp.z + rnd(-2, 2)), { w: .22, life: .16, col: i % 2 ? COL.white : COL.bolt, k: 5.5, forks: 2 });
        bolts.add(sp, V3(sp.x + rnd(-6, 6), 34, sp.z + rnd(-6, 6)), { w: .45, life: .18, col: COL.bolt, k: 6, forks: 2 });
        G.uFlash.value = Math.max(G.uFlash.value, feel.flashes ? .45 : .12);
      });
    }
    const kirin = buildKirinDragon();
    const dragon = kirin.grp;
    dragon.visible = false;
    const from = V3(p.x + 8, 48, p.z - 8);
    const lt = flashLight(from, COL.bolt, 560, 1.4, kirin.head.position, 3); const ltId = lt?.id; if (lt) lt.hold = true;
    const pathPt = (u, out) => {
      const e = u * u;
      const sx = Math.sin(u * TAU * 1.35) * (1 - u) * 6.5;
      const sz = Math.cos(u * TAU * 1.1) * (1 - u) * 4.5;
      return out.set(lerp(from.x, p.x, e) + sx, lerp(from.y, p.y + 1.0, e), lerp(from.z, p.z, e) + sz);
    };
    const _hPos = V3(), _hNext = V3(), _sPos = V3(), _sNext = V3();
    fx.add(dragon, 1.02, (k, dt, f) => {
      const t = clamp((f.t - .42) / .60);
      dragon.visible = t > 0;
      if (t <= 0) return;
      pathPt(t, _hPos); pathPt(Math.min(1, t + .04), _hNext);
      kirin.head.position.copy(_hPos); kirin.head.lookAt(_hNext);
      for (let i = 0; i < kirin.segs.length; i++) {
        const st = Math.max(0, t - (i + 1) * .042);
        pathPt(st, _sPos); pathPt(Math.min(1, st + .04), _sNext);
        const sg = kirin.segs[i];
        sg.visible = t > (i + 1) * .025;
        sg.position.copy(_sPos); sg.lookAt(_sNext);
      }
      if (Math.random() < .85) {
        const idx = Math.min(kirin.segs.length - 1, (Math.random() * kirin.segs.length) | 0);
        const sp = kirin.segs[idx].position;
        bolts.add(V3(sp.x + rnd(-4, 4), sp.y + rnd(2, 6), sp.z + rnd(-4, 4)), sp.clone(), { w: .42, life: .13, col: Math.random() < .4 ? COL.white : COL.bolt, k: 6, forks: 2 });
      }
      for (let i = 0; i < 4; i++) PT.add(_hPos.x + rnd(-2.2, 2.2), _hPos.y + rnd(-1.5, 2.5), _hPos.z + rnd(-2.2, 2.2), rnd(-6, 6), rnd(2, 10), rnd(-6, 6), rnd(.22, .5), .24, .04, P_SPARK, COL.white, 9, COL.bolt, 2, 1, { st: .48 });
      feel.trauma = Math.max(feel.trauma, .5 * t);
    }, () => {
      if (lt && lt.id === ltId) { lt.hold = false; lt.life = .35; }
      kirin.dispose();
      sfx.kirinStrike(p);
      const pil = mesh('cyl', fx.mat('beam'), V3(p.x, 0, p.z));
      pil.rotation.x = -Math.PI / 2; pil.material.uniforms.uCol.value.copy(COL.bolt); pil.material.uniforms.uCore.value.copy(COL.white); pil.material.uniforms.uW.value = 1.25;
      fx.add(pil, .74, k => { const w = 3.0 * (1 - k * .62) + .12; pil.scale.set(w, w, 48); pil.material.uniforms.uLen.value = 48; pil.material.uniforms.uK.value = 3.6 * (1 - k); });
      for (let i = 0; i < 6; i++) bolts.add(V3(p.x + rnd(-8, 8), 46, p.z + rnd(-8, 8)), V3(p.x + rnd(-1.2, 1.2), .1, p.z + rnd(-1.2, 1.2)), { w: .85 - i * .08, life: .52, col: i % 2 ? COL.bolt : COL.white, k: 6.5, jag: .09, forks: 3 });
      voidBlast(V3(p.x, .8, p.z), 10.5, COL.bolt, COL.white);
      blast(V3(p.x, 1, p.z), 10.5, 240, { fuse: true, knock: 16, lift: 9, stun: 1.5, col: COL.bolt });
      for (let i = 0; i < 8; i++) {
        const ang = i / 8 * TAU + rnd(-.12, .12), end = ground(V3(p.x + Math.cos(ang) * 13.5, 0, p.z + Math.sin(ang) * 13.5));
        bolts.add(V3(p.x, .5, p.z), V3(end.x, .3, end.z), { w: .38, life: .42, col: i % 2 ? COL.white : COL.bolt, k: 5.5, forks: 2 });
        decals.add(D_SCORCH, end.x, end.z, 3.8, 7, COL.bolt);
        blast(V3(end.x, 1, end.z), 3.8, 65, { fuse: true, col: COL.bolt, stun: .65, quiet: true });
      }
      debris.add(28, V3(p.x, .5, p.z), 14, 16, .38, C(.12, .14, .18));
      impactFrame(p, COL.bolt, .15); hitStop(.11); shake(.98); feel.white = .55; feel.fov = 20; feel.aberr = 1.0;
    });
  },
  '2-7'() {                      // Shatter Nova
    hands.play([['frostBreath', .12, 1, 0], ['hold', .22], ['iceShatter', .12, 1, 0], ['hold', .38]]);
    const c = player.pos.clone().setY(1.2), R = 11.5;
    sfx.ice(); iceBurst(ground(c), 16, 4.5, .8, 2.2, 2.2); decals.add(D_FROST, c.x, c.z, R * 1.9, 5, COL.frost);
    for (const e of near(c, R)) hurt(e, 24, { sign: 2, fuse: true, freeze: 2.5, col: COL.ice });
    after(.32, () => {
      redBlast(c, 12 * mods.redPow, 28, 75, { fuse: true, lift: 6.5, stun: .9 });
      impactFrame(c, COL.ice, .10); hitStop(.07); shake(.7); feel.fov = 14;
    });
  },
  '5-7'() {                      // Shinra Tensei (special Pain cinematic finisher if any enemy <= 10% HP)
    if (hasShinraExecTarget()) {
      startShinraFinisher();
      return;
    }
    hands.play([['shinraPush', .12, 1, 0], ['hold', .50]]);
    const c = player.pos.clone().setY(1.3), R = 16 * mods.redPow;
    sfx.implode(c); sfx.wind(c);
    redBlast(c, R, 34 * mods.redPow, 88, { fuse: true, lift: 8, stun: 1.4 });
    for (const orb of orbs) orb.dead = true;
    for (let i = 0; i < 28; i++) {
      const a = i / 28 * TAU;
      PT.add(c.x + Math.cos(a) * 1.4, .45, c.z + Math.sin(a) * 1.4, Math.cos(a) * 26, rnd(.5, 2.2), Math.sin(a) * 26, rnd(.55, 1.0), 1.1, 3.8, P_SMOKE, COL.dust, 1.2, COL.wind, .45, .3, { drag: 2.1 });
    }
    impactFrame(null, COL.wind, .12); hitStop(.08); shake(.82); feel.fov = 22; feel.lines = 1; feel.aberr = .9;
  },
  '6-7'(pct = .4) {               // Tử · Hollow Purple (overhauled Blue+Red collision + crackling plasma singularity)
    if (purpleHand) { handScene.remove(purpleHand); purpleHand.traverse(c => c.material?.dispose()); purpleHand = null; }
    hands.auto = true; hands.tremble = 0;
    const label = pct >= .9 ? 'MAX 200%!' : Math.round(pct * 100) + '%';
    hud.announce('茈', `Tử · Hollow Purple (${label})`, 2.0, 'Imaginary Mass Erasure');
    HU.uEnCol.value.copy(COL.purple); hands.energy = 3.0;
    const launch = () => {
      hands.play([['purpleFire', .05, 1, 0], ['hold', .22]]);
      hands.kick = 1.9 + pct * .7;
      sfx.purpleFire();
      impactFrame(null, COL.purple, .14); hitStop(.08); shake(.80 + pct * .25); feel.white = .38 + pct * .15; feel.fov = 18 + pct * 9; feel.lines = 1; feel.aberr = 1;
      const start = handPoint().addScaledVector(FW, 1.5), dir = aim(48, .08).p.sub(start).normalize();
      spawnPurpleProjectile(start, dir, pct);
    };
    if (pct < .30) {
      // Quick tap still plays a snappy 0.28s world-space Blue + Red collision before firing
      hands.play([['purpleSplit', .10, 1, 0], ['purpleFlick', .12, 1, 0]]);
      const cg = new THREE.Group();
      const mkW = (col, hot, r) => {
        const og = new THREE.Group(), s1 = mesh('sph', fx.mat('shell'), null, r), s2 = mesh('sph', fx.mat('hole'), null, r * .68), dk = mesh('plane', fx.mat('disk'), null, r * 2.8);
        s1.material.uniforms.uCol.value.copy(col); s1.material.uniforms.uPow.value = 1.8;
        s2.material.uniforms.uCol.value.copy(hot); dk.material.uniforms.uCol.value.copy(col); dk.material.uniforms.uCore.value.copy(hot);
        og.add(s1, s2, dk); return og;
      };
      const bO = mkW(COL.void, COL.voidHot, .62), rO = mkW(COL.red, COL.redHot, .62), pO = mkW(COL.purple, COL.purpleHot, .85);
      pO.visible = false; cg.add(bO, rO, pO);
      fx.add(cg, .28, (k, dt) => {
        const cen = handPoint().addScaledVector(FW, 2.2);
        if (k < .68) {
          const u = k / .68, rad = 1.35 * (1 - easeOut(u)), ang = u * TAU * 1.2;
          bO.position.copy(cen).addScaledVector(RT, -Math.cos(ang) * rad).add(V3(0, Math.sin(ang) * rad * .35, 0));
          rO.position.copy(cen).addScaledVector(RT, Math.cos(ang) * rad).add(V3(0, -Math.sin(ang) * rad * .35, 0));
          bO.children[2].rotation.z += dt * 16; rO.children[2].rotation.z -= dt * 16;
        } else {
          if (!pO.visible) { sfx.purpleMerge(); feel.white = .22; }
          bO.visible = rO.visible = false; pO.visible = true;
          pO.position.copy(cen); pO.scale.setScalar(.8 + (k - .68) * 2.4);
          pO.children[2].rotation.z += dt * 24;
        }
      }, launch);
      return;
    }
    launch();
  },
  '0-4'() {                       // Dung Độn · Hỏa Sơn Bích (Directional High-Arc Lava Eruption + Persistent Ground Lava Pools)
    hands.play([['lavaSeal', .14, 1, 0], ['hold', .28], ['lavaErupt', .14, 1, 0], ['hold', .42]]);
    hands.kick = .95;
    const f = FWf(), rgt = RT.clone(), yaw = player.yaw;
    const ventPos = ground(player.pos.clone().addScaledVector(f, 3.4), ARENA - 1.5);
    const ventDur = 5.4 * mods.fuseDur;
    let vent = cloneScultaProp('volcano_vent', false);
    let ownsVentMat = false;
    if (!vent) {
      ownsVentMat = true;
      vent = new THREE.Mesh(new THREE.CylinderGeometry(.55, 1.05, 2.3, 10), getEarthMats().volcano_basalt);
      vent.position.y = 1.15;
      const g = new THREE.Group(); g.add(vent); vent = g;
    }
    vent.position.set(ventPos.x, -2.4, ventPos.z);
    vent.rotation.y = yaw;
    scene.add(vent);
    decals.add(D_CRACK, ventPos.x, ventPos.z, 4.2, ventDur + 1.5, COL.fire, 0);
    burst(18, V3(ventPos.x, .5, ventPos.z), { t: P_SMOKE, a: COL.ash, ka: 1.5, b: COL.fire, kb: .8, add: .18, s0: .6, s1: 1.5, e: 2.8, v0: 2, v1: 7, g: 4, l0: .5, l1: 1.0 });
    flashLight(V3(ventPos.x, 2.4, ventPos.z), COL.fire, 110, 1.4);
    shake(.44); sfx.dotonLava(ventPos);
    fx.add(vent, ventDur, (k, dt) => {
      const rise = easeOut(clamp(k * 9)), sink = k > .84 ? smooth(.84, 1, k) : 0;
      vent.position.y = lerp(-2.4, 0, rise) - sink * 2.6;
      if (k < .78 && Math.random() < .65) {
        PT.add(ventPos.x + rnd(-.38, .38), 2.15, ventPos.z + rnd(-.38, .38), f.x * rnd(1.5, 4.5) + rnd(-1, 1), rnd(4, 8), f.z * rnd(1.5, 4.5) + rnd(-1, 1), .55, .36, .10, P_FLAME, COL.hot, 5, COL.fire, 1, 1);
      }
    }, () => disposeScultaClone(vent, ownsVentMat));

    // Helper: persistent 3D bubbling molten lava pool on the ground that cools & fades before vanishing
    const spawnLavaPool = (lp, rad = 2.6) => {
      const poolDur = 6.5 * mods.fuseDur;
      const g = new THREE.Group();
      const poolMat = fx.mat('lavaPool');
      const coolU = poolMat.uniforms.uCool;
      const poolMesh = new THREE.Mesh(fx.geo.circle, poolMat);
      poolMesh.scale.setScalar(rad);
      poolMesh.position.set(lp.x, .055 + rnd(0, .012), lp.z);
      g.add(poolMesh);
      scene.add(g);
      decals.add(D_SCORCH, lp.x, lp.z, rad * 2.15, poolDur + 1.5, COL.fire, 0);
      let tick = .28;
      fx.add(g, poolDur, (k, dt) => {
        coolU.value = smooth(.68, 1, k);
        const heat = 1 - coolU.value;
        if (Math.random() < .52 * heat + .08) {
          const ang = rnd(TAU), rr = Math.sqrt(Math.random()) * rad * .82;
          PT.add(lp.x + Math.cos(ang) * rr, .14, lp.z + Math.sin(ang) * rr, rnd(-.3, .3), rnd(1.0, 2.8) * (.4 + .6 * heat), rnd(-.3, .3), .55, .36 * (.5 + .5 * heat), .10, P_FLAME, COL.hot, 4.5 * heat, COL.fire, .7 * heat, 1);
        }
        if ((tick -= dt) <= 0) {
          tick = .44;
          for (const e of near(lp, rad * 1.15)) hurt(e, 12, { fuse: true, burn: 2.4, slow: 1.3, col: COL.fire, quiet: true });
        }
      });
    };

    // 7 staggered directional lava bombs arcing high into the sky along aimed FW, raining down into persistent lava pools
    const nVolley = 7;
    for (let i = 0; i < nVolley; i++) {
      after(.08 + i * .10, () => {
        const sp = V3(ventPos.x, 2.25, ventPos.z);
        const spread = ((i / (nVolley - 1)) - .5) * .36 + rnd(-.05, .05);
        const aimDir = f.clone().applyAxisAngle(V3(0, 1, 0), spread).normalize();
        const horizSpd = 10.5 + (i / (nVolley - 1)) * 12.0 + rnd(-1.2, 1.5);
        const upSpd = 13.8 + rnd(0, 4.4);
        const v = V3(aimDir.x * horizSpd, upSpd, aimDir.z * horizSpd);
        let bm = cloneScultaProp('magma_bomb', false);
        let ownsBm = false;
        if (!bm) {
          ownsBm = true;
          bm = new THREE.Mesh(new THREE.IcosahedronGeometry(.40, 1), getEarthMats().volcano_magma);
        } else {
          bm.scale.setScalar(rnd(.78, 1.08));
        }
        bm.position.copy(sp);
        scene.add(bm);
        sfx.fire(sp);
        burst(6, sp, { t: P_FLAME, a: COL.hot, ka: 5, b: COL.fire, kb: 1, s0: .22, s1: .45, e: .08, v0: 2, v1: 6, dir: aimDir, dv: 5, l0: .20, l1: .42 });
        shots.push({
          p: sp, v, life: 2.6, r: .58,
          upd(s, dt) {
            s.v.y -= 24.0 * dt;
            bm.position.copy(s.p);
            bm.rotation.x += dt * 6.5; bm.rotation.z += dt * 5.2;
            PT.add(s.p.x + rnd(-.15, .15), s.p.y + rnd(-.15, .15), s.p.z + rnd(-.15, .15), -s.v.x * .08 + rnd(-.6, .6), rnd(.4, 1.8), -s.v.z * .08 + rnd(-.6, .6), .42, .44, .08, P_FLAME, COL.hot, 5.5, COL.fire, 1.1, 1);
          },
          hit(s, quiet) {
            scene.remove(bm); disposeScultaClone(bm, ownsBm);
            if (quiet) return;
            const lp = ground(s.p, ARENA - 1.2);
            fireBlast(lp, 3.6);
            blast(lp, 3.6, 36, { fuse: true, knock: 8.5, burn: 4.0, stun: .38, guardDmg: 34, col: COL.fire, quiet: i % 2 === 1 });
            spawnLavaPool(lp, rnd(2.2, 2.9));
          }
        });
      });
    }
  },
  '1-4'() {                       // Từ Độn · Hắc Thiết Giáp (Shinki Iron Sand — Sculpted Ferromagnetic Feathers)
    hands.play([['magnetSeal', .15, 1, 0], ['hold', .52]]);
    hands.kick = .6;
    const dur = 4.6 * mods.fuseDur * (mods.earthDur || 1);
    player.earthArmorT = dur; player.earthArmorType = 'iron';
    const g = new THREE.Group();
    const blades = [];
    const nBlades = 8;
    for (let i = 0; i < nBlades; i++) {
      let m = cloneScultaProp('iron_sand_wing', false);
      if (!m) { m = new THREE.Mesh(new THREE.OctahedronGeometry(.26, 0), getEarthMats().iron_sand_metal); m.scale.set(.45, 1.6, .45); }
      g.add(m); blades.push(m);
    }
    scene.add(g);
    blast(player.pos, 7.5, 42, { fuse: true, knock: 11, stun: .5, guardDmg: 35, col: COL.bolt });
    sfx.dotonIron(player.pos); shake(.32);
    hud.announce('磁', 'Từ Độn · Hắc Thiết Giáp', 1.5, 'Giảm 60% ST · Tự bắn phản kim điện từ');
    fx.add(g, dur, (k, dt) => {
      const t = G.uReal.value;
      const enter = easeOut(clamp(k * 7)), exit = 1 - smooth(.88, 1, k);
      g.position.set(player.pos.x, player.y + 1.15, player.pos.z);
      for (let i = 0; i < blades.length; i++) {
        const a = t * 4.2 + (i / blades.length) * TAU;
        const rad = 1.38 * enter;
        blades[i].position.set(Math.cos(a) * rad, Math.sin(t * 3.2 + i * 1.1) * .26, Math.sin(a) * rad);
        blades[i].rotation.set(.18 * Math.sin(t * 4 + i), -a + Math.PI * .5, .14);
        blades[i].scale.setScalar(.88 * enter * exit);
      }
      if (Math.random() < .35) PT.add(player.pos.x + rnd(-1.4, 1.4), player.y + rnd(.4, 1.8), player.pos.z + rnd(-1.4, 1.4), 0, .5, 0, .25, .06, .01, P_SPARK, COL.bolt, 4, COL.ink, 1, 1);
      if (player.earthArmorT <= 0) g.visible = false;
    });
  },
  '2-4'() {                       // Kim Cương Băng Giáp (Domu + Uraume — Sculpted Hexagonal Diamond-Ice Aegis Plates)
    hands.play([['diamondSeal', .15, 1, 0], ['hold', .54]]);
    hands.kick = .65;
    const dur = 5.0 * mods.fuseDur * (mods.earthDur || 1);
    player.earthArmorT = dur; player.earthArmorType = 'diamond';
    player.guard = mods.guardMax || 100;
    const g = new THREE.Group();
    const plates = [];
    for (let i = 0; i < 6; i++) {
      let m = cloneScultaProp('diamond_aegis', false);
      if (!m) { m = new THREE.Mesh(new THREE.OctahedronGeometry(.42, 0), getEarthMats().diamond_ice); }
      g.add(m); plates.push(m);
    }
    const sh = mesh('sph', fx.mat('shell'), null, 1.18);
    sh.material.uniforms.uCol.value.copy(COL.ice); sh.material.uniforms.uPow.value = 2.2; sh.material.uniforms.uK.value = 1.1;
    g.add(sh); scene.add(g);
    sfx.dotonHarden(player.pos); shake(.28);
    hud.announce('剛', 'Kim Cương Băng Giáp', 1.5, 'Giảm 55% ST · Miễn choáng · Phản đóng băng');
    fx.add(g, dur, (k, dt) => {
      const t = G.uReal.value;
      const enter = easeOut(clamp(k * 7)), exit = 1 - smooth(.90, 1, k);
      g.position.set(player.pos.x, player.y + 1.12, player.pos.z);
      sh.material.uniforms.uK.value = (.85 + .30 * Math.sin(t * 8)) * exit;
      for (let i = 0; i < plates.length; i++) {
        const a = t * 1.9 + (i / plates.length) * TAU;
        const rad = 1.26 * enter;
        plates[i].position.set(Math.cos(a) * rad, Math.sin(t * 2.4 + i) * .12, Math.sin(a) * rad);
        plates[i].rotation.y = -a + Math.PI * .5;
        plates[i].scale.setScalar(.82 * enter * exit);
      }
      if (player.earthArmorT <= 0) g.visible = false;
    }, () => {
      const c = V3(player.pos.x, player.y + 1.0, player.pos.z);
      for (let i = 0; i < 8; i++) { const a = i * TAU / 8; iceBurst(V3(c.x + Math.cos(a) * 3.0, 0, c.z + Math.sin(a) * 3.0), 3, .45, 1.1, 1.8, 1.8, 0); }
      blast(c, 7.2, 54, { fuse: true, freeze: 2.2, knock: 12, stun: .55, guardDmg: 48, col: COL.ice });
      sfx.dotonShatter(c); shake(.35);
    });
  },
  '3-4'() {                       // Ngũ Trùng La Sinh Môn (Goju Rashomon — 5 Cascading Demonic Gates!)
    hands.play([['rashomonClap', .12, 1, 0], ['hold', .28], ['rashomonSlam', .14, 1, 0], ['hold', .44]]);
    hands.kick = 1.1;
    const f = FWf(), yaw = player.yaw;
    const base = player.pos.clone();
    hud.announce('羅', 'Ngũ Trùng La Sinh Môn', 1.8, '5 Tầng Cổng Quỷ Phòng Ngự Tuyệt Đối');
    for (let i = 0; i < 5; i++) {
      after(i * .095, () => {
        const gp = base.clone().addScaledVector(f, 3.6 + i * 2.6);
        spawnEarthWall(gp, yaw, { gate: true, gateIdx: i, dur: 5.8 * mods.fuseDur, scale: .88 + i * .06 });
        while (earthWalls.length > 8) { const old = earthWalls.shift(); removeEarthWall(old); }
      });
    }
    feel.fov = Math.max(feel.fov, 8);
  },
  '4-5'() {                       // Sa Độn · Tuyệt Đối Phòng Ngự (Gaara Sculpted Spiral Sandstone Dome + Sand Burial)
    hands.play([['sandDome', .15, 1, 0], ['hold', .55]]);
    const dur = 3.0 * (mods.earthDur || 1);
    player.earthArmorT = dur; player.earthArmorType = 'sand';
    player.guard = mods.guardMax || 100;
    const g = new THREE.Group();
    let dome = cloneScultaProp('sand_sphere', false);
    let ownsDome = false;
    if (!dome) {
      ownsDome = true;
      dome = new THREE.Mesh(new THREE.IcosahedronGeometry(1.45, 1), getEarthMats().sand_stone);
    }
    g.add(dome); scene.add(g);
    sfx.dotonSand(player.pos); shake(.26);
    hud.announce('砂', 'Sa Độn · Tuyệt Đối Phòng Ngự', 1.5, 'Chặn 100% ST · Kết thúc: Sa Bộc Tống Táng!');
    let crushedPose = false;
    fx.add(g, dur, (k, dt) => {
      const enter = easeOut(clamp(k * 7));
      const squeeze = k > .84 ? 1 - smooth(.84, 1, k) * .22 : 1;
      g.position.set(player.pos.x, player.y + 1.15, player.pos.z);
      dome.scale.setScalar(enter * squeeze);
      dome.rotation.y += dt * (2.6 + k * 4.5);
      if (k > .82 && !crushedPose) { crushedPose = true; hands.play([['sandCrush', .10, 1, 0], ['hold', .40]]); hands.kick = 1.0; }
      if (Math.random() < .65) PT.add(player.pos.x + rnd(-1.7, 1.7), player.y + rnd(.2, 2.2), player.pos.z + rnd(-1.7, 1.7), rnd(-2, 2), rnd(.5, 2), rnd(-2, 2), .45, .35, .15, P_SMOKE, COL.earthHot, 1.1, COL.earth, .4, .2);
      if (player.earthArmorT <= 0) g.visible = false;
    }, () => {
      disposeScultaClone(dome, ownsDome);
      const c = V3(player.pos.x, player.y + 1.0, player.pos.z);
      burst(36, c, { t: P_SMOKE, a: COL.earthHot, ka: 1.6, b: COL.earth, kb: .7, add: .2, s0: .9, s1: 2.2, e: 4.5, v0: 6, v1: 22, g: 4, l0: .55, l1: 1.15 });
      debris.add(28, c, 12, 14, .30, C(.52, .42, .28));
      blast(c, 10.5, 78, { fuse: true, knock: 16, lift: 4.5, stun: 1.0, guardDmg: 85, col: COL.earth });
      impactFrame(c, COL.earth, .10); hitStop(.06); shake(.65); sfx.dotonSandCrush(c);
    });
  },
  '4-6'() {                       // Địa Bộc Thiên Tinh (Authentic Pain Chibaku Tensei — Tiny Black Singularity -> Earth Slabs Accrete Into Colossal Rocky Planetoid -> Cataclysmic Slam & Debris Explosion)
    hands.play([['chibakuClap', .15, 1, 0], ['hold', .42], ['chibakuOrb', .18, 1, 0], ['hold', .65]]);
    const t = aim(36, .12), groundPt = ground(t.p, ARENA - 4);
    const skyY = 16.5;
    const root = new THREE.Group();
    scene.add(root);

    // Phase 0: Tiny pitch-black singularity orb cupped right between the player's palms in handScene
    const hOrbGeo = new THREE.SphereGeometry(1.15, 18, 14);
    const hOrbMat = new THREE.MeshBasicMaterial({ color: 0x010102 });
    const hHaloGeo = new THREE.RingGeometry(1.22, 1.48, 28);
    const hHaloMat = new THREE.MeshBasicMaterial({ color: 0xeaf0ff, transparent: true, opacity: .88, side: THREE.DoubleSide, toneMapped: false });
    const handSing = new THREE.Group();
    handSing.add(new THREE.Mesh(hOrbGeo, hOrbMat), new THREE.Mesh(hHaloGeo, hHaloMat));
    handSing.position.set(0, -6.2, -26.5);
    handScene.add(handSing);

    // Phase 1-3: World-space tiny black hole singularity + thin crisp white/silver lensing halo
    const singGroup = new THREE.Group();
    const singGeo = new THREE.SphereGeometry(.42, 20, 16);
    const singMat = new THREE.MeshBasicMaterial({ color: 0x010102 });
    const lensGeo = new THREE.RingGeometry(.46, .62, 32);
    const lensMat = new THREE.MeshBasicMaterial({ color: 0xe8eeff, transparent: true, opacity: .9, side: THREE.DoubleSide, toneMapped: false });
    const lensMesh = new THREE.Mesh(lensGeo, lensMat);
    singGroup.add(new THREE.Mesh(singGeo, singMat), lensMesh);
    const launchFrom = player.pos.clone().addScaledVector(FW, 2.2); launchFrom.y = Math.max(1.8, player.y + 1.5);
    singGroup.position.copy(launchFrom);
    singGroup.visible = false;
    root.add(singGroup);

    // Sculpted natural-rock planetoid core (grows as earth slabs pack onto the black hole)
    const planet = new THREE.Group();
    let core = cloneScultaProp('chibaku_core', false);
    let ownsCore = false;
    if (!core) { ownsCore = true; core = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4, 1), getEarthMats().chibaku_rock); }
    planet.add(core);
    planet.position.set(groundPt.x, skyY, groundPt.z);
    planet.scale.setScalar(.001);
    planet.visible = false;
    root.add(planet);

    // 32 real 3D torn-up earth & rock slabs (natural brown/ochre/basalt — ZERO purple!)
    const emats = getEarthMats();
    const slabMats = [emats.chibaku_rock, emats.chibaku_crust, emats.earth_basalt];
    const rockGeo = new THREE.DodecahedronGeometry(.62, 0);
    const slabGeo = new THREE.BoxGeometry(1.35, .52, 1.15);
    const slabs = [];
    for (let i = 0; i < 32; i++) {
      const ang = (i / 32) * TAU + rnd(-.18, .18);
      const dist = rnd(3.2, 15.8);
      const isSlab = (i % 3 !== 0);
      const m = new THREE.Mesh(isSlab ? slabGeo : rockGeo, slabMats[i % slabMats.length]);
      const sc = rnd(.85, 1.75);
      m.scale.set(sc * rnd(.8, 1.25), sc * rnd(.65, 1.15), sc * rnd(.8, 1.25));
      m.rotation.set(rnd(TAU), rnd(TAU), rnd(TAU));
      const sx = clamp(groundPt.x + Math.cos(ang) * dist, -ARENA + 1.5, ARENA - 1.5);
      const sz = clamp(groundPt.z + Math.sin(ang) * dist, -ARENA + 1.5, ARENA - 1.5);
      m.position.set(sx, -.8, sz);
      m.visible = false;
      root.add(m);
      // Target local attachment point on the growing rocky planetoid surface
      const phi = Math.acos(rnd(-.92, .92)), theta = rnd(TAU);
      const attachDir = V3(Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta));
      slabs.push({
        m, sx, sz, ang, dist,
        startT: .72 + (i / 32) * 1.48,
        flyDur: rnd(.58, .88),
        attachDir, attachR: rnd(2.2, 3.65),
        spin: V3(rnd(-3.5, 3.5), rnd(-3.5, 3.5), rnd(-3.5, 3.5)),
        state: 0, // 0=underground, 1=rising, 2=latched to planet, 3=blasted outward
        vel: V3(),
      });
    }

    const w = warp(singGroup.position, .9, 2.2, 1.1, 3.8, 1);
    const lt = flashLight(singGroup.position, C(.92, .94, 1), 45, 3.6, singGroup.position, 1.5);
    sfx.voidOpen(); shake(.40);
    hud.announce('星', 'Địa Bộc Thiên Tinh', 2.0, 'Chibaku Tensei!');

    const palmDur = .44;
    const ascendEnd = .92;
    const accreteEnd = 3.05 * mods.fuseDur;
    const hangEnd = accreteEnd + .16;
    const slamEnd = hangEnd + .40;
    const totalDur = slamEnd + 1.35;
    let launched = false, crackedGround = false, slammed = false;
    const tmpP = V3();

    const cleanup46 = () => {
      w.dead = true; if (lt) lt.life = 0;
      if (handSing.parent) handScene.remove(handSing);
      hOrbGeo.dispose(); hOrbMat.dispose(); hHaloGeo.dispose(); hHaloMat.dispose();
      singGeo.dispose(); singMat.dispose(); lensGeo.dispose(); lensMat.dispose();
      rockGeo.dispose(); slabGeo.dispose();
      disposeScultaClone(core, ownsCore);
    };
    fx.add(root, totalDur, (k, dt, f) => {
      const ft = f.t;
      // Phase 0: tiny black hole cupped between palms
      if (ft < palmDur) {
        const u = ft / palmDur;
        handSing.scale.setScalar(.35 + .65 * easeOut(u));
        handSing.children[1].rotation.z += dt * 5;
        handSing.position.y = lerp(-6.8, -4.6, u * u);
      } else if (handSing.parent) {
        handScene.remove(handSing);
      }

      // Phase 1: tiny black hole shoots up into the sky
      if (ft >= palmDur && !launched) {
        launched = true;
        singGroup.visible = true;
        sfx.wind(launchFrom);
      }
      if (ft >= palmDur && ft < ascendEnd) {
        const u = easeOut((ft - palmDur) / (ascendEnd - palmDur));
        singGroup.position.set(
          lerp(launchFrom.x, groundPt.x, u),
          lerp(launchFrom.y, skyY, u),
          lerp(launchFrom.z, groundPt.z, u)
        );
        lensMesh.lookAt(camera.position);
        lensMesh.rotation.z += dt * 4;
      }

      // Phase 2: hovering black hole rips 3D earth/rock slabs from ground & builds colossal rocky moon
      if (ft >= ascendEnd && ft < hangEnd) {
        if (!crackedGround) {
          crackedGround = true;
          decals.add(D_CRACK, groundPt.x, groundPt.z, 14.5, 10, COL.earth, 0);
          sfx.chibakuRumble(groundPt);
          shake(.55);
        }
        const accU = clamp((ft - ascendEnd) / (accreteEnd - ascendEnd));
        singGroup.position.set(groundPt.x, skyY, groundPt.z);
        lensMesh.lookAt(camera.position);
        // Once slabs pack in, hide the tiny black hole inside the massive rock shell
        singGroup.visible = accU < .48;
        if (accU > .08) {
          planet.visible = true;
          planet.position.set(groundPt.x, skyY, groundPt.z);
          planet.scale.setScalar(lerp(.12, 2.55, easeOut((accU - .08) / .92)));
          core.rotation.y += dt * 1.1; core.rotation.x += dt * .45;
        }
        // Pull enemies off the ground toward the sky planetoid
        const R = 17.5 * mods.pull;
        for (const e of yok) {
          if (e.dead || (e.isPvp && e.isAlly)) continue;
          const dx = groundPt.x - e.pos.x, dz = groundPt.z - e.pos.z, dy = skyY - (e.y || 0);
          const d = Math.hypot(dx, dy, dz);
          if (d < R && d > .4) {
            const q = (1 - d / R) * 46 * dt / e.K.mass;
            if (e.isPvp) { pvp.pushOppForce(dx / d * q * 1.5, dz / d * q * 1.5, Math.min(9, dy * .65), 'pull', e.pvpSlot); }
            else { e.imp.x += dx / d * q; e.imp.z += dz / d * q; e.vy = clamp(dy * 2.5, -2, 11); e.air = true; e.stun = Math.max(e.stun, .35); }
          }
        }
        // Update 32 torn-up 3D earth/rock slabs ripping from the ground into the planetoid
        for (const s of slabs) {
          if (s.state === 0 && ft >= s.startT) {
            s.state = 1; s.m.visible = true;
            burst(5, V3(s.sx, .35, s.sz), { t: P_SMOKE, a: C(.50, .40, .28), ka: .9, b: C(.24, .19, .14), kb: .5, add: .05, s0: .55, s1: 1.35, e: 2.2, v0: 1.5, v1: 5.5, g: -1.8, l0: .45, l1: .85 });
          }
          if (s.state === 1) {
            const su = clamp((ft - s.startT) / s.flyDur);
            const curve = su * su;
            const swirlA = s.ang + su * 1.4;
            const curR = lerp(s.dist, s.attachR * clamp(accU + .35, .4, 1.15), curve);
            const px = groundPt.x + Math.cos(swirlA) * curR;
            const pz = groundPt.z + Math.sin(swirlA) * curR;
            const py = lerp(-.2, skyY + s.attachDir.y * s.attachR * .85, Math.pow(su, 1.45));
            s.m.position.set(px, py, pz);
            s.m.rotation.x += s.spin.x * dt; s.m.rotation.y += s.spin.y * dt; s.m.rotation.z += s.spin.z * dt;
            if (su >= 1) { s.state = 2; }
          } else if (s.state === 2) {
            const pScale = lerp(.42, 1.08, accU);
            tmpP.copy(s.attachDir).applyEuler(core.rotation).multiplyScalar(s.attachR * pScale);
            s.m.position.set(groundPt.x + tmpP.x, skyY + tmpP.y, groundPt.z + tmpP.z);
            s.m.rotation.y += dt * 1.1;
          }
        }
        // Earthy dust & gravel updraft streaks
        if (Math.random() < .82) {
          const rx = groundPt.x + rnd(-13, 13), rz = groundPt.z + rnd(-13, 13);
          PT.add(rx, .25, rz, (groundPt.x - rx) * 1.15, rnd(8, 16), (groundPt.z - rz) * 1.15, .65, .36, .18, P_SMOKE, C(.52, .42, .30), 1.0, C(.28, .22, .16), .7, .05, { drag: .6 });
        }
      }

      // Phase 3: Colossal rocky planetoid plummets straight into the ground
      if (ft >= hangEnd && ft < slamEnd) {
        const u = clamp((ft - hangEnd) / (slamEnd - hangEnd));
        const curY = lerp(skyY, 2.2, u * u * u);
        planet.position.y = curY;
        core.rotation.x += dt * 5.5;
        for (const s of slabs) {
          if (s.state >= 1 && s.state <= 2) {
            tmpP.copy(s.attachDir).applyEuler(core.rotation).multiplyScalar(s.attachR * 1.08);
            s.m.position.set(groundPt.x + tmpP.x, curY + tmpP.y, groundPt.z + tmpP.z);
          }
        }
        if (Math.random() < .85) {
          PT.add(groundPt.x + rnd(-3.5, 3.5), curY - 2.5, groundPt.z + rnd(-3.5, 3.5), rnd(-2, 2), rnd(4, 10), rnd(-2, 2), .35, 1.2, 2.8, P_SMOKE, C(.55, .44, .30), .9, C(.25, .20, .15), .4, .05);
        }
      }

      // Phase 4: Cataclysmic ground impact — shatter planetoid & blast 3D rocks outward in all directions!
      if (ft >= slamEnd - .03 && !slammed) {
        slammed = true;
        w.dead = true; if (lt) lt.life = 0;
        singGroup.visible = false;
        planet.visible = false;
        const impP = V3(groundPt.x, .8, groundPt.z);
        decals.add(D_CRACK, groundPt.x, groundPt.z, 18.0, 12, COL.earth, 0);
        decals.add(D_SHOCK, groundPt.x, groundPt.z, 22.0, .65, COL.earthHot, 2.2);
        burst(64, impP, { t: P_SMOKE, a: C(.58, .48, .34), ka: 1.3, b: C(.26, .21, .16), kb: .8, add: .08, s0: 2.0, s1: 5.0, e: 9.0, v0: 10, v1: 34, g: 4, l0: .85, l1: 1.7 });
        debris.add(55, impP, 22, 22, .48, C(.38, .30, .22));
        blast(impP, 16.0, 128, { fuse: true, knock: 26, lift: 7.5, stun: 1.4, guardDmg: 100, col: COL.earth });
        flashLight(impP, COL.earthHot, 150, .55);
        impactFrame(impP, COL.earth, .12); hitStop(.09); shake(1.35); sfx.chibakuImpact(impP); feel.fov = 18;
        // Launch all 32 giant 3D rock slabs radially outward across the arena
        for (const s of slabs) {
          s.state = 3; s.m.visible = true;
          const outA = rnd(TAU), spd = rnd(14, 32);
          s.m.position.set(groundPt.x + Math.cos(outA) * rnd(.8, 3.2), rnd(1.0, 3.8), groundPt.z + Math.sin(outA) * rnd(.8, 3.2));
          s.vel.set(Math.cos(outA) * spd, rnd(7, 19), Math.sin(outA) * spd);
          s.spin.set(rnd(-8, 8), rnd(-8, 8), rnd(-8, 8));
        }
      }
      if (slammed) {
        const fade = clamp((ft - slamEnd) / (totalDur - slamEnd));
        for (const s of slabs) {
          if (s.state !== 3) continue;
          s.vel.y -= 26 * dt;
          s.m.position.addScaledVector(s.vel, dt);
          if (s.m.position.y < .45) {
            s.m.position.y = .45;
            s.vel.y = Math.abs(s.vel.y) * .32;
            s.vel.x *= .68; s.vel.z *= .68;
          }
          s.m.rotation.x += s.spin.x * dt; s.m.rotation.y += s.spin.y * dt; s.m.rotation.z += s.spin.z * dt;
          if (fade > .68) s.m.scale.multiplyScalar(Math.max(0, 1 - dt * 2.8));
        }
      }
    }, cleanup46, cleanup46);
  },
  '4-7'() {                       // Phản Trọng Lực Hệ Thống (Anti-Gravity System — Kenjaku JJK 3D Gravity Field)
    hands.play([['earth', .12, 1, 0], ['hold', .22], ['antiGravPress', .14, 1, 0], ['hold', .48]]);
    hands.kick = .95;
    const dur = 3.2 * mods.fuseDur * (mods.earthDur || 1), R = 10.5;
    const cen = V3(player.pos.x, .15, player.pos.z);
    const g = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(R - .55, R, 56);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xff2244, transparent: true, opacity: .88, side: THREE.DoubleSide, toneMapped: false });
    const ringM = new THREE.Mesh(ringGeo, ringMat); ringM.rotation.x = -Math.PI / 2; ringM.position.y = .15;
    const innerGeo = new THREE.RingGeometry(R * .62 - .22, R * .62, 48);
    const innerM = new THREE.Mesh(innerGeo, ringMat); innerM.rotation.x = -Math.PI / 2; innerM.position.y = .14;
    const fillGeo = new THREE.CircleGeometry(R, 44);
    const fillMat = new THREE.MeshBasicMaterial({ color: 0x1e040c, transparent: true, opacity: .32, side: THREE.DoubleSide });
    const fillM = new THREE.Mesh(fillGeo, fillMat); fillM.rotation.x = -Math.PI / 2; fillM.position.y = .10;
    // 8 downward-crushing 3D gravity pressure ribbons + levitating/slamming floor rubble chunks
    const ribGeo = new THREE.CylinderGeometry(.06, .22, 6.2, 6, 1, true);
    const ribMat = new THREE.MeshBasicMaterial({ color: 0xff2848, transparent: true, opacity: .45, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
    const ribs = [];
    const rubGeo = new THREE.DodecahedronGeometry(.30, 0);
    const rubMat = getEarthMats().earth_dark;
    const rubbles = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const rb = new THREE.Mesh(ribGeo, ribMat);
      rb.position.set(Math.cos(a) * R * .82, 3.2, Math.sin(a) * R * .82);
      g.add(rb); ribs.push({ m: rb, a });
      const ch = new THREE.Mesh(rubGeo, rubMat);
      ch.position.set(Math.cos(a + .35) * rnd(3.2, R * .85), .3, Math.sin(a + .35) * rnd(3.2, R * .85));
      g.add(ch); rubbles.push({ m: ch, phase: rnd(TAU) });
    }
    g.add(ringM, innerM, fillM);
    g.position.set(cen.x, 0, cen.z);
    scene.add(g);
    decals.add(D_CRACK, cen.x, cen.z, R * 1.05, dur + 2, COL.red, 0);
    decals.add(D_SEAL, cen.x, cen.z, R * 1.85, dur, COL.red, 1.4);
    sfx.dotonGravity(cen); shake(.65); feel.fov = Math.max(feel.fov, 10);
    hud.announce('重', 'Phản Trọng Lực Hệ Thống', 1.6, 'Đè bẹp mọi mục tiêu & phá Thủ tức thì!');
    let tick = 0, pulsed = false;
    fx.add(g, dur, (k, dt) => {
      g.position.set(player.pos.x, 0, player.pos.z);
      const curC = V3(player.pos.x, .2, player.pos.z);
      const t = G.uReal.value;
      const pulse = 1 + .035 * Math.sin(t * 18);
      ringM.scale.setScalar(pulse);
      innerM.rotation.z += dt * 1.6;
      for (const rb of ribs) {
        const drop = (t * 2.8 + rb.a) % 1;
        rb.m.position.y = lerp(5.4, 1.0, drop * drop);
        rb.m.scale.y = .65 + .55 * (1 - drop);
      }
      for (const ch of rubbles) {
        const cyc = (t * 1.8 + ch.phase) % 1;
        ch.m.position.y = cyc < .65 ? lerp(.25, 1.35, cyc / .65) : lerp(1.35, .18, ((cyc - .65) / .35) ** 2);
        ch.m.rotation.x += dt * 2.4; ch.m.rotation.z += dt * 1.8;
      }
      for (const o of orbs) if (!o.dead && !o.back && Math.hypot(o.p.x - curC.x, o.p.z - curC.z) < R) { o.v.y = -32; if (o.p.y < .4) o.dead = true; }
      if (Math.random() < .7) PT.add(curC.x + rnd(-R * .8, R * .8), rnd(3.5, 6.5), curC.z + rnd(-R * .8, R * .8), 0, -18, 0, .35, .10, .02, P_SPARK, COL.redHot, 5, COL.ink, 1, 1, { st: .4 });
      if ((tick -= dt) <= 0) {
        tick = .34;
        const quiet = pulsed;
        pulsed = true;
        for (const e of near(curC, R)) {
          if (!e.isPvp) { e.vy = -24; e.y = Math.max(0, (e.y || 0) - 2.5); e.air = false; e.slammed = true; }
          else pvp.pushOppForce(0, 0, -14, 'pull', e.pvpSlot);
          hurt(e, 24, { fuse: true, stun: .45, slow: 1.8, guardDmg: 65, col: COL.red, quiet });
        }
      }
    }, () => { ringGeo.dispose(); innerGeo.dispose(); fillGeo.dispose(); ribGeo.dispose(); rubGeo.dispose(); ringMat.dispose(); fillMat.dispose(); ribMat.dispose(); });
  },
};

/* ---------- the realm: an endless sea, an eclipse, and hands of gold ---------- */
const giants = { rigs: [], built: false };
function buildGiants() {
  const mk = () => stdMat({ color: 0xffffff, roughness: .30, metalness: 1, envMapIntensity: 1.0 }, 'giant', { u: HU, vPars: 'varying vec3 vL; attribute vec3 aRest; varying vec2 vHuv;', vMain: 'vL=aRest; vHuv=uv;', fPars: 'varying vec3 vL; varying vec2 vHuv; uniform sampler2D uSkN, uSkM;', fColor: `{ float n=texture2D(uNoise,vL.xy*.045).r, c=texture2D(uNoise,vL.xy*.030+.3).a; diffuseColor.rgb=mix(vec3(.62,.33,.085),vec3(.98,.62,.21),n); diffuseColor.rgb*=.35+.65*smoothstep(.16,.42,n+.12); float ck=smoothstep(.93,.97,c); diffuseColor.rgb*=1.-ck*.9; }`,
    fRough: 'roughnessFactor=.24+.40*texture2D(uNoise,vL.xy*.09).g;', fEmis: `{ float c=texture2D(uNoise,vL.xy*.030+.3).a; vec3 V=normalize(cameraPosition-wPos); vec3 N=normalize(normal*mat3(viewMatrix)); float fr=pow(1.-saturate(dot(N,V)),2.4); totalEmissiveRadiance+=vec3(1.,.36,.09)*(smoothstep(.93,.97,c)*3.2+fr*.75)+diffuseColor.rgb*vec3(.9,.42,.2)*(.05+.55*pow(saturate(dot(N,uMoonDir)*.6+.4),2.))+vec3(1.,.42,.12)*texture2D(uSkM,vHuv).b*2.2*(.5+.5*sin(vL.y*.5-uTime*4.)); if(wPos.y<-.1) discard; if(distance(wPos.xz,uRealm.xz)<48.){ float en=vL.y+13.5-texture2D(uNoise,vL.xz*.07+vL.y*.03).r*7.; if(en<0.) discard; totalEmissiveRadiance+=vec3(4.,1.3,.35)*exp(-en*1.6); } }`,
    fNormal: `{ vec3 q=vec3(texture2D(uNoise,vL.xy*.10).g,texture2D(uNoise,vL.zy*.10).g,texture2D(uNoise,vL.xz*.10).g)-.5; normal=normalize(normal+q*.16);
      vec3 q0=dFdx(-vViewPosition), q1=dFdy(-vViewPosition); vec2 s0=dFdx(vHuv), s1=dFdy(vHuv); vec3 p1=cross(q1,normal), p0=cross(normal,q0), T=p1*s0.x+p0*s1.x, B=p1*s0.y+p0*s1.y; float d=max(dot(T,T),dot(B,B)), k=d==0.?0.:faceDirection*inversesqrt(d); vec3 m=texture2D(uSkN,vHuv).xyz*2.-1.; normal=normalize(T*(m.x*k)+B*(m.y*k)+normal*m.z); }` });
  const m = mk(); giants.rigs = [0, 1, 0, 1].map((l, i) => { const r = new HandRig(0, m, l); r.mesh.castShadow = r.mesh.receiveShadow = false; const g = new THREE.Group(); g.add(r.root); g.visible = false; scene.add(g); r.g = g; r.cur = POSE.realm[l ? 'L' : 'R'].slice(); return r; });
  for (const i of [2, 3]) { giants.rigs[i].cur = POSE.slam.R.slice(); giants.rigs[i].apply(giants.rigs[i].cur); giants.rigs[i].g.scale.setScalar(.35); }
}
function mergeStaticGroup(root, skipSet = null, markShared = false) {
  root.updateMatrixWorld(true);
  const buckets = new Map(), toRemove = [], oldGeos = new Set();
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || !o.geometry || !o.material || Array.isArray(o.material)) return;
    if (skipSet && skipSet.has(o)) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    const key = `${o.material.uuid}|${o.receiveShadow ? 1 : 0}|${o.castShadow ? 1 : 0}`;
    let b = buckets.get(key);
    if (!b) { b = { mat: o.material, recv: !!o.receiveShadow, cast: !!o.castShadow, geos: [] }; buckets.set(key, b); }
    b.geos.push(g);
    toRemove.push(o);
    oldGeos.add(o.geometry);
  });
  for (const o of toRemove) o.parent?.remove(o);
  for (const g of oldGeos) if (!g.userData?._shared) g.dispose();
  for (let i = root.children.length - 1; i >= 0; i--) {
    const ch = root.children[i];
    if (ch.isGroup && ch.children.length === 0) root.remove(ch);
  }
  for (const b of buckets.values()) {
    let geo = null;
    if (b.geos.length === 1) geo = b.geos[0];
    else { geo = mergeGeometries(b.geos, false); for (const g of b.geos) g.dispose(); }
    if (geo) {
      if (markShared) geo.userData._shared = true;
      const m = new THREE.Mesh(geo, b.mat); m.receiveShadow = b.recv; m.castShadow = b.cast; root.add(m);
    }
  }
}
function buildShrineDomain() {
  const g = new THREE.Group();
  // PBR materials reusing cached procedural texture sets
  const rockSet = bakeSet(Q.tex / 2, BODY.rock, 4);
  const tileSet = bakeSet(Q.tex / 2, BODY.tile, 4.5);
  const woodSet = bakeSet(Q.tex / 2, BODY.wood, 3.2);
  const boneSet = bakeSet(Q.tex / 2, BODY.bark, 5);
  const stoneM = stdMat({ ...rockSet, color: 0x2a181c, roughness: .82, metalness: .18 }, 'domStone', {
    fEmis: `{ float cr=smoothstep(.76,.94,texture2D(uNoise,wPos.xz*.28+wPos.y*.22).a); totalEmissiveRadiance+=vec3(1.1,.05,.07)*cr*.55; }`
  });
  const tileM = stdMat({ ...tileSet, color: 0x1a0c10, roughness: .42, metalness: .38 }, 'domTile', {
    fEmis: `{ float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.8); totalEmissiveRadiance+=vec3(.75,.04,.06)*rim*.55; }`
  });
  const lacquerM = stdMat({ ...woodSet, color: 0x6a0912, roughness: .32, metalness: .32, emissive: 0x3b0308, emissiveIntensity: 1.1 }, 'domLacquer');
  const darkWoodM = stdMat({ ...woodSet, color: 0x16070a, roughness: .52, metalness: .28 }, 'domWoodD');
  const boneM = stdMat({ ...boneSet, color: 0xe6d7c3, roughness: .54, metalness: .06 }, 'domBone', {
    fEmis: `{ float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.0); totalEmissiveRadiance+=vec3(.65,.08,.06)*rim*.38; }`
  });
  const boneDarkM = stdMat({ ...boneSet, color: 0xb59f88, roughness: .68, metalness: .05 }, 'domBoneD');
  const goldM = new THREE.MeshStandardMaterial({ color: 0xc98a2c, roughness: .30, metalness: .78, emissive: 0x4a1204, emissiveIntensity: .5 });
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xff2233 });
  const blackM = new THREE.MeshBasicMaterial({ color: 0x030001 });
  const shideM = new THREE.MeshStandardMaterial({ color: 0xf4ebe2, roughness: .7, side: THREE.DoubleSide, emissive: 0x4a0810, emissiveIntensity: .35 });

  // Helper: authentic swept curved Japanese zushi pagoda roof (matching anime Malevolent Shrine)
  const addCurvedRoof = (a, b, ra, H, U, ry, top = 0) => {
    const sides = [[0, a, b, ra], [1, b, a, 0], [2, a, b, ra], [3, b, a, 0]], NU = 24, NV = 10;
    const prof = v => H * (.38 * v + .62 * v * v);
    const pt = (s, u, v) => {
      const [k, hw, hd, rr] = sides[s];
      const lift = U * Math.pow(Math.abs(u), 2.8) * (1 - v) ** 1.8;
      const ex = 1 + .05 * Math.abs(u) ** 2.6 * (1 - v);
      const lx = lerp(hw * u, (k % 2 ? top : rr + top) * u, v) * ex;
      const lz = lerp(hd, k % 2 ? ra + top : top, v) * ex;
      const yy = prof(v) + lift;
      return k === 0 ? [lx, yy, lz] : k === 2 ? [-lx, yy, -lz] : k === 1 ? [lz, yy, -lx] : [-lz, yy, lx];
    };
    for (const under of [0, 1]) for (let s = 0; s < 4; s++) {
      const P = [], T = [], I = [], hw = sides[s][1], len = Math.hypot(H, sides[s][2]);
      for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
        const u = i / NU * 2 - 1, v = j / NV, p = pt(s, u, v);
        P.push(p[0], p[1] - under * .28, p[2]);
        T.push(u * hw * .35, v * len * .35);
      }
      for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
        const p = j * (NU + 1) + i, q = p + NU + 1;
        under ? I.push(p, q, p + 1, q, q + 1, p + 1) : I.push(p, p + 1, q, q, p + 1, q + 1);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2));
      geo.setIndex(I); geo.computeVertexNormals();
      const nm = geo.attributes.normal;
      if ((under ? -1 : 1) * nm.getY(NU / 2 | 0) < 0) { for (let i = 0; i < I.length; i += 3) [I[i], I[i + 1]] = [I[i + 1], I[i]]; geo.setIndex(I); geo.computeVertexNormals(); }
      const m = new THREE.Mesh(geo, under ? lacquerM : tileM); m.position.y = ry; g.add(m);
    }
    // Swept hip ridges & upturned corner oni-gawara finials
    for (let s = 0; s < 4; s++) {
      const hipPts = [];
      for (let i = 0; i <= 8; i++) { const p = pt(s, 1, i / 8); hipPts.push(V3(p[0], ry + p[1] + .16, p[2])); }
      g.add(new THREE.Mesh(taperedTube(hipPts, .24, .14, 14, 7), lacquerM));
      const tip = hipPts[0];
      const horn = new THREE.Mesh(taperedTube([tip.clone(), tip.clone().add(V3(Math.sign(tip.x) * .65, .75, Math.sign(tip.z) * .65)), tip.clone().add(V3(Math.sign(tip.x) * .95, 1.65, Math.sign(tip.z) * .95))], .22, .04, 10, 6), goldM);
      g.add(horn);
    }
    if (ra > .3) {
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(ra * 2 + 1.4, .58, .52), tileM); ridge.position.y = ry + H + .24; g.add(ridge);
      for (const sx of [-1, 1]) {
        const fin = new THREE.Mesh(taperedTube([V3(sx * (ra + .6), ry + H + .2, 0), V3(sx * (ra + 1.2), ry + H + 1.1, 0), V3(sx * (ra + .95), ry + H + 2.0, 0)], .28, .06, 10, 6), goldM);
        g.add(fin);
      }
    }
  };

  // Helper: sculpted skull cluster element (cranium + jaw + dark eye sockets)
  const addSkull = (x, y, z, s = 1, ry = 0, rx = 0) => {
    const sk = new THREE.Group();
    const cran = new THREE.Mesh(new THREE.SphereGeometry(.55 * s, 10, 8), boneM); cran.scale.set(.92, 1.0, 1.12);
    const jaw = new THREE.Mesh(new THREE.CylinderGeometry(.32 * s, .24 * s, .42 * s, 7), boneDarkM); jaw.position.set(0, -.36 * s, .18 * s);
    sk.add(cran, jaw);
    for (const sx of [-1, 1]) {
      const sock = new THREE.Mesh(new THREE.SphereGeometry(.14 * s, 6, 6), blackM);
      sock.position.set(sx * .20 * s, -.04 * s, .46 * s); sk.add(sock);
    }
    sk.position.set(x, y, z); sk.rotation.set(rx, ry, 0); g.add(sk);
  };

  // 1. Stepped obsidian-basalt foundation & crimson stairs
  const b1 = new THREE.Mesh(new THREE.CylinderGeometry(11.8, 13.4, 1.6, 8), stoneM); b1.position.y = .8; b1.rotation.y = Math.PI / 8;
  const b2 = new THREE.Mesh(new THREE.CylinderGeometry(9.4, 10.6, 1.3, 8), lacquerM); b2.position.y = 2.15; b2.rotation.y = Math.PI / 8;
  const b3 = new THREE.Mesh(new THREE.BoxGeometry(11.4, 1.0, 9.8), stoneM); b3.position.y = 3.2;
  g.add(b1, b2, b3);
  for (let i = 0; i < 5; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(7.2 - i * .45, .42, 1.05), i % 2 ? lacquerM : stoneM);
    step.position.set(0, .32 + i * .68, 9.6 - i * .92); g.add(step);
  }

  // 2. Mound of skulls & giant curved ribcage arches cradling the shrine
  for (let i = 0; i < 28; i++) {
    const ang = (i / 28) * TAU + (i % 3) * .08;
    if (Math.abs(Math.sin(ang)) < .34 && Math.cos(ang) > .5) continue; // keep stairs clear
    const rad = 10.2 + (i % 3) * 1.15, h = .65 + (i % 4) * .48;
    addSkull(Math.sin(ang) * rad, h, Math.cos(ang) * rad, .85 + (i % 3) * .28, ang + Math.PI, -.15);
  }
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const zOff = -4.2 + k * 2.9, rSpan = 7.4 + k * .65;
      const rib = new THREE.Mesh(taperedTube([
        V3(sx * (rSpan + 3.2), .2, zOff + 1.2),
        V3(sx * (rSpan + 4.4), 3.6 + k * .4, zOff + .6),
        V3(sx * (rSpan + 2.2), 7.2 + k * .5, zOff),
        V3(sx * (rSpan - .8), 8.6 + k * .4, zOff - .4),
      ], .46, .10, 18, 8), boneM);
      g.add(rib);
    }
  }

  // 3. Fluted crimson-lacquer sanctum columns with bone collars
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(.56, .72, 7.2, 14), lacquerM);
    col.position.set(sx * 4.7, 7.1, sz * 3.9); g.add(col);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(.92, 1.08, .55, 10), stoneM);
    base.position.set(sx * 4.7, 3.85, sz * 3.9); g.add(base);
    for (let r = 0; r < 3; r++) {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(.68, .12, 8, 16), r === 1 ? goldM : boneM);
      collar.position.set(sx * 4.7, 4.9 + r * 2.0, sz * 3.9); collar.rotation.x = Math.PI / 2; g.add(collar);
    }
  }

  // 4. Iconic Demonic Maw Sanctum (abyssal throat + custom GLSL blood-flame core + curved fangs)
  const mawCoreM = shader(
    `varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    `uniform sampler2D uNoise; uniform float uTime; varying vec2 vU; void main(){
      vec2 p=vU-.5; float r=length(p*vec2(1.1,.9));
      float n=texture2D(uNoise,vec2(vU.x*2.2,vU.y*1.6-uTime*.55)).r*.65+texture2D(uNoise,vec2(vU.x*4.5+uTime*.2,vU.y*3.0-uTime*1.1)).b*.35;
      float throat=smoothstep(.48,.08,r+(n-.5)*.18);
      vec3 col=mix(vec3(.04,.0,.005),vec3(1.8,.08,.06),throat*(.65+.55*n));
      col+=vec3(2.8,.45,.18)*pow(throat,3.2)*n;
      gl_FragColor=vec4(col,1.);
    }`
  );
  const mawBack = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 6.4), mawCoreM); mawBack.position.set(0, 6.4, 2.35); g.add(mawBack);
  const mawBox = new THREE.Mesh(new THREE.BoxGeometry(8.2, 6.8, 6.6), darkWoodM); mawBox.position.set(0, 6.6, -.95); g.add(mawBox);
  // Sculpted upper & lower jawbones with curved fangs
  const upperJaw = new THREE.Mesh(taperedTube([V3(-3.8, 7.6, 3.0), V3(-2.0, 8.3, 4.1), V3(0, 8.5, 4.5), V3(2.0, 8.3, 4.1), V3(3.8, 7.6, 3.0)], .52, .52, 20, 8), boneM);
  const lowerJaw = new THREE.Mesh(taperedTube([V3(-3.5, 4.2, 3.2), V3(-1.8, 3.7, 4.1), V3(0, 3.55, 4.4), V3(1.8, 3.7, 4.1), V3(3.5, 4.2, 3.2)], .44, .44, 20, 8), boneDarkM);
  g.add(upperJaw, lowerJaw);
  for (let i = -4; i <= 4; i++) {
    const u = i / 4, x = u * 3.1, z = 4.35 - u * u * 1.15;
    const lenT = 1.45 - Math.abs(u) * .35, lenB = 1.15 - Math.abs(u) * .28;
    const fTop = new THREE.Mesh(taperedTube([V3(x, 8.25 - u * u * .45, z), V3(x * .96, 8.25 - lenT * .55, z + .15), V3(x * .92, 8.25 - lenT, z - .12)], .22, .025, 8, 6), boneM);
    const fBot = new THREE.Mesh(taperedTube([V3(x, 3.75 + u * u * .35, z), V3(x * .96, 3.75 + lenB * .55, z + .12), V3(x * .92, 3.75 + lenB, z - .10)], .20, .025, 8, 6), boneM);
    g.add(fTop, fBot);
  }
  // Colossal Demon/Ox Skull crowning the sanctum + glowing crimson eyes + sweeping curved bull horns
  const skullGrp = new THREE.Group(); skullGrp.position.set(0, 9.7, 3.6);
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(2.45, 16, 12), boneM); cranium.scale.set(1.18, .92, .85); skullGrp.add(cranium);
  const snout = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.45, 2.2, 10), boneDarkM); snout.position.set(0, -1.1, .95); snout.rotation.x = .35; skullGrp.add(snout);
  const eyes = [];
  for (const sx of [-1, 1]) {
    const brow = new THREE.Mesh(taperedTube([V3(sx * .4, .55, 1.95), V3(sx * 1.45, .85, 1.75), V3(sx * 2.25, .25, 1.1)], .32, .16, 10, 6), boneDarkM);
    const sock = new THREE.Mesh(new THREE.SphereGeometry(.62, 10, 8), blackM); sock.scale.set(1.15, .75, .6); sock.position.set(sx * 1.15, -.05, 1.75);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.34, 10, 8), eyeM); eye.position.set(sx * 1.15, -.05, 2.02);
    eyes.push(eye); skullGrp.add(brow, sock, eye);
    // Massive sweeping curved bull/oni horns
    const horn = new THREE.Mesh(taperedTube([
      V3(sx * 2.0, .6, .4), V3(sx * 4.8, 1.4, 1.2), V3(sx * 7.6, 3.6, 1.8), V3(sx * 9.0, 6.8, 1.0), V3(sx * 8.2, 9.6, -.2)
    ], .72, .06, 24, 10, 1.2, .12), boneM);
    skullGrp.add(horn);
    // Flanking curved lower tusks
    const tusk = new THREE.Mesh(taperedTube([V3(sx * 3.1, -5.2, .4), V3(sx * 4.2, -3.6, 1.4), V3(sx * 3.7, -1.4, 1.9)], .36, .04, 12, 7), boneM);
    skullGrp.add(tusk);
  }
  g.add(skullGrp);

  // Twisted 3-strand Shimenawa rope & hanging paper shide across the front arch
  const rCurve = new THREE.QuadraticBezierCurve3(V3(-4.7, 9.4, 4.4), V3(0, 7.6, 5.1), V3(4.7, 9.4, 4.4));
  const rPts = rCurve.getPoints(48);
  for (let k = 0; k < 3; k++) {
    const P = rPts.map((p, i) => {
      const u = i / 48, rad = .34 * (.4 + .6 * Math.sin(Math.PI * clamp(u, .04, .96))), an = k / 3 * TAU + u * 26;
      return V3(p.x, p.y + Math.sin(an) * rad * .55, p.z + Math.cos(an) * rad * .55);
    });
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P), 64, .18, 6), boneDarkM));
  }
  for (let i = 1; i <= 5; i++) {
    const p = rCurve.getPoint(i / 6);
    for (let j = 0; j < 3; j++) {
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(.42, .52), shideM);
      sh.position.set(p.x + (j % 2 ? .14 : -.10), p.y - .48 - j * .42, p.z + .12 + j * .03);
      sh.rotation.z = j % 2 ? .28 : -.28; g.add(sh);
    }
  }

  // 5. Three-tier authentic curved Japanese Buddhist zushi pagoda roofs
  addCurvedRoof(9.6, 7.8, 3.2, 3.6, 1.65, 10.2, 3.4);
  const midCore = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.8, 6.0), darkWoodM); midCore.position.y = 14.5; g.add(midCore);
  addCurvedRoof(7.4, 6.0, 2.4, 3.2, 1.45, 15.2, 2.3);
  const topCore = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.2, 4.0), lacquerM); topCore.position.y = 19.0; g.add(topCore);
  addCurvedRoof(5.0, 4.2, 1.4, 2.9, 1.25, 19.6, 0);

  // 6. Crown bronze-crimson Sorin spire + horned skull crest
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(.14, .42, 5.4, 10), goldM); spire.position.y = 25.2; g.add(spire);
  for (let i = 0; i < 6; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.72 - i * .08, .08, 6, 18), i % 2 ? lacquerM : goldM);
    ring.position.y = 23.0 + i * .58; ring.rotation.x = Math.PI / 2; g.add(ring);
  }
  const jewel = new THREE.Mesh(new THREE.OctahedronGeometry(.75, 0), eyeM); jewel.position.y = 28.0; jewel.scale.set(.85, 1.45, .85); g.add(jewel);

  // 7. Unholy rotating Cursed Blood-Seal Halo behind the shrine
  const haloM = shader(
    `varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    `uniform sampler2D tSeal, uNoise; uniform float uTime; varying vec2 vU; void main(){
      vec2 p=vU*2.-1.; float r=length(p); if(r>1.) discard;
      float s=texture2D(tSeal,vU).r;
      float ring=exp(-abs(r-.86)*22.)+exp(-abs(r-.62)*28.)*.6;
      float fl=texture2D(uNoise,vU*2.5-vec2(0.,uTime*.35)).r;
      float a=(s*.72+ring*.85)*smoothstep(1.,.82,r)*(.7+.45*fl);
      vec3 col=mix(vec3(1.1,.05,.08),vec3(2.4,.35,.15),ring+s*.4);
      gl_FragColor=vec4(col*a,a);
    }`, { tSeal: { value: TEX.seal } }, { ...ADD, side: THREE.DoubleSide }
  );
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), haloM);
  halo.position.set(0, 14.5, -5.8); g.add(halo);

  mergeStaticGroup(g, new Set([halo, ...eyes]));
  g.userData = { halo, eyes, mawCoreM };
  g.visible = false; scene.add(g); shrineObj = g;
}
function buildVoidDomain() {
  const g = new THREE.Group();
  // 1. Colossal Interstellar / JJK-Anime Black Hole Event Horizon
  const bh = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(9.2, 32, 24), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  // Gravitational lensing photon-ring Fresnel shell around the singularity
  const rimM = shader(
    `varying vec3 vN, vV; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
    `uniform float uTime; varying vec3 vN, vV; void main(){
      float f=1.-abs(dot(normalize(vN),normalize(vV)));
      float inner=pow(f,7.5)*4.2;
      float outer=pow(f,2.6)*1.6;
      vec3 col=vec3(1.,.99,1.)*inner+mix(vec3(.22,.85,1.),vec3(.62,.35,1.),.5+.5*sin(uTime*1.8))*outer;
      gl_FragColor=vec4(col,clamp(inner+outer,0.,1.));
    }`, {}, { ...ADD }
  );
  const rimShell = new THREE.Mesh(new THREE.SphereGeometry(9.65, 36, 24), rimM);

  // Swirling animated accretion disk (custom GLSL spiral plasma filaments)
  const diskM = shader(
    `varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    `uniform sampler2D uNoise; uniform float uTime; varying vec2 vP; void main(){
      float r=length(vP); float u=(r-9.5)/19.0; if(u<0.||u>1.) discard;
      float ang=atan(vP.y,vP.x);
      float spiral1=texture2D(uNoise,vec2(ang/6.28318*2.+u*1.8-uTime*.22,u*1.4-uTime*.08)).r;
      float spiral2=texture2D(uNoise,vec2(ang/6.28318*5.-u*3.2+uTime*.35,u*2.6)).b;
      float fil=smoothstep(.18,.85,spiral1*.65+spiral2*.45);
      float edge=smoothstep(0.,.06,u)*pow(1.-u,1.65);
      float photon=exp(-u*16.)*3.4;
      vec3 col=mix(vec3(.92,.98,1.),mix(vec3(.18,.82,1.),vec3(.58,.28,1.),smoothstep(.25,.85,u)),smoothstep(.04,.35,u));
      float a=edge*(.38+.82*fil)+photon;
      gl_FragColor=vec4(col*a*1.35,clamp(a,0.,1.));
    }`, {}, { ...ADD, side: THREE.DoubleSide }
  );
  const accDisk = new THREE.Mesh(new THREE.RingGeometry(9.5, 28.5, 96, 8), diskM);
  accDisk.rotation.set(1.28, .22, -.12);

  // Vertical gravitational lensing arch (light bent over & under the black hole)
  const lensM = shader(
    `varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    `uniform sampler2D uNoise; uniform float uTime; varying vec2 vP; void main(){
      float r=length(vP); float u=(r-9.5)/9.2; if(u<0.||u>1.) discard;
      float ang=atan(vP.y,vP.x);
      float n=texture2D(uNoise,vec2(ang/6.28318*3.+uTime*.18,u*2.0-uTime*.12)).r;
      float arc=smoothstep(0.,.07,u)*pow(1.-u,2.0)*(0.55+0.45*abs(sin(ang)));
      float hot=exp(-u*14.)*2.8;
      vec3 col=mix(vec3(1.,.99,1.),vec3(.32,.88,1.),smoothstep(.05,.45,u));
      col=mix(col,vec3(.65,.42,1.),smoothstep(.45,.95,u));
      float a=arc*(.42+.68*n)+hot;
      gl_FragColor=vec4(col*a*1.15,clamp(a,0.,1.));
    }`, {}, { ...ADD, side: THREE.DoubleSide }
  );
  const lensRing = new THREE.Mesh(new THREE.RingGeometry(9.5, 18.7, 80, 4), lensM);

  // Anamorphic horizontal white-cyan singularity flare
  const flareM = shader(
    `varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    `uniform float uTime; varying vec2 vU; void main(){
      vec2 p=vU*2.-1.;
      float beam=exp(-abs(p.y)*11.5)*exp(-abs(p.x)*2.4);
      float core=exp(-dot(p*vec2(2.6,6.5),p*vec2(2.6,6.5)));
      float pulse=.88+.12*sin(uTime*3.6);
      vec3 col=(vec3(.45,.92,1.)*beam*1.6+vec3(1.,.99,1.)*core*2.2)*pulse;
      gl_FragColor=vec4(col,clamp(beam+core,0.,1.));
    }`, {}, { ...ADD, side: THREE.DoubleSide }
  );
  const flare = new THREE.Mesh(new THREE.PlaneGeometry(66, 6.2), flareM);
  flare.position.z = .6;

  bh.add(core, rimShell, accDisk, lensRing, flare);
  bh.name = 'bh';
  g.add(bh);

  // 2. Sweeping curved light-speed information ribbons (flowing GLSL shader)
  const ribbonM = shader(
    `varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    `uniform float uTime; uniform vec3 uCol; varying vec2 vU; void main(){
      float head=fract(vU.x*1.6-uTime*.85);
      float streak=pow(head,5.5)*smoothstep(1.,.92,head);
      float base=smoothstep(0.,.18,vU.x)*smoothstep(1.,.82,vU.x)*.28;
      float a=base+streak*1.15;
      vec3 col=mix(uCol,vec3(1.,.99,1.),streak*.75);
      gl_FragColor=vec4(col*a,clamp(a,0.,1.));
    }`, { uCol: { value: new THREE.Color(0x38d9ff) } }, { ...ADD, side: THREE.DoubleSide }
  );
  const ribbonCols = [new THREE.Color(0xeefaff), new THREE.Color(0x38d9ff), new THREE.Color(0x9a6eff)];
  const ribbonMats = ribbonCols.map(c => { const m = ribbonM.clone(); m.uniforms = { ...G, uCol: { value: c } }; return m; });
  const ribbonBuckets = Array.from({ length: 6 }, () => []);
  for (let i = 0; i < 28; i++) {
    const a0 = (i / 28) * TAU + rnd(-.08, .08), rad = rnd(20, 48), y0 = rnd(2, 16);
    const span = rnd(.45, 1.05) * (i % 2 ? 1 : -1), y1 = y0 + rnd(8, 26);
    const pts = [];
    for (let k = 0; k < 5; k++) {
      const f = k / 4, a = a0 + span * f, rr = rad + Math.sin(f * Math.PI) * rnd(-4, 5);
      pts.push(V3(Math.cos(a) * rr, lerp(y0, y1, f) + Math.sin(f * Math.PI) * rnd(-3, 5), Math.sin(a) * rr));
    }
    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, .06 + rnd(.09), 5, false);
    ribbonBuckets[(i % 3) * 2 + (i % 2)].push(geo);
  }
  const ribbons = [];
  for (let b = 0; b < 6; b++) {
    if (!ribbonBuckets[b].length) continue;
    const merged = mergeGeometries(ribbonBuckets[b], false);
    for (const geo of ribbonBuckets[b]) geo.dispose();
    if (!merged) continue;
    const m = new THREE.Mesh(merged, ribbonMats[b >> 1]);
    m.userData = { spd: (b % 2 ? 1 : -1) * (.055 + (b >> 1) * .022) };
    g.add(m); ribbons.push(m);
  }

  // 3. Concentric celestial orbital rings around the arena
  const rings = [];
  for (let i = 0; i < 3; i++) {
    const rm = new THREE.MeshBasicMaterial({ color: i === 0 ? 0xe8fbff : i === 1 ? 0x38d9ff : 0x9b6cff, transparent: true, opacity: .34 - i * .06, depthWrite: false, blending: THREE.AdditiveBlending });
    const rg = new THREE.Mesh(new THREE.TorusGeometry(26 + i * 9, .08 + i * .03, 6, 96), rm);
    rg.position.y = 12 + i * 4;
    rg.rotation.set(1.15 + i * .24, i * .7, i * -.35);
    g.add(rg); rings.push(rg);
  }

  // 4. Zero-gravity iridescent crystalline cosmic shards (single InstancedMesh draw call)
  const shardM = new THREE.MeshStandardMaterial({ color: 0xdaf6ff, roughness: .12, metalness: .65, emissive: 0x2a88cc, emissiveIntensity: .95, transparent: true, opacity: .72 });
  const shardCount = 42;
  const shardInst = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), shardM, shardCount);
  shardInst.frustumCulled = false;
  const shards = [];
  for (let i = 0; i < shardCount; i++) {
    const ang = rnd(TAU), rad = rnd(14, 42), baseR = rnd(.22, .68);
    const s = { x: Math.cos(ang) * rad, by: rnd(2, 24), z: Math.sin(ang) * rad, sx: baseR * .55, sy: baseR * rnd(1.4, 2.8), sz: baseR * .55, ex: rnd(TAU), ey: rnd(TAU), ez: rnd(TAU), ph: rnd(TAU), spd: rnd(.8, 2.2), rx: rnd(-.8, .8), ry: rnd(-1.2, 1.2) };
    _e.set(s.ex, s.ey, s.ez); _m.compose(_v1.set(s.x, s.by, s.z), _q.setFromEuler(_e), _v2.set(s.sx, s.sy, s.sz));
    shardInst.setMatrixAt(i, _m);
    shards.push(s);
  }
  shardInst.instanceMatrix.needsUpdate = true;
  g.add(shardInst);

  g.userData = { bh, accDisk, lensRing, flare, ribbons, rings, shards, shardInst };
  g.visible = false; scene.add(g); voidObj = g;
}
function castRealm(force = false) {
  if (!force && (realm.on || player.realm < 100)) return;
  const type = player.domainType || 'shrine';
  if (pvp.active && !force) {
    if (pvp.clash.on) { pvp.tapClash(); return; }
    if (pvp.oppDomain.on) {
      player.realm = 0;
      pvp.startClash(type, pvp.oppDomain.type, true, pvp.oppDomain.fromSlot);
      pvp.send({ t: 'clashStart', d: type });
      return;
    }
    pvp.send({ t: 'domain', d: type, fromSlot: pvp.mySlot, team: pvp.myTeam });
  }
  Object.assign(realm, { on: true, t: 0, next: 2.3, n: 0, side: 0, end: false, full: false, rel: false, type, shrine: type === 'shrine', slashT: 1.25, dmgT: 1.25, c: player.pos.clone() });
  player.realm = 0; hands.sign6 = true; hands.auto = false; HU.uGlyphI.value = 8; hands.energy = 2.6; player.inv = 2.2; still.t = 0;
  G.uRealmType.value = type === 'void' ? 2 : type === 'shrine' ? 1 : 0;
  const F = V3(MOON.x, 0, MOON.z).normalize();
  if (type === 'shrine') {
    hands.go('shrine', .12, 1, 0); HU.uEnCol.value.copy(COL.red);
    after(.10, () => { sfx.shrineOpen(); impactFrame(null, COL.red, .16); slowmo(.14, .55); shake(.75); feel.white = .28; });
    hud.announce('伏', 'Phục Ma Ngự Trù Tử', 3.0, 'Malevolent Shrine · Hold Fire (1) for Fūga');
    if (shrineObj) {
      shrineObj.visible = true;
      shrineObj.position.set(realm.c.x + F.x * 46, -34, realm.c.z + F.z * 46);
      shrineObj.rotation.y = Math.atan2(-F.x, -F.z);
      shrineObj.scale.setScalar(2.45);
    }
    return;
  }
  if (type === 'void') {
    hands.go('unvoid', .12, 1, 0); HU.uEnCol.value.copy(COL.ice);
    after(.10, () => { sfx.voidOpenDomain(); impactFrame(null, COL.ice, .16); slowmo(.16, .6); shake(.6); feel.white = .42; });
    hud.announce('無', 'Vô Lượng Không Xứ', 3.0, 'Unlimited Void · Infinite Information Overload');
    if (voidObj) {
      voidObj.visible = true;
      const bh = voidObj.userData.bh;
      bh.position.set(realm.c.x + F.x * 55, 24, realm.c.z + F.z * 55);
      bh.lookAt(realm.c.x, 12, realm.c.z);
      voidObj.position.set(0, 0, 0);
    }
    return;
  }
  hands.go('realm', .11, 1, 0); HU.uEnCol.value.copy(COL.gold);
  after(.10, () => { sfx.realm(); impactFrame(null, COL.fire, .14); slowmo(.12, .5); shake(.5); feel.white = .3; }); hud.announce('界', 'Realm: Sea of Hands', 2.6);
  for (const i of [0, 1]) { const g = giants.rigs[i].g; g.visible = true; g.position.set(realm.c.x + F.x * 74, -70, realm.c.z + F.z * 74); g.rotation.y = Math.atan2(-F.x, -F.z); g.scale.setScalar(1.55); giants.rigs[i].cur.set(POSE.realm[i ? 'L' : 'R']); }
}
function updateRealm(dt, rt) {
  const R = realm; if (!R.on) return; R.t += dt; const t = R.t, U = G.uRealm.value; U.set(R.c.x, 0, R.c.z, 150 * Math.pow(clamp((t - .12) / 1.35), 2.2) + (t > .12 ? .1 : -1)); G.uRealmK.value = smooth(.55, 1.45, t); player.ki = mods.ki;
  if (t > 1.5 && !R.full) { R.full = true; world.visible = false; }
  if (t > 1.15 && hands.auto === false && !R.rel) { R.rel = true; hands.auto = true; hands.sign6 = false; HU.uGlyphI.value = player.sign; hands.setSign(player.sign, false); }
  if (R.type === 'shrine') {
    moon.color.setRGB(lerp(.66, 1, G.uRealmK.value), lerp(.77, .12, G.uRealmK.value), lerp(1, .10, G.uRealmK.value));
    if (shrineObj) {
      shrineObj.position.y = lerp(-34, 0, easeOut(clamp((t - .22) / 1.25)));
      const ud = shrineObj.userData;
      if (ud?.halo) ud.halo.rotation.z -= dt * .22;
      if (ud?.eyes) { const sc = 1 + .16 * Math.sin(t * 7.5); for (const e of ud.eyes) e.scale.setScalar(sc); }
      if (Math.random() < .85) {
        const sp = shrineObj.position;
        PT.add(sp.x + rnd(-22, 22), rnd(.2, 8), sp.z + rnd(-18, 18), rnd(-3, 3), rnd(5, 14), rnd(-3, 3), rnd(.7, 1.9), .34, .05, P_GLOW, COL.red, 7, COL.blood, 1, 1, { turb: 1.4 });
        if (Math.random() < .4) PT.add(sp.x + rnd(-16, 16), rnd(.5, 4), sp.z + rnd(-14, 14), rnd(-2, 2), rnd(3, 8), rnd(-2, 2), rnd(1.0, 2.2), 1.8, 3.6, P_SMOKE, _domSmokeC, 1, COL.deep, .4, .35, { g: 2 });
      }
    }
    if (t > 1.25 && t < 9.1) {
      if ((R.slashT = (R.slashT ?? 1.25) - dt) <= 0) {
        R.slashT = .09;
        _scratchAlive.length = 0;
        for (let i = 0; i < yok.length; i++) if (!yok[i].dead) _scratchAlive.push(yok[i]);
        const count = Math.max(3, Math.round((4 + (Math.random() * 3 | 0)) * (Q.partScale ?? 1)));
        for (let i = 0; i < count; i++) {
          const onEnemy = _scratchAlive.length && i < 3;
          if (onEnemy) pick(_scratchAlive).center(_v1);
          else _v1.set(R.c.x + rnd(-17, 17), rnd(.8, 4.4), R.c.z + rnd(-17, 17));
          _v2.set(_v1.x + rnd(-1.6, 1.6), _v1.y + rnd(-.9, 1.3), _v1.z + rnd(-1.6, 1.6));
          const q = mesh('plane', fx.mat('cut'), _v2);
          q.material.uniforms.uCol.value.copy(i % 3 === 0 ? COL.white : COL.red);
          faceCam(q);
          q.rotateZ(onEnemy ? (i % 2 ? .72 : -.72) + rnd(-.2, .2) : rnd(TAU));
          const L = onEnemy ? rnd(3.8, 6.8) : rnd(4.5, 9.5);
          fx.add(q, .17, z => { q.scale.set(L * easeOut(clamp(z * 3.5)), (.34 + (onEnemy ? .1 : 0)) * (1 - z), 1); q.material.uniforms.uK.value = 2.8 * (1 - z); });
          if (onEnemy && Math.random() < .65) burst(4, _v1, { t: P_SPARK, a: COL.white, ka: 8, b: COL.red, kb: 2, s0: .04, s1: .09, e: .01, v0: 4, v1: 12, st: .45, l0: .18, l1: .4 });
          if (i === 0 && Math.random() < .7) decals.add(Math.random() < .5 ? D_SLASH : D_CRACK, _v1.x, _v1.z, rnd(3.5, 7.5), 4.5, COL.red, Math.random());
        }
        for (const o of orbs) if (!o.dead) o.dead = true;
        sfx.shrineSlash(_scratchAlive[0]?.pos);
        feel.trauma = Math.max(feel.trauma, .22);
        if (Math.random() < .18) { feel.aberr = Math.max(feel.aberr, .45); G.uFlash.value = Math.max(G.uFlash.value, feel.flashes ? .18 : .05); }
      }
      if ((R.dmgT = (R.dmgT ?? .22) - dt) <= 0) {
        R.dmgT = .22;
        for (const e of yok.slice()) {
          if (e.dead) continue;
          if (pvp.active && e.pvpNpcId && Math.hypot(e.pos.x - R.c.x, e.pos.z - R.c.z) > 26) continue;
          hurt(e, 44 + e.hpMax * .035, { col: COL.red, stun: .20, quiet: true, realm: true });
        }
      }
    }
    if (t > 9.2 && !R.end) {
      R.end = true; sfx.clap(); sfx.shrineSlash(); impactFrame(null, COL.red, .18); hitStop(.12); shake(1.0); feel.white = .32;
      for (const e of yok.slice()) {
        if (e.dead) continue;
        if (pvp.active && e.pvpNpcId && Math.hypot(e.pos.x - R.c.x, e.pos.z - R.c.z) > 26) continue;
        hurt(e, 320, { col: COL.red, stun: 1.8, quiet: true, shrineFin: true });
      }
      G.uFlash.value = .65;
    }
    if (t > 9.7) {
      snapshot(); PU.uShard.value = .001; sfx.glass();
      R.on = false; R.shrine = false; R.type = 'hands'; R.rel = false; G.uRealm.value.w = -1; G.uRealmK.value = 0; G.uRealmType.value = 0;
      world.visible = true; moon.color.set(0xa9c4ff);
      if (shrineObj) shrineObj.visible = false;
      if (charge.on && charge.sign === 0) { charge.on = false; charge.t = 0; charge.sign = -1; charge.announced = false; hands.auto = true; if (fugaHand) fugaHand.visible = false; }
    }
    return;
  }
  if (R.type === 'void') {
    moon.color.setRGB(lerp(.66, .75, G.uRealmK.value), lerp(.77, .94, G.uRealmK.value), 1);
    if (voidObj) {
      const ud = voidObj.userData;
      ud.bh.lookAt(player.pos.x, 12, player.pos.z);
      ud.accDisk.rotation.z -= dt * .18;
      ud.lensRing.rotation.z += dt * .09;
      for (let i = 0; i < ud.rings.length; i++) {
        ud.rings[i].rotation.z += dt * (i % 2 ? -.16 : .12) * (1 + i * .25);
        ud.rings[i].rotation.y += dt * (i % 2 ? .08 : -.06);
      }
      for (const rb of ud.ribbons) rb.rotation.y += dt * rb.userData.spd;
      if (ud.shardInst) {
        for (let i = 0; i < ud.shards.length; i++) {
          const sh = ud.shards[i];
          sh.ex += dt * sh.rx; sh.ey += dt * sh.ry;
          _e.set(sh.ex, sh.ey, sh.ez);
          _m.compose(_v1.set(sh.x, sh.by + Math.sin(t * sh.spd + sh.ph) * 1.4, sh.z), _q.setFromEuler(_e), _v2.set(sh.sx, sh.sy, sh.sz));
          ud.shardInst.setMatrixAt(i, _m);
        }
        ud.shardInst.instanceMatrix.needsUpdate = true;
      }
      if (Math.random() < .9) {
        const ang = rnd(TAU), rad = rnd(6, 28);
        PT.add(R.c.x + Math.cos(ang) * rad, rnd(.4, 16), R.c.z + Math.sin(ang) * rad, 0, rnd(5, 13), 0, rnd(.45, 1.1), .14, .03, P_SPARK, COL.white, 9, COL.ice, 2.5, 1, { st: .45 });
      }
    }
    if (t > .25 && t < 8.65) {
      for (const e of yok) {
        if (e.dead || (e.isPvp && e.isAlly)) continue;
        if (pvp.active && e.pvpNpcId && Math.hypot(e.pos.x - R.c.x, e.pos.z - R.c.z) > 26) continue;
        if (e.vel) e.vel.set(0, 0, 0);
        if (e.imp) e.imp.set(0, 0, 0);
        e.vy = 0;
        e.stun = Math.max(e.stun || 0, .55);
        e.u.uHitC.value.copy(COL.ice); e.u.uHit.value = Math.max(e.u.uHit.value, .55);
        if (Math.random() < .42) {
          e.center(_v1);
          PT.add(_v1.x + rnd(-.85, .85), _v1.y + e.h * .42, _v1.z + rnd(-.85, .85), rnd(-1.2, 1.2), rnd(.6, 2.8), rnd(-1.2, 1.2), .38, .20, .04, P_GLOW, COL.white, 6, COL.ice, 1.2, 1);
        }
      }
      if ((R.dmgT = (R.dmgT ?? .35) - dt) <= 0) {
        R.dmgT = .35;
        for (const e of yok.slice()) {
          if (e.dead || (e.isPvp && e.isAlly)) continue;
          if (pvp.active && e.pvpNpcId && Math.hypot(e.pos.x - R.c.x, e.pos.z - R.c.z) > 26) continue;
          const vDmg = e.isPvp ? 28 : (26 + e.hpMax * .025);
          hurt(e, vDmg, { col: COL.ice, quiet: true, realm: true, voidDot: true, stun: .6 });
        }
      }
    }
    if (t > 8.65 && !R.end) {
      R.end = true; sfx.voidShatter(); impactFrame(null, COL.ice, .18); hitStop(.12); shake(.95); feel.white = .55; G.uFlash.value = .6;
      for (const e of yok.slice()) {
        if (e.dead) continue;
        if (pvp.active && e.pvpNpcId && Math.hypot(e.pos.x - R.c.x, e.pos.z - R.c.z) > 26) continue;
        const banked = e.voidBank || 0; e.voidBank = 0;
        const ec = e.center();
        voidBlast(ec, 3.8, COL.ice, COL.white);
        hurt(e, banked + 260, { col: COL.ice, stun: 2.0, voidFin: true, quiet: true });
      }
      for (const o of orbs) o.dead = true;
    }
    if (t > 9.15) {
      snapshot(); PU.uShard.value = .001; sfx.glass();
      R.on = false; R.shrine = false; R.type = 'hands'; R.rel = false; G.uRealm.value.w = -1; G.uRealmK.value = 0; G.uRealmType.value = 0;
      world.visible = true; moon.color.set(0xa9c4ff);
      if (voidObj) voidObj.visible = false;
    }
    return;
  }
  moon.color.setRGB(lerp(.66, 1, G.uRealmK.value), lerp(.77, .42, G.uRealmK.value), lerp(1, .20, G.uRealmK.value)); const prep = POSE.realm, open = POSE.realmOpen, k = smooth(1.9, 2.5, t) * (1 - smooth(6.35, 6.62, t));
  for (const i of [0, 1]) { const r = giants.rigs[i], a = prep[i ? 'L' : 'R'], b = open[i ? 'L' : 'R']; for (let j = 0; j < PLEN; j++) r.cur[j] = lerp(a[j], b[j], k); r.cur[0] += 9 * k; r.cur[2] += 30; r.cur[34] += 30; const l = Math.hypot(r.cur[3], r.cur[4], r.cur[5], r.cur[6]); for (let j = 3; j < 7; j++) r.cur[j] /= l; r.apply(r.cur, [[prep[i ? 'dL' : 'dR'], 1 - k]]); r.g.position.y = lerp(-46, 27, easeOut(clamp((t - .7) / 1.7))) + Math.sin(t * .8) * .5; }
  if (t < 2.4 && t > .7) { feel.trauma = Math.max(feel.trauma, .22); for (let i = 0; i < 4; i++) { const g = giants.rigs[0].g.position; PT.add(g.x + rnd(-16, 16), .3, g.z + rnd(-6, 6), rnd(-3, 3), rnd(5, 15), rnd(-3, 3), rnd(.8, 1.5), 1.4, 4, P_SMOKE, C(.6, .22, .09), 1, COL.deep, .4, .4, { g: 9 }); } }
  if (t > R.next && t < 6.0) { R.next = t + .62; const L = yok.filter(e => !e.dead && (!pvp.active || !e.pvpNpcId || Math.hypot(e.pos.x - R.c.x, e.pos.z - R.c.z) <= 26)); let p; if (L.length) { let b = L[0], bn = -1; for (const e of L) { const n = L.filter(q => q.pos.distanceTo(e.pos) < 5).length + (e.K.boss ? 3 : 0) + Math.random(); if (n > bn) { bn = n; b = e; } } p = b.pos.clone(); } else p = ground(V3(R.c.x + FW.x * rnd(7, 14) + rnd(-5, 5), 0, R.c.z + FW.z * rnd(7, 14) + rnd(-5, 5)));
    const r = giants.rigs[2 + (R.side ^= 1)], away = Math.atan2(player.pos.x - p.x, player.pos.z - p.z) + Math.PI, g = r.g; g.visible = true; g.rotation.y = away + rnd(-.5, .5); decals.add(D_WARN, p.x, p.z, 9, .34, COL.gold, .9); let hit = false; sfx.whoosh(p);
    shots.push({ life: 1.05, free: true, upd(s, d2) { const q = 1 - s.life / 1.05, dn = clamp(q / .30); g.position.set(p.x, q < .30 ? lerp(34, .35, dn * dn * dn) : lerp(.35, 30, smooth(.55, 1, q)), p.z); if (dn >= 1 && !hit) { hit = true; const c = V3(p.x, .5, p.z); blast(V3(p.x, 1, p.z), 5.6, 125, { stun: 1.4, lift: 5, col: COL.gold, realm: true }); decals.add(D_SHOCK, p.x, p.z, 19, .75, COL.gold, 4); decals.add(D_CRACK, p.x, p.z, 11, 3, COL.gold, Math.random()); burst(30, c, { t: P_SPARK, a: COL.hot, ka: 9, b: COL.gold, kb: 2, s0: .05, s1: .10, e: .01, v0: 8, v1: 22, g: 13, st: .5, l0: .5, l1: 1.3, up: .7, lift: .1 }); for (let i = 0; i < 22; i++) { const a = i / 22 * TAU; PT.add(p.x + Math.cos(a) * 3, .3, p.z + Math.sin(a) * 3, Math.cos(a) * 12, rnd(1, 5), Math.sin(a) * 12, rnd(.6, 1), 1, 3.4, P_SMOKE, C(.7, .28, .11), 1, COL.deep, .5, .4, { drag: 2, g: 4 }); } flashLight(V3(p.x, 3.5, p.z), C(1, .42, .13), 40, .5, null, 3); warp(c, .5, 9, 1.7, .5); shake(.6); hitStop(.05); sfx.slam(p); } }, hit() { g.visible = false; } }); }
  if (t > 6.6 && !R.end) { R.end = true; sfx.clap(); impactFrame(null, COL.gold, .15); hitStop(.12); shake(1); for (const e of yok.slice()) { if (e.dead) continue; if (pvp.active && e.pvpNpcId && Math.hypot(e.pos.x - R.c.x, e.pos.z - R.c.z) > 26) continue; hurt(e, 380, { stun: 2, col: COL.gold, quiet: true, shrineFin: true }); } G.uFlash.value = .4; }
  if (t > 6.95) { snapshot(); PU.uShard.value = .001; sfx.glass(); R.on = false; R.rel = false; G.uRealm.value.w = -1; G.uRealmK.value = 0; G.uRealmType.value = 0; world.visible = true; moon.color.set(0xa9c4ff); giants.rigs.forEach(r => r.g.visible = false); }
}
/* ============================================================
   Image pipeline: HDR scene, reflection, bloom, moon shafts, grade
   ============================================================ */
const PU = {
  tC: { value: null }, tB: { value: null }, tR: { value: null }, tS: { value: null }, tN: G.uNoise, uTime: G.uReal, uRes: { value: new THREE.Vector2() },
  uDist: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)) }, uDistT: { value: new Float32Array(6) }, uAsp: { value: 1 },
  uImpact: { value: 0 }, uImpC: { value: new THREE.Vector2(.5, .5) }, uImpCol: { value: new THREE.Color(1, .1, .05) },
  uHurt: { value: 0 }, uLow: { value: 0 }, uLines: { value: 0 }, uStop: { value: 0 }, uShard: { value: 0 }, uBlur: { value: 0 }, uFade: { value: 0 }, uExp: { value: 1.12 }, uRealmK: G.uRealmK, uWhite: { value: 0 }, uAberr: { value: 0 }, uPostQ: { value: Q.postQ ?? 1 },
};
const post = { w: 0, h: 0, scale: 1, mips: [] };
function buildPost() {
  const down = `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
    vec3 s(vec2 o){ vec3 c=texture2D(t,vUv+px*o).rgb; c=vec3(c.r>=0.?c.r:0.,c.g>=0.?c.g:0.,c.b>=0.?c.b:0.); if(first>.5){ c=min(c,vec3(40.)); float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.55,1.9,l); c/=1.+l*.10; } return c; }
    void main(){ vec3 c=s(vec2(0))*.125; c+=(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125; c+=(s(vec2(-2,-2))+s(vec2(2,-2))+s(vec2(-2,2))+s(vec2(2,2)))*.03125; c+=(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,2))+s(vec2(0,-2)))*.0625; gl_FragColor=vec4(c,1.); }`;
  const up = `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c=texture2D(t,vUv).rgb*4.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ if(x==0&&y==0) continue; c+=texture2D(t,vUv+px*vec2(x,y)).rgb*(abs(x)+abs(y)==1?2.:1.); } gl_FragColor=vec4(c/16.*k,1.); }`;
  post.down = fsMat(down, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
  post.up = fsMat(up, { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, { ...ADD });
  post.rays = fsMat(`varying vec2 vUv; uniform sampler2D t; uniform vec2 c; uniform float k; void main(){ vec2 d=(c-vUv)/30.*.92; vec2 p=vUv+d*fract(sin(dot(gl_FragCoord.xy,vec2(12.99,78.2)))*43758.5); vec3 s=vec3(0.); float w=1.; for(int i=0;i<30;i++){ if(p.x>0.&&p.x<1.&&p.y>0.&&p.y<1.) s+=min(texture2D(t,p).rgb,vec3(3.))*w; w*=.955; p+=d; } gl_FragColor=vec4(s/30.*k,1.); }`, { t: { value: null }, c: { value: new THREE.Vector2() }, k: { value: 0 } });
  post.comp = fsMat(/* glsl */`
  varying vec2 vUv; uniform sampler2D tC,tB,tR,tS,tN; uniform vec2 uRes,uImpC; uniform float uTime,uAsp,uImpact,uHurt,uLow,uLines,uStop,uShard,uBlur,uFade,uExp,uRealmK,uWhite,uAberr,uPostQ; uniform vec4 uDist[6]; uniform float uDistT[6]; uniform vec3 uImpCol;
  float hh(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
  vec3 fit(vec3 v){ vec3 a=v*(v+.0245786)-.000090537, b=v*(.983729*v+.4329510)+.238081; return a/b; }
  vec3 aces(vec3 c){ c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*c; c=fit(c); return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.); }
  vec3 srgb(vec3 c){ return mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c)); }
  vec2 v2h(vec2 p){ return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); }
  void main(){
    vec2 uv=vUv, asp=vec2(uAsp,1.); float hole=0., halo=0.;
    for(int i=0;i<6;i++){ vec4 d=uDist[i]; if(d.w==0.) continue; vec2 q=(vUv-d.xy)*asp; float r=length(q); vec2 n=q/max(r,1e-4)/asp;
      if(uDistT[i]<.5){ float x=(r-d.z)/(.035+d.z*.22); uv-=n*d.w*exp(-x*x)*.05; }
      else { float x=r/d.z; float pull=d.w*d.z*.50/(x*x*1.4+.25)*smoothstep(5.,1.,x); uv-=n*pull*.55; } }
    vec2 cc=vUv-.5; float rr=dot(cc*asp*vec2(1./max(uAsp,1.),1.),cc*asp*vec2(1./max(uAsp,1.),1.));
    vec3 c; float ab=.0011+uAberr*.010+uHurt*.006; vec2 o=cc*ab*(1.+rr*5.);
    if(uBlur>.01){ c=vec3(0.); for(int i=0;i<9;i++) c+=texture2D(tC,uv-cc*uBlur*.14*(float(i)+hh(vUv*uRes))/9.).rgb; c/=9.; }
    else if(uPostQ<.5 && uAberr<.001 && uHurt<.001){ c=texture2D(tC,uv).rgb; }
    else { c=vec3(texture2D(tC,uv+o).r,texture2D(tC,uv).g,texture2D(tC,uv-o).b); 
      if(uPostQ>.5){ vec2 px=1./uRes; vec3 b=texture2D(tC,uv+vec2(px.x,0.)).rgb+texture2D(tC,uv-vec2(px.x,0.)).rgb+texture2D(tC,uv+vec2(0.,px.y)).rgb+texture2D(tC,uv-vec2(0.,px.y)).rgb; b=b*.25; vec3 sh=c-b; c=max(c+clamp(sh*.42,-.06*(c+.02),.10*(c+.02)),0.); } }
    c=vec3(c.r>=0.?c.r:0.,c.g>=0.?c.g:0.,c.b>=0.?c.b:0.); c=min(c,60.); vec3 bl=texture2D(tB,uv).rgb; c+=bl*.34; c+=texture2D(tR,uv).rgb;
    c*=uExp;
    // time stop drains the colour from the world
    if(uStop>.001){ float l=dot(c,vec3(.25,.62,.13)); vec3 s=mix(vec3(l)*vec3(.62,.80,1.12),c,smoothstep(1.3,2.6,l)*.7); c=mix(c,s*1.05,uStop); }
    c=aces(c*1.32);
    float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.12); c=mix(c,c*c*(3.-2.*c),.22); c+=mix(vec3(-.003,.002,.010),vec3(.008,.003,-.004),l)*(1.-uRealmK);
    c*=1.-rr*mix(.85,1.15,uRealmK);
    // ink bleeds in from the edges when hurt
    float ed=smoothstep(.16,.62,rr+ (texture2D(tN,vUv*vec2(1.5,.8)+uTime*.02).r-.5)*.34); float pulse=uLow*(.55+.45*sin(uTime*7.)); c=mix(c,vec3(.23,.006,.008)*(.4+l),clamp(ed*(uHurt*1.3+pulse),0.,.92));
    // focus lines
    if(uLines>.01){ vec2 q=(vUv-.5)*asp; float a=atan(q.y,q.x), r=length(q); float n=texture2D(tN,vec2(a*2.4,floor(uTime*24.)*.137)).g; float s=smoothstep(.60,.70,n)*smoothstep(.30,.75,r+n*.22); c=mix(c,vec3(1.),s*uLines*.55); }
    // impact frame: ink on paper for a few frames
    if(uImpact>.01){ vec2 q=(vUv-uImpC)*asp; float a=atan(q.y,q.x), r=length(q); float n=texture2D(tN,vec2(a*1.9,floor(uTime*30.)*.21)).g; float ll=l+(n-.5)*.30*smoothstep(.05,.6,r); float bw=smoothstep(.20,.24,ll); vec3 k=uImpact>.55?mix(vec3(.96,.94,.90),vec3(.02),bw):mix(vec3(.015),vec3(.97,.95,.92),bw); k=mix(k,uImpCol,smoothstep(.62,.66,ll)*.9); c=mix(c,k,smoothstep(0.,.12,uImpact)); }
    c=mix(c,vec3(1.,.985,.96),uWhite);
    // the realm breaks like glass
    if(uShard>.001){ vec2 g=vUv*asp*5.5; vec2 id=floor(g),f=fract(g); float a1=9.,a2=9.; vec2 cid=vec2(0.),cp=vec2(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 k=vec2(x,y),h=v2h(id+k); vec2 r=k+h-f; float d=dot(r,r); if(d<a1){a2=a1;a1=d;cid=id+k;cp=r;} else if(d<a2)a2=d; } float e=sqrt(a2)-sqrt(a1), k=v2h(cid).x; float t=clamp((uShard*1.7-k*.55),0.,1.); vec2 off=(v2h(cid+3.)-.5)*.10*t+vec2(0.,t*t*.16); if(e>t*1.15){ vec3 s=texture2D(tS,vUv+off).rgb; s=mix(s,vec3(1.,.93,.84),smoothstep(.05,.0,e-t*1.15)*.9); s*=.9+.5*(k-.3)*min(1.,uShard*6.); c=s; } }
    c*=1.-uFade; c=srgb(clamp(c,0.,1.)); c+=(hh(gl_FragCoord.xy+fract(uTime)*91.)-.5)*(.022+.016*(1.-l))*(1.-uFade);
    gl_FragColor=vec4(c,1.); }`, PU);
  post.copy = fsMat(`varying vec2 vUv; uniform sampler2D t; void main(){ vec3 c=clamp(texture2D(t,vUv).rgb,0.,30.)*1.2; c=c/(1.+c*.8); gl_FragColor=vec4(c,1.); }`, { t: { value: null } });
}
const _blackTex = (() => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); t.needsUpdate = true; return t; })();
let _renderDirty = true;
function resize(force) {
  if (_glLost) return;
  _renderDirty = true;
  const W = innerWidth, H = innerHeight, dpr = Math.min(devicePixelRatio || 1, Q.maxDpr || 2), k = Math.min(dpr, Math.sqrt(Q.px / Math.max(1, W * H))) * post.scale;
  const w = Math.max(2, Math.round(W * k)), h = Math.max(2, Math.round(H * k));
  if (!force && w === post.w && h === post.h) return; post.w = w; post.h = h;
  renderer.setPixelRatio(1); renderer.setSize(w, h, false);
  post.hdr?.dispose(); refl.rt?.dispose(); refl.rt = null; post.snap?.dispose(); post.mips.forEach(m => m.dispose());
  const hf = GPU_HW.halfFloatType, c = { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, anisotropy: 1 };
  const msaa = (GPU_HW.isIntegrated || !GPU_HW.hasHalfFloatRT) ? 0 : Math.min(Q.msaa || 0, GPU_HW.maxSamples || 0);
  post.hdr = new THREE.WebGLRenderTarget(w, h, { type: hf, samples: msaa, depthBuffer: true });
  if (Q.reflFreq > 0 && Q.refl > 0) {
    const reflMips = Q.refl >= .4;
    refl.rt = rtTex(Math.max(2, w * Q.refl | 0), Math.max(2, h * Q.refl | 0), hf, { ...c, depthBuffer: true, generateMipmaps: reflMips, minFilter: reflMips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter });
    refl.tex.value = refl.rt.texture;
    refl.on.value = 1;
  } else {
    refl.tex.value = _blackTex;
    refl.on.value = 0;
  }
  const nMips = clamp(Q.bloom || 4, 2, 6);
  post.mips = []; let a = w, b = h; for (let i = 0; i < nMips; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); post.mips.push(rtTex(a, b, hf, { ...c, generateMipmaps: false, minFilter: THREE.LinearFilter })); }
  post.snap = rtTex(w >> 1, h >> 1, hf, { ...c, generateMipmaps: false, minFilter: THREE.LinearFilter });
  if (force && post.ray) { post.ray.dispose(); post.ray = null; }
  post.ray = post.ray || rtTex(320, 180, hf, { ...c, generateMipmaps: false, minFilter: THREE.LinearFilter });
  PU.uRes.value.set(w, h); PU.uAsp.value = W / H; PU.tS.value = post.snap.texture; PU.uPostQ.value = Q.postQ ?? 1;
  camera.aspect = W / H; camera.userData.fov = W < H ? Math.max(88, opts.fov || 88) : (opts.fov || 88); handCam.aspect = W / H;
  // keep both hands in frame on a tall phone screen, wider on desktop so melee never crowds the center
  handCam.fov = W < H ? clamp(2 * Math.atan(Math.tan(26 * D2R) / (W / H)) / D2R, 52, 76) : 64; handCam.updateProjectionMatrix(); camera.updateProjectionMatrix();
}
const _sun = V3();
const _bloomW = [0, .55, .75, .9, 1, 1];
function renderFrame() {
  if (_glLost || !post.hdr) return;
  renderer.info.reset();
  const f = refl.frame++;
  const rf = Q.reflFreq || 0, sf = Q.shadowFreq || 3;
  // Non-overlapping phase stagger: world shadow (phase 0), hand shadow (phase 1), planar reflection (phase 2)
  const doWorldSh = Q.worldShadow && (f % sf === 0);
  const doRefl = rf > 0 && refl.rt && ((f + 2) % rf === 0) && !doWorldSh;
  if (doRefl) renderReflection();
  if (doWorldSh) renderer.shadowMap.needsUpdate = true;
  renderer.setRenderTarget(post.hdr); renderer.clear(); renderer.render(scene, camera);
  if (hands.group?.visible) {
    renderer.clearDepth();
    const doHandSh = Q.handShadow > 0 && (!hands.still || hands.still <= 2) && !doWorldSh && !doRefl && (sf > 1 ? ((f + 1) % sf === 0) : true);
    if (doHandSh) renderer.shadowMap.needsUpdate = true;
    renderer.render(handScene, handCam);
  }
  const M = post.mips; let src = post.hdr, sw = post.w, sh = post.h; const d = post.down.uniforms, u = post.up.uniforms;
  for (let i = 0; i < M.length; i++) { const m = M[i]; d.t.value = src.texture; d.px.value.set(1 / sw, 1 / sh); d.first.value = i ? 0 : 1; blit(post.down, m); src = m; sw = m.width; sh = m.height; }
  for (let i = M.length - 1; i > 0; i--) { u.t.value = M[i].texture; u.px.value.set(1 / M[i].width, 1 / M[i].height); u.k.value = _bloomW[i] ?? 1; blit(post.up, M[i - 1]); }
  if (Q.rays) {
    _sun.copy(MOON).multiplyScalar(100).add(camera.position).project(camera); const on = _sun.z < 1 ? smooth(1.5, .7, Math.max(Math.abs(_sun.x), Math.abs(_sun.y))) : 0;
    const r = post.rays.uniforms; r.t.value = M[Math.min(2, M.length - 1)].texture; r.c.value.set(_sun.x * .5 + .5, _sun.y * .5 + .5); r.k.value = on * .15 * (1 + G.uRealmK.value); blit(post.rays, post.ray);
    PU.tR.value = post.ray.texture;
  } else {
    PU.tR.value = _blackTex;
  }
  PU.tC.value = post.hdr.texture; PU.tB.value = M[0].texture; blit(post.comp, null);
}
function snapshot() { post.copy.uniforms.t.value = post.hdr.texture; blit(post.copy, post.snap); }
/* ============================================================
   Sound: everything synthesised, including the score
   ============================================================ */
const snd = { ctx: null, on: true, vol: .8, bgmVol: .55, sfxVol: 1, level: 0 };
const sfx = (() => {
  let A, master, bus, rev, voiceBus, nb, pl = {}, voices = 0, clips = {}, lastVoice = {}, lastSlashClip = 0; const T = () => A.currentTime;
  const BGM_TRACKS = ['./audio/bgm.mp3', './audio/bgm_2.mp3', './audio/bgm_3.mp3', './audio/bgm_4.mp3'];
  let bgmEl = null, bgmIdx = 0, bgmStarted = false, bgmSuspended = false, bgmDuck = 1, bgmDuckTimer = null, bgmErrStreak = 0;
  const CLIP_NAMES = ['sukuna_shrine', 'sukuna_slash', 'sukuna_fuga', 'gojo_void', 'gojo_purple', 'gojo_blue', 'gojo_red', 'sasuke_chidori', 'sasuke_kirin', 'naruto_rasenshuriken', 'rasenshuriken_boom', 'sasuke_amaterasu', 'hashirama_mokuton', 'hashirama_senju', 'anime_explosion', 'anime_thunder', 'anime_fire', 'anime_wind', 'taijutsu_whoosh', 'taijutsu_heavy_swing', 'taijutsu_hit_light', 'taijutsu_kick', 'taijutsu_hit_heavy', 'taijutsu_slam', 'taijutsu_block', 'taijutsu_parry', 'jjk_black_flash', 'jjk_divergent_fist'];
  function nextBgmTrack() {
    bgmIdx = (bgmIdx + 1) % BGM_TRACKS.length;
    bgmEl.src = BGM_TRACKS[bgmIdx];
    bgmEl.currentTime = 0;
    syncBgmVol();
    if (bgmStarted && snd.on && snd.vol * snd.bgmVol > 0) {
      bgmEl.play().catch(e => console.warn('[Ketsuin BGM] Play failed:', e));
    }
  }
  function ensureBgm() {
    if (!bgmEl) {
      bgmEl = new Audio(BGM_TRACKS[bgmIdx]);
      bgmEl.loop = false;
      bgmEl.preload = 'auto';
      bgmEl.addEventListener('ended', () => {
        bgmErrStreak = 0;
        nextBgmTrack();
      });
      bgmEl.addEventListener('error', () => {
        console.warn(`[Ketsuin BGM] Failed to load track: ${BGM_TRACKS[bgmIdx]}`);
        if (++bgmErrStreak < BGM_TRACKS.length) nextBgmTrack();
      });
    }
    return bgmEl;
  }
  function syncBgmVol() {
    if (!bgmEl) return;
    const v = snd.on ? clamp(snd.vol * snd.bgmVol * bgmDuck, 0, 1) : 0;
    bgmEl.volume = v;
    if (!snd.on || v <= 0 || bgmSuspended) {
      if (!bgmEl.paused) bgmEl.pause();
    } else if (bgmStarted && bgmEl.paused) {
      bgmEl.play().catch(() => {});
    }
  }
  function startBgm() {
    ensureBgm();
    bgmStarted = true;
    syncBgmVol();
    if (snd.on && snd.vol * snd.bgmVol > 0 && bgmEl.paused) {
      bgmEl.play().catch(() => {});
    }
  }
  function duckBgm(amount, dur) {
    if (!bgmEl) return;
    bgmDuck = clamp(1 - amount * .75, .18, 1);
    syncBgmVol();
    clearTimeout(bgmDuckTimer);
    bgmDuckTimer = setTimeout(() => { bgmDuck = 1; syncBgmVol(); }, Math.max(250, (dur - .2) * 1000));
  }
  function b64ToBuf(b64) {
    const bin = atob(b64), len = bin.length, u8 = new Uint8Array(len);
    for (let i = 0; i < len; i++) u8[i] = bin.charCodeAt(i);
    return u8.buffer.slice(0);
  }
  function preloadClips() {
    const pack = window.AUDIO_PACK || null;
    let ok = 0, total = CLIP_NAMES.length;
    for (const name of CLIP_NAMES) {
      const decodeBuf = buf => {
        if (!buf || !A) return;
        A.decodeAudioData(buf, decoded => {
          clips[name] = decoded; ok++;
          if (ok === total) console.info(`[Ketsuin Audio] Loaded ${ok}/${total} anime clips`);
        }, err => { console.warn(`[Ketsuin Audio] Decode failed for ${name}:`, err); });
      };
      if (pack && pack[name]) {
        try { decodeBuf(b64ToBuf(pack[name])); } catch (err) { console.warn(`[Ketsuin Audio] Base64 error for ${name}:`, err); }
      } else {
        fetch(`./audio/${name}.mp3`).then(r => r.ok ? r.arrayBuffer() : null).then(decodeBuf).catch(err => console.warn(`[Ketsuin Audio] Fetch failed for ${name}:`, err));
      }
    }
  }
  function playClip(name, o = {}) {
    if (!A || !snd.on || !clips[name] || voices > (o.duck ? 68 : 48)) return null;
    if (A.state === 'suspended' || A.state === 'interrupted') A.resume().catch(() => {});
    const buf = clips[name], src = A.createBufferSource(), g = A.createGain();
    src.buffer = buf; src.playbackRate.value = o.rate || 1; src.loop = !!o.loop;
    g.gain.value = o.vol ?? 1;
    src.connect(g);
    const nodes = [src, g];
    if (o.p) {
      const pn = place(g, o.p, o.wet ?? .2);
      for (let i = 0; i < pn.length; i++) nodes.push(pn[i]);
    } else {
      g.connect(voiceBus);
      if ((o.wet ?? .12) > 0) { const w = A.createGain(); w.gain.value = o.wet ?? .12; g.connect(w); w.connect(rev); nodes.push(w); }
    }
    if (o.duck) {
      const dur = Math.min(buf.duration / (o.rate || 1), 9);
      duckBgm(o.duck, dur);
    }
    voices++; src.onended = () => { voices = Math.max(0, voices - 1); for (let i = 0; i < nodes.length; i++) { try { nodes[i].disconnect(); } catch {} } };
    const t0 = T() + (o.at || 0);
    if (o.dur) {
      g.gain.setValueAtTime(o.vol ?? 1, t0);
      g.gain.setValueAtTime(o.vol ?? 1, t0 + Math.max(.02, o.dur - .05));
      g.gain.exponentialRampToValueAtTime(.0001, t0 + o.dur);
      src.start(t0, o.offset || 0, o.dur + .02);
    } else {
      src.start(t0, o.offset || 0);
    }
    let stopped = false;
    return () => { if (stopped) return; stopped = true; try { g.gain.cancelScheduledValues(T()); g.gain.setTargetAtTime(0, T(), .04); setTimeout(() => { try { src.stop(); } catch {} }, 120); } catch {} };
  }
  function start(ctx) {
    if (A) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (ctx) A = ctx;
    else { try { A = new Ctx({ latencyHint: 'interactive' }); } catch { A = new Ctx(); } }
    snd.ctx = A; const comp = A.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = .003; comp.release.value = .18; master = snd.master = A.createGain(); master.gain.value = snd.on ? snd.vol * snd.sfxVol : 0; const lo = A.createBiquadFilter(), hi = A.createBiquadFilter(); lo.type = 'lowshelf'; lo.frequency.value = 150; lo.gain.value = isTouch ? -7 : -2.5; hi.type = 'highshelf'; hi.frequency.value = 1100; hi.gain.value = isTouch ? 6 : 4; comp.connect(lo); lo.connect(hi); hi.connect(master); master.connect(A.destination);
    bus = A.createGain(); bus.gain.value = .85; bus.connect(comp); voiceBus = A.createGain(); voiceBus.gain.value = 1.45; voiceBus.connect(comp);
    const irDur = (isTouch || GPU_HW.isIntegrated) ? 1.4 : 1.9;
    const L = A.sampleRate * irDur | 0, ir = A.createBuffer(2, L, A.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < L; i++) { const t = i / L; lp += ((Math.random() * 2 - 1) - lp) * (.75 - .55 * t); d[i] = lp * (1 - t) ** 3.2 * (i < 400 ? i / 400 : 1); } } const cv = A.createConvolver(); cv.buffer = ir; rev = A.createGain(); rev.gain.value = .8; rev.connect(cv); cv.connect(comp);
    nb = A.createBuffer(1, A.sampleRate * 3, A.sampleRate); { const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    // plucked string, Karplus-Strong, at one pitch then resampled
    const f0 = 146.83, N = A.sampleRate * 2.4 | 0, b = A.createBuffer(1, N, A.sampleRate), d = b.getChannelData(0), P = Math.round(A.sampleRate / f0), q = new Float32Array(P); for (let i = 0; i < P; i++) q[i] = (Math.random() * 2 - 1) * (i < P * .5 ? 1 : .4); for (let i = 0, k = 0; i < N; i++) { const n = (k + 1) % P, v = q[k]; d[i] = v * Math.min(1, i / 30); q[k] = (q[k] * .55 + q[n] * .45) * .9965; k = n; } pl.koto = b; pl.f0 = A.sampleRate / P;
    preloadClips(); ambience(); startBgm();
  }
  const place = (g, p, wet = .25) => { let v = 1, out = g; const ns = []; if (p) { const dx = p.x - camera.position.x, dz = p.z - camera.position.z, d = Math.hypot(dx, dz); v = 1 / (1 + d * .055); const s = A.createStereoPanner(); s.pan.value = clamp((dx * RT.x + dz * RT.z) / (d + 1), -.85, .85); const a = A.createGain(); a.gain.value = v; g.connect(s); s.connect(a); out = a; ns.push(s, a); } out.connect(bus); const w = A.createGain(); w.gain.value = wet; out.connect(w); w.connect(rev); ns.push(w); return ns; };
  const env = (g, t, a, d, v) => { g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); };
  const voice = (s, extra) => { voices++; s.onended = () => { voices = Math.max(0, voices - 1); try { s.disconnect(); } catch {} if (extra) for (let i = 0; i < extra.length; i++) { try { extra[i].disconnect(); } catch {} } }; };
  const makeClip = k => { const n = 256, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i * 2 / n - 1; c[i] = Math.tanh(x * k) / Math.tanh(k); } return c; };
  let clipC;
  function chirp(at, f0, f1, d, v, p) {
    if (!A || !snd.on || voices > 72) return;
    const t = T() + at, car = A.createOscillator(), mod = A.createOscillator(), mg = A.createGain(), g = A.createGain();
    car.type = 'sine'; mod.type = 'triangle';
    car.frequency.setValueAtTime(f0, t); car.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + d);
    mod.frequency.setValueAtTime(f0 * 2.1, t); mod.frequency.exponentialRampToValueAtTime(Math.max(40, f1 * 1.4), t + d);
    mg.gain.setValueAtTime(f0 * .55, t); mg.gain.exponentialRampToValueAtTime(20, t + d);
    env(g, t, .003, d, v);
    mod.connect(mg); mg.connect(car.frequency); car.connect(g); const pn = place(g, p, .35);
    voice(car, [mod, mg, g, ...pn]); mod.start(t); car.start(t); mod.stop(t + d + .03); car.stop(t + d + .03);
  }
  function slash(at, p, pitch = 1) {
    noise({ type: 'bandpass', f0: 6200 * pitch, f1: 1100 * pitch, q: 4.2, a: .003, d: .09, v: .44, at, p, wet: .4 });
    noise({ type: 'highpass', f0: 4200, f1: 8200, d: .045, v: .28, at, p, wet: .3 });
    tone({ type: 'triangle', f0: 2100 * pitch, f1: 520 * pitch, d: .08, v: .14, at, p, wet: .35 });
  }
  function gong(f0, d, v) {
    for (const [m, w, k] of [[1, 1, 1], [1.41, .55, .85], [1.99, .38, .7], [2.76, .24, .55], [3.58, .15, .4]]) {
      tone({ type: m === 1 ? 'triangle' : 'sine', f0: f0 * m, f1: f0 * m * .985, a: .008, d: d * k, v: v * w, wet: .92 });
    }
    noise({ type: 'bandpass', f0: f0 * 6, f1: f0 * 1.5, q: 2.2, d: .18, v: v * .6, wet: .85 });
  }
  function satBoom(p, f0, f1, d, v, k = 3.2) {
    if (!A || !snd.on || voices > 72) return;
    if (!clipC) clipC = makeClip(k);
    const t = T(), o = A.createOscillator(), ws = A.createWaveShaper(), lp = A.createBiquadFilter(), g = A.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(18, f1), t + d);
    ws.curve = clipC; lp.type = 'lowpass'; lp.frequency.setValueAtTime(260, t); lp.frequency.exponentialRampToValueAtTime(75, t + d);
    env(g, t, .005, d, v);
    o.connect(ws); ws.connect(lp); lp.connect(g); const pn = place(g, p, .42);
    voice(o, [ws, lp, g, ...pn]); o.start(t); o.stop(t + d + .05);
  }
  function noise(o) { if (!A || !snd.on || voices > 72) return; const t = T() + (o.at || 0), s = A.createBufferSource(); s.buffer = nb; s.loop = true; s.playbackRate.value = o.rate || 1; const f = A.createBiquadFilter(); f.type = o.type || 'lowpass'; f.Q.value = o.q || .7; f.frequency.setValueAtTime(o.f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1 || o.f0), t + (o.a || .003) + o.d); const g = A.createGain(); env(g, t, o.a || .003, o.d, o.v); s.connect(f); f.connect(g); const pn = place(g, o.p, o.wet); voice(s, [f, g, ...pn]); s.start(t, Math.random() * 2); s.stop(t + (o.a || 0) + o.d + .05); }
  function tone(o) { if (!A || !snd.on || voices > 72) return; const t = T() + (o.at || 0), s = A.createOscillator(); s.type = o.type || 'sine'; s.frequency.setValueAtTime(o.f0, t); s.frequency.exponentialRampToValueAtTime(Math.max(18, o.f1 || o.f0), t + (o.g || o.d)); const g = A.createGain(); env(g, t, o.a || .003, o.d, o.v); s.connect(g); const pn = place(g, o.p, o.wet); voice(s, [g, ...pn]); s.start(t); s.stop(t + (o.a || 0) + o.d + .05); }
  function pluck(f, v, at = 0, wet = .5, out) { if (!A || !snd.on || voices > 72) return; const s = A.createBufferSource(); s.buffer = pl.koto; s.playbackRate.value = f / pl.f0; const g = A.createGain(), t = T() + at; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + 2.2); s.connect(g); g.connect(out || bus); const w = A.createGain(); w.gain.value = wet; g.connect(w); w.connect(rev); voice(s, [g, w]); s.start(t); s.stop(t + 2.3); }
  function loop(T0, build) { if (!A || !snd.on) return () => {}; const g = A.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(1, T() + .1); const ns = build(g); g.connect(bus); const w = A.createGain(); w.gain.value = .3; g.connect(w); w.connect(rev); let done = false, autoT = 0; const stop = () => { if (done) return; done = true; clearTimeout(autoT); g.gain.cancelScheduledValues(T()); g.gain.setTargetAtTime(0, T(), .08); setTimeout(() => { ns.forEach(n => { try { n.stop?.(); } catch {} try { n.disconnect?.(); } catch {} }); try { g.disconnect(); w.disconnect(); } catch {} }, 700); }; autoT = setTimeout(stop, T0 * 1000 + 1500); return stop; }
  const nsrc = (g, type, f, q, v, rate = 1) => { const s = A.createBufferSource(); s.buffer = nb; s.loop = true; s.playbackRate.value = rate; const b = A.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const k = A.createGain(); k.gain.value = v; s.connect(b); b.connect(k); k.connect(g); s.start(0, Math.random() * 2); return [s, b, k]; };
  const osc = (g, type, f, v) => { const s = A.createOscillator(); s.type = type; s.frequency.value = f; const k = A.createGain(); k.gain.value = v; s.connect(k); k.connect(g); s.start(); return [s, k]; };
  function lfo(par, f, d) { const l = A.createOscillator(); l.frequency.value = f; const k = A.createGain(); k.gain.value = d; l.connect(k); k.connect(par); l.start(); return [l, k]; }
  let wind, rainG;
  function ambience() { const g = A.createGain(); g.gain.value = .5; g.connect(bus); const [, b, k] = nsrc(g, 'bandpass', 420, .6, .05); lfo(b.frequency, .07, 210); lfo(k.gain, .11, .025); const [, , rg] = nsrc(g, 'highpass', 2600, .3, 0); rainG = rg; }

  const hz = n => 73.42 * 2 ** (n / 12);
  const S = {
    start, get started() { return !!A; }, resume() { bgmSuspended = false; if (A && (A.state === 'suspended' || A.state === 'interrupted')) A.resume().catch(() => {}); if (bgmStarted) syncBgmVol(); else if (A) startBgm(); }, suspend() { bgmSuspended = true; A?.suspend?.().catch?.(() => {}); if (bgmEl && !bgmEl.paused) bgmEl.pause(); }, volume() { if (master) master.gain.setTargetAtTime(snd.on ? snd.vol * snd.sfxVol : 0, T(), .03); syncBgmVol(); }, rain(v) { rainG?.gain.setTargetAtTime(v * .16, T(), .8); },
    sign(i) { noise({ type: 'bandpass', f0: 2900, f1: 1100, q: 1.5, d: .055, v: .19 }); pluck(hz(24 + [0, 5, 7, 3, 2, 12, 1, 8][i] || 0), .30, .012, .45); tone({ type: 'triangle', f0: [120, 165, 210, 140, 96, 185, 88, 145][i] || 120, f1: 48, d: .24, v: .16 }); },
    fire(p) {
      if (playClip('anime_fire', { vol: .85, p, rate: rnd(.92, 1.08), wet: .18 })) return;
      noise({ f0: 3200, f1: 240, d: .42, a: .012, v: .48, p }); noise({ type: 'bandpass', f0: 520, f1: 1850, q: .9, d: .26, v: .26, p }); tone({ type: 'sawtooth', f0: 190, f1: 46, d: .28, v: .18, p });
    },
    boom(p, k = 1) {
      if (playClip('anime_explosion', { vol: Math.min(1.15, .75 + .22 * k), p, rate: clamp(1.06 - .08 * k, .78, 1.15), wet: .22 })) { satBoom(p, 110, 24, .45, Math.min(.32, .22 * k)); return; }
      const v = Math.min(1, .55 + .3 * k); satBoom(p, 132, 24, .65 + .35 * k, v * .85); noise({ f0: 3800, f1: 95, d: .55 + .45 * k, v: v * .78, p, wet: .52 }); noise({ type: 'highpass', f0: 3200, f1: 6000, d: .08, v: .28, p });
    },
    zap(p) { for (let i = 0; i < 4; i++) noise({ type: 'bandpass', f0: rnd(2800, 7200), f1: rnd(900, 2400), q: 2.8, d: .055, v: .26, at: i * .019, p }); tone({ type: 'sawtooth', f0: rnd(620, 960), f1: 95, d: .10, v: .10, p }); },
    thunder(p) {
      if (playClip('anime_thunder', { vol: 1.05, p, rate: rnd(.92, 1.08), wet: .28 })) { satBoom(p, 96, 22, .65, .28); return; }
      noise({ type: 'highpass', f0: 2200, f1: 850, d: .12, v: .68, p, wet: .55 }); noise({ f0: 1800, f1: 62, d: 1.7, v: .78, p, wet: .75 }); satBoom(p, 96, 22, 1.05, .65);
    },
    ice(p) { noise({ type: 'highpass', f0: 4200, f1: 8000, d: .22, v: .13, p }); for (let i = 0; i < 4; i++) tone({ f0: rnd(1700, 3900), d: rnd(.12, .4), v: .045, at: i * .03, p, wet: .7 }); }, crack(p) { noise({ type: 'bandpass', f0: rnd(1800, 3400), f1: 700, q: 1.8, d: .09, v: .40, p, wet: .4 }); tone({ f0: rnd(2100, 4200), d: .16, v: .05, p, wet: .7 }); },
    shatter(p) { noise({ type: 'highpass', f0: 2600, f1: 6500, d: .30, v: .40, p, wet: .5 }); for (let i = 0; i < 9; i++) tone({ f0: rnd(1900, 6200), d: rnd(.08, .36), v: .055, at: rnd(.16), p, wet: .6 }); },
    wind(p) {
      if (playClip('anime_wind', { vol: .9, p, rate: rnd(.9, 1.15), wet: .2 })) return;
      noise({ type: 'bandpass', f0: 760, f1: 3600, q: 2.0, a: .025, d: .22, v: .48, p }); tone({ type: 'sine', f0: 540, f1: 1200, d: .14, v: .07, p, wet: .4 });
    },
    whoosh(p) { noise({ type: 'bandpass', f0: 260, f1: 1100, q: 1.1, a: .16, d: .22, v: .55, p }); },
    voidOpen(p) { tone({ type: 'sawtooth', f0: 36, f1: 108, d: .95, a: .18, v: .26, p, wet: .55 }); tone({ type: 'sine', f0: 720, f1: 78, d: .85, v: .14, p, wet: .85 }); noise({ type: 'bandpass', f0: 1400, f1: 220, q: 2.0, d: .65, v: .24, p, wet: .6 }); },
    implode(p) {
      if (playClip('anime_explosion', { vol: 1.0, p, rate: .78, wet: .25 })) { satBoom(p, 150, 18, .75, .34); return; }
      noise({ type: 'bandpass', f0: 260, f1: 2800, q: 1.3, a: .11, d: .06, v: .44, p }); satBoom(p, 180, 18, 1.15, .95); noise({ f0: 2200, f1: 55, d: .95, v: .64, at: .06, p, wet: .65 });
    },
    chidori() {
      if (playClip('sasuke_chidori', { vol: 1.3, duck: .55, wet: .15 })) { satBoom(null, 130, 32, .35, .26); return; }
      for (let i = 0; i < 16; i++) chirp(i * .022 + rnd(.01), rnd(2400, 4800), rnd(3200, 5800), rnd(.045, .085), .075);
      noise({ type: 'bandpass', f0: 4200, f1: 1800, q: 2.2, d: .34, v: .38, wet: .45 });
      tone({ type: 'sawtooth', f0: 180, f1: 520, d: .26, v: .14, wet: .35 });
      noise({ type: 'highpass', f0: 3600, f1: 7200, d: .12, v: .48, at: .28, wet: .5 });
      satBoom(null, 140, 32, .42, .68);
    },
    rasenCharge() {
      const stop = playClip('naruto_rasenshuriken', { vol: 1.35, duck: .55, wet: .15 });
      if (stop) return stop;
      tone({ type: 'sawtooth', f0: 620, f1: 2100, a: .08, d: 1.1, v: .08, wet: .5 });
      noise({ type: 'bandpass', f0: 900, f1: 3600, q: 2.4, a: .1, d: 1.2, v: .28, wet: .5 });
      return null;
    },
    rasenThrow() {
      if (playClip('anime_wind', { vol: 1.0, rate: 1.18, wet: .2 })) return;
      tone({ type: 'sawtooth', f0: 850, f1: 2300, a: .04, d: .28, v: .12, wet: .55 });
      noise({ type: 'bandpass', f0: 1100, f1: 4200, q: 2.8, a: .03, d: .30, v: .44, wet: .5 });
      tone({ type: 'sine', f0: 420, f1: 1150, d: .26, v: .10, wet: .5 });
    },
    rasenExpand(p) {
      if (playClip('rasenshuriken_boom', { vol: 1.3, p, wet: .22 })) { satBoom(p, 140, 24, .75, .34); return; }
      tone({ type: 'sawtooth', f0: 2800, f1: 600, d: .55, v: .18, p, wet: .7 });
      satBoom(p, 150, 26, .9, .78);
      noise({ type: 'bandpass', f0: 900, f1: 3200, q: 1.6, a: .06, d: 2.1, v: .52, p, wet: .65 });
      for (let i = 0; i < 18; i++) slash(.1 + i * .11, p, rnd(.9, 1.45));
    },
    kirinCharge() {
      if (playClip('sasuke_kirin', { vol: 1.35, duck: .6, wet: .18 })) return;
      noise({ f0: 110, f1: 340, a: .25, d: .65, v: .72, wet: .8 });
      tone({ type: 'sawtooth', f0: 65, f1: 320, a: .2, d: .62, v: .22, wet: .7 });
      noise({ type: 'highpass', f0: 3600, f1: 7200, d: .16, v: .42, at: .42, wet: .6 });
    },
    kirinStrike(p) {
      if (playClip('anime_thunder', { vol: 1.3, p, rate: .82, wet: .3 })) { satBoom(p, 120, 19, 1.1, .35); return; }
      for (const k of [.7, 1, 1.38]) tone({ type: 'sawtooth', f0: 140 * k, f1: 38 * k, a: .02, d: 1.15, v: .24, p, wet: .7 });
      noise({ type: 'highpass', f0: 2600, f1: 7200, d: .12, v: .82, p, wet: .6 });
      noise({ type: 'highpass', f0: 1900, f1: 5200, d: .14, v: .75, at: .08, p, wet: .65 });
      satBoom(p, 130, 19, 1.35, 1.0, 3.8);
      noise({ f0: 1800, f1: 50, d: 1.9, v: .82, p, wet: .8 });
    },
    blueVoice() {
      const n = performance.now(); if (n - (lastVoice.blue || 0) < 3000) return; lastVoice.blue = n;
      playClip('gojo_blue', { vol: 1.25, duck: .5, wet: .15 });
    },
    redVoice() {
      const n = performance.now(); if (n - (lastVoice.red || 0) < 3000) return; lastVoice.red = n;
      playClip('gojo_red', { vol: 1.25, duck: .5, wet: .15 });
    },
    purpleVoice() {
      return playClip('gojo_purple', { vol: 1.4, duck: .65, wet: .18 });
    },
    purpleMerge() {
      tone({ type: 'sine', f0: 320, f1: 960, a: .06, d: .56, v: .18, wet: .8 });
      tone({ type: 'sine', f0: 180, f1: 960, a: .06, d: .56, v: .18, wet: .8 });
      noise({ type: 'bandpass', f0: 450, f1: 3600, q: 2.0, a: .08, d: .5, v: .34, wet: .7 });
    },
    purpleFire() {
      if (playClip('anime_explosion', { vol: 1.25, rate: .72, wet: .28 })) { satBoom(null, 180, 18, 1.05, .35); return; }
      satBoom(null, 220, 18, 1.35, 1.0, 4.0);
      tone({ type: 'sawtooth', f0: 1400, f1: 42, d: .85, v: .30, wet: .8 });
      noise({ type: 'highpass', f0: 4200, f1: 900, d: .38, v: .62, wet: .65 });
      noise({ f0: 2400, f1: 65, d: 1.25, v: .68, wet: .75 });
    },
    shrineOpen() {
      if (playClip('sukuna_shrine', { vol: 1.4, duck: .65, wet: .2 })) { satBoom(null, 72, 20, 1.4, .32); return; }
      gong(62, 4.2, .42);
      satBoom(null, 76, 20, 2.2, .85, 2.8);
      noise({ type: 'bandpass', f0: 280, f1: 980, q: 1.0, a: .3, d: 2.4, v: .48, wet: .9 });
    },
    shrineSlash(p) {
      const n = performance.now();
      if (clips['sukuna_slash']) {
        if (n - lastSlashClip > 220) { lastSlashClip = n; playClip('sukuna_slash', { vol: .85, rate: rnd(.9, 1.18), wet: .18 }); }
        return;
      }
      slash(0, p, rnd(.85, 1.3));
    },
    voidOpenDomain() {
      if (playClip('gojo_void', { vol: 1.4, duck: .7, wet: .28 })) { satBoom(null, 62, 18, 1.5, .28); return; }
      for (const [f, v, d] of [[1046, .12, 3.2], [1568, .09, 2.8], [2093, .06, 2.4], [523, .14, 3.8]]) tone({ type: 'sine', f0: f, f1: f * .995, a: .08, d, v, wet: .92 });
      satBoom(null, 64, 18, 2.4, .75, 2.2);
      noise({ type: 'highpass', f0: 3200, f1: 6800, a: .2, d: 1.6, v: .18, wet: .85 });
    },
    voidShatter() {
      if (playClip('anime_explosion', { vol: 1.2, rate: .85, wet: .3 })) { satBoom(null, 140, 20, .9, .34); return; }
      noise({ type: 'highpass', f0: 2400, f1: 8400, d: .55, v: .65, wet: .75 });
      for (let i = 0; i < 16; i++) tone({ f0: rnd(1400, 6800), d: rnd(.12, .55), v: .05, at: rnd(.2), wet: .85 });
      satBoom(null, 150, 20, 1.2, .95, 3.5);
    },
    fugaCharge() {
      if (playClip('sukuna_fuga', { vol: 1.35, duck: .6, wet: .18 })) return;
      noise({ type: 'bandpass', f0: 900, f1: 3200, q: 1.4, a: .06, d: .45, v: .36, wet: .5 });
      tone({ type: 'sawtooth', f0: 110, f1: 440, a: .08, d: .65, v: .18, wet: .6 });
      for (let i = 0; i < 6; i++) noise({ type: 'highpass', f0: 2800, f1: 5200, d: .04, v: .16, at: i * .09, wet: .3 });
    },
    fugaFire() {
      if (playClip('anime_fire', { vol: 1.25, rate: .85, wet: .24 })) { satBoom(null, 140, 32, .35, .28); return; }
      noise({ type: 'bandpass', f0: 3600, f1: 420, q: .9, d: .58, v: .72, wet: .55 });
      tone({ type: 'sawtooth', f0: 920, f1: 140, d: .46, v: .26, wet: .5 });
      satBoom(null, 155, 34, .45, .75);
    },
    fugaBoom(p) {
      if (playClip('anime_explosion', { vol: 1.35, p, rate: .68, wet: .3 })) { satBoom(p, 150, 18, 1.2, .35); return; }
      satBoom(p, 165, 18, 1.85, 1.0, 4.2);
      noise({ f0: 3200, f1: 55, d: 2.1, v: .92, p, wet: .82 });
      noise({ type: 'bandpass', f0: 680, f1: 1900, q: .7, a: .05, d: 1.7, v: .68, p, wet: .75 });
      gong(48, 2.8, .22);
    },
    handSeal(step = 0) {
      const pitch = 1 + step * .08;
      noise({ type: 'bandpass', f0: 2400 * pitch, f1: 820 * pitch, q: 2.0, d: .048, v: .30 });
      tone({ type: 'triangle', f0: 260 * pitch, f1: 95, d: .055, v: .22 });
      pluck(hz(26 + step * 2), .22, .008, .32);
    },
    goukaCharge() {
      playClip('anime_fire', { vol: .75, rate: .76, wet: .24 });
      noise({ type: 'bandpass', f0: 260, f1: 1650, q: 1.2, a: .12, d: .78, v: .42, wet: .45 });
      tone({ type: 'sawtooth', f0: 82, f1: 210, a: .14, d: .72, v: .18, wet: .45 });
    },
    goukaFire() {
      playClip('anime_fire', { vol: 1.32, rate: .72, wet: .26 });
      satBoom(null, 138, 28, .65, .52, 3.6);
      noise({ type: 'bandpass', f0: 2600, f1: 260, q: .8, a: .02, d: .88, v: .72, wet: .52 });
      tone({ type: 'sawtooth', f0: 240, f1: 52, d: .62, v: .24, wet: .42 });
    },
    goukaBoom(p) {
      playClip('anime_explosion', { vol: 1.32, p, rate: .74, wet: .28 });
      playClip('anime_fire', { vol: 1.15, p, rate: .64, wet: .32, at: .05 });
      satBoom(p, 155, 19, 1.45, .68, 4.0);
      noise({ type: 'lowpass', f0: 2400, f1: 72, d: 1.85, v: .78, p, wet: .72 });
      noise({ type: 'bandpass', f0: 420, f1: 1450, q: .65, a: .06, d: 1.55, v: .54, p, wet: .68 });
    },
    amaterasuVoice() {
      return playClip('sasuke_amaterasu', { vol: 1.3, duck: .55, wet: .18 });
    },
    amaterasuFire(p) {
      if (playClip('anime_fire', { vol: 1.05, p, rate: .78, wet: .24 })) { satBoom(p, 110, 26, .4, .26); return; }
      noise({ f0: 2100, f1: 160, d: .65, a: .02, v: .62, p, wet: .4 });
    },
    mokutonVoice() {
      return playClip('hashirama_mokuton', { vol: 1.3, duck: .55, wet: .18 });
    },
    senjuVoice() {
      return playClip('hashirama_senju', { vol: 1.35, duck: .65, wet: .22 });
    },
    woodCrack(p) {
      satBoom(p, 110, 32, .35, .52);
      noise({ type: 'lowpass', f0: 980, f1: 160, d: .22, v: .48, p, wet: .22 });
      noise({ type: 'bandpass', f0: 1500, f1: 420, q: 1.4, d: .12, v: .34, p, wet: .18 });
    },
    dotonWall(p) {
      playClip('taijutsu_slam', { vol: 1.12, p, rate: rnd(.74, .84), wet: .22 });
      satBoom(p, 122, 22, .68, .62, 3.6);
      noise({ type: 'lowpass', f0: 540, f1: 78, a: .015, d: .78, v: .72, p, wet: .38 });
      noise({ type: 'bandpass', f0: 1050, f1: 240, q: 1.3, a: .02, d: .58, v: .46, p, wet: .32 });
      for (let i = 0; i < 4; i++) noise({ type: 'bandpass', f0: rnd(1200, 2400), f1: rnd(260, 520), q: 1.8, d: .11, v: .32, at: .04 + i * .085, p, wet: .24 });
      tone({ type: 'triangle', f0: 155, f1: 38, d: .42, v: .24, p, wet: .3 });
    },
    dotonShatter(p) {
      playClip('anime_explosion', { vol: .95, p, rate: rnd(1.04, 1.16), wet: .20 });
      playClip('taijutsu_slam', { vol: 1.15, p, rate: rnd(.90, 1.02), wet: .18 });
      satBoom(p, 145, 24, .50, .58, 3.5);
      noise({ type: 'bandpass', f0: 1850, f1: 280, q: 1.1, d: .38, v: .56, p, wet: .34 });
      for (let i = 0; i < 6; i++) noise({ type: 'bandpass', f0: rnd(900, 2600), f1: rnd(220, 600), q: 2.0, d: .09, v: .30, at: rnd(.02, .26), p, wet: .25 });
    },
    rashomonGate(p, idx = 0) {
      const r = clamp(.86 - idx * .055, .58, .92);
      playClip('taijutsu_slam', { vol: 1.28, p, rate: r, wet: .28 });
      satBoom(p, Math.max(76, 118 - idx * 7), 19, .88, .66, 3.9);
      gong(Math.max(46, 74 - idx * 5), 1.45, .24);
      noise({ type: 'lowpass', f0: 760, f1: 72, a: .01, d: .86, v: .76, p, wet: .48 });
      noise({ type: 'bandpass', f0: 1400, f1: 340, q: 1.6, a: .02, d: .52, v: .42, p, wet: .44 });
    },
    dotonLava(p) {
      playClip('taijutsu_slam', { vol: 1.15, p, rate: .72, wet: .24 });
      playClip('anime_fire', { vol: 1.05, p, rate: .66, wet: .28, at: .04 });
      satBoom(p, 115, 21, .90, .60, 3.7);
      noise({ type: 'bandpass', f0: 320, f1: 1180, q: .9, a: .04, d: .95, v: .54, p, wet: .46 });
      tone({ type: 'sawtooth', f0: 110, f1: 34, d: .62, v: .22, p, wet: .38 });
    },
    dotonIron(p) {
      playClip('taijutsu_block', { vol: .95, p, rate: .82, wet: .22 });
      satBoom(p, 132, 30, .42, .46, 3.2);
      noise({ type: 'bandpass', f0: 1500, f1: 4200, q: 2.2, a: .03, d: .52, v: .44, p, wet: .38 });
      for (const f of [340, 512, 860]) tone({ type: 'triangle', f0: f, f1: f * 1.18, a: .02, d: .45, v: .11, p, wet: .52 });
    },
    dotonHarden(p) {
      playClip('taijutsu_block', { vol: 1.12, p, rate: .74, wet: .24 });
      satBoom(p, 152, 34, .38, .50, 3.3);
      noise({ type: 'bandpass', f0: 2200, f1: 680, q: 1.8, d: .24, v: .36, p, wet: .36 });
      for (const [f, d] of [[920, .38], [1380, .32], [2080, .26]]) tone({ type: 'triangle', f0: f, f1: f * .96, d, v: .10, p, wet: .62 });
    },
    dotonSand(p) {
      playClip('anime_wind', { vol: .95, p, rate: .78, wet: .22 });
      satBoom(p, 96, 28, .45, .36, 2.8);
      noise({ type: 'bandpass', f0: 950, f1: 2450, q: 1.1, a: .05, d: .85, v: .52, p, wet: .36 });
      noise({ type: 'lowpass', f0: 420, f1: 110, a: .04, d: .72, v: .38, p, wet: .28 });
    },
    dotonSandCrush(p) {
      playClip('anime_explosion', { vol: 1.22, p, rate: .84, wet: .26 });
      playClip('taijutsu_slam', { vol: 1.32, p, rate: .72, wet: .24 });
      satBoom(p, 168, 20, .95, .74, 4.1);
      noise({ type: 'bandpass', f0: 1650, f1: 240, q: 1.0, d: .62, v: .68, p, wet: .44 });
      for (let i = 0; i < 5; i++) noise({ type: 'bandpass', f0: rnd(1100, 2800), f1: rnd(260, 560), q: 1.9, d: .11, v: .34, at: i * .055, p, wet: .30 });
    },
    chibakuRumble(p) {
      satBoom(p, 88, 21, 1.55, .64, 3.5);
      noise({ type: 'lowpass', f0: 380, f1: 68, a: .18, d: 1.85, v: .78, p, wet: .58 });
      noise({ type: 'bandpass', f0: 680, f1: 220, q: 1.2, a: .12, d: 1.45, v: .48, p, wet: .48 });
      for (let i = 0; i < 6; i++) noise({ type: 'bandpass', f0: rnd(800, 1900), f1: rnd(180, 440), q: 1.6, d: .16, v: .34, at: .12 + i * .22, p, wet: .35 });
    },
    chibakuImpact(p) {
      playClip('anime_explosion', { vol: 1.40, p, rate: .62, wet: .34 });
      playClip('taijutsu_slam', { vol: 1.45, p, rate: .64, wet: .30 });
      satBoom(p, 158, 17, 1.75, .88, 4.4);
      gong(46, 2.4, .26);
      noise({ type: 'lowpass', f0: 2200, f1: 58, d: 1.95, v: .88, p, wet: .72 });
      for (let i = 0; i < 7; i++) noise({ type: 'bandpass', f0: rnd(700, 2100), f1: rnd(160, 420), q: 1.7, d: .14, v: .36, at: .08 + i * .09, p, wet: .40 });
    },
    dotonGravity(p) {
      playClip('taijutsu_slam', { vol: 1.30, p, rate: .68, wet: .28 });
      satBoom(p, 142, 18, .98, .70, 3.9);
      tone({ type: 'sawtooth', f0: 190, f1: 28, d: .78, v: .28, p, wet: .52 });
      noise({ type: 'lowpass', f0: 920, f1: 66, d: .92, v: .68, p, wet: .48 });
    },
    beam(T0) { tone({ f0: 200, f1: 38, d: .5, v: .7 }); return loop(T0, g => { const a = nsrc(g, 'bandpass', 900, .5, .36), b = nsrc(g, 'lowpass', 190, 1, .8), c = osc(g, 'sawtooth', 73.4, .12), d = osc(g, 'sawtooth', 110.6, .08), e = osc(g, 'square', 440, .012), lf = lfo(a[1].frequency, 13, 420); return [...a, ...b, ...c, ...d, ...e, ...lf]; }); }, cyclone(T0) { return loop(T0, g => { const a = nsrc(g, 'bandpass', 480, .8, .42), b = nsrc(g, 'lowpass', 160, 1, .6), lf = lfo(a[1].frequency, 1.6, 300); return [...a, ...b, ...lf]; }); },
    rumble() { noise({ f0: 140, f1: 260, a: .2, d: .6, v: .7 }); }, geyser(p) { noise({ type: 'bandpass', f0: 700, f1: 2600, q: .5, d: .9, v: .5, p, wet: .4 }); tone({ f0: 95, f1: 30, d: .4, v: .5, p }); }, summon() { for (let i = 0; i < 4; i++) pluck(hz([12, 13, 17, 19][i]), .22, i * .06, .8); tone({ f0: 55, f1: 110, a: .2, d: .5, v: .25 }); }, step() { noise({ type: 'bandpass', f0: 5000, f1: 500, q: .8, d: .22, v: .6 }); noise({ type: 'highpass', f0: 3000, d: .06, v: .5 }); }, spear() { tone({ type: 'sawtooth', f0: 1400, f1: 40, d: .4, v: .26, wet: .5 }); noise({ type: 'highpass', f0: 5200, f1: 1200, d: .22, v: .5, wet: .5 }); tone({ f0: 90, f1: 24, d: .8, v: .8 }); },
    blizzard() { noise({ type: 'bandpass', f0: 500, f1: 3600, q: .5, a: .08, d: 1.1, v: .65, wet: .5 }); noise({ type: 'highpass', f0: 5000, d: .9, v: .16 }); }, stopTime() { for (const k of [1, 1.007, 1.5]) tone({ f0: 880 * k, f1: 55 * k, d: 1.5, v: .18, wet: .9 }); tone({ f0: 60, f1: 30, d: 1.4, v: .6 }); }, startTime() { tone({ f0: 55, f1: 700, a: .02, d: .4, v: .2, wet: .7 }); }, cuts(T0) { for (let i = 0; i < T0 * 15; i++) { noise({ type: 'bandpass', f0: rnd(3000, 7000), f1: rnd(1200, 2600), q: 3, d: .07, v: .24, at: i / 15 + rnd(.03), wet: .4 }); } },
    realm() { for (const [f, v, d] of [[73.4, .55, 4.5], [110.4, .3, 4], [147.6, .24, 3.6], [221, .12, 3], [311, .09, 2.4], [440, .05, 2]]) tone({ f0: f, d, v, wet: .9 }); noise({ type: 'bandpass', f0: 2400, f1: 1500, q: .8, d: .05, v: .8, wet: .9 }); noise({ f0: 70, f1: 500, a: 1.1, d: .8, v: .5 }); }, slam(p) { tone({ f0: 74, f1: 19, d: 1.1, v: 1, p, wet: .5 }); noise({ f0: 1200, f1: 60, d: .9, v: .7, p, wet: .6 }); }, clap() { noise({ type: 'bandpass', f0: 1500, f1: 500, q: .5, d: .16, v: 1, wet: 1 }); tone({ f0: 98, f1: 20, d: 1.8, v: 1, wet: .6 }); for (const f of [147, 220, 294]) tone({ f0: f, d: 3, v: .16, wet: .9 }); }, glass() { noise({ type: 'highpass', f0: 2200, f1: 7000, d: .6, v: .5, wet: .6 }); for (let i = 0; i < 18; i++) tone({ f0: rnd(1500, 7000), d: rnd(.1, .6), v: .045, at: rnd(.35), wet: .8 }); },
    hit(p, big) { noise({ f0: big ? 2100 : 1100, f1: 160, d: big ? .14 : .075, v: big ? .48 : .28, p, wet: .12 }); if (big) tone({ f0: 190, f1: 42, d: .12, v: .32, p }); },
    punch(kind) {
      const k = typeof kind === 'string' ? kind : (kind === 2 ? 'heavy' : 'jab');
      if (k === 'slam' || k === 'heavy') {
        if (playClip('taijutsu_heavy_swing', { vol: 1.25, rate: k === 'slam' ? .88 : rnd(.96, 1.08), wet: .12 })) return;
        satBoom(null, 145, 36, .18, .42, 2.6);
        noise({ type: 'bandpass', f0: 2600, f1: 300, q: 1.5, a: .005, d: .18, v: .48, wet: .14 });
      } else {
        const rate = k === 'upper' ? 1.06 : k === 'air' ? rnd(1.16, 1.32) : (k === 'hook' || k === 'sideL' || k === 'sideR' || k === 'palm') ? rnd(.92, 1.06) : rnd(1.06, 1.22);
        if (playClip('taijutsu_whoosh', { vol: 1.15, rate, wet: .08 })) return;
        noise({ type: 'bandpass', f0: 2800, f1: 480, q: 1.6, a: .003, d: .10, v: .38, wet: .08 });
      }
    },
    meleeHit(p, kind = 'jab') {
      if (kind === 'slam') {
        if (playClip('taijutsu_slam', { vol: 1.45, rate: rnd(.94, 1.04), wet: .18 })) { satBoom(p, 170, 24, .38, .55, 3.4); return; }
        satBoom(p, 185, 22, .45, .88, 3.8);
      } else if (kind === 'divergent') {
        if (playClip('jjk_divergent_fist', { vol: 1.42, duck: .35, wet: .18 })) { satBoom(p, 165, 28, .28, .48, 3.2); return; }
        satBoom(p, 170, 28, .32, .82, 3.6);
      } else if (kind === 'heavy') {
        if (playClip('taijutsu_hit_heavy', { vol: 1.40, rate: rnd(.95, 1.06), wet: .16 })) { satBoom(p, 160, 32, .22, .42, 3.0); return; }
        satBoom(p, 168, 30, .28, .78, 3.6);
      } else if (kind === 'upper' || kind === 'hook' || kind === 'palm' || kind === 'sideL' || kind === 'sideR') {
        if (playClip('taijutsu_kick', { vol: 1.35, rate: rnd(.94, 1.12), wet: .14 })) return;
        satBoom(p, 185, 40, .18, .66, 3.2);
      } else {
        if (playClip('taijutsu_hit_light', { vol: 1.32, rate: rnd(.94, 1.14), wet: .10 })) return;
        satBoom(p, 198, 48, .13, .56, 3.0);
      }
    },
    blackFlash(p) {
      if (playClip('jjk_black_flash', { vol: 1.45, duck: .55, wet: .22 })) {
        satBoom(p, 160, 18, .75, .65, 4.0);
        return;
      }
      satBoom(p, 165, 18, .85, 1.0, 4.4);
      chirp(.005, 3600, 520, .18, .30, p);
      noise({ type: 'bandpass', f0: 3800, f1: 540, q: 2.4, d: .28, v: .78, p, wet: .5 });
    },
    guardRaise() {
      if (playClip('taijutsu_whoosh', { vol: .80, rate: 1.38, wet: .06 })) return;
      noise({ type: 'bandpass', f0: 1900, f1: 520, q: 1.8, a: .003, d: .07, v: .28, wet: .08 });
    },
    guardBlock(p) {
      if (playClip('taijutsu_block', { vol: 1.30, rate: rnd(.92, 1.08), wet: .14 })) return;
      satBoom(p, 130, 34, .16, .62, 2.8);
    },
    kill(p, s) { noise({ type: 'bandpass', f0: 300, f1: 1400, q: 1, a: .02, d: .5, v: .32, p, wet: .6 }); tone({ f0: 230 / s, f1: 60 / s, d: .55, v: .25, type: 'triangle', p, wet: .6 }); },
    parry(p) {
      if (playClip('taijutsu_parry', { vol: 1.40, rate: rnd(.96, 1.06), wet: .24 })) return;
      satBoom(p, 145, 36, .20, .66, 3.0);
      for (const f of [1480, 2220, 3340]) tone({ type: 'triangle', f0: f, f1: f * .97, d: .52, v: .16, p, wet: .75 });
    }, dash() { noise({ type: 'bandpass', f0: 420, f1: 1900, q: .9, a: .02, d: .18, v: .42 }); }, perfect() { tone({ f0: 1175, f1: 587, d: .9, v: .14, wet: .9 }); tone({ f0: 90, f1: 36, d: .5, v: .4 }); }, jump() { noise({ f0: 700, f1: 200, d: .08, v: .16 }); }, foot() { noise({ f0: rnd(500, 800), f1: 140, d: .06, v: .11, wet: .12 }); }, hurt() { noise({ f0: 900, f1: 90, d: .24, v: .6 }); tone({ f0: 140, f1: 44, d: .3, v: .5 }); }, orb(p) { tone({ type: 'triangle', f0: 340, f1: 170, d: .5, v: .20, p, wet: .7 }); }, rise(p) { noise({ f0: 170, f1: 700, a: .3, d: .7, v: .34, p, wet: .4 }); }, roar(p) { for (const k of [1, 1.34, .67]) tone({ type: 'sawtooth', f0: 95 * k, f1: 42 * k, a: .08, d: 1.5, v: .22, p, wet: .7 }); noise({ type: 'bandpass', f0: 500, f1: 180, q: .8, a: .06, d: 1.4, v: .5, p, wet: .6 }); }, stomp(p) { tone({ f0: 88, f1: 26, d: .5, v: .8, p }); noise({ f0: 800, f1: 90, d: .4, v: .5, p, wet: .3 }); }, empty() { noise({ type: 'bandpass', f0: 800, f1: 500, q: 2, d: .05, v: .12 }); }, ready() { pluck(hz(24), .3, 0, .9); pluck(hz(31), .3, .08, .9); pluck(hz(36), .32, .16, .9); }, wave() { for (let i = 0; i < 3; i++) tone({ f0: 88, f1: 40, d: .7, v: .7, at: i * .28, wet: .6 }); }, ui() { pluck(hz(24), .22, 0, .5); }, draw() { for (let i = 0; i < 5; i++) noise({ type: 'bandpass', f0: 2200, f1: 1500, q: 5, d: .035, v: .2, at: i * .05 }); }, over() { pluck(hz(0), .5, 0, 1); pluck(hz(1), .4, .5, 1); tone({ f0: 55, f1: 30, d: 3, v: .5, wet: .8 }); },
  };
  for (const k in S) if (typeof S[k] === 'function' && !['start', 'resume', 'suspend', 'volume', 'rain', 'beam', 'cyclone'].includes(k)) { const f = S[k]; S[k] = (...a) => { if (A && snd.on && A.state === 'running') return f(...a); }; }
  return S;
})();
/* ============================================================
   Game: input, spirits' minds, waves, fortunes, HUD, main loop
   ============================================================ */
const game = { mode: 'load', wave: 0, kills: 0, left: 0, queue: [], qt: 0, best: 0, time: 0, endless: false, boss: null, won: false, hint: 0 };
const opts = { sens: 1, fov: 88, flashes: !calm, sound: true, vol: .8, bgmVol: .55, sfxVol: 1, invert: false, gfx: _autoGfx, showPerf: true };
try {
  const saved = JSON.parse(localStorage.getItem('ketsuin.opts') || '{}');
  if (saved && typeof saved === 'object') {
    const numRanges = { sens: [.1, 4], fov: [72, 105], vol: [0, 1], bgmVol: [0, 1], sfxVol: [0, 1] };
    for (const [k, [lo, hi]] of Object.entries(numRanges)) {
      if (typeof saved[k] === 'number' && Number.isFinite(saved[k])) opts[k] = clamp(saved[k], lo, hi);
    }
    for (const k of ['flashes', 'sound', 'invert', 'showPerf']) {
      if (typeof saved[k] === 'boolean') opts[k] = saved[k];
    }
    if (typeof saved.gfx === 'string' && GFX_PRESETS[saved.gfx]) opts.gfx = saved.gfx;
  }
  const best = Number(localStorage.getItem('ketsuin.best'));
  game.best = Number.isFinite(best) && best >= 0 ? Math.floor(best) : 0;
} catch {}
const saveOpts = () => { try { localStorage.setItem('ketsuin.opts', JSON.stringify(opts)); } catch {} };
const SAVE_KEY = 'ketsuin.save';
function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (s && typeof s === 'object' && Number.isInteger(s.wave) && s.wave >= 1 && s.mods && typeof s.mods === 'object') return s;
  } catch {}
  return null;
}
function saveRun(nextWave = game.wave, force = false) {
  if (!player.alive || !Number.isInteger(nextWave) || nextWave < 1) return false;
  if (!force && nextWave === 1) {
    const existing = loadSave();
    if (existing && existing.wave > 1) return false;
  }
  const data = {
    v: 1, savedAt: Date.now(), wave: nextWave, kills: game.kills, time: game.time,
    endless: game.endless, won: game.won, hintF: game.hintF, hintR: game.hintR,
    mods: { ...mods },
    cards: [...player.cards],
    player: { hp: player.hp, ki: player.ki, realm: player.realm, dash: player.dash, sign: player.sign, prev: player.prev, domainType: player.domainType || 'shrine' }
  };
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); return true; } catch { return false; }
}
function syncSaveUI() {
  const s = loadSave(), cont = el('cont'), play = el('play'), overLoad = el('over-load');
  if (s) {
    cont.style.display = ''; cont.textContent = `Tiếp tục · Đợt ${s.wave}`;
    play.className = 'alt'; play.textContent = 'Chơi lại từ đầu';
    overLoad.style.display = ''; overLoad.textContent = `Tải Đợt ${s.wave}`;
  } else {
    cont.style.display = 'none';
    play.className = 'main'; play.textContent = 'Bước vào đền';
    overLoad.style.display = 'none';
  }
}

/* ---------- HUD ---------- */
const _elCache = new Map();
const el = id => { let n = _elCache.get(id); if (!n || !n.isConnected) { n = document.getElementById(id); if (n) _elCache.set(id, n); } return n; };
const hud = {
  last: {}, set(k, v, f) { if (this.last[k] !== v) { this.last[k] = v; f(v); } },
  build() {
    el('signs').innerHTML = SIGNS.map((s, i) => `<button class="sign" id="sign-${s.id}" data-i="${i}" style="--c:${s.css}" aria-label="Ấn ${s.name}"><b>${s.k}</b><i>${s.name}</i><u>${i + 1}</u></button>`).join('');
    this.sig = [...document.querySelectorAll('.sign')]; this.dang = Array.from({ length: 5 }, () => { const d = document.createElement('div'); d.className = 'danger'; el('threats').append(d); return d; }); this._dangOp = [0, 0, 0, 0, 0]; this._dangRot = ['', '', '', '', ''];
    const vo = el('void-overload');
    if (vo && !vo.childElementCount) {
      const glyphs = '無量空処知覚伝達成果思考意識無限情報過負荷脳神経細胞空間境界真理虚無現象因果律観測永遠記憶言語色彩光音触味嗅絶望停止反応不可逆領域展開アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲンあいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん';
      let cols = '';
      for (let i = 0; i < 24; i++) {
        let half = '';
        for (let j = 0; j < 96; j++) half += glyphs[(i * 37 + j * 13 + (j * j) % 19) % glyphs.length];
        const dur = (2.1 + (i % 5) * .48 + ((i * 7) % 3) * .17).toFixed(2);
        const fs = 14 + (i % 4) * 3;
        const op = (.62 + (i % 3) * .14).toFixed(2);
        const dir = i % 2 === 0 ? 'down' : 'up';
        cols += `<span class="vo-col ${dir}" style="--dur:${dur}s;font-size:${fs}px;opacity:${op}">${half}${half}</span>`;
      }
      vo.innerHTML = cols;
    }
  },
  signs() { this.sig.forEach((b, i) => { b.classList.toggle('on', i === player.sign); b.classList.toggle('prev', i === player.prev); b.classList.toggle('locked', pvp.active && !pvp.unlocked.has(i)); }); const f = FUSIONS[fuseKey(player.sign, player.prev)]; el('fname').textContent = f.name; el('sname').textContent = SIGNS[player.sign].spell; el('fk').textContent = SIGNS[player.prev].k + SIGNS[player.sign].k; document.documentElement.style.setProperty('--sign', SIGNS[player.sign].css); document.documentElement.style.setProperty('--prev', SIGNS[player.prev].css); },
  hit(big) {
    const now = performance.now();
    if (!big && now - (this._lastHitT || 0) < 45) return;
    this._lastHitT = now;
    const r = el('hitm'); if (!r) return;
    r.classList.toggle('big', !!big);
    if (r.animate) {
      if (this._hitAnim) this._hitAnim.cancel();
      this._hitAnim = r.animate([{ opacity: 1, transform: 'scale(1.45)' }, { opacity: 0, transform: 'scale(.9)' }], { duration: 220, fill: 'both' });
    } else {
      r.classList.remove('go'); requestAnimationFrame(() => r.classList.add('go'));
    }
  },
  announce(k, t, s = 1.8, sub = '') {
    const a = el('ann'); if (!a) return;
    el('annk').textContent = k; el('annt').textContent = t; el('anns').textContent = sub;
    if (a.animate) {
      if (this._annAnim) this._annAnim.cancel();
      this._annAnim = a.animate([
        { opacity: 0, transform: 'scale(1.12)', offset: 0 },
        { opacity: 1, transform: 'none', offset: .10 },
        { opacity: 1, transform: 'none', offset: .80 },
        { opacity: 0, transform: 'translateY(-6px)', offset: 1 }
      ], { duration: Math.max(200, s * 1000), fill: 'both' });
    } else {
      a.classList.remove('go'); a.style.setProperty('--d', s + 's'); requestAnimationFrame(() => a.classList.add('go'));
    }
  },
  hint(t, s = 5) { const h = el('hint'); h.textContent = t; h.classList.add('on'); clearTimeout(this.ht); this.ht = setTimeout(() => h.classList.remove('on'), s * 1000); },
  update() {
    const gMax = mods.guardMax || 100;
    const w = (id, v) => this.set(id, Math.round(v * 200) / 200, x => el(id).style.transform = `scaleX(${x})`); w('hpb', clamp(player.hp / mods.hp)); w('kib', clamp(player.ki / mods.ki)); w('gb', clamp(player.guard / gMax));
    this.set('hpt', `${Math.ceil(player.hp)} / ${Math.round(mods.hp)}`, v => { const n = el('hp-txt'); if (n) n.textContent = v; });
    this.set('kit', `${Math.floor(player.ki)} / ${Math.round(mods.ki)}`, v => { const n = el('ki-txt'); if (n) n.textContent = v; });
    this.set('gt', player.guardBreakT > 0 ? 'VỠ THỦ' : hasCard('vow_parry') ? 'PARRY x2' : `${Math.round(player.guard / gMax * 100)}%`, v => { const n = el('g-txt'); if (n) n.textContent = v; });
    const lowKi = !realm.on && player.ki < SIGNS[player.sign].cost * mods.kiCost;
    const chaseOk = player.chaseT > 0 && player.chaseTarget && !player.chaseTarget.dead;
    this.set('low', player.hp < mods.hp * .3, v => el('bars').classList.toggle('low', v));
    this.set('mmode', lowKi, v => el('bars').classList.toggle('melee-mode', v));
    this.set('zmode', player.zoneT > 0, v => el('bars').classList.toggle('zone-mode', v));
    this.set('gon', player.guardOn, v => el('bars').classList.toggle('guard-on', v));
    this.set('gbrk', player.guardBreakT > 0, v => el('bars').classList.toggle('guard-break', v));
    this.set('chret', player.chainWinT > 0, v => el('ret')?.classList.toggle('chain-ready', v));
    this.set('csret', !!chaseOk, v => el('ret')?.classList.toggle('chase-ready', v));
    const lockOk = !!(player.lockTarget && !player.lockTarget.dead && !(player.lockTarget.isPvp && player.lockTarget.isAlly));
    this.set('lkret', lockOk, v => el('ret')?.classList.toggle('locked', v));
    const fxChips = [];
    const voidLockedNow = isOppVoidLocked();
    const shinraReady = canShinraFinisher();
    if (shinraReady) fxChips.push('<span class="sfx-chip shinra">⚡ THẦN LA THIÊN CHINH · KẾT LIỄU! (E)</span>');
    if (player.earthArmorT > 0) {
      const al = player.earthArmorType === 'sand' ? '砂 · TUYỆT ĐỐI PHÒNG NGỰ' : player.earthArmorType === 'diamond' ? '剛 · KIM CƯƠNG BĂNG GIÁP' : '磁 · HẮC THIẾT GIÁP';
      fxChips.push(`<span class="sfx-chip earth">${al} · ${Math.ceil(player.earthArmorT)}s</span>`);
    }
    if (player.wall?.on) fxChips.push('<span class="sfx-chip wall">壁 · BÁM TƯỜNG · Space: Bật tường</span>');
    else if (player.y >= 2.8 && getFloorY(player.pos, player.y) > .5) fxChips.push('<span class="sfx-chip roof">屋 · MÁI NHÀ</span>');
    if (lockOk) fxChips.push('<span class="sfx-chip lock">KHÓA MỤC TIÊU · Tab</span>');
    if (player.timeStoppedT > 0) fxChips.push(`<span class="sfx-chip ice">NGƯNG ĐỌNG THỜI GIAN · ${Math.ceil(player.timeStoppedT)}s</span>`);
    if (player.zoneT > 0) fxChips.push(`<span class="sfx-chip zone">ZONE 120% · ${Math.ceil(player.zoneT)}s</span>`);
    if (player.guardOn) fxChips.push('<span class="sfx-chip guard">Đỡ đòn (F) · -75% ST</span>');
    if (player.guardBreakT > 0) fxChips.push(`<span class="sfx-chip dom">PHÁ THỦ · ${Math.ceil(player.guardBreakT)}s</span>`);
    if (player.y > .6 && player.airHangT > 0) fxChips.push('<span class="sfx-chip air">KHÔNG CHIẾN · S+Đấm: Đập Giáng</span>');
    if (player.subWinT > 0 && player.subCd <= 0 && player.dash >= 1) fxChips.push('<span class="sfx-chip sub">Shift · THẾ THÂN!</span>');
    if (player.chainWinT > 0) fxChips.push('<span class="sfx-chip chain">LIÊN HOÀN · Xả Nhẫn Thuật +25%</span>');
    if (chaseOk) fxChips.push('<span class="sfx-chip chase">TRUY KÍCH · W + Shift</span>');
    if (lowKi) fxChips.push('<span class="sfx-chip melee">Cạn Chú Lực · Đấm Tay (LMB)</span>');
    if (voidLockedNow) fxChips.push('<span class="sfx-chip dom">Vô Lượng · Nhồi thông tin &amp; Chóng mặt</span>');
    if (player.frozeT > 0) fxChips.push('<span class="sfx-chip ice">Đóng băng</span>');
    if (player.stunT > 0) fxChips.push('<span class="sfx-chip stun">Choáng</span>');
    else if (player.shockT > 0) fxChips.push('<span class="sfx-chip stun">Tê điện</span>');
    if (player.slowT > 0) fxChips.push('<span class="sfx-chip ice">Làm chậm</span>');
    if (player.amaterasuT > 0) fxChips.push('<span class="sfx-chip amat">Hắc Viêm</span>');
    else if (player.burnT > 0) fxChips.push('<span class="sfx-chip burn">Thiêu đốt</span>');
    if (player.pullT > 0) fxChips.push('<span class="sfx-chip pull">Lực hút</span>');
    if (pvp.active && pvp.oppDomain.on && !realm.on && !voidLockedNow) fxChips.push('<span class="sfx-chip dom">Lãnh địa địch</span>');
    this.set('sfx', fxChips.join(''), html => { const s = el('status-fx'); if (s) s.innerHTML = html; });
    this.set('rk', Math.round(player.realm), v => { el('realm').style.setProperty('--p', v); el('realm').classList.toggle('ready', v >= 100); if (v >= 100) { sfx.ready(); if (!game.hintR) { game.hintR = 1; this.hint(isTouch ? 'Lãnh Địa đã sẵn sàng. Chạm nút Lãnh Địa để kích hoạt' : 'Lãnh Địa đã sẵn sàng. Nhấn Q để mở (nhấn R để đổi loại)', 6); } } });
    const dm = realm.on ? realm.type : (player.domainType || 'shrine');
    this.set('dm', dm, v => { const rb = el('realm'); rb.classList.toggle('shrine', v === 'shrine'); rb.classList.toggle('void', v === 'void'); rb.querySelector('b').textContent = v === 'shrine' ? '伏' : v === 'void' ? '無' : '界'; rb.querySelector('em').textContent = v === 'shrine' ? 'Phục Ma' : v === 'void' ? 'Vô Lượng' : 'Lãnh Địa'; });
    this.set('sn', `${player.sign}|${realm.on && realm.type === 'shrine' ? 1 : 0}|${lowKi ? 1 : 0}|${fcharge.on ? fcharge.key + ':' + Math.round(fcharge.t / fcharge.max * 20) : ''}|${charge.on && charge.sign === 0 ? Math.round(charge.t / charge.max * 20) : -1}`, () => {
      if (fcharge.on) {
        const pct = Math.round(clamp(fcharge.t / fcharge.max) * 100);
        el('sname').textContent = fcharge.key === '0-7'
          ? (pct < 45 ? 'Thiên Chiếu · Phun Lửa Đen' : `Thiên Chiếu · Tia Hắc Viêm ${pct}%`)
          : fcharge.key === '5-6'
            ? `Loa Toàn Hoàn · Tụ lực ${pct}%`
            : `Hư Thức Tử · Tụ lực ${pct}%`;
      } else if (charge.on && charge.sign === 0) {
        const pct = Math.round(clamp(charge.t / charge.max) * 100);
        if (realm.on && realm.type === 'shrine') {
          el('sname').textContent = `Khai Táo (Fūga) · ${pct}%`;
        } else {
          const curSeal = charge.sealStep >= 0 ? GOUKA_SEALS[Math.min(GOUKA_SEALS.length - 1, charge.sealStep)]?.name : '';
          el('sname').textContent = curSeal
            ? `Hào Hỏa Cầu · Ấn ${curSeal} ${pct}%`
            : `Hào Hỏa Cầu · Kết ấn ${pct}%`;
        }
      } else if (lowKi) {
        el('sname').textContent = 'Thể Thuật · Đấm tay (WASD + Chuột)';
      } else {
        el('sname').textContent = player.sign === 0
          ? (realm.on && realm.type === 'shrine' ? 'Hỏa · Giữ chuột: Khai Táo (Fūga)' : 'Hỏa Liên · Giữ chuột: Hào Hỏa Cầu')
          : SIGNS[player.sign].spell;
      }
    });
    this.set('fc', Math.round(clamp(player.fcd / (5.5 * mods.fcd)) * 40) / 40, v => el('fuse').style.setProperty('--cd', v)); this.set('fr', player.fcd <= 0 && (realm.on || player.ki >= 34 * mods.kiCost), v => el('fuse').classList.toggle('ready', v)); this.set('shfin', shinraReady, v => el('fuse').classList.toggle('shinra-ready', v)); this.set('dn', Math.floor(player.dash), v => el('dashn').textContent = v);
    this.set('left', pvp.active ? -1 : game.left, v => el('left').textContent = v < 0 ? '' : v > 0 ? `Còn ${v} ác linh` : 'Sân đền tĩnh lặng'); this.set('wv', pvp.active ? 0 : game.wave, v => el('wv').textContent = v ? `Đợt ${v}` : ''); if (game.boss) this.set('bh', Math.round(clamp(game.boss.hp / game.boss.hpMax) * 300) / 300, v => el('bossb').style.transform = `scaleX(${v})`); this.set('ch', player.chain > 2 ? player.chain : 0, v => { el('chain').textContent = v ? `${v} liên kích` : ''; });
    let n = 0;
    for (const e of yok) {
      if (e.dead || n >= 5) continue;
      const track = (e.st === 'wind') || (pvp.active && e.isPvp && !e.isAlly);
      if (!track) continue;
      _p.copy(e.pos).sub(player.pos);
      const f = _p.x * FW.x + _p.z * FW.z, r = _p.x * RT.x + _p.z * RT.z;
      if (f / (Math.hypot(f, r) + .01) > .72) continue;
      const idx = n++, d = this.dang[idx];
      if (this._dangOp[idx] !== 1) { this._dangOp[idx] = 1; d.style.opacity = '1'; }
      const rot = `rotate(${(Math.round(Math.atan2(r, f) * 50) / 50).toFixed(2)}rad)`;
      if (this._dangRot[idx] !== rot) { this._dangRot[idx] = rot; d.style.transform = rot; }
    }
    for (; n < 5; n++) {
      if (this._dangOp[n] !== 0) { this._dangOp[n] = 0; this.dang[n].style.opacity = '0'; }
    }
  },
};

/* ---------- input ---------- */
const inp = { mx: 0, my: 0, lx: 0, ly: 0, fire: false, fuse: false, melee: false, guard: false, keys: {}, locked: false, free: false, ex: 0, skip: 0, unlockAt: 0, pauseAt: 0 };
const syncLockHint = () => { el('lock-hint')?.classList.toggle('on', !document.body.classList.contains('touch') && playing() && !inp.locked && !pvp.chatOpen); };
const playing = () => game.mode === 'play';
function previewSign(i) { player.sign = i; hands.setSign(i); game.tt = 6; if (sfx.started) sfx.sign(i); }
function cancelFcharge() {
  if (!fcharge.on) return;
  fcharge.on = false; fcharge.key = null; fcharge.t = 0; fcharge.voicePlayed = false; fcharge.phase = 0;
  if (fcharge.stopVoice) { fcharge.stopVoice(); fcharge.stopVoice = null; }
  if (rasenHand) { handScene.remove(rasenHand); rasenHand.traverse(c => c.material?.dispose()); rasenHand = null; }
  if (purpleHand) { handScene.remove(purpleHand); purpleHand.traverse(c => c.material?.dispose()); purpleHand = null; }
  if (amaterasuHand) { handScene.remove(amaterasuHand); amaterasuHand.traverse(c => c.material?.dispose()); amaterasuHand = null; }
  hands.auto = true; hands.tremble = 0;
}
function chooseSign(i) { if (!playing()) return; if (pvp.active && !pvp.unlocked.has(i)) { sfx.empty(); hud.hint(`${SIGNS[i].name} chưa mở khóa! Dọn bãi quái 4 góc hoặc bốc thẻ để mở.`, 2.4); return; } if (realm.on && !realm.rel) { inp.want = i; return; } if (i === player.sign) return; cancelFcharge(); charge.on = false; charge.t = 0; charge.sign = -1; charge.announced = false; if (fugaHand) fugaHand.visible = false; player.prev = player.sign; player.sign = i; hands.auto = true; hands.setSign(i, true); sfx.sign(i); hud.signs(); if (game.wave === 1 && !game.hintF && game.kills > 1) { game.hintF = 1; hud.hint(isTouch ? 'Fuse merges your last two signs' : 'Right-click fuses (hold for Amaterasu / Rasenshuriken / Purple)', 6); } }
function startFuse() {
  if (!playing() || !player.alive || hands.auto === false || fcharge.on || shinraCine.on || isOppVoidLocked() || (player.timeStoppedT || 0) > 0 || (player.frozeT || 0) > 0 || (player.stunT || 0) > 0) return;
  const cost = 34 * mods.kiCost; if (player.fcd > 0 || player.ki < cost) { sfx.empty(); return; }
  charge.on = false; charge.t = 0; charge.sign = -1; charge.announced = false; if (fugaHand) fugaHand.visible = false;
  const key = fuseKey(player.sign, player.prev);
  if (CHARGEABLE_FUSES.has(key)) {
    fcharge.on = true; fcharge.key = key; fcharge.t = 0; fcharge.phase = 0; fcharge.voicePlayed = true;
    hands.auto = false;
    if (key === '5-6') {
      hands.go('rasenCharge', .12, 1, 0);
      HU.uEnCol.value.copy(COL.ice); hands.energy = 2.4;
      fcharge.stopVoice = sfx.rasenCharge();
      if (rasenHand) { handScene.remove(rasenHand); rasenHand.traverse(c => c.material?.dispose()); }
      rasenHand = mkRasenMesh(1.8); handScene.add(rasenHand);
    } else if (key === '0-7') {
      hands.go('amaterasu', .12, 1, 0);
      HU.uEnCol.value.copy(COL.amaterasuEdge); hands.energy = 2.5;
      fcharge.stopVoice = sfx.amaterasuVoice();
      if (amaterasuHand) { handScene.remove(amaterasuHand); amaterasuHand.traverse(c => c.material?.dispose()); amaterasuHand = null; }
    } else {
      hands.go('purpleSplit', .16, 1, 0);
      HU.uEnCol.value.copy(COL.purple); hands.energy = 2.7;
      fcharge.stopVoice = sfx.purpleVoice();
      if (purpleHand) { handScene.remove(purpleHand); purpleHand.traverse(c => c.material?.dispose()); }
      const makeOrb = (col, hot, r) => {
        const og = new THREE.Group(), core = mesh('sph', fx.mat('hole'), null, r), sh = mesh('sph', fx.mat('shell'), null, r * 1.45), disk = mesh('plane', fx.mat('disk'), null, r * 3.3);
        core.material.uniforms.uCol.value.copy(hot); sh.material.uniforms.uCol.value.copy(col); sh.material.uniforms.uPow.value = 1.8;
        disk.material.uniforms.uCol.value.copy(col); disk.material.uniforms.uCore.value.copy(hot);
        og.add(core, sh, disk); return og;
      };
      purpleHand = new THREE.Group();
      const blueOrb = makeOrb(COL.void, COL.voidHot, 1.55), redOrb = makeOrb(COL.red, COL.redHot, 1.55), purpOrb = makeOrb(COL.purple, COL.purpleHot, 2.2);
      purpOrb.visible = false; purpleHand.add(blueOrb, redOrb, purpOrb); handScene.add(purpleHand);
    }
    return;
  }
  fuse();
}
function releaseFuse() {
  if (!fcharge.on) return;
  const key = fcharge.key, pct = clamp(fcharge.t / fcharge.max);
  fcharge.on = false; fcharge.key = null; fcharge.t = 0; fcharge.phase = 0; fcharge.voicePlayed = false; fcharge.stopVoice = null;
  hands.auto = true; hands.tremble = 0;
  if (!playing() || !player.alive) { cancelFcharge(); return; }
  const cost = 34 * mods.kiCost;
  player.ki = Math.max(0, player.ki - (realm.on ? 0 : cost));
  player.fcd = 5.5 * mods.fcd * (realm.on ? .35 : 1); player.cd = .5;
  HU.uEnCol.value.copy(key === '6-7' ? COL.purple : key === '0-7' ? COL.amaterasuEdge : COL.ice); hands.energy = 2.8;
  FUSE[key](pct);
  if (pvp.active) pvp.sendCast('fuse', key, pct);
  after(1.6, () => HU.uEnCol.value.copy(SIGNS[player.sign].col));
  game.hintF = 1;
}
function cycleDomain() {
  if (!playing() || realm.on) return;
  if (pvp.active) {
    const order = pvp.vipDom ? [pvp.vipDom, 'hands'] : ['hands'];
    if (order.length < 2) { hud.hint('Hạ Boss phút 05:00 ở giữa sân để mở Lãnh Địa VIP!', 2.6); sfx.empty(); return; }
    const cur = order.indexOf(player.domainType || 'hands');
    player.domainType = order[(cur + 1) % order.length];
    sfx.ui();
    const label = player.domainType === 'shrine' ? 'Domain: Phục Ma Ngự Trù Tử (Sukuna)' : player.domainType === 'void' ? 'Domain: Vô Lượng Không Xứ (Gojo)' : 'Domain: Lãnh Địa Nhiều Tay';
    hud.hint(label, 2.5);
    return;
  }
  const order = ['shrine', 'void', 'hands'];
  const cur = order.indexOf(player.domainType || 'shrine');
  player.domainType = order[(cur + 1) % order.length];
  sfx.ui();
  const label = player.domainType === 'shrine' ? 'Domain: Phục Ma Ngự Trù Tử (Sukuna)' : player.domainType === 'void' ? 'Domain: Vô Lượng Không Xứ (Gojo)' : 'Domain: Sea of Hands';
  hud.hint(label, 3);
}
function fuse() { if (!playing() || !player.alive || hands.auto === false || shinraCine.on || isOppVoidLocked() || (player.timeStoppedT || 0) > 0 || (player.frozeT || 0) > 0 || (player.stunT || 0) > 0) return; const cost = 34 * mods.kiCost; if (player.fcd > 0 || (!realm.on && player.ki < cost)) { sfx.empty(); return; } charge.on = false; charge.t = 0; charge.sign = -1; charge.announced = false; if (fugaHand) fugaHand.visible = false; const key = fuseKey(player.sign, player.prev), f = FUSIONS[key]; player.ki -= realm.on ? 0 : cost; player.fcd = 5.5 * mods.fcd * (realm.on ? .35 : 1); player.cd = .5; const a = SIGNS[player.prev], b = SIGNS[player.sign]; HU.uEnCol.value.copy(a.col).lerp(b.col, .5); hands.energy = 2.4; if (!(key === '5-7' && hasShinraExecTarget())) hud.announce(a.k + b.k, f.name, 1.3); FUSE[key](); if (pvp.active && !(key === '5-7' && shinraCine.on)) pvp.sendCast('fuse', key, 1); after(1.6, () => HU.uEnCol.value.copy(SIGNS[player.sign].col)); game.hintF = 1; }
function blackFlashFx(p) {
  for (let i = 0; i < 6; i++) {
    const dir = dirR().multiplyScalar(rnd(1.4, 3.2));
    bolts.add(p.clone().addScaledVector(dir, -.35), p.clone().add(dir), { w: .12, life: .28, col: COL.blood, k: 6.2, jag: .16, forks: 2 });
    bolts.add(p.clone(), p.clone().addScaledVector(dir, .85), { w: .06, life: .22, col: COL.ink, k: 2.2, jag: .22 });
  }
  burst(26, p, { t: P_SPARK, a: COL.blood, ka: 10, b: COL.ink, kb: 1, s0: .05, s1: .14, e: .01, v0: 6, v1: 18, st: .55, l0: .22, l1: .52 });
  burst(14, p, { t: P_INK, a: COL.ink, ka: 1, b: COL.blood, kb: 2.6, add: 0, s0: .24, s1: .56, e: .75, v0: 2.5, v1: 10, l0: .26, l1: .58 });
  decals.add(D_SHOCK, p.x, p.z, 5.4, .42, COL.blood, 4.2);
  flashLight(p, COL.blood, 180, .32);
  warp(p, .22, 4.6, 1.35, .32);
}
function divergentFx(p) {
  for (let i = 0; i < 4; i++) {
    const d = dirR().multiplyScalar(rnd(.9, 2.0));
    bolts.add(p.clone(), p.clone().add(d), { w: .07, life: .20, col: COL.void, k: 4.5, jag: .18 });
  }
  const sh = mesh('sph', fx.mat('shell'), p.clone());
  sh.material.uniforms.uCol.value.copy(COL.void);
  fx.add(sh, .26, k => { sh.scale.setScalar(.35 + 1.8 * easeOut(k)); sh.material.uniforms.uK.value = 4.2 * (1 - k) ** 1.4; });
  burst(16, p, { t: P_SPARK, a: COL.voidHot, ka: 8, b: COL.ink, kb: 1, s0: .04, s1: .10, e: .01, v0: 4, v1: 13, st: .4, l0: .18, l1: .40 });
  burst(8, p, { t: P_INK, a: COL.ink, ka: 1, b: COL.void, kb: 2, add: 0, s0: .18, s1: .42, e: .55, v0: 2, v1: 7, l0: .20, l1: .42 });
  flashLight(p, COL.void, 95, .22);
  warp(p, .16, 2.6, .85, .22);
}
function meleeSlashFx(origin, fwd, style) {
  const p = origin.clone().addScaledVector(fwd, 2.25); p.y -= .24;
  if (style === 'palm' || style === 'slam') {
    const sh = mesh('sph', fx.mat('shell'), p);
    sh.material.uniforms.uCol.value.copy(style === 'slam' ? COL.gold : COL.white);
    fx.add(sh, style === 'slam' ? .22 : .16, k => { sh.position.addScaledVector(fwd, .08); sh.scale.setScalar(.22 + (style === 'slam' ? 1.45 : .95) * easeOut(k)); sh.material.uniforms.uK.value = (style === 'slam' ? 2.6 : 1.9) * (1 - k) ** 1.6; });
    return;
  }
  const baseS = style === 'heavy' ? 1.02 : style === 'upper' ? .92 : .76;
  const m = mesh('cres', fx.mat('cres'), p, baseS);
  m.material.uniforms.uCol.value.copy(style === 'heavy' ? COL.hot : COL.white);
  m.lookAt(p.clone().add(fwd));
  const roll = style === 'jab' ? -.30 : style === 'hook' ? .26 : style === 'sideL' ? -.15 : style === 'sideR' ? .15 : style === 'upper' ? Math.PI * .5 : -.12;
  m.rotateZ(roll);
  const startPos = p.clone();
  fx.add(m, .13, k => {
    m.position.copy(startPos).addScaledVector(fwd, k * (style === 'heavy' ? 1.9 : 1.35));
    m.scale.setScalar(baseS * (.85 + .35 * k));
    m.material.uniforms.uK.value = (style === 'heavy' ? 2.2 : 1.45) * (1 - k);
  });
}
function parryFx(p) {
  const sh = mesh('sph', fx.mat('shell'), p);
  sh.material.uniforms.uCol.value.copy(COL.gold);
  fx.add(sh, .26, k => { sh.scale.setScalar(.35 + 2.3 * easeOut(k)); sh.material.uniforms.uK.value = 3.6 * (1 - k) ** 1.5; });
  burst(18, p, { t: P_SPARK, a: COL.white, ka: 9, b: COL.gold, kb: 3, s0: .04, s1: .09, e: .01, v0: 6, v1: 18, st: .42, l0: .18, l1: .40 });
  flashLight(p, COL.gold, 85, .20);
}
function substitutionFx(p) {
  const q = V3(p.x, Math.max(.9, p.y + .9), p.z);
  burst(22, q, { t: P_SMOKE, a: COL.white, ka: 1.5, b: COL.dust, kb: .7, add: .15, s0: .5, s1: 1.15, e: 2.0, v0: 1.2, v1: 4.5, g: -.6, l0: .45, l1: .95 });
  const isBomb = hasCard('sub_bomb');
  const scultaLog = cloneScultaProp('sub_log', true);
  const log = scultaLog || new THREE.Mesh(
    new THREE.CylinderGeometry(.16, .18, .95, 8),
    new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: .85, metalness: .05, transparent: true, opacity: .95 })
  );
  log.position.copy(q);
  log.rotation.set(rnd(-.4, .4), rnd(TAU), rnd(-.4, .4));
  let vy = 2.6;
  fx.add(log, isBomb ? .52 : .85, (k, dt) => {
    vy -= 14 * dt;
    log.position.y = Math.max(.22, log.position.y + vy * dt);
    log.rotation.x += dt * 4.5;
    log.rotation.z += dt * 3.2;
    const op = isBomb ? 1 : (1 - smooth(.45, 1, k));
    if (scultaLog) {
      log.traverse(c => {
        if (!c.isMesh || !c.material) return;
        c.material.transparent = true; c.material.opacity = op;
        if (isBomb && (c.material.name === 'ofuda_crimson' || c.material.name === 'seal_gold')) {
          c.material.emissiveIntensity = 1.6 + Math.sin(k * 28) * 1.4;
        }
      });
    } else {
      log.material.opacity = op;
    }
  }, () => {
    if (scultaLog) disposeScultaClone(log, true);
    else { log.geometry.dispose(); log.material.dispose(); }
  });
}
const bfWin = { on: false, t: 0, dur: .26, sweetMin: .05, sweetMax: .24, targets: null, pos: null, fwd: null, dmg: 0, knock: 0, lift: 0, stun: 0 };
function hideBfRing() {
  const r = el('bf-ring');
  if (r) { r.classList.remove('on', 'sweet'); r.style.transform = 'scale(2.4)'; }
}
function triggerBlackFlashPayload(targets, leadPos, fwd, baseDmg, knock, lift, stun, inZone) {
  player.ki = Math.min(mods.ki, player.ki + 40);
  player.realm = Math.min(100, player.realm + (realm.on ? 0 : 14 * mods.realm));
  if (hasCard('bf_free_sign')) {
    player.cd = 0;
    player.fcd *= .5;
    player.cardEcho = 1;
    procCard('bf_free_sign');
  }
  player.zoneT = 6.0;
  player.chainWinT = 1.25;
  player.bfStreak = (player.bfStreak || 0) + 1;
  hitStop(.13);
  impactFrame(leadPos, COL.blood, .14);
  shake(.62);
  feel.aberr = Math.max(feel.aberr, .95);
  feel.fov = Math.max(feel.fov, 12);
  feel.lines = Math.max(feel.lines, .95);
  blackFlashFx(leadPos);
  sfx.blackFlash(leadPos);
  hud.announce('黒閃', player.bfStreak > 1 ? `HẮC THIỂM x${player.bfStreak}` : 'HẮC THIỂM', 1.3, '+40 Chú Lực · Zone 120% · Liên Hoàn');
  HU.uEnCol.value.copy(COL.blood);
  after(1.1, () => { if (player.zoneT <= 0) HU.uEnCol.value.copy(SIGNS[player.sign].col); });
  for (const h of targets) {
    if (h.e.dead) continue;
    hurt(h.e, baseDmg * 2.3 * (inZone ? 1.2 : 1), {
      melee: true, blackFlash: true, col: COL.blood, dir: fwd,
      knock: knock * 1.7, lift: Math.max(lift, 3.6), stun: Math.max(stun, .85),
    });
  }
  if (pvp.active) pvp.sendCast('melee', 3, 1, { bf: 1 });
}
function clearBfWin() {
  bfWin.on = false;
  bfWin.targets = null;
  hideBfRing();
}
function resolveBlackFlash(perfect) {
  if (!bfWin.on) return;
  const { targets, pos, fwd, dmg, knock, lift, stun } = bfWin;
  clearBfWin();
  const inZone = player.zoneT > 0;
  if (perfect) {
    triggerBlackFlashPayload(targets, pos, fwd, dmg, knock, lift, stun, inZone);
  } else {
    // Kính Đình Quyền (Divergent Fist): delayed 2nd cursed-energy shockwave
    player.chainWinT = 1.2;
    after(.14, () => {
      if (!player.alive || !playing() || (pvp.active && !pvp.roundLive)) return;
      let hitAny = false;
      for (const h of targets) {
        if (!h.e || h.e.dead || h.e._disposed) continue;
        hitAny = true;
        const c = h.e.center();
        divergentFx(c);
        hurt(h.e, dmg * .80 * (inZone ? 1.2 : 1), {
          melee: true, col: COL.void, dir: fwd,
          knock: knock * .85, lift: 1.4, stun: .55,
        });
      }
      if (hitAny) {
        player.ki = Math.min(mods.ki, player.ki + 12);
        player.realm = Math.min(100, player.realm + (realm.on ? 0 : 4 * mods.realm));
        hitStop(.04);
        shake(.18);
        sfx.meleeHit(pos, 'divergent');
        hud.hint('逕庭拳 · Kính Đình Quyền (+12 Chú Lực · Liên Hoàn)', 1.5);
      }
    });
  }
}
function tryBlackFlashConfirm() {
  if (!bfWin.on) return false;
  const perfect = bfWin.t >= bfWin.sweetMin && bfWin.t <= bfWin.sweetMax;
  resolveBlackFlash(perfect);
  return true;
}
function stepBlackFlashWin(dt) {
  if (!bfWin.on) return;
  bfWin.t += dt;
  const k = clamp(bfWin.t / bfWin.dur);
  const r = el('bf-ring');
  if (r) {
    r.classList.add('on');
    r.classList.toggle('sweet', bfWin.t >= bfWin.sweetMin && bfWin.t <= bfWin.sweetMax);
    r.style.transform = `scale(${(2.45 - 1.50 * k).toFixed(3)})`;
  }
  if (bfWin.t >= bfWin.dur) resolveBlackFlash(false);
}
const MELEE_MOVES = {
  0: { pose: 'slashA', style: 'jab',   cd: .23, dmg: 20, ki: 6,  knock: 3.2, lift: 0,   stun: .10, range: 4.0, roll: -.02,  guardDmg: 14, swing: { dur: .18, ax: -4, ay: -2, az: 0,  bx: 2,  by: -1, bz: -8,  rx: -.04, ry: .10, rz: -.14, brx: .04, bry: -.12, brz: .08 } },
  1: { pose: 'slashB', style: 'hook',  cd: .24, dmg: 24, ki: 7,  knock: 4.4, lift: 0,   stun: .12, range: 4.1, roll:  .025, guardDmg: 18, swing: { dur: .19, ax: 6,  ay: -2, az: 0,  bx: -6, by: -1, bz: -7,  rx: -.03, ry: -.20, rz: .16, brx: .03, bry: .24,  brz: -.14 } },
  2: { pose: 'push',   style: 'palm',  cd: .26, dmg: 28, ki: 8,  knock: 7.5, lift: .8,  stun: .24, range: 4.3, roll:  .01,  guardDmg: 28, swing: { dur: .20, ax: 0,  ay: -3, az: 1,  bx: 0,  by: 0,  bz: -10, rx: -.10, ry: 0,    rz: 0,   brx: .12, bry: 0,    brz: 0 } },
  3: { pose: 'crush',  style: 'heavy', cd: .44, dmg: 44, ki: 10, knock: 12,  lift: 2.6, stun: .45, range: 4.5, roll:  .03,  guardDmg: 55, finisher: true, swing: { dur: .24, ax: 3, ay: -3, az: 2, bx: -2, by: 0, bz: -12, rx: -.12, ry: -.10, rz: .12, brx: .12, bry: .08, brz: -.16 } },
  sideL: { pose: 'slashB', style: 'sideL', cd: .28, dmg: 26, ki: 8, knock: 5.5, lift: 0, stun: .18, range: 4.2, roll: -.035, guardDmg: 20, side: -1, swing: { dur: .20, ax: 6,  ay: -2, az: 0, bx: -7, by: -1, bz: -8, rx: -.04, ry: -.20, rz: .14, brx: .04, bry: .26,  brz: -.15 } },
  sideR: { pose: 'slashA', style: 'sideR', cd: .28, dmg: 26, ki: 8, knock: 5.5, lift: 0, stun: .18, range: 4.2, roll:  .035, guardDmg: 20, side:  1, swing: { dur: .20, ax: -6, ay: -2, az: 0, bx: 7,  by: -1, bz: -8, rx: -.04, ry: .20,  rz: -.14, brx: .04, bry: -.26, brz: .15 } },
  upper: { pose: 'raise',  style: 'upper', cd: .36, dmg: 32, ki: 9, knock: 5.5, lift: 7.4, stun: .45, range: 4.3, roll: -.015, guardDmg: 34, launcher: true, swing: { dur: .22, ax: 1, ay: -7, az: 0, bx: 0, by: 5, bz: -8, rx: -.25, ry: -.05, rz: .06, brx: .30, bry: .04, brz: -.05 } },
  air0:  { pose: 'slashA', style: 'jab',   cd: .20, dmg: 24, ki: 7, knock: 2.0, lift: 3.0, stun: .22, range: 4.4, roll: -.025, guardDmg: 16, air: true, swing: { dur: .17, ax: -5, ay: -1, az: 0, bx: 3, by: 1, bz: -8, rx: -.05, ry: .14, rz: -.16, brx: .06, bry: -.16, brz: .10 } },
  air1:  { pose: 'slashB', style: 'hook',  cd: .22, dmg: 28, ki: 8, knock: 2.6, lift: 3.2, stun: .24, range: 4.5, roll:  .03,  guardDmg: 20, air: true, swing: { dur: .18, ax: 6, ay: -1, az: 0, bx: -6, by: 1, bz: -8, rx: -.05, ry: -.22, rz: .18, brx: .05, bry: .26, brz: -.14 } },
  slam:  { pose: 'earthSlam', style: 'slam',  cd: .42, dmg: 48, ki: 12, knock: 5.5, lift: 0,   stun: .75, range: 4.8, roll:  .035, guardDmg: 60, finisher: true, slam: true, swing: { dur: .24, ax: 0, ay: 6, az: 0, bx: 0, by: -8, bz: -10, rx: .22, ry: 0, rz: 0, brx: -.42, bry: 0, brz: 0 } },
};
function doMelee() {
  if (bfWin.on) { tryBlackFlashConfirm(); return; }
  const inZone = player.zoneT > 0;
  const inAir = !player.wall?.on && player.y > getFloorY(player.pos, player.y) + .55;
  let moveKey;
  if (inAir) {
    if (inp.vz < -.45 || player.airStep >= 2) {
      moveKey = 'slam';
      player.airStep = 0;
    } else {
      moveKey = player.airStep === 0 ? 'air0' : 'air1';
      player.airStep++;
    }
  } else {
    moveKey = player.meleeStep % 4;
    if (inp.vz < -.45) {
      moveKey = 'upper';
      player.meleeStep = 0;
    } else if (Math.abs(inp.vx) > .5 && Math.abs(inp.vz) < .45) {
      moveKey = inp.vx < 0 ? 'sideL' : 'sideR';
      player.meleeStep = (player.meleeStep + 1) % 4;
    } else {
      player.meleeStep = (moveKey + 1) % 4;
    }
  }
  const M = MELEE_MOVES[moveKey];
  player.cd = M.cd * (inZone ? .82 : 1);
  player.meleeResetT = 1.2;
  hands.go(M.pose, M.finisher ? .09 : .07, 1);
  hands.swing(M.swing);
  hands.kick = M.finisher ? .85 : .45;
  hands.energy = inZone ? 2.1 : 1.35;
  feel.roll = M.roll;
  feel.fov = Math.max(feel.fov, M.finisher ? 3.5 : M.launcher ? 2.5 : 1.4);
  sfx.punch(M.air ? 'air' : M.style);

  const fwd = V3(FW.x, 0, FW.z).normalize();
  meleeSlashFx(camera.position, FW, M.style);

  // Directional sidestep impulse for A/D hooks
  if (M.side && player.rooted <= 0) {
    player.imp.x += RT.x * M.side * 9.5;
    player.imp.z += RT.z * M.side * 9.5;
    player.inv = Math.max(player.inv, .14);
  }

  // Mini-lunge toward closest forward target only when beyond comfortable fighting spacing
  const o = camera.position;
  let lungeTarget = null, bestD = 7.6;
  for (const e of yok) {
    if (e.dead || (e.isPvp && e.isAlly)) continue;
    const c = e.center(_p);
    const dx = c.x - o.x, dy = c.y - o.y, dz = c.z - o.z;
    const d = Math.hypot(dx, dy, dz);
    if (d < bestD && d > 2.9 + (e.r || .5)) {
      const dot = (dx * FW.x + dy * FW.y + dz * FW.z) / d;
      if (dot > .56) { bestD = d; lungeTarget = e; }
    }
  }
  if (lungeTarget && player.rooted <= 0) {
    const dx = lungeTarget.pos.x - player.pos.x, dz = lungeTarget.pos.z - player.pos.z;
    const L = Math.hypot(dx, dz) || 1;
    const sp = M.finisher ? 9.5 : M.launcher ? 7.5 : 6.8;
    player.imp.x += (dx / L) * sp;
    player.imp.z += (dz / L) * sp;
  }

  // Hit detection in forward cone
  const hits = [];
  for (const e of yok) {
    if (e.dead || (e.isPvp && e.isAlly)) continue;
    const c = e.center(_p);
    const dx = c.x - o.x, dy = c.y - o.y, dz = c.z - o.z;
    const d = Math.hypot(dx, dy, dz);
    const maxR = M.range + (e.r || .55);
    if (d > maxR) continue;
    const dot = d > .01 ? (dx * FW.x + dy * FW.y + dz * FW.z) / d : 1;
    if (dot > .40 || d < 2.2) hits.push({ e, d, p: c.clone() });
  }
  if (earthWalls.length) {
    for (const ew of earthWalls) {
      if (!ew.mine || ew.isGate) continue;
      const dx = ew.p.x - o.x, dz = ew.p.z - o.z, d = Math.hypot(dx, dz);
      if (d < 4.9 && (d < 2.4 || (dx * FW.x + dz * FW.z) / d > .30)) {
        shatterEarthWall(ew, FW.clone());
        return;
      }
    }
  }
  if (hasCard('pyre_volley')) {
    for (const s of shots) {
      if (!s.volley || s.kicked) continue;
      const dx = s.p.x - o.x, dy = s.p.y - o.y, dz = s.p.z - o.z, d = Math.hypot(dx, dy, dz);
      if (d < 4.4 && (d < 2.2 || (dx * FW.x + dy * FW.y + dz * FW.z) / d > .25)) {
        s.kicked = true; s.bigVolley = true; s.life = 2.0; s.v.copy(FW).multiplyScalar(62);
        procCard('pyre_volley'); hitStop(.04); shake(.22); sfx.fire(s.p);
        burst(16, s.p, { t: P_SPARK, a: COL.hot, ka: 9, b: COL.fire, kb: 2, s0: .04, s1: .09, e: .01, v0: 5, v1: 16, st: .4, l0: .18, l1: .4 });
        hud.hint('砲 · SÚT HỎA CẦU ĐẠI BÁC!', 1.2);
        break;
      }
    }
  }
  hits.sort((a, b) => a.d - b.d);
  const targets = hits.slice(0, 3);
  let didBF = false;
  if (targets.length) {
    const leadPos = targets[0].p;
    if (M.air) {
      player.airHangT = .68;
      player.vy = Math.max(player.vy, 1.6);
      for (const h of targets) {
        if (!h.e.isPvp || (h.e.isBot && pvp.isHost)) { h.e.vy = Math.max(h.e.vy || 0, 2.8); h.e.air = true; }
      }
    }
    if (M.slam) {
      player.airHangT = 0;
      player.vy = Math.min(player.vy, -11);
      player.chainWinT = 1.35;
      for (const h of targets) {
        if (!h.e.isPvp || (h.e.isBot && pvp.isHost)) { h.e.vy = -18; h.e.air = true; h.e.slammed = true; }
      }
      if (hasCard('slam_frost')) {
        procCard('slam_frost');
        const fp = V3(leadPos.x, 0, leadPos.z);
        for (let i = 0; i < 6; i++) { const a = i * TAU / 6; iceBurst(V3(fp.x + Math.cos(a) * 2.6, 0, fp.z + Math.sin(a) * 2.6), 3, .45, 1.1, 1.9, 2.2, 0); }
        blast(V3(fp.x, .8, fp.z), 5.5, 28, { sign: 2, freeze: 1.8, slow: 2.0, col: COL.ice });
        sfx.ice(fp);
      }
      hud.hint('墜 · ĐẬP GIÁNG! (Bấm nhịp Hắc Thiểm!)', 1.5);
    }
    if (M.finisher) {
      // Finisher / Meteor Slam Nhịp 1 + opens 0.26s Active Black Flash Timing Ring!
      hitStop(M.slam ? .05 : .03);
      shake(M.slam ? .26 : .14);
      sfx.meleeHit(leadPos, M.slam ? 'slam' : 'heavy');
      burst(M.slam ? 14 : 8, leadPos, { t: P_SPARK, a: COL.white, ka: 7, b: COL.gold, kb: 2, s0: .03, s1: .08, e: .01, v0: 4, v1: 12, st: .35, l0: .14, l1: .28 });
      for (const h of targets) {
        hurt(h.e, M.dmg * .55 * (inZone ? 1.2 : 1), {
          melee: true, quiet: true, slam: !!M.slam, col: M.slam ? COL.gold : COL.white, dir: fwd, knock: M.knock * .35, lift: 0, stun: M.slam ? .6 : .28, guardDmg: M.guardDmg,
        });
      }
      Object.assign(bfWin, { on: true, t: 0, targets, pos: leadPos.clone(), fwd: fwd.clone(), dmg: M.dmg, knock: M.knock, lift: M.slam ? 0 : M.lift, stun: M.stun });
      if (pvp.active) { pvp.sendCast('melee', M.slam ? 4 : 3, 1, { bf: 0, slam: M.slam ? 1 : 0 }); pvp.flushFast(); }
      return;
    }

    // Normal hits + Launcher + Sidestep + Air strikes: small spontaneous Black Flash chance (8%, 16% in Zone)
    const spontRate = Math.min(.40, (inZone ? .16 : .08) + (mods.blackFlash > 0 ? .05 * mods.blackFlash : 0));
    didBF = Math.random() < spontRate;
    if (didBF) {
      triggerBlackFlashPayload(targets, leadPos, fwd, M.dmg, M.knock, M.lift, M.stun, inZone);
      return;
    }

    player.ki = Math.min(mods.ki, player.ki + M.ki);
    player.realm = Math.min(100, player.realm + (realm.on ? 0 : 2.8 * mods.realm));
    if (M.launcher) {
      player.chainWinT = 1.25;
      hud.hint('昇 · Hất Tung (Space: Không Chiến · hoặc Xả Nhẫn Thuật +25%)', 1.6);
    }
    hitStop(M.launcher ? .04 : .02);
    shake(M.launcher ? .14 : .06);
    sfx.meleeHit(leadPos, M.launcher ? 'upper' : M.air ? 'air' : M.style);
    burst(M.launcher ? 10 : 5, leadPos, { t: P_SPARK, a: COL.white, ka: 6, b: COL.gold, kb: 2, s0: .03, s1: .07, e: .01, v0: 3, v1: 10, st: .35, l0: .14, l1: .28 });
    for (const h of targets) {
      hurt(h.e, M.dmg * (inZone ? 1.2 : 1), {
        melee: true, quiet: true, col: COL.white, dir: fwd, knock: M.knock, lift: M.lift, stun: M.stun, guardDmg: M.guardDmg,
      });
    }
  }
  if (pvp.active) { pvp.sendCast('melee', typeof moveKey === 'number' ? moveKey : 2, 1, { bf: didBF ? 1 : 0 }); pvp.flushFast(); }
}
function dash() {
  if (!playing() || !player.alive || player.dash < 1 || player.dashT > 0 || shinraCine.on || isOppVoidLocked() || (player.timeStoppedT || 0) > 0 || (player.frozeT || 0) > 0) return;
  // Thế Thân / Thuấn Bộ sau lưng (Shift reaction on hit or during close enemy strike)
  if (player.subCd <= 0) {
    let subTarget = (player.subWinT > 0 && player.lastAttacker && !player.lastAttacker.dead) ? player.lastAttacker : null;
    if (!subTarget) {
      let bestD = 5.4;
      for (const e of yok) {
        if (e.dead || (e.isPvp && e.isAlly)) continue;
        if (e.st === 'strike' || (e.st === 'wind' && e.t > (e.windT || .5) * .45)) {
          const d = e.pos.distanceTo(player.pos);
          if (d < bestD) { bestD = d; subTarget = e; }
        }
      }
    }
    if (subTarget) {
      const oldPos = player.pos.clone();
      player.dash--;
      player.subCd = 6.0;
      player.subWinT = 0;
      player.lastAttacker = null;
      player.stunT = 0;
      player.rooted = 0;
      player.guardOn = false;
      player.dashT = .10;
      player.inv = Math.max(player.inv, .55);
      player.cd = 0;
      player.chainWinT = 1.25;
      if (mods.dashDr > 0) player.dashDrT = 2.0;
      substitutionFx(oldPos);
      if (hasCard('sub_bomb')) {
        const bp = V3(oldPos.x, .9, oldPos.z);
        after(.45, () => {
          procCard('sub_bomb');
          fireBlast(bp, 4.5);
          blast(bp, 4.5, 36, { knock: 13, lift: 3.5, stun: .5, col: COL.fire });
          shake(.24);
        });
      }
      if (player.wall?.on) detachWall(.22);
      const ay = subTarget.yaw != null ? subTarget.yaw : Math.atan2(player.pos.x - subTarget.pos.x, player.pos.z - subTarget.pos.z);
      const ax = Math.sin(ay), az = Math.cos(ay);
      const dest = V3(subTarget.pos.x - ax * 2.7, 0, subTarget.pos.z - az * 2.7);
      const destY = Math.max(getFloorY(dest, subTarget.y || 0), subTarget.y || 0);
      clampArena(dest); resolveColliders(dest, .42, destY);
      player.pos.x = dest.x; player.pos.z = dest.z; player.y = Math.max(getFloorY(dest, destY), destY); player.vy = 0; player.airHangT = 0;
      const toX = subTarget.pos.x - player.pos.x, toZ = subTarget.pos.z - player.pos.z;
      const tL = Math.hypot(toX, toZ) || 1;
      player.yaw = Math.atan2(-toX / tL, -toZ / tL);
      player.dd = V3(toX / tL, 0, toZ / tL);
      feel.fov = Math.max(feel.fov, 9); feel.lines = Math.max(feel.lines, .7); feel.blur = .4;
      sfx.dash(); sfx.whoosh(oldPos);
      hud.hint('替 · THẾ THÂN! (Sau lưng địch · Hồi 6s)', 1.5);
      if (pvp.active) { pvp.sendCast('sub', 0, 1, { old: [+oldPos.x.toFixed(2), +oldPos.z.toFixed(2)] }); pvp.flushFast(); }
      return;
    }
  }
  if (player.rooted > 0 || (player.stunT || 0) > 0) return;
  // Thuấn Bộ Truy Kích (W + Shift within 1.25s after Ninjutsu hit)
  const ct = player.chaseTarget;
  if (inp.vz > .2 && player.chaseT > 0 && ct && !ct.dead) {
    const dx = ct.pos.x - player.pos.x, dz = ct.pos.z - player.pos.z, dist = Math.hypot(dx, dz);
    const boltBoost = hasCard('bolt_chase') && (ct._boltMark || 0) > G.uReal.value;
    if (dist > 2.3 && dist < (boltBoost ? 46 : 28)) {
      player.dash--;
      player.dashT = .14;
      player.inv = Math.max(player.inv, .36);
      player.cd = 0;
      player.chaseT = 0;
      player.chaseTarget = null;
      if (mods.dashDr > 0) player.dashDrT = 2.0;
      const startP = V3(player.pos.x, 1.0, player.pos.z);
      burst(14, startP, { t: P_SMOKE, a: COL.white, ka: 1.4, b: COL.dust, kb: .6, add: .2, s0: .35, s1: .75, e: 1.4, v0: 1, v1: 4, l0: .3, l1: .6 });
      if (player.wall?.on) detachWall(.22);
      const nx = dx / dist, nz = dz / dist;
      const stopDist = 2.8 + (ct.r || .5);
      const dest = V3(ct.pos.x - nx * stopDist, 0, ct.pos.z - nz * stopDist);
      const destY = Math.max(getFloorY(dest, ct.y || 0), ct.y || 0);
      clampArena(dest); resolveColliders(dest, .42, destY);
      player.pos.x = dest.x; player.pos.z = dest.z;
      player.y = Math.max(getFloorY(dest, destY), destY); player.vy = 0;
      player.yaw = Math.atan2(-nx, -nz);
      player.dd = V3(nx, 0, nz);
      feel.fov = Math.max(feel.fov, 8); feel.lines = Math.max(feel.lines, .6); feel.blur = .35;
      sfx.dash();
      burst(8, V3(player.pos.x, 1.0, player.pos.z), { t: P_SPARK, a: COL.white, ka: 6, b: COL.bolt, kb: 2, s0: .03, s1: .07, e: .01, v0: 3, v1: 9, st: .35, l0: .14, l1: .28 });
      if (boltBoost) {
        ct._boltMark = 0; procCard('bolt_chase');
        bolts.add(startP, ct.center(), { w: .14, life: .24, k: 3.6, forks: 2 });
        hurt(ct, 18, { sign: 1, stun: .32, col: COL.bolt, knock: 2 });
        sfx.zap();
      }
      hud.hint(boltBoost ? '閃 · LÔI TỐC TRUY KÍCH!' : '瞬 · Thuấn Bộ Truy Kích', 1.2);
      if (pvp.active) pvp.flushFast();
      return;
    }
  }
  const wasWall = !!player.wall?.on;
  const wnx = player.wall?.nx || 0, wnz = player.wall?.nz || 0;
  const wallDashUp = wasWall && (FW.y > .12 || (inp.vz > .2 && (FWf().x * -wnx + FWf().z * -wnz) > .15));
  if (wasWall) {
    spawnWallChakraFx(player.pos, player.y, wnx, wnz, true);
    detachWall(wallDashUp ? .14 : .24);
  }
  player.dash--; player.dashT = .20; player.inv = Math.max(player.inv, .32); if (mods.dashDr > 0) player.dashDrT = 2.0; let x = RT.x * inp.vx + FWf().x * inp.vz, z = RT.z * inp.vx + FWf().z * inp.vz; if (Math.hypot(x, z) < .2) { x = FWf().x; z = FWf().z; }
  if (wasWall) {
    if (wallDashUp) {
      x = FWf().x * .35 - wnx * .30; z = FWf().z * .35 - wnz * .30;
      player.vy = clamp(FW.y * 16 + 8.0, 5.5, 14.5);
    } else {
      if (x * wnx + z * wnz < .25) { x += wnx * .85; z += wnz * .85; }
      player.vy = clamp(FW.y * 14 + 3.5, -3, 10.5);
    }
  }
  const l = Math.hypot(x, z) || 1; player.dd = V3(x / l, 0, z / l); feel.fov = Math.max(feel.fov, 11); feel.lines = Math.max(feel.lines, .55); feel.blur = .5; sfx.dash(); if (pvp.active) pvp.flushFast(); burst(8, V3(player.pos.x, player.y + .25, player.pos.z), { t: P_SMOKE, a: COL.dust, ka: 1, b: COL.dust, kb: .5, add: 0, s0: .4, s1: .8, e: 1.6, v0: .5, v1: 2.5, l0: .4, l1: .8, flat: .2 });
  if (hasCard('vow_phantom')) {
    const slashed = new Set();
    const doPhantomSlash = () => {
      if (!player.alive) return;
      for (const e of near(V3(player.pos.x, 1.0, player.pos.z), 2.8)) {
        if (slashed.has(e) || (e.isPvp && e.isAlly)) continue;
        slashed.add(e); procCard('vow_phantom');
        hurt(e, 20, { sign: 5, stun: .25, knock: 4, col: COL.wind });
        player.chainWinT = Math.max(player.chainWinT, 1.35);
      }
    };
    after(.07, doPhantomSlash); after(.15, doPhantomSlash);
  }
}
function jump() {
  if (!playing() || !player.alive || shinraCine.on || isOppVoidLocked() || (player.timeStoppedT || 0) > 0 || (player.frozeT || 0) > 0 || (player.stunT || 0) > 0) return;
  // Wall-Jump (Bật Tường Ninja)
  if (player.wall?.on) {
    const nx = player.wall.nx, nz = player.wall.nz;
    detachWall(.28);
    const f = FWf();
    const fwdBoost = inp.vz > .1 ? 5.5 : 0;
    spawnWallChakraFx(player.pos, player.y, nx, nz, true);
    player.vy = 9.4;
    player.imp.x += nx * 11.5 + f.x * fwdBoost;
    player.imp.z += nz * 11.5 + f.z * fwdBoost;
    player.pos.x += nx * .25; player.pos.z += nz * .25;
    player.airHangT = 0;
    feel.fov = Math.max(feel.fov, 6.5);
    sfx.jump();
    return;
  }
  // Thuấn Bộ Không Trung (Air Chase) when an enemy is launched airborne!
  let airTarget = null, bestD = 14;
  for (const e of yok) {
    if (e.dead || (e.isPvp && e.isAlly)) continue;
    if (!e.air && (e.y || 0) < .75) continue;
    const d = Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z);
    if (d < bestD && (Math.abs(player.y - (e.y || 0)) > .45 || d > 3.5)) { bestD = d; airTarget = e; }
  }
  if (airTarget && player.airHangT <= .1) {
    const dx = airTarget.pos.x - player.pos.x, dz = airTarget.pos.z - player.pos.z;
    const dist = Math.hypot(dx, dz) || 1;
    const nx = dx / dist, nz = dz / dist;
    const stopD = 2.7 + (airTarget.r || .5);
    const dest = V3(airTarget.pos.x - nx * stopD, 0, airTarget.pos.z - nz * stopD);
    const destY = Math.max(1.25, (airTarget.y || 1.2) + .15);
    clampArena(dest); resolveColliders(dest, .42, destY);
    burst(10, V3(player.pos.x, player.y + .9, player.pos.z), { t: P_SMOKE, a: COL.white, ka: 1.3, b: COL.dust, kb: .6, add: .15, s0: .35, s1: .75, e: 1.4, v0: 1, v1: 4, l0: .25, l1: .55 });
    player.pos.x = dest.x; player.pos.z = dest.z;
    player.y = Math.max(getFloorY(dest, destY), destY);
    player.vy = 1.8;
    player.airHangT = .75;
    player.airStep = 0;
    player.cd = 0;
    player.inv = Math.max(player.inv, .24);
    player.yaw = Math.atan2(-nx, -nz);
    if (!airTarget.isPvp || (airTarget.isBot && pvp.isHost)) { airTarget.vy = Math.max(airTarget.vy || 0, 2.2); airTarget.air = true; }
    feel.fov = Math.max(feel.fov, 7); feel.lines = Math.max(feel.lines, .5);
    sfx.dash();
    hud.hint('空 · Thuấn Bộ Không Trung (Đấm liên hoàn · S+Đấm: Đập Giáng)', 1.6);
    if (pvp.active) { pvp.sendCast('airchase', 0, 1); pvp.flushFast(); }
    return;
  }
  const floorY = getFloorY(player.pos, player.y);
  if (player.y <= floorY + .05) { player.vy = 6.8; player.y = floorY + .06; sfx.jump(); }
}
const _ff = V3(), FWf = () => _ff.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
function lockPointer(fromMouse = false) {
  if ((isTouch && !fromMouse) || document.pointerLockElement === canvas) return;
  if (performance.now() - (inp.unlockAt || 0) < 160) return;
  const fallback = err => {
    if (err && (err.name === 'NotSupportedError' || err.name === 'TypeError')) {
      try { const r = canvas.requestPointerLock?.(); r?.catch?.(() => {}); } catch {}
    }
    syncLockHint();
  };
  try {
    const r = canvas.requestPointerLock?.({ unadjustedMovement: true });
    if (r && typeof r.catch === 'function') r.catch(fallback);
  } catch (err) { fallback(err); }
}
function bindInput() {
  // number keys: read the physical key, the typed character and the legacy code, so any layout or input method works
  const digit = e => { let m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code || ''); if (m) return +m[1]; const c = (e.key || '').normalize('NFKC'); if (/^[1-9]$/.test(c)) return +c; const q = e.keyCode; return q > 48 && q < 58 ? q - 48 : q > 96 && q < 106 ? q - 96 : 0; };
  addEventListener('keydown', e => { if (sfx.started) sfx.resume();
    const ae = document.activeElement;
    const typingInput = pvp.chatOpen || (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA'));
    if (typingInput) return;
    const k = e.code;
    if (playing()) {
      // Prevent accidental browser popups (Ctrl+S/D/F/E/A/R, Alt menu, F1/F6/F10, ContextMenu) during WASD+Mouse combos
      if (k === 'AltLeft' || k === 'AltRight' || k === 'F1' || k === 'F6' || k === 'F10' || k === 'ContextMenu') { e.preventDefault(); return; }
      if ((e.ctrlKey || e.altKey) && (/^(?:Key[WASDEFRQCXZV]|Digit[1-8]|Space|Tab)$/.test(k))) { e.preventDefault(); }
    }
    const num = e.ctrlKey || e.metaKey || e.altKey ? 0 : digit(e);
    if (num) {
      if (pvp.active && pvp.pendingReplace && num <= MAX_BUILD_SLOTS) { pvp.confirmReplace(num - 1); return; }
      if (game.mode === 'fortune') {
        if (fortuneReplaceCard && num <= MAX_BUILD_SLOTS) { confirmFortuneReplace(num - 1); return; }
        if (!fortuneReplaceCard) el('slip-' + (num - 1))?.click();
      } else if (num <= SIGNS.length) {
        if (game.mode === 'title') previewSign(num - 1);
        else chooseSign(num - 1);
      }
    }
    if (e.repeat) return;
    if (k === 'Escape' && pvp.active && pvp.pendingReplace) { pvp.cancelReplace(); return; }
    if (k === 'Escape' && game.mode === 'fortune' && fortuneReplaceCard) { cancelFortuneReplace(); return; }
    if (k === 'F3') { e.preventDefault(); opts.showPerf = !opts.showPerf; document.querySelectorAll('[data-opt="showPerf"]').forEach(o => o.checked = opts.showPerf); applyOpts(); saveOpts(); return; }
    if (k === 'Enter' && pvp.active && game.mode === 'play') { e.preventDefault(); pvp.openChat(); return; }
    if (k === 'Tab' && playing()) { e.preventDefault(); toggleSoftLock(); return; }
    inp.keys[k] = 1; if (pvp.active && pvp.activeDraft && (k === 'KeyZ' || k === 'KeyX' || k === 'KeyC')) { pvp.pickDraft(k === 'KeyZ' ? 0 : k === 'KeyX' ? 1 : 2); return; } if (pvp.active && pvp.clash.on && (k === 'Space' || k === 'KeyQ')) { pvp.tapClash(); e.preventDefault(); return; } if (k === 'Space') { jump(); if (playing()) e.preventDefault(); } if (k.startsWith('Shift')) dash(); if (k === 'KeyF') { inp.guard = true; if (playing() && player.alive && player.guardBreakT <= 0 && player.guard > 5 && !charge.on && !fcharge.on) { if (player.parryCd <= 0) { player.parryWinT = hasCard('vow_parry') ? .44 : .22; player.parryCd = .48; } hands.go('guardX', .06, 1); hands.kick = .22; sfx.guardRaise(); } } if (k === 'KeyV') { if (bfWin.on) tryBlackFlashConfirm(); else inp.melee = true; } if (k === 'KeyQ') castIf(); if (k === 'KeyR') cycleDomain(); if (k === 'KeyE') { if (player.chainWinT > 0) { player.cd = 0; player.chainDmgT = 1.6; player.chainWinT = 0; } inp.fuse = true; startFuse(); } if (k === 'KeyP' || (k === 'Escape' && !pvp.active)) { e.preventDefault(); if (playing()) pause(); else if (game.mode === 'pause' && performance.now() - (inp.pauseAt || 0) > 180) resume(); } if (k === 'KeyM') setSound(!opts.sound); });
  addEventListener('keyup', e => { inp.keys[e.code] = 0; if (e.code === 'KeyF') inp.guard = false; if (e.code === 'KeyV') inp.melee = false; if (e.code === 'KeyE') { inp.fuse = false; releaseFuse(); } });
  const touchResets = [];
  const resetAllInput = () => { inp.keys = {}; inp.fire = false; inp.fuse = false; inp.melee = false; inp.guard = false; inp.mx = inp.my = 0; player.guardOn = false; cancelFcharge(); for (const fn of touchResets) fn(); };
  addEventListener('pointerdown', e => {
    if (sfx.started) sfx.resume();
    if (!document.hasFocus()) window.focus();
    // Allow hybrid 2-in-1 touchscreen laptops to switch cleanly between mouse and touch HUD
    if (e.pointerType === 'mouse' && document.body.classList.contains('touch')) {
      document.body.classList.replace('touch', 'mouse');
      syncLockHint();
    } else if (e.pointerType === 'touch' && document.body.classList.contains('mouse')) {
      document.body.classList.replace('mouse', 'touch');
      syncLockHint();
    }
  }, true);
  addEventListener('blur', () => { resetAllInput(); if (playing() && !DEV?.manual && !pvp.active) pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { resetAllInput(); if (playing() && !pvp.active) pause(); sfx.suspend(); } else if (game.mode !== 'load') sfx.resume(); });
  document.addEventListener('pointerlockchange', () => {
    const was = inp.locked;
    inp.locked = document.pointerLockElement === canvas;
    inp.free = false;
    inp.lx = inp.ly = inp.ex = 0;
    if (inp.locked) {
      inp.skip = 2;
    } else if (was) {
      inp.unlockAt = performance.now();
      if (playing() && !pvp.active) pause();
    }
    syncLockHint();
  });
  document.addEventListener('pointerlockerror', () => { inp.free = false; inp.lx = inp.ly = inp.ex = 0; syncLockHint(); });
  // Bind mouse listeners unconditionally so hybrid touchscreen laptops (2-in-1s) can use mouse + keyboard normally
  addEventListener('mousemove', e => {
    if (!playing() || pvp.chatOpen || !inp.locked) return;
    if (inp.skip > 0) { inp.skip--; return; }
    const dx = e.movementX, dy = e.movementY;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    inp.lx += clamp(dx, -220, 220) * .0021; inp.ly += clamp(dy, -220, 220) * .0021;
  });
  canvas.addEventListener('mousedown', e => {
    if (!playing()) return;
    if (pvp.chatOpen) pvp.closeChat(true);
    if (!inp.locked) { e.preventDefault(); focusGame(); lockPointer(true); return; }
    if (e.button === 3 || e.button === 4) { e.preventDefault(); return; }
    if (e.button === 1) { e.preventDefault(); toggleSoftLock(); return; }
    if (pvp.active && pvp.clash.on && e.button === 0) { pvp.tapClash(); return; }
    if ((e.button === 0 || e.button === 2) && bfWin.on) { tryBlackFlashConfirm(); return; }
    if (e.button === 0) inp.fire = true;
    if (e.button === 2) inp.melee = true;
  });
  addEventListener('mouseup', e => { if (e.button === 0) inp.fire = false; if (e.button === 2) inp.melee = false; }); addEventListener('auxclick', e => { if ((e.button === 1 || e.button === 3 || e.button === 4) && playing()) e.preventDefault(); }); addEventListener('contextmenu', e => { const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return; e.preventDefault(); });
  addEventListener('wheel', e => {
    if (!playing() || pvp.chatOpen) return;
    const n = performance.now(), raw = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * 120 : e.deltaY;
    if (!Number.isFinite(raw) || Math.abs(raw) < 4) return;
    if (n - (inp.wt || 0) < 130) { inp.wd = 0; return; }
    if (n - (inp.wLast || 0) > 180 || Math.sign(raw) !== Math.sign(inp.wd || 0)) inp.wd = 0;
    inp.wLast = n;
    inp.wd = (inp.wd || 0) + raw;
    if (Math.abs(inp.wd) < 42) return;
    const dir = inp.wd > 0 ? 1 : -1;
    inp.wd = 0; inp.wt = n;
    let next = (player.sign + dir + SIGNS.length) % SIGNS.length;
    if (pvp.active) { for (let step = 0; step < SIGNS.length; step++) { if (pvp.unlocked.has(next)) break; next = (next + dir + SIGNS.length) % SIGNS.length; } }
    chooseSign(next);
  }, { passive: true });
  // touch: left half walks, right half looks
  const pad = el('pad'), nub = el('nub'); let mv = null, lk = null;
  const area = el('touch');
  touchResets.push(() => { mv = null; lk = null; inp.mx = inp.my = 0; nub.style.transform = ''; pad.classList.remove('on'); });
  area.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') return; e.preventDefault(); if (e.clientX < innerWidth * .45 && !mv) { mv = { id: e.pointerId, x: e.clientX, y: e.clientY }; pad.style.left = e.clientX + 'px'; pad.style.top = e.clientY + 'px'; pad.classList.add('on'); } else if (!lk) lk = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { area.setPointerCapture(e.pointerId); } catch {} });
  const look = (e, L) => { const dx = e.clientX - L.x, dy = e.clientY - L.y; L.x = e.clientX; L.y = e.clientY; const a = 1 + Math.min(1.1, Math.hypot(dx, dy) * .045); inp.lx += dx * .0052 * a; inp.ly += dy * .0044 * a; };
  area.addEventListener('pointermove', e => { if (mv && e.pointerId === mv.id) { let x = e.clientX - mv.x, y = e.clientY - mv.y; const l = Math.hypot(x, y), m = 52; if (l > m) { x *= m / l; y *= m / l; } nub.style.transform = `translate(${x}px,${y}px)`; inp.mx = x / m; inp.my = -y / m; } else if (lk && e.pointerId === lk.id) look(e, lk); });
  const up = e => { if (mv && e.pointerId === mv.id) { mv = null; inp.mx = inp.my = 0; nub.style.transform = ''; pad.classList.remove('on'); } if (lk && e.pointerId === lk.id) lk = null; }; area.addEventListener('pointerup', up); area.addEventListener('pointercancel', up); area.addEventListener('lostpointercapture', up);
  // the cast button also steers, so one thumb can aim while casting
  const press = (id, dn, upf) => {
    const b = el(id); let L = null;
    const rel = () => { if (!L) return; L = null; b.classList.remove('dn'); upf?.(); };
    touchResets.push(rel);
    b.addEventListener('pointerdown', e => { e.preventDefault(); if (L) return; L = { id: e.pointerId, x: e.clientX, y: e.clientY }; b.classList.add('dn'); try { b.setPointerCapture(e.pointerId); } catch {} dn(); });
    b.addEventListener('pointermove', e => { if (L && L.id === e.pointerId) look(e, L); });
    const u = e => { if (!L || (e && e.pointerId !== L.id)) return; rel(); };
    b.addEventListener('pointerup', u); b.addEventListener('pointercancel', u); b.addEventListener('lostpointercapture', u);
    b.addEventListener('contextmenu', e => e.preventDefault());
  };
  press('cast', () => inp.fire = true, () => inp.fire = false); press('fuse', () => { inp.fuse = true; startFuse(); }, () => { inp.fuse = false; releaseFuse(); }); press('dash', dash); press('jump', jump); press('realm', castIf); el('signs').addEventListener('pointerdown', e => { const b = e.target.closest('.sign'); if (b) { e.preventDefault(); chooseSign(+b.dataset.i); } }); el('signs').addEventListener('click', e => { const b = e.target.closest('.sign'); if (b && e.detail === 0) chooseSign(+b.dataset.i); });
  let _glReloadT = 0;
  const _safeGlReload = reason => {
    try {
      const prev = Number(sessionStorage.getItem('ketsuin.glReloadAt') || 0);
      if (Date.now() - prev < 15000) {
        console.error('[WebGL context reload suppressed]', reason);
        hud.hint('WebGL bị mất kết nối liên tục — vui lòng tải lại trang hoặc kiểm tra driver GPU.', 10);
        return;
      }
      sessionStorage.setItem('ketsuin.glReloadAt', String(Date.now()));
    } catch {}
    location.reload();
  };
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault(); _glLost = true;
    if (playing() && !pvp.active) pause();
    clearTimeout(_glReloadT);
    _glReloadT = setTimeout(() => { if (_glLost) _safeGlReload('lost-timeout'); }, 4000);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(_glReloadT);
    // Procedural render-target textures (noise/atlas/bakeSet/PMREM) are lost with the GL context; reload cleanly to rebuild them
    _safeGlReload('context-restored');
  });
  document.addEventListener('gesturestart', e => e.preventDefault());
  let _resT = 0;
  addEventListener('resize', () => { clearTimeout(_resT); _resT = setTimeout(() => resize(), 120); });
  el('play').onclick = begin; el('pvpbtn').onclick = () => pvp.openLobby(); el('cont').onclick = continueRun; el('over-load').onclick = continueRun; el('savebtn').onclick = () => { if (saveRun(game.wave, true)) { sfx.ui(); el('savemsg').textContent = `Saved · Wave ${game.wave}`; } else { el('savemsg').textContent = 'Cannot save right now'; } }; el('resume').onclick = resume; el('pausebtn').onclick = pause; el('quit').onclick = toTitle; el('again').onclick = begin; el('go-title').onclick = toTitle; el('endless').onclick = () => { game.endless = true; show(null); game.mode = 'play'; lockPointer(); after(.6, fortunes); };
  const syncOptVal = k => { const v = document.querySelector(`[data-val="${k}"]`); if (v) v.textContent = k === 'fov' ? `${Math.round(opts[k] ?? 88)}°` : Math.round((opts[k] ?? 0) * 100) + '%'; };
  for (const b of document.querySelectorAll('[data-opt]')) { const k = b.dataset.opt; const draw = () => { if (b.type === 'range' || b.tagName === 'SELECT') b.value = opts[k]; else b.checked = opts[k]; syncOptVal(k); }; draw(); const ev = b.tagName === 'SELECT' ? 'change' : 'input'; b.addEventListener(ev, () => { opts[k] = b.type === 'range' ? +b.value : b.tagName === 'SELECT' ? b.value : b.checked; document.querySelectorAll(`[data-opt="${k}"]`).forEach(o => { if (o !== b) { o.value = b.value; o.checked = b.checked; } }); syncOptVal(k); applyOpts(); saveOpts(); }); }
}
function setSound(v) { opts.sound = v; document.querySelectorAll('[data-opt="sound"]').forEach(b => b.checked = v); applyOpts(); saveOpts(); }
let _appliedGfx = _autoGfx;
function updateGpuStatusUI() {
  const gs = el('gpu-status'); if (!gs) return;
  const tag = opts.gfx === 'low' ? 'Mượt' : opts.gfx === 'high' ? 'Cao' : 'Cân bằng';
  const res = post.w && post.h ? `${post.w}×${post.h}` : '--';
  const msaa = (GPU_HW.isIntegrated || !GPU_HW.hasHalfFloatRT) ? 0 : Math.min(Q.msaa || 0, GPU_HW.maxSamples || 0);
  const shTxt = Q.worldShadow ? `Bóng ${Q.shadow}px` : 'Tắt bóng';
  const rfTxt = Q.reflFreq > 0 ? 'Phản chiếu ON' : 'Phản chiếu OFF';
  if (GPU_HW.isDiscrete) {
    gs.className = 'dgpu';
    gs.textContent = `GPU: ${GPU_HW.clean} (Card rời) · ${tag} (${res}, ${msaa}x MSAA, ${shTxt}, ${rfTxt})`;
  } else {
    gs.className = 'igpu';
    gs.textContent = `GPU: ${GPU_HW.clean} (iGPU) · ${tag} (${res}, ${shTxt}, ${rfTxt}). Laptop có card rời? Mở Windows Settings → Display → Graphics → chọn High Performance cho trình duyệt.`;
  }
}
function applyGfxPreset(name) {
  const p = GFX_PRESETS[name]; if (!p) return;
  Object.assign(Q, p);
  const anyShadow = !!(Q.worldShadow || Q.handShadow > 0);
  renderer.shadowMap.enabled = anyShadow;
  if (moon) {
    moon.castShadow = !!Q.worldShadow;
    if (Q.worldShadow && moon.shadow.mapSize.x !== Q.shadow) {
      moon.shadow.mapSize.set(Q.shadow, Q.shadow);
      moon.shadow.map?.dispose(); moon.shadow.map = null;
    }
  }
  if (handKey) {
    handKey.castShadow = Q.handShadow > 0;
    if (Q.handShadow > 0 && handKey.shadow.mapSize.x !== Q.handShadow) {
      handKey.shadow.mapSize.set(Q.handShadow, Q.handShadow);
      handKey.shadow.map?.dispose(); handKey.shadow.map = null;
    }
  }
  if (handMoon) handMoon.castShadow = !!Q.handMoonShadow;
  if (envFx.leaves) { envFx.leaves.count = Math.round(envFx.leavesMax * (Q.foliageK ?? 1)); envFx.leaves.castShadow = !!Q.leafShadow; }
  if (envFx.grass) envFx.grass.count = Math.round(envFx.grassMax * (Q.grassK ?? 1));
  if (envFx.petals) envFx.petals.geometry.instanceCount = Math.round(envFx.petalsMax * (Q.foliageK ?? 1));
  if (envFx.mist) { envFx.mist.visible = (Q.mistK ?? 1) > 0; envFx.mist.geometry.instanceCount = Math.round(envFx.mistMax * (Q.mistK ?? 1)); }
  if (envFx.rain) envFx.rain.geometry.instanceCount = Math.round(envFx.rainMax * (Q.foliageK ?? 1));
  if (PT) PT.setCap(Q.partScale ?? 1);
  PU.uPostQ.value = Q.postQ ?? 1;
  post.scale = 1;
  if (post.comp) resize(true);
  if (anyShadow) renderer.shadowMap.needsUpdate = true;
  if (activeMapId === 'shibuya' && mapGroups.shibuya && !mapGroups.shibuya.userData._tokyoRequested && !isTouch && !GPU_HW.isIntegrated && !GPU_HW.isSoftware && name !== 'low') {
    loadLittlestTokyo(mapGroups.shibuya);
  }
  _appliedGfx = name;
  updateGpuStatusUI();
}
function applyOpts() { feel.flashes = opts.flashes; snd.on = opts.sound; snd.vol = clamp(opts.vol ?? .8, 0, 1); snd.bgmVol = clamp(opts.bgmVol ?? .55, 0, 1); snd.sfxVol = clamp(opts.sfxVol ?? 1, 0, 1); sfx.volume(); const wantFov = clamp(opts.fov || 88, 72, 105); if (camera.userData.fov !== wantFov) { camera.userData.fov = wantFov; camera.updateProjectionMatrix(); } if (opts.gfx && opts.gfx !== _appliedGfx) applyGfxPreset(opts.gfx); else updateGpuStatusUI(); const ph = el('perf-hud'); if (ph) ph.classList.toggle('on', !!opts.showPerf); _renderDirty = true; }
function castIf() { if (playing() && player.alive && !shinraCine.on && (player.timeStoppedT || 0) <= 0) { if (pvp.active && pvp.clash.on) { pvp.tapClash(); return; } if (player.realm >= 100 && !realm.on) castRealm(); else sfx.empty(); } }

/* ============================================================
   SOLO 1V1 ONLINE (WebRTC P2P via PeerJS · Dual Channel + Bo3 + Domain Clash)
   ============================================================ */
const PVP_BASE_SIGNS = [0, 1, 2, 5];
const PVP_RARE_SIGNS = [3, 4, 6, 7];
const getPvpCampPos = () => activeMapId === 'shibuya' ? [
  { name: 'Center-Gai Bắc', short: 'ĐB', x: 47, z: -47 },
  { name: 'Ngã tư QFront', short: 'TB', x: -47, z: -47 },
  { name: 'Center-Gai Nam', short: 'ĐN', x: 47, z: 47 },
  { name: 'Quảng trường Hachiko', short: 'TN', x: -28, z: 28 },
] : ARENA >= 70 ? [
  { name: 'Đông Bắc', short: 'ĐB', x: 36, z: -35 },
  { name: 'Tây Bắc',  short: 'TB', x: -36, z: -35 },
  { name: 'Đông Nam', short: 'ĐN', x: 36, z: 35 },
  { name: 'Tây Nam',  short: 'TN', x: -36, z: 35 },
] : [
  { name: 'Đông Bắc', short: 'ĐB', x: 23, z: -22 },
  { name: 'Tây Bắc',  short: 'TB', x: -24, z: -24 },
  { name: 'Đông Nam', short: 'ĐN', x: 23, z: 22 },
  { name: 'Tây Nam',  short: 'TN', x: -23, z: 22 },
];
let PVP_CAMP_POS = getPvpCampPos();
const KIND_CODE = ['husk', 'drifter', 'brute', 'boss'];
const ST_CODE = ['spawn', 'chase', 'wind', 'strike', 'dead'];

const pvp = {
  active: false, isHost: false, peer: null, rel: null, fast: null,
  mode: '1v1', mapId: 'shrine',
  slots: [], mySlot: 0, myTeam: 0, myPid: 'host',
  clients: new Map(), actors: new Map(), actorStates: new Map(),
  teamLives: [7, 7], slotLives: [7, 7, 7, 7], botSeq: 1,
  chatOpen: false, _chatTimers: [],
  code: '', myName: 'Gojo', oppName: 'Sukuna', myDom: 'hands', oppDom: 'hands', vipDom: null,
  ping: 0, pingT: 0, syncT: 0, npcSyncT: 0, roundLive: false,
  matchT: 0, nextMinDraft: 60, suddenDeath: false, arenaR: 75, zoneDmgT: 0,
  myLives: 7, oppLives: 7, respawnT: 0,
  unlocked: new Set([0, 1, 2, 3, 4, 5, 6, 7]),
  draftQueue: [], activeDraft: null, pityMiss: 0,
  camps: [], campRings: [], zoneRing: null, npcSeq: 1, npcMap: new Map(),
  bossSpawned: false, bossDone: false, bossNerfAnnounced: false, bossNerfMult: 1,
  bossDmgHost: 0, bossDmgCli: 0, pvpBoss: null,
  opp: null,
  oppState: { x: 0, y: 0, z: -24, vx: 0, vz: 0, yaw: 0, pitch: 0, sign: 0, dash: 0, hp: 350, maxHp: 350, realm: 0, alive: true, ts: 0 },
  oppDomain: { on: false, type: 'hands', t: 0, slashT: 0, c: null },
  _fAcc: { x: 0, z: 0, y: 0, tag: '', t: 0 }, _fAccMap: new Map(),
  clash: { on: false, t: 0, dur: 4.5, me: 50, opp: 50, myDom: 'hands', oppDom: 'hands', tapCd: 0 },

  initSlots() {
    this.myName = (el('pvp-name')?.value || 'Gojo').trim().slice(0, 16) || 'Gojo';
    this.slots = [
      { slot: 0, team: 0, kind: 'human', pid: 'host', name: this.myName },
      { slot: 1, team: 0, kind: 'empty', pid: null, name: '' },
      { slot: 2, team: 1, kind: 'empty', pid: null, name: '' },
      { slot: 3, team: 1, kind: 'empty', pid: null, name: '' },
    ];
    this.mySlot = 0; this.myTeam = 0;
  },
  setMode(mode) {
    if (this.peer && !this.isHost) return;
    this.mode = mode === '2v2' ? '2v2' : '1v1';
    el('pvp-mode-1v1')?.classList.toggle('on', this.mode === '1v1');
    el('pvp-mode-2v2')?.classList.toggle('on', this.mode === '2v2');
    if (this.mode === '1v1' && this.slots.length === 4) {
      if (this.slots[1].kind === 'bot') this.slots[1] = { slot: 1, team: 0, kind: 'empty', pid: null, name: '' };
      if (this.slots[3].kind === 'bot') this.slots[3] = { slot: 3, team: 1, kind: 'empty', pid: null, name: '' };
    }
    this.renderLobby();
    if (this.isHost) this.broadcastLobby();
  },
  setMap(mapId) {
    if (this.peer && !this.isHost) return;
    this.mapId = mapId === 'shibuya' ? 'shibuya' : 'shrine';
    el('pvp-map-shrine')?.classList.toggle('on', this.mapId === 'shrine');
    el('pvp-map-shibuya')?.classList.toggle('on', this.mapId === 'shibuya');
    if (this.isHost) this.broadcastLobby();
  },
  broadcastLobby() {
    if (!this.isHost) return;
    this.send({ t: 'lobbySync', mode: this.mode, mapId: this.mapId, slots: this.slots });
  },
  renderLobby() {
    el('pvp-mode-1v1')?.classList.toggle('on', this.mode === '1v1');
    el('pvp-mode-2v2')?.classList.toggle('on', this.mode === '2v2');
    el('pvp-map-shrine')?.classList.toggle('on', this.mapId === 'shrine');
    el('pvp-map-shibuya')?.classList.toggle('on', this.mapId === 'shibuya');
    const r = el('pvp-roster'), act = el('pvp-roster-actions');
    const showRoster = Boolean(this.peer || this.slots.some(s => s.kind !== 'empty'));
    if (r) r.classList.toggle('on', showRoster && this.slots.length === 4);
    if (act) act.style.display = showRoster ? 'flex' : 'none';
    const fb = el('pvp-fill-bots'); if (fb) fb.style.display = this.isHost ? 'inline-block' : 'none';
    if (!r || this.slots.length !== 4) return;
    const activeSlots = this.mode === '1v1' ? [0, 2] : [0, 1, 2, 3];
    const mk = s => {
      if (s.kind === 'empty') {
        const ctl = this.isHost ? `<button type="button" class="pvp-slot-btn" data-slot="${s.slot}" title="Thêm Bot vào ô này">+ Bot</button>` : `<em>${s.slot + 1}</em>`;
        return `<div class="pvp-slot empty"><span>Trống</span>${ctl}</div>`;
      }
      const isMe = s.slot === this.mySlot;
      const badge = s.kind === 'bot' ? 'BOT' : (s.pid === 'host' ? 'HOST' : 'P2P');
      const rm = (this.isHost && s.kind === 'bot') ? `<button type="button" class="pvp-slot-btn rm" data-slot="${s.slot}" title="Bỏ Bot (tạo trận 1v2 / tùy chỉnh)">×</button>` : '';
      return `<div class="pvp-slot ${isMe ? 'me' : ''} ${s.kind === 'bot' ? 'bot' : ''}"><span>${s.name || 'Player'}${isMe ? ' (Bạn)' : ''}</span><span class="pvp-slot-r"><em>${badge}</em>${rm}</span></div>`;
    };
    const blue = this.slots.filter(s => s.team === 0 && activeSlots.includes(s.slot)).map(mk).join('');
    const red = this.slots.filter(s => s.team === 1 && activeSlots.includes(s.slot)).map(mk).join('');
    r.innerHTML = `<div class="pvp-team-col blue"><h4>Đội Xanh</h4>${blue}</div><div class="pvp-team-col red"><h4>Đội Đỏ</h4>${red}</div>`;
    if (this.isHost) r.querySelectorAll('.pvp-slot-btn').forEach(b => { b.onclick = () => this.toggleBotSlot(+b.dataset.slot); });
    const btnStart = el('pvp-start');
    if (btnStart) {
      const blueCnt = activeSlots.filter(i => i < 2 && this.slots[i].kind !== 'empty').length;
      const redCnt = activeSlots.filter(i => i >= 2 && this.slots[i].kind !== 'empty').length;
      const canStart = this.isHost && blueCnt >= 1 && redCnt >= 1;
      btnStart.style.display = canStart ? 'inline-block' : 'none';
      btnStart.textContent = this.mode === '1v1' ? 'Bắt đầu Đấu 1v1' : `Bắt đầu Đấu ${blueCnt}v${redCnt}`;
    }
  },
  toggleBotSlot(slotIdx) {
    if (!this.isHost || !this.slots[slotIdx]) return;
    const s = this.slots[slotIdx];
    const botNames = ['Megumi (Bot)', 'Nobara (Bot)', 'Yuji (Bot)', 'Toji (Bot)'];
    if (s.kind === 'empty') {
      this.slots[slotIdx] = { slot: slotIdx, team: slotIdx < 2 ? 0 : 1, kind: 'bot', pid: 'bot-' + (this.botSeq++), name: botNames[slotIdx % botNames.length] };
    } else if (s.kind === 'bot') {
      this.slots[slotIdx] = { slot: slotIdx, team: slotIdx < 2 ? 0 : 1, kind: 'empty', pid: null, name: '' };
    } else return;
    this.renderLobby();
    this.broadcastLobby();
  },
  swapTeam(reqSlot = null) {
    if (!this.slots.length) return;
    if (!this.isHost) { this.send({ t: 'swapReq' }); return; }
    const fromIdx = reqSlot != null ? reqSlot : this.mySlot;
    const cur = this.slots[fromIdx]; if (!cur || cur.kind !== 'human') return;
    const targetTeam = cur.team === 0 ? 1 : 0;
    const cand = this.mode === '1v1' ? [targetTeam === 0 ? 0 : 2] : (targetTeam === 0 ? [0, 1] : [2, 3]);
    let dst = cand.find(i => this.slots[i].kind === 'empty');
    if (dst == null) dst = cand.find(i => this.slots[i].kind === 'bot');
    if (dst == null) { if (fromIdx === this.mySlot) this.setStatus('Đội kia đã đầy người chơi.', true); return; }
    const tmp = this.slots[dst];
    this.slots[dst] = { ...cur, slot: dst, team: targetTeam };
    this.slots[fromIdx] = { ...tmp, slot: fromIdx, team: cur.team };
    if (cur.pid === 'host') { this.mySlot = dst; this.myTeam = targetTeam; }
    else {
      const cInfo = this.clients.get(cur.pid);
      if (cInfo) cInfo.slot = dst;
    }
    this.renderLobby();
    this.broadcastLobby();
  },
  fillBots() {
    if (!this.isHost) return;
    if (!this.slots.length) this.initSlots();
    const botNames = ['Megumi (Bot)', 'Nobara (Bot)', 'Yuji (Bot)', 'Toji (Bot)'];
    const activeSlots = this.mode === '1v1' ? [0, 2] : [0, 1, 2, 3];
    for (const i of activeSlots) {
      if (this.slots[i].kind === 'empty') {
        this.slots[i] = { slot: i, team: i < 2 ? 0 : 1, kind: 'bot', pid: 'bot-' + (this.botSeq++), name: botNames[i % botNames.length] };
      }
    }
    this.renderLobby();
    this.broadcastLobby();
    this.setStatus(`Đã lấp Bot AI cho chế độ ${this.mode.toUpperCase()}. Bấm Bắt đầu để vào trận!`);
  },
  setStatus(txt, err = false) { const e = el('pvp-status'); if (!e) return; e.textContent = txt; e.classList.toggle('err', err); },
  async loadPeer() {
    if (window.Peer) return true;
    const urls = ['https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js', 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js'];
    for (const u of urls) {
      try {
        await new Promise((res, rej) => { const s = document.createElement('script'); s.src = u; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
        if (window.Peer) return true;
      } catch {}
    }
    return false;
  },
  openLobby() {
    if (!sfx.started) { try { sfx.start(); } catch {} } sfx.resume(); applyOpts(); sfx.ui();
    game.mode = 'pvp-lobby'; show('pvp-lobby');
    el('pvp-code-box').style.display = 'none'; el('pvp-start').style.display = 'none';
    this.initSlots();
    this.renderLobby();
    this.setStatus('Chọn chế độ, bản đồ, rồi Tạo phòng hoặc nhập mã phòng P2P.');
    this.loadOppModel();
  },
  _oppGltf: null, _oppLoadP: null, _connGen: 0, _staleGltfs: [],
  customGltf: { gojo: null, sukuna: null },
  _disposeGltfAsset(asset) {
    if (!asset?.scene) return;
    asset.scene.traverse(o => {
      if (o.geometry) o.geometry.dispose?.();
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) {
          for (const k in m) if (m[k]?.isTexture) m[k].dispose?.();
          m.dispose?.();
        }
      }
    });
  },
  releaseModels() {
    while (this._staleGltfs.length) this._disposeGltfAsset(this._staleGltfs.pop());
    if (this._oppGltf) { this._disposeGltfAsset(this._oppGltf); this._oppGltf = null; this._oppLoadP = null; }
    for (const k of ['gojo', 'sukuna']) {
      if (this.customGltf[k]) { this._disposeGltfAsset(this.customGltf[k]); this.customGltf[k] = null; }
    }
    const bg = el('pvp-glb-gojo'), bs = el('pvp-glb-sukuna');
    if (bg) bg.textContent = 'Đổi model Gojo (.glb/.fbx)';
    if (bs) bs.textContent = 'Đổi model Nhân vật 2 (.glb/.fbx)';
  },
  async loadCustomGlb(role, file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const isFbx = /\.fbx$/i.test(file.name);
    let loader;
    try {
      loader = isFbx ? new (await import('three/addons/loaders/FBXLoader.js')).FBXLoader() : new GLTFLoader();
    } catch (err) {
      URL.revokeObjectURL(url);
      this.setStatus('Không tải được trình đọc FBX từ CDN.', true);
      return;
    }
    this.setStatus(`Đang nạp model ${role === 'sukuna' ? 'Đối thủ 2' : 'Gojo'} (${file.name})...`);
    loader.load(url, obj => {
      URL.revokeObjectURL(url);
      const prev = this.customGltf[role];
      if (prev?.scene) {
        if (this.actors.size > 0 || this.active) this._staleGltfs.push(prev);
        else this._disposeGltfAsset(prev);
      }
      this.customGltf[role] = isFbx ? { scene: obj, animations: obj.animations || [], isFbx: true, isCustom: true } : Object.assign(obj, { isCustom: true });
      const btn = el(role === 'sukuna' ? 'pvp-glb-sukuna' : 'pvp-glb-gojo');
      if (btn) btn.textContent = `${role === 'sukuna' ? 'Nhân vật 2' : 'Gojo'}: Đã đổi`;
      this.setStatus(`Đã nạp model 3D từ ${file.name}.`);
    }, undefined, err => {
      URL.revokeObjectURL(url);
      console.warn('Nạp model custom thất bại:', err);
      this.setStatus(`Không thể đọc file ${file.name} (hỗ trợ .glb / .fbx hợp lệ).`, true);
    });
  },
  loadCharModel(role) {
    if (this.customGltf[role]) return Promise.resolve(this.customGltf[role]);
    if (this._oppGltf) return Promise.resolve(this._oppGltf);
    if (this._oppLoadP) return this._oppLoadP;
    const loader = new GLTFLoader();
    const urls = [
      'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r180/examples/models/gltf/Soldier.glb',
      'https://threejs.org/examples/models/gltf/Soldier.glb',
    ];
    this._oppLoadP = (async () => {
      for (const u of urls) {
        try {
          const gltf = await new Promise((res, rej) => loader.load(u, res, undefined, rej));
          this._oppGltf = gltf;
          return gltf;
        } catch (err) {
          console.warn('Tải model 3D thất bại từ', u, err);
        }
      }
      this._oppLoadP = null;
      return null;
    })();
    return this._oppLoadP;
  },
  loadOppModel() {
    this.loadCharModel('gojo');
  },
  disposeActor(a) {
    if (!a || a._disposed) return;
    a._disposed = true;
    a.dead = true;
    if (player.lastAttacker === a) player.lastAttacker = null;
    if (player.chaseTarget === a) { player.chaseTarget = null; player.chaseT = 0; }
    if (player.lockTarget === a) player.lockTarget = null;
    if (a.mixer) {
      a.mixer.stopAllAction();
      if (a.glbModel) a.mixer.uncacheRoot(a.glbModel);
      a.mixer = null;
    }
    if (a.glbMats) { for (const m of a.glbMats) m.dispose?.(); a.glbMats.length = 0; }
    if (a.nameTag) {
      a.nameTag.material?.map?.dispose?.();
      a.nameTag.material?.dispose?.();
      a.nameTag = null;
    }
    if (a.root) {
      scene.remove(a.root);
      a.root.traverse(o => {
        if (o.skeleton) o.skeleton.dispose();
        if (o.geometry && !o.geometry.userData?._shared) o.geometry.dispose();
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) if (m && !m.userData?._shared) m.dispose();
        }
      });
      a.root = null;
    }
    a.actions = null; a.bones = null; a.glbModel = null; a.modelWrap = null;
  },
  clearArenaDecor() {
    for (const r of this.campRings) { scene.remove(r); r.traverse(disposeMeshSafe); }
    this.campRings.length = 0;
    if (this.zoneRing) { scene.remove(this.zoneRing); this.zoneRing.traverse(disposeMeshSafe); this.zoneRing = null; }
    this.npcMap.clear(); this.camps.length = 0; this.pvpBoss = null;
  },
  disconnect() {
    this._connGen++;
    this.stopOppDomain();
    this.closeChat(false);
    this.clearChat();
    this.active = false; this.roundLive = false; this.clash.on = false; this.oppDomain.on = false;
    this.draftQueue.length = 0; this.activeDraft = null; this.respawnT = 0;
    this._fAccMap.clear(); this._fAcc.x = this._fAcc.z = this._fAcc.y = 0;
    this.unlocked = new Set([0, 1, 2, 3, 4, 5, 6, 7]);
    this.clearArenaDecor();
    el('pvphud')?.classList.remove('on'); el('clash-ui')?.classList.remove('on');
    el('pvp-draft')?.classList.remove('on'); el('pvp-respawn')?.classList.remove('on');
    el('bossbar')?.classList.remove('on'); el('pvp-team-bars')?.classList.remove('on');
    el('pvp-chat')?.classList.remove('on');
    for (const c of this.clients.values()) { try { c.fast?.close(); } catch {} try { c.rel?.close(); } catch {} }
    this.clients.clear();
    try { this.fast?.close(); } catch {} try { this.rel?.close(); } catch {} try { this.peer?.destroy(); } catch {}
    this.fast = this.rel = this.peer = null;
    for (const a of this.actors.values()) { this.disposeActor(a); const idx = yok.indexOf(a); if (idx >= 0) yok.splice(idx, 1); }
    this.actors.clear(); this.actorStates.clear(); this.opp = null;
    while (this._staleGltfs.length) this._disposeGltfAsset(this._staleGltfs.pop());
  },
  makeCode() { const ch = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = 'KTS-'; for (let i = 0; i < 4; i++) s += ch[Math.random() * ch.length | 0]; return s; },
  peerCfg() { return { config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:stun2.l.google.com:19302' }] } }; },
  async host() {
    this.disconnect();
    const gen = ++this._connGen;
    this.myName = (el('pvp-name').value || 'Gojo').trim().slice(0, 16);
    this.isHost = true; this.initSlots();
    this.setStatus('Đang tải WebRTC P2P...');
    if (!await this.loadPeer()) { this.setStatus('Không thể tải PeerJS CDN (kiểm tra kết nối mạng).', true); return; }
    if (gen !== this._connGen || game.mode !== 'pvp-lobby') return;
    this.code = this.makeCode();
    const pid = 'ketsuin-pvp-' + this.code.replace(/[^A-Z0-9]/g, '');
    this.setStatus('Đang mở phòng P2P...');
    const p = this.peer = new window.Peer(pid, this.peerCfg());
    p.on('open', () => {
      if (this.peer !== p) return;
      el('pvp-code-val').textContent = this.code;
      el('pvp-code-box').style.display = 'flex';
      this.renderLobby();
      this.setStatus(`Phòng ${this.code} đã mở! Gửi mã cho bạn bè hoặc bấm "Lấp Bot AI" để chơi ngay.`);
    });
    p.on('connection', conn => {
      const rpid = conn.peer;
      if (!this.clients.has(rpid)) this.clients.set(rpid, { rel: null, fast: null, slot: -1, name: '' });
      const info = this.clients.get(rpid);
      if (conn.label === 'fast') { info.fast = conn; this.bindFast(conn, rpid); }
      else { info.rel = conn; this.bindRel(conn, rpid); }
    });
    p.on('error', e => this.setStatus('Lỗi kết nối: ' + (e.type || e.message), true));
  },
  async join() {
    const raw = (el('pvp-join-code').value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (raw.length < 4) { this.setStatus('Nhập mã phòng hợp lệ (vd: KTS-4821).', true); return; }
    this.disconnect();
    const gen = ++this._connGen;
    this.myName = (el('pvp-name').value || 'Sukuna').trim().slice(0, 16);
    this.setStatus('Đang tải WebRTC P2P...');
    if (!await this.loadPeer()) { this.setStatus('Không thể tải PeerJS CDN (kiểm tra kết nối mạng).', true); return; }
    if (gen !== this._connGen || game.mode !== 'pvp-lobby') return;
    this.isHost = false; const targetId = 'ketsuin-pvp-' + (raw.startsWith('KTS') ? raw : 'KTS' + raw);
    this.setStatus('Đang kết nối tới phòng...');
    const p = this.peer = new window.Peer(undefined, this.peerCfg());
    p.on('open', () => {
      if (this.peer !== p) return;
      this.myPid = p.id;
      const r = p.connect(targetId, { label: 'rel', reliable: true });
      const f = p.connect(targetId, { label: 'fast', reliable: false });
      this.rel = r; this.fast = f;
      this.bindRel(r, 'host'); this.bindFast(f, 'host');
    });
    p.on('error', e => this.setStatus('Không tìm thấy phòng hoặc lỗi mạng: ' + (e.type || e.message), true));
  },
  bindRel(c, pid = 'host') {
    c.on('open', () => {
      if (!this.isHost) {
        this.send({ t: 'hello', name: this.myName });
        this.setStatus('Đã nối P2P trực tiếp! Đang đồng bộ phòng...');
      }
    });
    c.on('data', d => this.onRel(d, pid));
    c.on('close', () => {
      if (this.isHost) {
        const info = this.clients.get(pid);
        if (info && info.slot >= 0) {
          const s = this.slots[info.slot];
          if (s && s.pid === pid) {
            this.slots[info.slot] = { slot: info.slot, team: s.team, kind: 'empty', pid: null, name: '' };
          }
          const a = this.actors.get(info.slot);
          if (a) { this.disposeActor(a); const idx = yok.indexOf(a); if (idx >= 0) yok.splice(idx, 1); this.actors.delete(info.slot); }
        }
        this.clients.delete(pid);
        this.renderLobby(); this.broadcastLobby();
        if (this.active) hud.hint('1 người chơi đã rời phòng.', 2.5);
      } else {
        if (this.active) { hud.announce('断', 'Chủ phòng đã thoát', 2.4); after(1.5, () => { this.disconnect(); toTitle(); }); }
        else this.setStatus('Đã ngắt kết nối với chủ phòng.', true);
      }
    });
  },
  bindFast(c, pid = 'host') { c.on('data', d => this.onFast(d, pid)); },
  send(obj, targetPid = null) {
    if (this.isHost) {
      if (targetPid) {
        const c = this.clients.get(targetPid);
        if (c?.rel?.open) try { c.rel.send(obj); } catch {}
        return;
      }
      for (const c of this.clients.values()) if (c.rel?.open) try { c.rel.send(obj); } catch {}
      return;
    }
    if (this.rel?.open) try { this.rel.send(obj); } catch {}
  },
  sendExcept(obj, skipPid) {
    if (!this.isHost) return;
    for (const [pid, c] of this.clients.entries()) {
      if (pid === skipPid) continue;
      if (c.rel?.open) try { c.rel.send(obj); } catch {}
    }
  },
  sendFast(arr) {
    if (this.isHost) {
      for (const c of this.clients.values()) {
        if (c.fast?.open) try { c.fast.send(arr); continue; } catch {}
        if (c.rel?.open) try { c.rel.send({ t: 'st', a: arr }); } catch {}
      }
      return;
    }
    if (this.fast?.open) try { this.fast.send(arr); return; } catch {}
    if (this.rel?.open) try { this.rel.send({ t: 'st', a: arr }); } catch {}
  },
  relayFast(arr, skipPid) {
    if (!this.isHost) return;
    for (const [pid, c] of this.clients.entries()) {
      if (pid === skipPid) continue;
      if (c.fast?.open) try { c.fast.send(arr); continue; } catch {}
      if (c.rel?.open) try { c.rel.send({ t: 'st', a: arr }); } catch {}
    }
  },
  scaleDmg(raw, o = {}) {
    if (o.voidDot) return Math.min(14, raw * .45);
    if (o.blackFlash) return Math.min(54, raw * .45);
    if (o.melee) return Math.min(28, raw * .42);
    if (o.voidFin || o.shrineFin) return Math.min(48, raw * .20);
    if (o.realm || (realm.on && o.quiet)) return Math.min(10, raw * .20);
    if (o.fuse && o.quiet) return Math.min(13, raw * .22);
    if (o.fuse) return Math.min(46, 15 + Math.sqrt(Math.max(0, raw)) * 1.55);
    if (raw > 115) return Math.min(38, raw * .28);
    return Math.min(34, raw * .36);
  },
  routeHit(msg, toSlot) {
    if (!this.isHost) return;
    if (toSlot === this.mySlot) { this.applyLocalHit(msg); return; }
    const actor = this.actors.get(toSlot);
    if (actor && actor.isBot) { this.hitActor(actor, msg.d, msg); return; }
    const slotObj = this.slots[toSlot];
    if (slotObj?.pid) this.send(msg, slotObj.pid);
  },
  sendHit(dmg, o = {}, targetSlot = null) {
    const toSlot = targetSlot != null ? targetSlot : (this.opp?.pvpSlot ?? 2);
    const targetActor = this.actors.get(toSlot) || this.opp;
    let dir = o.dir ? [o.dir.x, o.dir.z] : null;
    if (!dir && targetActor) {
      const dx = targetActor.pos.x - player.pos.x, dz = targetActor.pos.z - player.pos.z, L = Math.hypot(dx, dz) || 1;
      dir = [dx / L, dz / L];
    }
    if (dir) { const L = Math.hypot(dir[0], dir[1]) || 1; dir = [+(dir[0] / L).toFixed(3), +(dir[1] / L).toFixed(3)]; }
    const isNormalThunder = o.sign === 1 && !o.fuse;
    const msg = {
      t: 'hit', toSlot, fromSlot: this.mySlot, d: Math.round(dmg * 10) / 10,
      k: Math.min(28, o.knock || 0), lf: Math.min(11, o.lift || 0),
      st: isNormalThunder ? 0 : Math.min(1.3, o.stun || 0),
      sh: isNormalThunder ? .45 : 0,
      fr: Math.min(1.8, o.freeze || 0),
      sl: Math.min(2.8, o.slow || 0), bn: Math.min(4.5, o.burn || 0),
      am: !!o.amaterasu, gb: o.guardDmg || 0, vd: !!o.voidDot, slam: !!o.slam, exec: !!o.exec, pctDmg: o.pctDmg || 0, dir, from: [+player.pos.x.toFixed(2), +player.pos.z.toFixed(2)]
    };
    if (this.isHost) this.routeHit(msg, toSlot);
    else this.send(msg);
  },
  pushOppForce(fx, fz, fy = 0, tag = 'pull', targetSlot = null) {
    if (!this.active || !this.roundLive) return;
    const toSlot = targetSlot != null ? targetSlot : (this.opp?.pvpSlot ?? 2);
    let acc = this._fAccMap.get(toSlot);
    if (!acc) { acc = { x: 0, z: 0, y: 0, tag }; this._fAccMap.set(toSlot, acc); }
    acc.x += fx; acc.z += fz; acc.y += fy; acc.tag = tag;
  },
  sendCast(kind, id, pct = 1, extra = null) {
    const p = handPoint(V3()), d = FW.clone(), t = aim(55, .10).p;
    const msg = {
      t: 'cast', fromSlot: this.mySlot, k: kind, id, pct: Math.round(pct * 100) / 100,
      p: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)],
      d: [+d.x.toFixed(3), +d.y.toFixed(3), +d.z.toFixed(3)],
      tg: [+t.x.toFixed(2), +t.y.toFixed(2), +t.z.toFixed(2)]
    };
    if (extra) Object.assign(msg, extra);
    this.send(msg);
  },
  buildArenaDecor() {
    this.clearArenaDecor();
    for (let i = 0; i < PVP_CAMP_POS.length; i++) {
      const c = PVP_CAMP_POS[i];
      const grp = new THREE.Group();
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(12.2, 12.9, 48),
        new THREE.MeshBasicMaterial({ color: 0xffb838, transparent: true, opacity: .45, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
      );
      ring.rotation.x = -Math.PI / 2; ring.position.y = .08;
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(.18, .55, 16, 12, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xffb838, transparent: true, opacity: .22, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
      );
      beam.position.y = 8;
      grp.add(ring, beam); grp.position.set(c.x, 0, c.z);
      grp.userData = { ring, beam };
      scene.add(grp); this.campRings.push(grp);
      this.camps.push({ id: i, name: c.name, x: c.x, z: c.z, state: 'idle', engaged: false, respawnT: 0, wHost: 0, wCli: 0, dHost: 0, dCli: 0, npcs: [] });
    }
    const zr = new THREE.Mesh(
      new THREE.RingGeometry(.97, 1.0, 72),
      new THREE.MeshBasicMaterial({ color: 0xff2838, transparent: true, opacity: .72, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    zr.rotation.x = -Math.PI / 2; zr.position.y = .14; zr.scale.setScalar(ARENA); zr.visible = false;
    scene.add(zr); this.zoneRing = zr;
  },
  attachOppGlb(e, gltf) {
    if (!e || !gltf || e.glbAttached) return;
    e.glbAttached = true;
    const wrap = new THREE.Group();
    const model = SkeletonUtils.clone(gltf.scene);
    const isCustom = !!gltf.isCustom;
    wrap.add(model);
    if (isCustom) {
      wrap.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      const sz = V3(), ctr = V3();
      box.getSize(sz); box.getCenter(ctr);
      const sc = 1.90 / Math.max(.05, sz.y);
      model.scale.multiplyScalar(sc);
      model.position.set(-ctr.x * sc, -box.min.y * sc, -ctr.z * sc);
    } else {
      model.scale.setScalar(1.08);
      model.rotation.y = Math.PI; // Soldier.glb quay mặt về -Z, xoay 180 độ để khớp +Z
    }

    const isRed = !e.isAlly;
    // Tăng độ sáng & phản sáng rõ ràng cho Soldier.glb trong nền đêm
    const tint = isRed ? new THREE.Color(1.42, 1.16, 1.14) : new THREE.Color(1.24, 1.38, 1.56);
    const baseEm = isRed ? new THREE.Color(0x36161d) : new THREE.Color(0x1b304d);
    const mats = [];
    const bones = {};
    model.traverse(o => {
      if (o.isMesh) {
        if (o.geometry) o.geometry.userData._shared = true;
        o.castShadow = true; o.receiveShadow = true;
        o.frustumCulled = false;
        const srcMats = Array.isArray(o.material) ? o.material : [o.material];
        const cloned = srcMats.map(orig => {
          const m = orig.clone();
          if (!isCustom) {
            if (m.color) m.color.multiply(tint);
            if ('metalness' in m) m.metalness = Math.min(m.metalness ?? .3, .22);
            if ('roughness' in m) m.roughness = Math.min(m.roughness ?? .7, .58);
          }
          if (m.emissive) {
            m.emissive.copy(baseEm);
            m.emissiveIntensity = isCustom ? .4 : .78;
          }
          m.userData._origCol = m.color ? m.color.clone() : null;
          mats.push(m);
          return m;
        });
        o.material = Array.isArray(o.material) ? cloned : cloned[0];
      } else if (o.isBone) {
        const n = o.name.replace(/_\d+$/, '');
        if (/^(hip|.*hips)$/i.test(n)) bones.hips = bones.hips || o;
        else if (/^(head|.*head)$/i.test(n) && !/end|top/i.test(n)) bones.head = bones.head || o;
        else if (/^(chest|.*spine2)$/i.test(n)) bones.spine2 = bones.spine2 || o;
        else if (/^(spine|waist|.*spine1|.*spine)$/i.test(n)) bones.spine = bones.spine || o;
        else if (/^(R_arm|.*right(?:upper)?arm)$/i.test(n)) bones.rArm = bones.rArm || o;
        else if (/^(R_elbow|.*rightforearm)$/i.test(n)) bones.rForeArm = bones.rForeArm || o;
        else if (/^(R_hand|.*righthand)$/i.test(n)) bones.rHand = bones.rHand || o;
        else if (/^(L_arm|.*left(?:upper)?arm)$/i.test(n)) bones.lArm = bones.lArm || o;
        else if (/^(L_elbow|.*leftforearm)$/i.test(n)) bones.lForeArm = bones.lForeArm || o;
      }
    });
    const clips = gltf.animations || [];
    let mixer = null;
    const actions = {};
    let hasIdle = false, hasRun = false;
    if (clips.length) {
      mixer = new THREE.AnimationMixer(model);
      const cIdle = clips.find(c => /idle/i.test(c.name));
      const cRun = clips.find(c => /run/i.test(c.name) && c !== cIdle);
      const cWalk = clips.find(c => /walk/i.test(c.name) && c !== cIdle && c !== cRun);
      if (cIdle) { actions.idle = mixer.clipAction(cIdle); hasIdle = true; }
      if (cRun) { actions.run = mixer.clipAction(cRun); hasRun = true; }
      if (cWalk) actions.walk = mixer.clipAction(cWalk);
      if (!hasIdle && !hasRun && clips[0]) { actions.idle = mixer.clipAction(clips[0]); hasIdle = true; }
      if (actions.idle) { actions.idle.play(); e.curAction = 'idle'; }
      else if (actions.run) { actions.run.play(); actions.run.setEffectiveWeight(0); e.curAction = 'run'; }
    }
    e.modelWrap = wrap; e.glbModel = model; e.glbMats = mats; e.baseEm = baseEm;
    e.bones = bones; e.hipsOrig = bones.hips ? bones.hips.position.clone() : null;
    e.mixer = mixer; e.actions = actions; e.hasIdleClip = hasIdle; e.hasRunClip = hasRun;
    e.runWeight = 0; e.staticModel = !mixer; e.isSoldier = !isCustom; e.walkPhase = 0;
    if (e.loadingMesh) e.loadingMesh.visible = false;
    e.root.add(wrap);
  },
  makeNameTag(name, isAlly) {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 48;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = isAlly ? 'rgba(6,28,44,0.78)' : 'rgba(42,8,12,0.78)';
    ctx.fillRect(10, 6, 236, 36);
    ctx.strokeStyle = isAlly ? '#48e8ff' : '#ff4655';
    ctx.lineWidth = 3; ctx.strokeRect(10, 6, 236, 36);
    ctx.font = 'bold 21px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = isAlly ? '#c8f8ff' : '#ffd8dc';
    ctx.fillText((name || 'Player').slice(0, 16), 128, 25);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sp.scale.set(2.3, .44, 1); sp.position.set(0, 2.38, 0);
    return sp;
  },
  spawnPosForSlot(slot) {
    const team = slot < 2 ? 0 : 1, lane = (slot % 2 === 0 ? -5.5 : 5.5);
    const zBase = team === 0 ? 34 : -34;
    return { x: this.mode === '1v1' ? 0 : lane, z: zBase, yaw: team === 0 ? 0 : Math.PI };
  },
  createActor(s) {
    const isAlly = s.team === this.myTeam;
    const old = this.actors.get(s.slot);
    if (old) { this.disposeActor(old); const idx = yok.indexOf(old); if (idx >= 0) yok.splice(idx, 1); }
    const g = new THREE.Group();
    const u = { uHit: { value: 0 }, uHitC: { value: COL.white.clone() }, uIce: { value: 0 }, uDis: { value: 0 }, uDc: { value: COL.fire.clone() } };
    const eyeCol = isAlly ? 0x38cfff : 0xff2c3d;
    const orbM = new THREE.MeshBasicMaterial({ color: eyeCol, transparent: true, opacity: .88, blending: THREE.AdditiveBlending, depthWrite: false });
    const iceM = new THREE.MeshStandardMaterial({ color: 0x8ae8ff, roughness: .15, metalness: .1, transparent: true, opacity: .48, emissive: 0x2898cc, emissiveIntensity: .7, depthWrite: false });
    const loadingMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(.28, 1.15, 6, 12),
      new THREE.MeshStandardMaterial({ color: isAlly ? 0x142236 : 0x2a141a, roughness: .5, transparent: true, opacity: .75 })
    );
    loadingMesh.position.y = .92; g.add(loadingMesh);
    const castOrb = new THREE.Mesh(new THREE.SphereGeometry(.12, 12, 10), orbM); castOrb.position.set(.26, 1.28, .35);
    const iceShell = new THREE.Mesh(new THREE.OctahedronGeometry(.88, 1), iceM);
    iceShell.scale.set(.62, 1.22, .62); iceShell.position.y = 1.02; iceShell.visible = false;
    const auraRing = new THREE.Mesh(new THREE.RingGeometry(.52, .74, 32), new THREE.MeshBasicMaterial({ color: eyeCol, transparent: true, opacity: .66, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    auraRing.rotation.x = -Math.PI / 2; auraRing.position.y = .05;
    const dirTick = new THREE.Mesh(new THREE.ConeGeometry(.13, .30, 4), new THREE.MeshBasicMaterial({ color: eyeCol, transparent: true, opacity: .78, depthWrite: false }));
    dirTick.rotation.x = Math.PI / 2; dirTick.position.set(0, .06, .92);
    const guardXMesh = new THREE.Group();
    const gxMat = new THREE.MeshBasicMaterial({ color: 0xffd86b, transparent: true, opacity: .88, depthWrite: false, blending: THREE.AdditiveBlending });
    const gxBar1 = new THREE.Mesh(new THREE.BoxGeometry(.92, .11, .08), gxMat); gxBar1.rotation.z = Math.PI / 4;
    const gxBar2 = new THREE.Mesh(new THREE.BoxGeometry(.92, .11, .08), gxMat); gxBar2.rotation.z = -Math.PI / 4;
    const gxRing = new THREE.Mesh(new THREE.RingGeometry(.46, .56, 24), new THREE.MeshBasicMaterial({ color: 0xffe896, transparent: true, opacity: .52, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    guardXMesh.add(gxBar1, gxBar2, gxRing);
    guardXMesh.position.set(0, 1.18, .62);
    guardXMesh.visible = false;
    const windupOrb = new THREE.Mesh(new THREE.SphereGeometry(.26, 12, 10), new THREE.MeshBasicMaterial({ color: 0xff4828, transparent: true, opacity: .9, depthWrite: false, blending: THREE.AdditiveBlending }));
    windupOrb.position.set(.34, 1.24, .58);
    windupOrb.visible = false;
    const nameTag = this.makeNameTag(s.name, isAlly);
    g.add(castOrb, iceShell, auraRing, dirTick, guardXMesh, windupOrb, nameTag);
    scene.add(g);
    const sp = this.spawnPosForSlot(s.slot);
    const e = {
      isPvp: true, pvpSlot: s.slot, pvpTeam: s.team, isAlly, isBot: s.kind === 'bot', pvpName: s.name || 'Player',
      kind: 'sorcerer', root: g, pos: V3(sp.x, 0, sp.z), vel: V3(), imp: V3(),
      y: 0, vy: 0, yaw: sp.yaw, r: .68, h: 1.92, hp: 350, hpMax: 350, dead: false, st: 'pvp', t: 0,
      froze: 0, frozeImmT: 0, stun: 0, shockT: 0, burn: 0, burnTick: 0, amatT: 0, amatTick: 0, slow: 0, timeStoppedT: 0,
      guard: 100, guardMax: 100, guardOn: false, guardBreakT: 0,
      respawnT: 0, botCastT: rnd(.8, 1.6), botStrafe: Math.random() < .5 ? 1 : -1, botDashCd: 2.0, botSignIdx: 0,
      botMode: 'poke', botModeT: rnd(2.2, 3.8), botMeleeCd: 0, botMeleeStep: 0, botWindupT: 0, botWindupDur: 0, botWindupTgt: -1, botGuardT: 0, botGuardCd: 0,
      castAnimT: 0, castSign: 0, realmVal: 0,
      K: { s: 1.05, mass: 1.15, boss: false, score: 10, col: isAlly ? COL.ice : COL.red },
      u, auraRing, dirTick, iceShell, castOrb, guardXMesh, windupOrb, loadingMesh, nameTag,
      glbAttached: false, glbModel: null, glbMats: [], baseEm: new THREE.Color(0x0a0d16), bones: {}, mixer: null, actions: {}, curAction: null,
      center(o = V3()) { return o.set(this.pos.x, this.y + 1.08, this.pos.z); },
      sync() { this.root.position.set(this.pos.x, this.y, this.pos.z); this.root.rotation.y = this.yaw; },
    };
    e.sync();
    this.actors.set(s.slot, e);
    this.actorStates.set(s.slot, { x: sp.x, y: 0, z: sp.z, vx: 0, vz: 0, yaw: sp.yaw, pitch: 0, sign: 0, dash: 0, hp: 350, maxHp: 350, realm: 0, alive: true, flags: 0, ts: performance.now() });
    yok.push(e);
    const role = s.team === 0 ? 'gojo' : 'sukuna';
    this.loadCharModel(role).then(gltf => {
      if (gltf && this.actors.get(s.slot) === e) this.attachOppGlb(e, gltf);
    });
    return e;
  },
  createOpp() {
    const firstEnemy = [...this.actors.values()].find(a => !a.isAlly);
    this.opp = firstEnemy || null;
    return this.opp;
  },
  hitActor(a, dmg, m = {}) {
    if (!a || a.dead) return;
    if (a.isBot && a.guardOn && a.guard > 0 && !m.isDot) {
      const gCost = Math.max(16, m.gb || dmg * 1.25);
      a.guard = Math.max(0, a.guard - gCost);
      const c = a.center();
      if (a.guard <= 0) {
        a.guardOn = false; a.botGuardT = 0; a.guardBreakT = 2.0;
        a.stun = Math.max(a.stun, 1.35);
        a.botWindupT = 0;
        burst(16, c, { t: P_SPARK, a: COL.gold, ka: 8, b: COL.white, kb: 2, s0: .05, s1: .12, e: .01, v0: 4, v1: 14, st: .4, l0: .2, l1: .45 });
        sfx.shatter(c); hitStop(.05); shake(.24);
        hud.announce('砕', 'PHÁ THỦ ĐỊCH!', 1.1, `${a.pvpName} choáng 1.35s`);
        dmg *= .70;
      } else {
        dmg *= .25;
        a.hp = Math.max(1, a.hp - dmg);
        a.u.uHit.value = .45;
        if (m.dir && m.k > 0) { a.imp.x += m.dir[0] * m.k * .42; a.imp.z += m.dir[1] * m.k * .42; }
        burst(7, c, { t: P_SPARK, a: COL.gold, ka: 6, b: COL.white, kb: 2, s0: .03, s1: .07, e: .01, v0: 3, v1: 9, st: .3, l0: .12, l1: .25 });
        sfx.hit(c, false);
        hud.hint(`防 · ${a.pvpName} đỡ chữ X (Thủ còn ${Math.round(a.guard)}%) — Đánh mạnh để Phá Thủ!`, 1.2);
        return;
      }
    }
    a.hp -= dmg; a.u.uHit.value = 1;
    if (a.isBot && !m.isDot && a.guardBreakT <= 0 && a.guard > 38 && a.botGuardCd <= 0 && !a.guardOn && a.botWindupT <= 0 && Math.random() < .34) {
      a.guardOn = true; a.botGuardT = rnd(.9, 1.5); a.botGuardCd = 3.2;
    }
    if (m.dir && m.k > 0) { a.imp.x += m.dir[0] * m.k * .9; a.imp.z += m.dir[1] * m.k * .9; }
    if (m.lf > 1.5) { a.vy = Math.max(a.vy || 0, Math.min(10.5, m.lf * 1.05)); if (a.y < .08) a.y = .08; a.air = true; }
    if (m.slam) { a.vy = -18; a.air = true; a.slammed = true; }
    if (m.st > .12) a.stun = Math.max(a.stun, Math.min(1.1, m.st));
    if (m.sh > .05) a.shockT = Math.max(a.shockT, Math.min(.55, m.sh));
    if (m.fr > .15) {
      if (a.froze <= 0 && (a.frozeImmT || 0) <= 0) { const fd = Math.min(1.25, m.fr); a.froze = fd; a.frozeImmT = fd + 3.5; }
      else if (a.froze <= 0) a.slow = Math.max(a.slow, .55);
    }
    if (m.sl > .15) a.slow = Math.max(a.slow, Math.min(2.6, m.sl));
    if (m.bn > .2) a.burn = Math.max(a.burn, Math.min(4.2, m.bn));
    if (m.am) a.amatT = Math.max(a.amatT || 0, 4.5);
    if (a.hp <= 0) {
      a.hp = 0; a.dead = true; a.root.visible = false;
      this.onTeamLoseLife(a.pvpTeam, a.pvpSlot, a.pvpName);
      if ((this.slotLives[a.pvpSlot] || 0) > 0) { a.respawnT = 10; a.eliminated = false; }
      else { a.respawnT = 0; a.eliminated = true; }
    }
  },
  applyNpcHitToSlot(slot, dmg, from) {
    if (!this.isHost) return;
    if (slot === this.mySlot) { if (player.alive) hitPlayer(dmg, from ? V3(from[0], 0, from[1]) : null); return; }
    const a = this.actors.get(slot);
    if (!a || a.dead) return;
    if (a.isBot) { this.hitActor(a, dmg, {}); return; }
    const s = this.slots[slot];
    if (s?.pid) this.send({ t: 'npcHit', d: dmg, from }, s.pid);
  },
  damageActorsInRadius(cx, cz, r, dmg, from) {
    for (const a of this.actors.values()) {
      if (a.dead) continue;
      if (Math.hypot(a.pos.x - cx, a.pos.z - cz) < r) this.applyNpcHitToSlot(a.pvpSlot, dmg, from);
    }
  },
  recalcTeamLives() {
    const activeSlots = this.mode === '1v1' ? [0, 2] : [0, 1, 2, 3];
    let t0 = 0, t1 = 0;
    for (const s of activeSlots) {
      if (this.slots[s]?.kind === 'empty') continue;
      const v = this.slotLives[s] || 0;
      if (s < 2) t0 += v; else t1 += v;
    }
    this.teamLives = [t0, t1];
    this.myLives = this.teamLives[this.myTeam];
    this.oppLives = this.teamLives[1 - this.myTeam];
  },
  onTeamLoseLife(team, slot, name) {
    if (!this.isHost || !this.roundLive) return;
    if (slot != null && this.slotLives[slot] != null) {
      this.slotLives[slot] = Math.max(0, this.slotLives[slot] - 1);
      this.recalcTeamLives();
    } else {
      this.teamLives[team] = Math.max(0, (this.teamLives[team] ?? 0) - 1);
      this.myLives = this.teamLives[this.myTeam];
      this.oppLives = this.teamLives[1 - this.myTeam];
    }
    this.send({ t: 'teamLives', lives: [...this.teamLives], slotLives: [...this.slotLives], team, slot, name });
    this.applyTeamLivesUI(team, slot, name);
  },
  applyTeamLivesUI(team, slot, whoName) {
    this.recalcTeamLives();
    this.updateLivesUI();
    if (this.myLives <= 0) this.finishMatch(false);
    else if (this.oppLives <= 0) this.finishMatch(true);
    else if (whoName) {
      const sl = slot != null ? this.slotLives[slot] : null;
      const elim = sl === 0 ? ' (HẾT MẠNG!)' : (sl != null ? ` (còn ♥${sl})` : '');
      hud.announce('撃', `${whoName} đã bị hạ${elim}`, 1.5, `Xanh ♥${this.teamLives[0]} — Đỏ ♥${this.teamLives[1]}`);
    }
  },
  spawnCampBig(ci) {
    const cm = this.camps[ci]; if (!cm) return;
    cm.state = 'idle'; cm.engaged = false; cm.respawnT = 0; cm.wHost = 0; cm.wCli = 0; cm.dHost = 0; cm.dCli = 0; cm.npcs = [];
    const id = this.npcSeq++;
    const e = new Yokai('brute', V3(cm.x, 0, cm.z));
    e.hp = e.hpMax = 300; e.dmgK = .78; e.spawnT = 1.0; e.pvpNpcId = id; e.pvpCamp = ci; e.pvpWeight = 3; e.pvpIsBig = true;
    yok.push(e); this.npcMap.set(id, e); cm.npcs.push(id);
    decals.add(D_INK, cm.x, cm.z, 3.6, 2.2, e.K.col, 1);
  },
  engageCamp(ci) {
    const cm = this.camps[ci]; if (!cm || cm.engaged || cm.state !== 'idle') return;
    cm.engaged = true; cm.state = 'active';
    const kinds = ['husk', 'husk', 'drifter'];
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU + rnd(.5), px = cm.x + Math.cos(a) * 5.2, pz = cm.z + Math.sin(a) * 5.2;
      const id = this.npcSeq++, e = new Yokai(kinds[k], V3(px, 0, pz));
      e.hp = e.hpMax = 105; e.dmgK = .78; e.spawnT = .75; e.pvpNpcId = id; e.pvpCamp = ci; e.pvpWeight = 1; e.pvpIsBig = false;
      yok.push(e); this.npcMap.set(id, e); cm.npcs.push(id);
      decals.add(D_INK, px, pz, 2.2, 1.6, e.K.col, 1);
    }
    sfx.rise(V3(cm.x, 0, cm.z));
  },
  spawnCenterBoss() {
    if (this.bossSpawned) return;
    this.bossSpawned = true; this.bossDmgHost = 0; this.bossDmgCli = 0; this.bossNerfMult = 1;
    const id = this.npcSeq++, e = new Yokai('boss', V3(0, 0, 0));
    e.hp = e.hpMax = 10000; e.dmgK = 1.45; e.spawnT = 2.0; e.pat = 0; e.pvpNpcId = id; e.pvpBoss = true;
    yok.push(e); this.npcMap.set(id, e); this.pvpBoss = e; game.boss = e;
    el('bossbar').classList.add('on'); hud.last.bh = -1;
    sfx.roar(e.pos); shake(.8); feel.white = .18;
    hud.announce('魔', 'BOSS NHIỀU MẶT XUẤT HIỆN!', 2.8, 'Hạ Boss giữa sân để chọn VLKX / PMNTT!');
    this.send({ t: 'bossAnn', msg: 'BOSS NHIỀU MẶT XUẤT HIỆN!', sub: 'Hạ Boss giữa sân để chọn VLKX / PMNTT!' });
  },
  bossThink(e, D, P, targetIsCli) {
    if (e.cool > 0) return;
    const rage = e.hp < e.hpMax * .5;
    e.pat = (e.pat + 1) % 4;
    const k = e.dmgK;
    const go = (w, act, warn) => { e.st = 'wind'; e.t = 0; e.windT = w * (rage ? .72 : .88); e.act = act; if (warn) warn(); };
    if (e.pat === 0) {
      // Wide AoE slam hitting all nearby players
      go(.75, b => {
        slam(b, 9.0, 32 * k);
        const sp = b.pos.clone().add(V3(Math.sin(b.yaw), 0, Math.cos(b.yaw)).multiplyScalar(1.3 * b.K.s));
        this.damageActorsInRadius(sp.x, sp.z, 9.0, Math.round(32 * k), [sp.x, sp.z]);
      }, () => decals.add(D_WARN, e.pos.x + Math.sin(e.yaw) * 4, e.pos.z + Math.cos(e.yaw) * 4, 18, .85, e.K.col, .9));
    } else if (e.pat === 1) {
      // 360-degree orb barrage targeting both players
      go(.7, b => {
        sfx.roar(b.pos);
        const n = rage ? 20 : 14;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + b.yaw, c = b.pos.clone().setY(2.5);
          const p = c.add(V3(Math.sin(a) * 2.5, 0, Math.cos(a) * 2.5));
          const v = V3(Math.sin(a), -.09, Math.cos(a)).multiplyScalar(15.5);
          throwOrb(b, p, v, 19 * k, .25);
          if (i % 2 === 0) this.send({ t: 'npcOrb', p: [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)], v: [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)], d: Math.round(19 * k) });
        }
      });
    } else if (e.pat === 2) {
      // Relentless tracking AoE blood-lightning strikes under BOTH players
      go(.72, () => {
        const pts = [];
        const addTargets = (pos, cnt) => {
          for (let i = 0; i < cnt; i++) {
            const q = ground(V3(pos.x + (i ? rnd(-6.5, 6.5) : 0), 0, pos.z + (i ? rnd(-6.5, 6.5) : 0)), ARENA - 2);
            pts.push([+q.x.toFixed(1), +q.z.toFixed(1), +(0.76 + i * .11).toFixed(2)]);
          }
        };
        if (player.alive) addTargets(player.pos, rage ? 5 : 4);
        for (const a of this.actors.values()) if (!a.dead) addTargets(a.pos, rage ? 3 : 2);
        this.runBossStrikes(pts, Math.round(26 * k));
        this.send({ t: 'bossStrikes', pts, d: Math.round(26 * k) });
      });
    } else {
      // High-speed lunge into AoE slam
      go(.7, b => {
        b.imp.x += Math.sin(b.yaw) * 34; b.imp.z += Math.cos(b.yaw) * 34;
        shake(.35); sfx.whoosh(b.pos);
        after(.40, () => {
          if (b.dead) return;
          slam(b, 6.5, 28 * k);
          const sp = b.pos.clone().add(V3(Math.sin(b.yaw), 0, Math.cos(b.yaw)).multiplyScalar(1.3 * b.K.s));
          this.damageActorsInRadius(sp.x, sp.z, 6.5, Math.round(28 * k), [sp.x, sp.z]);
        });
      }, () => {
        const f = V3(Math.sin(e.yaw), 0, Math.cos(e.yaw));
        for (let i = 1; i < 6; i++) decals.add(D_WARN, e.pos.x + f.x * i * 2.5, e.pos.z + f.z * i * 2.5, 5.2, .8, e.K.col, .7);
      });
    }
  },
  runBossStrikes(pts, dmg) {
    for (const [x, z, delay] of pts) {
      const p = V3(x, 0, z);
      decals.add(D_WARN, x, z, 5.4, delay, COL.blood, 1);
      after(delay, () => {
        if (!this.active) return;
        strike(p, COL.blood, .62);
        if (player.alive && Math.hypot(player.pos.x - x, player.pos.z - z) < 2.8) hitPlayer(dmg, p);
      });
    }
  },
  onNpcDamaged(e, dmg, who) {
    const team = who === 'host' ? this.myTeam : (typeof who === 'number' ? (this.slots[who]?.team ?? (1 - this.myTeam)) : (1 - this.myTeam));
    if (e.pvpCamp != null) {
      const cm = this.camps[e.pvpCamp];
      if (cm) {
        if (cm.state === 'idle') this.engageCamp(e.pvpCamp);
        if (team === 0) cm.dHost += dmg; else cm.dCli += dmg;
      }
    } else if (e.pvpBoss) {
      if (team === 0) this.bossDmgHost += dmg; else this.bossDmgCli += dmg;
    }
  },
  onNpcKilled(e, killer) {
    const winTeam = killer === 'host' ? this.myTeam : (typeof killer === 'number' ? (this.slots[killer]?.team ?? (1 - this.myTeam)) : (1 - this.myTeam));
    if (e.pvpCamp != null) {
      const cm = this.camps[e.pvpCamp];
      if (cm) {
        if (winTeam === 0) cm.wHost += (e.pvpWeight || 1); else cm.wCli += (e.pvpWeight || 1);
        cm.npcs = cm.npcs.filter(id => id !== e.pvpNpcId);
        if (cm.npcs.length === 0) {
          cm.state = 'respawn'; cm.engaged = false; cm.respawnT = 80;
          const teamWon = cm.wHost > cm.wCli ? 0 : (cm.wCli > cm.wHost ? 1 : (cm.dHost >= cm.dCli ? 0 : 1));
          const wName = teamWon === 0 ? 'Đội Xanh' : 'Đội Đỏ';
          hud.hint(`${wName} ăn bãi ${cm.name} (${cm.wHost}-${cm.wCli})!`, 3.2);
          this.send({ t: 'campClear', ci: e.pvpCamp, wName, winTeam: teamWon, wh: cm.wHost, wc: cm.wCli });
          if (teamWon === this.myTeam) this.queueDraft('camp');
          for (const s of this.slots) if (s.kind === 'human' && s.team === teamWon && s.pid !== 'host') this.send({ t: 'grantDraft', src: 'camp' }, s.pid);
        }
      }
    } else if (e.pvpBoss && !this.bossDone) {
      this.bossDone = true; this.pvpBoss = null; game.boss = null; el('bossbar').classList.remove('on');
      const wName = winTeam === 0 ? 'Đội Xanh' : 'Đội Đỏ';
      const iWon = winTeam === this.myTeam;
      hud.announce('覇', `${wName} HẠ BOSS!`, 2.6, iWon ? 'Chọn ngay 1 Lãnh Địa VIP!' : 'Đội địch đang chọn Lãnh Địa VIP...');
      this.send({ t: 'bossDead', winTeam, wName });
      if (iWon) this.openVipDomainPick();
    }
  },
  startMatch(payload = null) {
    if (!this.isHost && payload) {
      this.mode = payload.mode || '1v1';
      this.mapId = payload.mapId || 'shrine';
      this.slots = payload.slots || this.slots;
      const me = this.slots.find(s => s.pid === this.myPid);
      if (me) { this.mySlot = me.slot; this.myTeam = me.team; }
    } else if (this.isHost) {
      if (!this.slots.length) this.initSlots();
      this.send({ t: 'startMatch', mode: this.mode, mapId: this.mapId, slots: this.slots });
    }
    const mapR = this.mapId === 'shibuya' ? 88 : 75;
    setWorldMap(this.mapId, mapR);
    PVP_CAMP_POS = getPvpCampPos();
    this.active = true; this.roundLive = false;
    this.matchT = 0; this.nextMinDraft = 60; this.suddenDeath = false; this.arenaR = ARENA; this.zoneDmgT = 0;
    const activeSlots = this.mode === '1v1' ? [0, 2] : [0, 1, 2, 3];
    this.slotLives = [0, 0, 0, 0];
    for (const s of activeSlots) {
      if (this.slots[s]?.kind !== 'empty') this.slotLives[s] = 7;
    }
    this.recalcTeamLives();
    this.respawnT = 0;
    this.unlocked = new Set(PVP_BASE_SIGNS);
    this.vipDom = null; this.myDom = 'hands'; this.oppDom = 'hands';
    this.draftQueue.length = 0; this.activeDraft = null; this.pendingReplace = null; this.pityMiss = 0;
    this.bossSpawned = false; this.bossDone = false; this.bossNerfAnnounced = false; this.bossNerfMult = 1;
    this.bossDmgHost = 0; this.bossDmgCli = 0; this.pvpBoss = null;
    clearField();
    mods = freshMods();
    mods.hp = 350; mods.ki = 100; mods.regen = 2.5; mods.dash = 2; mods.realm = 1.15; mods.clashPow = 1; mods.dashDr = 0;
    Object.assign(player, { hp: mods.hp, ki: mods.ki, realm: 0, dash: mods.dash, dashT: 0, dashDrT: 0, inv: 1.5, cd: 0, fcd: 0, sign: 0, prev: 1, alive: true, y: 0, vy: 0, rooted: 0, slowT: 0, burnT: 0, burnTick: 0, amaterasuT: 0, amaterasuTick: 0, frozeT: 0, frozeImmT: 0, stunT: 0, shockT: 0, timeStoppedT: 0, glide: null, domainType: 'hands', meleeStep: 0, meleeResetT: 0, zoneT: 0, bfStreak: 0, chainWinT: 0, chainDmgT: 0, chaseT: 0, chaseTarget: null, lockTarget: null, airStep: 0, airHangT: 0, guard: 100, guardOn: false, parryWinT: 0, parryCd: 0, guardBreakT: 0, subWinT: 0, subCd: 0, lastAttacker: null, cards: [], cardEcho: 0, earthArmorT: 0, earthArmorType: null, wall: { on: false, nx: 0, nz: 0, col: null, cd: 0, footT: 0, tilt: 0 } });
    renderBuildHud();
    el('pvp-draft-rep')?.classList.remove('on');
    player.imp.set(0, 0, 0);
    const sp = this.spawnPosForSlot(this.mySlot);
    player.pos.set(sp.x, 0, sp.z); player.vel.set(0, 0, 0); player.yaw = sp.yaw; player.pitch = 0;
    this.oppDomain = { on: false, type: 'hands', t: 0 };
    this.clash.on = false; el('clash-ui').classList.remove('on');
    el('pvp-draft').classList.remove('on'); el('pvp-respawn').classList.remove('on');
    el('bossbar').classList.remove('on'); el('void-overload')?.classList.remove('on');
    this.buildArenaDecor();
    for (const a of this.actors.values()) this.disposeActor(a);
    this.actors.clear(); this.actorStates.clear();
    for (const s of this.slots) {
      if (!activeSlots.includes(s.slot) || s.kind === 'empty' || s.slot === this.mySlot) continue;
      this.createActor(s);
    }
    this.createOpp();
    const firstEnemy = this.opp;
    this.oppName = firstEnemy?.pvpName || (this.myTeam === 0 ? 'Đội Đỏ' : 'Đội Xanh');
    const is2v2 = this.mode === '2v2';
    document.querySelector('.pvp-oppbar').style.display = is2v2 ? 'none' : 'grid';
    el('pvp-team-bars')?.classList.toggle('on', is2v2);
    if (this.isHost) { for (let i = 0; i < 4; i++) this.spawnCampBig(i); }
    game.mode = 'play'; game.wave = 0; game.queue.length = 0; game.left = 0;
    show(null); el('pvphud').classList.add('on');
    this.clearChat(); el('pvp-chat')?.classList.add('on');
    el('pvp-me-name').textContent = is2v2 ? 'Đội Xanh' : this.myName;
    el('pvp-opp-name').textContent = is2v2 ? 'Đội Đỏ' : this.oppName;
    this.updateLivesUI();
    hands.setSign(0); hands.group.visible = true; hud.last = {}; hud.signs();
    focusGame(); lockPointer(); sfx.wave();
    const mapLabel = this.mapId === 'shibuya' ? 'Shibuya Đêm' : 'Đền Thờ Mở Rộng';
    hud.announce('決', is2v2 ? 'CHÚ THUẬT CHIẾN 2v2' : 'CHÚ THUẬT CHIẾN 1v1', 2.1, `${mapLabel} (${mapR}m) · ${is2v2 ? '7 Mạng/Người (14/Đội)' : '7 Mạng'} · Boss 05:00`);
    after(.8, () => { if (this.active) { this.roundLive = true; this.queueDraft('start'); } });
  },
  updateLivesUI() {
    if (this.mode === '2v2') {
      el('pvp-me-sc').textContent = `♥ ${this.teamLives[0]}`;
      el('pvp-opp-sc').textContent = `${this.teamLives[1]} ♥`;
    } else {
      el('pvp-me-sc').textContent = `♥ ${this.myLives}`;
      el('pvp-opp-sc').textContent = `${this.oppLives} ♥`;
    }
  },
  rollRareChance(src) {
    const missing = PVP_RARE_SIGNS.filter(s => !this.unlocked.has(s));
    if (!missing.length) return 0;
    const min = this.matchT / 60;
    const have = PVP_RARE_SIGNS.length - missing.length;
    // Pacing milestones: guarantee smooth progression across 10 min (never bunched at minute 10)
    if (min >= 2.2 && have < 1) return 1;
    if (min >= 4.8 && have < 2) return 1;
    if (min >= 7.2 && have < 3) return 1;
    if (min >= 9.2 && have < 4) return 1;
    const prog = clamp(min / 9, 0, 1);
    if (src === 'camp') return clamp(.10 + prog * .55 + this.pityMiss * .05, .10, .95);
    return clamp(.05 + prog * .45 + this.pityMiss * .04, .05, .90);
  },
  queueDraft(src) {
    if (!this.active) return;
    this.draftQueue.push({ kind: 'cards', src });
    if (!this.activeDraft) this.showNextDraft();
    else this.updateDraftQueueBadge();
  },
  openVipDomainPick() {
    if (!this.active) return;
    this.draftQueue.unshift({ kind: 'vipDom' });
    if (!this.activeDraft) this.showNextDraft();
    else this.updateDraftQueueBadge();
  },
  updateDraftQueueBadge() {
    const q = el('pvp-draft-q');
    if (q) q.textContent = this.draftQueue.length > 0 ? `(+${this.draftQueue.length} lượt chờ)` : '';
  },
  showNextDraft() {
    if (!this.draftQueue.length) { this.activeDraft = null; el('pvp-draft').classList.remove('on'); return; }
    const item = this.draftQueue.shift();
    sfx.draw();
    if (item.kind === 'vipDom') {
      const cards = [
        { k: '無', title: 'Vô Lượng Không Xứ', desc: 'Lãnh Địa Gojo · Đóng băng thời gian & dồn sát thương', cls: 'vip', apply: () => this.claimVipDomain('void', true) },
        { k: '伏', title: 'Phục Ma Ngự Trù Tử', desc: 'Lãnh Địa Sukuna · Mưa trảm toàn sân & mở Fūga', cls: 'vip', apply: () => this.claimVipDomain('shrine', true) },
      ];
      this.activeDraft = { kind: 'vipDom', cards };
      el('pvp-draft-title').textContent = isTouch ? 'CHỌN LÃNH ĐỊA VIP (Chạm thẻ)' : 'CHỌN LÃNH ĐỊA VIP (Phím Z / X)';
      this.renderDraftCards(cards);
      return;
    }
    const missing = PVP_RARE_SIGNS.filter(s => !this.unlocked.has(s));
    const chance = this.rollRareChance(item.src);
    const gotRare = missing.length > 0 && Math.random() < chance;
    const cards = [];
    if (gotRare) {
      this.pityMiss = 0;
      const sid = pick(missing), S = SIGNS[sid];
      cards.push({
        k: S.k, title: `★ ${S.name}`, tag: 'MỞ KHÓA ẤN', formula: `Mở khóa Phím ${sid + 1} · ${S.spell}`, desc: 'Tăng thêm tổ hợp Dung Hợp & thẻ biến chiêu mới.', cls: 'rare',
        apply: () => {
          this.unlocked.add(sid);
          hud.signs();
          hud.announce(S.k, `MỞ KHÓA ${S.name.toUpperCase()}!`, 1.8, `Phím ${sid + 1} đã sẵn sàng!`);
        }
      });
    } else if (missing.length > 0) {
      this.pityMiss++;
    }
    const need = 3 - cards.length;
    const rolled = rollCardChoices({ ownedIds: player.cards, unlockedSet: this.unlocked, mods, isPvp: true, count: need });
    for (const c of rolled) {
      const cat = CARD_CATS[c.cat];
      cards.push({ k: c.k, title: c.name, tag: cat.label, formula: c.formula, desc: c.desc, cls: cat.cls, skillCard: c });
    }
    if (!cards.length) { this.showNextDraft(); return; }
    cards.sort(() => Math.random() - .5);
    this.activeDraft = { kind: 'cards', cards };
    this.pendingReplace = null;
    el('pvp-draft-rep')?.classList.remove('on');
    const lbl = item.src === 'camp' ? 'THƯỞNG BÃI QUÁI' : item.src === 'start' ? 'THẺ KHỞI ĐẦU' : 'THẺ MỖI PHÚT';
    el('pvp-draft-title').textContent = isTouch ? `${lbl} · CHẠM ĐỂ CHỌN 1` : `${lbl} · CHỌN 1 (Phím Z / X / C)`;
    this.renderDraftCards(cards);
  },
  renderDraftCards(cards) {
    const keys = ['Z', 'X', 'C'];
    const box = el('pvp-draft-cards');
    box.style.gridTemplateColumns = `repeat(${cards.length},1fr)`;
    box.innerHTML = cards.map((c, i) => `<button type="button" class="pcard ${c.cls}" data-i="${i}"><u>${keys[i]}</u>${c.tag ? `<em class="cat-tag">${c.tag}</em>` : ''}<b>${c.k}</b><strong>${c.title}</strong>${c.formula ? `<div class="card-formula">${c.formula}</div>` : ''}<span class="card-desc">${c.desc}</span></button>`).join('');
    [...box.children].forEach((n, i) => n.onclick = () => this.pickDraft(i));
    this.updateDraftQueueBadge();
    el('pvp-draft').classList.add('on');
  },
  pickDraft(idx) {
    if (!this.activeDraft) return;
    const c = this.activeDraft.cards[idx];
    if (!c) return;
    if (c.skillCard) {
      if (c.skillCard.slotted && player.cards.length >= MAX_BUILD_SLOTS) {
        this.pendingReplace = c.skillCard;
        this.renderReplaceBar();
        return;
      }
      equipCard(c.skillCard);
    } else if (c.apply) {
      c.apply();
    }
    sfx.ready();
    this.pendingReplace = null;
    el('pvp-draft-rep')?.classList.remove('on');
    this.activeDraft = null;
    this.showNextDraft();
  },
  renderReplaceBar() {
    const box = el('pvp-draft-rep');
    const card = this.pendingReplace;
    if (!box || !card) return;
    const slotsHtml = player.cards.map((id, i) => {
      const old = CARD_BY_ID[id];
      const cat = old ? CARD_CATS[old.cat] : CARD_CATS.synergy;
      return `<button type="button" class="rep-btn ${cat.cls}" data-s="${i}"><u>${i + 1}</u><b>${old?.k || '?'}</b><span>${old?.name || id}</span></button>`;
    }).join('');
    box.innerHTML = `<div class="rep-hd">ĐÃ ĐẦY 5 Ô · Chọn ô để đổi đè bằng <b>${card.name}</b> (Phím 1–5 hoặc Esc hủy)</div><div class="rep-row">${slotsHtml}<button type="button" class="rep-cancel">Hủy (Esc)</button></div>`;
    box.querySelectorAll('.rep-btn').forEach(n => n.onclick = () => this.confirmReplace(+n.dataset.s));
    box.querySelector('.rep-cancel').onclick = () => this.cancelReplace();
    box.classList.add('on');
  },
  confirmReplace(slotIdx) {
    if (!this.pendingReplace || slotIdx < 0 || slotIdx >= player.cards.length) return;
    equipCard(this.pendingReplace, slotIdx);
    sfx.ready();
    this.pendingReplace = null;
    el('pvp-draft-rep')?.classList.remove('on');
    this.activeDraft = null;
    this.showNextDraft();
  },
  cancelReplace() {
    this.pendingReplace = null;
    el('pvp-draft-rep')?.classList.remove('on');
  },
  claimVipDomain(dom, iPicked) {
    this.vipDom = dom; this.myDom = dom;
    player.domainType = dom;
    player.realm = Math.min(100, player.realm + 50);
    hud.last.dm = null;
    const name = dom === 'void' ? 'Vô Lượng Không Xứ (Gojo)' : 'Phục Ma Ngự Trù Tử (Sukuna)';
    hud.announce(dom === 'void' ? '無' : '伏', name, 2.5, iPicked ? 'Đã trang bị Lãnh Địa VIP!' : 'Đối thủ đã chọn — Bạn nhận Lãnh Địa còn lại!');
    if (iPicked) {
      const other = dom === 'void' ? 'shrine' : 'void';
      this.oppDom = other;
      this.send({ t: 'vipAssign', dom: other, oppDom: dom, winTeam: this.myTeam });
    }
  },
  onLocalDie() {
    if (!this.roundLive || !player.alive) return;
    player.alive = false; inp.keys = {}; inp.fire = false; inp.fuse = false; inp.melee = false; inp.guard = false; player.guardOn = false; clearBfWin(); cancelFcharge();
    sfx.over();
    if (this.isHost) {
      this.onTeamLoseLife(this.myTeam, this.mySlot, this.myName);
      if (!this.roundLive) return;
    } else {
      this.slotLives[this.mySlot] = Math.max(0, (this.slotLives[this.mySlot] || 0) - 1);
      this.recalcTeamLives();
      this.updateLivesUI();
      this.send({ t: 'lifeLost', team: this.myTeam, slot: this.mySlot, name: this.myName });
      if (this.myLives <= 0) {
        this.finishMatch(false);
        return;
      }
    }
    const myLeft = this.slotLives[this.mySlot] || 0;
    const sp = el('pvp-respawn')?.querySelector('span');
    if (myLeft <= 0) {
      this.respawnT = 0;
      el('pvp-resp-n').textContent = '0';
      if (sp) sp.textContent = 'Bạn đã hết 7 mạng — Đang chờ đồng đội chiến đấu...';
      el('pvp-respawn').classList.add('on');
      hud.announce('死', 'HẾT 7 MẠNG!', 2.2, 'Chờ đồng đội tiếp tục chiến đấu...');
      return;
    }
    this.respawnT = 10;
    el('pvp-resp-n').textContent = '10';
    if (sp) sp.textContent = 'Đang hồi sinh...';
    el('pvp-respawn').classList.add('on');
    hud.announce('死', `MẤT 1 MẠNG (Còn ${myLeft}/7)`, 1.8, 'Hồi sinh sau 10s...');
  },
  applyLocalHit(m) {
    if (!this.roundLive || !player.alive) return;
    const from = m.from ? V3(m.from[0], 0, m.from[1]) : null;
    if (m.exec || m.pctDmg > 0) {
      if (shinraCine.on) return;
      const dmg = m.exec ? (player.hp + 999) : Math.max(1, mods.hp * m.pctDmg);
      if (m.dir) {
        const edge = ARENA - 2;
        const rNow = Math.hypot(player.pos.x, player.pos.z) || 1;
        player.imp.x += m.dir[0] * 38; player.imp.z += m.dir[1] * 38;
        player.pos.x = clamp(player.pos.x + m.dir[0] * Math.max(8, edge - rNow), -edge, edge);
        player.pos.z = clamp(player.pos.z + m.dir[1] * Math.max(8, edge - rNow), -edge, edge);
        clampArena(player.pos, edge);
      }
      player.vy = Math.max(player.vy, 6.5); if (player.y < .08) player.y = .08;
      player.stunT = Math.max(player.stunT || 0, 1.5);
      shake(.95); feel.aberr = 1; feel.white = .35;
      hitPlayer(dmg, from, true);
      return;
    }
    if (m.vd) {
      hitPlayer(m.d, from, true);
      feel.aberr = Math.max(feel.aberr, .82);
      feel.blur = Math.max(feel.blur, .45);
      return;
    }
    const res = hitPlayer(m.d, from, false, { fromSlot: m.fromSlot, guardDmg: m.gb || 0 });
    if (res === 'parry' || res === 'inv') return;
    const diamondImm = player.earthArmorT > 0 && player.earthArmorType === 'diamond';
    const gMul = res === 'guard' ? .45 : 1;
    const ironMul = ((mods.ironGuard || 0) > 0 || hasCard('surv_iron')) ? .65 : 1;
    if (m.dir && m.k > 0 && !diamondImm) {
      if (ironMul < 1 && hasCard('surv_iron')) procCard('surv_iron');
      player.imp.x += m.dir[0] * m.k * .95 * gMul * ironMul;
      player.imp.z += m.dir[1] * m.k * .95 * gMul * ironMul;
      feel.fov = Math.max(feel.fov, Math.min(14, m.k * .55 * gMul * ironMul));
    }
    if (res === 'guard' || diamondImm) return;
    if (m.lf > 1.5) { player.vy = Math.max(player.vy, Math.min(10.5, m.lf * 1.05)); if (player.y < .08) player.y = .08; }
    if (m.slam && player.y > .15) { player.vy = Math.min(player.vy, -18); player.airHangT = 0; }
    if (m.st > .12) { player.stunT = Math.max(player.stunT || 0, Math.min(1.1, m.st)); feel.aberr = Math.max(feel.aberr, .75); }
    if (m.sh > .05) { player.shockT = Math.max(player.shockT || 0, Math.min(.55, m.sh)); feel.aberr = Math.max(feel.aberr, .22); }
    if (m.fr > .15) {
      if ((player.frozeT || 0) <= 0 && (player.frozeImmT || 0) <= 0) {
        const fDur = Math.min(1.25, m.fr);
        player.frozeT = fDur;
        player.frozeImmT = fDur + 3.5;
        sfx.ice(player.pos);
      } else if ((player.frozeT || 0) <= 0) {
        player.slowT = Math.max(player.slowT || 0, .55);
      }
    }
    if (m.sl > .15) { player.slowT = Math.max(player.slowT || 0, Math.min(2.6, m.sl)); }
    if (m.bn > .2) { player.burnT = Math.max(player.burnT || 0, Math.min(4.2, m.bn)); }
    if (m.am) { player.amaterasuT = Math.max(player.amaterasuT || 0, 4.5); }
    this.flushFast();
  },
  respawnLocal() {
    if (!this.roundLive || (this.slotLives[this.mySlot] || 0) <= 0) return;
    this.respawnT = 0; el('pvp-respawn').classList.remove('on');
    player.alive = true; player.hp = mods.hp; player.ki = mods.ki; player.dash = mods.dash; player.meleeStep = 0; player.meleeResetT = 0; player.zoneT = 0; player.bfStreak = 0; player.chainWinT = 0; player.chainDmgT = 0; player.chaseT = 0; player.chaseTarget = null; player.lockTarget = null; player.airStep = 0; player.airHangT = 0; player.guard = mods.guardMax || 100; player.guardOn = false; player.parryWinT = 0; player.parryCd = 0; player.guardBreakT = 0; player.subWinT = 0; player.subCd = 0; player.lastAttacker = null; bfWin.on = false; hideBfRing();
    player.inv = 2.5; player.y = 0; player.vy = 0; player.vel.set(0, 0, 0); player.imp.set(0, 0, 0); player.earthArmorT = 0; player.earthArmorType = null; detachWall(0);
    player.rooted = 0; player.slowT = 0; player.burnT = 0; player.amaterasuT = 0; player.frozeT = 0; player.frozeImmT = 0; player.stunT = 0; player.shockT = 0; player.pullT = 0; player.timeStoppedT = 0;
    el('void-overload')?.classList.remove('on');
    // Spawn on the side opposite to opponent within current safe radius
    const op = this.opp?.pos || V3(0, 0, 0);
    const ang = Math.atan2(-op.z, -op.x) + rnd(-.5, .5);
    const dist = Math.min(this.arenaR - 5, 24);
    player.pos.set(Math.cos(ang) * dist, 0, Math.sin(ang) * dist);
    clampArena(player.pos, ARENA - 2); resolveColliders(player.pos, .42);
    player.yaw = Math.atan2(player.pos.x - op.x, player.pos.z - op.z);
    sfx.ready();
    this.flushFast();
    hud.announce('生', 'HỒI SINH!', 1.2, 'Bất tử 2.5s');
  },
  finishMatch(iWon) {
    if (!this.roundLive) return;
    this.closeChat(false);
    clearBfWin();
    this.roundLive = false; this.clash.on = false;
    el('clash-ui').classList.remove('on'); el('pvp-draft').classList.remove('on'); el('pvp-respawn').classList.remove('on'); el('void-overload')?.classList.remove('on');
    const myLbl = this.mode === '2v2' ? (this.myTeam === 0 ? 'Đội Xanh' : 'Đội Đỏ') : this.myName;
    const oppLbl = this.mode === '2v2' ? (this.myTeam === 0 ? 'Đội Đỏ' : 'Đội Xanh') : this.oppName;
    hud.announce(iWon ? '勝' : '敗', iWon ? 'CHIẾN THẮNG!' : 'THẤT BẠI!', 2.4, `${myLbl} (♥${this.myLives}) — ${oppLbl} (♥${this.oppLives})`);
    sfx[iWon ? 'ready' : 'over']();
    after(2.2, () => {
      if (!this.active) return;
      game.mode = 'over'; document.exitPointerLock?.();
      el('pvp-end-title').textContent = iWon ? 'CHIẾN THẮNG TUYỆT ĐỐI!' : 'THẤT BẠI!';
      el('pvp-end-sub').textContent = `Kết quả (${fmt(this.matchT)}): ${myLbl} ♥${this.myLives} — ♥${this.oppLives} ${oppLbl}`;
      show('pvp-end');
    });
  },
  startClash(myDom, oppDom, initiated, fromSlot = null) {
    this.clash = { on: true, t: 0, dur: 4.5, me: 50, opp: 50, myDom, oppDom, tapCd: 0, fromSlot };
    const dn = d => d === 'void' ? 'VLKX' : d === 'shrine' ? 'PMNTT' : 'Nhiều Tay';
    el('clash-l').textContent = `${this.myName} (${dn(myDom)})`;
    el('clash-r').textContent = `${this.oppName} (${dn(oppDom)})`;
    el('clash-ui').classList.add('on');
    el('void-overload')?.classList.remove('on');
    sfx.clap(); shake(.7); impactFrame(null, COL.white, .12);
    hud.announce('競', 'ĐỌ LÃNH ĐỊA!', 1.5, 'Spam Click / Space / Q!');
  },
  tapClash() {
    if (!this.clash.on || this.clash.tapCd > 0) return;
    this.clash.tapCd = .065;
    const p = 3.2 * (mods.clashPow || 1);
    this.clash.me += p;
    shake(.09); feel.fov = Math.max(feel.fov, 3);
    this.send({ t: 'clashTap', p });
  },
  resolveClash(iWon) {
    const myDom = this.clash.myDom, oppDom = this.clash.oppDom;
    this.clash.on = false; el('clash-ui').classList.remove('on');
    sfx.glass(); impactFrame(null, iWon ? COL.ice : COL.red, .18); shake(.9);
    if (iWon) {
      this.stopOppDomain();
      hud.announce('破', 'ÁP CHẾ LÃNH ĐỊA!', 2.2, 'Lãnh địa đối thủ đã vỡ vụn!');
      player.domainType = myDom;
      castRealm(true);
    } else {
      if (realm.on) { realm.on = false; realm.shrine = false; G.uRealm.value.w = -1; G.uRealmK.value = 0; G.uRealmType.value = 0; world.visible = true; if (shrineObj) shrineObj.visible = false; if (voidObj) voidObj.visible = false; giants.rigs.forEach(r => r.g.visible = false); }
      this.startOppDomain(oppDom, this.clash.fromSlot);
      hud.announce('砕', 'LÃNH ĐỊA BỊ PHÁ VỠ!', 2.2, '-55 HP phản chấn!');
      hitPlayer(55, this.opp?.pos);
    }
  },
  startOppDomain(type, fromSlot = null) {
    const caster = (fromSlot != null ? this.actors.get(fromSlot) : null) || this.opp;
    const c = (caster?.pos || V3(0, 0, 0)).clone();
    this.oppDomain = { on: true, type, t: 0, slashT: .6, c, fromSlot };
    if (realm.on) return;
    G.uRealmType.value = type === 'void' ? 2 : type === 'shrine' ? 1 : 0;
    const F = V3(MOON.x, 0, MOON.z).normalize();
    if (type === 'shrine' && shrineObj) {
      shrineObj.visible = true;
      shrineObj.position.set(c.x + F.x * 42, -34, c.z + F.z * 42);
      shrineObj.rotation.y = Math.atan2(-F.x, -F.z);
      shrineObj.scale.setScalar(2.45);
    } else if (type === 'void' && voidObj) {
      voidObj.visible = true;
      const bh = voidObj.userData.bh;
      bh.position.set(c.x + F.x * 52, 24, c.z + F.z * 52);
      bh.lookAt(player.pos.x, 12, player.pos.z);
      voidObj.position.set(0, 0, 0);
    } else if (type === 'hands') {
      for (const i of [0, 1]) {
        const g = giants.rigs[i]?.g; if (!g) continue;
        g.visible = true; g.position.set(c.x + F.x * 68, -60, c.z + F.z * 68);
        g.rotation.y = Math.atan2(-F.x, -F.z); g.scale.setScalar(1.45);
      }
    }
  },
  stopOppDomain() {
    el('void-overload')?.classList.remove('on');
    if (!this.oppDomain.on) return;
    this.oppDomain.on = false;
    if (!realm.on) {
      G.uRealm.value.w = -1; G.uRealmK.value = 0; G.uRealmType.value = 0;
      world.visible = true; moon.color.set(0xa9c4ff);
      if (shrineObj) shrineObj.visible = false;
      if (voidObj) voidObj.visible = false;
      giants.rigs.forEach(r => r.g.visible = false);
    }
  },
  updateOppDomain(dt) {
    const D = this.oppDomain; if (!D.on) return;
    D.t += dt;
    const t = D.t, c = D.c || this.opp?.pos || V3();
    if (!realm.on) {
      G.uRealmType.value = D.type === 'void' ? 2 : D.type === 'shrine' ? 1 : 0;
      G.uRealm.value.set(c.x, 0, c.z, 150 * Math.pow(clamp((t - .12) / 1.35), 2.2) + (t > .12 ? .1 : -1));
      G.uRealmK.value = smooth(.5, 1.4, t);
      if (t > 1.55) world.visible = false;
      if (D.type === 'shrine') {
        moon.color.setRGB(lerp(.66, 1, G.uRealmK.value), lerp(.77, .12, G.uRealmK.value), lerp(1, .10, G.uRealmK.value));
        if (shrineObj) {
          shrineObj.visible = true;
          shrineObj.position.y = lerp(-34, 0, easeOut(clamp((t - .2) / 1.25)));
          const ud = shrineObj.userData;
          if (ud?.halo) ud.halo.rotation.z -= dt * .22;
        }
        if (t > 1.1 && t < 9.1 && (D.slashT -= dt) <= 0) {
          D.slashT = .10;
          for (let i = 0; i < 5; i++) {
            if (i < 2) _v1.set(player.pos.x + rnd(-2.2, 2.2), rnd(.8, 2.6), player.pos.z + rnd(-2.2, 2.2));
            else _v1.set(c.x + rnd(-18, 18), rnd(.8, 4.5), c.z + rnd(-18, 18));
            const q = mesh('plane', fx.mat('cut'), _v1);
            q.material.uniforms.uCol.value.copy(i % 3 === 0 ? COL.white : COL.red);
            faceCam(q); q.rotateZ(rnd(TAU));
            const L = rnd(4.0, 8.2);
            fx.add(q, .17, z => { q.scale.set(L * easeOut(clamp(z * 3.5)), .38 * (1 - z), 1); q.material.uniforms.uK.value = 3.0 * (1 - z); });
          }
          sfx.shrineSlash(player.pos);
          feel.trauma = Math.max(feel.trauma, .18);
        }
      } else if (D.type === 'void') {
        moon.color.setRGB(lerp(.66, .75, G.uRealmK.value), lerp(.77, .94, G.uRealmK.value), 1);
        if (voidObj) {
          voidObj.visible = true;
          const ud = voidObj.userData;
          ud.bh.lookAt(player.pos.x, 12, player.pos.z);
          ud.accDisk.rotation.z -= dt * .18;
          ud.lensRing.rotation.z += dt * .09;
          for (let i = 0; i < ud.rings.length; i++) ud.rings[i].rotation.z += dt * (i % 2 ? -.16 : .12);
          for (const rb of ud.ribbons) rb.rotation.y += dt * rb.userData.spd;
          if (Math.random() < .85) {
            const ang = rnd(TAU), rad = rnd(5, 26);
            PT.add(player.pos.x + Math.cos(ang) * rad, rnd(.4, 15), player.pos.z + Math.sin(ang) * rad, 0, rnd(5, 13), 0, rnd(.45, 1.0), .14, .03, P_SPARK, COL.white, 9, COL.ice, 2.5, 1, { st: .45 });
          }
        }
        if (t > .25 && t < 8.65 && !this.clash.on && player.alive) {
          feel.aberr = Math.max(feel.aberr, .78);
          feel.blur = Math.max(feel.blur, .42);
        }
      } else {
        moon.color.setRGB(lerp(.66, 1, G.uRealmK.value), lerp(.77, .42, G.uRealmK.value), lerp(1, .20, G.uRealmK.value));
        for (const i of [0, 1]) {
          const r = giants.rigs[i]; if (!r) continue;
          r.g.visible = true;
          r.g.position.y = lerp(-46, 24, easeOut(clamp((t - .6) / 1.6))) + Math.sin(t * .8) * .5;
        }
      }
    }
    if (D.t > (D.type === 'hands' ? 7.0 : 9.4)) {
      if (!realm.on) { sfx.glass(); PU.uShard.value = .001; }
      this.stopOppDomain();
    }
  },
  spawnRemoteCast(m) {
    const caster = (m.fromSlot != null ? this.actors.get(m.fromSlot) : null) || this.opp;
    if (caster) { caster.castAnimT = .48; caster.castSign = m.k === 'sign' ? m.id : (parseInt(String(m.id).split('-')[0], 10) || 0); }
    const p = V3(m.p[0], m.p[1], m.p[2]), d = V3(m.d[0], m.d[1], m.d[2]).normalize();
    const tg = m.tg ? V3(m.tg[0], m.tg[1], m.tg[2]) : p.clone().addScaledVector(d, 22);
    const pct = m.pct ?? 1;
    const redFx = (q, r) => {
      const sh = mesh('sph', fx.mat('shell'), q); sh.material.uniforms.uCol.value.copy(COL.red); sh.material.uniforms.uPow.value = 2.0;
      fx.add(sh, .38, k => { sh.scale.setScalar(r * (.22 + .95 * easeOut(k))); sh.material.uniforms.uK.value = 5.2 * (1 - k) ** 1.4; });
      burst(34, q, { t: P_SPARK, a: COL.redHot, ka: 9, b: COL.red, kb: 2, s0: .05, s1: .12, e: .01, v0: 7, v1: 21, drag: 2.2, st: .55, l0: .28, l1: .78 });
      PT.add(q.x, q.y, q.z, 0, 0, 0, .22, r * 1.1, r * 2.3, P_GLOW, COL.redHot, 5, COL.red, 0, 1);
      decals.add(D_SHOCK, q.x, q.z, r * 2.5, .48, COL.red, 3.6); decals.add(D_CRACK, q.x, q.z, r * 1.5, 5, COL.red, Math.random());
      flashLight(q, COL.red, 190, .45); warp(q, .25, r * 2.0, 1.4, .42); shake(.42 * falloff(q)); sfx.boom(q, Math.min(2, r / 3.5));
    };
    if (m.k === 'melee') {
      if (caster) caster.castAnimT = .30;
      const style = m.slam ? 'slam' : m.id === 3 ? 'heavy' : m.id === 1 ? 'hook' : 'jab';
      sfx.punch(style);
      meleeSlashFx(p, d, style);
      if (m.bf) {
        const hitP = p.clone().addScaledVector(d, 2.4);
        blackFlashFx(hitP);
        sfx.blackFlash(hitP);
      } else if (m.slam) {
        const hitP = ground(p.clone().addScaledVector(d, 2.0));
        decals.add(D_SHOCK, hitP.x, hitP.z, 6.5, .5, COL.gold, 3.0);
        sfx.stomp(hitP);
      }
      return;
    }
    if (m.k === 'sub') {
      const oldP = m.old ? V3(m.old[0], 0, m.old[1]) : p.clone();
      substitutionFx(oldP);
      sfx.whoosh(oldP);
      return;
    }
    if (m.k === 'shinraFin') {
      spawnShinraSandstormFx(p.clone().setY(0));
      hud.announce('神羅', 'ĐẠI THẦN LA THIÊN CHINH!', 1.8, 'Sóng gió cát quét sạch chiến trường');
      return;
    }
    if (m.k === 'airchase') {
      burst(10, p, { t: P_SMOKE, a: COL.white, ka: 1.3, b: COL.dust, kb: .6, add: .15, s0: .35, s1: .75, e: 1.4, v0: 1, v1: 4, l0: .25, l1: .55 });
      sfx.dash();
      return;
    }
    if (m.k === 'sign') {
      const s = m.id;
      if (s === 0 && m.fuga) {
        sfx.fugaFire();
        const g = new THREE.Group();
        const shaft = mesh('cyl', fx.mat('beam'), null); shaft.material.uniforms.uCol.value.copy(COL.fire); shaft.material.uniforms.uCore.value.copy(COL.white); shaft.material.uniforms.uW.value = .65; shaft.scale.set(.24, .24, 3.6); shaft.position.z = -1.8; shaft.material.uniforms.uLen.value = 3.6;
        const head = mesh('ball', fx.mat('fire'), null, .55); head.material.uniforms.uCol.value.copy(COL.hot); head.position.z = 1.9;
        g.add(shaft, head); const pos = p.clone(), v = d.clone().multiplyScalar(48); g.position.copy(pos); g.lookAt(pos.clone().add(d));
        const boom = () => {
          const q = ground(pos).setY(.2); sfx.fugaBoom(q); fireBlast(q, 9.0);
          const pg = new THREE.Group(), core = mesh('cyl', fx.mat('beam'), null), outer = mesh('funnel', fx.mat('funnel'), null);
          core.rotation.x = -Math.PI / 2; core.material.uniforms.uCol.value.copy(COL.fire); core.material.uniforms.uCore.value.copy(COL.white); core.material.uniforms.uW.value = .95;
          outer.material.uniforms.uCol.value.copy(COL.fire); outer.material.uniforms.uCore.value.copy(COL.hot);
          pg.add(core, outer); pg.position.copy(q);
          fx.add(pg, 2.0, k => { const gr = easeOut(clamp(k * 6)), fd = 1 - smooth(.62, 1, k); core.scale.set(5 * gr, 5 * gr, 42 * gr); core.material.uniforms.uLen.value = 42; core.material.uniforms.uK.value = 2.8 * fd; outer.scale.set(9 * gr, 44 * gr, 9 * gr); outer.material.uniforms.uK.value = 1.45 * fd; });
        };
        fx.add(g, 1.4, (k, dt, f) => { pos.addScaledVector(v, dt); g.position.copy(pos); if (pos.y < .25 || Math.hypot(pos.x, pos.z) > ARENA + 4 || pos.distanceTo(tg) < 1.8) f.dead = true; }, boom);
      } else if (s === 0 && m.gouka) {
        sfx.goukaFire();
        const ballR = lerp(1.75, 3.35, pct);
        const g = new THREE.Group();
        const core = mesh('ball', fx.mat('goukaBall'), null, ballR); core.material.uniforms.uSeed.value = Math.random() * 10;
        const glow = mesh('sph', fx.mat('goukaGlow'), null, ballR * 1.42); glow.material.uniforms.uSeed.value = Math.random() * 10; glow.material.uniforms.uK.value = 1.35;
        g.add(core, glow);
        const pos = p.clone(), v = d.clone().multiplyScalar(23.0); g.position.copy(pos);
        const lt = flashLight(p, C(1, .50, .10), 250, 2.6, g.position, 3); const ltId = lt?.id;
        const boom = () => {
          if (lt && lt.id === ltId) lt.life = 0;
          const q = ground(pos, ARENA - 1.5);
          const R = 8.2 + 5.8 * pct;
          sfx.goukaBoom(q);
          spawnGoukaInferno(q, R, pct, false);
        };
        let rAge = 0;
        fx.add(g, 2.4, (k, dt, f) => {
          rAge += dt;
          pos.addScaledVector(v, dt); g.position.copy(pos);
          const curR = ballR * lerp(.42, 1, easeOut(clamp(rAge / .22)));
          core.scale.setScalar(curR); glow.scale.setScalar(curR * 1.42);
          PT.add(pos.x + rnd(-curR * .6, curR * .6), pos.y + rnd(-curR * .5, curR * .5), pos.z + rnd(-curR * .6, curR * .6), rnd(-2, 2), rnd(.6, 3.8), rnd(-2, 2), .45, curR * .65, .18, P_FLAME, COL.hot, 4.6, COL.ember, .7, .95);
          if (pos.y < .35 || Math.hypot(pos.x, pos.z) > ARENA + 4 || pos.distanceTo(tg) < ballR + 1.1) f.dead = true;
        }, boom);
      } else if (s === 0) {
        const m0 = mesh('ball', fx.mat('fire'), p.clone(), .34); m0.material.uniforms.uSeed.value = Math.random(); sfx.fire(p);
        const lt = flashLight(p, C(1, .46, .14), 52, 2, m0.position, 2); const ltId = lt?.id;
        const v = d.clone().multiplyScalar(34), pos = p.clone();
        fx.add(m0, 1.6, (k, dt, f) => { pos.addScaledVector(v, dt); m0.position.copy(pos); PT.add(pos.x + rnd(-.1, .1), pos.y + rnd(-.1, .1), pos.z + rnd(-.1, .1), rnd(-.6, .6), rnd(0, 1.2), rnd(-.6, .6), .35, .52, .12, P_FLAME, COL.hot, 3.6, COL.ember, .6, .9); if (pos.y < .2 || Math.hypot(pos.x, pos.z) > ARENA + 4 || pos.distanceTo(tg) < 1.2) f.dead = true; }, () => { if (lt && lt.id === ltId) lt.life = 0; fireBlast(pos, 3.5); });
      } else if (s === 1) {
        const end = tg.distanceTo(p) < 30 ? tg : p.clone().addScaledVector(d, 28);
        bolts.add(p, end, { w: .15, life: .22, col: COL.bolt, k: 4.5, jag: .045, forks: 2 });
        bolts.add(p, end, { w: .07, life: .16, col: COL.white, k: 3.5, jag: .075 });
        flashLight(end, C(.55, .74, 1), 65, .22); sfx.zap(p);
        burst(9, end, { t: P_SPARK, a: COL.white, ka: 8, b: COL.bolt, kb: 2, s0: .03, s1: .07, e: .01, v0: 3, v1: 10, g: 10, st: .5, l0: .2, l1: .5 });
      } else if (s === 2) {
        sfx.ice(p); const fd = V3(d.x, 0, d.z).normalize();
        for (let i = 0; i < 10; i++) after(i * .032, () => {
          const q = ground(V3(p.x + fd.x * (2.0 + i * 1.4), 0, p.z + fd.z * (2.0 + i * 1.4)));
          iceBurst(q, 3, .45, .9 + i * .09, 1.5 + i * .1, 2.3);
          decals.add(D_FROST, q.x, q.z, 2.6, 4.5, COL.frost);
          burst(4, V3(q.x, .5, q.z), { t: P_SHARD, a: COL.ice, ka: 1.6, b: COL.frost, kb: .8, add: .5, s0: .05, s1: .11, e: .03, v0: 2, v1: 6, g: 10, l0: .35, l1: .75, up: 1 });
        });
      } else if (s === 3) {
        sfx.woodCrack(p); const fd = V3(d.x, 0, d.z).normalize();
        for (let i = 0; i < 8; i++) after(i * .038, () => {
          const q = ground(V3(p.x + fd.x * (2.0 + i * 1.9), 0, p.z + fd.z * (2.0 + i * 1.9)));
          const h = 2.2 + i * .22, sp = buildWoodSpike(h, .34 + i * .025);
          sp.position.set(q.x, -h, q.z); decals.add(D_CRACK, q.x, q.z, 2.2, 4, COL.wood, Math.random());
          fx.add(sp, 1.5, k => { sp.position.y = lerp(-h, -.15, easeOut(clamp(k * 6))) - smooth(.72, 1, k) * h * .95; });
        });
      } else if (s === 5) {
        sfx.wind(p); const c = mesh('cres', fx.mat('cres'), p.clone(), 1.3); c.material.uniforms.uCol.value.copy(COL.wind);
        const pos = p.clone(), v = d.clone().multiplyScalar(38);
        fx.add(c, .75, (k, dt) => { pos.addScaledVector(v, dt); c.position.copy(pos); c.lookAt(pos.clone().add(v)); c.scale.setScalar(1.2 + k * .75); c.material.uniforms.uK.value = Math.min(1, (1 - k) * 4); });
      } else if (s === 6) {
        // Full Thương (Lapse: Blue) black hole sphere + swirling disks + inward particles!
        sfx.voidOpen();
        const pw = pct >= .28 ? 1.15 + pct * 1.15 : 1.0;
        const g = new THREE.Group(), b = mesh('sph', fx.mat('hole'), null, .36), dk1 = mesh('plane', fx.mat('disk'), null, 1.7), dk2 = mesh('plane', fx.mat('disk'), null, 1.5);
        g.position.copy(p); g.add(b, dk1, dk2);
        const tgt = tg.clone(); tgt.y = Math.max(1.35, Math.min(tgt.y, 3.2)); clampArena(tgt, ARENA + 1);
        const D = Math.max(2, p.distanceTo(tgt)), w = warp(g.position, 1.0, 1.0, 1, 4, 1), lt = flashLight(p, C(.6, .28, 1), 65, 4, g.position, 2);
        fx.add(g, D / 17 + 2.3, (k, dt, f) => {
          const mv = clamp(f.t / (D / 17)); if (mv < 1 || !f.fix) { g.position.lerpVectors(p, tgt, mv); if (mv >= 1) f.fix = true; }
          const sc = (f.fix ? 1 + .7 * easeOut(clamp((f.t - D / 17) * 3)) : .62) * (1 - smooth(.95, 1, k) * .85);
          b.scale.setScalar(.36 * sc * pw); faceCam(dk1); dk1.rotateX(1.18); dk1.scale.setScalar(1.95 * sc * pw); faceCam(dk2); dk2.scale.setScalar(1.15 * sc * pw); w.r0 = w.r1 = .62 * sc * pw;
          for (let i = 0; i < 2; i++) { dirR(_d); const r = rnd(1.5, 4.5) * sc; PT.add(g.position.x + _d.x * r, g.position.y + _d.y * r * .7, g.position.z + _d.z * r, g.position.x, g.position.y, g.position.z, rnd(.35, .7), .05, .10, P_SPARK, COL.void, 2, COL.voidHot, 7, 1, { turb: -.55, st: .10 }); }
        }, () => { w.dead = true; if (lt) lt.life = 0; voidBlast(g.position.clone(), 5.4 * pw); });
      } else if (s === 7) {
        if (pct >= .28) {
          const c = p.clone().addScaledVector(V3(d.x, 0, d.z).normalize(), 2.2); c.y = 1.35;
          redFx(c, 6.5 + pct * 4.5);
        } else {
          const g = new THREE.Group(), core = mesh('sph', fx.mat('hole'), null, .26), aura = mesh('ball', fx.mat('fire'), null, .36);
          core.material.uniforms.uCol.value.copy(COL.redHot); aura.material.uniforms.uCol.value.copy(COL.red); g.add(aura, core);
          const pos = p.clone(), v = d.clone().multiplyScalar(42); g.position.copy(pos); sfx.fire(p);
          const lt = flashLight(p, COL.red, 64, 2, g.position, 2);
          fx.add(g, 1.4, (k, dt, f) => { pos.addScaledVector(v, dt); g.position.copy(pos); PT.add(pos.x, pos.y, pos.z, rnd(-1, 1), rnd(-1, 1), rnd(-1, 1), .24, .30, .04, P_SPARK, COL.redHot, 6, COL.red, .8, 1); if (pos.y < .2 || Math.hypot(pos.x, pos.z) > ARENA + 4 || pos.distanceTo(tg) < 1.3) f.dead = true; }, () => { if (lt) lt.life = 0; redFx(pos, 4.4); });
        }
      }
    } else if (m.k === 'fuse') {
      const id = m.id, qg = ground(tg);
      if (id === '6-7') {
        sfx.purpleFire();
        const coreSc = 1.6 + pct * 1.8, spd = 25 + pct * 8;
        const g = new THREE.Group(), core = mesh('sph', fx.mat('hole'), null, coreSc), inner = mesh('sph', fx.mat('shell'), null, coreSc * 1.24), sh = mesh('sph', fx.mat('shell'), null, coreSc * 1.58), d1 = mesh('plane', fx.mat('disk'), null, coreSc * 2.85), d2 = mesh('plane', fx.mat('disk'), null, coreSc * 2.35);
        core.material.uniforms.uCol.value.copy(COL.purpleHot); inner.material.uniforms.uCol.value.copy(COL.white); sh.material.uniforms.uCol.value.copy(COL.purple); d1.material.uniforms.uCol.value.copy(COL.purple); d1.material.uniforms.uCore.value.copy(COL.purpleHot); d2.material.uniforms.uCol.value.copy(COL.purpleHot); d2.material.uniforms.uCore.value.copy(COL.white);
        g.add(core, inner, sh, d1, d2); const cur = p.clone().addScaledVector(d, 1.4); g.position.copy(cur);
        const lt = flashLight(cur, COL.purple, 380, 3.0, g.position, 3), w = warp(g.position, 1.4, 2.8, 1.8, 2.5, 1);
        let tr = 0;
        fx.add(g, 2.4, (k, dt, f) => {
          if (Math.hypot(cur.x, cur.z) > ARENA + 10) { f.dead = true; return; }
          cur.addScaledVector(d, spd * dt); g.position.copy(cur);
          faceCam(d1); d1.rotateZ(G.uReal.value * 13); faceCam(d2); d2.rotateX(1.05); d2.rotateZ(-G.uReal.value * 16);
          if (Math.random() < .8) bolts.add(cur.clone().add(dirR(V3()).multiplyScalar(coreSc * 1.4)), cur.clone().add(dirR(V3()).multiplyScalar(coreSc * 1.4)), { w: .18, life: .11, col: COL.purpleHot, k: 6 });
          if ((tr -= dt) <= 0) { tr = .09; const zp = ground(cur); decals.add(D_CRACK, zp.x, zp.z, 5.2, 4, COL.purple, Math.random()); decals.add(D_SCORCH, zp.x, zp.z, 4.6, 4, COL.purple); }
        }, () => { w.dead = true; if (lt) lt.life = 0; voidBlast(cur.clone(), 6.8 + pct * 5.2, COL.purple, COL.purpleHot); });
      } else if (id === '5-6') {
        sfx.rasenThrow(); const sc = 1.0 + pct * .75, proj = mkRasenMesh(sc), pos = p.clone(), v = d.clone().multiplyScalar(26 + pct * 10);
        proj.position.copy(pos);
        fx.add(proj, 1.35, (k, dt, f) => { pos.addScaledVector(v, dt); proj.position.copy(pos); proj.rotation.y += dt * 48; if (pos.y < .2 || Math.hypot(pos.x, pos.z) > ARENA + 4 || pos.distanceTo(tg) < 1.6) f.dead = true; }, () => {
          const dp = ground(pos).setY(1.4), R = 7.8 + pct * 5.2, dur = 2.6 + pct * 1.4; sfx.rasenExpand(dp);
          const dg = new THREE.Group(), dome = mesh('sph', fx.mat('shell'), null), inner = mesh('sph', fx.mat('hole'), null), disk = mesh('plane', fx.mat('disk'), null), cs = mkRasenMesh(1.6 + pct);
          dome.material.uniforms.uCol.value.copy(COL.ice); inner.material.uniforms.uCol.value.copy(COL.white); disk.material.uniforms.uCol.value.copy(COL.wind); disk.rotation.x = Math.PI / 2;
          dg.add(dome, inner, disk, cs); dg.position.copy(dp); decals.add(D_SHOCK, dp.x, dp.z, R * 2.4, .65, COL.ice, 3.6);
          fx.add(dg, dur, (k, dt) => {
            const gr = easeOut(clamp(k * 6)), fd = 1 - smooth(.82, 1, k);
            dome.scale.setScalar(R * gr); dome.material.uniforms.uK.value = 2.8 * fd; inner.scale.setScalar(R * .22 * gr); disk.scale.setScalar(R * 1.1 * gr); disk.rotation.z += dt * 14; cs.rotation.y += dt * 40; cs.scale.setScalar(gr * fd);
            if (Math.random() < .75) { const q = mesh('plane', fx.mat('cut'), V3(dp.x + rnd(-R, R) * .65, Math.max(.4, dp.y + rnd(-1, 3.5)), dp.z + rnd(-R, R) * .65)); q.material.uniforms.uCol.value.copy(COL.ice); faceCam(q); q.rotateZ(rnd(TAU)); fx.add(q, .14, z => { q.scale.set(4 * easeOut(clamp(z * 3)), .3 * (1 - z), 1); q.material.uniforms.uK.value = 2.2 * (1 - z); }); }
          }, () => voidBlast(dp.clone(), R * .9, COL.ice, COL.white));
        });
      } else if (id === '1-7') {
        sfx.kirinCharge(); const kirin = buildKirinDragon(), dragon = kirin.grp, from = V3(qg.x + 8, 48, qg.z - 8);
        const pathPt = (u, out) => { const e = u * u; return out.set(lerp(from.x, qg.x, e) + Math.sin(u * TAU * 1.35) * (1 - u) * 6.5, lerp(from.y, 1.0, e), lerp(from.z, qg.z, e) + Math.cos(u * TAU * 1.1) * (1 - u) * 4.5); };
        const hp = V3(), hn = V3(), sp = V3(), sn = V3();
        fx.add(dragon, 1.02, (k, dt, f) => {
          const t = clamp((f.t - .38) / .62); dragon.visible = t > 0; if (t <= 0) return;
          pathPt(t, hp); pathPt(Math.min(1, t + .04), hn); kirin.head.position.copy(hp); kirin.head.lookAt(hn);
          for (let i = 0; i < kirin.segs.length; i++) { const st = Math.max(0, t - (i + 1) * .042); pathPt(st, sp); pathPt(Math.min(1, st + .04), sn); kirin.segs[i].position.copy(sp); kirin.segs[i].lookAt(sn); }
        }, () => { kirin.dispose(); sfx.kirinStrike(qg); for (let i = 0; i < 6; i++) bolts.add(V3(qg.x + rnd(-7, 7), 46, qg.z + rnd(-7, 7)), V3(qg.x, .1, qg.z), { w: .75, life: .5, col: i % 2 ? COL.bolt : COL.white, k: 6.5, forks: 3 }); voidBlast(V3(qg.x, .8, qg.z), 10.0, COL.bolt, COL.white); });
      } else if (id === '0-7') {
        sfx.amaterasuFire(p);
        if (pct >= .45) {
          const T = .95 + pct * .4, g = new THREE.Group(), outer = mesh('cyl', fx.mat('beam'));
          outer.material.uniforms.uCol.value.copy(COL.amaterasuEdge); outer.material.uniforms.uCore.value.copy(COL.ink); outer.material.uniforms.uW.value = 1.0;
          g.add(outer); const L = 42, q = p.clone().addScaledVector(d, L); g.position.copy(p); g.lookAt(q);
          fx.add(g, T, (k, dt, f) => { const en = Math.min(1, f.t * 10) * (1 - smooth(.82, 1, k)); outer.scale.set(1.4 * en, 1.4 * en, L); outer.material.uniforms.uLen.value = L; outer.material.uniforms.uK.value = 2.8 * en; });
        } else {
          const fd = V3(d.x, 0, d.z).normalize();
          for (let w = 0; w < 7; w++) after(w * .075, () => {
            for (let i = 0; i < 10; i++) { const a = Math.atan2(fd.x, fd.z) + rnd(-.6, .6), s = rnd(10, 22); PT.add(p.x + Math.sin(a), rnd(.5, 1.9), p.z + Math.cos(a), Math.sin(a) * s, rnd(0, 2), Math.cos(a) * s, .85, .95, 2.2, P_INK, COL.ink, 1, COL.ink, 1, 0); if (i % 2 === 0) PT.add(p.x + Math.sin(a), rnd(.5, 1.9), p.z + Math.cos(a), Math.sin(a) * s, rnd(.2, 2.2), Math.cos(a) * s, .7, .75, 1.4, P_FLAME, COL.amaterasuEdge, 2.8, COL.ink, .6, .7); }
            const dp = ground(V3(p.x + fd.x * (3.5 + w * 2), 0, p.z + fd.z * (3.5 + w * 2))); decals.add(D_SCORCH, dp.x, dp.z, 3.8, 6, COL.amaterasuEdge);
          });
        }
      } else if (id === '0-1') {
        const T = 1.45, g = new THREE.Group(), a = mesh('cyl', fx.mat('beam')), b = mesh('cyl', fx.mat('beam'));
        a.material.uniforms.uCol.value.set(1, .22, .05); a.material.uniforms.uCore.value.set(1, .8, .55); b.material.uniforms.uCol.value.set(.5, .62, 1); b.material.uniforms.uCore.value.set(1, 1, 1); b.material.uniforms.uW.value = .9;
        g.add(a, b); sfx.beam(T); const L = 34, q = p.clone().addScaledVector(d, L); g.position.copy(p); g.lookAt(q);
        fx.add(g, T, (k, dt, f) => { const en = Math.min(1, f.t * 9) * (1 - smooth(.86, 1, k)); a.scale.set(.62 * en, .62 * en, L); b.scale.set(.30 * en, .30 * en, L); a.material.uniforms.uLen.value = b.material.uniforms.uLen.value = L; });
      } else if (id === '0-5') {
        const cp = ground(p.clone().addScaledVector(V3(d.x, 0, d.z).normalize(), 4)), g = new THREE.Group();
        const Ls = [[1.7, 8.5], [1.15, 9.5], [2.5, 6.0]].map(([r, h], i) => { const fm = mesh('funnel', fx.mat('funnel')); fm.material.uniforms.uSeed.value = i * .37; fm.scale.set(r, h, r); g.add(fm); return fm; });
        g.position.copy(cp); sfx.cyclone(5.2); const v = V3(d.x, 0, d.z).normalize().multiplyScalar(4.8);
        fx.add(g, 5.2, (k, dt) => { cp.addScaledVector(v, dt); clampArena(cp); g.position.copy(cp); const en = smooth(0, .07, k) * (1 - smooth(.88, 1, k)); g.scale.set(en, .3 + .7 * en, en); Ls.forEach(x => x.material.uniforms.uK.value = en * 1.1); });
      } else if (id === '0-6') {
        decals.add(D_SEAL, qg.x, qg.z, 15, 1.8, COL.fire, 1.5); sfx.summon();
        const g = new THREE.Group(), r1 = mesh('ball', fx.mat('fire'), null, 2.0), r2 = mesh('ball', fx.mat('fire'), null, 1.55); r2.material.uniforms.uCol.value.set(.9, .16, .40); g.add(r2, r1);
        const from = V3(qg.x - MOON.x * 26 + 8, 46, qg.z + 4);
        fx.add(g, 1.18, (k, dt, f) => { const t = clamp((f.t - .38) / .80); g.visible = t > 0; g.position.lerpVectors(from, qg, t * t); }, () => { fireBlast(V3(qg.x, .5, qg.z), 8.2); voidBlast(V3(qg.x, .8, qg.z), 6); });
      } else if (id === '1-3') {
        sfx.mokutonVoice(); const wd = buildWoodDragon(), dragon = wd.grp;
        const pathPt = (u, out) => { const ang = u * TAU * 1.4, rad = (1 - u * .45) * 4.5; return out.set(lerp(p.x, qg.x, u) + Math.cos(ang) * rad, .8 + Math.sin(u * Math.PI) * 5.2, lerp(p.z, qg.z, u) + Math.sin(ang) * rad); };
        const hp = V3(), hn = V3(), sp = V3(), sn = V3();
        fx.add(dragon, 1.6, k => { pathPt(k, hp); pathPt(Math.min(1, k + .04), hn); wd.head.position.copy(hp); wd.head.lookAt(hn); for (let i = 0; i < wd.segs.length; i++) { const st = Math.max(0, k - (i + 1) * .05); pathPt(st, sp); pathPt(Math.min(1, st + .04), sn); wd.segs[i].position.copy(sp); wd.segs[i].lookAt(sn); } }, () => { wd.dispose(); sfx.woodCrack(qg); decals.add(D_CRACK, qg.x, qg.z, 10, 5, COL.wood, Math.random()); });
      } else if (id === '1-5' || id === '1-6') {
        sfx[id === '1-6' ? 'chidori' : 'step'](); const B = clampArena(p.clone().addScaledVector(V3(d.x, 0, d.z).normalize(), 13.5), ARENA - .6); B.y = 1.2;
        for (let i = 0; i < 4; i++) bolts.add(p, B, { w: .22 - i * .03, life: .45, col: i % 2 ? COL.white : COL.bolt, k: 5, forks: 2 });
        flashLight(B, COL.bolt, 220, .4);
      } else if (id === '1-2') {
        sfx.summon(); for (let i = 0; i < 4; i++) after(.35 + i * .09, () => { const q = ground(V3(qg.x + rnd(-4, 4), 0, qg.z + rnd(-4, 4))); strike(q, COL.ice, .42); iceBurst(q, 5, 1.0, .9, 2.2, 2.5); });
      } else if (id === '0-3' || id === '2-3') {
        sfx.mokutonVoice();
        for (let i = 0; i < 10; i++) after(i * .035, () => {
          const a = i / 10 * TAU, rr = rnd(1.8, 7.5), q = ground(V3(qg.x + Math.cos(a) * rr, 0, qg.z + Math.sin(a) * rr)), h = rnd(3.2, 5.8);
          const sp = buildWoodSpike(h, .44, { flower: id === '0-3' }); sp.position.set(q.x, -h, q.z);
          if (id === '2-3') { decals.add(D_FROST, q.x, q.z, 3.6, 5, COL.frost); iceBurst(q, 2, .6, .8, 1.6, 2.4); }
          fx.add(sp, 3.2, k => { sp.position.y = lerp(-h, -.1, easeOut(clamp(k * 6))) - smooth(.82, 1, k) * h; });
        });
      } else if (id === '2-5') {
        sfx.blizzard(); const fd = V3(d.x, 0, d.z).normalize();
        for (let i = 0; i < 16; i++) after(i * .03, () => { const a = Math.atan2(fd.x, fd.z) + rnd(-.6, .6), dist = 3 + i * .8, q = ground(V3(p.x + Math.sin(a) * dist, 0, p.z + Math.cos(a) * dist)); iceBurst(q, 2, .5, .6, 1.5, 2.8); decals.add(D_FROST, q.x, q.z, 4, 5, COL.frost); });
      } else if (id === '2-6') {
        sfx.stopTime(); const sh = mesh('sph', fx.mat('shell'), p.clone()); sh.material.uniforms.uCol.value.copy(COL.ice); fx.add(sh, .8, k => { sh.scale.setScalar(1 + 40 * easeOut(k)); sh.material.uniforms.uK.value = 2.4 * (1 - k); });
      } else if (id === '2-7' || id === '5-7') {
        if (id === '2-7') { sfx.ice(p); iceBurst(ground(p), 12, 4.2, .8, 2.0, 2.0); after(.3, () => redFx(p.clone().setY(1.2), 11.5)); }
        else { sfx.implode(p); sfx.wind(p); redFx(p.clone().setY(1.3), 15); }
      } else if (id === '3-5' || id === '3-6' || id === '3-7') {
        sfx.mokutonVoice();
        for (let i = 0; i < 6; i++) after(i * .07, () => { const q = ground(V3(qg.x + rnd(-5, 5), 0, qg.z + rnd(-5, 5))); decals.add(D_SHOCK, q.x, q.z, 7, .5, COL.gold, 3); decals.add(D_CRACK, q.x, q.z, 5, 4, COL.wood, Math.random()); sfx.slam(q); });
        if (id === '3-7') after(.6, () => redFx(V3(qg.x, 1.2, qg.z), 12));
      } else if (id === '0-2') {
        sfx.rumble();
        for (let i = 0; i < 4; i++) after(.35 + i * .08, () => { const q = ground(V3(qg.x + rnd(-3.5, 3.5), 0, qg.z + rnd(-3.5, 3.5))); const pil = mesh('cyl', fx.mat('pillar'), q); pil.rotation.x = -Math.PI / 2; fx.add(pil, 1.1, k => { pil.scale.set(1.1 + k * .8, 1.1 + k * .8, 9.5 * easeOut(clamp(k * 4))); pil.material.uniforms.uK.value = 1.5 * (1 - smooth(.55, 1, k)); }); sfx.geyser(q); });
      } else {
        sfx.boom(qg, 1.2); fireBlast(qg, 4.5);
      }
    }
  },
  applyNpcSnapshot(m) {
    if (this.isHost || !this.active) return;
    if (typeof m.mt === 'number') this.matchT = m.mt;
    if (Array.isArray(m.cs)) {
      for (let i = 0; i < m.cs.length && i < this.camps.length; i++) {
        const [st, rt] = m.cs[i];
        this.camps[i].state = st === 0 ? 'idle' : st === 1 ? 'active' : 'respawn';
        this.camps[i].respawnT = rt;
      }
    }
    const seen = new Set();
    let bossRef = null;
    for (const a of (m.list || [])) {
      const [id, kc, x, y, z, yaw, hp, hpMax, sc, ci, dead] = a;
      seen.add(id);
      let e = this.npcMap.get(id);
      if (!e && !dead) {
        const kind = KIND_CODE[kc] || 'husk';
        e = new Yokai(kind, V3(x, y, z));
        e.hp = hp; e.hpMax = hpMax; e.pvpNpcId = id; e.pvpCamp = ci >= 0 ? ci : null; e.pvpBoss = kind === 'boss';
        e.st = ST_CODE[sc] || 'chase'; e.net = { x, y, z, yaw };
        yok.push(e); this.npcMap.set(id, e);
      }
      if (e) {
        e.net = { x, y, z, yaw }; e.hp = hp; e.hpMax = hpMax; e.st = ST_CODE[sc] || 'chase';
        if (dead && !e.dead) {
          e.dead = true; e.st = 'dead'; e.t = 0;
          const c = e.center(), s = e.K.s;
          burst(14 * s | 0, c, { t: P_INK, a: COL.ink, ka: 1, b: COL.ink, kb: 1, add: 0, s0: .2 * s, s1: .55 * s, e: .65 * s, v0: 1.5, v1: 6.5, g: 11, l0: .45, l1: 1.0, r: .3 * s });
          burst(18 * s | 0, c, { t: P_GLOW, a: COL.fire, ka: 6, b: COL.deep, kb: 1, s0: .04, s1: .10, e: .01, v0: .4, v1: 3.2, g: -1.6, turb: .7, l0: .7, l1: 1.8, r: .55 * s });
          decals.add(D_SCORCH, e.pos.x, e.pos.z, 1.3 * s, 7, COL.void, 0);
          sfx.kill(c, s); flashLight(c, COL.fire, 22 * s, .32);
        }
        if (e.pvpBoss && !e.dead) bossRef = e;
      }
    }
    for (const [id, e] of this.npcMap.entries()) {
      if (!seen.has(id)) {
        scene.remove(e.root); e.dispose?.();
        const idx = yok.indexOf(e); if (idx >= 0) yok.splice(idx, 1);
        this.npcMap.delete(id);
      }
    }
    game.boss = bossRef;
    el('bossbar').classList.toggle('on', !!bossRef);
  },
  onRel(m, pid = 'host') {
    if (!m || !m.t) return;
    const cInfo = this.isHost ? this.clients.get(pid) : null;
    const fromSlot = m.fromSlot != null ? m.fromSlot : (cInfo?.slot ?? 2);
    const fromTeam = this.slots[fromSlot]?.team ?? (fromSlot < 2 ? 0 : 1);
    if (m.t === 'hello') {
      if (this.isHost) {
        const name = (m.name || 'Player').slice(0, 16);
        const activeSlots = this.mode === '1v1' ? [2, 0] : [2, 1, 3, 0];
        let assigned = activeSlots.find(i => this.slots[i].kind === 'empty');
        if (assigned == null) assigned = activeSlots.find(i => this.slots[i].kind === 'bot');
        if (assigned == null) {
          this.send({ t: 'roomFull' }, pid);
          this.clients.delete(pid);
          setTimeout(() => { try { cInfo?.rel?.close(); } catch {} try { cInfo?.fast?.close(); } catch {} }, 150);
          return;
        }
        this.slots[assigned] = { slot: assigned, team: assigned < 2 ? 0 : 1, kind: 'human', pid, name };
        if (cInfo) { cInfo.slot = assigned; cInfo.name = name; }
        this.oppName = name;
        this.send({ t: 'helloAck', name: this.myName, slot: assigned, team: this.slots[assigned].team, mode: this.mode, mapId: this.mapId, slots: this.slots }, pid);
        this.broadcastLobby();
        this.renderLobby();
        this.setStatus(`${name} đã vào phòng! (${this.slots.filter(s => s.kind !== 'empty').length} người)`);
      }
    } else if (m.t === 'helloAck') {
      this.oppName = (m.name || 'Host').slice(0, 16);
      this.mySlot = m.slot ?? 2; this.myTeam = m.team ?? 1;
      this.mode = m.mode || this.mode; this.mapId = m.mapId || this.mapId;
      if (m.slots) this.slots = m.slots;
      this.renderLobby();
      this.setStatus(`Đã vào phòng của ${this.oppName} (Đội ${this.myTeam === 0 ? 'Xanh' : 'Đỏ'})! Đang chờ chủ phòng bấm Bắt đầu...`);
    } else if (m.t === 'roomFull') {
      this.disconnect();
      this.setStatus('Phòng đã đầy!', true);
    } else if (m.t === 'lobbySync') {
      this.mode = m.mode || this.mode; this.mapId = m.mapId || this.mapId;
      if (m.slots) {
        this.slots = m.slots;
        const me = this.slots.find(s => s.pid === this.myPid);
        if (me) { this.mySlot = me.slot; this.myTeam = me.team; }
      }
      this.renderLobby();
    } else if (m.t === 'swapReq' && this.isHost) {
      this.swapTeam(fromSlot);
    } else if (m.t === 'startMatch') {
      this.startMatch(m);
    } else if (m.t === 'st') {
      this.onFast(m.a, pid);
    } else if (m.t === 'npcs') {
      this.applyNpcSnapshot(m);
    } else if (m.t === 'ping') {
      this.send({ t: 'pong', ts: m.ts }, this.isHost ? pid : null);
    } else if (m.t === 'pong') {
      this.ping = Math.max(1, Math.round(performance.now() - m.ts));
      const pe = el('pvp-ping'); if (pe) { pe.textContent = `Độ trễ: ${this.ping} ms`; pe.style.color = this.ping < 60 ? '#7ee8a2' : this.ping < 130 ? '#ffd26a' : '#ff6b6b'; }
    } else if (m.t === 'hit') {
      if (this.isHost && m.toSlot != null && m.toSlot !== this.mySlot) { this.routeHit(m, m.toSlot); return; }
      this.applyLocalHit(m);
    } else if (m.t === 'parried') {
      if (this.isHost && m.toSlot != null && m.toSlot !== this.mySlot) {
        const ba = this.actors.get(m.toSlot);
        if (ba?.isBot && !ba.dead) {
          ba.stun = Math.max(ba.stun, 1.35);
          ba.guardOn = false; ba.botGuardT = 0; ba.botWindupT = 0;
          return;
        }
        const s = this.slots[m.toSlot]; if (s?.pid) this.send(m, s.pid);
        return;
      }
      if (!this.roundLive || !player.alive) return;
      player.stunT = Math.max(player.stunT || 0, .95);
      shake(.38); feel.aberr = Math.max(feel.aberr, .75);
      sfx.parry(player.pos);
      hud.hint('Bị đối thủ Phản Đòn! (Choáng 0.95s)', 1.5);
    } else if (m.t === 'force') {
      if (this.isHost && m.toSlot != null && m.toSlot !== this.mySlot) {
        const a = this.actors.get(m.toSlot);
        if (a?.isBot) { a.imp.x += clamp(m.fx || 0, -24, 24); a.imp.z += clamp(m.fz || 0, -24, 24); return; }
        const s = this.slots[m.toSlot]; if (s?.pid) this.send(m, s.pid); return;
      }
      if (!this.roundLive || !player.alive) return;
      player.imp.x += clamp(m.fx || 0, -24, 24);
      player.imp.z += clamp(m.fz || 0, -24, 24);
      if (m.fy) player.vy += clamp(m.fy, -8, 8);
      if (m.tag === 'pull') player.pullT = .28;
    } else if (m.t === 'timeStop' || m.t === 'timeSlow') {
      const dur = Math.min(4.0, m.dur || 3.2);
      if (this.isHost) {
        for (const b of this.actors.values()) if (b.isBot && !b.dead && b.pvpSlot !== fromSlot) b.timeStoppedT = Math.max(b.timeStoppedT || 0, dur);
        for (const [cpid, c] of this.clients.entries()) {
          if (cpid === pid) continue;
          if (c.rel?.open) try { c.rel.send({ t: 'timeStop', dur, fromSlot }); } catch {}
        }
      }
      if (!this.roundLive || !player.alive || fromSlot === this.mySlot) return;
      player.timeStoppedT = Math.max(player.timeStoppedT || 0, dur);
      sfx.stopTime();
      hud.announce('時', 'NGƯNG ĐỌNG THỜI GIAN!', 1.6, 'Bị đóng băng mọi hành động');
    } else if (m.t === 'npcHit') {
      if (this.roundLive && player.alive) hitPlayer(m.d || 18, m.from ? V3(m.from[0], 0, m.from[1]) : null);
    } else if (m.t === 'npcOrb') {
      if (!this.active) return;
      const p = V3(m.p[0], m.p[1], m.p[2]), v = V3(m.v[0], m.v[1], m.v[2]);
      const g = new THREE.Group(), b = mesh('sph', fx.mat('hole'), null, .24), r = mesh('plane', fx.mat('disk'), null, .82);
      b.material.uniforms.uCol.value.copy(COL.blood); r.material.uniforms.uCol.value.copy(COL.blood); g.add(b, r); g.position.copy(p); scene.add(g);
      orbs.push({ p, v, m: g, r, life: 4.5, dmg: m.d || 16, s: .24, from: null, col: COL.blood });
    } else if (m.t === 'bossStrikes') {
      if (this.active) this.runBossStrikes(m.pts || [], m.d || 22);
    } else if (m.t === 'bossAnn') {
      hud.announce('魔', m.msg || 'BOSS!', 2.6, m.sub || ''); shake(.6);
    } else if (m.t === 'npcDmg' && this.isHost) {
      const e = this.npcMap.get(m.id);
      if (e && !e.dead) {
        let d = m.d || 10;
        if (e.pvpBoss && this.bossNerfMult > 1) d *= this.bossNerfMult;
        else if (e.pvpBoss && d > 650) d = 650;
        this.onNpcDamaged(e, d, fromSlot);
        e.hp -= d; e.u.uHit.value = 1;
        if (m.st && !e.pvpBoss) e.stun = Math.max(e.stun, m.st * (e.K.boss ? .1 : .45));
        if (m.bn) e.burn = Math.max(e.burn, m.bn);
        if (m.fr && !e.K.boss) { e.froze = Math.max(e.froze, m.fr * .65); e.u.uIce.value = 1; }
        if (e.hp <= 0) { e.pvpKiller = fromSlot; kill(e, {}); }
      }
    } else if (m.t === 'npcKillBonus') {
      player.realm = Math.min(100, player.realm + (realm.on ? 0 : 3.2 * (m.score || 1) * mods.realm));
      player.chain++; player.chainT = 4;
    } else if (m.t === 'campClear') {
      hud.hint(`${m.wName} ăn bãi ${this.camps[m.ci]?.name || ''} (${m.wh}-${m.wc})!`, 3.2);
    } else if (m.t === 'grantDraft') {
      this.queueDraft(m.src || 'camp');
    } else if (m.t === 'bossDead') {
      this.bossDone = true; game.boss = null; el('bossbar').classList.remove('on');
      const iWon = m.winTeam === this.myTeam;
      hud.announce('覇', `${m.wName} HẠ BOSS!`, 2.6, iWon ? 'Chọn ngay 1 Lãnh Địa VIP!' : 'Đội địch đang chọn Lãnh Địa VIP...');
      if (iWon) this.openVipDomainPick();
    } else if (m.t === 'vipAssign') {
      if (this.isHost) this.sendExcept(m, pid);
      if (m.winTeam != null && m.winTeam === this.myTeam) {
        this.oppDom = m.dom || this.oppDom;
        this.claimVipDomain(m.oppDom || m.dom, false);
      } else {
        this.oppDom = m.oppDom || this.oppDom;
        this.claimVipDomain(m.dom, false);
      }
    } else if (m.t === 'cast') {
      if (this.isHost) this.sendExcept(m, pid);
      if (this.active) this.spawnRemoteCast(m);
    } else if (m.t === 'domain') {
      if (this.isHost) this.sendExcept(m, pid);
      const dn = m.d === 'void' ? 'Vô Lượng Không Xứ' : m.d === 'shrine' ? 'Phục Ma Ngự Trù Tử' : 'Lãnh Địa Nhiều Tay';
      if (fromTeam === this.myTeam) {
        hud.hint(`Đồng đội mở ${dn}!`, 2.2);
        return;
      }
      this.startOppDomain(m.d, fromSlot);
      hud.announce('敵', `Đội địch mở ${dn}!`, 2.4, player.realm >= 100 ? 'Bấm Q ngay để ĐỌ LÃNH ĐỊA!' : 'Né tránh cho đến khi lãnh địa kết thúc!');
      if (m.d === 'void') sfx.voidOpenDomain(); else if (m.d === 'shrine') sfx.shrineOpen(); else sfx.realm();
      shake(.55);
    } else if (m.t === 'clashStart') {
      if (this.isHost) this.sendExcept(m, pid);
      if (fromTeam !== this.myTeam) this.startClash(player.domainType || 'hands', m.d, false, fromSlot);
    } else if (m.t === 'clashTap') {
      if (this.isHost) this.sendExcept(m, pid);
      if (this.clash.on && fromTeam !== this.myTeam) this.clash.opp += (m.p || 3.2);
    } else if (m.t === 'teamLives') {
      if (Array.isArray(m.slotLives)) this.slotLives = m.slotLives;
      if (Array.isArray(m.lives)) this.teamLives = m.lives;
      this.applyTeamLivesUI(m.team, m.slot, m.name);
    } else if (m.t === 'lifeLost') {
      if (this.isHost) this.onTeamLoseLife(fromTeam, fromSlot, m.name || this.slots[fromSlot]?.name || 'Player');
    } else if (m.t === 'chat') {
      const text = typeof m.text === 'string' ? m.text.trim().slice(0, 120) : '';
      if (!text) return;
      const slotInfo = this.slots[fromSlot];
      const senderName = (slotInfo?.name || m.name || 'Player').slice(0, 20);
      const senderTeam = slotInfo ? slotInfo.team : (m.team === 1 ? 1 : 0);
      if (this.isHost) this.sendExcept({ t: 'chat', slot: fromSlot, team: senderTeam, name: senderName, text }, pid);
      this.pushChat(senderName, text, senderTeam);
    } else if (m.t === 'rematch') {
      if (this.isHost) this.startMatch();
    }
  },
  openChat() {
    if (!this.active || this.chatOpen) return;
    this.chatOpen = true;
    inp.keys = {}; inp.fire = false; inp.fuse = false; inp.melee = false; inp.guard = false; player.guardOn = false; cancelFcharge();
    document.exitPointerLock?.();
    el('pvp-chat')?.classList.add('typing');
    const input = el('pvp-chat-in');
    if (input) { input.value = ''; input.focus(); }
    const log = el('pvp-chat-log');
    if (log) log.scrollTop = log.scrollHeight;
  },
  closeChat(relock = false) {
    if (!this.chatOpen) return;
    this.chatOpen = false;
    el('pvp-chat')?.classList.remove('typing');
    const input = el('pvp-chat-in');
    if (input) { input.value = ''; input.blur(); }
    if (relock && this.active && game.mode === 'play') { focusGame(); lockPointer(); }
  },
  submitChat() {
    const input = el('pvp-chat-in');
    const text = (input?.value || '').trim().slice(0, 120);
    this.closeChat(true);
    if (!text) return;
    this.pushChat(this.myName, text, this.myTeam);
    this.send({ t: 'chat', slot: this.mySlot, team: this.myTeam, name: this.myName, text });
  },
  pushChat(name, text, team = 0) {
    const log = el('pvp-chat-log');
    if (!log) return;
    const row = document.createElement('div');
    const cls = team === 'sys' ? 'sys' : (team === 1 ? 't1' : 't0');
    row.className = 'pvp-chat-msg ' + cls;
    const b = document.createElement('b');
    b.textContent = name + ':';
    row.appendChild(b);
    row.appendChild(document.createTextNode(text));
    log.appendChild(row);
    while (log.children.length > 30) log.removeChild(log.firstChild);
    log.scrollTop = log.scrollHeight;
    const tid = setTimeout(() => {
      row.classList.add('old');
      const idx = this._chatTimers.indexOf(tid);
      if (idx >= 0) this._chatTimers.splice(idx, 1);
    }, 9000);
    this._chatTimers.push(tid);
  },
  clearChat() {
    for (const tid of this._chatTimers) clearTimeout(tid);
    this._chatTimers.length = 0;
    const log = el('pvp-chat-log');
    if (log) log.textContent = '';
    this.chatOpen = false;
    el('pvp-chat')?.classList.remove('typing');
  },
  onFast(a, pid = 'host') {
    if (!Array.isArray(a) || a.length < 11) return;
    if (!Number.isFinite(a[0]) || !Number.isFinite(a[1]) || !Number.isFinite(a[2])) return;
    const slot = a[14] != null ? a[14] : (this.isHost ? (this.clients.get(pid)?.slot ?? 2) : 0);
    if (slot === this.mySlot) return;
    this.actorStates.set(slot, {
      x: a[0], y: a[1], z: a[2],
      vx: Number.isFinite(a[3]) ? a[3] : 0,
      vz: Number.isFinite(a[4]) ? a[4] : 0,
      vy: Number.isFinite(a[15]) ? a[15] : 0,
      yaw: Number.isFinite(a[5]) ? a[5] : 0,
      pitch: Number.isFinite(a[6]) ? a[6] : 0,
      sign: a[7] || 0, dash: a[8] || 0, hp: a[9] || 0, maxHp: a[10] || 350,
      realm: a[11] || 0, alive: a[12] !== 0, flags: a[13] || 0, ts: performance.now()
    });
    if (this.isHost) this.relayFast(a, pid);
  },
  flushFast(force = true) {
    if (!this.active) return;
    this.syncT = 1 / 50;
    if (this.isHost && this.clients.size === 0) return;
    const px = Number.isFinite(player.pos.x) ? +(player.pos.x.toFixed(2)) : 0;
    const py = Number.isFinite(player.y) ? +(player.y.toFixed(2)) : 0;
    const pz = Number.isFinite(player.pos.z) ? +(player.pos.z.toFixed(2)) : 0;
    const tvx = +(((Number.isFinite(player.vel.x) ? player.vel.x : 0) + (Number.isFinite(player.imp.x) ? player.imp.x : 0)).toFixed(2));
    const tvz = +(((Number.isFinite(player.vel.z) ? player.vel.z : 0) + (Number.isFinite(player.imp.z) ? player.imp.z : 0)).toFixed(2));
    const tvy = Number.isFinite(player.vy) ? +(player.vy.toFixed(2)) : 0;
    const yaw = +player.yaw.toFixed(3), pitch = +player.pitch.toFixed(3);
    const dashOn = player.dashT > 0 ? 1 : 0, hp = Math.round(player.hp), mhp = Math.round(mods.hp), rlm = Math.round(player.realm), alive = player.alive ? 1 : 0;
    const flags = (player.frozeT > 0 ? 1 : 0) | (player.stunT > 0 ? 2 : 0) | (player.amaterasuT > 0 ? 4 : 0) | (player.burnT > 0 ? 8 : 0) | ((isOppVoidLocked() || (player.timeStoppedT || 0) > 0) ? 16 : 0) | (player.guardOn ? 32 : 0);
    const now = performance.now();
    const prev = this._lastFast;
    if (!force && prev && (now - this._lastFastAt) < 200
      && prev[0] === px && prev[1] === py && prev[2] === pz && prev[3] === tvx && prev[4] === tvz
      && prev[5] === yaw && prev[6] === pitch && prev[7] === player.sign && prev[8] === dashOn
      && prev[9] === hp && prev[10] === mhp && prev[11] === rlm && prev[12] === alive && prev[13] === flags && prev[15] === tvy) return;
    const pkt = [px, py, pz, tvx, tvz, yaw, pitch, player.sign, dashOn, hp, mhp, rlm, alive, flags, this.mySlot, tvy];
    this._lastFast = pkt; this._lastFastAt = now;
    this.sendFast(pkt);
  },
  stepBots(dt, rt) {
    if (!this.isHost || !this.roundLive) return;
    const boss = this.pvpBoss && !this.pvpBoss.dead ? this.pvpBoss : null;
    for (const b of this.actors.values()) {
      if (!b.isBot) continue;
      if (b.dead) {
        if (b.eliminated || (this.slotLives[b.pvpSlot] || 0) <= 0) continue;
        b.respawnT -= rt;
        if (b.respawnT <= 0) {
          const sp = this.spawnPosForSlot(b.pvpSlot);
          b.pos.set(sp.x, 0, sp.z); b.vel.set(0, 0, 0); b.imp.set(0, 0, 0);
          b.y = 0; b.vy = 0; b.air = false; b.slammed = false;
          b.hp = b.hpMax; b.dead = false; b.root.visible = true;
          b.froze = 0; b.frozeImmT = 0; b.stun = 0; b.shockT = 0; b.burn = 0; b.amatT = 0; b.slow = 0; b.timeStoppedT = 0;
          b.guard = b.guardMax || 100; b.guardOn = false; b.guardBreakT = 0;
          b.botMode = 'poke'; b.botModeT = rnd(1.8, 3.2); b.botMeleeCd = 0; b.botMeleeStep = 0; b.botWindupT = 0; b.botGuardT = 0; b.botGuardCd = 0;
        }
        continue;
      }
      // Hard freeze under Unlimited Void or Time Stop (cannot move, jump, guard, or cast!)
      if ((b.timeStoppedT || 0) > 0) b.timeStoppedT = Math.max(0, b.timeStoppedT - rt);
      const botVoidLocked = isLocalVoidActive() && b.pvpTeam !== this.myTeam;
      const botTimeStopped = (b.timeStoppedT || 0) > 0 || (still.t > 0 && b.pvpSlot !== this.mySlot);
      if (botVoidLocked || botTimeStopped) {
        b.vel.set(0, 0, 0); b.imp.set(0, 0, 0); b.vy = 0;
        b.guardOn = false; b.botGuardT = 0; b.botWindupT = 0;
        if (botVoidLocked && Math.random() < .45) {
          b.center(_v1);
          PT.add(_v1.x + rnd(-.8, .8), _v1.y + .7, _v1.z + rnd(-.8, .8), rnd(-1, 1), rnd(.5, 2.4), rnd(-1, 1), .35, .18, .04, P_GLOW, COL.white, 6, COL.ice, 1.2, 1);
        }
        const flags = (b.froze > 0 ? 1 : 0) | (b.stun > 0 ? 2 : 0) | ((b.amatT || 0) > 0 ? 4 : 0) | (b.burn > 0 ? 8 : 0) | 16;
        const bx = +b.pos.x.toFixed(2), by = +b.y.toFixed(2), bz = +b.pos.z.toFixed(2), byaw = +b.yaw.toFixed(3), bhp = Math.round(b.hp), bmhp = Math.round(b.hpMax), balive = !b.dead;
        let st = this.actorStates.get(b.pvpSlot);
        if (!st) { st = { x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, yaw: 0, pitch: 0, sign: 0, dash: 0, hp: 0, maxHp: 350, realm: 0, alive: true, flags: 0, ts: 0 }; this.actorStates.set(b.pvpSlot, st); }
        st.x = bx; st.y = by; st.z = bz; st.vx = 0; st.vz = 0; st.yaw = byaw; st.pitch = 0; st.sign = b.castSign || 0; st.dash = 0; st.hp = bhp; st.maxHp = bmhp; st.realm = 0; st.alive = balive; st.flags = flags; st.ts = performance.now();
        if (this.clients.size > 0 && (b._netT = (b._netT || 0) - rt) <= 0) { b._netT = 1 / 25; this.sendFast([bx, by, bz, 0, 0, byaw, 0, st.sign, 0, bhp, bmhp, 0, balive ? 1 : 0, flags, b.pvpSlot]); }
        continue;
      }
      // Status ticks
      b.froze = Math.max(0, b.froze - rt); b.frozeImmT = Math.max(0, (b.frozeImmT || 0) - rt);
      b.stun = Math.max(0, b.stun - rt); b.shockT = Math.max(0, (b.shockT || 0) - rt);
      b.slow = Math.max(0, b.slow - rt);
      b.guardBreakT = Math.max(0, (b.guardBreakT || 0) - rt);
      b.botGuardCd = Math.max(0, (b.botGuardCd || 0) - rt);
      b.botMeleeCd = Math.max(0, (b.botMeleeCd || 0) - rt);
      b.botDashCd = Math.max(0, (b.botDashCd || 0) - rt);
      if (!b.guardOn && b.guardBreakT <= 0 && b.guard < (b.guardMax || 100)) b.guard = Math.min(b.guardMax || 100, b.guard + 20 * rt);
      if (b.burn > 0) { b.burn -= rt; if ((b.burnTick = (b.burnTick || 0) - rt) <= 0) { b.burnTick = .55; this.hitActor(b, 5, { isDot: true }); if (b.dead) continue; } }
      if (b.amatT > 0) { b.amatT -= rt; if ((b.amatTick = (b.amatTick || 0) - rt) <= 0) { b.amatTick = .48; this.hitActor(b, 8, { isDot: true }); if (b.dead) continue; } }
      // Pick closest enemy (or boss if very close)
      let tgt = null, tgtSlot = -1, bestD = Infinity, isBossTgt = false;
      if (b.pvpTeam !== this.myTeam && player.alive) {
        const d = b.pos.distanceTo(player.pos);
        if (d < bestD) { bestD = d; tgt = player.pos; tgtSlot = this.mySlot; }
      }
      for (const o of this.actors.values()) {
        if (o.dead || o.pvpTeam === b.pvpTeam) continue;
        const d = b.pos.distanceTo(o.pos);
        if (d < bestD) { bestD = d; tgt = o.pos; tgtSlot = o.pvpSlot; }
      }
      if (boss && b.pos.distanceTo(boss.pos) < Math.min(20, bestD * .9)) {
        tgt = boss.pos; isBossTgt = true; bestD = b.pos.distanceTo(boss.pos);
      }
      const hardCC = b.froze > 0 || b.stun > 0;
      if (hardCC) { b.guardOn = false; b.botGuardT = 0; b.botWindupT = 0; }
      if (tgt && !hardCC) {
        const dx = tgt.x - b.pos.x, dz = tgt.z - b.pos.z, dist = Math.hypot(dx, dz) || 1;
        const nx = dx / dist, nz = dz / dist;
        b.yaw = Math.atan2(-nx, -nz);
        // Active melee windup -> release strike (telegraphed so players can practice Parry!)
        if (b.botWindupT > 0) {
          b.botWindupT -= rt;
          b.vel.x = damp(b.vel.x, nx * 2.6, 10, rt);
          b.vel.z = damp(b.vel.z, nz * 2.6, 10, rt);
          if (b.botWindupT <= 0) {
            const step = b.botMeleeStep;
            b.botMeleeStep = (step + 1) % 3;
            b.botMeleeCd = step === 2 ? 1.15 : .56;
            const p = b.pos.clone().setY(1.35), dVec = V3(nx, 0, nz);
            const cMsg = { t: 'cast', fromSlot: b.pvpSlot, k: 'melee', id: step, pct: 1, p: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)], d: [+dVec.x.toFixed(3), 0, +dVec.z.toFixed(3)], tg: [+tgt.x.toFixed(2), 1.2, +tgt.z.toFixed(2)] };
            this.spawnRemoteCast(cMsg); this.send(cMsg);
            const tSlot = b.botWindupTgt;
            const tPos = tSlot === this.mySlot ? (player.alive ? player.pos : null) : (this.actors.get(tSlot)?.dead ? null : this.actors.get(tSlot)?.pos);
            if (tPos && Math.hypot(tPos.x - b.pos.x, tPos.z - b.pos.z) < 3.65) {
              const heavy = step === 2;
              const hm = { t: 'hit', toSlot: tSlot, fromSlot: b.pvpSlot, d: heavy ? 17 : 11, k: heavy ? 10 : 4.5, lf: heavy ? 3.5 : 0, st: heavy ? .26 : 0, sh: 0, fr: 0, sl: 0, bn: 0, am: false, gb: heavy ? 34 : 20, dir: [nx, nz], from: [+b.pos.x.toFixed(2), +b.pos.z.toFixed(2)] };
              this.routeHit(hm, tSlot);
            }
            if (step === 2) {
              if (b.guard > 40 && b.guardBreakT <= 0 && b.botGuardCd <= 0 && Math.random() < .45) {
                b.guardOn = true; b.botGuardT = rnd(1.0, 1.6); b.botGuardCd = 3.2; b.botMode = 'guard'; b.botModeT = b.botGuardT;
              } else {
                b.botMode = 'poke'; b.botModeT = rnd(2.2, 3.6);
              }
            }
          }
        } else {
          // Reactive X-guard when player attacks or charges nearby
          const playerThreat = tgtSlot === this.mySlot && (inp.fire || inp.melee || charge.on || fcharge.on);
          if (!b.guardOn && !isBossTgt && b.guardBreakT <= 0 && b.guard > 40 && b.botGuardCd <= 0 && dist < 13 && playerThreat && Math.random() < rt * 2.2) {
            b.guardOn = true; b.botGuardT = rnd(.85, 1.55); b.botGuardCd = 3.4;
          }
          // Tactical mode switching: poke (spells) / rush (melee CQC) / guard (X-guard)
          if (b.guardOn) {
            b.botGuardT -= rt;
            if (b.botGuardT <= 0 || b.guardBreakT > 0 || b.guard < 10) { b.guardOn = false; b.botGuardT = 0; }
          }
          if ((b.botModeT -= rt) <= 0) {
            if (isBossTgt) { b.botMode = 'poke'; b.botModeT = 2.6; }
            else if (b.botMode === 'rush') {
              if (b.guard > 45 && b.guardBreakT <= 0 && b.botGuardCd <= 0 && dist < 9 && Math.random() < .42) {
                b.botMode = 'guard'; b.guardOn = true; b.botGuardT = rnd(1.1, 1.75); b.botGuardCd = 3.4; b.botModeT = b.botGuardT;
              } else { b.botMode = 'poke'; b.botModeT = rnd(2.2, 3.8); }
            } else {
              b.botMode = Math.random() < .58 ? 'rush' : 'poke';
              b.botModeT = b.botMode === 'rush' ? rnd(3.2, 5.0) : rnd(2.0, 3.4);
            }
          }
          const want = isBossTgt ? 14 : b.botMode === 'rush' ? 2.2 : b.guardOn ? 6.5 : 15;
          let mx = 0, mz = 0;
          if (dist > want + (b.botMode === 'rush' ? .6 : 3.5)) { mx += nx; mz += nz; }
          else if (dist < want - (b.botMode === 'rush' ? .8 : 4.5)) { mx -= nx; mz -= nz; }
          if (Math.random() < rt * .55) b.botStrafe *= -1;
          const strafeW = b.botMode === 'rush' ? .42 : .78;
          mx += -nz * b.botStrafe * strafeW; mz += nx * b.botStrafe * strafeW;
          if (Math.hypot(b.pos.x, b.pos.z) > this.arenaR - 6) {
            mx -= b.pos.x / Math.max(1, Math.hypot(b.pos.x, b.pos.z)) * 1.4;
            mz -= b.pos.z / Math.max(1, Math.hypot(b.pos.x, b.pos.z)) * 1.4;
          }
          const ml = Math.hypot(mx, mz) || 1;
          const baseSpd = b.botMode === 'rush' ? 6.6 : 5.5;
          const spd = baseSpd * (b.guardOn ? .48 : 1) * (b.slow > 0 ? .55 : 1) * (b.shockT > 0 ? .82 : 1);
          b.vel.x = damp(b.vel.x, (mx / ml) * spd, 9, rt);
          b.vel.z = damp(b.vel.z, (mz / ml) * spd, 9, rt);
          // Gap-closer dash when rushing
          if (b.botMode === 'rush' && !b.guardOn && b.botDashCd <= 0 && dist > 5.5 && dist < 16) {
            b.botDashCd = rnd(3.2, 4.6);
            b.imp.x += nx * 13; b.imp.z += nz * 13;
            PT.add(b.pos.x, .4, b.pos.z, -nx * 2, .8, -nz * 2, .38, .55, 1.1, P_SMOKE, COL.dust, 1, COL.smoke, .4, 0);
            sfx.dash();
          }
          // Start melee windup in close range (only when grounded)
          if (!isBossTgt && !b.guardOn && b.y <= .5 && dist < 3.35 && b.botMeleeCd <= 0 && (b.botMode === 'rush' || dist < 2.9)) {
            const heavy = b.botMeleeStep === 2;
            b.botWindupDur = heavy ? .44 : .30;
            b.botWindupT = b.botWindupDur;
            b.botWindupTgt = tgtSlot;
            b.castAnimT = b.botWindupDur;
            const wp = b.pos.clone().setY(1.32);
            burst(heavy ? 10 : 5, wp, { t: P_SPARK, a: heavy ? COL.redHot : COL.gold, ka: 7, b: COL.gold, kb: 2, s0: .03, s1: .08, e: .01, v0: 2, v1: 6, st: .2, l0: .12, l1: .26 });
            sfx.whoosh(wp);
          } else if (!b.guardOn && (b.botCastT -= rt) <= 0 && dist < 34 && (b.botMode === 'poke' || dist > 7.5)) {
            b.botCastT = rnd(1.15, 1.95);
            const botSigns = [0, 1, 2, 5];
            const sId = botSigns[b.botSignIdx++ % botSigns.length];
            b.castSign = sId; b.castAnimT = .42;
            const p = b.pos.clone().setY(1.38);
            const dVec = V3(dx, 0.05, dz).normalize();
            const tg = tgt.clone().setY(1.2);
            const cMsg = { t: 'cast', fromSlot: b.pvpSlot, k: 'sign', id: sId, pct: 1, p: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)], d: [+dVec.x.toFixed(3), +dVec.y.toFixed(3), +dVec.z.toFixed(3)], tg: [+tg.x.toFixed(2), +tg.y.toFixed(2), +tg.z.toFixed(2)] };
            this.spawnRemoteCast(cMsg); this.send(cMsg);
            const hitDelay = sId === 1 ? .12 : clamp(dist / 32, .18, .75);
            after(hitDelay, () => {
              if (!this.active || !this.roundLive || b.dead) return;
              if (isBossTgt && boss && !boss.dead) {
                const dmg = sId === 0 ? 44 : sId === 2 ? 32 : 20;
                boss.hp -= dmg; boss.u.uHit.value = 1; this.onNpcDamaged(boss, dmg, b.pvpSlot);
                if (boss.hp <= 0) { boss.pvpKiller = b.pvpSlot; kill(boss, {}); }
                return;
              }
              const tPos = tgtSlot === this.mySlot ? (player.alive ? player.pos : null) : (this.actors.get(tgtSlot)?.dead ? null : this.actors.get(tgtSlot)?.pos);
              if (tPos && Math.hypot(tPos.x - tg.x, tPos.z - tg.z) < 3.6) {
                const dmg = sId === 0 ? 15 : sId === 2 ? 12 : sId === 1 ? 8 : 10;
                const hm = { t: 'hit', toSlot: tgtSlot, fromSlot: b.pvpSlot, d: dmg, k: sId === 4 ? 7 : 3, lf: 0, st: 0, sh: sId === 1 ? .45 : 0, fr: sId === 2 ? 1.1 : 0, sl: 0, bn: sId === 0 ? 2.5 : 0, am: false, gb: sId === 0 ? 22 : 16, dir: [nx, nz], from: [+b.pos.x.toFixed(2), +b.pos.z.toFixed(2)] };
                this.routeHit(hm, tgtSlot);
              }
            });
          }
        }
      } else {
        b.vel.x = damp(b.vel.x, 0, 8, rt); b.vel.z = damp(b.vel.z, 0, 8, rt);
      }
      b.pos.x += (b.vel.x + b.imp.x) * rt; b.pos.z += (b.vel.z + b.imp.z) * rt;
      b.imp.multiplyScalar(Math.exp(-4.5 * rt));
      const bFloor = getFloorY(b.pos, b.y);
      if (b.air || b.y > bFloor || b.vy > 0) {
        b.vy -= 20 * rt;
        b.y += b.vy * rt;
        if (b.y <= bFloor && b.vy <= 0) {
          b.y = bFloor; b.vy = 0; b.air = false;
          if (b.slammed) {
            b.slammed = false;
            b.stun = Math.max(b.stun, .95);
            decals.add(D_SHOCK, b.pos.x, b.pos.z, 7.2, .55, COL.gold, 3.2);
            decals.add(D_CRACK, b.pos.x, b.pos.z, 4.8, 6, COL.gold, Math.random());
            debris.add(10, V3(b.pos.x, bFloor + .3, b.pos.z), 5, 6, .18, C(.12, .12, .14));
            sfx.stomp(b.pos); shake(.32 * falloff(b.pos));
            this.hitActor(b, 18, { isDot: true });
            if (b.dead) continue;
          }
        }
      }
      clampArena(b.pos, ARENA - 1);
      resolveColliders(b.pos, .6, b.y);
      const flags = (b.froze > 0 ? 1 : 0) | (b.stun > 0 ? 2 : 0) | ((b.amatT || 0) > 0 ? 4 : 0) | (b.burn > 0 ? 8 : 0) | (b.guardOn ? 32 : 0) | (b.botWindupT > 0 ? 64 : 0);
      const bx = +b.pos.x.toFixed(2), by = +b.y.toFixed(2), bz = +b.pos.z.toFixed(2), bvx = +b.vel.x.toFixed(2), bvz = +b.vel.z.toFixed(2), bvy = +(b.vy || 0).toFixed(2), byaw = +b.yaw.toFixed(3), bhp = Math.round(b.hp), bmhp = Math.round(b.hpMax), balive = !b.dead;
      let st = this.actorStates.get(b.pvpSlot);
      if (!st) { st = { x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, yaw: 0, pitch: 0, sign: 0, dash: 0, hp: 0, maxHp: 350, realm: 0, alive: true, flags: 0, ts: 0 }; this.actorStates.set(b.pvpSlot, st); }
      st.x = bx; st.y = by; st.z = bz; st.vx = bvx; st.vz = bvz; st.vy = bvy; st.yaw = byaw; st.pitch = 0; st.sign = b.castSign || 0; st.dash = 0; st.hp = bhp; st.maxHp = bmhp; st.realm = 0; st.alive = balive; st.flags = flags; st.ts = performance.now();
      if (this.clients.size > 0 && (b._netT = (b._netT || 0) - rt) <= 0) { b._netT = 1 / 25; this.sendFast([bx, by, bz, bvx, bvz, byaw, 0, st.sign, 0, bhp, bmhp, 0, balive ? 1 : 0, flags, b.pvpSlot, bvy]); }
    }
  },
  step(dt, rt) {
    if (!this.active) return;
    // Match clock
    if (this.roundLive) {
      this.matchT += rt;
      // Every 1 minute (1:00 -> 10:00) grant a card draw; no match timer limit / no Sudden Death
      if (this.matchT >= this.nextMinDraft && this.nextMinDraft <= 600) {
        this.nextMinDraft += 60;
        this.queueDraft('minute');
      }
      // Respawn timer
      if (!player.alive && this.respawnT > 0) {
        this.respawnT -= rt;
        el('pvp-resp-n').textContent = Math.max(1, Math.ceil(this.respawnT));
        if (this.respawnT <= 0) this.respawnLocal();
      }
      // Host-authoritative camps & minute-5 Boss
      if (this.isHost) {
        for (let i = 0; i < this.camps.length; i++) {
          const cm = this.camps[i];
          if (cm.state === 'idle') {
            // Failsafe: if untouched idle camp lost its brute, restore it independently
            const aliveCnt = cm.npcs.filter(id => { const n = this.npcMap.get(id); return n && !n.dead; }).length;
            if (aliveCnt === 0 && cm.dHost === 0 && cm.dCli === 0) { this.spawnCampBig(i); continue; }
            const dh = player.alive ? Math.hypot(player.pos.x - cm.x, player.pos.z - cm.z) : 999;
            let dc = 999;
            for (const a of this.actors.values()) if (!a.dead) dc = Math.min(dc, Math.hypot(a.pos.x - cm.x, a.pos.z - cm.z));
            if (dh < 13.5 || dc < 13.5) this.engageCamp(i);
          } else if (cm.state === 'respawn') {
            cm.respawnT -= rt;
            if (cm.respawnT <= 0) this.spawnCampBig(i);
          }
        }
        // Minute 5 (300s): Spawn Many-Faced Boss at center (stays full strength until defeated)
        if (!this.bossSpawned && this.matchT >= 300) this.spawnCenterBoss();
        // Broadcast NPC snapshot at 15Hz
        if ((this.npcSyncT -= rt) <= 0) {
          this.npcSyncT = 1 / 15;
          const list = [];
          for (const [id, e] of this.npcMap.entries()) {
            list.push([id, KIND_CODE.indexOf(e.kind), +e.pos.x.toFixed(1), +e.y.toFixed(1), +e.pos.z.toFixed(1), +e.yaw.toFixed(2), Math.round(e.hp), Math.round(e.hpMax), ST_CODE.indexOf(e.st), e.pvpCamp ?? -1, e.dead ? 1 : 0]);
          }
          const cs = this.camps.map(c => [c.state === 'idle' ? 0 : c.state === 'active' ? 1 : 2, Math.ceil(c.respawnT)]);
          this.send({ t: 'npcs', mt: +this.matchT.toFixed(1), list, cs });
        }
      } else {
        // Client: smooth interpolate synced NPCs
        for (const e of this.npcMap.values()) {
          if (e.dead) { e.t += dt; e.u.uDis.value = Math.min(1, e.t / (e.K.boss ? 2.4 : .95)); e.sync(); continue; }
          e.u.uHit.value = Math.max(0, e.u.uHit.value - rt * 7);
          if (e.net) {
            e.pos.x = damp(e.pos.x, e.net.x, 14, rt);
            e.pos.z = damp(e.pos.z, e.net.z, 14, rt);
            e.y = damp(e.y, e.net.y, 14, rt);
            let da = e.net.yaw - e.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); e.yaw += da * (1 - Math.exp(-14 * rt));
          }
          e.animate(dt, player.pos); e.sync();
        }
      }
      // Update corner camp ring + beacon colors & HUD metadata (4 independent corners)
      const campTags = [];
      for (let i = 0; i < this.camps.length; i++) {
        const cm = this.camps[i], grp = this.campRings[i], sh = PVP_CAMP_POS[i]?.short || `G${i + 1}`;
        const ring = grp?.userData?.ring, beam = grp?.userData?.beam;
        if (cm.state === 'idle') {
          if (ring) { ring.material.color.setHex(0xffb838); ring.material.opacity = .46; }
          if (beam) { beam.visible = true; beam.material.color.setHex(0xffb838); beam.material.opacity = .22; }
          campTags.push(`<span class="c-ok">${sh}●</span>`);
        } else if (cm.state === 'active') {
          if (ring) { ring.material.color.setHex(0xff3040); ring.material.opacity = .74; }
          if (beam) { beam.visible = true; beam.material.color.setHex(0xff3040); beam.material.opacity = .32; }
          campTags.push(`<span class="c-hot">${sh}⚔</span>`);
        } else {
          if (ring) { ring.material.color.setHex(0x667080); ring.material.opacity = .18; }
          if (beam) { beam.visible = false; }
          campTags.push(`<span class="c-cd">${sh}:${Math.max(1, Math.ceil(cm.respawnT))}s</span>`);
        }
      }
      const rdTxt = fmt(this.matchT);
      if (this._lastRd !== rdTxt) { this._lastRd = rdTxt; el('pvp-rd').textContent = rdTxt; }
      const campsHtml = campTags.join(' ');
      if (this._lastCampsHtml !== campsHtml) { this._lastCampsHtml = campsHtml; el('pvp-camps-txt').innerHTML = campsHtml; }
      const bt = el('pvp-boss-txt');
      let bTxt, bCls;
      if (this.bossDone) { bTxt = this.vipDom ? `Lãnh địa: ${this.vipDom === 'void' ? 'Vô Lượng' : 'Phục Ma'}` : 'Đang chọn Lãnh Địa...'; bCls = 'vip'; }
      else if (this.bossSpawned) { bTxt = 'Boss xuất hiện giữa sân!'; bCls = 'hot'; }
      else { bTxt = `Boss giữa sân: ${fmt(Math.max(0, 300 - this.matchT))}`; bCls = ''; }
      if (this._lastBTxt !== bTxt || this._lastBCls !== bCls) { this._lastBTxt = bTxt; this._lastBCls = bCls; bt.textContent = bTxt; bt.className = bCls; }
    }
    // Host Bot AI step
    this.stepBots(dt, rt);
    // Flush accumulated continuous pull/push force per target slot at ~20Hz
    if ((this._fAcc.t -= rt) <= 0) {
      this._fAcc.t = .05;
      for (const [toSlot, acc] of this._fAccMap.entries()) {
        if (Math.hypot(acc.x, acc.z) > .08 || Math.abs(acc.y) > .05) {
          const fm = { t: 'force', toSlot, fx: +acc.x.toFixed(2), fz: +acc.z.toFixed(2), fy: +acc.y.toFixed(2), tag: acc.tag };
          if (this.isHost) {
            const a = this.actors.get(toSlot);
            if (a?.isBot) { a.imp.x += clamp(fm.fx, -24, 24); a.imp.z += clamp(fm.fz, -24, 24); }
            else { const s = this.slots[toSlot]; if (s?.pid) this.send(fm, s.pid); }
          } else this.send(fm);
          acc.x = acc.z = acc.y = 0;
        }
      }
    }
    // 50Hz low-latency realtime player state broadcast (delta/heartbeat gated, skipped in solo bot-only matches)
    if ((this.syncT -= rt) <= 0) this.flushFast(false);
    // Ping every 1.5s
    if ((this.pingT -= rt) <= 0) { this.pingT = 1.5; this.send({ t: 'ping', ts: performance.now() }); }
    // Opponent Domain visual & timer
    this.updateOppDomain(dt);
    // Domain Clash tug-of-war
    if (this.clash.on) {
      this.clash.t += rt; this.clash.tapCd = Math.max(0, this.clash.tapCd - rt);
      const tot = Math.max(1, this.clash.me + this.clash.opp), pct = clamp(this.clash.me / tot, .08, .92) * 100;
      el('clash-me').style.width = pct.toFixed(1) + '%';
      el('clash-opp').style.width = (100 - pct).toFixed(1) + '%';
      el('clash-t').textContent = Math.max(0, this.clash.dur - this.clash.t).toFixed(1) + 's';
      if (this.clash.t >= this.clash.dur) this.resolveClash(this.clash.me >= this.clash.opp);
    }
    // Nội suy 60fps toàn bộ đồng đội & đối thủ + cập nhật HUD 1v1 / 2v2
    let nearestEnemy = null, firstEnemy = null, nearestD = Infinity;
    const tbRows = [];
    for (const e of this.actors.values()) {
      if (!e.isAlly && !firstEnemy) firstEnemy = e;
      const st = this.actorStates.get(e.pvpSlot);
      if (!st) continue;
      const flags = st.flags || 0;
      if (!e.isBot || !this.isHost) {
        const age = Math.min(.07, Math.max(0, (performance.now() - st.ts) / 1000));
        const tx = st.x + st.vx * age, tz = st.z + st.vz * age;
        const ty = Math.max(0, st.y + (st.vy || 0) * age);
        if (Math.hypot(tx - e.pos.x, tz - e.pos.z) > 9 || !Number.isFinite(e.pos.x) || !Number.isFinite(e.pos.z)) {
          e.pos.x = tx; e.pos.z = tz; e.y = ty;
        } else {
          e.pos.x = damp(e.pos.x, tx, 26, rt);
          e.pos.z = damp(e.pos.z, tz, 26, rt);
          e.y = damp(e.y, ty, 26, rt);
        }
        let da = (st.yaw + Math.PI) - e.yaw; da = Math.atan2(Math.sin(da), Math.cos(da));
        e.yaw += da * (1 - Math.exp(-26 * rt));
        e.hp = st.hp; e.hpMax = st.maxHp || 350; e.dead = !st.alive;
      }
      if (!e.isAlly && !e.dead) {
        const d = e.pos.distanceTo(player.pos);
        if (d < nearestD) { nearestD = d; nearestEnemy = e; }
      }
      e.root.visible = !e.dead;
      e.u.uHit.value = Math.max(0, e.u.uHit.value - rt * 6);
      e.castAnimT = Math.max(0, (e.castAnimT || 0) - rt);
      const frozen = (flags & 1) !== 0, stunned = (flags & 2) !== 0, amat = (flags & 4) !== 0, burning = (flags & 8) !== 0, voidLocked = (flags & 16) !== 0, guarding = (flags & 32) !== 0, windup = (flags & 64) !== 0;
      e.iceShell.visible = frozen;
      if (e.guardXMesh) {
        e.guardXMesh.visible = !e.dead && guarding;
        if (guarding) {
          const gp = 1 + .06 * Math.sin(G.uReal.value * 14);
          e.guardXMesh.scale.setScalar(gp);
        }
      }
      if (e.windupOrb) {
        e.windupOrb.visible = !e.dead && windup;
        if (windup) {
          const wp = .85 + .45 * Math.sin(G.uReal.value * 26);
          e.windupOrb.scale.setScalar(wp);
        }
      }
      if (e.glbMats.length) {
        const hitK = e.u.uHit.value;
        const er = e.baseEm.r + hitK * .85 + (burning ? .28 : 0) + (voidLocked ? .10 : 0) + (guarding ? .30 : 0);
        const eg = e.baseEm.g + hitK * .18 + (frozen ? .25 : 0) + (voidLocked ? .32 : 0) + (guarding ? .24 : 0);
        const eb = e.baseEm.b + hitK * .18 + (frozen ? .55 : 0) + (voidLocked ? .58 : 0);
        for (const m of e.glbMats) {
          if (m.emissive) {
            m.emissive.setRGB(er, eg, eb);
          } else if (m.color && m.userData._origCol) {
            m.color.copy(m.userData._origCol);
            if (hitK > .02) m.color.lerp(COL.red, hitK * .65);
            else if (frozen) m.color.lerp(COL.ice, .48);
            else if (voidLocked) m.color.lerp(COL.ice, .32);
            else if (burning) m.color.lerp(COL.fire, .35);
          }
        }
      }
      if (!e.dead) {
        if (stunned && Math.random() < .35) { e.center(_v1); _v2.copy(_v1).add(dirR(_d).multiplyScalar(.7)); _p.copy(_v1).add(dirR(_d).multiplyScalar(.7)); bolts.add(_v2, _p, { w: .045, life: .10, col: COL.bolt, k: 3 }); }
        if (amat && Math.random() < .65) { e.center(_v1); PT.add(_v1.x + rnd(-.35, .35), _v1.y + rnd(-.4, .5), _v1.z + rnd(-.35, .35), rnd(-.3, .3), rnd(1.5, 3.2), rnd(-.3, .3), .45, .42, .12, P_INK, COL.ink, 1, COL.ink, 1, 0); PT.add(_v1.x + rnd(-.3, .3), _v1.y + rnd(-.3, .4), _v1.z + rnd(-.3, .3), rnd(-.3, .3), rnd(1.4, 2.8), rnd(-.3, .3), .35, .32, .10, P_FLAME, COL.amaterasuEdge, 2.6, COL.ink, .6, .75); }
        else if (burning && Math.random() < .45) { e.center(_v1); PT.add(_v1.x + rnd(-.3, .3), _v1.y + rnd(-.4, .4), _v1.z + rnd(-.3, .3), 0, 1.8, 0, .4, .38, .1, P_FLAME, COL.hot, 2.6, COL.ember, .5, .9); }
        if (st.dash && Math.random() < .6) PT.add(e.pos.x + rnd(-.25, .25), e.y + .35, e.pos.z + rnd(-.25, .25), -st.vx * .2, .6, -st.vz * .2, .35, .45, .9, P_SMOKE, COL.dust, 1, COL.smoke, .4, 0);
      }
      const fx = Math.sin(e.yaw), fz = Math.cos(e.yaw), rx = Math.cos(e.yaw), rz = -Math.sin(e.yaw);
      const fwd = st.vx * fx + st.vz * fz, strafe = st.vx * rx + st.vz * rz, spd = Math.hypot(st.vx, st.vz);
      if (e.mixer) {
        const immobilized = frozen || voidLocked;
        const moving = (st.dash || spd > .40) && !immobilized;
        const dirSign = fwd < -.6 ? -1 : 1;
        if (e.hasIdleClip && e.hasRunClip) {
          const want = (st.dash || spd > 4.0) ? 'run' : spd > .45 ? (e.actions.walk ? 'walk' : 'run') : 'idle';
          if (want !== e.curAction && e.actions[want]) {
            const prevA = e.actions[e.curAction], nextA = e.actions[want];
            nextA.reset().setEffectiveWeight(1).play();
            if (prevA) prevA.crossFadeTo(nextA, .18, true);
            e.curAction = want;
          }
          const curA = e.actions[e.curAction];
          if (curA) curA.timeScale = st.dash ? 1.85 : want === 'run' ? dirSign * clamp(spd / 5.2, .75, 1.6) : want === 'walk' ? dirSign * clamp(spd / 2.6, .65, 1.35) : 1;
        } else if (e.hasRunClip && !e.hasIdleClip && e.actions.run) {
          const targetW = moving ? 1 : 0;
          e.runWeight = damp(e.runWeight || 0, targetW, 12, rt);
          e.actions.run.setEffectiveWeight(e.runWeight);
          e.actions.run.timeScale = st.dash ? 1.85 : dirSign * clamp(spd / 4.8, .55, 1.7);
        }
        e.mixer.timeScale = (frozen || voidLocked) ? 0 : 1;
        e.mixer.update(rt);
        if (e.bones.hips && e.hipsOrig) {
          e.bones.hips.position.x = e.hipsOrig.x;
          e.bones.hips.position.z = e.hipsOrig.z;
        }
        if (e.isSoldier) {
          const B = e.bones;
          if (B.head) B.head.rotation.x += clamp(-st.pitch * .50, -.42, .42) - e.u.uHit.value * .22;
          if (B.spine) {
            B.spine.rotation.x += st.dash ? .28 : 0;
            B.spine.rotation.z += clamp(-strafe * .032, -.20, .20);
          }
          if (e.castAnimT > 0) {
            const ck = clamp(e.castAnimT / .48);
            if (B.rArm) B.rArm.rotation.x -= ck * 1.10;
            if (B.lArm) B.lArm.rotation.x -= ck * .70;
          }
        } else if (e.modelWrap) {
          const ck = e.castAnimT > 0 ? clamp(e.castAnimT / .48) : 0;
          const tiltFwd = (st.dash ? .22 : clamp(fwd * .03, -.12, .16)) + ck * .10 - e.u.uHit.value * .14;
          const tiltSide = clamp(-strafe * .035, -.16, .16);
          e.modelWrap.rotation.x = damp(e.modelWrap.rotation.x, tiltFwd, 14, rt);
          e.modelWrap.rotation.z = damp(e.modelWrap.rotation.z, tiltSide, 14, rt);
        }
      } else if (e.modelWrap) {
        const immobilized = frozen || voidLocked;
        if (!immobilized) e.walkPhase = (e.walkPhase || 0) + rt * (spd > .35 ? clamp(spd * 1.9, 5.5, 13.5) : 2.1);
        const moving = spd > .35 && !immobilized;
        const bob = moving ? Math.abs(Math.sin(e.walkPhase)) * .085 : Math.sin(e.walkPhase) * .018;
        const ck = e.castAnimT > 0 ? clamp(e.castAnimT / .48) : 0;
        const tiltFwd = (st.dash ? .26 : clamp(fwd * .038, -.16, .20)) + ck * .12 - e.u.uHit.value * .18;
        const tiltSide = clamp(-strafe * .045, -.22, .22) + (moving ? Math.sin(e.walkPhase) * .045 : 0);
        const twistY = (moving ? Math.cos(e.walkPhase) * .07 : 0) + ck * .18;
        e.modelWrap.position.y = damp(e.modelWrap.position.y, bob, 16, rt);
        e.modelWrap.rotation.x = damp(e.modelWrap.rotation.x, tiltFwd, 14, rt);
        e.modelWrap.rotation.z = damp(e.modelWrap.rotation.z, tiltSide, 14, rt);
        e.modelWrap.rotation.y = damp(e.modelWrap.rotation.y, twistY, 14, rt);
      }
      const sc = SIGNS[clamp(st.sign | 0, 0, SIGNS.length - 1)]?.col || COL.red;
      e.auraRing.material.color.copy(e.isAlly ? COL.ice : sc);
      e.dirTick.material.color.copy(e.isAlly ? COL.ice : sc);
      e.castOrb.material.color.copy(sc);
      e.castOrb.scale.setScalar(e.castAnimT > 0 ? 1.1 + clamp(e.castAnimT / .48) * 1.35 : .48 + .12 * Math.sin(G.uReal.value * 9));
      e.auraRing.rotation.z += rt * 2.2;
      e.sync();
      if (e.root.visible && e.bones.rHand) {
        e.bones.rHand.updateWorldMatrix(true, false);
        e.bones.rHand.getWorldPosition(_v1);
        e.root.worldToLocal(_v1);
        e.castOrb.position.copy(_v1);
      }
      if (this.mode === '2v2') {
        const cls = e.isAlly ? 'ally' : 'enemy';
        const pct = clamp(e.hp / Math.max(1, e.hpMax), 0, 1);
        const sl = this.slotLives[e.pvpSlot] ?? 7;
        const hpTxt = sl <= 0 ? 'Hết mạng' : (e.dead ? 'Hồi sinh...' : `${Math.max(0, Math.round(e.hp))}/${Math.round(e.hpMax)}`);
        tbRows.push(`<div class="ptb-row"><div class="ptb-hd ${cls}"><b>${e.pvpName} ♥${sl}</b><span>${hpTxt}</span></div><div class="ptb-track ${cls}"><i style="transform:scaleX(${pct.toFixed(3)})"></i></div></div>`);
      }
    }
    this.opp = nearestEnemy || firstEnemy || null;
    if (this.mode === '2v2') {
      const tbHtml = tbRows.join('');
      if (this._lastTbHtml !== tbHtml) { this._lastTbHtml = tbHtml; const tb = el('pvp-team-bars'); if (tb) tb.innerHTML = tbHtml; }
    } else if (this.opp) {
      const e = this.opp, st = this.actorStates.get(e.pvpSlot) || {};
      const hpPct = Math.round(clamp(e.hp / Math.max(1, e.hpMax), 0, 1) * 200) / 200;
      const hpTxt = e.dead ? 'Đang hồi sinh...' : `${Math.max(0, Math.round(e.hp))} / ${Math.round(e.hpMax)}`;
      const rlmPct = Math.round(clamp((st.realm || 0) / 100, 0, 1) * 200) / 200;
      if (this._lastOppHp !== hpPct) { this._lastOppHp = hpPct; el('pvp-opphp').style.transform = `scaleX(${hpPct})`; }
      if (this._lastOppHpTxt !== hpTxt) { this._lastOppHpTxt = hpTxt; el('pvp-opphp-txt').textContent = hpTxt; }
      if (this._lastOppRlm !== rlmPct) { this._lastOppRlm = rlmPct; el('pvp-opprlm').style.transform = `scaleX(${rlmPct})`; }
    }
  }
};

// Bind PvP Lobby & End buttons
el('pvp-mode-1v1').onclick = () => pvp.setMode('1v1');
el('pvp-mode-2v2').onclick = () => pvp.setMode('2v2');
el('pvp-map-shrine').onclick = () => pvp.setMap('shrine');
el('pvp-map-shibuya').onclick = () => pvp.setMap('shibuya');
el('pvp-swap-team').onclick = () => pvp.swapTeam();
el('pvp-fill-bots').onclick = () => pvp.fillBots();
el('pvp-host').onclick = () => pvp.host();
el('pvp-join').onclick = () => pvp.join();
el('pvp-copy').onclick = () => { navigator.clipboard?.writeText(pvp.code); el('pvp-copy').textContent = 'Đã sao chép'; setTimeout(() => el('pvp-copy').textContent = 'Sao chép mã', 1200); };
el('pvp-glb-gojo').onclick = () => el('pvp-glb-gojo-in').click();
el('pvp-glb-sukuna').onclick = () => el('pvp-glb-sukuna-in').click();
el('pvp-glb-gojo-in').onchange = ev => { const f = ev.target.files?.[0]; if (f) pvp.loadCustomGlb('gojo', f); };
el('pvp-glb-sukuna-in').onchange = ev => { const f = ev.target.files?.[0]; if (f) pvp.loadCustomGlb('sukuna', f); };
el('pvp-start').onclick = () => pvp.startMatch();
el('pvp-back').onclick = () => { pvp.disconnect(); toTitle(); };
el('pvp-rematch').onclick = () => {
  if (pvp.isHost) pvp.startMatch();
  else { pvp.send({ t: 'rematch' }); el('pvp-end-sub').textContent = 'Đang chờ chủ phòng bắt đầu trận mới...'; }
};
el('pvp-leave').onclick = () => { pvp.disconnect(); toTitle(); };
{
  const chatIn = el('pvp-chat-in');
  if (chatIn) {
    chatIn.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); pvp.submitChat(); }
      else if (e.key === 'Escape') { e.preventDefault(); pvp.closeChat(true); }
    });
    chatIn.addEventListener('keyup', e => { e.stopPropagation(); });
    chatIn.addEventListener('blur', () => { if (pvp.chatOpen) pvp.closeChat(false); });
  }
}

/* ---------- flow ---------- */
function show(id) { for (const s of document.querySelectorAll('.screen')) s.classList.toggle('on', s.id === id); document.body.classList.toggle('ingame', !id); _renderDirty = true; }
function focusGame() { try { document.activeElement?.blur?.(); window.focus(); canvas.focus({ preventScroll: true }); } catch {} }
function begin() {
  setWorldMap('shrine', 52);
  if (!sfx.started) { try { sfx.start(); } catch {} } sfx.resume(); applyOpts(); reset(); inp.lx = inp.ly = inp.ex = 0; show(null); game.mode = 'play'; hands.group.visible = true; focusGame(); lockPointer(); sfx.ui(); hud.signs();
  hud.hint(isTouch ? 'Ngón trái di chuyển. Giữ nút Chiêu để tung đòn' : 'LMB: Nhẫn thuật (cạn mana tự Đấm) · RMB + WASD: Thể thuật biến chiêu · E: Dung Hợp · W+Shift: Truy kích', 8); after(1.6, () => startWave(1)); after(10, () => hud.hint(isTouch ? 'Chạm phím 1 đến 7 để đổi ấn chú' : 'Đòn 4 hiện vòng sáng: bấm đúng nhịp để nổ HẮC THIỂM 100% · Phím 1-7 đổi ấn · Q mở Lãnh Địa', 7));
}
function continueRun() {
  const s = loadSave(); if (!s) return begin();
  setWorldMap('shrine', 52);
  if (!sfx.started) { try { sfx.start(); } catch {} } sfx.resume(); applyOpts(); reset();
  const baseMods = freshMods();
  mods = { ...baseMods };
  for (const [k, v] of Object.entries(s.mods)) {
    if (k in baseMods && typeof v === 'number' && Number.isFinite(v)) mods[k] = v;
  }
  mods.hp = Math.max(20, mods.hp);
  mods.ki = Math.max(20, mods.ki);
  mods.dash = clamp(Math.floor(mods.dash), 1, 6);
  mods.guardMax = clamp(mods.guardMax, 50, 300);
  mods.speed = clamp(mods.speed, .5, 2.5);
  player.cards = Array.isArray(s.cards) ? s.cards.filter(id => !!CARD_BY_ID[id]).slice(0, MAX_BUILD_SLOTS) : [];
  recalcCardStats();
  renderBuildHud();
  const fin = (v, fb) => (typeof v === 'number' && Number.isFinite(v)) ? v : fb;
  player.hp = clamp(fin(s.player?.hp, mods.hp), 1, mods.hp);
  player.ki = clamp(fin(s.player?.ki, mods.ki), 0, mods.ki);
  player.realm = clamp(fin(s.player?.realm, 0), 0, 100);
  player.dash = clamp(fin(s.player?.dash, mods.dash), 0, mods.dash);
  player.sign = clamp(Math.floor(fin(s.player?.sign, 0)), 0, SIGNS.length - 1);
  player.prev = clamp(Math.floor(fin(s.player?.prev, 3)), 0, SIGNS.length - 1);
  player.domainType = (s.player?.domainType === 'hands' || s.player?.domainType === 'void' || s.player?.domainType === 'shrine') ? s.player.domainType : 'shrine';
  if (player.prev === player.sign) player.prev = (player.sign + 3) % SIGNS.length;
  game.kills = Math.max(0, Math.floor(fin(s.kills, 0))); game.time = Math.max(0, fin(s.time, 0));
  game.endless = !!s.endless || s.wave > 5; game.won = !!s.won || s.wave > 5;
  game.hintF = s.hintF ?? 1; game.hintR = s.hintR ?? 0;
  inp.lx = inp.ly = inp.ex = 0; hands.setSign(player.sign); hud.last = {}; hud.signs();
  show(null); game.mode = 'play'; hands.group.visible = true; focusGame(); lockPointer(); sfx.ui();
  after(1.0, () => startWave(s.wave));
}
function clearField() { if (shinraCine.on) stopShinraCine(true); clearBfWin(); el('void-overload')?.classList.remove('on'); cancelFcharge(); charge.on = false; charge.t = 0; charge.sign = -1; charge.announced = false; charge.sealStep = -1; if (chargeM) chargeM.visible = false; if (redTipM) redTipM.visible = false; if (fugaHand) fugaHand.visible = false; if (purpleHand) { handScene.remove(purpleHand); purpleHand.traverse(disposeMeshSafe); purpleHand = null; } if (chidoriHand) { handScene.remove(chidoriHand); chidoriHand.traverse(disposeMeshSafe); chidoriHand = null; } if (rasenHand) { handScene.remove(rasenHand); rasenHand.traverse(disposeMeshSafe); rasenHand = null; } if (amaterasuHand) { handScene.remove(amaterasuHand); amaterasuHand.traverse(disposeMeshSafe); amaterasuHand = null; } for (const e of yok) { scene.remove(e.root); if (e.isPvp) pvp.disposeActor(e); else e.dispose?.(); } yok.length = 0; for (const o of orbs) { scene.remove(o.m); o.m.traverse(disposeMeshSafe); } orbs.length = 0; for (const s of shots) s.hit?.(s, true); shots.length = 0; for (const fw of frostWalls) if (fw.mesh) { scene.remove(fw.mesh); disposeScultaClone(fw.mesh, true); } frostWalls.length = 0; for (const ew of earthWalls) removeEarthWall(ew); earthWalls.length = 0; timers.length = 0; fx.clear(); warps.length = 0; PT?.r?.clear(); HP?.r?.clear(); decals.r?.clear(); iceField.clear(); debris.clear(); bolts.list.length = 0; if (bolts.mesh) { bolts.used = 0; bolts.mesh.visible = false; } Object.assign(feel, { trauma: 0, stop: 0, slow: 1, slowT: 0, impact: 0, fov: 0, lines: 0, white: 0, aberr: 0, blur: 0, roll: 0 }); for (const d of dyn) { d.life = 0; d.hold = false; } G.uRealm.value.w = -1; G.uRealmK.value = 0; G.uRealmType.value = 0; realm.on = false; realm.rel = false; realm.shrine = false; realm.type = 'hands'; still.t = 0; world.visible = true; moon.color.set(0xa9c4ff); giants.rigs.forEach(r => r.g.visible = false); if (shrineObj) shrineObj.visible = false; if (voidObj) voidObj.visible = false; hands.auto = true; hands.tremble = 0; }
function reset() {
  clearField(); mods = freshMods(); Object.assign(player, { hp: 100, ki: 100, realm: 0, dash: 2, dashT: 0, inv: 0, cd: 0, fcd: 0, sign: 0, prev: 3, alive: true, yaw: 0, pitch: .05, y: 0, vy: 0, chain: 0, rooted: 0, slowT: 0, burnT: 0, burnTick: 0, amaterasuT: 0, amaterasuTick: 0, frozeT: 0, frozeImmT: 0, stunT: 0, shockT: 0, pullT: 0, timeStoppedT: 0, glide: null, domainType: 'shrine', meleeStep: 0, meleeResetT: 0, zoneT: 0, bfStreak: 0, chainWinT: 0, chainDmgT: 0, chaseT: 0, chaseTarget: null, lockTarget: null, airStep: 0, airHangT: 0, guard: 100, guardOn: false, parryWinT: 0, parryCd: 0, guardBreakT: 0, subWinT: 0, subCd: 0, lastAttacker: null, cards: [], cardEcho: 0, earthArmorT: 0, earthArmorType: null, wall: { on: false, nx: 0, nz: 0, col: null, cd: 0, footT: 0, tilt: 0 } }); renderBuildHud(); bfWin.on = false; hideBfRing(); player.pos.set(0, 0, 13); player.vel.set(0, 0, 0); player.imp.set(0, 0, 0); Object.assign(game, { wave: 0, kills: 0, left: 0, queue: [], endless: false, boss: null, won: false, time: 0, hintF: 0, hintR: 0, rainTo: 0 }); hands.setSign(0); hud.last = {}; el('bossbar').classList.remove('on'); FXU.uSealK.value = 0; game.sealTo = 0; PU.uShard.value = 0;
}
function pause() { if (!playing()) return; game.mode = 'pause'; inp.pauseAt = performance.now(); inp.keys = {}; inp.fire = false; inp.fuse = false; inp.melee = false; inp.guard = false; inp.free = false; player.guardOn = false; cancelFcharge(); charge.on = false; charge.t = 0; charge.sign = -1; charge.announced = false; charge.sealStep = -1; hands.auto = true; hands.tremble = 0; if (fugaHand) fugaHand.visible = false; inp.lx = inp.ly = inp.ex = 0; el('savemsg').textContent = ''; show('pause'); syncLockHint(); document.exitPointerLock?.(); if (!pvp.active) sfx.suspend(); }
function resume() { if (game.mode !== 'pause') return; sfx.resume(); inp.free = false; inp.lx = inp.ly = inp.ex = 0; show(null); game.mode = 'play'; focusGame(); lockPointer(); syncLockHint(); }
function toTitle() { pvp.disconnect(); pvp.releaseModels(); setWorldMap('shrine', 52); sfx.resume(); reset(); game.mode = 'title'; show('title'); syncLockHint(); snd.level = 0; hands.group.visible = true; el('best').textContent = game.best ? `Kỷ lục cao nhất: Đợt ${game.best}` : ''; syncSaveUI(); }
const KAN = ['', '壱', '弐', '参', '肆', '伍', '陸', '漆', '捌', '玖', '拾'];
function startWave(n) {
  game.wave = n; saveRun(n, false); const b = n % 5 === 0, q = game.queue = []; const add = (k, c) => { for (let i = 0; i < c; i++) q.push(k); };
  if (b) { q.push('boss'); add('husk', 4 + n / 5); add('drifter', 2 + n / 5 | 0); } else { add('husk', 4 + Math.round(n * 1.8)); add('drifter', n > 1 ? Math.round((n - 1) * 1.35) : 0); add('brute', n > 2 ? Math.floor((n - 1) / 1.7) : 0); q.sort(() => Math.random() - .5); }
  game.left = q.length; game.qt = b ? 2.2 : .8; hud.announce(KAN[n] || String(n), b ? 'Ác Linh Đa Diện' : `Đợt ${n}`, 2.6, b ? 'Kẻ mang mọi khuôn mặt đã nuốt chửng' : ''); sfx.wave(); snd.level = b ? 3 : 2; game.rainTo = b ? 1 : 0; game.sealTo = b ? 0 : .0;
}
function spawnOne(kind) {
  const a = rnd(TAU), d = kind === 'boss' ? 16 : rnd(12, 24), p = kind === 'boss' ? clampArena(V3(player.pos.x + FWf().x * 16, 0, player.pos.z + FWf().z * 16), ARENA - 4) : V3(player.pos.x + Math.sin(a) * d, 0, player.pos.z + Math.cos(a) * d); clampArena(p, ARENA - 3); if (p.distanceTo(player.pos) < 8) { p.sub(player.pos).setLength(10).add(player.pos); clampArena(p, ARENA - 3); }
  const e = new Yokai(kind, p), n = game.wave, s = 1 + (n - 1) * .085 + Math.max(0, n - 6) * .06; e.hp = e.hpMax = e.K.hp * s; e.dmgK = 1 + (n - 1) * .045; e.spawnT = kind === 'boss' ? 2.4 : 1.05; e.yaw = Math.atan2(player.pos.x - p.x, player.pos.z - p.z); yok.push(e); decals.add(D_INK, p.x, p.z, 2.6 * e.K.s, e.spawnT + 1.6, e.K.col, 1); sfx.rise(p);
  if (kind === 'boss') { game.boss = e; el('bossbar').classList.add('on'); hud.last.bh = -1; e.pat = 0; after(1.2, () => { sfx.roar(e.pos); shake(.7); feel.white = .15; }); }
}
function bossDown(e) { game.boss = null; el('bossbar').classList.remove('on'); hitStop(.16); impactFrame(e.center(), COL.blood, .16); slowmo(.2, 1.5); shake(1); const c = e.center(); for (let i = 0; i < 6; i++) after(i * .13, () => { const q = c.clone().add(dirR().multiplyScalar(2)); voidBlast(q, 3); fireBlast(q, 2.6); }); for (const o of yok.slice()) if (o !== e && !o.dead) after(rnd(.3, 1), () => o.dead || hurt(o, 9999)); game.rainTo = 0; }
function waveDone() {
  heal(25); snd.level = 1; player.ki = mods.ki; if (game.wave > game.best) { game.best = game.wave; try { localStorage.setItem('ketsuin.best', game.best); } catch {} }
  if (game.wave === 5 && !game.won) { game.won = true; after(2.6, () => { game.mode = 'over'; document.exitPointerLock?.(); el('win-kills').textContent = `Bạn đã tiêu diệt ${game.kills} ác linh trong ${fmt(game.time)}.`; show('win'); }); } else after(1.7, fortunes);
}
const fmt = s => { const m = Math.floor(s / 60), q = Math.floor(s % 60); return `${m}:${String(q).padStart(2, '0')}`; };
function die() { player.alive = false; inp.fire = false; inp.melee = false; inp.guard = false; player.guardOn = false; player.zoneT = 0; player.bfStreak = 0; player.chainWinT = 0; player.chainDmgT = 0; player.chaseT = 0; player.chaseTarget = null; player.lockTarget = null; player.airStep = 0; player.airHangT = 0; player.parryWinT = 0; player.guardBreakT = 0; player.subWinT = 0; player.lastAttacker = null; bfWin.on = false; hideBfRing(); slowmo(.25, 1.6); sfx.over(); snd.level = 0; hands.auto = false; hands.go('down', .7, 0); after(.55, () => { game.mode = 'over'; document.exitPointerLock?.(); const n = Math.max(0, game.wave - 1); el('over-line').textContent = `Bạn đã trấn giữ ngôi đền qua ${n} đợt và tiêu diệt ${game.kills} ác linh.`; syncSaveUI(); show('over'); }); }

/* chọn thẻ kỹ năng giữa các đợt (PvE dùng chung bộ CARDS) */
let fortuneReplaceCard = null;
function finishFortunePick() {
  fortuneReplaceCard = null;
  el('fortune-rep')?.classList.remove('on');
  saveRun(game.wave + 1, true);
  sfx.ready(); show(null); game.mode = 'play'; focusGame(); lockPointer(); hud.last = {};
  after(1.2, () => startWave(game.wave + 1));
}
function confirmFortuneReplace(slotIdx) {
  if (!fortuneReplaceCard || slotIdx < 0 || slotIdx >= player.cards.length) return;
  equipCard(fortuneReplaceCard, slotIdx);
  finishFortunePick();
}
function cancelFortuneReplace() {
  fortuneReplaceCard = null;
  el('fortune-rep')?.classList.remove('on');
}
function fortunes() {
  if (!player.alive || game.mode !== 'play') return;
  const L = rollCardChoices({ ownedIds: player.cards, mods, isPvp: false, count: 3 });
  if (!L.length) { after(1.0, () => startWave(game.wave + 1)); return; }
  game.mode = 'fortune'; inp.keys = {}; inp.fire = false; inp.fuse = false; inp.melee = false; inp.guard = false; player.guardOn = false; fortuneReplaceCard = null; el('fortune-rep')?.classList.remove('on');
  document.exitPointerLock?.(); sfx.draw();
  el('slips').innerHTML = L.map((c, i) => {
    const cat = CARD_CATS[c.cat];
    return `<button class="slip ${cat.cls}" id="slip-${i}" style="--i:${i}"><u>${i + 1}</u><em class="cat-tag">${cat.label}</em><b>${c.k}</b><strong>${c.name}</strong><div class="card-formula">${c.formula}</div><span class="card-desc">${c.desc}</span></button>`;
  }).join('');
  [...el('slips').children].forEach((n, i) => n.onclick = () => {
    const card = L[i];
    if (card.slotted && player.cards.length >= MAX_BUILD_SLOTS) {
      fortuneReplaceCard = card;
      const box = el('fortune-rep');
      if (box) {
        const slotsHtml = player.cards.map((id, si) => {
          const old = CARD_BY_ID[id], cat = old ? CARD_CATS[old.cat] : CARD_CATS.synergy;
          return `<button type="button" class="rep-btn ${cat.cls}" data-s="${si}"><u>${si + 1}</u><b>${old?.k || '?'}</b><span>${old?.name || id}</span></button>`;
        }).join('');
        box.innerHTML = `<div class="rep-hd">ĐÃ ĐẦY 5 Ô · Chọn ô để đổi đè bằng <b>${card.name}</b> (Phím 1–5)</div><div class="rep-row">${slotsHtml}<button type="button" class="rep-cancel">Hủy (Esc)</button></div>`;
        box.querySelectorAll('.rep-btn').forEach(b => b.onclick = () => confirmFortuneReplace(+b.dataset.s));
        box.querySelector('.rep-cancel').onclick = () => cancelFortuneReplace();
        box.classList.add('on');
      }
      return;
    }
    equipCard(card);
    finishFortunePick();
  });
  show('fortune');
}

/* ---------- spirits' minds ---------- */
function hitPlayer(d, from, isDot = false, hOpts = null) {
  if (!player.alive || realm.on && realm.t < 2) return 'none';
  if (shinraCine.on) return 'inv';
  // Active Earth Release Defensive Armors (Sand Dome / Iron Sand / Diamond Ice)
  if (!isDot && player.earthArmorT > 0) {
    if (player.earthArmorType === 'sand') {
      player.guard = Math.min(mods.guardMax || 100, player.guard + 12);
      burst(10, camera.position.clone().addScaledVector(FW, 1.3), { t: P_SPARK, a: COL.earthHot, ka: 5, b: COL.earth, kb: 2, s0: .04, s1: .08, e: .01, v0: 3, v1: 9, st: .3, l0: .14, l1: .28 });
      sfx.hit(player.pos, false);
      return 'inv';
    }
    if (player.earthArmorType === 'iron') {
      d *= .40;
      const tgt = (hOpts?.attacker && !hOpts.attacker.dead) ? hOpts.attacker : (pvp.active && hOpts?.fromSlot != null ? pvp.actors.get(hOpts.fromSlot) : near(player.pos, 22)[0]);
      if (tgt && !tgt.dead && !(tgt.isPvp && tgt.isAlly)) {
        bolts.add(V3(player.pos.x, player.y + 1.3, player.pos.z), tgt.center(), { w: .10, life: .22, k: 2.8, forks: 1 });
        hurt(tgt, 22, { sign: 4, fuse: true, stun: .28, col: COL.bolt });
        sfx.zap();
      }
    } else if (player.earthArmorType === 'diamond') {
      d *= .45;
      const att = (hOpts?.attacker && !hOpts.attacker.dead) ? hOpts.attacker : (pvp.active && hOpts?.fromSlot != null ? pvp.actors.get(hOpts.fromSlot) : null);
      if (att && !att.dead && !(att.isPvp && att.isAlly) && att.pos.distanceTo(player.pos) < 5.5) {
        hurt(att, 18, { sign: 2, freeze: 2.2, knock: 8, col: COL.ice });
        sfx.ice(att.pos);
      }
    }
  }
  if (!isDot && player.inv > 0) { if (player.dashT > -.12 && !player.perf) { player.perf = 1; slowmo(.3, .55); sfx.perfect(); player.ki = Math.min(mods.ki, player.ki + 30); player.dash = Math.min(mods.dash, player.dash + 1); player.realm = Math.min(100, player.realm + 5); hud.announce('避', 'Né Hoàn Hảo', .9); feel.lines = .7; } return 'inv'; }
  // Parry (Tap F within 0.22s of impact)
  if (!isDot && player.parryWinT > 0 && player.guardBreakT <= 0) {
    player.parryWinT = 0;
    player.parryCd = .14;
    player.inv = Math.max(player.inv, .40);
    player.ki = Math.min(mods.ki, player.ki + 25);
    player.guard = Math.min(100, player.guard + 20);
    player.realm = Math.min(100, player.realm + (realm.on ? 0 : 8 * mods.realm));
    player.chainWinT = 1.45;
    hitStop(.08);
    slowmo(.35, .26);
    shake(.24);
    feel.fov = Math.max(feel.fov, 6);
    const fxP = from ? from.clone().setY(Math.max(1.2, player.y + 1.3)) : camera.position.clone().addScaledVector(FW, 1.8);
    parryFx(fxP);
    sfx.parry(fxP);
    if (hOpts?.orb) {
      const o = hOpts.orb;
      o.back = true;
      o.v.copy(FW).multiplyScalar(28);
      o.life = 2.2;
    }
    const att = hOpts?.attacker;
    if (att && !att.dead) {
      att.stun = Math.max(att.stun || 0, 1.35);
      att.st = 'chase';
      att.cool = 1.1;
      const fwd = V3(FW.x, 0, FW.z).normalize();
      Object.assign(bfWin, { on: true, t: 0, targets: [{ e: att, d: att.pos.distanceTo(player.pos), p: att.center().clone() }], pos: att.center().clone(), fwd, dmg: 46, knock: 12, lift: 3.0, stun: .9 });
    } else if (pvp.active && hOpts?.fromSlot != null) {
      pvp.send({ t: 'parried', toSlot: hOpts.fromSlot, fromSlot: pvp.mySlot });
      const oppAct = pvp.actors.get(hOpts.fromSlot);
      if (oppAct && !oppAct.dead) {
        if (oppAct.isBot && pvp.isHost) {
          oppAct.stun = Math.max(oppAct.stun, 1.35);
          oppAct.guardOn = false; oppAct.botGuardT = 0; oppAct.botWindupT = 0;
        }
        if (oppAct.pos.distanceTo(player.pos) < 5.6) {
          const fwd = V3(FW.x, 0, FW.z).normalize();
          Object.assign(bfWin, { on: true, t: 0, targets: [{ e: oppAct, d: oppAct.pos.distanceTo(player.pos), p: oppAct.center().clone() }], pos: oppAct.center().clone(), fwd, dmg: 46, knock: 12, lift: 2.5, stun: .85 });
        }
      }
    }
    if (hasCard('vow_parry')) {
      player.dash = mods.dash;
      procCard('vow_parry');
      spawnVowSealFx(handPoint(), 1.1);
      blast(player.pos, 4.5, 24, { knock: 11, stun: .45, col: COL.gold });
    }
    if (hasCard('parry_bolt')) {
      procCard('parry_bolt');
      const boltTargets = [];
      if (att && !att.dead) boltTargets.push(att);
      else if (pvp.active && hOpts?.fromSlot != null) { const oa = pvp.actors.get(hOpts.fromSlot); if (oa && !oa.dead) boltTargets.push(oa); }
      for (const e of yok) {
        if (boltTargets.length >= 2) break;
        if (!e.dead && !(e.isPvp && e.isAlly) && !boltTargets.includes(e) && e.pos.distanceTo(player.pos) < 24) boltTargets.push(e);
      }
      const hp = handPoint();
      for (const bt of boltTargets) {
        bolts.add(hp, bt.center(), { w: .13, life: .24, k: 3.6, forks: 2 });
        hurt(bt, 24, { sign: 1, stun: .45, col: COL.bolt, knock: 3 });
      }
      if (boltTargets.length) sfx.zap();
    }
    hud.hint('弾 · PHẢN ĐÒN! (+25 Chú Lực · Bấm đấm để Phản Công Hắc Thiểm!)', 1.8);
    return 'parry';
  }
  // Guard (Hold F: -75% damage, consumes Guard bar; Guard Break if bar hits 0)
  if (!isDot && player.guardOn && player.guard > 0 && !hasCard('vow_parry')) {
    const gCost = hOpts?.guardDmg || Math.max(14, d * 1.15);
    player.guard = Math.max(0, player.guard - gCost);
    if (player.guard <= 0) {
      player.guardOn = false;
      player.guardBreakT = 1.8;
      player.stunT = Math.max(player.stunT || 0, 1.1);
      shake(.5); feel.aberr = Math.max(feel.aberr, .85);
      sfx.shatter(player.pos);
      hud.announce('砕', 'PHÁ THỦ!', 1.2, 'Choáng 1.1s');
      d *= .65;
    } else {
      d *= .25;
      if ((player.dashDrT || 0) > 0 && mods.dashDr > 0) d *= (1 - mods.dashDr);
      player.hp = Math.max(1, player.hp - d);
      player.inv = pvp.active ? .08 : .22;
      shake(.14); hands.kick = .6; sfx.guardBlock(player.pos);
      burst(6, camera.position.clone().addScaledVector(FW, 1.4), { t: P_SPARK, a: COL.gold, ka: 6, b: COL.white, kb: 2, s0: .03, s1: .06, e: .01, v0: 3, v1: 9, st: .3, l0: .12, l1: .24 });
      hud.hint('防 · Đỡ đòn (-75% sát thương)', .9);
      return 'guard';
    }
  }
  if (!isDot) {
    if (player.wall?.on && d >= 12) detachWall(.45);
    player.subWinT = .45;
    if (hOpts?.attacker && !hOpts.attacker.dead) player.lastAttacker = hOpts.attacker;
    else if (pvp.active && hOpts?.fromSlot != null) player.lastAttacker = pvp.actors.get(hOpts.fromSlot) || null;
    else if (from) player.lastAttacker = { pos: from.clone(), yaw: Math.atan2(player.pos.x - from.x, player.pos.z - from.z), dead: false };
  }
  if ((player.dashDrT || 0) > 0 && mods.dashDr > 0) d *= (1 - mods.dashDr);
  player.hp -= d; if (!isDot) player.inv = pvp.active ? .12 : .45;
  if (pvp.active && !realm.on) player.realm = Math.min(100, player.realm + d * .085 * mods.realm);
  PU.uHurt.value = Math.max(PU.uHurt.value, isDot ? .45 : 1);
  if (!isDot) { shake(.45); feel.aberr = Math.max(feel.aberr, .7); sfx.hurt(); if (from) { const dx = from.x - player.pos.x, dz = from.z - player.pos.z; feel.roll = Math.sign(dx * RT.x + dz * RT.z) * .06; } }
  if (player.hp <= 0) { player.hp = 0; if (pvp.active) pvp.onLocalDie(); else die(); }
  return 'hit';
}
function throwOrb(e, p, v, dmg, s = .22) { const g = new THREE.Group(), b = mesh('sph', fx.mat('hole'), null, s), r = mesh('plane', fx.mat('disk'), null, s * 3.4); b.material.uniforms.uCol.value.copy(e.K.col); r.material.uniforms.uCol.value.copy(e.K.col); g.add(b, r); g.position.copy(p); scene.add(g); orbs.push({ p: p.clone(), v: v.clone(), m: g, r, life: 5, dmg, s, from: e, col: e.K.col }); sfx.orb(p); }
function slam(e, r, dmg) { const p = e.pos.clone().add(V3(Math.sin(e.yaw), 0, Math.cos(e.yaw)).multiplyScalar(1.3 * e.K.s)); decals.add(D_SHOCK, p.x, p.z, r * 2.5, .6, e.K.col, 3.4); decals.add(D_CRACK, p.x, p.z, r * 1.6, 6, e.K.col, Math.random()); debris.add(10, V3(p.x, .3, p.z), 6, 7, .22, C(.09, .09, .095)); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; PT.add(p.x, .3, p.z, Math.cos(a) * r * 2.4, .6, Math.sin(a) * r * 2.4, .9, .7, 2.4, P_SMOKE, COL.dust, 1.3, COL.smoke, 1, 0, { drag: 2.6 }); } warp(V3(p.x, .4, p.z), .3, r * 1.4, .9, .4); shake(.6 * falloff(p)); sfx.stomp(p); flashLight(V3(p.x, .8, p.z), e.K.col, 60, .35); if (Math.hypot(player.pos.x - p.x, player.pos.z - p.z) < r && player.y < .55) hitPlayer(dmg, p, false, { attacker: e, guardDmg: 45 }); }
const spiral = (e, n) => { for (let i = 0; i < n; i++) after(i * .07, () => { if (e.dead) return; const a = e.yaw + i * .62, c = e.pos.clone().setY(2.4); throwOrb(e, c.add(V3(Math.sin(a) * 2.4, 0, Math.cos(a) * 2.4)), V3(Math.sin(a), -.10, Math.cos(a)).multiplyScalar(9.5), 11, .24); }); };
function think(e, dt) {
  const K = e.K;
  let P = player.pos, targetSlot = pvp.mySlot, targetIsCli = false, targetActor = null, targetAlive = player.alive;
  if (pvp.active && e.pvpNpcId && pvp.isHost) {
    let bestD = Infinity;
    targetAlive = false;
    if (player.alive) { bestD = e.pos.distanceTo(player.pos); P = player.pos; targetSlot = 0; targetIsCli = false; targetActor = null; targetAlive = true; }
    for (const a of pvp.actors.values()) {
      if (a.dead) continue;
      const d = e.pos.distanceTo(a.pos);
      if (d < bestD) { bestD = d; P = a.pos; targetSlot = a.pvpSlot; targetIsCli = true; targetActor = a; targetAlive = true; }
    }
  }
  const dx = P.x - e.pos.x, dz = P.z - e.pos.z, D = Math.hypot(dx, dz) || 1; e.t += dt; const u = e.u; u.uHit.value = Math.max(0, u.uHit.value - dt * 7);
  if (e.dead) { u.uDis.value = Math.min(1, e.t / (K.boss ? 2.4 : .95)); e.pos.x += e.imp.x * dt * .5; e.pos.z += e.imp.z * dt * .5; e.y += dt * .3; e.imp.multiplyScalar(Math.exp(-3 * dt)); e.root.rotation.x = -Math.min(.5, e.t * .8); e.sync(); return e.t > (K.boss ? 2.5 : 1); }
  if (e.st === 'spawn') { const k = clamp(e.t / e.spawnT); e.y = lerp(-e.h * 1.05, K.fly ? .45 : 0, easeOut(k)); if (Math.random() < .5) burst(1, V3(e.pos.x, .1, e.pos.z), { t: P_INK, a: COL.ink, ka: 1, b: COL.ink, kb: 1, add: 0, s0: .2 * K.s, s1: .5 * K.s, e: .5, v0: 1, v1: 4, g: 9, l0: .4, l1: .8, up: 1, r: .5 * K.s }); e.animate(dt, P); if (k >= 1) { e.st = 'chase'; e.t = 0; } e.sync(); return; }
  // ailments
  if (e.burn > 0) { e.burn -= dt; e.bt = (e.bt || 0) - dt; if (Math.random() < .5) { const c = e.center(); PT.add(c.x + rnd(-.3, .3) * K.s, rnd(.4, 1.6) * K.s + e.y, c.z + rnd(-.3, .3) * K.s, 0, 1.6, 0, rnd(.3, .6), .45 * K.s, .1, P_FLAME, COL.hot, 2.6, COL.ember, .5, .9); } if (e.bt < 0) { e.bt = .5; hurt(e, 5, { quiet: true, col: COL.fire, sign: 2 }); if (e.dead) return; } }
  if (e.amaterasu && !e.dead) {
    e.amt = (e.amt || 0) - dt;
    if (Math.random() < .85) {
      const c = e.center();
      PT.add(c.x + rnd(-.38, .38) * K.s, rnd(.3, 1.7) * K.s + e.y, c.z + rnd(-.38, .38) * K.s, rnd(-.3, .3), rnd(1.8, 3.6), rnd(-.3, .3), rnd(.32, .62), .55 * K.s, .14, P_INK, COL.ink, 1, COL.ink, 1, 0);
      if (Math.random() < .45) PT.add(c.x + rnd(-.32, .32) * K.s, rnd(.3, 1.6) * K.s + e.y, c.z + rnd(-.32, .32) * K.s, rnd(-.3, .3), rnd(1.5, 3.2), rnd(-.3, .3), rnd(.24, .48), .40 * K.s, .10, P_FLAME, COL.amaterasuEdge, 2.4, COL.ink, .6, .75);
    }
    if (e.amt <= 0) { e.amt = .30; hurt(e, 14 + e.hpMax * .022, { quiet: true, col: COL.amaterasuEdge, sign: 2 }); if (e.dead) return; }
  }
  if (e.slow > 0) e.slow -= dt; if (e.stun > 0) { e.stun -= dt; if (Math.random() < .12) { const c = e.center(); bolts.add(c.clone().add(dirR().multiplyScalar(.7 * K.s)), c.clone().add(dirR().multiplyScalar(.7 * K.s)), { w: .035, life: .10, k: 2 }); } }
  if (e.froze > 0) { e.froze -= dt; if (e.froze <= 0) { u.uIce.value = 0; burst(8, e.center(), { t: P_SHARD, a: COL.ice, ka: 1.4, b: COL.ice, kb: .5, add: .5, s0: .05, s1: .1, e: .03, v0: 1, v1: 4, g: 10, l0: .3, l1: .7 }); } }
  const act = e.froze <= 0 && e.stun <= 0 && !e.air, sl = (e.slow > 0 ? .5 : 1) * (realm.on ? .45 : 1); let wx = 0, wz = 0;
  // PvP corner camp patrol / leash
  let campLeash = false;
  if (pvp.active && e.pvpCamp != null && pvp.isHost) {
    const cm = pvp.camps[e.pvpCamp];
    if (cm) {
      const hdx = cm.x - e.pos.x, hdz = cm.z - e.pos.z, hd = Math.hypot(hdx, hdz);
      if (!cm.engaged || !targetAlive || Math.hypot(P.x - cm.x, P.z - cm.z) > 21) {
        campLeash = true;
        const a = G.uTime.value * .55 + e.seed * 3;
        const tx = cm.x + Math.cos(a) * 4.5 - e.pos.x, tz = cm.z + Math.sin(a) * 4.5 - e.pos.z, td = Math.hypot(tx, tz) || 1;
        if (td > .9) { wx = tx / td * .55; wz = tz / td * .55; }
        let da = Math.atan2(wx, wz) - e.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); e.yaw += clamp(da, -3 * dt, 3 * dt);
        if (hd > 18) { wx = hdx / hd; wz = hdz / hd; }
      }
    }
  }
  if (act && !campLeash) {
    const turn = e.st === 'strike' ? 0 : (K.boss ? 2.6 : 6) * (e.st === 'wind' ? .55 : 1); let da = Math.atan2(dx, dz) - e.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); e.yaw += clamp(da, -turn * dt, turn * dt); e.cool -= dt * sl;
    if (e.st === 'chase') {
      const nx = dx / D, nz = dz / D;
      if (K.fly) { const want = 11, f = clamp((D - want) / 3, -1, 1); wx = nx * f - nz * e.strafe * .7; wz = nz * f + nx * e.strafe * .7; if (Math.random() < dt * .25) e.strafe *= -1; if (e.cool < 0 && D < 22) { e.st = 'wind'; e.t = 0; e.windT = K.wind; } }
      else { const stop = K.reach * .72; const f = D > stop ? 1 : 0; const wv = Math.sin(G.uTime.value * .8 + e.seed * 5) * .45 * clamp((D - 3) / 6); wx = nx * f - nz * wv; wz = nz * f + nx * wv;
        if (e.pvpBoss) {
          if (Math.hypot(e.pos.x, e.pos.z) > 22) { wx = -e.pos.x / 22; wz = -e.pos.z / 22; }
          pvp.bossThink(e, D, P, targetIsCli);
        } else if (K.boss) bossThink(e, D);
        else if (D < K.reach + .25 && e.cool < 0) { e.st = 'wind'; e.t = 0; e.windT = K.wind * rnd(.9, 1.2); e.side = rnd() < .5 ? 1 : -1; if (e.kind === 'brute') decals.add(D_WARN, e.pos.x + nx * 2, e.pos.z + nz * 2, 9.4, e.windT + .08, K.col, .8); }
      }
      for (const o of yok) if (o !== e && !o.dead) { const x = e.pos.x - o.pos.x, z = e.pos.z - o.pos.z, d = Math.hypot(x, z), m = (e.r + o.r) * 1.25; if (d < m && d > .01) { wx += x / d * (1 - d / m) * 2.2; wz += z / d * (1 - d / m) * 2.2; } }
    } else if (e.st === 'wind' && e.t >= e.windT / sl) { e.st = 'strike'; e.t = 0; e.hitDone = false; if (e.kind === 'husk') { e.imp.x += Math.sin(e.yaw) * 7; e.imp.z += Math.cos(e.yaw) * 7; } }
    else if (e.st === 'strike') {
      if (!e.hitDone && e.t > .10) {
        e.hitDone = true;
        if (e.act) e.act(e);
        else if (K.fly) {
          const p = e.center().add(V3(Math.sin(e.yaw) * .6, .1, Math.cos(e.yaw) * .6));
          const lead = targetIsCli ? V3() : player.vel.clone().multiplyScalar(D / 26);
          const v = V3(P.x + lead.x, 1.35 + (targetIsCli ? (targetActor?.y || 0) : player.y), P.z + lead.z).sub(p).normalize().multiplyScalar(13.5);
          throwOrb(e, p, v, K.dmg * e.dmgK);
          if (pvp.active && pvp.isHost && targetIsCli) pvp.send({ t: 'npcOrb', p: [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)], v: [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)], d: Math.round(K.dmg * e.dmgK) });
        } else if (e.kind === 'brute') {
          slam(e, 4.7, K.dmg * e.dmgK);
          if (pvp.active && pvp.isHost) {
            const sp = e.pos.clone().add(V3(Math.sin(e.yaw), 0, Math.cos(e.yaw)).multiplyScalar(1.3 * e.K.s));
            pvp.damageActorsInRadius(sp.x, sp.z, 4.7, Math.round(K.dmg * e.dmgK), [sp.x, sp.z]);
          }
        } else {
          sfx.whoosh(e.pos);
          if (D < K.reach + .65) {
            if (targetIsCli && targetActor) pvp.applyNpcHitToSlot(targetSlot, Math.round(K.dmg * e.dmgK), [e.pos.x, e.pos.z]);
            else if (player.y < 1.6) hitPlayer(K.dmg * e.dmgK, e.pos, false, { attacker: e });
          }
        }
      }
      if (e.t > (K.boss ? .8 : .62)) { e.st = 'chase'; e.t = 0; e.act = null; e.cool = e.pvpBoss ? rnd(.25, .58) : K.boss ? rnd(.45, .95) : K.fly ? rnd(1.4, 3) : rnd(.5, 1.3); }
    }
  }
  const l = Math.hypot(wx, wz), sp = K.speed * sl * (1 + game.wave * .015) * (e.pvpBoss ? 1.45 : 1); if (l > 1) { wx /= l; wz /= l; } const ac = 1 - Math.exp(-(act ? 7 : 5) * dt); e.vel.x += (wx * sp - e.vel.x) * ac; e.vel.z += (wz * sp - e.vel.z) * ac; e.pos.x += (e.vel.x + e.imp.x) * dt; e.pos.z += (e.vel.z + e.imp.z) * dt; e.imp.multiplyScalar(Math.exp(-4.2 * dt)); clampArena(e.pos, ARENA + .5);
  resolveColliders(e.pos, e.r * .7); { const x = e.pos.x - P.x, z = e.pos.z - P.z, d = Math.hypot(x, z), m = e.r + .55; if (d < m && d > .01) { e.pos.x = P.x + x / d * m; e.pos.z = P.z + z / d * m; } }
  const fl = K.fly ? .45 + Math.sin(G.uTime.value * 1.6 + e.seed) * .16 : 0; if (e.air) { e.vy -= 20 * dt; e.y += e.vy * dt; if (e.y <= fl && e.vy < 0) { e.y = fl; e.air = false; e.vy = 0; if (e.slammed) { e.slammed = false; e.stun = Math.max(e.stun, .95); decals.add(D_SHOCK, e.pos.x, e.pos.z, 7.2, .55, COL.gold, 3.2); decals.add(D_CRACK, e.pos.x, e.pos.z, 4.8, 6, COL.gold, Math.random()); debris.add(10, V3(e.pos.x, .3, e.pos.z), 5, 6, .18, C(.12, .12, .14)); sfx.stomp(e.pos); shake(.32 * falloff(e.pos)); hurt(e, 18, { melee: true, quiet: true, col: COL.gold }); } else if (!K.fly) { e.stun = Math.max(e.stun, .45); burst(5, V3(e.pos.x, .2, e.pos.z), { t: P_SMOKE, a: COL.dust, ka: 1, b: COL.dust, kb: .5, add: 0, s0: .4, s1: .7, e: 1.4, v0: .5, v1: 2, l0: .4, l1: .8, flat: .3 }); } } } else e.y = damp(e.y, fl, 6, dt);
  if (e.M.rag.userData.v === undefined) e.M.rag.userData.v = 1; e.animate(dt * sl, P); e.sync(); if (Math.random() < .10 * K.s) { const c = e.center(); PT.add(c.x + rnd(-.25, .25) * K.s, c.y + rnd(-.5, .4) * K.s, c.z + rnd(-.25, .25) * K.s, 0, .5, 0, rnd(.7, 1.3), .3 * K.s, .9 * K.s, P_SMOKE, COL.ash, .8, COL.ash, .5, .0, { turb: .3 }); }
}
function bossThink(e, D) {
  if (e.cool > 0) return; const rage = e.hp < e.hpMax * .5; e.pat = (e.pat + 1) % (rage ? 5 : 4); const go = (w, act, warn) => { e.st = 'wind'; e.t = 0; e.windT = w * (rage ? .8 : 1); e.act = act; if (warn) warn(); }; const k = e.dmgK;
  if (D < 7.5 && e.pat % 2 === 0) go(.95, b => slam(b, 7.4, 25 * k), () => decals.add(D_WARN, e.pos.x + Math.sin(e.yaw) * 4, e.pos.z + Math.cos(e.yaw) * 4, 14.8, .95 * (rage ? .8 : 1) + .1, e.K.col, .9));
  else if (e.pat === 1) go(.9, b => { sfx.roar(b.pos); spiral(b, rage ? 26 : 17); }); else if (e.pat === 2) go(.8, b => { b.imp.x += Math.sin(b.yaw) * 30; b.imp.z += Math.cos(b.yaw) * 30; shake(.3); sfx.whoosh(b.pos); after(.42, () => { if (!b.dead) slam(b, 5.6, 22 * k); }); }, () => { const f = V3(Math.sin(e.yaw), 0, Math.cos(e.yaw)); for (let i = 1; i < 5; i++) decals.add(D_WARN, e.pos.x + f.x * i * 2.4, e.pos.z + f.z * i * 2.4, 4.4, .9, e.K.col, .6); });
  else if (e.pat === 3) go(1.0, () => { for (let i = 0; i < (rage ? 9 : 6); i++) { const p = ground(V3(player.pos.x + (i ? rnd(-7, 7) : 0), 0, player.pos.z + (i ? rnd(-7, 7) : 0)), ARENA); decals.add(D_WARN, p.x, p.z, 5, .85 + i * .08, COL.blood, 1); after(.85 + i * .08, () => { strike(p, COL.blood, .6); if (Math.hypot(player.pos.x - p.x, player.pos.z - p.z) < 2.4) hitPlayer(17 * k, p); }); } }, () => { e.signTo = 1; });
  else go(.9, b => { sfx.roar(b.pos); for (let i = 0; i < 2; i++) { game.left++; spawnOne(rnd() < .5 ? 'husk' : 'drifter'); } });
}

/* ---------- step ---------- */
const SIGN_LIFT = [2.2, 4.2, 3.4, 3.8, 3.0, 5.6, 3.6, 4.4];
const lookD = { x: 0, y: 0 }; let handLight;
const _lockP = V3();
function pickLockTarget(maxDist = 44) {
  let best = null, bs = 1e9;
  const o = camera.position;
  for (const e of yok) {
    if (e.dead || (e.isPvp && e.isAlly)) continue;
    e.center(_lockP);
    const to = _lockP.sub(o);
    const d = to.length();
    if (d > maxDist || d < .2) continue;
    const ang = Math.acos(clamp(to.dot(FW) / d, -1, 1));
    if (ang > 1.05) continue;
    const score = ang * 11 + d * .08 - (e.isPvp ? 1.8 : 0);
    if (score < bs) { bs = score; best = e; }
  }
  return best;
}
function toggleSoftLock() {
  if (!playing() || !player.alive) return;
  if (player.lockTarget && !player.lockTarget.dead) {
    player.lockTarget = null;
    sfx.ui();
    hud.hint('Đã mở khóa mục tiêu', 1.1);
    return;
  }
  const t = pickLockTarget(44);
  if (t) {
    player.lockTarget = t;
    sfx.ui();
    const nm = t.pvpName || (t.K?.boss ? 'Ác Linh Đa Diện' : 'Mục tiêu');
    hud.hint(`鎖 · Khóa mềm: ${nm} (Tab / Chuột giữa để mở)`, 1.6);
  } else {
    hud.hint('Không có mục tiêu trong tầm nhìn để khóa', 1.1);
  }
}
function updateLockReticle() {
  const lr = el('lock-ret'); if (!lr) return;
  const t = player.lockTarget;
  if (!t || t.dead || !playing() || !player.alive) {
    lr.classList.remove('on');
    return;
  }
  t.center(_lockP);
  const dist = _lockP.distanceTo(camera.position);
  _lockP.project(camera);
  if (_lockP.z > 1 || _lockP.z < -1) {
    lr.classList.remove('on');
    return;
  }
  const sx = (_lockP.x * .5 + .5) * innerWidth;
  const sy = (-_lockP.y * .5 + .5) * innerHeight;
  lr.style.transform = `translate3d(${sx.toFixed(1)}px,${sy.toFixed(1)}px,0)`;
  const sp = lr.querySelector('span');
  if (sp) sp.textContent = `${t.pvpName || (t.K?.boss ? 'BOSS' : 'ĐỊCH')} · ${Math.round(dist)}m`;
  lr.classList.add('on');
}
const isLocalVoidActive = () => Boolean(realm.on && realm.type === 'void' && realm.t > .25 && realm.t < 8.65);
const isOppVoidLocked = () => Boolean(pvp.active && pvp.oppDomain.on && !realm.on && !pvp.clash.on && pvp.oppDomain.type === 'void' && pvp.oppDomain.t > .25 && pvp.oppDomain.t < 8.65);

/* ---------- Đại Thần La Thiên Chinh (Pain Shinra Tensei Cinematic Finisher) ---------- */
const shinraCine = { on: false, t: 0, dur: 3.15, origin: V3(), startY: 0, blastDone: false, avatar: null, camAngle: 0, coreOrb: null };
function hasShinraExecTarget() {
  for (const e of yok) {
    if (e.dead || (e.isPvp && e.isAlly)) continue;
    if (e.hp > 0 && e.hp / Math.max(1, e.hpMax) <= .10) return true;
  }
  return false;
}
function canShinraFinisher() {
  return playing() && player.alive && !shinraCine.on && fuseKey(player.sign, player.prev) === '5-7' && player.fcd <= 0 && (realm.on || player.ki >= 34 * mods.kiCost) && hasShinraExecTarget();
}
function createShinraAvatar() {
  const g = new THREE.Group();
  const cloakM = new THREE.MeshStandardMaterial({ color: 0x101118, roughness: .72, metalness: .15, emissive: 0x220408, emissiveIntensity: .6 });
  const trimM = new THREE.MeshBasicMaterial({ color: 0xd82828 });
  const skinM = new THREE.MeshStandardMaterial({ color: 0xdcb99c, roughness: .6 });
  const hairM = new THREE.MeshStandardMaterial({ color: 0xd96828, roughness: .55, emissive: 0x441604, emissiveIntensity: .35 });
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xcfb8ff });
  const body = new THREE.Mesh(new THREE.ConeGeometry(.56, 1.52, 12), cloakM);
  body.position.y = .76;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(.25, .32, .26, 10, 1, true), cloakM);
  collar.position.y = 1.46;
  const cloud1 = new THREE.Mesh(new THREE.TorusGeometry(.16, .035, 6, 12), trimM);
  cloud1.position.set(.20, .82, .26); cloud1.scale.set(1.2, .75, 1);
  const cloud2 = cloud1.clone(); cloud2.position.set(-.18, .48, .36);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.20, 12, 10), skinM);
  head.position.y = 1.66;
  const hair = new THREE.Mesh(new THREE.ConeGeometry(.24, .28, 7), hairM);
  hair.position.set(0, 1.82, -.02);
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(.032, 8, 6), eyeM); eyeL.position.set(-.07, 1.67, .175);
  const eyeR = eyeL.clone(); eyeR.position.x = .07;
  const armL = new THREE.Group(); armL.position.set(-.30, 1.38, 0);
  const armLM = new THREE.Mesh(new THREE.CapsuleGeometry(.09, .58, 5, 8), cloakM);
  armLM.position.y = -.28; armL.add(armLM);
  const armR = new THREE.Group(); armR.position.set(.30, 1.38, 0);
  const armRM = new THREE.Mesh(new THREE.CapsuleGeometry(.09, .58, 5, 8), cloakM);
  armRM.position.y = -.28; armR.add(armRM);
  const coreOrb = mesh('sph', fx.mat('shell'), V3(0, 1.25, .28), .35);
  coreOrb.material.uniforms.uCol.value.copy(COL.wind);
  coreOrb.material.uniforms.uPow.value = 1.8;
  coreOrb.material.uniforms.uK.value = 2.5;
  const halo = new THREE.Mesh(new THREE.RingGeometry(.65, .78, 32), new THREE.MeshBasicMaterial({ color: 0xe6d4ff, transparent: true, opacity: .68, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.position.set(0, 1.35, -.28);
  g.add(body, collar, cloud1, cloud2, head, hair, eyeL, eyeR, armL, armR, coreOrb, halo);
  g.userData = { armL, armR, coreOrb, halo };
  return g;
}
function spawnShinraSandstormFx(origin) {
  const c = origin.clone().setY(1.2);
  sfx.clap(); sfx.boom(c, 2.2); sfx.wind(c);
  impactFrame(null, COL.wind, .22); hitStop(.12); shake(1.1); feel.white = .65; feel.fov = 26; feel.lines = 1; feel.aberr = 1;
  // 3 expanding atmospheric pressure domes (Pain Almighty Push wave)
  const sandCol = C(.86, .68, .42), sandDark = C(.62, .45, .26);
  for (let w = 0; w < 3; w++) {
    after(w * .08, () => {
      const sh = mesh('sph', fx.mat('shell'), origin.clone().setY(1.5));
      sh.material.uniforms.uCol.value.copy(w === 0 ? COL.white : w === 1 ? sandCol : COL.wind);
      sh.material.uniforms.uPow.value = 1.4;
      fx.add(sh, 1.05, k => {
        sh.scale.setScalar(2 + 56 * easeOut(k));
        sh.material.uniforms.uK.value = (w === 0 ? 4.2 : 2.6) * (1 - k) ** 1.3;
      });
    });
  }
  decals.add(D_SHOCK, origin.x, origin.z, 54, 1.35, sandCol, 4.5);
  decals.add(D_SHOCK, origin.x, origin.z, 34, .95, COL.white, 3.8);
  flashLight(origin.clone().setY(12), sandCol, 320, .8);
  warp(origin.clone().setY(4), .65, 36, 2.2, .9);
  // Sweeping 360-degree sandstorm & dust hurricane rolling from center to arena edge (without destroying buildings)
  for (let ring = 0; ring < 3; ring++) {
    after(ring * .10, () => {
      const count = 42;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + rnd(-.06, .06);
        const r0 = 1.8 + ring * 3.5;
        const spd = rnd(26, 44);
        PT.add(
          origin.x + Math.cos(a) * r0, rnd(.3, 3.2), origin.z + Math.sin(a) * r0,
          Math.cos(a) * spd, rnd(.6, 4.2), Math.sin(a) * spd,
          rnd(.85, 1.55), 1.8 + ring * .5, 6.2,
          P_SMOKE, sandCol, 1.25, sandDark, .45, .35, { drag: 1.15, turb: 2.2 }
        );
        if (i % 2 === 0) {
          PT.add(
            origin.x + Math.cos(a) * r0, rnd(.6, 4.5), origin.z + Math.sin(a) * r0,
            Math.cos(a) * spd * 1.25, rnd(-.5, 3.0), Math.sin(a) * spd * 1.25,
            rnd(.45, .95), .08, .02,
            P_SPARK, COL.white, 6, sandCol, 2, 1, { st: .65, drag: .9 }
          );
        }
      }
    });
  }
}
function startShinraFinisher() {
  if (shinraCine.on) return;
  shinraCine.on = true;
  shinraCine.t = 0;
  shinraCine.dur = 3.15;
  shinraCine.origin.copy(player.pos);
  shinraCine.startY = player.y;
  shinraCine.blastDone = false;
  shinraCine.camAngle = player.yaw;
  player.inv = 4.2;
  player.vel.set(0, 0, 0);
  player.imp.set(0, 0, 0);
  player.vy = 0;
  player.guardOn = false;
  hands.group.visible = false;
  const av = createShinraAvatar();
  av.position.set(player.pos.x, player.y, player.pos.z);
  av.rotation.y = player.yaw + Math.PI;
  scene.add(av);
  shinraCine.avatar = av;
  sfx.implode(player.pos.clone().setY(2));
  hud.announce('神羅', 'ĐẠI THẦN LA THIÊN CHINH', 2.4, 'Thế giới này sẽ biết thế nào là đau khổ...');
}
function stopShinraCine(aborted = false) {
  if (!shinraCine.on) return;
  shinraCine.on = false;
  if (shinraCine.avatar) {
    scene.remove(shinraCine.avatar);
    shinraCine.avatar.traverse(disposeMeshSafe);
    shinraCine.avatar = null;
  }
  hands.group.visible = true;
  if (!aborted) {
    player.y = 0; player.vy = 0; player.inv = Math.max(player.inv, 1.0);
  }
}
function stepShinraCine(rt) {
  if (!shinraCine.on) return;
  shinraCine.t += rt;
  const t = shinraCine.t, o = shinraCine.origin, av = shinraCine.avatar;
  player.inv = Math.max(player.inv, 1.5);
  player.vel.set(0, 0, 0); player.imp.set(0, 0, 0); player.vy = 0;
  // Phase 1 (0 -> 1.35s): Ascend high into the sky like Pain above Konoha
  const peakY = 26;
  if (t < 1.35) {
    const u = easeOut(clamp(t / 1.35));
    player.y = lerp(shinraCine.startY, peakY, u);
    if (Math.random() < .65) {
      const a = rnd(TAU), r = rnd(2, 14);
      PT.add(o.x + Math.cos(a) * r, rnd(.2, 4), o.z + Math.sin(a) * r, -Math.cos(a) * 3, rnd(8, 18), -Math.sin(a) * 3, .65, .35, .12, P_SMOKE, C(.82, .68, .48), .7, COL.wind, .3, .3);
    }
  } else if (t < 1.85) {
    // Phase 2 (1.35 -> 1.85s): Hover at zenith, compress atmosphere
    player.y = peakY + Math.sin((t - 1.35) * 8) * .22;
    feel.trauma = Math.max(feel.trauma, .28 * ((t - 1.35) / .5));
    feel.aberr = Math.max(feel.aberr, .55 * ((t - 1.35) / .5));
  } else {
    // Phase 3 (1.85 -> 3.15s): Almighty Push detonation + sandstorm sweep
    if (!shinraCine.blastDone) {
      shinraCine.blastDone = true;
      spawnShinraSandstormFx(o);
      if (pvp.active) pvp.sendCast('shinraFin', '5-7', 1);
      for (const orb of orbs) orb.dead = true;
      const edge = ARENA - 1.8;
      for (const e of yok.slice()) {
        if (e.dead || (e.isPvp && e.isAlly)) continue;
        const dx = e.pos.x - o.x, dz = e.pos.z - o.z;
        const L = Math.hypot(dx, dz) || 1;
        const nx = L > .05 ? dx / L : Math.cos(rnd(TAU)), nz = L > .05 ? dz / L : Math.sin(rnd(TAU));
        const isExec = (e.hp / Math.max(1, e.hpMax)) <= .10;
        if (e.isPvp) {
          if (e.isBot && pvp.isHost) {
            e.pos.x = nx * edge; e.pos.z = nz * edge; clampArena(e.pos, edge);
            e.imp.set(nx * 26, 0, nz * 26); e.stun = Math.max(e.stun, 1.8); e.guardOn = false;
            const dmg = isExec ? (e.hp + 999) : Math.max(1, e.hpMax * .50);
            pvp.hitActor(e, dmg, { isDot: true });
          } else {
            pvp.sendHit(isExec ? 9999 : e.hpMax * .50, { exec: isExec, pctDmg: isExec ? 0 : .50, dir: V3(nx, 0, nz), knock: 28, lift: 6.5, stun: 1.8 }, e.pvpSlot);
          }
          continue;
        }
        // Push PvE/NPC target to the edge of the map (without breaking buildings)
        e.pos.x = nx * edge; e.pos.z = nz * edge; clampArena(e.pos, edge); resolveColliders(e.pos, e.r || .6);
        if (e.imp) e.imp.set(nx * 24, 0, nz * 24);
        e.vy = Math.max(e.vy || 0, 7.5); if (e.y < .1) e.y = .1;
        e.stun = Math.max(e.stun || 0, 1.8);
        if (isExec) {
          if (pvp.active && e.pvpNpcId && !pvp.isHost) {
            pvp.send({ t: 'npcDmg', id: e.pvpNpcId, d: 99999, st: 1.8, fr: 0, bn: 0 });
          } else {
            e.hp = 0; kill(e, { col: COL.wind });
          }
        } else {
          const halfDmg = Math.max(1, e.hpMax * .50);
          if (pvp.active && e.pvpNpcId && !pvp.isHost) {
            pvp.send({ t: 'npcDmg', id: e.pvpNpcId, d: Math.round(halfDmg), st: 1.8, fr: 0, bn: 0 });
          } else {
            e.hp = Math.max(1, e.hp - halfDmg);
            e.u.uHit.value = 1;
            if (pvp.active && e.pvpNpcId && pvp.isHost) pvp.onNpcDamaged(e, halfDmg, 'host');
          }
        }
      }
      hud.hit(true);
    }
    const downU = smooth(2.45, 3.15, t);
    player.y = lerp(peakY, 0, downU);
  }
  if (av) {
    av.position.set(o.x, player.y, o.z);
    av.rotation.y = shinraCine.camAngle + Math.PI;
    const { armL, armR, coreOrb, halo } = av.userData;
    const spread = t < 1.35 ? lerp(.25, 1.15, clamp(t / 1.35)) : t < 1.85 ? 1.35 : 1.55;
    armL.rotation.z = -spread; armR.rotation.z = spread;
    halo.rotation.z += rt * 2.4;
    if (t < 1.85) {
      const s = t < 1.35 ? (.3 + t * .4) : lerp(1.1, .28, (t - 1.35) / .5);
      coreOrb.scale.setScalar(s);
    } else {
      coreOrb.scale.setScalar(lerp(1.5, 22, easeOut(clamp((t - 1.85) / .45))));
      coreOrb.material.uniforms.uK.value = Math.max(0, 4 * (1 - clamp((t - 1.85) / .45)));
    }
  }
  if (t >= shinraCine.dur) stopShinraCine(false);
}

function stepPlayer(dt, rt) {
  if (shinraCine.on) {
    inp.lx = inp.ly = inp.vx = inp.vz = 0;
    return;
  }
  const K = inp.keys, s = opts.sens;
  const oppVoidLock = isOppVoidLocked();
  const timeStopped = (player.timeStoppedT || 0) > 0;
  el('void-overload')?.classList.toggle('on', oppVoidLock);
  const hardCC = (player.frozeT || 0) > 0 || (player.stunT || 0) > 0 || oppVoidLock || timeStopped;
  if (oppVoidLock || timeStopped) {
    inp.vx = inp.vz = 0; player.vel.x = 0; player.vel.z = 0; player.imp.set(0, 0, 0); player.vy = 0;
    cancelFcharge();
    if (charge.on) { if (charge.sign === 0) { hands.auto = true; hands.tremble = 0; } charge.on = false; charge.t = 0; charge.sign = -1; charge.announced = false; charge.sealStep = -1; if (fugaHand) fugaHand.visible = false; }
    if (oppVoidLock) { feel.aberr = Math.max(feel.aberr, .78); feel.blur = Math.max(feel.blur, .42); }
  }
  const lookMul = (oppVoidLock || timeStopped) ? 0 : player.frozeT > 0 ? .22 : (player.stunT > 0 || player.rooted > 0) ? .40 : (player.shockT > 0 ? .88 : 1);
  lookD.x = clamp(-inp.lx * s * lookMul, -.45, .45); lookD.y = clamp(-inp.ly * s * lookMul, -.45, .45); inp.lx = inp.ly = 0; player.yaw += lookD.x; player.pitch = clamp(player.pitch + lookD.y, -1.35, 1.35);
  // Soft Lock-On camera assist (tracks smoothly during CQC strafing & air combat without fighting mouse aim)
  if (player.lockTarget) {
    const lt = player.lockTarget;
    if (lt.dead || (lt.isPvp && lt.isAlly) || !player.alive) {
      player.lockTarget = null;
    } else {
      lt.center(_lockP);
      const dx = _lockP.x - player.pos.x, dz = _lockP.z - player.pos.z;
      const hd = Math.hypot(dx, dz);
      if (hd > 48) {
        player.lockTarget = null;
      } else if (!oppVoidLock && !player.wall?.on && hd > .25) {
        const wantYaw = Math.atan2(-dx, -dz);
        const eyeY = 1.66 + player.y;
        const wantPitch = clamp(Math.atan2(_lockP.y - eyeY, hd), -1.15, 1.15);
        let dYaw = wantYaw - player.yaw;
        dYaw = Math.atan2(Math.sin(dYaw), Math.cos(dYaw));
        const dPitch = wantPitch - player.pitch;
        const closeOrAir = hd < 10 || player.y > .35 || (lt.y || 0) > .35;
        const mousePull = Math.hypot(lookD.x, lookD.y) > .014 ? .24 : 1;
        const yawRate = (closeOrAir ? 8.5 : 5.2) * mousePull * lookMul;
        const pitchRate = (closeOrAir ? 6.5 : 4.2) * mousePull * lookMul;
        player.yaw += dYaw * (1 - Math.exp(-yawRate * rt));
        player.pitch = clamp(player.pitch + dPitch * (1 - Math.exp(-pitchRate * rt)), -1.35, 1.35);
      }
    }
  }
  inp.vx = clamp((K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0) + inp.mx, -1, 1); inp.vz = clamp((K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0) + inp.my, -1, 1); if (!player.alive || hardCC) inp.vx = inp.vz = 0;
  RT.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
  const F = FWf(); let x = RT.x * inp.vx + F.x * inp.vz, z = RT.z * inp.vx + F.z * inp.vz; const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l; }
  const canGuard = !hasCard('vow_parry') && inp.guard && player.alive && !hardCC && player.guardBreakT <= 0 && player.guard > 0 && !charge.on && !fcharge.on;
  if (canGuard && !player.guardOn) { hands.q.length = 0; hands.wait = 0; hands.go('guardX', .08, 1); }
  else if (!canGuard && player.guardOn && hands.name === 'guardX') hands.go(hands.rest(), .18, 0);
  player.guardOn = canGuard;
  const moveSlow = (player.rooted > 0 ? .3 : 1) * (player.slowT > 0 ? .52 : 1) * (player.shockT > 0 ? .82 : 1) * (player.guardOn ? .48 : 1);
  const sp = 6.4 * mods.speed * (realm.on && realm.type === 'void' ? 1.25 : 1) * moveSlow, ud = still.t > 0 ? rt : dt;
  player.rooted = Math.max(0, (player.rooted || 0) - ud);
  player.slowT = Math.max(0, (player.slowT || 0) - ud);
  player.frozeT = Math.max(0, (player.frozeT || 0) - ud);
  player.frozeImmT = Math.max(0, (player.frozeImmT || 0) - ud);
  player.stunT = Math.max(0, (player.stunT || 0) - ud);
  player.shockT = Math.max(0, (player.shockT || 0) - ud);
  player.pullT = Math.max(0, (player.pullT || 0) - ud);
  if ((player.timeStoppedT || 0) > 0) player.timeStoppedT = Math.max(0, player.timeStoppedT - rt);
  // Active DoT effects (Burn & Amaterasu)
  if (player.alive && player.burnT > 0) {
    player.burnT = Math.max(0, player.burnT - ud);
    if ((player.burnTick = (player.burnTick || 0) - ud) <= 0) {
      player.burnTick = .55;
      hitPlayer(5, null, true);
    }
  }
  if (player.alive && player.amaterasuT > 0) {
    player.amaterasuT = Math.max(0, player.amaterasuT - ud);
    if ((player.amaterasuTick = (player.amaterasuTick || 0) - ud) <= 0) {
      player.amaterasuTick = .48;
      hitPlayer(8, null, true);
      feel.aberr = Math.max(feel.aberr, .35);
    }
  }
  const W = player.wall || (player.wall = { on: false, nx: 0, nz: 0, col: null, cd: 0, footT: 0, tilt: 0, q: new THREE.Quaternion(), up: V3(0, 1, 0) });
  if (!W.q) { W.q = new THREE.Quaternion(); W.up = V3(0, 1, 0); }
  if (W.cd > 0) W.cd = Math.max(0, W.cd - ud);
  if (W.on && (hardCC || !player.alive || player.glide || player.ki <= .5 || shinraCine.on)) detachWall(.32);
  if (W.on) {
    const hit = findWallSurface(player.pos, player.y, 1.08);
    if (!hit) {
      if (W.col && player.y >= W.col.h - 1.15) {
        player.pos.x -= W.nx * .95; player.pos.z -= W.nz * .95;
        player.y = W.col.h + .05; player.vy = 2.8;
        sfx.jump(); hud.hint('屋 · ĐÃ LÊN MÁI NHÀ!', 1.2);
        detachWall(.32);
      } else {
        detachWall(.22);
      }
    } else {
      W.nx = hit.nx; W.nz = hit.nz; W.col = hit.col;
      const nx = W.nx, nz = W.nz;
      // Upright Titanfall-style wall movement: project camera forward/right onto vertical wall plane
      const fDot = FW.x * nx + FW.z * nz;
      const intoWall = -fDot;
      let wfX = FW.x - nx * fDot, wfZ = FW.z - nz * fDot;
      let wfY = intoWall > .15 ? (FW.y < -.32 ? FW.y : Math.max(FW.y, intoWall * .92)) : FW.y;
      const wfL = Math.hypot(wfX, wfY, wfZ);
      if (wfL < .15) { wfX = 0; wfY = 1; wfZ = 0; }
      else { wfX /= wfL; wfY /= wfL; wfZ /= wfL; }
      const rDot = RT.x * nx + RT.z * nz;
      let wrX = RT.x - nx * rDot, wrZ = RT.z - nz * rDot;
      const wrL = Math.hypot(wrX, wrZ);
      if (wrL < .15) { wrX = nz; wrZ = -nx; }
      else { wrX /= wrL; wrZ /= wrL; }
      let mx = wfX * inp.vz + wrX * inp.vx;
      let my = wfY * inp.vz;
      let mz = wfZ * inp.vz + wrZ * inp.vx;
      const ml = Math.hypot(mx, my, mz);
      if (ml > 1) { mx /= ml; my /= ml; mz /= ml; }
      const wallSp = 9.2 * mods.speed * (realm.on && realm.type === 'void' ? 1.2 : 1) * moveSlow;
      const wa = 1 - Math.exp(-13 * ud);
      player.vel.x += (mx * wallSp - player.vel.x) * wa;
      player.vy += (my * wallSp - player.vy) * wa;
      player.vel.z += (mz * wallSp - player.vel.z) * wa;
      player.pos.x += player.vel.x * ud;
      player.pos.z += player.vel.z * ud;
      player.y = Math.max(0, player.y + player.vy * ud);
      // Solid collision check while climbing so player can never clip into adjacent buildings
      resolveColliders(player.pos, .42, player.y);
      // Re-snap feet to wall surface (supports smooth corner wrapping around buildings!)
      const snap = findWallSurface(player.pos, player.y, 1.08);
      if (snap) {
        W.nx = snap.nx; W.nz = snap.nz; W.col = snap.col;
        player.pos.x = snap.sx; player.pos.z = snap.sz;
        resolveColliders(player.pos, .42, player.y);
      }
      const wSpd = Math.hypot(player.vel.x, player.vy, player.vel.z);
      player.ki = Math.max(0, player.ki - (wSpd > 1.2 ? 1.1 : .35) * ud);
      if (wSpd > 1.2) {
        W.footT = (W.footT || 0) + ud;
        if (W.footT >= .22) { W.footT = 0; sfx.foot(); spawnWallChakraFx(player.pos, player.y, W.nx, W.nz, false); }
      }
      // Step smoothly back onto street when running down to ground
      if (player.y <= .04 && player.vy < -.5) {
        player.y = 0; player.vy = 0; sfx.foot(); detachWall(.24);
      } else if (player.y >= hit.col.h - .45 && player.vy > .5) {
        // Vault onto rooftop!
        player.pos.x -= W.nx * .95; player.pos.z -= W.nz * .95;
        player.y = hit.col.h + .05; player.vy = 2.8;
        sfx.jump(); hud.hint('屋 · ĐÃ LÊN MÁI NHÀ!', 1.2);
        detachWall(.32);
      }
    }
  }
  if (!W.on) {
    if (player.glide) { const g = player.glide; g.t += rt / g.d; player.pos.lerpVectors(g.a, g.b, Math.min(1, g.t)); if (g.t >= 1) player.glide = null; }
    else if (player.dashT > 0) { player.pos.addScaledVector(player.dd, 27 * ud); player.vel.copy(player.dd).multiplyScalar(8); } else { const floorNow = getFloorY(player.pos, player.y); const a = 1 - Math.exp(-(player.y > floorNow + .05 ? 3 : 11) * ud); player.vel.x += (x * sp - player.vel.x) * a; player.vel.z += (z * sp - player.vel.z) * a; player.pos.addScaledVector(player.vel, ud); }
    // External knockback / pull impulse (not erased by ground friction!)
    if (player.imp.lengthSq() > .001) {
      player.pos.addScaledVector(player.imp, ud);
      player.imp.multiplyScalar(Math.exp(-(player.y > .05 ? 2.2 : 4.4) * ud));
    }
    if (player.dashT > -.2) { player.dashT -= ud; if (player.dashT <= -.2) player.perf = 0; }
    if (player.airHangT > 0) player.airHangT = Math.max(0, player.airHangT - ud);
    const floorY = getFloorY(player.pos, player.y);
    if ((player.y > floorY || player.vy > 0) && !oppVoidLock && !timeStopped) {
      player.vy -= (player.airHangT > 0 ? 4.2 : 18) * ud;
      player.y += player.vy * ud;
      if (player.y <= floorY) {
        player.y = floorY; player.vy = 0; player.airStep = 0; player.airHangT = 0;
        shake(.06); feel.land = .10; sfx.foot();
      }
    }
    // Ninja Wall-Walk Attach (pushing into any climbable wall/building/structure)
    if (W.cd <= 0 && !hardCC && !player.glide && player.alive && player.ki > 2) {
      const hit = findWallSurface(player.pos, player.y, .84);
      if (hit) {
        const pushInto = x * -hit.nx + z * -hit.nz;
        const hSpd = Math.hypot(player.vel.x, player.vel.z);
        const wantAttach = pushInto > .25 && (player.y > .10 || player.dashT > 0 || hSpd > 1.4 || inp.vz > .4);
        if (wantAttach) {
          W.on = true; W.nx = hit.nx; W.nz = hit.nz; W.col = hit.col; W.footT = 0;
          player.pos.x = hit.sx; player.pos.z = hit.sz;
          if (player.y < .25) player.y = .35;
          player.vy = Math.max(0, player.vy * .35); player.airHangT = 0; player.airStep = 0; player.dashT = Math.min(player.dashT, 0);
          spawnWallChakraFx(player.pos, player.y, W.nx, W.nz, true);
          sfx.foot(); feel.fov = Math.max(feel.fov, 3.0);
        }
      }
    }
    clampArena(player.pos); resolveColliders(player.pos, .42, player.y);
    // Solid body separation against PvP opponents/allies so Taijutsu lunges never clip through them
    if (pvp.active && player.alive) {
      for (const a of pvp.actors.values()) {
        if (a.dead || Math.abs(player.y - (a.y || 0)) > 1.85) continue;
        const dx = player.pos.x - a.pos.x, dz = player.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz), minD = 1.18;
        if (d < minD) {
          const nx = d > .001 ? dx / d : -Math.sin(player.yaw);
          const nz = d > .001 ? dz / d : -Math.cos(player.yaw);
          const push = minD - d;
          player.pos.x += nx * push;
          player.pos.z += nz * push;
          clampArena(player.pos);
        }
      }
    }
    const v = Math.hypot(player.vel.x, player.vel.z); if (player.y <= floorY + .05 && v > 1) { player.stepT += v * ud; if (player.stepT > 2.5) { player.stepT = 0; sfx.foot(); } }
  } else {
    if (player.dashT > -.2) { player.dashT -= ud; if (player.dashT <= -.2) player.perf = 0; }
    if (player.airHangT > 0) player.airHangT = Math.max(0, player.airHangT - ud);
    clampArena(player.pos); resolveColliders(player.pos, .42, player.y);
  }
  player.inv -= ud; player.cd -= ud; player.fcd = Math.max(0, player.fcd - ud); if (player.dashDrT > 0) player.dashDrT -= ud;
  if (player.parryWinT > 0) player.parryWinT = Math.max(0, player.parryWinT - ud);
  if (player.parryCd > 0) player.parryCd = Math.max(0, player.parryCd - ud);
  if (player.guardBreakT > 0) player.guardBreakT = Math.max(0, player.guardBreakT - ud);
  const gMax = mods.guardMax || 100;
  if (!player.guardOn && player.guardBreakT <= 0 && player.guard < gMax) player.guard = Math.min(gMax, player.guard + 24 * (((mods.ironGuard || 0) > 0 || hasCard('surv_iron')) ? 1.35 : 1) * ud);
  if (player.subWinT > 0) { player.subWinT = Math.max(0, player.subWinT - ud); if (player.subWinT <= 0) player.lastAttacker = null; }
  if (player.subCd > 0) player.subCd = Math.max(0, player.subCd - ud);
  if (player.earthArmorT > 0) { player.earthArmorT = Math.max(0, player.earthArmorT - ud); if (player.earthArmorT <= 0) player.earthArmorType = null; }
  stepBlackFlashWin(rt);
  if (player.meleeResetT > 0) { player.meleeResetT -= ud; if (player.meleeResetT <= 0) player.meleeStep = 0; }
  if (player.chainWinT > 0) player.chainWinT = Math.max(0, player.chainWinT - ud);
  if (player.chainDmgT > 0) player.chainDmgT = Math.max(0, player.chainDmgT - ud);
  if (player.chaseT > 0) { player.chaseT = Math.max(0, player.chaseT - ud); if (player.chaseT <= 0) player.chaseTarget = null; }
  if (player.zoneT > 0) { player.zoneT = Math.max(0, player.zoneT - ud); if (player.zoneT <= 0) { player.bfStreak = 0; HU.uEnCol.value.copy(SIGNS[player.sign].col); } }
  const kiRegen = mods.regen + (player.zoneT > 0 ? 2.5 : 0);
  player.ki = Math.min(mods.ki, player.ki + kiRegen * ud * (inp.fire ? .55 : 1)); if (player.alive && mods.hpRegen > 0 && player.hp < mods.hp) player.hp = Math.min(mods.hp, player.hp + mods.hpRegen * ud); if (player.dash < mods.dash) player.dash = Math.min(mods.dash, player.dash + ud / 1.6); if ((player.chainT -= dt) < 0) player.chain = 0;
  if (inp.want != null && !(realm.on && !realm.rel)) { const w = inp.want; inp.want = null; chooseSign(w); }
  if (fcharge.on) {
    fcharge.t = Math.min(fcharge.max, fcharge.t + ud * mods.chargeSpd * (player.chainDmgT > 0 ? 1.65 : 1));
    const pct = clamp(fcharge.t / fcharge.max);
    hands.energy = 2.0 + pct * 1.4;
    feel.fov = Math.min(feel.fov, -6 * pct);
    feel.trauma = Math.max(feel.trauma, .18 * pct);
    if (fcharge.key === '6-7') {
      feel.aberr = Math.max(feel.aberr, .55 * pct);
      if (fcharge.t >= .22 && fcharge.phase < 1) {
        fcharge.phase = 1;
        hands.go('purpleMerge', .24, 1, 0);
      }
      if (fcharge.t >= .58 && fcharge.phase < 2) {
        fcharge.phase = 2;
        hands.go('purpleFlick', .14, 1, 0);
        feel.white = .28;
        sfx.purpleMerge();
      }
    }
    if (!inp.fuse) releaseFuse();
    return;
  }
  const canAct = player.alive && !hardCC && !(player.rooted > 0) && !player.guardOn && hands.auto !== false, free = realm.on;
  const canCast = canAct && player.cd <= 0;
  const canSpell = canAct && (player.cd <= 0 || player.chainWinT > 0);
  if (inp.melee && canCast && !charge.on) { doMelee(); return; }
  const canCharge = player.sign === 0 || player.sign === 6 || player.sign === 7;
  if (canCharge) {
    if (inp.fire && canSpell && !charge.on) {
      const S = SIGNS[player.sign], cost = S.cost * mods.kiCost;
      if (free || player.ki >= cost) {
        if (player.chainWinT > 0) { player.chainWinT = 0; player.chainDmgT = 1.6; }
        charge.on = true; charge.sign = player.sign; charge.t = 0; charge.announced = false; charge.sealStep = -1; hands.energy = 1.9;
        if (player.sign === 0 && realm.on && realm.shrine) { hands.auto = false; hands.go('fugaDraw', .14, 1); sfx.fugaCharge(); }
      }
      else if (canCast) { doMelee(); }
    } else if (inp.fire && charge.on) {
      charge.t = Math.min(charge.max, charge.t + ud * mods.chargeSpd * (player.chainDmgT > 0 ? 1.65 : 1));
      const cPct = clamp(charge.t / charge.max);
      hands.energy = 1.7 + cPct * 1.3;
      if (charge.sign === 0 && !(realm.on && realm.shrine)) {
        let nextStep = -1;
        for (let i = 0; i < GOUKA_SEALS.length; i++) if (cPct >= GOUKA_SEALS[i].at) nextStep = i;
        if (nextStep > (charge.sealStep ?? -1)) {
          charge.sealStep = nextStep;
          hands.auto = false;
          hands.go(GOUKA_SEALS[nextStep].pose, .13, 1);
          sfx.handSeal(nextStep);
          if (nextStep === GOUKA_SEALS.length - 1) sfx.goukaCharge();
        }
      }
      if (charge.sign === 0 && !charge.announced && cPct >= .28) {
        charge.announced = true;
        if (realm.on && realm.shrine) {
          hud.announce('開', 'Fūga · Táo', 1.3, 'Open the Furnace');
        } else {
          hud.announce('火', 'Hỏa Độn · Hào Hỏa Cầu', 1.4, 'Tỵ → Dần → Hợi → Ngọ → Dần · Nhả chuột để phóng đại hỏa cầu');
        }
      }
      if (charge.sign === 0 && !(realm.on && realm.shrine) && cPct >= .22) {
        hands.tremble = Math.max(hands.tremble, .14 + cPct * .28);
      }
    } else if (!inp.fire && charge.on) {
      const pct = clamp(charge.t / charge.max), cs = charge.sign, S = SIGNS[cs];
      const isFuga = cs === 0 && realm.on && realm.shrine && pct >= .28;
      const isGouka = cs === 0 && !isFuga && pct >= .28;
      const extraCost = isGouka ? Math.round(14 * pct) : 0;
      const cost = (S.cost + extraCost) * mods.kiCost;
      charge.on = false; charge.t = 0; charge.sign = -1; charge.announced = false; charge.sealStep = -1;
      if (cs === 0) { hands.auto = true; hands.tremble = 0; if (fugaHand) fugaHand.visible = false; }
      if (free || player.ki >= S.cost * mods.kiCost) {
        if (!free) player.ki = Math.max(0, player.ki - cost);
        player.cd = S.cd * (isGouka ? (1.25 + pct * .85) : 1) * (player.chainDmgT > 0 ? .65 : 1); hands.energy = 1.8 + pct * 1.0; CAST[cs](pct);
        if (pvp.active) pvp.sendCast('sign', cs, pct, isFuga ? { fuga: 1 } : isGouka ? { gouka: 1 } : null);
        player.castN = (player.castN || 0) + 1;
        if (mods.echo > 0 && !isFuga && !isGouka && player.castN % Math.max(2, 5 - mods.echo) === 0) after(.14, () => CAST[cs](pct * .5));
        if (player.cardEcho > 0 && !isFuga && !isGouka) { player.cardEcho = 0; procCard('bf_free_sign'); after(.13, () => CAST[cs](pct * .55)); }
        if (player.chainDmgT > 0 && hasCard('vow_cqc')) { procCard('vow_cqc'); blast(player.pos.clone().addScaledVector(FWf(), 2.2), 4.2, 22, { knock: 9, stun: .3, guardDmg: 40, col: COL.gold, quiet: true }); }
      } else sfx.empty();
    }
  } else {
    if (charge.on) { if (charge.sign === 0) { hands.auto = true; hands.tremble = 0; } charge.on = false; charge.t = 0; charge.sign = -1; charge.announced = false; charge.sealStep = -1; if (fugaHand) fugaHand.visible = false; }
    if (inp.fire && canSpell) {
      const S = SIGNS[player.sign], cost = S.cost * mods.kiCost;
      if (free || player.ki >= cost) {
        const linked = player.chainWinT > 0;
        if (linked) { player.chainWinT = 0; player.chainDmgT = .85; }
        if (!free) player.ki -= cost;
        player.cd = S.cd * (linked ? .65 : 1); hands.energy = 1.7; CAST[player.sign]();
        if (pvp.active) pvp.sendCast('sign', player.sign, 1);
        player.castN = (player.castN || 0) + 1;
        if (mods.echo > 0 && player.castN % Math.max(2, 5 - mods.echo) === 0) after(.12, () => CAST[player.sign]());
        if (player.cardEcho > 0) { const sCopy = player.sign; player.cardEcho = 0; procCard('bf_free_sign'); after(.13, () => CAST[sCopy]()); }
        if (linked && hasCard('vow_cqc')) { procCard('vow_cqc'); blast(player.pos.clone().addScaledVector(FWf(), 2.2), 4.2, 22, { knock: 9, stun: .3, guardDmg: 40, col: COL.gold, quiet: true }); }
      } else if (canCast) { doMelee(); }
    }
  }
}
function placeCamera(rt) {
  if (shinraCine.on) {
    const t = shinraCine.t, o = shinraCine.origin, py = player.y + 1.3;
    const ang = shinraCine.camAngle + (t < 1.35 ? t * .55 : t < 1.85 ? .74 + (t - 1.35) * .3 : .89 + (t - 1.85) * .25);
    const dist = t < 1.35 ? lerp(5.5, 11.5, easeOut(t / 1.35)) : t < 1.85 ? lerp(11.5, 15.5, (t - 1.35) / .5) : lerp(15.5, 24.5, easeOut(clamp((t - 1.85) / .8)));
    const camY = t < 1.35 ? lerp(2.2, py - 3.8, easeOut(t / 1.35)) : t < 1.85 ? lerp(py - 3.8, py + 4.5, (t - 1.35) / .5) : py + 6.5;
    camera.position.set(o.x + Math.sin(ang) * dist, Math.max(1.8, camY), o.z + Math.cos(ang) * dist);
    const lookY = t < 1.85 ? py : lerp(py, 2.5, easeOut(clamp((t - 1.85) / .55)));
    camera.lookAt(o.x, lookY, o.z);
    camera.fov = camera.userData.fov + (t < 1.85 ? 8 : 16) + feel.fov * .4;
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    FW.set(0, 0, -1).applyQuaternion(camera.quaternion);
    updateLockReticle();
    return;
  }
  const v = Math.hypot(player.vel.x, player.vel.z), t = G.uReal.value, tr = feel.trauma ** 2; feel.land = damp(feel.land || 0, 0, 9, rt); feel.roll = damp(feel.roll, 0, 6, rt);
  const W = player.wall || (player.wall = { on: false, nx: 0, nz: 0, col: null, cd: 0, footT: 0, tilt: 0, q: new THREE.Quaternion(), up: V3(0, 1, 0) });
  if (!W.q) { W.q = new THREE.Quaternion(); W.up = V3(0, 1, 0); }
  const wOn = !!W.on;
  const wSpd = wOn ? Math.hypot(player.vel.x, player.vy, player.vel.z) : 0;
  const bob = wOn ? clamp(wSpd / 8.5) * .65 : (player.y > getFloorY(player.pos, player.y) + .05 ? 0 : clamp(v / 6.4));
  // Keep horizon upright (Titanfall/Ghostrunner style) with a gentle, smooth 8° banking tilt
  const wallSide = wOn ? (RT.x * W.nx + RT.z * W.nz) : 0;
  W.tilt = damp(W.tilt || 0, wOn ? clamp(-wallSide * .135, -.135, .135) : 0, 5.5, rt);
  W.offX = damp(W.offX || 0, wOn ? W.nx * .22 : 0, 7, rt);
  W.offZ = damp(W.offZ || 0, wOn ? W.nz * .22 : 0, 7, rt);
  const eyeDist = 1.66 + Math.sin(hands.bob * 2) * .022 * bob - feel.land + (player.alive ? 0 : -.9 * smooth(0, 1, (player.dieT = (player.dieT || 0) + rt)));
  if (player.alive) player.dieT = 0;
  const wallFov = wOn && wSpd > 2 ? 3.5 : 0;
  const vDizzy = isOppVoidLocked();
  const dzRoll = vDizzy ? Math.sin(t * 3.7) * .085 + Math.cos(t * 6.3) * .035 : 0;
  const dzPitch = vDizzy ? Math.sin(t * 2.9 + 1.1) * .048 : 0;
  const dzYaw = vDizzy ? Math.cos(t * 2.3) * .055 : 0;
  const dzFov = vDizzy ? Math.sin(t * 4.4) * 4.5 : 0;
  const n = (a, b) => Math.sin(t * a) * .6 + Math.sin(t * b + 1.7) * .4;
  camera.position.set(
    player.pos.x + W.offX + n(61, 83) * .06 * tr,
    player.y + eyeDist + n(57, 79) * .06 * tr,
    player.pos.z + W.offZ
  );
  camera.quaternion.setFromEuler(_wE.set(
    player.pitch + dzPitch + n(47, 71) * .035 * tr,
    player.yaw + dzYaw + n(53, 67) * .035 * tr,
    -inp.vx * .012 * bob + W.tilt + feel.roll + dzRoll + n(41, 59) * .05 * tr + (player.alive ? 0 : .5 * smooth(0, 1, player.dieT)),
    'YXZ'
  ));
  camera.fov = camera.userData.fov + feel.fov + dzFov + wallFov; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  FW.set(0, 0, -1).applyQuaternion(camera.quaternion);
  updateLockReticle();
}
function stepShots(dt) {
  for (let i = shots.length - 1; i >= 0; i--) { const s = shots[i]; s.life -= dt; if (s.free) { s.upd(s, dt); if (s.life <= 0) { s.hit(s); shots.splice(i, 1); } continue; } let gone = s.life <= 0; const n = Math.ceil(s.v.length() * dt / .7); for (let k = 0; k < n && !gone; k++) { s.p.addScaledVector(s.v, dt / n); for (const e of yok) { if (e.dead || s.hs?.has(e)) continue; const dy = clamp(s.p.y - e.y, .1, e.h), d = Math.hypot(e.pos.x - s.p.x, e.pos.z - s.p.z, e.y + dy - s.p.y); if (d < e.r + (s.r || .35)) { if (s.pierce) { s.hs.add(e); s.touch(e, s); } else { gone = true; break; } } } if (s.p.y < .08) { s.p.y = .08; if (s.bounces > 0) { s.bounces--; s.bounced = true; s.v.y = Math.max(6, Math.abs(s.v.y) * .85); procCard('red_ricochet'); sfx.crack(s.p); burst(8, s.p, { t: P_SPARK, a: COL.redHot, ka: 7, b: COL.red, kb: 2, s0: .03, s1: .07, e: .01, v0: 3, v1: 10, st: .3, l0: .14, l1: .3 }); } else gone = true; } if (Math.hypot(s.p.x, s.p.z) > ARENA + 4) { if (s.bounces > 0) { s.bounces--; s.bounced = true; const rL = Math.hypot(s.p.x, s.p.z) || 1, nx = -s.p.x / rL, nz = -s.p.z / rL, dot = s.v.x * nx + s.v.z * nz; s.v.x -= 2 * dot * nx; s.v.z -= 2 * dot * nz; procCard('red_ricochet'); sfx.crack(s.p); } else gone = true; } } s.upd(s, dt); if (gone) { s.hit(s); shots.splice(i, 1); } }
  for (let i = frostWalls.length - 1; i >= 0; i--) {
    const fw = frostWalls[i]; fw.t -= dt; fw.age = (fw.age || 0) + dt;
    if (fw.mesh) {
      const rise = easeOut(clamp(fw.age * 5.5));
      const sink = fw.t < .35 ? smooth(0, .35, .35 - fw.t) : 0;
      fw.mesh.position.y = lerp(-1.6, 0, rise) - sink * 1.4;
    }
    let shattered = false;
    for (const o of orbs) if (!o.dead && !o.back && Math.hypot(o.p.x - fw.p.x, o.p.z - fw.p.z) < 1.65) { o.dead = true; sfx.crack(o.p); procCard('frost_wall'); }
    for (const e of yok) if (!e.dead && !(e.isPvp && e.isAlly) && Math.hypot(e.pos.x - fw.p.x, e.pos.z - fw.p.z) < 1.85 && (Math.hypot(e.imp?.x || 0, e.imp?.z || 0) > 3.5 || (e.stun || 0) > .1)) {
      hurt(e, 20, { sign: 2, stun: .7, col: COL.ice }); sfx.shatter(fw.p); procCard('frost_wall'); shattered = true; break;
    }
    if (fw.t <= 0 || shattered) {
      if (fw.mesh) {
        if (shattered) burst(14, V3(fw.p.x, 1.0, fw.p.z), { t: P_SHARD, a: COL.ice, ka: 2.2, b: COL.frost, kb: 1, add: .5, s0: .06, s1: .14, e: .03, v0: 4, v1: 11, g: 12, l0: .35, l1: .75, up: 1 });
        scene.remove(fw.mesh); disposeScultaClone(fw.mesh, true);
      }
      frostWalls.splice(i, 1);
    }
  }
  for (let i = earthWalls.length - 1; i >= 0; i--) {
    const ew = earthWalls[i]; ew.t -= dt; ew.age += dt;
    if (ew.mesh) {
      const rise = easeOut(clamp(ew.age * 4.2));
      const sink = ew.t < .45 ? smooth(0, .45, .45 - ew.t) : 0;
      ew.mesh.position.y = lerp(-ew.h, 0, rise) - sink * ew.h;
    }
    const c = ew.col;
    for (const o of orbs) {
      if (o.dead || o.back || !c) continue;
      if (o.p.y < ew.h + .5 && Math.abs(o.p.x - c.x) <= c.hx + .75 && Math.abs(o.p.z - c.z) <= c.hz + .75) {
        o.dead = true; ew.hp -= (o.dmg || 14);
        sfx.crack(o.p);
        burst(8, o.p, { t: P_SPARK, a: COL.earthHot, ka: 5, b: COL.earth, kb: 2, s0: .03, s1: .07, e: .01, v0: 2, v1: 7, l0: .14, l1: .28 });
      }
    }
    if (ew.t <= 0 || ew.hp <= 0) {
      if (ew.hp <= 0) debris.add(14, V3(ew.p.x, ew.h * .4, ew.p.z), 7, 8, .28, C(.38, .30, .22));
      removeEarthWall(ew);
      earthWalls.splice(i, 1);
    }
  }
  for (let i = orbs.length - 1; i >= 0; i--) { const o = orbs[i]; o.life -= dt; const P = _v1.set(player.pos.x, 1.35 + player.y, player.pos.z); if (!o.back && o.life > 3.6) { const sp = o.v.length(); o.v.lerp(_v2.subVectors(P, o.p).setLength(sp), 1 - Math.exp(-.9 * dt)).setLength(sp); } o.p.addScaledVector(o.v, dt); o.m.position.copy(o.p); faceCam(o.r); PT.add(o.p.x + rnd(-.1, .1), o.p.y + rnd(-.1, .1), o.p.z + rnd(-.1, .1), 0, .2, 0, .45, .34, .05, P_GLOW, o.back ? COL.wind : o.col, 2.4, o.col, .3, 1); if (Math.random() < .4) PT.add(o.p.x, o.p.y, o.p.z, rnd(-.5, .5), rnd(-.3, .6), rnd(-.5, .5), .7, .25, .6, P_INK, COL.ink, 1, COL.ink, 1, 0);
    if (!o.dead && !o.back && o.p.distanceTo(P) < .62 + o.s) { const res = hitPlayer(o.dmg, o.p, false, { attacker: o.from, orb: o, guardDmg: 16 }); if (res !== 'parry') o.dead = true; } if (o.back) for (const e of yok) if (!e.dead && e.center(_v2).distanceTo(o.p) < e.r + .7) { hurt(e, 44, { stun: .8, col: COL.wind, dir: _v3.copy(o.v).normalize().clone(), knock: 6 }); o.dead = true; break; } if (o.dead || o.life <= 0 || o.p.y < .05) { burst(9, o.p, { t: P_SPARK, a: o.col, ka: 5, b: o.col, kb: 1, s0: .03, s1: .07, e: .01, v0: 2, v1: 6, st: .4, l0: .2, l1: .5 }); scene.remove(o.m); o.m.traverse(c => c.material?.dispose()); orbs.splice(i, 1); } }
}
/* small power held between the hands */
let pearlM, chargeM, redTipM; const _t = V3();
function handFx(rt) {
  const s = player.sign, q = Math.min(1, hands.energy), resting = hands.name === hands.rest();
  const tip = (r, f) => hands.rigs[r].at(f, 3, _t);
  if (pearlM) { pearlM.visible = s === 5 && !charge.on && resting && hands.t > .7; if (pearlM.visible) { const k = 1 + .07 * Math.sin(G.uReal.value * 5); pearlM.position.set(hands.group.position.x, -8.9 + hands.group.position.y, -33.2 + hands.group.position.z); pearlM.children[0].scale.setScalar(1.25 * k); pearlM.children[1].scale.setScalar(4.6 * k); pearlM.children[1].rotation.set(-1.15, .15, 0); } }
  if (redTipM) { redTipM.visible = s === 6 && !charge.on && resting && hands.t > .3; if (redTipM.visible) { const tp = tip(0, 1), k = 1 + .10 * Math.sin(G.uReal.value * 9); redTipM.position.set(tp.x, tp.y + .4, tp.z - .6); redTipM.children[0].scale.setScalar(.72 * k); redTipM.children[1].scale.setScalar(2.4 * k); redTipM.children[1].rotation.z += rt * 6; } }
  if (fcharge.on && fcharge.key === '5-6' && rasenHand) {
    const pct = clamp(fcharge.t / fcharge.max);
    const tp = hands.rigs[0].at(2, 3, _t);
    rasenHand.position.set(tp.x, tp.y + 3.8, tp.z - 1.4);
    rasenHand.rotation.y += rt * (32 + pct * 38);
    rasenHand.scale.setScalar(.65 + pct * 1.1);
    HP.add(rasenHand.position.x + rnd(-4, 4), rasenHand.position.y + rnd(-1, 1), rasenHand.position.z + rnd(-2, 2), rnd(-18, 18), rnd(-3, 5), rnd(-6, 6), .16, .28, .05, P_SPARK, COL.white, 6, COL.ice, 1, 1, { st: .14 });
  }
  if (fcharge.on && fcharge.key === '0-7' && amaterasuHand) {
    const pct = clamp(fcharge.t / fcharge.max), tp = tip(0, 1), sc = .75 + pct * 1.15;
    amaterasuHand.position.set(tp.x + .4, tp.y + .8, tp.z - 1.6);
    amaterasuHand.scale.setScalar(sc);
    amaterasuHand.children[2].rotation.z += rt * (12 + pct * 18);
    if (Math.random() < .85) {
      dirR(_d); const px = amaterasuHand.position.x + _d.x * 4.5, py = amaterasuHand.position.y + _d.y * 4.5, pz = amaterasuHand.position.z;
      const cx = amaterasuHand.position.x, cy = amaterasuHand.position.y, cz = amaterasuHand.position.z;
      HP.add(px, py, pz, (cx - px) * 3.5, (cy - py) * 3.5, (cz - pz) * 3.5, .28, .36, .08, P_INK, COL.ink, 1, COL.ink, 1, 0);
      HP.add(px, py, pz, (cx - px) * 3.2, (cy - py) * 3.2, (cz - pz) * 3.2, .22, .24, .06, P_FLAME, COL.amaterasuEdge, 4, COL.ink, .6, .7);
    }
  }
  if (fcharge.on && fcharge.key === '6-7' && purpleHand) {
    const t = fcharge.t, pct = clamp(t / fcharge.max), hg = hands.group.position;
    const [blueOrb, redOrb, purpOrb] = purpleHand.children;
    if (t < .58) {
      const p = t / .58, rad = 10.5 * (1 - easeOut(p)), ang = p * p * TAU * 2.2;
      const liftY = hg.y + 1.2 + easeOut(p) * 2.2;
      blueOrb.visible = redOrb.visible = true; purpOrb.visible = false;
      blueOrb.scale.setScalar(.85 - p * .25); redOrb.scale.setScalar(.85 - p * .25);
      blueOrb.position.set(hg.x - Math.cos(ang) * rad, liftY + Math.sin(ang) * rad * .32, hg.z - 38);
      redOrb.position.set(hg.x + Math.cos(ang) * rad, liftY - Math.sin(ang) * rad * .32, hg.z - 38);
      blueOrb.children[2].rotation.z += rt * 16; redOrb.children[2].rotation.z -= rt * 16;
    } else {
      blueOrb.visible = redOrb.visible = false; purpOrb.visible = true;
      const comp = clamp((t - .58) / .38);
      const tp = tip(0, 1);
      const tx = tp.x - .5, ty = tp.y + .6, tz = tp.z - 5.2;
      purpOrb.position.set(
        lerp(hg.x, tx, easeOut(comp)),
        lerp(hg.y + 3.4, ty, easeOut(comp)),
        lerp(hg.z - 38, tz, easeOut(comp))
      );
      // Compress into a small, razor-bright dense singularity right in front of Gojo's flick fingers
      const sc = lerp(1.05, .44, easeOut(comp)) + .04 * Math.sin(G.uReal.value * 28);
      purpOrb.scale.setScalar(sc);
      purpOrb.children[2].rotation.z += rt * (22 + pct * 28);
      if (Math.random() < .9) {
        dirR(_d);
        const cx = purpOrb.position.x, cy = purpOrb.position.y, cz = purpOrb.position.z;
        const px = cx + _d.x * 4.2, py = cy + _d.y * 4.2, pz = cz + _d.z * 1.2;
        HP.add(px, py, pz, (cx - px) * 4.2, (cy - py) * 4.2, (cz - pz) * 4.2, .22, .26, .05, P_SPARK, COL.purpleHot, 7, COL.purple, 1.5, 1, { turb: -.4 });
      }
    }
  }
  if (fugaHand) {
    fugaHand.visible = charge.on && charge.sign === 0 && realm.on && realm.shrine;
    if (fugaHand.visible) {
      const pct = clamp(charge.t / charge.max), hg = hands.group.position;
      const sc = .52 + pct * .62;
      fugaHand.position.set(hg.x + .4, hg.y - 4.8, hg.z - 36.5);
      fugaHand.scale.setScalar(sc);
      fugaHand.children[1].scale.setScalar(.92 + .14 * Math.sin(G.uReal.value * 36));
      fugaHand.children[2].rotation.z += rt * (14 + pct * 18);
      if (Math.random() < .85) {
        dirR(_d);
        const cx = fugaHand.position.x, cy = fugaHand.position.y, cz = fugaHand.position.z;
        const px = cx + _d.x * 4.5, py = cy + _d.y * 4.5, pz = cz + _d.z * 1.2;
        HP.add(px, py, pz, (cx - px) * 3.8, (cy - py) * 3.8, (cz - pz) * 3.8, rnd(.16, .30), .34, .06, P_FLAME, COL.hot, 5, COL.fire, .9, 1);
      }
    }
  }
  if (chargeM) {
    chargeM.visible = charge.on && (charge.sign === 6 || charge.sign === 7);
    if (chargeM.visible) {
      const pct = clamp(charge.t / charge.max);
      const col = charge.sign === 6 ? COL.void : COL.red;
      const hot = charge.sign === 6 ? COL.voidHot : COL.redHot;
      const sc = .55 + pct * (charge.sign === 6 ? 1.45 : 1.85);
      if (charge.sign === 6) chargeM.position.set(hands.group.position.x - 1.2, -8.2 + hands.group.position.y, -33.5 + hands.group.position.z);
      else { const tp = tip(0, 1); chargeM.position.set(tp.x, tp.y + .6, tp.z - 1.2); }
      const [h, d, sh] = chargeM.children;
      h.material.uniforms.uCol.value.copy(col); h.scale.setScalar(sc);
      d.material.uniforms.uCol.value.copy(col); d.material.uniforms.uCore.value.copy(hot); d.scale.setScalar(sc * 3.1); d.rotation.z += rt * (6 + pct * 14);
      sh.material.uniforms.uCol.value.copy(hot); sh.material.uniforms.uK.value = 1.6 + pct * 3.2; sh.scale.setScalar(sc * 1.45);
    }
  }
  hands.fxT = (hands.fxT || 0) - rt; if (hands.fxT > 0) return; hands.fxT = .022;
  if (charge.on && charge.sign === 0 && !(realm.on && realm.shrine) && (charge.sealStep ?? -1) >= 0) {
    const pct = clamp(charge.t / charge.max), hg = hands.group.position;
    HP.add(hg.x + rnd(-2.6, 2.6), hg.y - 6.8 + rnd(-1.4, 1.8), hg.z - 29.5 + rnd(-1, 1), rnd(-1.6, 1.6), rnd(6, 13), rnd(-1, 1), rnd(.22, .40), 1.4 + pct * 1.6, .25, P_FLAME, COL.hot, 2.6 + pct * 2.2, COL.ember, .55, .95);
    if (Math.random() < .55) HP.add(hg.x + rnd(-3.2, 3.2), hg.y - 7.0 + rnd(-1.5, 2.2), hg.z - 29.0, rnd(-4, 4), rnd(7, 16), rnd(-2, 2), rnd(.35, .65), .14, .03, P_SPARK, COL.white, 6, COL.fire, 1.2, 1, { st: .08 });
  } else if (charge.on && chargeM?.visible) {
    const col = charge.sign === 6 ? COL.void : COL.red, hot = charge.sign === 6 ? COL.voidHot : COL.redHot, cp = chargeM.position;
    dirR(_d); const r = rnd(3.5, 7.5);
    HP.add(cp.x + _d.x * r, cp.y + _d.y * r, cp.z + _d.z * r * .4, -_d.x * r * 2.5, -_d.y * r * 2.5, -_d.z * r * 1.0, rnd(.28, .5), .22, .08, P_SPARK, hot, 6, col, 2, 1, { turb: -.6 });
  } else if (s === 0) { const p = tip(0, 2); if (resting) HP.add(hands.group.position.x + rnd(-.4, .4), p.y + .5, p.z + rnd(-.4, .4), rnd(-.8, .8), rnd(5, 11), rnd(-1, 1), rnd(.22, .42), 1.9 + q, .4, P_FLAME, COL.hot, 1.5, COL.ember, .35, .9); if (Math.random() < .3) HP.add(p.x, p.y + 1, p.z, rnd(-3, 3), rnd(6, 14), rnd(-2, 2), .7, .16, .03, P_GLOW, COL.hot, 5, COL.ember, 1, 1, { turb: 5 }); }
  else if (s === 1) { if (Math.random() < .5) { const p = tip(Math.random() * 2 | 0, 1 + (Math.random() * 2 | 0)); HP.add(p.x + rnd(-1, 1), p.y + rnd(-1, 2), p.z, rnd(-26, 26), rnd(-26, 26), rnd(-9, 9), .11, 1.4, .4, P_SPARK, COL.white, 4, COL.bolt, 2, 1, { st: .035 }); } }
  else if (s === 2) { if (Math.random() < .55) HP.add(rnd(-3, 3), -7 + rnd(-3, 2), -31, rnd(-1.4, 1.4), rnd(-2.4, .4), rnd(-1, 1), rnd(.7, 1.3), 1.6, 5, P_SMOKE, COL.steam, .22, COL.frost, .06, .3); if (Math.random() < .3) HP.add(rnd(-2.5, 2.5), -6 + rnd(-2, 3), -31, rnd(-1, 1), rnd(-2, 1), 0, 1, .15, .05, P_GLOW, COL.ice, 5, COL.ice, 1, 1); }
  else if (s === 3) { if (Math.random() < .6) HP.add(hands.group.position.x + rnd(-2.8, 2.8), hands.group.position.y - 7.5 + rnd(-2, 3), -31 + rnd(-1, 1), rnd(-2.5, 2.5), rnd(4, 10), rnd(-1, 1), rnd(.5, 1.0), .24, .06, P_GLOW, COL.leaf, 4, COL.wood, .8, 1, { turb: 2.2 }); }
  else if (s === 4) { const a = G.uReal.value * 5 + rnd(1), r = rnd(7, 11); HP.add(Math.cos(a) * r, -6 + Math.sin(a * .7) * 3 + rnd(-1, 1), -31 + Math.sin(a) * r * .4, -Math.sin(a) * 22, rnd(-1, 3), Math.cos(a) * 9, .38, .28, .06, P_SPARK, COL.wind, 1.5, COL.wind, .2, 1, { st: .16 }); }
  else if (s === 5 && resting) { dirR(_d); const r = rnd(4, 8); HP.add(hands.group.position.x + _d.x * r, hands.group.position.y - 8.9 + _d.y * r, hands.group.position.z - 33.2 + _d.z * r * .5, -_d.x * r * 1.4, -_d.y * r * 1.4, -_d.z * r * .7, rnd(.4, .8), .16, .34, P_GLOW, COL.void, 1, COL.voidHot, 5, 1, { turb: -.5 }); }
  else if (s === 6 && resting) { const p = tip(0, 1); dirR(_d); HP.add(p.x + _d.x * .6, p.y + .4 + _d.y * .6, p.z - .6, rnd(-5, 5), rnd(-5, 5), rnd(-3, 3), rnd(.14, .28), .22, .05, P_SPARK, COL.redHot, 6, COL.red, 1.5, 1, { st: .06 }); }
}
let stormT = 6;
function frame(rt) {                         // rt: real seconds
  rt = Math.min(rt, .05); let k = 1; if (feel.slowT > 0) { feel.slowT -= rt; k = feel.slow; } if (feel.stop > 0) { feel.stop -= rt; k *= .04; } const live = game.mode === 'play' || (pvp.active && game.mode === 'pause'), dt = live ? rt * k : game.mode === 'title' || game.mode === 'over' || game.mode === 'fortune' ? rt * .5 : 0;
  G.uTime.value += dt; G.uReal.value += rt; if (live) game.time += rt;
  if (live) {
    for (let i = timers.length - 1; i >= 0; i--) { const t = timers[i]; if ((t.t -= dt) <= 0) { timers.splice(i, 1); t.f(); } }
    if (game.mode === 'play' || game.mode === 'over' || (pvp.active && game.mode === 'pause')) { if (shinraCine.on) stepShinraCine(rt); stepPlayer(dt, rt); placeCamera(rt); updateRealm(dt, rt); const was = still.t; if (still.t > 0) { still.t -= dt; if (still.t <= 0) { sfx.startTime(); shake(.5); for (const e of yok.slice()) if (e.bank && !e.dead) { const b = e.bank; e.bank = 0; const c = e.center(), q = mesh('plane', fx.mat('cut'), c); q.material.uniforms.uCol.value.copy(COL.ice); faceCam(q); q.rotateZ(rnd(TAU)); q.scale.set(3.4, .5, 1); fx.add(q, .3, z => q.material.uniforms.uK.value = 2 * (1 - z)); hurt(e, b / mods.dmg, { bank: 1, col: COL.ice, stun: .5 }); } impactFrame(null, COL.ice, .08); } }
      const voidFreeze = isLocalVoidActive();
      if (pvp.active) pvp.step(dt, rt);
      const ed = (was > 0 || voidFreeze) ? 0 : dt; for (let i = yok.length - 1; i >= 0; i--) { const e = yok[i]; if (e.isPvp || (pvp.active && !pvp.isHost && e.pvpNpcId)) continue; if (ed === 0) { e.u.uHit.value = Math.max(0, e.u.uHit.value - dt * (voidFreeze ? 1.2 : 5)); if (e.dead && think(e, dt)) { if (e.pvpNpcId) pvp.npcMap.delete(e.pvpNpcId); scene.remove(e.root); e.dispose?.(); yok.splice(i, 1); } continue; } if (think(e, ed)) { if (e.pvpNpcId) pvp.npcMap.delete(e.pvpNpcId); scene.remove(e.root); e.dispose?.(); yok.splice(i, 1); } }
      stepShots(dt); if (was > 0 || voidFreeze) for (const o of orbs) o.p.addScaledVector(o.v, -dt);
      if (!pvp.active && game.queue.length && (game.qt -= ed) <= 0) { const cap = isTouch ? 7 : 10; if (yok.filter(e => !e.dead).length < cap) { spawnOne(game.queue.shift()); game.qt = game.wave % 5 === 0 ? 4.5 : rnd(.35, 1.0); } else game.qt = .5; }
      if (!pvp.active && game.wave && player.alive) { const n = game.queue.length + yok.filter(e => !e.dead).length; if (game.left && !n) { game.left = 0; if (!realm.on) { slowmo(.3, .8); } waveDone(); } else if (n) game.left = n; } }
    hud.update();
  } else { const t = G.uReal.value; if (game.mode === 'title') { const a = Math.sin(t * .07) * .34; camera.position.set(Math.sin(a) * 9, 1.75 + Math.sin(t * .2) * .12, 12.5 + Math.cos(a) * 1.5); camera.rotation.set(.105 + Math.sin(t * .17) * .012, a * .55 - .10, 0); camera.fov = camera.userData.fov - 8; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); if ((game.tt = (game.tt || 3) - rt) < 0) { game.tt = 2.9; player.sign = (player.sign + 1) % SIGNS.length; hands.setSign(player.sign); } } lookD.x = lookD.y = 0; }
  // weather
  G.uRain.value = damp(G.uRain.value, game.rainTo || 0, .8, rt); envFx.rain.visible = G.uRain.value > .02 && world.visible; sfx.rain(G.uRain.value); G.uFlash.value = Math.max(0, G.uFlash.value - rt * 3.2 * (Math.random() < .3 ? -.3 : 1.4)); if (G.uRain.value > .6 && (stormT -= rt) < 0) { stormT = rnd(4, 9); G.uFlash.value = feel.flashes ? .5 : .12; const a = rnd(TAU); sfx.thunder(V3(player.pos.x + Math.cos(a) * 30, 0, player.pos.z + Math.sin(a) * 30)); }
  const paused = game.mode === 'pause' && !pvp.active;
  if (!paused && activeMapId === 'shibuya' && shibuyaMixers.length) { for (const mx of shibuyaMixers) mx.update(rt); }
  updateLights(paused ? 0 : dt, G.uReal.value); if (!paused) { { const idle = hands.name === hands.rest() && hands.t > .5; hands.liftTo = game.mode === 'title' ? .6 : !player.alive ? 0 : hands.name === 'realm' ? -3 : idle ? (innerWidth < innerHeight ? -10 : -8.6) + SIGN_LIFT[player.sign] : -5.2; } { const tall = innerWidth < innerHeight && game.mode !== 'title'; hands.ox = damp(hands.ox || 0, tall ? -2.4 : 0, 6, rt); hands.oz = damp(hands.oz || 0, tall ? -7 : 0, 6, rt); } hands.update(rt * (k < .5 ? .5 : 1), rt, lookD, Math.hypot(player.vel.x, player.vel.z) * (live ? 1 : 0), player.y > 0); handFx(rt); } updateVfx(dt);
  // screen feel
  feel.trauma = Math.max(0, feel.trauma - rt * 1.5); feel.fov = damp(feel.fov, 0, 7, rt); feel.lines = damp(feel.lines, 0, 6, rt); feel.white = damp(feel.white, 0, 9, rt); feel.aberr = damp(feel.aberr, 0, 5, rt); feel.blur = damp(feel.blur, 0, 9, rt); feel.impact = Math.max(0, feel.impact - rt * (feel.impactD || 12)); const U = PU; U.uImpact.value = feel.impact; U.uHurt.value = damp(U.uHurt.value, 0, 3.4, rt); U.uLow.value = live && player.hp < mods.hp * .3 ? 1 - player.hp / (mods.hp * .3) : 0; U.uLines.value = feel.lines; U.uWhite.value = feel.white; U.uAberr.value = feel.aberr; U.uBlur.value = feel.blur; U.uStop.value = damp(U.uStop.value, (still.t > 0 || (player.timeStoppedT || 0) > 0 || player.frozeT > 0 || isOppVoidLocked()) ? 1 : 0, 10, rt); if (U.uShard.value > 0) { U.uShard.value += rt * 1.15; if (U.uShard.value > 1.15) U.uShard.value = 0; }
  // light the hands from the world around them
  const inv = _q.copy(camera.quaternion).invert(); handMoon.position.copy(MOON).applyQuaternion(inv).multiplyScalar(60).add(handMoon.target.position); handMoon.color.copy(moon.color); handKey.color.setRGB(1, lerp(.84, .62, G.uRealmK.value), lerp(.70, .34, G.uRealmK.value)); handKey.intensity = 3.1 - .7 * G.uRealmK.value; handLight.color.copy(HU.uEnCol.value); { const c = hands.name === hands.rest() ? SPELL_AT[player.sign] : hands.name === 'realm' ? [0, 6, -33] : [0, -3, -46]; _lp.x = damp(_lp.x, c[0], 12, rt); _lp.y = damp(_lp.y, c[1], 12, rt); _lp.z = damp(_lp.z, c[2], 12, rt); handLight.position.copy(_lp).add(hands.group.position); } handLight.intensity = (14 + 150 * Math.max(0, Math.min(2.4, hands.energy) - .12)) * (.88 + .12 * Math.sin(G.uReal.value * 27) * Math.sin(G.uReal.value * 11.3)); handScene.environmentRotation.setFromQuaternion(inv);
  let nr = 0; for (const d of dyn) if (d.life > 0) { const q = d.l.intensity / (6 + d.l.position.distanceToSquared(camera.position)); if (q > nr) { nr = q; handSpell.position.copy(d.l.position).sub(camera.position).applyQuaternion(inv).normalize().multiplyScalar(40).add(handMoon.target.position); handSpell.color.copy(d.l.color); } } handSpell.intensity = damp(handSpell.intensity, Math.min(5, nr * 1.6), 20, rt);
}
let handMoon, handSpell, handKey;
const SPELL_AT = [[0, 5.6, -31.5], [0, 1.5, -39], [0, -6.5, -33], [0, -5.5, -32], [0, -4, -41], [0, -8.9, -33.2], [4.8, -4.5, -38], [0, -6.0, -32]], _lp = V3(0, -4, -36);   // where the power sits for each sign
function buildHandLights() {
  const tgt = new THREE.Object3D(); tgt.position.set(0, -8, -31); handScene.add(tgt); const cam = { left: -24, right: 24, top: 22, bottom: -24, near: 10, far: 110 };
  const sh = (l, n) => { l.castShadow = true; l.shadow.mapSize.set(n, n); Object.assign(l.shadow.camera, cam); l.shadow.bias = -.0012; l.shadow.normalBias = .10; l.shadow.radius = 2.5; };
  // a soft key from over the shoulder shapes the skin; the moon rims it and shines through the fingers
  handKey = new THREE.DirectionalLight(0xffead6, 3.1); handKey.position.set(-26, 21, 5); handKey.target = tgt; sh(handKey, Q.handShadow || 512); handKey.castShadow = Q.handShadow > 0; handScene.add(handKey);
  handMoon = new THREE.DirectionalLight(0xa9c4ff, 2.6); handMoon.target = tgt; sh(handMoon, 1024); handMoon.castShadow = !!Q.handMoonShadow; handScene.add(handMoon);
  handScene.add(new THREE.HemisphereLight(0x8fa3c8, 0x3a2a22, .50)); handSpell = new THREE.DirectionalLight(0xffffff, 0); handSpell.target = tgt; handScene.add(handSpell); handLight = new THREE.PointLight(0xffffff, 0, 90, 1.7); handLight.position.set(0, -3.5, -25); handScene.add(handLight); handScene.environmentIntensity = .75;
  pearlM = new THREE.Group(); const a = mesh('sph', fx.mat('hole')), b = mesh('plane', fx.mat('disk')); a.material.uniforms.uK.value = 1; pearlM.add(a, b); handScene.add(pearlM);
  redTipM = new THREE.Group(); const ra = mesh('sph', fx.mat('hole')), rb = mesh('plane', fx.mat('disk')); ra.material.uniforms.uK.value = 1; ra.material.uniforms.uCol.value.copy(COL.red); rb.material.uniforms.uCol.value.copy(COL.red); rb.material.uniforms.uCore.value.copy(COL.redHot); redTipM.add(ra, rb); redTipM.visible = false; handScene.add(redTipM);
  chargeM = new THREE.Group(); const ch = mesh('sph', fx.mat('hole')), cd = mesh('plane', fx.mat('disk')), cs = mesh('sph', fx.mat('shell')); ch.material.uniforms.uK.value = 1; cs.material.uniforms.uPow.value = 2.0; chargeM.add(ch, cd, cs); chargeM.visible = false; handScene.add(chargeM);
  fugaHand = new THREE.Group();
  const fCore = mesh('sph', fx.mat('hole'), null, 1.35); fCore.material.uniforms.uCol.value.copy(COL.hot); fCore.material.uniforms.uK.value = 1;
  const fBall = mesh('ball', fx.mat('fire'), null, 1.95); fBall.material.uniforms.uCol.value.copy(COL.fire);
  const fDisk = mesh('plane', fx.mat('disk'), null, 5.2); fDisk.material.uniforms.uCol.value.copy(COL.fire); fDisk.material.uniforms.uCore.value.copy(COL.hot);
  const fBow = mesh('cres', fx.mat('cres'), null, 7.2); fBow.material.uniforms.uCol.value.copy(COL.fire); fBow.rotation.set(0, 0, Math.PI / 2); fBow.position.set(-2.2, 0, -1.5);
  fugaHand.add(fCore, fBall, fDisk, fBow); fugaHand.visible = false; handScene.add(fugaHand);
}

/* hysteresis-guarded adaptive resolution + live FPS/GPU readout (F3) */
let fa = 0, fw = 0, fn = 0, fgood = 0, _lastAdaptAt = 0;
function adapt(ms, workMs = ms) {
  fa += ms; fw += workMs; fn++;
  if (fn < 50 && fa < 1400) return;
  const a = fa / fn, aw = fw / fn; fa = fw = fn = 0;
  const now = performance.now();
  if (now - _lastAdaptAt < 3200) return;
  if (a > 24 && post.scale > .55) {
    post.scale = Math.max(.55, +(post.scale * (a > 36 ? .82 : .88)).toFixed(2));
    fgood = 0; _lastAdaptAt = now; resize(); updateGpuStatusUI();
  } else if (a < 17.8 && aw < 10.5 && post.scale < 1) {
    if (++fgood >= 4) {
      post.scale = Math.min(1, +(post.scale * 1.10).toFixed(2));
      fgood = 0; _lastAdaptAt = now; resize(); updateGpuStatusUI();
    }
  } else fgood = 0;
}
const _gpuLabel = GPU_HW.label;
let _pfT = 0, _pfN = 0, _pfWork = 0;
function updatePerfHud(ms, workMs) {
  if (!opts.showPerf) return;
  _pfT += ms; _pfN++; _pfWork += workMs;
  if (_pfT < 450) return;
  const fps = Math.round(_pfN * 1000 / _pfT), avgMs = (_pfWork / _pfN).toFixed(1);
  _pfT = _pfN = _pfWork = 0;
  const ph = el('perf-hud'); if (!ph) return;
  ph.className = 'on' + (fps < 35 ? ' bad' : fps < 55 ? ' warn' : '');
  const calls = renderer.info.render.calls;
  const tag = opts.gfx === 'low' ? 'Mượt' : opts.gfx === 'high' ? 'Cao' : 'CB';
  ph.innerHTML = `<b>${fps} FPS</b><span>${avgMs}ms</span><span>${calls}dc</span><span>${post.w}×${post.h}</span><span>${tag}</span><span class="gpu-tag">${_gpuLabel}</span>`;
}

/* draw every effect & domain shader once behind the loading screen, so nothing stutters on first cast */
function warm() {
  mods = freshMods(); camera.position.set(0, 1.7, 13); camera.rotation.set(-.1, 0, 0); camera.updateMatrixWorld(); RT.set(1, 0, 0); FW.set(0, 0, -1);
  const keep = new THREE.Group();
  Object.keys(fx.mats).forEach((k, i) => {
    const gName = { fire: 'ball', goukaBall: 'ball', goukaGlow: 'sph', goukaGround: 'circle', lavaPool: 'circle', shell: 'sph', cres: 'cres', beam: 'cyl', funnel: 'funnel', hole: 'sph', disk: 'plane', cut: 'plane', pillar: 'cyl' }[k];
    if (!gName) return;
    const m = new THREE.Mesh(fx.geo[gName], fx.mats[k]); m.position.set(i - 5, 1, 4); m.scale.setScalar(.2); keep.add(m);
  });
  const em = getEarthMats(), mm = getMokuMats();
  let wi = 0;
  for (const mat of [...Object.values(em), ...Object.values(mm)]) {
    const m = new THREE.Mesh(fx.geo.rock, mat); m.position.set((wi++ % 8) - 4, .8, 5); m.scale.setScalar(.15); keep.add(m);
  }
  const ws1 = buildWoodSpike(3.2, .38, { flower: false }); ws1.position.set(-6, 0, 5); ws1.scale.multiplyScalar(.15); keep.add(ws1);
  const ws2 = buildWoodSpike(3.2, .38, { flower: true }); ws2.position.set(-5, 0, 5); ws2.scale.multiplyScalar(.15); keep.add(ws2);
  const kTpl = _getKirinTemplate(); _getWoodDragonTemplate(); _getHoteiGeos(); _getMyojinTemplate(); _getSenjuTemplate();
  kTpl.mats.forEach((mat, i) => { const m = new THREE.Mesh(fx.geo.rock, mat); m.position.set(i - 1, .8, 5); m.scale.setScalar(.15); keep.add(m); });
  const shWarm = createShinraAvatar(); shWarm.position.set(3, .5, 5); shWarm.scale.setScalar(.15); keep.add(shWarm);
  scene.add(keep);
  if (shrineObj) { shrineObj.visible = true; shrineObj.position.set(0, 0, -8); shrineObj.scale.setScalar(.15); }
  if (voidObj) { voidObj.visible = true; voidObj.position.set(0, 0, -8); }
  const E = Object.keys(KINDS).map((k, i) => { const e = new Yokai(k, V3(i * 3 - 4, 0, 2)); e.y = 0; e.sync(); return e; });
  giants.rigs.forEach(r => { r.apply(r.cur); r.g.visible = true; r.g.position.set(0, 0, 0); });
  bolts.add(V3(0, 1, 5), V3(1, 2, 5)); envFx.rain.visible = true; hands.update(.01, .01, lookD, 0, 0); handFx(.1); updateVfx(0);
  try { renderer.compile(scene, camera); renderer.compile(handScene, handCam); } catch {}
  renderFrame();
  scene.remove(keep);
  keep.traverse(disposeMeshSafe);
  E.forEach(e => { scene.remove(e.root); e.dispose?.(); });
  giants.rigs.forEach(r => r.g.visible = false);
  if (shrineObj) { shrineObj.visible = false; shrineObj.scale.setScalar(1); }
  if (voidObj) { voidObj.visible = false; voidObj.position.set(0, 0, 0); }
  bolts.list.length = 0; envFx.rain.visible = false;
}

/* ---------- boot ---------- */
(async () => {
  const bar = p => { el('loadb').style.transform = `scaleX(${p})`; }, wait = () => new Promise(r => setTimeout(r, 16)); let n = 0;
  const step = async (t, f) => { el('loadt').textContent = t; await wait(); await f(); bar(++n / 11); await wait(); };
  try {
    const kan = SIGNS.map(s => s.k).join('') + '界結印五封魔天地玄黄宇宙洪荒日月盈昃辰宿列張寒来暑往秋収冬蔵茈黒癒影仙誓六伏開竈千鳥麒無木天照龍門仏樹花手'; await Promise.race([Promise.all([document.fonts.load('60px "Yuji Boku"', kan), document.fonts.load('700 20px "Be Vietnam Pro"', 'Kết Ấn Chú Thuật'), document.fonts.load('700 24px "Spectral"', 'Kết Ấn Chú Thuật')]), new Promise(r => setTimeout(r, 3500))]).catch(() => {});
    await step('Mài mực cổ ấn...', () => { bakeTextures(); bakeAtlas(); glyphTextures(); }); await step('Treo ánh trăng đêm...', () => { buildSky(); buildLights(); buildPost(); resize(true); }); await step('Lát đá sân đền...', buildFloor); await step('Dựng cổng thần xã...', buildShrine); await step('Trồng rừng phong đỏ...', () => { buildNature(); captureShrineBase(); }); await step('Khắc tạo đôi tay...', async () => { await Promise.all([loadHandData(), loadSkin()]); hands.build(); buildVfx(); buildHandLights(); }); await step('Đánh thức ác linh...', buildYokai); await step('Kiến tạo Lãnh Địa...', () => { buildGiants(); buildShrineDomain(); buildVoidDomain(); });
    await step('Chuẩn bị ấn chú...', () => { hud.build(); warm(); }); await step('Thắp sáng đèn lồng...', () => { bindInput(); applyOpts(); toTitle(); }); bar(1); el('load').classList.add('gone'); setTimeout(() => el('load').remove(), 900);
    let last = performance.now(), _titleAcc = 0;
    const loop = now => {
      const ms = Math.max(0, now - last); last = now;
      if (!_glLost) {
        const frozen = (game.mode === 'pause' && !pvp.active) || game.mode === 'fortune' || game.mode === 'over' || game.mode === 'pvp-lobby';
        if (frozen) {
          if (_renderDirty) { _renderDirty = false; frame(0); renderFrame(); }
        } else if (game.mode === 'title') {
          _titleAcc += ms;
          if (_titleAcc >= 32 || _renderDirty) {
            const stepMs = Math.min(_titleAcc || ms, 60); _titleAcc = 0; _renderDirty = false;
            const t0 = performance.now(); frame(stepMs / 1000); renderFrame();
            const workMs = performance.now() - t0; updatePerfHud(stepMs, workMs);
          }
        } else {
          _renderDirty = false;
          const t0 = performance.now(); frame(ms / 1000); renderFrame();
          const workMs = performance.now() - t0;
          if (ms < 200 && game.mode === 'play') adapt(ms, workMs);
          if (ms < 200 && game.mode !== 'load') updatePerfHud(ms, workMs);
        }
      }
      if (!DEV?.manual) requestAnimationFrame(loop);
    };
    if (DEV?.manual) DEV.ready({ handCam, handScene, POSE, HD, HREST, HandRig, HU, THREE, game, player, yok, shots, orbs, realm, still, hands, feel, G, PU, CAST, FUSE, castRealm, startWave, spawnOne, begin, frame, renderFrame, chooseSign, fuse, fortunes, hud, renderer, camera, V3, inp, post, pause, resume, hurt, dash, timers, setMods: o => Object.assign(mods, o), scene, giants, snd, sfx }); else requestAnimationFrame(loop);
  } catch (e) { console.error(e); el('loadt').textContent = 'Lỗi khởi chạy 3D: ' + (e?.message || e) + ' — Hãy thử Chrome/Edge/Cốc Cốc mới và bật Hardware Acceleration.'; }
})();

