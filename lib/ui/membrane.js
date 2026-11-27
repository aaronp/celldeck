// WebGL renderer for the gooey bubble membranes.
import { K, UserError, bubbleLayout, bubbleRadius, clamp, indexOf, litAlpha, membraneBlend } from '../core.js';

// ---------- WebGL membrane renderer ----------
const MAXB = 256, MAXG = 96, MAXBR = 64, TEXW = 256, TEXH = 8;
const VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float; precision highp int;
#define MAXG ${MAXG}
uniform highp sampler2D uData; uniform int uNumGroups; uniform int uNumBridges;
uniform vec2 uRes; uniform vec3 uBg; uniform vec4 uGrid; uniform vec3 uCam; uniform float uDpr; uniform float uDark;
out vec4 outColor;
vec4 F(int x, int y) { return texelFetch(uData, ivec2(x, y), 0); }
float smin(float a, float b, float k) { if (k < 0.01) return min(a, b); float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float ballD(int i, vec2 p) {
  vec4 A = F(i, 0); vec4 B = F(i, 1); vec4 C = F(i, 2);
  vec2 q = p - A.xy; float s = length(C.xy);
  if (s > 0.001) { vec2 u = C.xy / s; float al = dot(q, u); vec2 pe = q - u * al; q = u * (al / (1.0 + s)) + pe * (1.0 + 0.45 * s); }
  float th = atan(q.y, q.x);
  float re = A.z * (1.0 + B.x * sin(2.0 * th + B.z) + B.y * sin(3.0 * th + B.z * 1.7));
  return length(q) - re;
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 w = (p - uRes * 0.5) / uCam.z + uCam.xy;
  float sp = 32.0; if (sp * uCam.z < 16.0 * uDpr) sp *= 4.0;
  vec2 g = mod(w + sp * 0.5, sp) - sp * 0.5;
  float dotv = 1.0 - smoothstep(0.7 * uDpr, 1.7 * uDpr, length(g) * uCam.z);
  vec3 col = mix(uBg, uGrid.rgb, dotv * uGrid.a);
  float dg[MAXG];
  for (int gi = 0; gi < MAXG; gi++) {
    if (gi >= uNumGroups) break;
    vec4 R = F(gi, 3); vec4 Bd = F(gi, 7);
    float bd = length(p - Bd.xy) - Bd.z;
    float d = bd;
    float gk = R.w; // this membrane's own blend radius
    if (bd < gk * 2.0 + 90.0 * uCam.z) {
      d = 1e5; int st = int(R.x); int n = int(R.y);
      for (int i = 0; i < ${MAXB}; i++) { if (i >= n) break; d = smin(d, ballD(st + i, p), gk); }
    }
    dg[gi] = d;
  }
  for (int j = 0; j < ${MAXBR}; j++) {
    if (j >= uNumBridges) break;
    vec4 Bv = F(j, 6); int a = int(Bv.x); int b = int(Bv.y);
    float da = dg[a]; float db = dg[b]; float m = smin(da, db, Bv.z);
    if (da <= db) dg[a] = min(da, m); else dg[b] = min(db, m);
  }
  float px = uDpr; float zs = uCam.z;
  for (int gi = 0; gi < MAXG; gi++) {
    if (gi >= uNumGroups) break;
    vec4 R = F(gi, 3); vec4 Cc = F(gi, 4); vec4 H = F(gi, 5);
    float d = dg[gi]; float fade = R.z; vec3 gc = Cc.rgb;
    if (d > 0.0) col = mix(col, gc, fade * 0.10 * exp(-d / (18.0 * zs)));
    float cov = clamp(0.5 - d / px, 0.0, 1.0);
    if (cov > 0.0) {
      float inner = 0.10 + 0.42 * exp(d / (14.0 * zs));
      col = mix(col, gc, cov * inner * fade);
      vec2 hp = p - (H.xy + vec2(-0.34, -0.40) * H.z); float hr = 0.30 * H.z;
      float hl = exp(-dot(hp, hp) / max(hr * hr, 1.0)) * mix(0.30, 0.10, uDark);
      col = mix(col, vec3(1.0), cov * hl * fade);
    }
    float rim = 1.0 - smoothstep(0.5 * px, 1.6 * px, abs(d + px));
    vec3 rc = mix(gc * 0.80, mix(gc, vec3(1.0), 0.18), uDark);
    col = mix(col, rc, rim * 0.95 * fade);
  }
  outColor = vec4(col, 1.0);
}`;
export function createMembraneRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: false });
  if (!gl) throw new UserError('This browser has no WebGL2, which the bubble stage needs. Try a current Chrome, Edge, Firefox or Safari.');
  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`bug: shader compile failed: ${gl.getShaderInfoLog(s)}`);
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`bug: shader link failed: ${gl.getProgramInfoLog(prog)}`);
  const U = Object.fromEntries(['uData', 'uNumGroups', 'uNumBridges', 'uRes', 'uBg', 'uGrid', 'uCam', 'uDpr', 'uDark'].map((n) => [n, gl.getUniformLocation(prog, n)]));
  const vao = gl.createVertexArray();
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, TEXW, TEXH, 0, gl.RGBA, gl.FLOAT, null);
  return {
    draw(frame, theme) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TEXW, TEXH, gl.RGBA, gl.FLOAT, frame.data);
      gl.uniform1i(U.uData, 0);
      gl.uniform1i(U.uNumGroups, frame.numGroups);
      gl.uniform1i(U.uNumBridges, frame.numBridges);
      gl.uniform2f(U.uRes, canvas.width, canvas.height);
      gl.uniform3f(U.uBg, ...theme.bg);
      gl.uniform4f(U.uGrid, ...theme.grid, theme.gridA);
      gl.uniform3f(U.uCam, frame.cam.x, frame.cam.y, frame.zs);
      gl.uniform1f(U.uDpr, frame.dpr);
      gl.uniform1f(U.uDark, theme.dark);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
/** A bubble's membrane lobes and inner cells in world space, scaled with its body so they grow and shrink with it. */
export function cellLobes(scene, b) {
  const L = bubbleLayout(scene, b.id), k = b.r / L.R;
  const at = (o, r) => ({ x: b.x + o.x * k, y: b.y + o.y * k, r: r * k });
  return { cells: L.cells.map((c) => ({ ...at(c, c.m), cell: c.cell })), lobes: L.lobes.map((l) => at(l, l.r)) };
}
/** Pack runtime bodies into the shader's data texture. Pure apart from the returned buffer. */
export function buildFrame(rt, scene, opts) {
  const { dpr, W, H, theme, dragBubbleId } = opts;
  const data = new Float32Array(TEXW * TEXH * 4);
  const put = (col, row, a, b, c, d) => { const i = (row * TEXW + col) * 4; data[i] = a; data[i + 1] = b; data[i + 2] = c; data[i + 3] = d; };
  const cam = rt.camera;
  const zs = cam.zoom * dpr;
  const sx = (x) => (x - cam.x) * zs + (W * dpr) / 2;
  const sy = (y) => (y - cam.y) * zs + (H * dpr) / 2;
  const ix = indexOf(scene);
  const order = Object.values(rt.bubbles).sort((a, b) => {
    const rank = (x) => (x.dying ? 0 : x.id === dragBubbleId ? 2 : 1);
    return rank(a) - rank(b) || (ix.bubbles.has(a.id) && ix.bubbles.has(b.id) ? scene.bubbles.indexOf(ix.bubbles.get(a.id)) - scene.bubbles.indexOf(ix.bubbles.get(b.id)) : 0);
  });
  if (order.length > MAXG) throw new Error(`bug: ${order.length} membranes exceed the renderer limit of ${MAXG}`);
  const elsBy = new Map();
  for (const e of Object.values(rt.elements)) elsBy.set(e.bubbleId, [...(elsBy.get(e.bubbleId) ?? []), e]);
  const gIndex = new Map();
  let ball = 0;
  order.forEach((b, g) => {
    gIndex.set(b.id, g);
    const start = ball;
    const add = (x, y, r, w2, w3, ph, stx, sty) => {
      if (ball >= MAXB) throw new Error(`bug: more than ${MAXB} metaballs`);
      put(ball, 0, sx(x), sy(y), r * zs, g); put(ball, 1, w2, w3, ph, 0); put(ball, 2, stx, sty, 0, 0);
      ball++;
    };
    let stx = b.vx / 1800, sty = b.vy / 1800;
    if (rt.tether && rt.tether.bubbleId === b.id) {
      const e = rt.elements[rt.tether.elementId];
      const dx = e.x - b.x, dy = e.y - b.y, d = Math.hypot(dx, dy) || 1;
      const k = clamp(rt.tether.gap / K.DETACH_GAP, 0, 1) * 0.22;
      stx += (dx / d) * k; sty += (dy / d) * k;
    }
    const sl = Math.hypot(stx, sty);
    if (sl > 0.35) { stx *= 0.35 / sl; sty *= 0.35 / sl; }
    const lobes = ix.bubbles.has(b.id) ? cellLobes(scene, b).lobes : [];
    if (lobes.length) for (const l of lobes) add(l.x, l.y, l.r, b.w2 * 0.5, b.w3 * 0.5, b.phase, stx, sty);
    else add(b.x, b.y, b.r, b.w2, b.w3, b.phase, stx, sty);
    let bound = b.r * (1.25 + sl);
    for (const e of elsBy.get(b.id) ?? []) {
      const ev = Math.hypot(e.vx, e.vy) / 2600;
      const f = ev > 0.3 ? 0.3 / ev : 1;
      add(e.x, e.y, K.ELEM_BALL * Math.min(e.s, 1), 0, 0, 0, (e.vx / 2600) * f, (e.vy / 2600) * f);
      bound = Math.max(bound, Math.hypot(e.x - b.x, e.y - b.y) + K.ELEM_BALL * 1.3);
    }
    if (rt.tether && rt.tether.bubbleId === b.id && rt.tether.gap > 0) {
      const e = rt.elements[rt.tether.elementId];
      const dx = e.x - b.x, dy = e.y - b.y, d = Math.hypot(dx, dy) || 1;
      const R = bubbleRadius(scene, b.id);
      const rimX = b.x + (dx / d) * R * 0.92, rimY = b.y + (dy / d) * R * 0.92;
      const eX = e.x - (dx / d) * K.ELEM_BALL * 0.8, eY = e.y - (dy / d) * K.ELEM_BALL * 0.8;
      const t = clamp(rt.tether.gap / K.DETACH_GAP, 0, 1);
      const nr = 26 * (1 - t) + 6 * t;
      add((rimX + eX) / 2, (rimY + eY) / 2, nr, 0, 0, 0, 0, 0);
    }
    const cell = theme.cells[b.hue];
    if (!cell) throw new Error(`bug: unknown hue ${b.hue}`);
    const fade = (b.dying ? clamp(b.r / 40, 0, 1) : 1) * litAlpha(b.lit);
    put(g, 3, start, ball - start, fade, (lobes.length ? membraneBlend(ix.bubbles.get(b.id)) : K.BLEND) * zs);
    put(g, 4, cell[0], cell[1], cell[2], 0);
    put(g, 5, sx(b.x), sy(b.y), b.r * zs, 0);
    put(g, 7, sx(b.x), sy(b.y), bound * zs, 0);
  });
  let nb = 0;
  for (const br of rt.bridges) {
    if (nb >= MAXBR) break;
    const a = gIndex.get(br.a), b = gIndex.get(br.b);
    if (a === undefined || b === undefined) continue;
    put(nb, 6, a, b, br.k * zs, 0);
    nb++;
  }
  return { data, numGroups: order.length, numBridges: nb, zs, dpr, cam: { x: cam.x, y: cam.y } };
}
