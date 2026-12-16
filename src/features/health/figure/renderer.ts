/**
 * Bộ vẽ tượng cơ thể bằng WebGL 1 (D-130), không thư viện ngoài. Chép từ bản thử `tuong.js` của trang phác vòng 2, thêm kiểu.
 * Gói này và file lưới chỉ tải khi mở Tiến bộ (BodyFigure nhập động), không nằm trong gói chính.
 *
 * Lưới nửa x ≥ 0 vẽ hai lần (lần sau lấy gương), chiếu trực giao. Chỉ vẽ lại khi có thay đổi: lúc đứng yên không có vòng
 * requestAnimationFrame nào chạy. Chạm (lượt vẽ mã ngoài màn + readPixels) chọn nhóm; kéo ngang xoay, thả về mặt gần nhất.
 * Mất ngữ cảnh WebGL thì chờ trình duyệt trả lại rồi dựng lại chương trình tô và vẽ tiếp.
 *
 * Định dạng lưới (docs/PRODUCT.md, mục thay tượng): JSON `{ nv, nf, sc[3], off[3], c, b }`, `b` là base64 của: vị trí nv×3
 * uint16 LE (q/65535·sc + off, cm, y lên, z ra trước, chỉ nửa x ≥ 0), pháp tuyến nv×3 int8 (/127), mã nhóm nv uint8 (0–9 theo
 * MUSCLES, 255 là thân), trọng số nhóm nv uint8, che khuất nv uint8, mặt nf×3 uint16 LE.
 */

/** Mặt chính của từng nhóm, thứ tự MUSCLES: ngực, lưng, vai, tay trước, tay sau, đùi trước, đùi sau, mông, bắp chân, bụng. */
export const SIDE = ['truoc', 'sau', 'ca-hai', 'truoc', 'sau', 'truoc', 'sau', 'sau', 'sau', 'truoc'] as const;
export type Side = 'truoc' | 'sau';

export interface MeshJson {
  nv: number;
  nf: number;
  sc: number[];
  off: number[];
  b: string;
}

interface Decoded {
  nv: number;
  nf: number;
  P: Float32Array;
  Q: Uint16Array;
  NR: Int8Array;
  G: Uint8Array;
  W: Uint8Array;
  A: Uint8Array;
  F: Uint16Array;
}

interface Group {
  pts: Float32Array;
  max: number;
  cx: number;
  cy: number;
  cz: number;
}

/** Lưới đã chuẩn bị (không phụ thuộc ngữ cảnh WebGL): giữ lại giữa các lần mở màn. */
export interface PreparedMesh {
  nf: number;
  buf: ArrayBuffer;
  y0: number;
  y1: number;
  rx: number;
  grp: Group[];
}

const hex = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const SU = hex('#f6f4ee');
const GIUA = hex('#3c9a78');
const DAM = hex('#0b5a40');
const BONG = hex('#8fb3a4');
const mix = (a: number[], b: number[], t: number) => a.map((x, i) => x + (b[i] - x) * t);
const clampR = (r: number | null | undefined): number => (r == null || !Number.isFinite(r) ? 1 : Math.min(1, Math.max(0.1, +r)));
/** Dải màu, như recoveryColor của src/domain/health/recovery.ts: 1–0,9 sứ; 0,9 → 0,6 sứ → giữa; 0,6 → 0,1 giữa → đậm. */
const ramp = (x: number): number[] => {
  const r = clampR(x);
  return r >= 0.9 ? SU.slice() : r >= 0.6 ? mix(GIUA, SU, (r - 0.6) / 0.3) : mix(DAM, GIUA, (r - 0.1) / 0.5);
};
const cubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(2 - 2 * t, 3) / 2);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const snap = (y: number) => Math.round(y / 180) * 180;
export const sideOf = (y: number): Side => ((((Math.round(y / 180) % 2) + 2) % 2) === 1 ? 'sau' : 'truoc');

/** Giải mã định dạng lưới; sai định dạng thì ném lỗi. */
export function decodeMesh(m: MeshJson): Decoded {
  const nv = m.nv | 0;
  const nf = m.nf | 0;
  const s = atob(m.b);
  const bin = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bin[i] = s.charCodeAt(i);
  if (!(nv > 0 && nf > 0) || bin.length < nv * 12 + nf * 6 || m.sc?.length !== 3 || m.off?.length !== 3) throw new Error('lưới sai định dạng');
  const dv = new DataView(bin.buffer);
  const P = new Float32Array(nv * 3);
  const F = new Uint16Array(nf * 3);
  const o = nv * 9;
  for (let i = 0; i < nv * 3; i++) P[i] = (dv.getUint16(i * 2, true) / 65535) * m.sc[i % 3] + m.off[i % 3];
  for (let i = 0; i < nf * 3; i++) if ((F[i] = dv.getUint16(nv * 12 + i * 2, true)) >= nv) throw new Error('mặt trỏ ra ngoài lưới');
  return {
    nv,
    nf,
    P,
    Q: new Uint16Array(bin.buffer.slice(0, nv * 6)),
    NR: new Int8Array(bin.buffer, nv * 6, nv * 3),
    G: bin.subarray(o, o + nv),
    W: bin.subarray(o + nv, o + 2 * nv),
    A: bin.subarray(o + 2 * nv, o + 3 * nv),
    F,
  };
}

/** Tâm phần quay ra màn của nhóm ở góc (c, s), bản m = ±1. */
function seen(pts: Float32Array, c: number, s: number, m: number) {
  let S = 0;
  let X = 0;
  let Y = 0;
  for (let i = 0; i < pts.length; i += 6) {
    const f = c * pts[i + 4] - s * m * pts[i + 3];
    if (f <= 0) continue;
    const w = pts[i + 5] * f;
    S += w;
    X += w * (c * m * pts[i] + s * pts[i + 2]);
    Y += w * pts[i + 1];
  }
  return { s: S, x: S ? X / S : 0, y: S ? Y / S : 0 };
}

/*
 * Nhãn 0–9, 10 = thân. Tam giác khác nhãn lấy nhãn đa số, tách đỉnh; ranh = đỉnh trùng chỗ khác nhãn. Khoảng cách tới ranh (và
 * nhãn bên kia) tính trên lưới chia bốn, gửi ở góc và giữa cạnh để nội suy bậc hai, cho ranh giữa hai nhóm mềm mà không nhòe.
 * Đỉnh 28 byte: vị trí | pháp tuyến | k.cách 3 góc, che khuất | nhãn, nhãn kia, số góc | k.cách 3 giữa cạnh (1/32 cm).
 */
const XA = 4;
export function prepareMesh(d: Decoded): PreparedMesh {
  const { nv, nf, P, NR, Q, G, W, A, F } = d;
  const id = new Int32Array(nv * 11).fill(-1);
  const src: number[] = [];
  const lab: number[] = [];
  const I = new Uint32Array(nf * 3);
  const L0 = (v: number) => (G[v] < 10 && W[v] > 127 ? G[v] : 10);
  for (let t = 0; t < nf * 3; t += 3) {
    const b = L0(F[t + 1]);
    const l = b === L0(F[t + 2]) ? b : L0(F[t]);
    for (let k = 0; k < 3; k++) {
      const key = F[t + k] * 11 + l;
      if (id[key] < 0) {
        id[key] = src.length;
        src.push(F[t + k]);
        lab.push(l);
      }
      I[t + k] = id[key];
    }
  }
  // Đỉnh giữa cạnh; once: cạnh mép mảnh.
  const n = src.length;
  const ed = new Map<number, number>();
  const ends: number[] = [];
  const once: number[] = [];
  const T = new Uint32Array(nf * 3);
  for (let t = 0; t < nf * 3; t++) {
    const a = I[t];
    const b = I[t - (t % 3) + ((t + 1) % 3)];
    const key = a < b ? a * n + b : b * n + a;
    let i = ed.get(key);
    if (i === undefined) {
      i = n + once.length;
      ed.set(key, i);
      ends.push(a, b);
      once.push(1);
    } else once[i - n] = 0;
    T[t] = i;
  }
  const m = n + once.length;
  const X = new Float32Array(m * 3);
  const D = new Float32Array(m).fill(XA);
  const NB = new Uint8Array(m);
  const at = new Map<number, number[]>();
  let y0 = Infinity;
  let y1 = -Infinity;
  let rx = 1;
  for (let u = 0; u < n; u++) {
    const v = src[u] * 3;
    const key = Q[v] + 65536 * (Q[v + 1] + 65536 * Q[v + 2]);
    const l = at.get(key);
    X.set(P.subarray(v, v + 3), u * 3);
    y0 = Math.min(y0, P[v + 1]);
    y1 = Math.max(y1, P[v + 1]);
    rx = Math.max(rx, Math.sqrt(P[v] * P[v] + P[v + 2] * P[v + 2]));
    NB[u] = lab[u];
    if (l) l.push(u);
    else at.set(key, [u]);
  }
  for (const l of at.values())
    for (const u of l)
      for (const x of l)
        if (lab[x] !== lab[u]) {
          D[u] = 0;
          NB[u] = lab[x];
          break;
        }
  for (let i = n; i < m; i++) {
    const a = ends[2 * (i - n)];
    const b = ends[2 * (i - n) + 1];
    for (let j = 0; j < 3; j++) X[i * 3 + j] = (X[a * 3 + j] + X[b * 3 + j]) / 2;
    NB[i] = NB[a];
    if (once[i - n] && !D[a] && !D[b]) D[i] = 0;
  }
  const S = new Uint32Array(nf * 12);
  const E = new Float32Array(nf * 12);
  const len = (a: number, b: number) => {
    const x = X[b] - X[a];
    const y = X[b + 1] - X[a + 1];
    const z = X[b + 2] - X[a + 2];
    return Math.sqrt(x * x + y * y + z * z);
  };
  const SUB = [0, 3, 5, 3, 1, 4, 5, 4, 2, 3, 4, 5];
  for (let t = 0, o = 0; t < nf * 3; t += 3) for (const j of SUB) S[o++] = j < 3 ? I[t + j] : T[t + j - 3];
  for (let t = 0; t < nf * 12; t++) E[t] = len(S[t - (t % 3) + ((t + 1) % 3)] * 3, S[t - (t % 3) + ((t + 2) % 3)] * 3);
  // Lan từ ranh: góc tính từ hai góc kia theo mặt sóng phẳng, không được thì theo cạnh.
  const st = new Int32Array(m + 1);
  const adj = new Int32Array(nf * 12);
  const qu = new Int32Array(m);
  const inq = new Uint8Array(m);
  for (let t = 0; t < nf * 12; t++) st[S[t] + 1]++;
  for (let i = 0; i < m; i++) st[i + 1] += st[i];
  const fill = st.slice();
  for (let t = 0; t < nf * 12; t++) adj[fill[S[t]]++] = t - (t % 3);
  let qh = 0;
  let qn = 0;
  for (let i = 0; i < m; i++)
    if (!D[i]) {
      qu[qn++] = i;
      inq[i] = 1;
    }
  while (qn) {
    const p = qu[qh];
    qh = (qh + 1) % m;
    qn--;
    inq[p] = 0;
    for (let j = st[p]; j < st[p + 1]; j++) {
      const t = adj[j];
      for (let k = 0; k < 3; k++) {
        const k1 = (k + 1) % 3;
        const k2 = (k + 2) % 3;
        const c = S[t + k];
        const a = S[t + k1];
        const b = S[t + k2];
        const da = D[a];
        const db = D[b];
        if (c === p || (da >= D[c] && db >= D[c])) continue;
        const L = E[t + k];
        const ac = E[t + k2];
        const bc = E[t + k1];
        const g = (db - da) / L;
        let dd = Math.min(da + ac, db + bc);
        if (da < XA && db < XA && Math.abs(g) < 1 && L > 0) {
          const cx = (ac * ac + L * L - bc * bc) / (2 * L);
          const cy = Math.sqrt(Math.max(0, ac * ac - cx * cx));
          const h = Math.sqrt(1 - g * g);
          const x = cx - (g * cy) / h;
          if (x >= 0 && x <= L) dd = Math.min(dd, da + g * cx + h * cy);
        }
        if (dd < D[c] - 1e-4) {
          D[c] = dd;
          NB[c] = da <= db ? NB[a] : NB[b];
          if (!inq[c]) {
            qu[(qh + qn++) % m] = c;
            inq[c] = 1;
          }
        }
      }
    }
  }
  const buf = new ArrayBuffer(nf * 84);
  const f32 = new Float32Array(buf);
  const i8 = new Int8Array(buf);
  const u8 = new Uint8Array(buf);
  const area = new Float32Array(n);
  const q = (u: number) => Math.min(255, Math.round(D[u] * 32));
  for (let t = 0; t < nf * 3; t += 3) {
    const a = I[t] * 3;
    const b = I[t + 1] * 3;
    const c = I[t + 2] * 3;
    const p = len(a, b);
    const r = len(b, c);
    const w = len(c, a);
    const h = (p + r + w) / 2;
    const ar = Math.sqrt(Math.max(0, h * (h - p) * (h - r) * (h - w))) / 3;
    area[a / 3] += ar;
    area[b / 3] += ar;
    area[c / 3] += ar;
    for (let k = 0; k < 3; k++) {
      const u = I[t + k];
      const v = src[u];
      const o = (t + k) * 28;
      f32.set(X.subarray(u * 3, u * 3 + 3), o / 4);
      i8.set(NR.subarray(v * 3, v * 3 + 3), o + 12);
      u8.set([q(I[t]), q(I[t + 1]), q(I[t + 2]), A[v], lab[u], NB[u], k, 0, q(T[t]), q(T[t + 1]), q(T[t + 2])], o + 16);
    }
  }
  const grp: Group[] = [];
  for (let g = 0; g < 10; g++) {
    const L: number[] = [];
    for (let u = 0; u < n; u++) if (lab[u] === g) L.push(X[u * 3], X[u * 3 + 1], X[u * 3 + 2], NR[src[u] * 3] / 127, NR[src[u] * 3 + 2] / 127, area[u]);
    const pts = new Float32Array(L);
    let mx = 0;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    let sw = 0;
    for (let k = 0; k < 36; k++) mx = Math.max(mx, seen(pts, Math.cos((k * Math.PI) / 18), Math.sin((k * Math.PI) / 18), 1).s);
    for (let i = 0; i < pts.length; i += 6) {
      cx += pts[i] * pts[i + 5];
      cy += pts[i + 1] * pts[i + 5];
      cz += pts[i + 2] * pts[i + 5];
      sw += pts[i + 5];
    }
    sw = sw || 1;
    grp.push({ pts, max: mx || 1, cx: cx / sw, cy: cy / sw, cz: cz / sw });
  }
  return { nf, buf, y0, y1, rx, grp };
}

/* ---------- Bộ tô ---------- */
const VARY = 'varying vec4 vN,vX;varying vec3 vO,vD,vB,vQ,vR;\n';
const SU_SPAN = (1 / Math.hypot(...SU.map((x, i) => x - GIUA[i]))).toFixed(4);
// vO: màu nhóm, vD: tới màu bên kia; vX = (xa vệt sáng, nửa dải pha: 2,8 cm cạnh sứ, 0,5 giữa hai màu, nhãn).
const VS = `attribute vec3 aP;attribute vec4 aN,aW,aG,aM;
uniform float uM;uniform vec2 uR;uniform vec4 uP;uniform vec3 uC[11];
${VARY}float su(vec3 c){return clamp(1.-length(c-uC[10])*${SU_SPAN},0.,1.);}
void main(){vec3 p=vec3(aP.x*uM,aP.yz),n=vec3(aN.x*uM,aN.yz);float c=uR.x,s=uR.y;
vec3 r=vec3(c*p.x+s*p.z,p.y,c*p.z-s*p.x);vN=vec4(c*n.x+s*n.z,n.y,c*n.z-s*n.x,aW.w);
vO=uC[int(aG.x)];vD=uC[int(aG.y)]-vO;vB=vec3(equal(vec3(aG.z),vec3(0.,1.,2.)));vQ=aW.xyz*7.96875;vR=aM.xyz/32.;
vX=vec4(length(r.xy-vec2(-40.,175.))/200.,mix(.5,2.8,max(su(vO),su(vO+vD))),aG.x,0.);
gl_Position=vec4(r.x*uP.x+uP.z,r.y*uP.y+uP.w,-r.z*.02,1.);}`;
// Sứ mờ (màu × trộn(#8fb3a4, trắng, sáng), vành 0,20, mép tối 12%, bóng 0,08). Màu càng đậm càng thêm tương phản và ánh bóng.
const FS_DRAW = `uniform vec3 uB,uT,uL,uH;
void main(){vec3 b=vB;float e=max(dot(vQ,b*(2.*b-1.))+4.*dot(vR,b*b.yzx),0.);
vec3 alb=vO+vD*(1.-smoothstep(-vX.y,vX.y,e)),n=normalize(vN.xyz);
float kd=clamp((dot(n,uL)+.35)/1.35,0.,1.),occ=1.-.4*(1.-vN.w);
float lit=clamp(.18+.82*(1.-(1.-kd)*(1.-kd))+.08*n.y,0.,1.)*occ*(1.05-.16*vX.x);
vec3 col=alb*mix(uT,vec3(1.),lit);
float fr=pow(1.-clamp(n.z,0.,1.),3.),sd=smoothstep(-.25,.45,dot(normalize(n.xy+vec2(1e-5)),normalize(uL.xy)));
col=col*(1.-.12*fr*(1.-sd))+.20*fr*sd*occ+.08*pow(max(dot(n,uH),0.),6.)*occ;
float dk=pow(max(dot(uB-alb,vec3(.3,.59,.11))-.002,0.)*1.4,2.5)*smoothstep(0.,vX.y,e);
col+=dk*(1.6*max(lit-.85,-.2)*alb+.2*pow(max(dot(n,uH),0.),14.)*occ*vec3(.85,.97,.92));
gl_FragColor=vec4(clamp(col,0.,1.),1.);}`;
// Lượt vẽ mã: đỏ = nhóm + 1 (200 thân, 0 trống), theo nhãn cứng; xanh lá = 1 ở bản −x.
const FS_PICK = `uniform float uS;void main(){gl_FragColor=vec4((vX.z<9.5?floor(vX.z+.5)+1.:200.)/255.,uS,0.,1.);}`;
const CTX: WebGLContextAttributes = { antialias: true, alpha: true, premultipliedAlpha: true, depth: true, stencil: false, preserveDrawingBuffer: false };
const norm = (v: number[]) => {
  const n = Math.hypot(...v);
  return v.map((x) => x / n);
};
const LD = norm([-0.45, 0.7, 0.55]);
const HV = norm([LD[0], LD[1], LD[2] + 1]);
const UNIFORMS = ['uM', 'uR', 'uP', 'uC', 'uB', 'uT', 'uL', 'uH', 'uS'] as const;
type Uniforms = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;
interface Program {
  p: WebGLProgram;
  u: Uniforms;
}
interface GLState {
  draw: Program;
  pick: Program;
  buf: WebGLBuffer | null;
  fbo: WebGLFramebuffer | null;
  tex: WebGLTexture | null;
  rb: WebGLRenderbuffer | null;
  fw: number;
  fh: number;
}

function build(gl: WebGLRenderingContext, M: PreparedMesh): GLState {
  const hp = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
  const head = `precision ${hp && hp.precision ? 'highp' : 'mediump'} float;\n` + VARY;
  const sh = (type: number, source: string) => {
    const s = gl.createShader(type);
    if (!s) throw new Error('không tạo được bộ tô');
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'bộ tô lỗi');
    return s;
  };
  const vs = sh(gl.VERTEX_SHADER, 'precision highp float;\n' + VS);
  const prog = (fs: string): Program => {
    const p = gl.createProgram();
    if (!p) throw new Error('không tạo được chương trình tô');
    gl.attachShader(p, vs);
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, head + fs));
    ['aP', 'aN', 'aW', 'aG', 'aM'].forEach((name, i) => gl.bindAttribLocation(p, i, name));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) ?? 'chương trình tô lỗi');
    const u = {} as Uniforms;
    for (const name of UNIFORMS) u[name] = gl.getUniformLocation(p, name);
    return { p, u };
  };
  const R: GLState = { draw: prog(FS_DRAW), pick: prog(FS_PICK), buf: gl.createBuffer(), fbo: null, tex: null, rb: null, fw: 0, fh: 0 };
  const U = R.draw.u;
  gl.useProgram(R.draw.p);
  gl.uniform3fv(U.uB, SU);
  gl.uniform3fv(U.uT, BONG);
  gl.uniform3fv(U.uL, LD);
  gl.uniform3fv(U.uH, HV);
  gl.bindBuffer(gl.ARRAY_BUFFER, R.buf);
  gl.bufferData(gl.ARRAY_BUFFER, M.buf, gl.STATIC_DRAW);
  for (let i = 0; i < 5; i++) {
    gl.vertexAttribPointer(i, i ? 4 : 3, i === 0 ? gl.FLOAT : i === 1 ? gl.BYTE : gl.UNSIGNED_BYTE, i === 1 || i === 2, 28, i ? 8 + 4 * i : 0);
    gl.enableVertexAttribArray(i);
  }
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0, 0, 0, 0);
  return R;
}

/* Dấu chọn: chấm Đêm 6 pt viền trắng 1,5; vòng 22 pt nét 1,5 Đêm 60%, lót nét trắng mờ cho nền đậm. */
const RING = 2 * Math.PI * 10.25;
const circ = (st: string) => `<circle cx="11" cy="11" r="10.25" fill="none" ${st} stroke-dasharray="${RING} ${RING}" transform="rotate(-90 11 11)"/>`;
const MARK =
  '<svg width="22" height="22" style="position:absolute;left:0;top:0;overflow:visible">' +
  circ('stroke="#fff" stroke-opacity=".5" stroke-width="3.5"') +
  circ('stroke="#17172b" stroke-opacity=".6" stroke-width="1.5"') +
  '</svg><div style="position:absolute;left:8px;top:8px;width:6px;height:6px;border-radius:50%;' +
  'background:#17172b;box-shadow:0 0 0 1.5px #fff,0 1px 3px 1.5px rgb(15 117 83/.25)"></div>';

export interface MountOptions {
  /** Mười giá trị 0,1–1 theo thứ tự MUSCLES. */
  values: readonly number[];
  /** Chỉ số nhóm đang chọn (0–9) hay null. */
  selected: number | null;
  /** Mặt lúc mở khi chưa chọn nhóm nào. */
  side?: Side;
  reducedMotion: boolean;
  /** Xoay một vòng 360° trong 1,6 giây rồi dừng (lần đầu mở màn). */
  intro?: boolean;
  /** Chạm chọn một nhóm. */
  onSelect?: (index: number) => void;
  /** Đang có chuyển động (xoay, đổi màu) hay đã đứng yên. */
  onMotion?: (moving: boolean) => void;
}

export interface FigureHandle {
  setValues(values: readonly number[], o?: { animate?: boolean; stagger?: boolean }): void;
  select(index: number | null, o?: { turn?: boolean }): void;
  turnTo(side: Side): void;
  setReducedMotion(rm: boolean): void;
  side(): Side;
  destroy(): void;
}

interface Spin {
  p0: number;
  p1: number;
  m: number;
  t0: number;
  dur: number;
  k: 'h' | 's' | 'c';
}
interface ColorAnim {
  from: number;
  to: number;
  t0: number;
  delay: number;
  dur: number;
}
interface Drag {
  id: number;
  x: number;
  y: number;
  t: number;
  yaw: number;
  k: number;
  r: DOMRect;
  face: number;
  s: [number, number][];
  moved: boolean;
}

/**
 * Dựng tượng trên `canvas`; dấu chọn vẽ trong `layer` (một lớp phủ trùng gốc tọa độ với canvas, React không vẽ gì vào đó).
 * Trả null khi máy không có WebGL hay lưới hỏng: màn dùng danh sách thay tượng.
 */
export function mountFigure(canvas: HTMLCanvasElement, layer: HTMLElement, M: PreparedMesh, opt: MountOptions): FigureHandle | null {
  let rm = opt.reducedMotion;
  const okIdx = (i: number | null | undefined): number | null => (typeof i === 'number' && Number.isInteger(i) && i >= 0 && i < 10 ? i : null);
  let sel = okIdx(opt.selected);
  // Có vòng lần đầu thì dừng ở mặt có nhóm đang chọn; không thì mở thẳng ở mặt đó.
  const first = sel != null && SIDE[sel] !== 'ca-hai' ? SIDE[sel] : (opt.side ?? 'truoc');
  let yaw = first === 'sau' ? 180 : 0;
  let gl: WebGLRenderingContext | null = null;
  try {
    gl = (canvas.getContext('webgl', CTX) ?? canvas.getContext('experimental-webgl', CTX)) as WebGLRenderingContext | null;
  } catch {
    gl = null;
  }
  if (!gl) return null;
  const g = gl;
  let R: GLState;
  try {
    R = build(g, M);
  } catch (e) {
    console.warn('Orbit: không dựng được tượng', e);
    return null;
  }

  const dv = new Float32Array(10).fill(1);
  const ca: (ColorAnim | null)[] = new Array<ColorAnim | null>(10).fill(null);
  const cols = new Float32Array(33);
  const vc = new Map<number, Float32Array>();
  let W = 0;
  let H = 0;
  let dpr = 0;
  let sc = 1;
  let bot = 0;
  let proj = [0, 0, 0, 0];
  let raf = 0;
  let ya: Spin | null = null;
  let drag: Drag | null = null;
  let dead = false;
  let lost = false;
  let moving = false;
  opt.values.forEach((v, i) => {
    if (i < 10) dv[i] = clampR(v);
  });

  const motion = (on: boolean) => {
    if (on === moving) return;
    moving = on;
    opt.onMotion?.(on);
  };

  const mk = document.createElement('div');
  const mkIn = document.createElement('div');
  mk.setAttribute('aria-hidden', 'true');
  mk.style.cssText = 'position:absolute;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;pointer-events:none;z-index:1';
  mkIn.style.cssText = 'position:absolute;inset:0;opacity:0;visibility:hidden';
  mkIn.innerHTML = MARK;
  mk.appendChild(mkIn);
  layer.appendChild(mk);

  function size(): boolean {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const d = Math.min(window.devicePixelRatio || 1, 3);
    if (w !== W || h !== H || d !== dpr) {
      W = w;
      H = h;
      dpr = d;
      if (!W || !H) return false;
      canvas.width = Math.round(W * d);
      canvas.height = Math.round(H * d);
      // Tượng cao 318/340: đỉnh đầu cách trên 8, gót cách dưới 14.
      bot = (H * 14) / 340;
      sc = Math.min((H * 318) / 340 / (M.y1 - M.y0), (W / 2 - 1) / M.rx);
      proj = [(2 * sc) / W, (2 * sc) / H, 0, 1 - (2 * (H - bot + M.y0 * sc)) / H];
    }
    return W > 0 && H > 0;
  }
  function render(pick: boolean, ang?: number) {
    const P = pick ? R.pick : R.draw;
    const r = ((ang ?? yaw) * Math.PI) / 180;
    g.useProgram(P.p);
    g.uniform2f(P.u.uR, Math.cos(r), Math.sin(r));
    g.uniform4fv(P.u.uP, proj);
    if (!pick) {
      for (let k = 0; k < 11; k++) cols.set(k < 10 ? ramp(dv[k]) : SU, k * 3);
      g.uniform3fv(P.u.uC, cols);
    }
    g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    for (const m of [1, -1]) {
      g.uniform1f(P.u.uM, m);
      if (pick) g.uniform1f(P.u.uS, m < 0 ? 1 : 0);
      g.drawArrays(g.TRIANGLES, 0, M.nf * 3);
    }
  }
  // Khung vẽ mã ngoài màn, 1 điểm ảnh mỗi pt.
  function bindPick(): [number, number] {
    const w = Math.max(1, Math.round(W));
    const h = Math.max(1, Math.round(H));
    if (!R.fbo || R.fw !== w || R.fh !== h) {
      if (R.fbo) {
        g.deleteFramebuffer(R.fbo);
        g.deleteTexture(R.tex);
        g.deleteRenderbuffer(R.rb);
      }
      R.tex = g.createTexture();
      g.bindTexture(g.TEXTURE_2D, R.tex);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, w, h, 0, g.RGBA, g.UNSIGNED_BYTE, null);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST);
      R.rb = g.createRenderbuffer();
      g.bindRenderbuffer(g.RENDERBUFFER, R.rb);
      g.renderbufferStorage(g.RENDERBUFFER, g.DEPTH_COMPONENT16, w, h);
      R.fbo = g.createFramebuffer();
      g.bindFramebuffer(g.FRAMEBUFFER, R.fbo);
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, R.tex, 0);
      g.framebufferRenderbuffer(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.RENDERBUFFER, R.rb);
      R.fw = w;
      R.fh = h;
    }
    g.bindFramebuffer(g.FRAMEBUFFER, R.fbo);
    g.viewport(0, 0, w, h);
    return [w, h];
  }
  function unbind() {
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, canvas.width, canvas.height);
  }
  // Điểm ảnh thấy được (có che khuất) của từng nhóm ở góc k × 10°, nửa độ phân giải; bản −x ở θ = bản +x ở −θ.
  function countAt(k: number): Float32Array {
    let hit = vc.get(k);
    if (!hit) {
      const [fw, fh] = bindPick();
      const w = Math.ceil(fw / 2);
      const h = Math.ceil(fh / 2);
      const px = new Uint8Array(w * h * 4);
      const a = new Float32Array(10);
      const b = new Float32Array(10);
      g.viewport(0, 0, w, h);
      render(true, k * 10);
      g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, px);
      unbind();
      for (let i = 0; i < px.length; i += 4) if (px[i] >= 1 && px[i] <= 10) (px[i + 1] > 127 ? b : a)[px[i] - 1]++;
      vc.set(k, a);
      if (!vc.has((36 - k) % 36)) vc.set((36 - k) % 36, b);
      hit = a;
    }
    return hit;
  }
  function shown(grp: number, m: number) {
    const t = ((((m > 0 ? yaw : -yaw) % 360) + 360) % 360) / 10;
    const k = Math.floor(t) % 36;
    const f = t - Math.floor(t);
    return (countAt(k)[grp] * (1 - f) + countAt((k + 1) % 36)[grp] * f) / Math.max(countAt(0)[grp], countAt(18)[grp], 1);
  }
  // Dấu ở bản lệch phải hơn (gần bộ đọc số), đổi bản khi hai tâm trùng (90°); đặt ở tâm phần quay ra, đậm theo phần còn thấy.
  function place() {
    if (sel == null || !W) {
      mkIn.style.opacity = '0';
      mkIn.style.visibility = 'hidden';
      return;
    }
    const gr = M.grp[sel];
    const r = (yaw * Math.PI) / 180;
    const c = Math.cos(r);
    const s = Math.sin(r);
    const m = c * gr.cx >= 0 ? 1 : -1;
    const p = seen(gr.pts, c, s, m);
    const vis = p.s > 0 ? Math.min(smooth(0.03, 0.16, p.s / gr.max), smooth(0.22, 0.5, shown(sel, m))) : 0;
    const x = canvas.offsetLeft + canvas.clientLeft + W / 2 + (p.s > 0 ? p.x : c * m * gr.cx + s * gr.cz) * sc;
    const y = canvas.offsetTop + canvas.clientTop + H - bot - ((p.s > 0 ? p.y : gr.cy) - M.y0) * sc;
    mk.style.transform = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px)`;
    mkIn.style.opacity = vis.toFixed(3);
    mkIn.style.visibility = vis > 0 ? 'visible' : 'hidden';
  }
  function request() {
    if (!raf && !dead && !lost) {
      motion(true);
      raf = requestAnimationFrame(frame);
    }
  }
  function frame(now: number) {
    raf = 0;
    if (dead || lost) return;
    let busy = false;
    let settled = false;
    if (ya) {
      const t = Math.min(1, (now - ya.t0) / ya.dur);
      // 'h': Hermite giữ vận tốc lúc thả; 's': sin; 'c': lập phương.
      yaw =
        ya.k === 'h'
          ? (2 * t ** 3 - 3 * t * t + 1) * ya.p0 + (t ** 3 - 2 * t * t + t) * ya.m + (3 * t * t - 2 * t ** 3) * ya.p1
          : ya.p0 + (ya.p1 - ya.p0) * (ya.k === 's' ? (1 - Math.cos(Math.PI * t)) / 2 : cubic(t));
      if (t >= 1) {
        yaw = ya.p1;
        settled = true;
      } else busy = true;
    }
    for (let k = 0; k < 10; k++) {
      const a = ca[k];
      if (!a) continue;
      const t = Math.max(0, (now - a.t0 - a.delay) / a.dur);
      if (t >= 1) {
        dv[k] = a.to;
        ca[k] = null;
      } else {
        dv[k] = a.from + (a.to - a.from) * (a.dur > 500 ? cubic(t) : easeOut(t));
        busy = true;
      }
    }
    if (size()) {
      g.viewport(0, 0, canvas.width, canvas.height);
      render(false);
      place();
    }
    if (settled) finish();
    if (busy) request();
    else if (!raf) motion(false);
  }
  function finish() {
    ya = null;
    yaw = ((snap(yaw) % 360) + 360) % 360;
    request();
  }
  function fade() {
    for (const el of [canvas, mk]) el.animate?.([{ opacity: 0.2 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' });
  }
  // Xoay tới `to` trong `dur` ms, v0 độ/ms. Giảm chuyển động: đổi tức thì, mờ dần 150 ms.
  function spin(to: number, dur: number, v0: number, k: Spin['k']) {
    if (rm || Math.abs(to - yaw) < 0.01) {
      if (rm && Math.abs(to - yaw) > 1) fade();
      yaw = to;
      finish();
      return;
    }
    const d = to - yaw;
    let m = v0 * dur;
    if (m * d < 0) m = 0;
    if (Math.abs(m) > 3 * Math.abs(d)) m = 3 * d;
    ya = { p0: yaw, p1: to, m, t0: performance.now(), dur, k };
    request();
  }
  function turnTo(sd: Side) {
    if (dead) return;
    const F = sd === 'sau' ? 180 : 0;
    const cur = ya ? ya.p1 : yaw;
    const to = F + 360 * Math.round((cur - F) / 360);
    if (Math.abs(to - cur) > 0.01) spin(to, 480, 0, 'c');
  }
  function setSel(i: number | null) {
    const n = okIdx(i);
    if (n === sel) return;
    sel = n;
    place();
    if (n != null && !rm) for (const el of mkIn.querySelectorAll('circle')) el.animate?.([{ strokeDashoffset: `${RING}px` }, { strokeDashoffset: '0px' }], { duration: 300, easing: 'cubic-bezier(.3,.6,.2,1)' });
  }
  function select(i: number | null, o?: { turn?: boolean }) {
    if (dead) return;
    setSel(i);
    if (o?.turn !== false && sel != null) {
      const want = SIDE[sel];
      if (want !== 'ca-hai' && want !== sideOf(ya ? ya.p1 : yaw)) turnTo(want);
    }
  }
  function setValues(v: readonly number[], o: { animate?: boolean; stagger?: boolean } = {}) {
    if (dead) return;
    const tg = Array.from({ length: 10 }, (_, i) => clampR(v[i]));
    const now = performance.now();
    if (o.animate === false || rm) {
      tg.forEach((x, i) => {
        dv[i] = x;
        ca[i] = null;
      });
      request();
      return;
    }
    // Lên màu: từ sứ, 900 ms, lệch 60 ms từ trên xuống.
    const order = o.stagger ? [...Array(10).keys()].filter((k) => tg[k] < 0.9).sort((a, b) => M.grp[b].cy - M.grp[a].cy) : [];
    for (let k = 0; k < 10; k++) {
      const r = order.indexOf(k);
      if (r >= 0) {
        dv[k] = 1;
        ca[k] = { from: 1, to: tg[k], t0: now, delay: 60 * r, dur: 900 };
      } else if (Math.abs(tg[k] - dv[k]) > 1e-4) ca[k] = { from: dv[k], to: tg[k], t0: now, delay: 0, dur: 400 };
    }
    request();
  }

  /* ---------- Chạm: kéo ngang xoay (1 pt = 0,9°), chạm chọn, thả về mặt gần nhất ---------- */
  // Trúng cơ thì lấy; không thì nhóm gần nhất trong 28 pt, nhóm thuộc mặt kia tính xa thêm 8 pt.
  function pickAt(px: number, py: number): number | null {
    const [w, h] = bindPick();
    const rr = 28;
    const sd = sideOf(yaw);
    render(true);
    const x0 = Math.max(0, Math.floor(px - rr));
    const x1 = Math.min(w - 1, Math.ceil(px + rr));
    const t0 = Math.max(0, Math.floor(py - rr));
    const t1 = Math.min(h - 1, Math.ceil(py + rr));
    let best: number | null = null;
    let bd = rr;
    if (x1 >= x0 && t1 >= t0) {
      const rw = x1 - x0 + 1;
      const rh = t1 - t0 + 1;
      const out = new Uint8Array(rw * rh * 4);
      g.readPixels(x0, h - 1 - t1, rw, rh, g.RGBA, g.UNSIGNED_BYTE, out);
      const hit = px >= 0 && py >= 0 && px < w && py < h ? out[((t1 - Math.floor(py)) * rw + Math.floor(px) - x0) * 4] : 0;
      if (hit >= 1 && hit <= 10) best = hit - 1;
      else
        for (let j = 0; j < rh; j++)
          for (let i = 0; i < rw; i++) {
            const id = out[(j * rw + i) * 4];
            const grp = id - 1;
            if (id < 1 || id > 10) continue;
            const d = Math.hypot(x0 + i + 0.5 - px, t1 - j + 0.5 - py);
            const e = d + (SIDE[grp] !== 'ca-hai' && SIDE[grp] !== sd ? 8 : 0);
            if (d <= rr && e < bd) {
              bd = e;
              best = grp;
            }
          }
    }
    unbind();
    request();
    return best;
  }
  function down(e: PointerEvent) {
    if (dead || lost || !e.isPrimary || e.button > 0) return;
    const r = canvas.getBoundingClientRect();
    ya = null;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, yaw, k: r.width ? W / r.width : 1, r, face: snap(yaw), s: [[e.timeStamp, e.clientX]], moved: false };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* không sao: kéo ra ngoài canvas thì dừng */
    }
  }
  function move(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = (e.clientX - drag.x) * drag.k;
    if (Math.hypot(dx, (e.clientY - drag.y) * drag.k) >= 8) drag.moved = true;
    drag.s.push([e.timeStamp, e.clientX]);
    while (drag.s.length > 2 && e.timeStamp - drag.s[0][0] > 100) drag.s.shift();
    const ny = drag.moved || Math.abs(dx) > 3 ? drag.yaw + dx * 0.9 : drag.yaw;
    if (ny !== yaw) {
      yaw = ny;
      request();
    }
  }
  function up(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!d.moved && e.timeStamp - d.t < 300 && Math.hypot(e.clientX - d.x, e.clientY - d.y) * d.k < 8) {
      yaw = d.yaw;
      const grp = pickAt((e.clientX - d.r.left) * d.k, (e.clientY - d.r.top) * d.k);
      if (yaw % 180) spin(snap(yaw), 320, 0, 'h');
      // Chọn do màn quyết (select): màn chưa có buổi nào thì không chọn gì.
      if (grp != null) opt.onSelect?.(grp);
      return;
    }
    // Vận tốc 80 ms cuối; ngón đã dừng thì 0.
    const s = d.s.concat([[e.timeStamp, e.clientX]]).filter((x) => x[0] >= e.timeStamp - 80);
    const a = s[0];
    const b = s[s.length - 1];
    release(d, s.length > 1 && b[0] - a[0] > 8 ? ((b[1] - a[1]) * d.k) / (b[0] - a[0]) : 0);
  }
  function cancel(e: PointerEvent) {
    if (drag && e.pointerId === drag.id) {
      const d = drag;
      drag = null;
      release(d, 0);
    }
  }
  // Thả: về mặt gần nhất trong 320 ms; vuốt quá 0,4 pt/ms thì sang mặt kia.
  function release(d: Drag, v: number) {
    const f0 = d.face;
    const dir = Math.sign(v);
    const mv = yaw - f0;
    let to = snap(yaw);
    if (Math.abs(v) > 0.4) {
      const fw = Math.ceil(yaw / 180) * 180;
      const bw = Math.floor(yaw / 180) * 180;
      to = dir === Math.sign(mv) || !mv ? (dir > 0 ? Math.max(f0 + 180, fw) : Math.min(f0 - 180, bw)) : dir > 0 ? fw : bw;
    }
    if (Math.abs(to - yaw) > 0.01 || Math.abs(yaw - d.yaw) > 0.01) spin(to, 320, v * 0.9, 'h');
    else request();
  }
  function key(e: KeyboardEvent) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    spin((ya ? ya.p1 : snap(yaw)) + (e.key === 'ArrowRight' ? 180 : -180), 480, 0, 'c');
  }
  // Mất ngữ cảnh (máy thu hồi bộ nhớ đồ họa): dừng vẽ; preventDefault để trình duyệt trả lại, rồi dựng lại từ lưới đã chuẩn bị.
  function onLost(e: Event) {
    e.preventDefault();
    lost = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    drag = null;
    motion(false);
  }
  function onRestored() {
    try {
      R = build(g, M);
      vc.clear();
      lost = false;
      W = 0;
      request();
    } catch (err) {
      console.warn('Orbit: không dựng lại được tượng', err);
    }
  }
  const ev: [string, EventListener][] = [
    ['pointerdown', down as EventListener],
    ['pointermove', move as EventListener],
    ['pointerup', up as EventListener],
    ['pointercancel', cancel as EventListener],
    ['keydown', key as EventListener],
    ['webglcontextlost', onLost],
    ['webglcontextrestored', onRestored],
  ];
  ev.forEach(([n, f]) => canvas.addEventListener(n, f));
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => request()) : null;
  if (ro) ro.observe(canvas);
  else window.addEventListener('resize', request);

  frame(performance.now()); // vẽ ngay, không chờ khung hình, để không nháy trống
  if (opt.intro && !rm) {
    const end = yaw;
    yaw = end - 360;
    spin(end, 1600, 0, 's');
  }

  return {
    setValues,
    select,
    turnTo,
    setReducedMotion(v: boolean) {
      rm = v;
    },
    side: () => sideOf(yaw),
    destroy() {
      if (dead) return;
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      ev.forEach(([n, f]) => canvas.removeEventListener(n, f));
      if (ro) ro.disconnect();
      else window.removeEventListener('resize', request);
      mk.remove();
      if (!g.isContextLost()) {
        g.deleteProgram(R.draw.p);
        g.deleteProgram(R.pick.p);
        g.deleteBuffer(R.buf);
        if (R.fbo) {
          g.deleteFramebuffer(R.fbo);
          g.deleteTexture(R.tex);
          g.deleteRenderbuffer(R.rb);
        }
      }
    },
  };
}

let prepared: Promise<PreparedMesh> | null = null;

/** Tải và chuẩn bị lưới một lần cho cả phiên; lỗi (mất mạng lần đầu) thì lần mở sau thử lại. */
export function loadMesh(url: string): Promise<PreparedMesh> {
  prepared ??= fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`tải lưới lỗi ${r.status}`);
      return r.json() as Promise<MeshJson>;
    })
    .then((m) => prepareMesh(decodeMesh(m)))
    .catch((e: unknown) => {
      prepared = null;
      throw e;
    });
  return prepared;
}
