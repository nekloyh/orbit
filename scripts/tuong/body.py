"""Tượng cơ thể của tracker Sức khỏe (G1, vòng 2 của trang phác).

GHI CHÚ CỦA DỰ ÁN (D-130). File này sinh ra public/suc-khoe/tuong.json, lưới của tượng ở Tiến bộ. Lưới là của dự án, dựng
hoàn toàn bằng mã dưới đây (hàm khoảng cách, không dùng mô hình 3D hay ảnh của bên thứ ba); ghi ở docs/MODELS.md.
Chép nguyên từ trang phác ngày 16/12/2026; KHÔNG nối vào build, CI hay package.json. Cần Python 3 với numpy, scipy,
scikit-image, fast_simplification (BSD và MIT), cài riêng trong một môi trường ảo, không phải phụ thuộc của app:
    python -m venv .v && .v/bin/pip install numpy scipy scikit-image fast_simplification
    .v/bin/python scripts/tuong/body.py public/suc-khoe/tuong.json
Lưới mới phải giữ định dạng và giới hạn ở docs/PRODUCT.md, mục "Thay tượng" (mười mã nhóm theo MUSCLES, dưới 300 kB).
Dòng "Ảnh soát" bên dưới nói về công cụ soát của trang phác, không chép vào repo.

Thân gốc là hàm khoảng cách (SDF): thân và chi dựng bằng lát cắt dọc trục, giải phẫu nhỏ là các mảng đẩy theo pháp tuyến.
Mười nhóm cơ là vùng trên mặt thân (hàm `labels`), không lát kín thân: giữa các vùng có sứ trần (bụng chỉ là khối cơ bụng,
lưng chỉ ở mặt sau và có eo). Mỗi vùng là một vòm (<= 1,2 cm) cao nhất ở giữa, hạ mềm về 0 ở ranh trong 4,5–5,5 cm: không mép,
không bậc, không rãnh khía. Lưới được làm mịn quanh ranh rồi cắt đúng theo ranh, nên không tam giác nào nằm trên hai vùng và
đỉnh ranh được nhân đôi (cùng vị trí, khác mã). Nhãn đọc ở chân điểm trên thân gốc (`foot`). Ranh hai nhóm ở mặt bên (tay, đùi)
đặt đúng đường viền khi nhìn thẳng trước / sau. Đáy nách tắt độ nổi (khe hẹp, đẩy ra thì gập mặt).

Đơn vị cm, y lên, z ra trước. Chỉ xuất nửa x >= 0 (nửa kia là gương). Cao 178 cm = 7,5 đầu.
Ảnh soát: node kiem.mjs mesh.json . kiem  (kiem-truoc/sau/34.png và tỷ lệ điểm ảnh từng nhóm).

Chạy (môi trường co-the/.v):
    python body.py xem [ra.json]   lưới thô của thân gốc, tô theo vùng (soát hình khối, không giới hạn tam giác)
    python body.py [ra.json]       mesh.json đúng định dạng (a) của KE-HOACH mục 6, in số liệu soát
"""
import numpy as np, json, base64, sys, gzip, time
from skimage.measure import marching_cubes
from scipy.interpolate import CubicSpline
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree
import fast_simplification as fs

G = ['ngực', 'lưng', 'vai', 'tay trước', 'tay sau', 'đùi trước', 'đùi sau', 'mông', 'bắp chân', 'bụng']
V = lambda *a: np.array(a, float)


def unit(a):
    a = np.asarray(a, float); return a / np.linalg.norm(a)


def frame(ax, ref=(0, 0, 1)):
    """Ba trục: y theo `ax`, z gần `ref` nhất."""
    y = unit(ax); x = unit(np.cross(y, unit(ref))); z = np.cross(x, y); return np.stack([x, y, z])


def smin(a, b, k):
    if k <= 0: return np.minimum(a, b)
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k): return -smin(-a, -b, k)


def ell(P, c, r, ax=(0, 1, 0), ref=(0, 0, 1), pw=2.0):
    """Khối bầu dục (pw=2) hoặc siêu bầu dục (pw>2 vuông vai hơn), khoảng cách gần đúng."""
    q = (P - np.asarray(c, float)) @ frame(ax, ref).T; r = np.asarray(r, float)
    if pw == 2:
        k0 = np.sqrt(((q / r) ** 2).sum(-1)); k1 = np.sqrt(((q / (r * r)) ** 2).sum(-1))
        return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
    u = np.abs(q / r); k = (u ** pw).sum(-1) ** (1 / pw)
    g = (u ** (pw - 1)) / r * (np.maximum(k, 1e-6) ** (1 - pw))[..., None]; gn = np.sqrt((g * g).sum(-1))
    return (k - 1) / np.maximum(gn, 1e-3)


def rcone(P, a, b, ra, rb):
    """Nón tròn hai đầu cầu (khoảng cách đúng, theo Inigo Quilez)."""
    a = np.asarray(a, float); b = np.asarray(b, float)
    ba = b - a; l2 = ba @ ba; rr = ra - rb; a2 = l2 - rr * rr; il2 = 1 / l2
    pa = P - a; y = pa @ ba; z = y - l2
    x2v = pa * l2 - y[..., None] * ba; x2 = (x2v * x2v).sum(-1); y2 = y * y * l2; z2 = z * z * l2
    k = np.sign(rr) * rr * rr * x2
    d1 = np.sqrt(x2 + z2) * il2 - rb
    d2 = np.sqrt(x2 + y2) * il2 - ra
    d3 = (np.sqrt(np.maximum(x2 * a2 * il2, 0)) + y * rr) * il2 - ra
    return np.where(np.sign(z) * a2 * z2 > k, d1, np.where(np.sign(y) * a2 * y2 < k, d2, d3))


# ---------------------------------------------------------------- mốc xương
H = 178.0; U = H / 7.5                      # cao, một đầu (23,7 cm)
SJ = V(18.6, 143.2, -1.6)                   # khớp vai (chỏm xương cánh tay)
EL = V(23.9, 113.4, -2.8)                   # khuỷu
WR = V(29.2, 88.8, -0.2)                    # cổ tay
HD = unit((2.0, -18.0, 1.4))                # hướng bàn tay
HJ = V(9.4, 91.0, 0.2)                      # khớp háng
KN = V(11.4, 50.6, 0.4)                     # gối
AN = V(12.6, 8.2, -1.4)                     # cổ chân


def spl(T):
    T = np.asarray(T, float); return T[:, 0], [CubicSpline(T[:, 0], T[:, i], bc_type='natural') for i in range(1, T.shape[1])]


def limb(P, A, B, ref, T, cap=(1.5, 1.5)):
    """Thân hay chi dựng bằng lát cắt dọc trục A→B. Mỗi dòng của bảng: s (cm từ A), bán kính trước, sau, ngoài, trong,
    lệch tâm ngang (ra ngoài +), lệch tâm trước sau, mũ siêu elip. Chi hướng xuống: phía ngoài là x+."""
    s0, S = T; A = np.asarray(A, float); B = np.asarray(B, float)
    a = unit(B - A); f = unit(np.asarray(ref, float) - (np.asarray(ref, float) @ a) * a); l = np.cross(f, a)
    D = P - A; s = D @ a; sc = np.clip(s, s0[0], s0[-1])
    rf, rb, rl, rm, du, dv, p = [g(sc) for g in S]
    u = D @ l - du; v = D @ f - dv
    ru = np.where(u > 0, rl, rm); rv = np.where(v > 0, rf, rb)
    uu = np.abs(u) / ru; vv = np.abs(v) / rv
    k = (uu ** p + vv ** p) ** (1 / p)
    gu = uu ** (p - 1) / ru; gv = vv ** (p - 1) / rv
    gn = np.sqrt(gu * gu + gv * gv) * np.maximum(k, 1e-6) ** (1 - p)
    d = (k - 1) / np.maximum(gn, 1e-3)
    d = smax(d, s0[0] - s, cap[0]); d = smax(d, s - s0[-1], cap[1])
    return d


def sstep(t): t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)


def bump(P, c, r, ax, ref, A, w=(.5, .5), p=2.5, zr=3.0, dome=.15, rdown=None):
    """Đẩy mặt ra theo pháp tuyến: một mảng cao A (cm) hình siêu elip bán kính r trên mặt phẳng vuông góc `ref`.
    w = (độ mềm mép trên, mép dưới) theo tỷ lệ bán kính. Chỉ tác dụng ở phía `ref` của tâm c."""
    q = (P - np.asarray(c, float)) @ frame(ax, ref).T
    ry = r[1] if rdown is None else np.where(q[..., 1] > 0, r[1], rdown)
    rho = ((np.abs(q[..., 0]) / r[0]) ** p + (np.abs(q[..., 1]) / ry) ** p) ** (1 / p)
    t = q[..., 1] / (np.sqrt(q[..., 0] ** 2 + q[..., 1] ** 2) + 1e-6)
    ww = w[1] + (w[0] - w[1]) * sstep((t + 1) / 2)
    e = sstep((1 - rho) / ww) * (1 - dome + dome * np.clip(1 - rho * rho, 0, 1))
    return A * e * sstep((q[..., 2] + zr) / (2 * zr))


def mbump(P, *a, **k):
    """Mảng đối xứng hai bên: lấy lớn nhất của bên này và bên gương (không cộng dồn ở đường giữa)."""
    Q = P.copy(); Q[..., 0] = -Q[..., 0]; return np.maximum(bump(P, *a, **k), bump(Q, *a, **k))


# Thân: lát cắt theo y, đối xứng trái phải.
#            s=y   trước  sau   ngoài trong  du   dv     p
T_TORSO = spl([
    [79.0,  6.0,  7.0,  9.0,  9.0,  0, 0.0, 2.2],
    [84.0,  7.4,  9.4,  16.2, 16.2, 0, -0.6, 2.3],
    [88.5,  8.2, 10.2,  19.65, 19.65, 0, -0.8, 2.4],
    [93.0,  8.7, 10.0,  20.05, 20.05, 0, -0.7, 2.4],
    [98.0,  8.9,  9.0,  17.6, 17.6, 0, -0.3, 2.3],
    [104.5, 9.1,  8.2,  13.8, 13.8, 0, 0.2, 2.25],
    [112.0, 9.4,  8.5,  13.7, 13.7, 0, 0.1, 2.3],
    [119.0, 9.8,  9.2,  15.2, 15.2, 0, -0.3, 2.4],
    [126.0, 10.1, 10.0, 16.6, 16.6, 0, -0.7, 2.5],
    [133.0, 9.9,  10.6, 17.2, 17.2, 0, -1.1, 2.55],
    [139.5, 8.8,  10.5, 16.5, 16.5, 0, -1.5, 2.6],
    [145.0, 7.2,  9.0,  14.0, 14.0, 0, -1.7, 2.5],
    [150.0, 5.8,  7.0,  10.4, 10.4, 0, -1.7, 2.2],
    [155.0, 4.9,  5.7,  6.6,  6.6,  0, -1.2, 2.0],
])


def bent(A, J, B, T):
    """Bảng lát cắt cho một chi thẳng A→B có khớp J ở giữa: cộng độ lệch của khớp vào cột lệch tâm (đường gấp khúc làm mềm)."""
    A, J, B = [np.asarray(x, float) for x in (A, J, B)]
    a = unit(B - A); f = unit(np.array([0, 0, 1.]) - a[2] * a); l = np.cross(f, a)
    sj = (J - A) @ a; L = (B - A) @ a; off = J - A - sj * a; ou, ov = off @ l, off @ f
    T = np.array(T, float); s = T[:, 0]
    tent = np.where(s <= sj, np.clip(s / sj, 0, None), np.clip((L - s) / (L - sj), 0, None))
    T[:, 5] += ou * tent; T[:, 6] += ov * tent
    return spl(T), sj


#  s từ vai     trước  sau   ngoài trong  du    dv    p
T_ARM, S_EL = bent(SJ, EL, WR, [
    [-2.0, 4.8,  5.0,  4.4,  4.4,  0,    0,    2.1],
    [3.0,  5.1,  5.6,  4.4,  4.5,  0,    0,    2.1],
    [8.0,  5.3,  5.9,  4.4,  4.6,  0,    0,    2.1],
    [13.0, 5.6,  5.6,  4.6,  4.6,  0,    0,    2.1],
    [18.0, 5.3,  5.1,  4.4,  4.4,  0,    0,    2.1],
    [23.0, 4.6,  4.5,  4.2,  4.1,  0,    0,    2.1],
    [27.0, 4.1,  4.0,  4.1,  3.9,  0,    0,    2.1],
    [30.4, 4.0,  3.9,  4.0,  3.8,  0,    0,    2.1],
    [34.0,  5.17,  4.62,  5.50,  4.84,  .3,   0,    2.1],
    [38.0,  5.06,  4.51,  5.28,  4.62,  .3,   0,    2.1],
    [43.0,  4.18,  3.85,  4.40,  3.96,  .1,   0,    2.1],
    [48.0,  3.46,  3.15,  3.36,  3.15,  0,    0,    2.1],
    [52.5, 3.1,  2.8,  2.7,  2.6,  0,    0,    2.15],
    [56.5, 3.1,  2.8,  2.7,  2.6,  0,    0,    2.15],
])
#  s từ háng    trước  sau   ngoài trong  du    dv    p
T_LEG, S_KN = bent(HJ, KN, AN, [
    [-8.0, 5.0,  6.0,  5.0,  5.4,  -1.2, 0,    2.2],
    [-2.0, 6.4,  7.6,  6.6,  7.4,  -1.3, 0,    2.2],
    [3.0,  7.2,  8.4,  7.4,  8.4,  -1.3, 0,    2.2],
    [8.0,  7.6,  8.2,  7.9,  8.4,  -1.1, 0,    2.2],
    [14.0, 7.7,  7.7,  8.0,  7.5,  -0.7, 0,    2.2],
    [20.0, 7.4,  7.0,  7.6,  6.6,  -0.4, 0,    2.2],
    [26.0, 6.8,  6.2,  6.8,  6.0,  0.0,  0,    2.2],
    [31.0, 6.0,  5.4,  5.8,  5.9,  0.1,  0,    2.2],
    [35.0, 5.3,  4.8,  5.1,  5.7,  0.1,  0,    2.2],
    [38.5, 4.8,  4.6,  4.8,  5.1,  0.0,  0,    2.2],
    [41.0, 4.6,  4.6,  4.7,  4.6,  0.0,  0,    2.2],
    [44.5,  4.62,  6.09,  5.15,  4.94,  0,    -.4,  2.2],
    [49.5,  4.62,  7.59,  6.05,  5.61,  0,    -.8,  2.2],
    [54.5,  4.40,  7.81,  5.72,  6.38,  0,    -.9,  2.2],
    [59.5,  4.07,  6.93,  4.95,  5.83,  0,    -.8,  2.2],
    [65.5,  3.46,  5.25,  3.99,  4.41,  0,    -.6,  2.2],
    [71.5, 2.9,  3.8,  3.1,  3.3,  0,    -.4,  2.2],
    [76.5, 2.6,  3.2,  2.7,  2.8,  0,    -.3,  2.2],
    [80.5, 2.6,  3.1,  2.7,  2.8,  0,    -.3,  2.2],
    [84.0, 2.7,  3.1,  2.9,  3.0,  0,    -.2,  2.2],
])


def parts(P):
    """Các khối của thân gốc, mỗi phần trả về khoảng cách (chưa nối giữa các phần)."""
    X = P.copy(); X[..., 0] = np.abs(X[..., 0])
    ua = unit(EL - SJ); fa = unit(WR - EL)

    # ---- đầu, cổ: khối trứng yên lặng, cổ hơi đổ ra trước
    head = smin(ell(X, (0, 167.4, -0.6), (7.9, 10.3, 9.6)), ell(X, (0, 160.3, 1.8), (6.5, 6.4, 6.8)), 3.5)
    neck = rcone(X, (0, 146.0, -2.2), (0, 160.0, 0.2), 6.6, 5.8)
    hn = smin(neck, head, 2.0)

    # ---- thân
    t = limb(X, (0, 0, 0), (0, 155, 0), (0, 0, 1), T_TORSO, cap=(2.0, 2.0))
    # cơ thang trên: khối dốc từ cổ ra mỏm vai
    t = smin(t, rcone(X, (3.4, 151.0, -4.6), (16.6, 147.0, -2.6), 5.0, 3.2), 5.0)
    # mảng đẩy theo pháp tuyến (vòm mềm, không mép): ngực có mép dưới rõ, lưng trên, xô, mông có nếp dưới
    t = t - mbump(X, (8.4, 133.0, 4.0), (9.4, 12.0), (-.12, .99, 0), (.36, .05, .93), 1.5, w=(1.0, .28), p=2.6, zr=2.5, dome=.25, rdown=6.4)
    t = t - mbump(X, (8.4, 136.0, -6.0), (8.0, 9.5), (.12, 1, 0), (.25, .1, -.96), 1.0, w=(1, .9), zr=2.5, dome=.3)
    t = t - bump(X, (12.8, 123.5, -3.0), (5.0, 13.5), (.28, 1, 0), (.62, 0, -.78), 1.4, w=(1, 1), zr=2.5, dome=.5)
    t = t - bump(X, (0, 135.0, -5.0), (5.5, 13.0), (0, 1, 0), (0, 0, -1), .6, w=(1, 1), p=1.6, zr=2.5, dome=.5)
    t = t - bump(X, (0, 110.0, 5.0), (9.0, 15.0), (0, 1, 0), (0, 0, 1), .5, w=(1, 1), p=2.4, zr=2.5, dome=.5)
    t = t - mbump(X, (8.0, 89.5, -5.0), (8.4, 9.6), (0, 1, 0), (.22, -.12, -.97), 1.8, w=(1.0, .4), p=2.3, zr=2.5, dome=.6, rdown=7.6)
    # đường giữa lưng (rãnh sống) và khe mông
    xm = np.exp(-(X[..., 0] / 1.5) ** 2); back = sstep((-X[..., 2] - 3) / 3)
    t = t + .55 * xm * back * sstep((X[..., 1] - 96) / 6) * sstep((150 - X[..., 1]) / 6)
    t = t + 1.6 * np.exp(-(X[..., 0] / 1.1) ** 2) * back * sstep((X[..., 1] - 79) / 4) * sstep((97 - X[..., 1]) / 5)

    # ---- vai (cơ delta): chỏm tròn trên chỏm xương, thon xuống chỗ bám
    delt = smin(ell(X, SJ + V(-.5, -.6, 0), (4.8, 5.6, 5.9)),
                rcone(X, SJ + ua * 4.5 + V(1.2, 0, 0), SJ + ua * 15.0 + V(.8, 0, -.2), 4.9, 2.6), 3.5)

    # ---- tay
    arm = limb(X, SJ, WR, (0, 0, 1), T_ARM, cap=(1.5, 1.0))
    # bàn tay là một khối găng: lòng và ngón liền một khối, cong nhẹ vào trong, ngón cái áp sát
    hd2 = unit(HD + V(-.12, 0, 0))
    hand = ell(X, WR + HD * 4.9 + V(-.1, 0, .2), (2.0, 5.2, 4.0), HD, (1, 0, 0), pw=2.3)
    hand = smin(hand, ell(X, WR + HD * 8.9 + hd2 * 2.8 + V(-.3, 0, .1), (1.6, 4.6, 3.6), hd2, (1, 0, 0), pw=2.2), 2.5)
    hand = smin(hand, ell(X, WR + HD * 4.7 + V(-.6, 0, 2.4), (1.6, 3.5, 1.8), unit(HD + V(-.1, 0, .25)), (1, 0, 0)), 2.5)

    # ---- chân
    lg = limb(X, HJ, AN, (0, 0, 1), T_LEG, cap=(2.5, 1.0))
    # khối cơ trên chân: giọt nước trong gối, cơ rộng ngoài, cơ thẳng đùi, hai đầu đùi sau, hai đầu bắp chân (đầu trong thấp hơn)
    U = (0, 1, 0)
    lg = lg - bump(X, (10.0, 57.5, .4), (3.0, 5.5), U, unit((-.75, 0, .66)), .75, w=(.9, .7), zr=2.5, dome=.5, rdown=4.0)
    lg = lg - bump(X, (11.6, 69.0, .4), (3.2, 12.0), U, (1, 0, 0), .5, w=(1, 1), zr=2.5, dome=.5)   # đúng phía ngoài: không xê dịch đường viền
    lg = lg - bump(X, (10.2, 73.0, .4), (2.6, 13.0), U, (0, 0, 1), .4, w=(1, 1), zr=2.5, dome=.5)
    lg = lg - bump(X, (11.8, 72.0, .2), (2.4, 12.0), U, unit((.45, 0, -1)), .45, w=(1, 1), zr=2.5, dome=.5)
    lg = lg - bump(X, (9.4, 72.0, .2), (2.4, 12.0), U, unit((-.45, 0, -1)), .45, w=(1, 1), zr=2.5, dome=.5)
    lg = lg - bump(X, (11.7, 40.5, -.3), (2.8, 7.0), U, unit((-.55, 0, -1)), .6, w=(1, 1), zr=2.5, dome=.5, rdown=5.5)
    lg = lg - bump(X, (11.7, 43.0, -.3), (2.4, 6.0), U, unit((.6, 0, -1)), .5, w=(1, 1), zr=2.5, dome=.5)
    knee = ell(X, KN + V(.2, .8, 3.0), (2.2, 2.6, 1.3))
    lg = smin(lg, smin(ell(X, AN + V(-1.8, .6, 0), (1.6, 1.7, 1.6)), ell(X, AN + V(2.0, -.4, -.3), (1.5, 1.6, 1.5)), 1), 1.5)
    # bàn chân: một khối gọn, mũi hơi chếch ra ngoài
    foot = ell(X, AN + V(0, -4.4, -2.2), (3.3, 3.8, 3.6))
    foot = smin(foot, ell(X, AN + V(.7, -4.0, 4.8), (3.9, 3.9, 6.8), (0, 1, 0), unit((.12, 0, 1)), pw=2.3), 3.0)
    foot = smin(foot, ell(X, AN + V(1.5, -5.0, 11.4), (4.3, 3.2, 4.2)), 3.0)
    foot = smax(foot, -X[..., 1] + 0.0, .8)
    leg = smin(lg, knee, 2.4)
    leg = smin(leg, foot, 2.5)
    return dict(hn=hn, t=t, delt=delt, arm=arm, hand=hand, leg=leg)


def combine(p):
    d = smin(p['t'], p['hn'], 3.5)
    arm = smin(p['arm'], p['hand'], 2.0)
    arm = smin(arm, p['delt'], 3.0)
    d = smin(d, p['delt'], 3.0)
    d = smin(d, arm, 2.0)
    d = smin(d, p['leg'], 4.0)
    return d


def base(P): return combine(parts(P))




# ---------------------------------------------------------------- vùng cơ
def limbcoord(X, A, B, T):
    """Toạ độ trên chi: s dọc trục (cm), góc phi quanh trục (độ: 0 trước, 90 ngoài, ±180 sau, -90 trong)."""
    s0, S = T; A = np.asarray(A, float); B = np.asarray(B, float)
    a = unit(B - A); f = unit(np.array([0, 0, 1.]) - a[2] * a); l = np.cross(f, a)
    D = X - A; s = D @ a; sc = np.clip(s, s0[0], s0[-1])
    u = D @ l - S[4](sc); v = D @ f - S[5](sc)
    return s, np.degrees(np.arctan2(u, v))


def torso_theta(X):
    """Góc quanh trục thân (độ): 0 giữa ngực, 90 sườn, 180 giữa lưng."""
    zc = T_TORSO[1][5](np.clip(X[..., 1], T_TORSO[0][0], T_TORSO[0][-1]))
    return np.degrees(np.arctan2(X[..., 0], X[..., 2] - zc))


# các đường ranh trên thân, theo x (cm từ đường giữa)
def y_pec(x): return 127.3 - 1.2 * sstep(x / 8) + 9.5 * sstep((x - 10) / 7)   # mép dưới cơ ngực, dâng về nách
def y_clav(x): return 145.6 + 2.4 * sstep((x - 2) / 13)                       # mép trên cơ ngực (dưới xương đòn)
def y_ing(x): return 85.0 + .95 * x                                            # nếp bẹn
def y_crest(x): return 96.0 + 7.5 * sstep(x / 12)                             # mép trên cơ mông (mào chậu)
def y_fold(x): return 81.5 + .55 * np.maximum(x - 4, 0)                       # nếp dưới mông
CLAV = 0.0                                                                     # bề rộng dải xương đòn (thân)


def labels(P, p=None):
    """Mã nhóm (0–9 theo G, 255 = thân) tại từng điểm."""
    X = P.copy(); X[..., 0] = np.abs(X[..., 0]); x, y = X[..., 0], X[..., 1]
    if p is None: p = parts(P)
    D = np.stack([p['hn'] + .6, p['t'], p['delt'] - .3, np.minimum(p['arm'], p['hand']), p['leg']])
    part = D.argmin(0)
    lab = np.full(len(X), 255, np.int32)
    # tay: vai chụp xuống thành chữ V ở mặt ngoài, nhị đầu trước, tam đầu sau, dưới khuỷu là thân
    s, ph = limbcoord(X, SJ, WR, T_ARM); r = np.radians(ph)
    sd = 3 + 12 * np.maximum(np.cos(r - np.pi / 2), 0) ** 1.3
    arm = part == 3
    cb = np.cos(r); bic = cb > 0                              # ranh ở đúng đường viền khi nhìn thẳng: không lộ dải mỏng
    send = np.where(bic, S_EL - 2.0 - 4.0 * (1 - cb), S_EL - 1.0 - 4.0 * (1 + cb))   # đầu dưới: nhị đầu nhọn, tam đầu tròn
    upper = s < send
    lab[arm & upper & bic] = 3; lab[arm & upper & ~bic] = 4
    lab[(part == 2) | ((part == 3) & (s < sd))] = 2
    # thân
    th = torso_theta(X)
    tor = part == 1
    glute = (th > 91 + 9 * sstep((100 - y) / 12)) & (y < y_crest(x)) & (y > y_fold(x))
    # bụng: chỉ khối cơ thẳng bụng, y 100–125, nửa rộng 6 (dưới) đến 8 (trên), góc lượn tròn; sườn và bụng dưới là thân
    hwa = 6 + 2 * np.clip((y - 100) / 25, 0, 1)
    absb = (x / hwa) ** 2.5 + (np.maximum(108 - y, 0) / 8) ** 2.5 + (np.maximum(y - 122, 0) / 3) ** 2.5 < 1
    lab[tor & (th < 60) & absb] = 9
    # lưng: chỉ mặt sau, đỉnh dưới y 149, có eo: hẹp dần xuống mép dưới y 108 (giữa), cách mông bằng một dải sứ
    thb = 105 + 15 * sstep((y - 138) / 10)                   # sườn và đỉnh vai lùi về sau: nhìn thẳng từ trước không thấy
    hwb = 6 + 13 * sstep((y - 108) / 18)
    waist = (x / hwb) ** 3 + (np.maximum(113 - y, 0) / 5) ** 3 < 1
    lab[tor & (th > thb) & (y < 149 - 6 * sstep((x - 4) / 14)) & waist] = 1   # mép trên theo dốc vai, không cắt ngang
    lab[tor & (th < 80) & (y > y_pec(x)) & (y < y_clav(x))] = 0
    lab[tor & glute] = 7
    # chân: đùi trước có mép trong chéo theo cơ may, đùi sau, bắp chân
    s, ph = limbcoord(X, HJ, AN, T_LEG); r = np.radians(ph)
    leg = part == 4
    phm = 25 - 100 * sstep((s + 2) / 40)                    # mép trong đùi trước dừng ở đường viền khi nhìn từ sau
    qend = S_KN - 4.5 - 2.5 * np.sin(r)                      # đầu dưới đùi trước: trong thấp (giọt nước), ngoài cao
    hip = tor & (((th < 95) & (y < y_ing(x))) | ((th >= 95) & (y <= y_fold(x))))   # dưới nếp bẹn, nếp mông: theo đùi
    lab[(leg | hip) & (ph > phm) & (ph < 91) & (s < qend)] = 5
    hend = S_KN - 6.0 + 4.0 * (1 - np.abs(np.cos(r)))        # đùi sau tách hai gân quanh hõm khoeo
    lab[(leg | hip) & ((ph >= 91) | (ph < -150)) & (s < hend)] = 6
    stop = S_KN + 3.5 - 4.0 * (1 - np.abs(np.cos(r))); sbot = 72 - 6 * np.abs(np.sin(r))
    lab[leg & (s > stop) & (s < sbot) & ((ph > 92) | (ph < -55))] = 8   # đầu trong bắp chân lộ ra phía trước một dải
    lab[leg & glute] = 7
    return lab


# ---------------------------------------------------------------- mảng nổi và rãnh
H_P = np.array([.9, .9, .9, .8, .8, .9, .9, .9, .85, .7])            # đỉnh vòm của từng nhóm (cm), trần 1,2
R_P = np.array([5.0, 5.5, 5.0, 4.5, 4.5, 5.5, 5.5, 5.5, 5.0, 5.0])     # vòm hạ mềm về 0 ở ranh trong khoảng này (>= 3 cm)
DMAX = 6.0                                                             # khoảng đo tới ranh, lớn hơn mọi R_P
RIB = np.arange(-1.8, 1.81, .12)                                 # dải dựng vuông góc với mặt để đo khoảng cách ngang tới ranh


class Relief:
    """Khoảng cách tới ranh giữa hai nhóm (gg) và giữa nhóm với thân (gb), đo ngang trên mặt thân gốc."""

    def __init__(self, pts_gg, n_gg, pts_gb, n_gb):
        def ribbon(p, n):
            R = (p[:, None, :] + n[:, None, :] * RIB[None, :, None]).reshape(-1, 3)
            M = R[R[:, 0] < DMAX + 1].copy(); M[:, 0] = -M[:, 0]        # bản gương ở gần đường giữa
            return cKDTree(np.concatenate([R, M]))
        self.gg = ribbon(pts_gg, n_gg); self.gb = ribbon(pts_gb, n_gb)

    def dist(self, P):
        e1, _ = self.gg.query(P, distance_upper_bound=DMAX, workers=-1)
        e2, _ = self.gb.query(P, distance_upper_bound=DMAX, workers=-1)
        return np.minimum(e1, DMAX), np.minimum(e2, DMAX)


def minor(P):
    """Rãnh phụ trong một nhóm (mỗi nhóm tối đa một lần chia): ngực hai bên, bụng ba hàng nông. Rãnh sống lưng ở thân gốc."""
    X = np.abs(P[..., 0]); y = P[..., 1]; z = P[..., 2]
    fr = sstep((z - 2) / 3)
    mid = (.30 * sstep((y - 127) / 3) + .16 * (1 - sstep((y - 127) / 3))) * sstep((y - 104) / 5) * sstep((146 - y) / 2)
    g = mid * np.exp(-(X / .5) ** 2)
    rows = 0
    for yr in (118.2, 111.2):
        yc = yr + .012 * X * X
        rows = rows + np.exp(-((y - yc) / .42) ** 2)
    g = g + .22 * rows * sstep((6.4 - X) / 1.5) * sstep((X - .3) / .6 + .5)
    return g * fr


def foot(P, d=None, e=.05):
    """Chân của P trên mặt thân gốc (một bước Newton theo pháp tuyến). Nhãn đọc ở chân nên không đổi dọc pháp tuyến:
    ranh nhãn trên mặt cuối nằm đúng trên dải ranh (dải cũng dựng dọc pháp tuyến), độ nổi D liền mạch ở mọi ranh."""
    if d is None: d = base(P)
    g = np.stack([(base(P + np.eye(3)[k] * e) - d) / e for k in range(3)], -1)
    return P - (d / np.maximum((g * g).sum(-1), 1e-6))[:, None] * g


def labels_foot(P):
    return labels(foot(P))


def final_from(P, rel):
    p = parts(P); d = combine(p); lab = labels(foot(P, d))
    e1, e2 = rel.dist(P)
    g = np.where(lab < 255, lab, 0)
    D = np.where(lab < 255, H_P[g] * sstep(np.minimum(e1, e2) / R_P[g]), 0.0)   # 0 và phẳng ở ranh, đỉnh ở giữa vùng
    # đáy nách là khe lõm hẹp: đẩy hai mặt ra theo pháp tuyến ở đó thì mặt gập vào nhau, nên tắt độ nổi quanh đáy nách
    q = P.copy(); q[:, 0] = np.abs(q[:, 0])
    D = D * sstep((np.linalg.norm(q - V(17.0, 123.0, -3.0), axis=1) - 1.0) / 3.5)
    return d - D + minor(P)


# ---------------------------------------------------------------- lưới
def evaluate(f, P, chunk=400_000):
    out = np.empty(len(P), np.float32)
    for i in range(0, len(P), chunk): out[i:i + chunk] = f(P[i:i + chunk])
    return out


LO = V(-1.0, -0.6, -17.0); HI = V(41.0, 179.4, 22.0)


def axes(vox): return [np.arange(l, h + 1e-9, vox) for l, h in zip(LO, HI)]


def grid_sdf(f, vox):
    ax = axes(vox)
    F = np.empty([len(a) for a in ax], np.float32)
    for i in range(0, len(ax[1]), 16):
        P = np.stack(np.meshgrid(ax[0], ax[1][i:i + 16], ax[2], indexing='ij'), -1)
        F[:, i:i + 16] = evaluate(f, P.reshape(-1, 3)).reshape(P.shape[:-1])
    return F


def band_sdf(f, coarse, vox, k=4, band=2.4):
    """Lưới mịn: chỉ tính `f` trong dải gần mặt (theo lưới thô của thân gốc), ngoài dải lấy giá trị thô (đủ dấu)."""
    ax = axes(vox); n = [len(a) for a in ax]
    Fc = grid_sdf(coarse, vox * k)
    F = np.empty(n, np.float32); todo = []
    for j in range(0, n[1], 32):
        jj = np.arange(j, min(j + 32, n[1]))
        I, J, K = np.meshgrid(np.arange(n[0]), jj, np.arange(n[2]), indexing='ij')
        c = map_coordinates(Fc, [I.ravel() / k, J.ravel() / k, K.ravel() / k], order=1, mode='nearest').reshape(I.shape)
        F[:, jj] = c
        m = np.abs(c) < band
        todo.append(np.stack([I[m], J[m], K[m]], 1))
    idx = np.concatenate(todo); P = np.stack([ax[i][idx[:, i]] for i in range(3)], 1)
    print('  dải gần mặt:', len(P), 'điểm', flush=True)
    F[idx[:, 0], idx[:, 1], idx[:, 2]] = evaluate(f, P)
    return F


def grad(f, Q, e=.05):
    return np.stack([evaluate(f, Q + np.eye(3)[i] * e) - evaluate(f, Q - np.eye(3)[i] * e) for i in range(3)], -1) / (2 * e)


def project(f, Q, it=4, fixx=None):
    for _ in range(it):
        d = evaluate(f, Q); g = grad(f, Q); gn = np.linalg.norm(g, axis=1)
        if fixx is not None: g[fixx, 0] = 0
        Q = Q - g / np.maximum(gn, 1e-6)[:, None] * np.clip(d / np.maximum(gn, .3), -.6, .6)[:, None]
    return Q


def bake_ao(f, Q, n, scales=((.35, .34), (.8, .26), (2.0, .22), (4.5, .22))):
    """Che khuất từ hàm khoảng cách: thang nhỏ bắt rãnh, thang lớn bắt nách, háng, giữa hai chân. 1 = sáng."""
    ao = np.zeros(len(Q))
    for h, w in scales:
        ao += w * np.clip(1 - evaluate(f, Q + n * h) / h, 0, 1)
    return np.clip(1 - ao, 0, 1)


def mc(F, vox):
    v, f, _, _ = marching_cubes(F, 0, spacing=(vox,) * 3)
    return (v + LO).astype(np.float64), f.astype(np.int64)


def edges_of(F):
    E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); return np.sort(E, 1)


def slice_x0(Q, F):
    """Cắt lưới theo mặt x = 0, giữ nửa x >= 0; đỉnh mới nằm đúng trên x = 0."""
    s = Q[:, 0]; pos = s >= 0
    cnt = pos[F].sum(1)
    keep = F[cnt == 3]; cross = F[(cnt == 1) | (cnt == 2)]
    newv = {}; Qn = list(Q)
    def mid(i, j):
        key = (min(i, j), max(i, j))
        if key not in newv:
            t = s[i] / (s[i] - s[j]); p = Q[i] + (Q[j] - Q[i]) * t; p[0] = 0.0
            newv[key] = len(Qn); Qn.append(p)
        return newv[key]
    out = [keep]
    for tri in cross:
        ps = pos[tri]
        # xoay để đỉnh "lẻ" đứng đầu, giữ chiều quay
        for r in range(3):
            a, b, c = np.roll(tri, -r); pa, pb, pc = pos[a], pos[b], pos[c]
            if pb == pc and pa != pb: break
        m1, m2 = mid(a, b), mid(a, c)
        if pa: out.append(np.array([[a, m1, m2]]))
        else: out.append(np.array([[m1, b, c], [m1, c, m2]]))
    F2 = np.concatenate(out); Q2 = np.array(Qn)
    used = np.unique(F2); re = np.full(len(Q2), -1); re[used] = np.arange(len(used))
    return Q2[used], re[F2]


def bisect_edges(Q, E, lab, labfn, it=9, clamp=0.0):
    A, B = Q[E[:, 0]], Q[E[:, 1]]; la = lab[E[:, 0]]
    lo = np.zeros(len(E)); hi = np.ones(len(E))
    for _ in range(it):
        m = (lo + hi) / 2; same = labfn(A + (B - A) * m[:, None]) == la
        lo = np.where(same, m, lo); hi = np.where(same, hi, m)
    return A + (B - A) * np.clip((lo + hi) / 2, clamp, 1 - clamp)[:, None]


def cut_labels(Q, F, labfn, projfn):
    """Cắt từng tam giác theo ranh nhóm (điểm ranh trên cạnh tìm bằng chia đôi), rồi tách đỉnh ở ranh:
    mỗi tam giác thuộc đúng một nhóm, màu đổi đúng tại đáy rãnh."""
    lab = labfn(Q); l = lab[F]
    mixed = ~((l[:, 0] == l[:, 1]) & (l[:, 1] == l[:, 2]))
    E = np.unique(edges_of(F[mixed]), axis=0); E = E[lab[E[:, 0]] != lab[E[:, 1]]]
    X = bisect_edges(Q, E, lab, labfn, clamp=.04)       # không sát đỉnh cũ: tránh tam giác mỏng lật
    emap = {(int(e[0]), int(e[1])): len(Q) + i for i, e in enumerate(E)}
    Qn = list(np.concatenate([Q, X]))
    ep = lambda i, j: emap[(min(i, j), max(i, j))]
    out = [F[~mixed]]; flab = [l[~mixed, 0]]; o2 = []; f2 = []
    for tri in F[mixed]:
        lt = lab[tri]
        if lt[0] != lt[1] and lt[1] != lt[2] and lt[0] != lt[2]:
            a, b, c = tri; mab, mbc, mca = ep(a, b), ep(b, c), ep(c, a)
            ci = len(Qn); Qn.append((Qn[mab] + Qn[mbc] + Qn[mca]) / 3)
            for t_, lb in (((a, mab, ci), lt[0]), ((a, ci, mca), lt[0]), ((b, mbc, ci), lt[1]), ((b, ci, mab), lt[1]),
                           ((c, mca, ci), lt[2]), ((c, ci, mbc), lt[2])):
                o2.append(t_); f2.append(lb)
            continue
        for r in range(3):
            a, b, c = np.roll(tri, -r)
            if lab[b] == lab[c] and lab[a] != lab[b]: break
        m1, m2 = ep(a, b), ep(a, c)
        o2 += [(a, m1, m2), (m1, b, c), (m1, c, m2)]; f2 += [lab[a], lab[b], lab[b]]
    Qn = np.array(Qn); F2 = np.concatenate(out + [np.array(o2, np.int64)]); flab = np.concatenate(flab + [np.array(f2)])
    Qn[len(Q):] = projfn(Qn[len(Q):])
    # tách đỉnh: mỗi cặp (đỉnh, nhóm) là một đỉnh riêng
    key = F2 * 256 + flab[:, None]
    uk, inv = np.unique(key.ravel(), return_inverse=True)
    return Qn[uk // 256], inv.reshape(-1, 3), (uk % 256).astype(np.int32), uk // 256


def split_iso(Q, F, s):
    """Tách tam giác theo đường s = 0 (s trên đỉnh), giữ cả hai phía; đỉnh mới nội suy tuyến tính trên cạnh."""
    s = np.where(np.abs(s) < .02, np.where(s < 0, -.02, .02), s)   # đường cắt cách đỉnh có sẵn: không sinh tam giác suy biến
    pos = s >= 0; cnt = pos[F].sum(1)
    mix = (cnt == 1) | (cnt == 2)
    E = np.unique(edges_of(F[mix]), axis=0); E = E[pos[E[:, 0]] != pos[E[:, 1]]]
    t = s[E[:, 0]] / (s[E[:, 0]] - s[E[:, 1]])
    X = Q[E[:, 0]] + (Q[E[:, 1]] - Q[E[:, 0]]) * t[:, None]
    emap = {(int(e[0]), int(e[1])): len(Q) + i for i, e in enumerate(E)}
    ep = lambda i, j: emap[(min(i, j), max(i, j))]
    out = [F[~mix]]; o2 = []
    for tri in F[mix]:
        for r in range(3):
            a, b, c = np.roll(tri, -r)
            if pos[b] == pos[c] and pos[a] != pos[b]: break
        m1, m2 = ep(a, b), ep(a, c)
        o2 += [(a, m1, m2), (m1, b, c), (m1, c, m2)]
    F2 = np.concatenate(out + [np.array(o2, np.int64).reshape(-1, 3)])
    return np.concatenate([Q, X]), F2, E


def refine_edges(Q, F, S):
    """Chia đôi các cạnh S (mỗi hàng i < j) và chia lại mọi tam giác có cạnh bị chia, giữ chiều mặt, không để khe."""
    emap = {(int(a), int(b)): len(Q) + k for k, (a, b) in enumerate(S)}
    X = (Q[S[:, 0]] + Q[S[:, 1]]) / 2
    mid = lambda i, j: emap.get((min(i, j), max(i, j)))
    out = []
    for tri in F:
        a, b, c = (int(v) for v in tri)
        m = [mid(a, b), mid(b, c), mid(c, a)]
        k = sum(x is not None for x in m)
        if k == 0: out.append((a, b, c)); continue
        if k == 3:
            m1, m2, m3 = m; out += [(a, m1, m3), (m1, b, m2), (m3, m2, c), (m1, m2, m3)]; continue
        for r in range(3):                                    # xoay để cạnh chia (k = 1) hoặc cạnh không chia (k = 2) nằm đúng chỗ
            v = (a, b, c)[r:] + (a, b, c)[:r]; mm = m[r:] + m[:r]
            if k == 1 and mm[0] is not None: break
            if k == 2 and mm[2] is None: break
        a_, b_, c_ = v
        if k == 1: out += [(a_, mm[0], c_), (mm[0], b_, c_)]
        else: out += [(mm[0], b_, mm[1]), (a_, mm[0], mm[1]), (a_, mm[1], c_)]
    return np.concatenate([Q, X]), np.array(out, np.int64)


def refine_borders(Q, F, labfn, projfn, rounds=2, lmax=.6, log=print):
    """Làm mịn quanh ranh vùng trước khi cắt: tam giác thưa ở chỗ hai ranh gần nhau sinh răng cưa khi cắt."""
    lab = labfn(Q)
    for _ in range(rounds):
        E = np.unique(edges_of(F), axis=0)
        L = np.linalg.norm(Q[E[:, 0]] - Q[E[:, 1]], axis=1)
        S = E[(lab[E[:, 0]] != lab[E[:, 1]]) & (L > lmax)]
        if not len(S): break
        n0 = len(Q); Q, F = refine_edges(Q, F, S)
        Q[n0:] = projfn(Q[n0:]); lab = np.concatenate([lab, labfn(Q[n0:])])
        log(f'  làm mịn ranh: chia {len(S)} cạnh -> {len(Q)} đỉnh {len(F)} mặt')
    return Q, F


def boundary_points(Q, F, labfn, step=.08):
    """Điểm dày trên ranh nhóm của một lưới (gg: hai nhóm, gb: nhóm và thân)."""
    lab = labfn(Q); l = lab[F]
    F = F[~((l[:, 0] == l[:, 1]) & (l[:, 1] == l[:, 2]))]
    E = np.unique(edges_of(F), axis=0); E = E[lab[E[:, 0]] != lab[E[:, 1]]]
    X = bisect_edges(Q, E, lab, labfn, 8)
    emap = {(int(e[0]), int(e[1])): i for i, e in enumerate(E)}
    segs = []; typ = []
    for tri in F:
        l = lab[tri]
        if l[0] == l[1] == l[2]: continue
        ids = []
        for i, j in ((0, 1), (1, 2), (2, 0)):
            k = emap.get((int(min(tri[i], tri[j])), int(max(tri[i], tri[j]))))
            if k is not None: ids.append((k, l[i], l[j]))
        if len(ids) == 2:
            segs.append((X[ids[0][0]], X[ids[1][0]])); typ.append(ids[0][1] < 255 and ids[0][2] < 255)
        elif len(ids) == 3:
            c = sum(X[k] for k, _, _ in ids) / 3
            for k, a_, b_ in ids: segs.append((X[k], c)); typ.append(a_ < 255 and b_ < 255)
    out = {True: [], False: []}
    for (a, b), t in zip(segs, typ):
        n = max(int(np.linalg.norm(b - a) / step), 1)
        out[t].append(a + (b - a) * (np.arange(n + 1) / n)[:, None])
    return np.concatenate(out[True]), np.concatenate(out[False])


def quant(Q):
    """Vị trí sau khi lượng tử hoá uint16 như lúc xuất (để soát và sửa mặt lật trên đúng số sẽ ghi)."""
    sc = np.ceil(Q.max(0) - Q.min(0) + .2); off = np.floor(Q.min(0) - .1); off[0] = 0.0; sc[0] = np.ceil(Q[:, 0].max() + .1)
    return np.clip(np.round((Q - off) / sc * 65535), 0, 65535) / 65535 * sc + off


def fix_flips(Q, f, n, rounds=6, log=print):
    """Mặt mỏng có pháp tuyến ngược pháp tuyến đỉnh: lật cạnh dài nhất với mặt kề (cùng nhóm, vì chung chỉ số đỉnh)."""
    f = f.copy()
    for _ in range(rounds):
        a, b, c = Q[f[:, 0]], Q[f[:, 1]], Q[f[:, 2]]; fn = np.cross(b - a, c - a)
        bad = np.where((fn * n[f].sum(1)).sum(1) <= 0)[0]
        if not len(bad): break
        em = {}
        for i, t in enumerate(f):
            for k in range(3): em.setdefault((min(t[k], t[(k + 1) % 3]), max(t[k], t[(k + 1) % 3])), []).append(i)
        done = set()
        for i in bad:
            if i in done: continue
            t = f[i]; L = [np.linalg.norm(Q[t[k]] - Q[t[(k + 1) % 3]]) for k in range(3)]
            for k in np.argsort(L)[::-1]:
                u, v, w = t[k], t[(k + 1) % 3], t[(k + 2) % 3]
                nb = [j for j in em.get((min(u, v), max(u, v)), []) if j != i]
                if len(nb) != 1 or nb[0] in done: continue
                j = nb[0]; x = [p for p in f[j] if p not in (u, v)][0]
                t1, t2 = np.array([w, u, x]), np.array([w, x, v])
                ok = all((np.cross(Q[s_[1]] - Q[s_[0]], Q[s_[2]] - Q[s_[0]]) * n[s_].sum(0)).sum() > 0 for s_ in (t1, t2))
                if ok and (min(w, x), max(w, x)) not in em:
                    f[i], f[j] = t1, t2; done.update((i, j)); break
    a, b, c = Q[f[:, 0]], Q[f[:, 1]], Q[f[:, 2]]; fn = np.cross(b - a, c - a)
    log('mặt lật còn lại:', int(((fn * n[f].sum(1)).sum(1) <= 0).sum()))
    return f


def check(Q, f, n=None):
    """Soát lưới: hàn đỉnh trùng vị trí rồi đếm cạnh biên ngoài đường gương (lỗ), cạnh nhiều hơn hai mặt, mặt lật."""
    key = np.round(Q * 1e4).astype(np.int64)
    _, w, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); F = inv.ravel()[f]
    E = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1)
    ue, cnt = np.unique(E, axis=0, return_counts=True); Qw = Q[w]
    b = ue[cnt == 1]; seam = (np.abs(Qw[b[:, 0], 0]) < 1e-6) & (np.abs(Qw[b[:, 1], 0]) < 1e-6)
    r = {'lỗ': int((~seam).sum()), 'cạnh>2': int((cnt > 2).sum()), 'biên gương': int(seam.sum())}
    if n is not None:
        a, bb, c = Q[f[:, 0]], Q[f[:, 1]], Q[f[:, 2]]; fn = np.cross(bb - a, c - a)
        r['lật'] = int(((fn * n[f].mean(1)).sum(1) < 0).sum())
    return r


def centers(Q, F, ids, n):
    """Tâm nhóm trên mặt: đỉnh của nhóm gần trọng tâm diện tích nhất (nhóm hai bên: trọng tâm nửa x >= 0)."""
    a = Q[F[:, 0]]; b = Q[F[:, 1]]; c = Q[F[:, 2]]; ar = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    fid = ids[F[:, 0]]; cen = (a + b + c) / 3; out = []
    for g in range(10):
        m = fid == g; w = ar[m]; pc = (cen[m] * w[:, None]).sum(0) / w.sum()
        vm = np.where(ids == g)[0]
        if g == 2:   # vai: điểm ngoài cùng của chỏm vai, thấy được cả trước lẫn sau
            k = vm[np.argmax(Q[vm, 0] - .3 * np.abs(Q[vm, 1] - pc[1]))]
        else:
            k = vm[np.argmin(np.linalg.norm(Q[vm] - pc, axis=1))]
        nn = n[vm[np.linalg.norm(Q[vm] - Q[k], axis=1) < 2.0]].mean(0); nn /= np.linalg.norm(nn)
        out.append([round(float(v), 1) for v in Q[k]] + [round(float(v), 2) for v in nn])
    return out


def export(path, Q, n, ids, wgt, ao, F, cent):
    sc = np.ceil(Q.max(0) - Q.min(0) + .2); off = np.floor(Q.min(0) - .1); off[0] = 0.0; sc[0] = np.ceil(Q[:, 0].max() + .1)
    q16 = np.clip(np.round((Q - off) / sc * 65535), 0, 65535).astype('<u2')
    n8 = np.clip(np.round(n * 127), -127, 127).astype('i1')
    blob = (q16.tobytes() + n8.tobytes() + ids.astype('u1').tobytes() + wgt.astype('u1').tobytes()
            + np.clip(np.round(ao * 255), 0, 255).astype('u1').tobytes() + F.astype('<u2').tobytes())
    js = {'nv': int(len(Q)), 'nf': int(len(F)), 'sc': sc.tolist(), 'off': off.tolist(), 'c': cent,
          'b': base64.b64encode(blob).decode()}
    s = json.dumps(js, separators=(',', ':'))
    open(path, 'w').write(s)
    return len(s), len(blob), len(gzip.compress(blob, 9))


def preview(out, vox=.5, tri=60000):
    F = grid_sdf(base, vox); v, f = mc(F, vox)
    v, f = fs.simplify(v.astype(np.float32), f.astype(np.int32), target_count=tri)
    Q, f = slice_x0(v.astype(float), f)
    Q = project(base, Q, 2, fixx=Q[:, 0] == 0)
    n = grad(base, Q); n /= np.linalg.norm(n, axis=1, keepdims=True)
    ao = bake_ao(base, Q, n)
    ids = evaluate(labels, Q).astype(int); w = np.where(ids < 255, 255, 0)
    print(len(Q), 'đỉnh', len(f), 'mặt', export(out, Q, n, ids, w, ao, f, [[0, 0, 0, 0, 0, 1]] * 10))


def build(out, vox=.22, tri=9300, log=print):
    t0 = time.time()
    # 1. thân gốc -> ranh nhóm đo trên mặt thân gốc
    F0 = grid_sdf(base, .35); v, f = mc(F0, .35)
    Q0 = project(base, v, 2)
    lab_fn = lambda P: evaluate(labels_foot, P).astype(np.int32)
    bgg, bgb = boundary_points(Q0, f, lab_fn)
    ngg = grad(base, bgg); ngg /= np.linalg.norm(ngg, axis=1, keepdims=True)
    ngb = grad(base, bgb); ngb /= np.linalg.norm(ngb, axis=1, keepdims=True)
    rel = Relief(bgg, ngg, bgb, ngb)
    log(f'ranh: {len(bgg)} điểm gg, {len(bgb)} điểm gb  ({time.time()-t0:.0f}s)')
    fin = lambda P: final_from(P, rel)
    # 2. lưới mịn của mặt cuối
    F = band_sdf(fin, base, vox); v, f = mc(F, vox); del F
    log(f'mc: {len(v)} đỉnh {len(f)} mặt  ({time.time()-t0:.0f}s)')
    v, f = fs.simplify(v.astype(np.float32), f.astype(np.int32), target_count=tri, agg=7)
    Q, f = slice_x0(v.astype(float), f)
    seam = Q[:, 0] == 0
    Q = project(fin, Q, 4, fixx=seam); Q[seam, 0] = 0
    log(f'giản lược: {len(Q)} đỉnh {len(f)} mặt  ({time.time()-t0:.0f}s)', check(Q, f))
    # 3. cắt theo ranh nhóm
    def projfn(P):
        s = P[:, 0] <= 1e-9; P = project(fin, P, 4, fixx=s); P[s, 0] = 0; return P
    Q, f = refine_borders(Q, f, lab_fn, projfn, rounds=2, lmax=1.0, log=log)
    Q, f, ids, src = cut_labels(Q, f, lab_fn, projfn)
    log(f'cắt ranh: {len(Q)} đỉnh {len(f)} mặt  ({time.time()-t0:.0f}s)', check(Q, f))
    n = grad(fin, Q); n /= np.linalg.norm(n, axis=1, keepdims=True)
    seam = Q[:, 0] <= 1e-6; Q[seam, 0] = 0; n[seam, 0] = 0; n /= np.linalg.norm(n, axis=1, keepdims=True)
    # hàn các đỉnh cùng nhóm trùng nhau sau lượng tử hoá, bỏ mặt suy biến, rồi lật cạnh ở mặt mỏng bị lật
    key = np.concatenate([np.round((quant(Q) - Q.min(0)) * 1e4).astype(np.int64), ids[:, None].astype(np.int64)], 1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    f = first[inv.ravel()][f]; f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    used = np.unique(f); remap = np.full(len(Q), -1); remap[used] = np.arange(len(used))
    Q, n, ids, f = Q[used], n[used], ids[used], remap[f]
    f = fix_flips(quant(Q), f, n, log=log)
    log('sau khi hàn:', len(Q), 'đỉnh', len(f), 'mặt', check(quant(Q), f, n))
    ao = bake_ao(fin, Q, n)
    w = np.where(ids < 255, 255, 0)
    cent = centers(Q, f, ids, n)
    size = export(out, Q, n, ids, w, ao, f, cent)
    log(f'xuất {out}: {len(Q)} đỉnh, {len(f)} mặt, json {size[0]/1024:.1f} kB, nhị phân {size[1]/1024:.1f} kB, gzip {size[2]/1024:.1f} kB  ({time.time()-t0:.0f}s)')
    np.savez_compressed(out.replace('.json', '') + '-soat.npz', Q=Q, f=f, ids=ids, n=n, ao=ao, src=src)
    return Q, f, ids, n


if __name__ == '__main__':
    a = sys.argv[1:]
    if a and a[0] == 'xem':
        preview(a[1] if len(a) > 1 else '/tmp/claude-1002/s/359603655829/scratchpad/g1/xem.json')
    else:
        build(a[0] if a else 'mesh.json')
