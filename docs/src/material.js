// The one shared building material (MeshStandardMaterial + shader patch) and the decoration materials.
// Windows, doors, storefronts and night lighting are drawn per pixel from per-vertex facade data, so every LOD
// (even a 12-triangle box) shows the same window grid, lit by the same schedule.
import * as THREE from 'three';
import { generateTextures, LAYERS } from './textures.js';
import { scheduleUniform, nightFactor } from './schedule.js';
import { FRAME_COLORS } from './eras.js';

const shared = {
  uHour: { value: 12 }, uNight: { value: 0 }, uTime: { value: 0 }, uWinGlow: { value: 1 }, uDecorGlow: { value: 1 },
  uSched: { value: [] }, uLayer: { value: [] }, uFrames: { value: [] },
  uAlb: { value: null }, uNrm: { value: null },
};
let textures = null;
let materials = null;

function vec4s(arr) {
  const out = [];
  for (let i = 0; i < arr.length; i += 4) out.push(new THREE.Vector4(arr[i] ?? 0, arr[i + 1] ?? 0, arr[i + 2] ?? 0, arr[i + 3] ?? 0));
  return out;
}

/** Build (once) the procedural texture arrays. size 256 by default (~6 MB GPU each with mips, 0 bytes download). */
export function getTextures(size = 256) {
  if (textures) return textures;
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const g = generateTextures(size);
  const alb = new THREE.DataArrayTexture(g.albedo, g.size, g.size, g.layers);
  const nrm = new THREE.DataArrayTexture(g.normal, g.size, g.size, g.layers);
  for (const t of [alb, nrm]) {
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  }
  alb.colorSpace = THREE.SRGBColorSpace;
  textures = { albedo: alb, normal: nrm, size: g.size, layers: g.layers, ms: (typeof performance !== 'undefined' ? performance.now() : 0) - t0 };
  shared.uAlb.value = alb; shared.uNrm.value = nrm;
  const info = [];
  for (const [, scale, metal] of LAYERS) info.push(scale, metal);
  shared.uLayer.value = vec4s(info);
  shared.uSched.value = vec4s(scheduleUniform());
  shared.uFrames.value = FRAME_COLORS.map((h) => new THREE.Color(h).convertSRGBToLinear());
  while (shared.uFrames.value.length < 8) shared.uFrames.value.push(new THREE.Color(1, 1, 1));
  return textures;
}

const VERT_PARS = /* glsl */`
attribute vec3 aTint; attribute vec4 aMat; attribute vec4 aWin; attribute vec4 aWin2; attribute vec4 aDoor; attribute vec2 aWall;
varying vec2 vUvM; flat varying vec3 vTint; flat varying vec4 vMat; flat varying vec4 vWin; flat varying vec4 vWin2; flat varying vec4 vDoor; flat varying vec2 vWall;
`;
const VERT_MAIN = /* glsl */`
vUvM = uv; vTint = aTint; vMat = aMat; vWin = aWin; vWin2 = aWin2; vDoor = aDoor; vWall = aWall;
`;

const FRAG_PARS = /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray uAlb; uniform sampler2DArray uNrm;
uniform vec4 uLayer[12]; uniform vec4 uSched[66]; uniform vec3 uFrames[8];
uniform float uHour; uniform float uNight; uniform float uTime; uniform float uWinGlow;
varying vec2 vUvM; flat varying vec3 vTint; flat varying vec4 vMat; flat varying vec4 vWin; flat varying vec4 vWin2; flat varying vec4 vDoor; flat varying vec2 vWall;
float fRough; float fMetal; vec3 fEmis; float fApplyN; vec3 fNrmT; vec2 fTuv; vec2 fPix;
// anti-aliased grid line coverage: x in [0,1] across a window, n lines, half width hw (in x units), px = pixel size in x units
float gridAA(float x, float n, float hw, float px) {
  float d = abs(fract(x * n + 0.5) - 0.5) / n;
  float cov = 1.0 - smoothstep(hw - px * 0.5, hw + px * 0.5, d);
  return cov * clamp(hw * 2.0 / max(px, 1e-5), 0.0, 1.0);
}

float bHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float schedAt(int i) { vec4 q = uSched[i / 4]; int c = i - (i / 4) * 4; return c == 0 ? q.x : c == 1 ? q.y : c == 2 ? q.z : q.w; }
float sched(float prof, float hour) {
  int p = int(prof + 0.5);
  float h = mod(hour, 24.0);
  int i = int(floor(h)); float f = h - floor(h);
  int j = i + 1; if (j > 23) j = 0;
  return mix(schedAt(p * 24 + i), schedAt(p * 24 + j), f);
}
vec3 srgbToLin(vec3 c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
vec3 perturbDeriv(vec3 N, vec3 p, vec2 uv, vec3 mapN) {
  vec3 dp1 = dFdx(p), dp2 = dFdy(p);
  vec2 duv1 = dFdx(uv), duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, N), dp1perp = cross(N, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float m = max(dot(T, T), dot(B, B));
  if (m < 1e-20) return N;
  float inv = inversesqrt(m);
  return normalize(mat3(T * inv, B * inv, N) * mapN);
}
// returns 1 inside [a, b] with a soft edge of w
float band(float x, float a, float b) { return step(a, x) * step(x, b); }

// window glass look + night light. cell: unique id per window; prof: schedule; returns colour, sets emissive
vec3 glassColor(vec2 wuv, vec2 cell, float seed, float prof, float cool, inout vec3 emis, float storefront) {
  cell = floor(cell + 0.5);
  float h = bHash(cell + seed * 7.13);
  float h2 = bHash(cell * 1.37 + seed);
  vec3 g = vec3(0.028, 0.036, 0.045) + vec3(0.03, 0.035, 0.04) * wuv.y;
  // interior variation by day: curtains / blinds
  float curtain = step(0.62, h2) * (step(wuv.x, 0.22) + step(0.78, wuv.x));
  float shade = step(0.84, h2) * step(1.0 - 0.25 - 0.4 * fract(h2 * 13.0), wuv.y);
  g = mix(g, vec3(0.32, 0.29, 0.24), clamp(curtain + shade, 0.0, 1.0) * 0.55);
  // lit at night
  float jitter = (h2 - 0.5) * 1.5;
  float share = sched(prof, uHour + jitter);
  if (storefront > 0.5) share = min(1.0, share * 1.15);
  float lit = step(h, share) * smoothstep(0.08, 0.55, uNight);
  vec3 warm = mix(vec3(1.0, 0.55, 0.22), vec3(1.0, 0.68, 0.36), h2);
  vec3 cold = vec3(0.70, 0.80, 0.95);
  vec3 lc = mix(warm, cold, cool * step(0.3, h2));
  float glow = (0.35 + 0.4 * h2) * (0.7 + 0.3 * wuv.y) * uWinGlow * (storefront > 0.5 ? 1.5 : 1.0);
  glow *= (1.0 - 0.45 * clamp(curtain + shade, 0.0, 1.0));
  emis += lit * lc * glow;
  return mix(g, g * 0.6 + lc * 0.25, lit);
}
`;

// Facade logic. Inputs from varyings; writes col, fRough, fMetal, fEmis, fApplyN.
const FACADE = /* glsl */`
{
  float pitch = vWin.x * 0.01, floorH = max(vWin.y * 0.01, 1.0), groundH = max(vWin.z * 0.01, 1.0), topV = vWin.w * 0.01;
  float code = vWin2.x + 0.5; float sty = mod(floor(code), 10.0); float mun = floor(floor(code) / 10.0);
  float gmode = floor(vWin2.y + 0.5); float ww = vWin2.z * 0.05, wh = vWin2.w * 0.05;
  float doorC = vDoor.x * 0.01, doorW = vDoor.y * 0.01, garC = vDoor.z * 0.01, garW = vDoor.w * 0.01;
  float wallLen = vWall.x * 0.01, doorBase = vWall.y * 0.01;
  float u = vUvM.x, v = vUvM.y;
  float seed = floor(vMat.z + 0.5) / 255.0;
  float prof = mod(floor(vMat.w + 0.5), 16.0);
  float fidx = floor(floor(vMat.w + 0.5) / 16.0);
  vec3 frameC = uFrames[int(fidx)];
  float cool = (prof > 1.5 && prof < 2.5) || (prof > 4.5 && prof < 6.5) ? 1.0 : 0.0;
  float fl, fv, fh, fbase;
  if (v < groundH) { fl = 0.0; fv = v; fh = groundH; fbase = 0.0; }
  else { fl = 1.0 + floor((v - groundH) / floorH); fbase = groundH + (fl - 1.0) * floorH; fv = v - fbase; fh = floorH; }
  float ftop = fbase + fh;
  bool done = false;
  float fw = 0.055; // frame width
  // ---- doors (shader door at every LOD; geometry adds trim at LOD0)
  if (doorW > 0.01 && gmode != 4.0) {
    float dh = (gmode == 1.0 || gmode == 6.0) ? 2.45 : 2.15;
    float du = u - doorC;
    if (abs(du) < doorW * 0.5 && v > doorBase && v < doorBase + dh) {
      vec2 duv = vec2(du / doorW + 0.5, (v - doorBase) / dh);
      bool glassDoor = gmode == 1.0 || gmode == 6.0 || doorW > 1.5;
      if (glassDoor) {
        bool fr = duv.x < 0.06 || duv.x > 0.94 || duv.y > 0.95 || duv.y < 0.08 || abs(duv.x - 0.5) < 0.025;
        col = fr ? frameC * 0.9 : glassColor(duv, vec2(floor(du * 3.0), 99.0), seed, prof, cool, fEmis, 1.0);
        fRough = fr ? 0.5 : 0.08; fApplyN = 0.0;
      } else {
        vec3 acc = srgbToLin(vec3(0.45 + 0.4 * fract(seed * 3.7), 0.2 + 0.3 * fract(seed * 5.3), 0.18 + 0.4 * fract(seed * 9.1)));
        float pnl = band(fract(duv.y * 3.0), 0.12, 0.88) * band(fract(duv.x * 2.0), 0.15, 0.85);
        col = acc * (0.8 + 0.2 * pnl);
        if (duv.y > 0.82 && duv.y < 0.93 && duv.x > 0.15 && duv.x < 0.85) col = glassColor(duv, vec2(77.0, 1.0), seed, prof, cool, fEmis, 0.0);
        fRough = 0.55; fApplyN = 0.0;
      }
      done = true;
    }
  }
  if (!done && garW > 0.01) {
    float du = u - garC;
    bool isDoor = garW < 2.0;
    float gh = isDoor ? 2.15 : (garW > 5.5 ? min(4.2, groundH - 0.4) : 2.2);
    float gb = isDoor ? doorBase : 0.0;
    if (gmode == 6.0) { gh = 0.0; }
    if (abs(du) < garW * 0.5 && v > gb && v < gb + gh) {
      vec2 duv = vec2(du / garW + 0.5, (v - gb) / gh);
      if (isDoor) {
        vec3 acc = srgbToLin(vec3(0.35 + 0.4 * fract(seed * 2.7), 0.2 + 0.3 * fract(seed * 4.3), 0.15 + 0.4 * fract(seed * 7.1)));
        col = acc * (0.85 + 0.15 * band(fract(duv.y * 3.0), 0.12, 0.88));
      } else {
        float groove = smoothstep(0.0, 0.04, abs(fract(duv.y * 4.0) - 0.5) - 0.44);
        col = srgbToLin(vTint) * 0.0 + vec3(0.78, 0.78, 0.76) * (0.9 + 0.1 * (1.0 - groove));
        if (duv.y > 0.68 && duv.y < 0.86 && fract(duv.x * 4.0) > 0.12 && fract(duv.x * 4.0) < 0.88 && garW < 5.5) col = vec3(0.05, 0.06, 0.07);
      }
      fRough = 0.5; fApplyN = 0.0; fMetal = 0.0; done = true;
    }
  }
  // ---- ground floor special modes
  if (!done && fl == 0.0 && gmode > 0.5) {
    if (gmode == 1.0 || gmode == 6.0) {
      bool inEntry = gmode == 1.0 || abs(u - doorC) < garW * 0.5;
      float cu = mod(u, max(pitch, 0.5)); float pw = max(pitch, 0.5);
      bool pil = cu < 0.22 || cu > pw - 0.22;
      if (inEntry && !pil && v > 0.55 && v < groundH - 0.35) {
        float tr = groundH - 0.95;
        if (v > tr) {
          vec2 tuv = vec2(fract(u / 0.45), (v - tr) / 0.6);
          bool bar = tuv.x < 0.08 || v < tr + 0.06;
          col = bar ? frameC : glassColor(tuv, vec2(floor(u / pw), 50.0), seed, prof, cool, fEmis, 1.0) * 1.1;
        } else {
          vec2 suv = vec2((cu - 0.22) / (pw - 0.44), (v - 0.55) / (tr - 0.55));
          bool bar = suv.x < 0.02 || suv.x > 0.98 || suv.y < 0.02;
          col = bar ? frameC : glassColor(suv, vec2(floor(u / pw), 0.0), seed, prof, cool, fEmis, 1.0);
        }
        fRough = 0.08; fApplyN = 0.0; done = true;
      } else if (inEntry && !pil && v <= 0.55) {
        col = mix(frameC, srgbToLin(vTint) * 0.6, 0.5); fRough = 0.5; fApplyN = 0.0; done = true;
      }
    } else if (gmode == 3.0) {
      float pw = max(pitch, 1.0); float cu = mod(u, pw) - pw * 0.5;
      float dw = min(pw - 0.9, 3.0), dh = min(3.6, groundH - 0.9);
      if (abs(cu) < dw * 0.5 && v < dh) {
        float groove = step(0.86, fract(v / 0.12));
        col = vec3(0.7, 0.71, 0.7) * (1.0 - 0.25 * groove); fRough = 0.45; fMetal = 0.35; fApplyN = 0.0; done = true;
      } else if (abs(cu) < dw * 0.5 + 0.12 && v < dh + 0.12) { col = vec3(0.12, 0.12, 0.12); fApplyN = 0.0; done = true; }
    } else if (gmode == 4.0) {
      float hh = min(topV - 0.6, 12.0);
      if (abs(u - doorC) < doorW * 0.5 && v < hh) {
        float seam = step(0.95, fract((u - doorC) / 1.2)) + step(0.97, fract(v / 2.5));
        col = srgbToLin(vTint) * 1.05 * (1.0 - 0.18 * clamp(seam, 0.0, 1.0));
        if (v > hh * 0.62 && v < hh * 0.72 && fract((u - doorC) / 1.2) < 0.85) col = vec3(0.05, 0.06, 0.07);
        fRough = 0.4; fMetal = 0.5; fApplyN = 0.0; done = true;
      }
    } else if (gmode == 5.0) {
      float pw = max(pitch, 1.0); float cell = floor(u / pw); float cu = u - (cell + 0.5) * pw;
      float dw = min(pw - 0.9, 3.8), dh = min(4.3, groundH - 0.45);
      if (abs(u - doorC) > pw * 0.5 && abs(cu) < dw * 0.5 && v < dh) {
        vec2 duv = vec2(cu / dw + 0.5, v / dh);
        float groove = smoothstep(0.0, 0.03, abs(fract(duv.y * 5.0) - 0.5) - 0.46);
        col = vec3(0.86, 0.86, 0.84) * (0.9 + 0.1 * (1.0 - groove));
        if (duv.y > 0.6 && duv.y < 0.76 && fract(duv.x * 5.0) > 0.1 && fract(duv.x * 5.0) < 0.9) col = glassColor(duv, vec2(cell, 40.0), seed, prof, cool, fEmis, 0.0);
        fRough = 0.45; fApplyN = 0.0; done = true;
      } else if (abs(u - doorC) > pw * 0.5 && abs(cu) < dw * 0.5 + 0.18 && v < dh + 0.18) { col = srgbToLin(vec3(0.6, 0.1, 0.08)); fApplyN = 0.0; done = true; }
    }
  }
  // ---- windows
  if (!done && pitch > 0.05 && sty > 0.5) {
    bool groundOk = (fl > 0.0) || gmode < 0.5;
    if (sty == 7.0) {
      // clerestory glazing above the eave
      if (v > topV + 0.25 && v < topV + 0.25 + wh && u > 0.3 && u < wallLen - 0.3) {
        vec2 wuv = vec2(fract(u / pitch), (v - topV - 0.25) / wh);
        bool bar = wuv.x < 0.04;
        col = bar ? frameC : glassColor(wuv, vec2(floor(u / pitch), 9.0), seed, prof, cool, fEmis, 0.0);
        fRough = bar ? 0.5 : 0.07; fApplyN = 0.0; done = true;
      }
    } else if (ftop <= topV + 0.35 && groundOk) {
      if (sty == 5.0) {
        // curtain wall: glazed except a spandrel band at each floor slab
        if (u > 0.12 && u < wallLen - 0.12) {
          bool spandrel = fv < 0.85;
          float mu = fract(u / pitch);
          bool mull = mu < 0.035 || abs(fv - 0.85) < 0.04;
          if (mull) { col = frameC * 0.85; fRough = 0.4; fMetal = 0.6; }
          else if (spandrel) { col = mix(srgbToLin(vTint), vec3(0.06, 0.08, 0.09), 0.55); fRough = 0.25; fMetal = 0.3; }
          else { col = glassColor(vec2(mu, (fv - 0.85) / (fh - 0.85)), vec2(floor(u / pitch), fl), seed, prof, cool, fEmis, 0.0); fRough = 0.05; fMetal = 0.15; }
          fApplyN = 0.0; done = true;
        }
      } else {
        float sill = fl == 0.0 ? doorBase + max(0.7, (fh - doorBase - wh) * 0.6) : max(0.5, (fh - wh) * 0.55);
        if (sty == 4.0) {
          // ribbon: continuous band with mullions
          if (u > 0.5 && u < wallLen - 0.5 && fv > sill && fv < sill + wh) {
            vec2 wuv = vec2(fract(u / pitch), (fv - sill) / wh);
            bool bar = wuv.x < 0.04 || wuv.y < 0.04 || wuv.y > 0.96;
            col = bar ? frameC : glassColor(wuv, vec2(floor(u / pitch), fl), seed, prof, cool, fEmis, 0.0);
            fRough = bar ? 0.5 : 0.07; fApplyN = 0.0; done = true;
          }
        } else {
          float cell = floor(u / pitch); float cu = u - (cell + 0.5) * pitch;
          float w2 = ww * 0.5;
          bool blockedW = false;
          if (fl == 0.0) {
            float a0 = (cell + 0.5) * pitch - w2, a1 = (cell + 0.5) * pitch + w2;
            if (doorW > 0.01 && a1 > doorC - doorW * 0.5 - 0.3 && a0 < doorC + doorW * 0.5 + 0.3) blockedW = true;
            if (garW > 0.01 && a1 > garC - garW * 0.5 - 0.3 && a0 < garC + garW * 0.5 + 0.3) blockedW = true;
          }
          if (!blockedW && abs(cu) < w2 + fw && fv > sill - fw && fv < sill + wh + fw) {
            vec2 wuv = vec2(cu / ww + 0.5, (fv - sill) / wh);
            bool inner = abs(cu) < w2 && fv > sill && fv < sill + wh;
            if (!inner) { col = frameC; fRough = 0.45; }
            else {
              // muntins, anti-aliased and faded out when thinner than a pixel
              float px = fPix.x / max(ww, 0.3), py = fPix.y / max(wh, 0.3);
              float t = 0.016 / max(ww, 0.3), ty = 0.016 / max(wh, 0.3);
              float m = 0.0;
              if (mun == 1.0) m = max(gridAA(wuv.x, 3.0, t, px), gridAA(wuv.y, 4.0, ty, py));
              else if (mun == 2.0) m = gridAA(wuv.y, 1.0, ty * 1.6, py);
              else if (mun == 3.0 || mun == 5.0) m = gridAA(wuv.x, 1.0, t * 1.6, px);
              else if (mun == 4.0) m = max(gridAA(wuv.y, 1.0, ty * 1.6, py), step(0.5, wuv.y) * gridAA(wuv.x, 3.0, t, px));
              vec3 e0 = fEmis;
              vec3 gc = glassColor(wuv, vec2(cell, fl), seed, prof, cool, fEmis, 0.0);
              fEmis = mix(fEmis, e0, m);
              col = mix(gc, frameC, m); fRough = mix(0.06, 0.45, m); fMetal = 0.0;
            }
            fApplyN = 0.0; done = true;
          }
        }
      }
    }
  }
}
`;

const FRAG_MAP = /* glsl */`
float layer = floor(vMat.x + 0.5);
int li = int(layer);
vec4 linfo = uLayer[li / 2];
bool odd = (li - (li / 2) * 2) == 1;
float lscale = odd ? linfo.z : linfo.x;
fMetal = odd ? linfo.w : linfo.y;
fTuv = vUvM / lscale;
vec4 albA = texture(uAlb, vec3(fTuv, layer));
vec4 nrmA = texture(uNrm, vec3(fTuv, layer));
vec3 tintL = srgbToLin(vTint);
vec3 col = mix(albA.rgb, albA.rgb * tintL * 1.12, albA.a);
fRough = nrmA.a; fEmis = vec3(0.0); fApplyN = 1.0; fNrmT = nrmA.rgb * 2.0 - 1.0;
fPix = fwidth(vUvM);
float kind = floor(vMat.y + 0.5);
float bprof = mod(floor(vMat.w + 0.5), 16.0);
float nightOn = smoothstep(0.25, 0.6, uNight);
if (kind == 1.0) {
  ${FACADE}
} else if (kind == 2.0) {
  float on = (bprof > 0.5 ? 1.0 : 0.0) * nightOn;
  col = tintL * 0.7; fEmis = tintL * on * 3.0; fApplyN = 0.0; fRough = 0.3;
} else if (kind == 3.0) {
  col = glassColor(fract(vUvM / 1.5), floor(vUvM / 1.5), floor(vMat.z + 0.5) / 255.0, bprof, 0.0, fEmis, 1.0); fRough = 0.06; fApplyN = 0.0;
} else if (kind == 4.0) {
  float open = step(0.25, sched(3.0, uHour)) + (bprof > 4.5 && bprof < 5.5 ? 1.0 : 0.0);
  float on = clamp(open, 0.0, 1.0) * smoothstep(0.15, 0.5, uNight) * (bprof > 0.5 ? 1.0 : 0.0);
  col = tintL * 0.85; fEmis = tintL * on * 1.6; fRough = 0.35; fApplyN = 0.0;
} else if (kind == 5.0) {
  col = vec3(0.6, 0.05, 0.03); fEmis = vec3(1.0, 0.08, 0.04) * (0.25 + 3.0 * nightOn); fApplyN = 0.0;
}
diffuseColor.rgb = col;
`;

/** The shared building material. */
export function getBuildingMaterial() {
  if (materials) return materials.main;
  getTextures();
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  m.name = 'avioweave-buildings';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uAlb: shared.uAlb, uNrm: shared.uNrm, uLayer: shared.uLayer, uSched: shared.uSched, uFrames: shared.uFrames, uHour: shared.uHour, uNight: shared.uNight, uTime: shared.uTime, uWinGlow: shared.uWinGlow });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_MAIN);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <map_fragment>', FRAG_MAP)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(fRough, 0.04, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = fMetal;')
      .replace('#include <normal_fragment_maps>', 'if (fApplyN > 0.5) normal = perturbDeriv(normal, -vViewPosition, fTuv, normalize(fNrmT));')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += fEmis;');
  };
  m.customProgramCacheKey = () => 'avioweave-buildings-v1';
  materials = { main: m, ...decorationMaterials() };
  return m;
}

function decorationMaterials() {
  const bulb = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: true });
  bulb.name = 'avioweave-buildings-bulbs';
  const candle = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const wreath = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  const pumpkin = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, emissive: 0x000000 });
  pumpkin.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = shared.uNight;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.55, 0.15) * smoothstep(0.3, 0.8, uNight) * 0.9;');
  };
  pumpkin.customProgramCacheKey = () => 'avioweave-pumpkin-v1';
  const points = new THREE.PointsMaterial({ size: 2.5, sizeAttenuation: false, vertexColors: true });
  return { bulb, candle, wreath, pumpkin, points };
}

export function getDecorationMaterials() { getBuildingMaterial(); return materials; }

/**
 * Global lighting state for every building: hour (0..24), night (0..1; derived from hour when omitted),
 * windowGlow multiplier. Call each frame or when the sim clock changes.
 */
export function setLighting({ hour, night, windowGlow, time, sunrise, sunset } = {}) {
  if (Number.isFinite(hour)) shared.uHour.value = ((hour % 24) + 24) % 24;
  if (Number.isFinite(night)) shared.uNight.value = Math.max(0, Math.min(1, night));
  else if (Number.isFinite(hour)) shared.uNight.value = nightFactor(hour, sunrise, sunset);
  if (Number.isFinite(windowGlow)) shared.uWinGlow.value = windowGlow;
  if (Number.isFinite(time)) shared.uTime.value = time;
  const n = shared.uNight.value;
  if (materials) {
    materials.bulb.color.setScalar(0.85 + 3.2 * n);
    materials.candle.color.setRGB(0.9 + 2.2 * n, 0.65 + 1.4 * n, 0.3 + 0.6 * n);
  }
  return { hour: shared.uHour.value, night: n };
}
export function getLighting() { return { hour: shared.uHour.value, night: shared.uNight.value, windowGlow: shared.uWinGlow.value }; }
