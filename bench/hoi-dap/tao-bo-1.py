#!/usr/bin/env python3
"""
Dựng bộ chỉnh bench/hoi-dap/bo-1.json cho Hỏi Orbit: dữ liệu khoảng 3 tháng (file sao lưu version 3) và câu hỏi có đáp án.

Đáp án tính ở đây, độc lập với src/domain/query.ts (không đọc, không gọi mã của app): cộng thẳng trên danh sách giao dịch
theo nghĩa của câu hỏi. Chạy lại: `python3 -I bench/hoi-dap/tao-bo-1.py` (ghi đè bo-1.json, kết quả luôn như nhau).

Quy ước tính (theo docs/PRODUCT.md mục 5):
- chi = expense − refund; thu = income; vay nợ, góp quỹ, chuyển ví không tính.
- tuần bắt đầu thứ Hai; kỳ đang chạy (tháng này, tuần này) so với cùng số ngày của kỳ trước.
- trung bình mỗi ngày = tổng chi tới hôm nay ÷ số ngày đã qua của kỳ, làm tròn.
- hỏi theo ghi chú: cộng các khoản chi có ghi chú chứa đúng cụm đó (theo từng từ).
"""
import datetime as dt
import json
import os

TODAY = dt.date(2026, 11, 20)  # thứ Sáu
START = dt.date(2026, 9, 1)
D = dt.timedelta


def iso(d):
    return d.isoformat()


# ---------- Danh mục, ví, kế hoạch (như DEFAULT_CATEGORIES của app) ----------
EXPENSE_CATS = [
    ('an-uong', 'Ăn uống', '🍜'), ('ca-phe', 'Cà phê/Đồ uống', '☕'), ('di-lai', 'Đi lại', '🛵'), ('mua-sam', 'Mua sắm', '🛍️'),
    ('hoa-don', 'Hóa đơn & Nhà ở', '🏠'), ('suc-khoe', 'Sức khỏe', '💊'), ('giai-tri', 'Giải trí', '🎮'), ('hoc-tap', 'Học tập', '📚'),
    ('hieu-hi', 'Hiếu hỉ/Quà', '🎁'), ('khac-chi', 'Khác', '📦'),
]
INCOME_CATS = [('luong', 'Lương', '💼'), ('thuong', 'Thưởng', '🏆'), ('thu-nhap-phu', 'Thu nhập phụ', '💰'), ('duoc-cho', 'Được cho/tặng', '🤝'), ('khac-thu', 'Khác', '✨')]
CATEGORIES = [{'id': i, 'name': n, 'icon': ic, 'type': 'expense', 'order': k, 'archived': False} for k, (i, n, ic) in enumerate(EXPENSE_CATS)] + [
    {'id': i, 'name': n, 'icon': ic, 'type': 'income', 'order': k, 'archived': False} for k, (i, n, ic) in enumerate(INCOME_CATS)
]
CAT_NAME = {c['id']: c['name'] for c in CATEGORIES}

OPENING = {'cash': 1_500_000, 'bank': 20_000_000, 'ewallet': 500_000}
FIXED = [
    {'id': 'fx-nha', 'name': 'Tiền nhà', 'amount': 5_000_000, 'dueDay': 1, 'categoryId': 'hoa-don'},
    {'id': 'fx-hoc', 'name': 'Học phí con', 'amount': 2_000_000, 'dueDay': 3, 'categoryId': 'hoc-tap'},
    {'id': 'fx-net', 'name': 'Internet', 'amount': 250_000, 'dueDay': 15, 'categoryId': 'hoa-don'},
]
LIMITS = {'an-uong': 4_500_000, 'ca-phe': 400_000, 'mua-sam': 3_000_000, 'giai-tri': 300_000, 'hoc-tap': 2_500_000}
EXPECTED_INCOME = 25_000_000
SAVING_TARGET = 2_000_000
PLANS = [
    {'month': m, 'expectedIncome': EXPECTED_INCOME, 'incomeDay': 5, 'fixedItems': FIXED, 'savingTarget': SAVING_TARGET, 'categoryLimits': LIMITS, 'carryOver': 0}
    for m in ('2026-09', '2026-10', '2026-11')
]
GOALS = [
    {'id': 'g-tet', 'name': 'Quỹ Tết', 'target': 10_000_000, 'archived': False, 'template': 'tet', 'createdAt': 1},
    {'id': 'g-kc', 'name': 'Quỹ khẩn cấp', 'target': 30_000_000, 'archived': False, 'template': 'emergency', 'createdAt': 2},
]
DEBTS = [
    {'id': 'd-lan', 'person': 'chị Lan', 'direction': 'borrowed', 'note': '', 'createdAt': 3},
    {'id': 'd-minh', 'person': 'Minh', 'direction': 'lent', 'note': '', 'createdAt': 4},
    {'id': 'd-hung', 'person': 'Hùng', 'direction': 'lent', 'note': '', 'createdAt': 5, 'split': True},
    {'id': 'd-nam', 'person': 'Nam', 'direction': 'lent', 'note': '', 'createdAt': 6, 'split': True},
]
SPLITS = [
    {
        'id': 'sp-lau', 'date': '2026-11-13', 'note': 'lẩu', 'total': 900_000, 'categoryId': 'an-uong', 'mode': 'equal', 'payer': None, 'myParts': 1,
        'myShare': 300_000, 'members': [{'name': 'Hùng', 'parts': 1, 'amount': 300_000}, {'name': 'Nam', 'parts': 1, 'amount': 300_000}], 'createdAt': 7,
    }
]

# ---------- Giao dịch ----------
TXS = []


def add(date, kind, amount, cat, note, wallet='cash', **extra):
    t = {'id': f't{len(TXS) + 1:04d}', 'kind': kind, 'amount': amount, 'categoryId': cat, 'walletId': wallet, 'note': note, 'date': iso(date), 'createdAt': len(TXS) + 1, 'updatedAt': len(TXS) + 1}
    t.update(extra)
    TXS.append(t)


BREAKFAST = [('phở bò', 45_000), ('bánh mì', 20_000), ('bún bò', 40_000), ('xôi', 15_000)]
ELECTRIC = {9: 650_000, 10: 720_000, 11: 580_000}

d = START
week = 0
while d <= TODAY:
    i = (d - START).days
    wd = d.weekday()  # 0 = thứ Hai
    if d.day == 1:
        add(d, 'expense', 5_000_000, 'hoa-don', 'tiền nhà', 'bank', fixedItemId='fx-nha')
        add(d, 'transfer', 3_000_000, None, 'rút tiền', 'bank', toWalletId='cash')
        add(d, 'transfer', 1_500_000, None, 'nạp ví', 'bank', toWalletId='ewallet')
    if d.day == 3:
        add(d, 'expense', 2_000_000, 'hoc-tap', 'học phí con', 'bank', fixedItemId='fx-hoc')
    if d.day == 5:
        add(d, 'income', 25_000_000, 'luong', f'lương tháng {d.month}', 'bank')
    if d.day == 6:
        add(d, 'save', 2_000_000, None, 'góp quỹ Tết', 'bank', goalId='g-tet')
        if d.month == 9:
            add(d, 'save', 5_000_000, None, 'quỹ khẩn cấp', 'bank', goalId='g-kc')
    if d.day == 7:
        add(d, 'expense', 400_000, 'mua-sam', 'sữa cho con')
    if d.day == 10:
        add(d, 'expense', ELECTRIC[d.month], 'hoa-don', 'tiền điện', 'bank')
    if d.day == 12:
        add(d, 'expense', 120_000, 'hoa-don', 'hóa đơn nước', 'bank')
    if d.day == 15:
        add(d, 'expense', 250_000, 'hoa-don', 'internet', 'bank', fixedItemId='fx-net')
    note, amount = BREAKFAST[i % 4]
    add(d, 'expense', amount, 'an-uong', note)
    if wd < 5:
        add(d, 'expense', 35_000 + (i % 3) * 5_000, 'an-uong', 'cơm trưa')
    if wd == 0:
        add(d, 'expense', 25_000, 'ca-phe', 'cafe', 'ewallet')
    if wd in (2, 4):
        add(d, 'expense', 29_000, 'ca-phe', 'cafe sữa đá', 'ewallet')
    if wd == 1:
        add(d, 'expense', 45_000, 'ca-phe', 'trà sữa', 'ewallet')
    if wd == 5:
        add(d, 'expense', 50_000, 'ca-phe', 'trà sữa trân châu', 'ewallet')
    if wd in (0, 3):
        add(d, 'expense', 32_000, 'di-lai', 'grab đi làm', 'ewallet')
    if wd == 6:
        add(d, 'expense', 80_000, 'di-lai', 'đổ xăng')
        add(d, 'expense', 300_000 + (week % 3) * 50_000, 'an-uong', 'đi chợ')
        week += 1
    d += D(days=1)

ONE_OFF = [
    ('2026-09-02', 'income', 1_000_000, 'duoc-cho', 'mẹ cho', 'cash', {}),
    ('2026-09-12', 'expense', 350_000, 'mua-sam', 'shopee', 'ewallet', {}),
    ('2026-09-15', 'borrow', 1_000_000, None, 'vay chị Lan', 'cash', {'debtId': 'd-lan'}),
    ('2026-09-20', 'expense', 180_000, 'giai-tri', 'xem phim', 'ewallet', {}),
    ('2026-09-26', 'expense', 300_000, 'hieu-hi', 'sinh nhật bạn', 'cash', {}),
    ('2026-10-02', 'lend', 2_000_000, None, 'cho Minh mượn', 'bank', {'debtId': 'd-minh'}),
    ('2026-10-03', 'expense', 85_000, 'suc-khoe', 'thuốc cảm', 'cash', {}),
    ('2026-10-08', 'expense', 520_000, 'mua-sam', 'shopee', 'ewallet', {}),
    ('2026-10-11', 'expense', 500_000, 'hieu-hi', 'đám cưới bạn', 'cash', {}),
    ('2026-10-14', 'income', 500_000, 'thu-nhap-phu', 'bán đồ cũ', 'cash', {}),
    ('2026-10-18', 'expense', 180_000, 'giai-tri', 'xem phim', 'ewallet', {}),
    ('2026-10-20', 'expense', 200_000, 'hieu-hi', 'mua hoa', 'cash', {}),
    ('2026-10-25', 'expense', 180_000, 'mua-sam', 'shopee', 'ewallet', {}),
    ('2026-10-30', 'income', 3_000_000, 'thuong', 'thưởng', 'bank', {}),
    ('2026-10-31', 'expense', 400_000, 'giai-tri', 'karaoke', 'cash', {}),
    ('2026-11-01', 'collect', 500_000, None, 'Minh trả', 'cash', {'debtId': 'd-minh'}),
    ('2026-11-06', 'expense', 500_000, 'suc-khoe', 'khám răng', 'cash', {}),
    ('2026-11-08', 'expense', 180_000, 'giai-tri', 'xem phim', 'ewallet', {}),
    ('2026-11-11', 'expense', 1_200_000, 'mua-sam', 'shopee', 'ewallet', {}),
    ('2026-11-13', 'expense', 300_000, 'an-uong', 'lẩu', 'cash', {'splitId': 'sp-lau'}),
    ('2026-11-13', 'lend', 300_000, None, 'lẩu', 'cash', {'debtId': 'd-hung', 'splitId': 'sp-lau'}),
    ('2026-11-13', 'lend', 300_000, None, 'lẩu', 'cash', {'debtId': 'd-nam', 'splitId': 'sp-lau'}),
    ('2026-11-14', 'expense', 300_000, 'mua-sam', 'áo khoác', 'cash', {}),
    ('2026-11-15', 'refund', 89_000, 'mua-sam', 'shopee hoàn tiền', 'ewallet', {}),
    ('2026-11-15', 'collect', 300_000, None, 'Hùng trả', 'cash', {'debtId': 'd-hung'}),
    ('2026-11-18', 'income', 4_000_000, 'thu-nhap-phu', 'freelance', 'bank', {}),
    ('2026-10-19', 'expense', 150_000, 'hoc-tap', 'mua sách', 'cash', {}),
]
for date, kind, amount, cat, note, wallet, extra in ONE_OFF:
    add(dt.date.fromisoformat(date), kind, amount, cat, note, wallet, **extra)
TXS.sort(key=lambda t: (t['date'], t['createdAt']))

# ---------- Phép tính độc lập ----------


def days(a, b):
    return [a + D(days=k) for k in range((b - a).days + 1)]


def month_range(y, m):
    first = dt.date(y, m, 1)
    nxt = dt.date(y + (m == 12), m % 12 + 1, 1)
    return first, nxt - D(days=1)


WEEK_START = TODAY - D(days=TODAY.weekday())
P = {
    'today': (TODAY, TODAY),
    'yesterday': (TODAY - D(days=1), TODAY - D(days=1)),
    'kia': (TODAY - D(days=2), TODAY - D(days=2)),
    'this_week': (WEEK_START, WEEK_START + D(days=6)),
    'last_week': (WEEK_START - D(days=7), WEEK_START - D(days=1)),
    'this_month': month_range(2026, 11),
    'last_month': month_range(2026, 10),
    'm9': month_range(2026, 9),
    'm10': month_range(2026, 10),
    'm11': month_range(2026, 11),
    'last7': (TODAY - D(days=6), TODAY),
    'last30': (TODAY - D(days=29), TODAY),
    'this_year': (dt.date(2026, 1, 1), dt.date(2026, 12, 31)),
    'last_year': (dt.date(2025, 1, 1), dt.date(2025, 12, 31)),
}


def in_p(t, p):
    a, b = P[p] if isinstance(p, str) else p
    return iso(a) <= t['date'] <= iso(b)


def spend_value(t):
    return t['amount'] if t['kind'] == 'expense' else -t['amount'] if t['kind'] == 'refund' else 0


def expense(p, cat=None):
    return max(0, sum(spend_value(t) for t in TXS if in_p(t, p) and (cat is None or t['categoryId'] == cat)))


def income(p, cat=None):
    return sum(t['amount'] for t in TXS if t['kind'] == 'income' and in_p(t, p) and (cat is None or t['categoryId'] == cat))


def words(s):
    return [w for w in ''.join(ch.lower() if ch.isalnum() else ' ' for ch in s).split() if w]


def has_phrase(note, phrase):
    n, q = words(note), words(phrase)
    return any(n[i:i + len(q)] == q for i in range(len(n) - len(q) + 1))


def note_items(p, phrase, kind='expense'):
    return [t for t in TXS if t['kind'] == kind and in_p(t, p) and has_phrase(t['note'], phrase)]


def note_sum(p, phrase, kind='expense'):
    return sum(t['amount'] for t in note_items(p, phrase, kind))


def note_count(p, phrase, kind='expense'):
    return len(note_items(p, phrase, kind))


def by_cat(p):
    out = {}
    for t in TXS:
        if in_p(t, p) and t['categoryId'] and spend_value(t):
            out[t['categoryId']] = out.get(t['categoryId'], 0) + spend_value(t)
    return sorted(((v, c) for c, v in out.items() if v > 0), reverse=True)


def largest(p, cat=None):
    xs = [t for t in TXS if t['kind'] == 'expense' and in_p(t, p) and (cat is None or t['categoryId'] == cat)]
    return max(xs, key=lambda t: t['amount'])


def elapsed(p):
    a, b = P[p]
    return a, min(b, TODAY)


def round_half_up(x):
    return int(x + 0.5)


def average(p, cat=None):
    a, b = elapsed(p)
    return round_half_up(expense((a, b), cat) / ((b - a).days + 1))


def compare(p, prev, cat=None):
    """Kỳ đang chạy so cùng số ngày đầu của kỳ trước."""
    a, b = elapsed(p)
    pa, pb = P[prev]
    n = (b - a).days + 1
    ongoing = b < P[p][1]
    end = min(pb, pa + D(days=n - 1)) if ongoing else pb
    return expense((a, b), cat), expense((pa, end), cat)


def by_day(p):
    out = {}
    for t in TXS:
        if in_p(t, p) and spend_value(t):
            out[t['date']] = out.get(t['date'], 0) + spend_value(t)
    return max(out.items(), key=lambda kv: (kv[1], kv[0]))


def by_month(year):
    out = {}
    for t in TXS:
        if t['date'].startswith(str(year)) and spend_value(t):
            out[t['date'][:7]] = out.get(t['date'][:7], 0) + spend_value(t)
    return max(out.items(), key=lambda kv: kv[1])


def wallet(wid):
    bal = OPENING.get(wid, 0)
    for t in TXS:
        a = t['amount']
        if t['kind'] == 'transfer':
            bal += -a if t['walletId'] == wid else 0
            bal += a if t.get('toWalletId') == wid else 0
        elif t['walletId'] == wid:
            if t['kind'] in ('income', 'refund', 'borrow', 'collect'):
                bal += a
            elif t['kind'] in ('expense', 'lend', 'repay'):
                bal -= a
    return bal


def goal(gid):
    return sum(t['amount'] if t['kind'] == 'save' else -t['amount'] if t['kind'] == 'expense' else 0 for t in TXS if t.get('goalId') == gid)


def debt_left(did):
    principal = sum(t['amount'] for t in TXS if t.get('debtId') == did and t['kind'] in ('lend', 'borrow'))
    paid = sum(t['amount'] for t in TXS if t.get('debtId') == did and t['kind'] in ('collect', 'repay'))
    return principal - paid


def cat_spend_month(cat):
    """Chi của danh mục để so hạn mức tháng này: chi − hoàn, bỏ khoản chi từ quỹ."""
    return sum(spend_value(t) for t in TXS if in_p(t, 'this_month') and t['categoryId'] == cat and not t.get('goalId'))


def flex_left():
    """Tiền để tiêu tháng này còn lại: thu dự kiến − cố định − tiết kiệm − (chi không gắn khoản cố định/quỹ + chênh của khoản cố định đã trả + góp vượt mục tiêu)."""
    flex_month = EXPECTED_INCOME - sum(f['amount'] for f in FIXED) - SAVING_TARGET
    fixed_ids = {f['id'] for f in FIXED}
    month = [t for t in TXS if in_p(t, 'this_month')]
    flexible = sum(spend_value(t) for t in month if not t.get('goalId') and t.get('fixedItemId') not in fixed_ids)
    paid = {}
    for t in month:
        if t.get('fixedItemId') in fixed_ids and not t.get('goalId'):
            paid[t['fixedItemId']] = paid.get(t['fixedItemId'], 0) + spend_value(t)
    delta = sum(v - next(f['amount'] for f in FIXED if f['id'] == k) for k, v in paid.items())
    saved = sum(t['amount'] for t in month if t['kind'] == 'save')
    return flex_month - (flexible + delta + max(0, saved - SAVING_TARGET))


def dm(s):
    return f'{int(s[8:])}/{int(s[5:7])}'


# ---------- Câu hỏi ----------
Q = []


def so(*nums, chu=None):
    d = {'so': list(nums)}
    if chu:
        d['chu'] = chu
    return d


KHONG_THAY = {'khong_thay': True}
CHUA_HIEU = {'chua_hieu': True}


def ask(q, dap):
    Q.append({'id': len(Q) + 1, 'q': q, 'dap': dap})


# A. Tổng chi theo kỳ
for q in ['Tháng này tiêu bao nhiêu?', 'thang nay tieu bao nhieu', 'tháng này tôi tiêu hết bao nhiêu tiền rồi', 'Tháng này chi tiêu bao nhiu', 'tháng này xài hết bao nhiêu', 'Chi tiêu tháng 11']:
    ask(q, so(expense('this_month')))
for q in ['tuần này tiêu bao nhiêu', 'tuan nay chi bao nhieu', 'tuần này hết bao nhiêu tiền']:
    ask(q, so(expense('this_week')))
for q in ['tuần trước tiêu hết bao nhiêu', 'tuần rồi xài bao nhiêu', 'tuan truoc chi het bao nhieu', 'tuần trc tiêu bao nhiêu']:
    ask(q, so(expense('last_week')))
for q in ['hôm nay tiêu bao nhiêu rồi', 'hom nay chi bao nhieu', 'hnay tiêu bao nhiêu']:
    ask(q, so(expense('today')))
for q in ['hôm qua tiêu bao nhiêu', 'hom qua xai het bao nhieu']:
    ask(q, so(expense('yesterday')))
ask('hôm kia chi bao nhiêu', so(expense('kia')))
for q in ['tháng trước tiêu bao nhiêu', 'thang truoc xai het bao nhieu', 'tháng vừa rồi tiêu bao nhiêu', 'tháng trc chi bao nhiêu']:
    ask(q, so(expense('last_month')))
ask('tháng 9 chi bao nhiêu', so(expense('m9')))
ask('tháng 10 tiêu hết bao nhiêu', so(expense('m10')))
ask('thang 9 tieu bao nhieu', so(expense('m9')))
ask('7 ngày qua tiêu bao nhiêu', so(expense('last7')))
ask('bảy ngày qua chi bao nhiêu', so(expense('last7')))
ask('30 ngày gần đây tiêu bao nhiêu', so(expense('last30')))
ask('năm nay tiêu bao nhiêu', so(expense('this_year')))
ask('năm ngoái tiêu bao nhiêu', so(0))

# B. Theo danh mục
ask('Tháng này ăn uống bao nhiêu?', so(expense('this_month', 'an-uong')))
ask('thang nay an uong het bao nhieu', so(expense('this_month', 'an-uong')))
ask('tuần trước ăn uống hết bao nhiêu', so(expense('last_week', 'an-uong')))
ask('tuần này ăn uống hết bao nhiêu', so(expense('this_week', 'an-uong')))
ask('hôm qua ăn uống bao nhiêu', so(expense('yesterday', 'an-uong')))
ask('tháng trước đi lại bao nhiêu', so(expense('last_month', 'di-lai')))
ask('tháng này tiền đi lại bao nhiêu', so(expense('this_month', 'di-lai')))
ask('tháng 10 mua sắm hết bao nhiêu', so(expense('m10', 'mua-sam')))
ask('tháng này mua sắm bao nhiêu', so(expense('this_month', 'mua-sam')))
ask('tháng này hóa đơn hết bao nhiêu', so(expense('this_month', 'hoa-don')))
ask('tháng này sức khỏe hết bao nhiêu', so(expense('this_month', 'suc-khoe')))
ask('tháng 10 giải trí bao nhiêu', so(expense('m10', 'giai-tri')))
ask('tháng này học tập bao nhiêu', so(expense('this_month', 'hoc-tap')))
ask('tháng trước hiếu hỉ hết bao nhiêu', so(expense('last_month', 'hieu-hi')))
ask('tháng này hieu hi bao nhieu', so(expense('this_month', 'hieu-hi')))
ask('thang truoc giai tri het bao nhieu', so(expense('last_month', 'giai-tri')))
ask('năm nay ăn uống hết bao nhiêu', so(expense('this_year', 'an-uong')))
ask('7 ngày qua đi lại bao nhiêu', so(expense('last7', 'di-lai')))

# C. Thu
for q in ['tháng này thu bao nhiêu', 'thang nay thu nhap bao nhieu', 'tháng này kiếm được bao nhiêu', 'tháng này thu nhập được bao nhiêu']:
    ask(q, so(income('this_month')))
ask('tháng trước thu bao nhiêu', so(income('last_month')))
ask('lương tháng này bao nhiêu', so(income('this_month', 'luong')))
ask('tháng trước thưởng bao nhiêu', so(income('last_month', 'thuong')))
ask('tháng 10 thu nhập phụ bao nhiêu', so(income('m10', 'thu-nhap-phu')))
ask('năm nay thu bao nhiêu', so(income('this_year')))
ask('tháng 9 được cho bao nhiêu', so(income('m9', 'duoc-cho')))

# D. Danh mục chi nhiều nhất
for p, qs in [
    ('this_month', ['tháng này chi nhiều nhất vào đâu', 'Chi nhiều nhất vào đâu?', 'danh mục nào tốn nhất tháng này']),
    ('last_month', ['tháng trước tiêu nhiều nhất cho cái gì', 'thang truoc chi nhieu nhat vao dau']),
    ('this_week', ['tuần này chi gì nhiều nhất']),
    ('m9', ['tháng 9 danh mục nào chi nhiều nhất']),
]:
    v, c = by_cat(p)[0]
    for q in qs:
        ask(q, so(v, chu=[CAT_NAME[c]]))

# E. Khoản chi lớn nhất
for p, qs in [
    ('this_month', ['khoản chi lớn nhất tháng này', 'Khoản lớn nhất tháng này', 'khoan chi lon nhat thang nay']),
    ('this_week', ['tuần này khoản nào lớn nhất']),
    ('last_month', ['tháng trước khoản chi nào to nhất']),
]:
    for q in qs:
        ask(q, so(largest(p)['amount']))
ask('tháng này ăn uống khoản nào lớn nhất', so(largest('this_month', 'an-uong')['amount']))

# F. Trung bình mỗi ngày
ask('trung bình mỗi ngày tháng này tiêu bao nhiêu', so(average('this_month')))
ask('tháng trước trung bình mỗi ngày chi bao nhiêu', so(average('last_month')))
ask('tuần này bình quân mỗi ngày tiêu bao nhiêu', so(average('this_week')))
ask('tháng này ăn uống trung bình mỗi ngày bao nhiêu', so(average('this_month', 'an-uong')))
ask('trung binh moi ngay thang truoc tieu bao nhieu', so(average('last_month')))

# G. So sánh
for q in ['So với tháng trước', 'tháng này so với tháng trước', 'tháng này tiêu nhiều hơn tháng trước không']:
    ask(q, so(*compare('this_month', 'last_month')))
ask('tuần này so với tuần trước', so(*compare('this_week', 'last_week')))
ask('tháng 10 so với tháng 9', so(expense('m10'), expense('m9')))
ask('tháng này ăn uống so với tháng trước', so(*compare('this_month', 'last_month', 'an-uong')))
ask('hôm nay so với hôm qua', so(expense('today'), expense('yesterday')))
ask('thang nay so voi thang truoc', so(*compare('this_month', 'last_month')))

# H. Số dư ví
for q in ['Tiền mặt còn bao nhiêu?', 'tien mat con bao nhieu']:
    ask(q, so(wallet('cash')))
ask('tài khoản ngân hàng còn bao nhiêu', so(wallet('bank')))
ask('ví điện tử còn bao nhiêu', so(wallet('ewallet')))
total_wallets = wallet('cash') + wallet('bank') + wallet('ewallet')
for q in ['số dư các ví', 'tôi còn bao nhiêu tiền', 'tất cả ví còn bao nhiêu']:
    ask(q, so(total_wallets))

# I. Theo ghi chú
for q in ['tháng này uống trà sữa hết bao nhiêu', 'thang nay uong tra sua het bao nhieu', 'tháng này trà sữa bao nhiêu tiền']:
    ask(q, so(note_sum('this_month', 'trà sữa')))
ask('tuần này trà sữa mấy lần', so(note_count('this_week', 'trà sữa')))
ask('tháng này đi grab mấy lần', so(note_count('this_month', 'grab')))
ask('thang nay di grab may lan', so(note_count('this_month', 'grab')))
ask('tháng trước đi grab hết bao nhiêu', so(note_sum('last_month', 'grab')))
ask('tháng này cafe bao nhiêu', so(note_sum('this_month', 'cafe')))
ask('cafe tháng này', so(note_sum('this_month', 'cafe')))
ask('tháng này uống cafe mấy lần', so(note_count('this_month', 'cafe')))
ask('tháng này cafe mấy ly', so(note_count('this_month', 'cafe')))
ask('tháng 10 mua hoa bao nhiêu', so(note_sum('m10', 'mua hoa')))
ask('tháng này mua hoa bao nhiêu', KHONG_THAY)
ask('Tháng này mua hoa hết bao nhiêu tiền?', KHONG_THAY)
ask('tháng này đổ xăng hết bao nhiêu', so(note_sum('this_month', 'đổ xăng')))
ask('tháng trước đổ xăng mấy lần', so(note_count('last_month', 'đổ xăng')))
ask('tháng 9 tiền điện bao nhiêu', so(note_sum('m9', 'tiền điện')))
ask('tiền điện tháng trước bao nhiêu', so(note_sum('last_month', 'tiền điện')))
ask('tien dien thang nay', so(note_sum('this_month', 'tiền điện')))
ask('tiền nhà tháng này bao nhiêu', so(note_sum('this_month', 'tiền nhà')))
ask('tháng này ăn phở mấy lần', so(note_count('this_month', 'phở')))
ask('tuần này ăn phở hết bao nhiêu', so(note_sum('this_week', 'phở')))
ask('tháng này đi chợ hết bao nhiêu', so(note_sum('this_month', 'đi chợ')))
ask('tháng này mua shopee bao nhiêu', so(note_sum('this_month', 'shopee')))
ask('tháng trước shopee hết bao nhiêu', so(note_sum('last_month', 'shopee')))
ask('tháng này xem phim bao nhiêu', so(note_sum('this_month', 'xem phim')))
ask('tháng này karaoke hết bao nhiêu', KHONG_THAY)
ask('tháng trước karaoke hết bao nhiêu', so(note_sum('last_month', 'karaoke')))
ask('tháng này mua thuốc bao nhiêu', KHONG_THAY)
ask('tháng này nuôi mèo hết bao nhiêu', KHONG_THAY)
ask('tháng này cơm trưa hết bao nhiêu', so(note_sum('this_month', 'cơm trưa')))
ask('tháng này ăn trưa mấy bữa', so(note_count('this_month', 'cơm trưa')))
ask('tháng này mua sữa cho con bao nhiêu', so(note_sum('this_month', 'sữa cho con')))
ask('tháng trước mua sách bao nhiêu', so(note_sum('last_month', 'mua sách')))
ask('tháng này mua sách bao nhiêu', KHONG_THAY)
ask('tháng này khám răng hết bao nhiêu', so(note_sum('this_month', 'khám răng')))
ask('tháng này lẩu bao nhiêu', so(note_sum('this_month', 'lẩu')))
ask('tháng này freelance được bao nhiêu', so(note_sum('this_month', 'freelance', 'income')))
ask('tháng trước bán đồ cũ được bao nhiêu', so(note_sum('last_month', 'bán đồ cũ', 'income')))
ask('tháng 9 mẹ cho bao nhiêu', so(note_sum('m9', 'mẹ cho', 'income')))

# J. Còn tiêu được, hạn mức
for q in ['tháng này còn tiêu được bao nhiêu', 'Tháng này còn bao nhiêu để tiêu?', 'thang nay con tieu duoc bao nhieu', 'kế hoạch tháng này còn bao nhiêu']:
    ask(q, so(flex_left()))
ask('ăn uống còn bao nhiêu', so(LIMITS['an-uong'] - cat_spend_month('an-uong')))
ask('mua sắm còn bao nhiêu', so(LIMITS['mua-sam'] - cat_spend_month('mua-sam')))
ask('hạn mức học tập còn bao nhiêu', so(LIMITS['hoc-tap'] - cat_spend_month('hoc-tap')))
ask('cà phê còn bao nhiêu', so(cat_spend_month('ca-phe') - LIMITS['ca-phe'], chu=['vượt']))
ask('giải trí còn được bao nhiêu', so(LIMITS['giai-tri'] - cat_spend_month('giai-tri')))
ask('mua sắm có vượt ngân sách không', so(LIMITS['mua-sam'] - cat_spend_month('mua-sam'), chu=['chưa vượt']))
ask('tháng này cà phê có vượt hạn mức không', so(cat_spend_month('ca-phe') - LIMITS['ca-phe'], chu=['đã vượt']))
ask('ăn uống có vượt hạn mức không', so(LIMITS['an-uong'] - cat_spend_month('an-uong'), chu=['chưa vượt']))

# K. Quỹ
for q in ['quỹ tết còn bao nhiêu', 'Quỹ Tết có bao nhiêu rồi', 'quy tet con bao nhieu']:
    ask(q, so(goal('g-tet')))
ask('quỹ tết còn thiếu bao nhiêu', so(10_000_000 - goal('g-tet')))
ask('quỹ khẩn cấp có bao nhiêu', so(goal('g-kc')))
ask('các quỹ có bao nhiêu', so(goal('g-tet') + goal('g-kc')))
ask('quỹ mua xe còn bao nhiêu', {'khong_thay': True})

# L. Vay nợ
lent = debt_left('d-minh') + debt_left('d-nam') + max(0, debt_left('d-hung'))
for q in ['ai nợ tôi', 'Ai đang nợ mình?', 'ai con no toi']:
    ask(q, so(lent))
for q in ['tôi còn nợ bao nhiêu', 'mình đang nợ ai']:
    ask(q, so(debt_left('d-lan')))

# M. Câu bẫy: chữ "con", ngày, tháng, hai danh mục, đếm lần
ask('tiền học của con bao nhiêu', so(expense('this_month', 'hoc-tap')))
ask('tháng này chi cho con bao nhiêu', so(note_sum('this_month', 'con')))
ask('tháng này học phí con bao nhiêu', so(note_sum('this_month', 'học phí con')))
day, amount = by_day('this_month')
ask('tháng này tiêu nhiều nhất vào ngày nào', so(amount, chu=[dm(day)]))
ask('ngày nào tháng này chi nhiều nhất', so(amount, chu=[dm(day)]))
day, amount = by_day('last_month')
ask('tháng trước ngày nào tiêu nhiều nhất', so(amount, chu=[dm(day)]))
month, amount = by_month(2026)
ask('tháng nào tiêu nhiều nhất', so(amount, chu=[f'tháng {int(month[5:])}']))
ask('năm nay tháng nào tiêu nhiều nhất', so(amount, chu=[f'tháng {int(month[5:])}']))
ask('tháng này chi bao nhiêu cho mua sắm và học tập', so(expense('this_month', 'mua-sam'), expense('this_month', 'hoc-tap')))
ask('tháng này ăn uống và đi lại hết bao nhiêu', so(expense('this_month', 'an-uong'), expense('this_month', 'di-lai')))
ask('tháng trước tiêu cho ăn uống với cà phê bao nhiêu', so(expense('last_month', 'an-uong'), expense('last_month', 'ca-phe')))

# M2. Thêm biến thể của các loại mới (không dấu, cách nói khác)
ask('tháng này mua sữa bao nhiêu', so(note_sum('this_month', 'sữa cho con')))
ask('tháng này uống trà sữa mấy ly', so(note_count('this_month', 'trà sữa')))
ask('tháng này mua sắm với giải trí hết bao nhiêu', so(expense('this_month', 'mua-sam'), expense('this_month', 'giai-tri')))
ask('lương và thưởng tháng trước bao nhiêu', so(income('last_month', 'luong'), income('last_month', 'thuong')))
ask('thang nay chi bao nhieu cho mua sam va hoc tap', so(expense('this_month', 'mua-sam'), expense('this_month', 'hoc-tap')))
day, amount = by_day('this_week')
ask('tuần này ngày nào tiêu nhiều nhất', so(amount, chu=[dm(day)]))
day, amount = by_day('this_month')
ask('thang nay ngay nao tieu nhieu nhat', so(amount, chu=[dm(day)]))
ask('tháng này có vượt kế hoạch không', so(flex_left(), chu=['chưa vượt']))
ask('mua sam co vuot han muc khong', so(LIMITS['mua-sam'] - cat_spend_month('mua-sam'), chu=['chưa vượt']))
now, before = compare('this_month', 'last_month')
ask('tháng này tiêu nhiều hơn tháng trước bao nhiêu', so(abs(now - before)))
ask('tháng này ít hơn tháng trước bao nhiêu', so(abs(now - before)))
ask('hom qua an uong het bao nhieu', so(expense('yesterday', 'an-uong')))
ask('hôm qua chi gì nhiều nhất', so(by_cat('yesterday')[0][0], chu=[CAT_NAME[by_cat('yesterday')[0][1]]]))
ask('năm nay chi nhiều nhất cho gì', so(by_cat('this_year')[0][0], chu=[CAT_NAME[by_cat('this_year')[0][1]]]))
ask('tháng này tốn bao nhiêu tiền cafe', so(note_sum('this_month', 'cafe')))

# N. Câu có đáp án nhưng có thể nằm ngoài các loại app hiểu: đáp án là số đúng; app nói chưa hiểu thì là trượt an toàn
ask('quý này tiêu bao nhiêu', so(expense((dt.date(2026, 10, 1), dt.date(2026, 12, 31)))))
ask('năm 2024 chi bao nhiêu', so(0))
ask('hai tuần qua tiêu bao nhiêu', so(expense((TODAY - D(days=13), TODAY))))
v, c = by_cat('this_month')[-1]
ask('tháng này chi ít nhất cho gì', so(v, chu=[CAT_NAME[c]]))
ask('tháng này có khoản nào trên 1 triệu không', so(5_000_000, 2_000_000, 1_200_000))
ask('tuần trước nữa chi bao nhiêu', so(expense((WEEK_START - D(days=14), WEEK_START - D(days=8)))))
ask('thứ 7 tuần trước tiêu bao nhiêu', so(expense((WEEK_START - D(days=2), WEEK_START - D(days=2)))))
ask('tháng này góp quỹ bao nhiêu', so(sum(t['amount'] for t in TXS if t['kind'] == 'save' and in_p(t, 'this_month'))))
ask('tháng này cho vay bao nhiêu', so(sum(t['amount'] for t in TXS if t['kind'] == 'lend' and in_p(t, 'this_month'))))
ask('chuyển tiền giữa các ví tháng này bao nhiêu', so(sum(t['amount'] for t in TXS if t['kind'] == 'transfer' and in_p(t, 'this_month'))))
ask('tháng 12 năm ngoái tiêu bao nhiêu', so(0))
ask('tháng này thu nhập nhiều nhất từ đâu', so(income('this_month', 'luong'), chu=['Lương']))
ask('khoản thu lớn nhất tháng này', so(max(t['amount'] for t in TXS if t['kind'] == 'income' and in_p(t, 'this_month'))))
a, b = elapsed('this_month')
ask('tháng này trung bình mỗi ngày thu bao nhiêu', so(round_half_up(income('this_month') / ((b - a).days + 1))))
ask('Minh còn nợ tôi bao nhiêu', so(debt_left('d-minh')))

# O. Ngoài khả năng: phải nói chưa hiểu, không đưa ra số
for q in [
    'thời tiết hôm nay thế nào',
    'tôi bao nhiêu tuổi',
    'tháng sau tiêu bao nhiêu',
    'năm sau tiêu bao nhiêu',
    'tháng này có nên mua xe không',
    'tháng này tiết kiệm được bao nhiêu',
    'giá vàng hôm nay bao nhiêu',
    'làm sao để tiết kiệm',
    'hôm nay ngày mấy',
    'mấy giờ rồi',
    'mỗi tháng nên tiêu bao nhiêu',
    'tôi có giàu không',
    'cả năm ngoái tháng nào chi ít nhất',
    'ngày mai tiêu bao nhiêu',
]:
    ask(q, CHUA_HIEU)

# ---------- Ghi file ----------
settings = {
    'id': 'app', 'installedAt': int(dt.datetime(2026, 8, 25).timestamp() * 1000), 'mutedRules': [], 'onboardingDone': True, 'lastKind': 'expense',
    'schemaVersion': 5, 'walletOpening': OPENING,
}
data = {
    'app': 'orbit', 'version': 3, 'exportedAt': int(dt.datetime(2026, 11, 20, 21, 0).timestamp() * 1000),
    'data': {
        'transactions': TXS, 'categories': CATEGORIES, 'monthPlans': PLANS, 'dayMarks': [], 'quickAdds': [], 'recurrings': [], 'debts': DEBTS,
        'goals': GOALS, 'insightLogs': [], 'settings': [settings], 'habits': [], 'habitLogs': [], 'splits': SPLITS, 'splitGroups': [],
    },
}
out = {'nguon': 'Bộ chỉnh: dữ liệu và đáp án dựng bằng bench/hoi-dap/tao-bo-1.py (tính độc lập, không gọi mã của app)', 'today': iso(TODAY), 'data': data, 'cau': Q}
path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bo-1.json')
with open(path, 'w', encoding='utf-8') as f:
    json.dump(out, f, ensure_ascii=False, indent=1)
    f.write('\n')
print(f'{len(Q)} câu, {len(TXS)} giao dịch → {path}')
