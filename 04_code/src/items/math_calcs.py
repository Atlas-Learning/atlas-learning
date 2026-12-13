"""Générateurs de calcul des maths K-12 (phase H, décision du 2026-12-13).

Chaque fonction produit des questions DÉTERMINISTES (graine fixe par compétence et gabarit) :
le code calcule la bonne réponse et construit les distracteurs à partir d'erreurs typiques.
Aucun appel d'IA (invariant 2). Utilisées par `subject_bank` (gabarit `calc`, `fn` + `params`).

Signature : f(n, rng, **params) → liste de (énoncé (en, ar), réponse (en, ar), distracteurs [(en, ar)]).
Chiffres occidentaux 0-9 dans les deux langues ; expressions mathématiques de gauche à droite.
"""
from __future__ import annotations

import math
import random
from fractions import Fraction
from typing import Callable, Dict, List, Optional, Sequence, Tuple

Pair = Tuple[str, str]
Row = Tuple[Pair, Pair, List[Pair]]
MINUS = "−"


def fmt(x) -> str:
    """Nombre lisible : entier, décimal sans zéros inutiles, fraction a/b ; signe moins typographique."""
    if isinstance(x, str):
        return x
    if isinstance(x, Fraction):
        if x.denominator == 1:
            return fmt(x.numerator)
        s = f"{abs(x.numerator)}/{x.denominator}"
        return (MINUS + s) if x < 0 else s
    if isinstance(x, float):
        if abs(x - round(x)) < 1e-9:
            x = int(round(x))
        else:
            s = f"{x:.4f}".rstrip("0").rstrip(".")
            return s.replace("-", MINUS)
    if isinstance(x, int):
        s = f"{abs(x):,}" if abs(x) >= 10000 else str(abs(x))
        return (MINUS + s) if x < 0 else s
    return str(x)


def cf(k: int) -> str:
    """Coefficient devant une variable : 1 → « », −1 → « − »."""
    return "" if k == 1 else (MINUS if k == -1 else fmt(k))


def P(x, uen: str = "", uar: str = "") -> Pair:
    v = fmt(x)
    return (f"{v} {uen}".strip(), f"{v} {uar}".strip())


def near(ans, extra: Sequence = (), *, positive: bool = True, k: int = 3) -> List:
    """Distracteurs numériques : erreurs proposées d'abord, puis voisins plausibles."""
    out: List = []
    cands = list(extra)
    if isinstance(ans, (int, Fraction)) or (isinstance(ans, float)):
        step = 1 if isinstance(ans, int) else (Fraction(1, 2) if isinstance(ans, Fraction) else 0.5)
        cands += [ans + step, ans - step, ans + 10 * step, ans * 2, ans - 10 * step, ans + 2 * step]
    for c in cands:
        if isinstance(ans, float) and isinstance(c, (int, float)):
            c = round(float(c), 4)
        if fmt(c) == fmt(ans) or any(fmt(c) == fmt(o) for o in out):
            continue
        if positive and isinstance(c, (int, float, Fraction)) and c < 0:
            continue
        out.append(c)
        if len(out) >= k:
            break
    return out


def R(en: str, ar: str, ans, wrong: Sequence, uen: str = "", uar: str = "", fig: Optional[dict] = None):
    """Une question. `fig` (phase I, I2) : spec d'une figure de `figure_gen`, construite avec les
    mêmes nombres que la réponse ; elle ne consomme pas le générateur aléatoire."""
    row = ((en, ar), P(ans, uen, uar), [P(w, uen, uar) for w in wrong])
    return row + (fig,) if fig else row


def _collect(n: int, rng: random.Random, make: Callable[[random.Random], Row], tries: int = 200) -> List[Row]:
    rows, seen = [], set()
    for _ in range(tries):
        if len(rows) >= n:
            break
        r = make(rng)
        if r is None or r[0][0] in seen or len(r[2]) < 2:
            continue
        seen.add(r[0][0])
        rows.append(r)
    return rows


OPS = {"+": ("+", "+"), "-": (MINUS, MINUS), "x": ("×", "×"), "/": ("÷", "÷")}


# --- nombres et opérations ---------------------------------------------------------------

def count_objects(n, rng, max=10, symbol="★"):
    def mk(r):
        k = r.randint(3, max)
        s = symbol * k
        return R(f"How many {symbol} are there?  {s}", f"كم {symbol} يوجد هنا؟  {s}", k, near(k))
    return _collect(n, rng, mk)


def compare_two(n, rng, lo=1, hi=100):
    def mk(r):
        a, b = r.sample(range(lo, hi + 1), 2)
        g = max(a, b)
        return (( f"Which number is greater: {fmt(a)} or {fmt(b)}?", f"أي العددين أكبر: {fmt(a)} أم {fmt(b)}؟"),
                P(g), [P(min(a, b)), ("They are equal", "متساويان")])
    return _collect(n, rng, mk)


def next_number(n, rng, lo=1, hi=100, step=1):
    def mk(r):
        a = r.randint(lo, hi - step)
        if r.random() < 0.5:
            return R(f"What number comes just after {fmt(a)}?", f"ما العدد الذي يأتي مباشرة بعد {fmt(a)}؟", a + step,
                     near(a + step, [a - step, a, a + 10]))
        a = max(a, lo + step)
        return R(f"What number comes just before {fmt(a)}?", f"ما العدد الذي يأتي مباشرة قبل {fmt(a)}؟", a - step,
                 near(a - step, [a + step, a, a - 10]))
    return _collect(n, rng, mk)


def arith(n, rng, op="+", a=(1, 10), b=(1, 10), regroup=None):
    def mk(r):
        x, y = r.randint(*a), r.randint(*b)
        if op == "-" and y > x:
            x, y = y, x
        if op == "/":
            q = r.randint(*b)
            y = r.randint(max(2, a[0]), max(2, a[1]))
            x = q * y
        if regroup is not None and op in "+-":
            carry = any(((x // 10 ** i) % 10 + (y // 10 ** i) % 10) >= 10 for i in range(4)) if op == "+" else \
                any(((x // 10 ** i) % 10) < ((y // 10 ** i) % 10) for i in range(4))
            if carry != regroup:
                return None
        ans = {"+": x + y, "-": x - y, "x": x * y, "/": x // y if y else 0}[op]
        wrong = []
        if op == "+":
            no_carry = int("".join(str(((x // 10 ** i) % 10 + (y // 10 ** i) % 10) % 10) for i in range(len(str(max(x, y))) - 1, -1, -1)))
            wrong = [no_carry, x - y if x > y else ans + 10]
        elif op == "-":
            wrong = [abs(int("".join(str(abs((x // 10 ** i) % 10 - (y // 10 ** i) % 10)) for i in range(len(str(x)) - 1, -1, -1)))), x + y]
        elif op == "x":
            wrong = [x + y, ans + x, ans - y]
        else:
            wrong = [ans + 1, x - y, ans * 2]
        e, a_ = OPS[op]
        return R(f"What is {fmt(x)} {e} {fmt(y)}?", f"ما ناتج {fmt(x)} {a_} {fmt(y)}؟", ans, near(ans, wrong))
    return _collect(n, rng, mk)


def missing_operand(n, rng, op="+", hi=20):
    def mk(r):
        if op == "+":
            x, y = r.randint(1, hi // 2), r.randint(1, hi // 2)
            return R(f"What number makes this true?  {x} + □ = {x + y}", f"ما العدد الذي يجعل العبارة صحيحة؟  {x} + □ = {x + y}",
                     y, near(y, [x + y, x, x + 2 * y]))
        x, y = r.randint(2, 10), r.randint(2, 10)
        return R(f"What number makes this true?  □ × {y} = {x * y}", f"ما العدد الذي يجعل العبارة صحيحة؟  □ × {y} = {x * y}",
                 x, near(x, [x * y - y, y, x + y]))
    return _collect(n, rng, mk)


def place_value(n, rng, digits=3, ask="value"):
    def mk(r):
        num = r.randint(10 ** (digits - 1), 10 ** digits - 1)
        s = str(num)
        pos = r.randrange(len(s))
        d = int(s[pos])
        if d == 0:
            return None
        power = len(s) - pos - 1
        if ask == "tens":
            return R(f"How many tens are in {fmt(num)}?", f"كم عشرة في العدد {fmt(num)}؟", num // 10,
                     near(num // 10, [num % 10, num // 100, (num // 10) % 10]))
        val = d * 10 ** power
        wrong = [d, d * 10 ** (power + 1), d * 10 ** max(0, power - 1)]
        return R(f"What is the value of the digit {d} in {fmt(num)}?", f"ما قيمة الرقم {d} في العدد {fmt(num)}؟",
                 val, near(val, wrong))
    return _collect(n, rng, mk)


def round_to(n, rng, digits=3, to=10):
    def mk(r):
        num = r.randint(10 ** (digits - 1), 10 ** digits - 1)
        if num % to == 0:
            return None
        ans = int(math.floor(num / to + 0.5)) * to
        down, up = (num // to) * to, (num // to + 1) * to
        wrong = [down if ans == up else up, ans + to, num]
        place = {10: ("ten", "عشرة"), 100: ("hundred", "مئة"), 1000: ("thousand", "ألف")}[to]
        return R(f"Round {fmt(num)} to the nearest {place[0]}.", f"قرّب العدد {fmt(num)} إلى أقرب {place[1]}.", ans, near(ans, wrong))
    return _collect(n, rng, mk)


def skip_count(n, rng, steps=(2, 5, 10)):
    def mk(r):
        st = r.choice(list(steps))
        a = st * r.randint(1, 15)
        seq = [a + st * i for i in range(4)]
        ans = a + st * 4
        return R(f"Count on by {st}s: {', '.join(map(fmt, seq))}, … What comes next?",
                 f"عُدّ بإضافة {st} في كل مرة: {'، '.join(map(fmt, seq))}، … ما العدد التالي؟",
                 ans, near(ans, [ans + 1, ans - 1, ans + st]))
    return _collect(n, rng, mk)


def money_total(n, rng):
    def mk(r):
        notes = r.choice([5, 10, 20, 50])
        k_notes, k_coins = r.randint(1, 3), r.randint(1, 4)
        ans = notes * k_notes + k_coins
        return R(f"You have {k_notes} notes of {notes} dirhams and {k_coins} coins of 1 dirham. How many dirhams in all?",
                 f"معك {k_notes} أوراق نقدية من فئة {notes} دراهم و{k_coins} قطع نقدية من فئة درهم واحد. كم درهمًا معك في المجموع؟",
                 ans, near(ans, [notes * k_notes, notes + k_coins, ans + notes]), "AED", "درهم")
    return _collect(n, rng, mk)


def clock_after(n, rng, step=60):
    def mk(r):
        h = r.randint(1, 11)
        m = 0 if step == 60 else r.randrange(0, 60, step)
        add = r.choice([1, 2, 3]) * 60 if step == 60 else r.choice([15, 20, 30, 45, 50])
        t = h * 60 + m + add
        nh, nm = (t // 60 - 1) % 12 + 1, t % 60

        def hm(hh, mm):
            return f"{hh}:{mm:02d}"
        ans = hm(nh, nm)
        wrong = [hm(h, (m + add) % 60), hm((nh % 12) + 1, nm), hm(nh, (nm + 15) % 60)]
        dur_en = f"{add // 60} hours" if step == 60 else f"{add} minutes"
        dur_ar = f"{add // 60} ساعات" if step == 60 else f"{add} دقيقة"
        if step == 60 and add == 60:
            dur_en, dur_ar = "1 hour", "ساعة واحدة"
        if step == 60 and add == 120:
            dur_ar = "ساعتين"
        return R(f"It is {hm(h, m)}. What time will it be in {dur_en}?", f"الساعة الآن {hm(h, m)}. كم ستكون الساعة بعد {dur_ar}؟",
                 ans, [w for w in wrong if w != ans], fig={"kind": "clock", "h": h, "m": m})
    return _collect(n, rng, mk)


def elapsed_time(n, rng):
    def mk(r):
        h, m = r.randint(7, 11), r.randrange(0, 60, 5)
        d = r.choice([25, 35, 40, 45, 50, 55, 65, 75])
        t = h * 60 + m + d
        s, e = f"{h}:{m:02d}", f"{t // 60}:{t % 60:02d}"
        return R(f"A lesson starts at {s} and ends at {e}. How long is the lesson?",
                 f"يبدأ الدرس الساعة {s} وينتهي الساعة {e}. كم مدة الدرس؟", d, near(d, [d + 10, d - 5, d + 40]),
                 "minutes", "دقيقة")
    return _collect(n, rng, mk)


UNITS = {
    "m_cm": (100, "metres", "centimetres", "أمتار", "سنتيمترات"),
    "km_m": (1000, "kilometres", "metres", "كيلومترات", "أمتار"),
    "kg_g": (1000, "kilograms", "grams", "كيلوغرامات", "غرامات"),
    "l_ml": (1000, "litres", "millilitres", "لترات", "مليلترات"),
    "h_min": (60, "hours", "minutes", "ساعات", "دقائق"),
}


def convert_units(n, rng, pairs=("m_cm",), hi=9):
    def mk(r):
        f, big_en, small_en, big_ar, small_ar = UNITS[r.choice(list(pairs))]
        k = r.randint(2, hi)
        ans = k * f
        return R(f"How many {small_en} are in {k} {big_en}?", f"كم {small_ar} في {k} {big_ar}؟", ans,
                 near(ans, [k * f // 10, k * f * 10, k + f]))
    return _collect(n, rng, mk)


def data_table(n, rng):
    items = [("apples", "تفاح"), ("oranges", "برتقال"), ("dates", "تمر"), ("bananas", "موز"), ("mangoes", "مانجو")]

    def mk(r):
        a, b, c = r.sample(items, 3)
        va, vb, vc = r.sample(range(4, 30), 3)
        hi_, lo_ = (a, va), (b, vb)
        if vb > va:
            hi_, lo_ = (b, vb), (a, va)
        d = hi_[1] - lo_[1]
        tab_en = f"{a[0]}: {va}, {b[0]}: {vb}, {c[0]}: {vc}"
        tab_ar = f"{a[1]}: {va}، {b[1]}: {vb}، {c[1]}: {vc}"
        return R(f"A class counts fruit — {tab_en}. How many more {hi_[0][0]} than {lo_[0][0]}?",
                 f"عدّ صفٌّ الفواكه — {tab_ar}. كم يزيد عدد {hi_[0][1]} على عدد {lo_[0][1]}؟",
                 d, near(d, [va + vb, hi_[1], d + vc]))
    return _collect(n, rng, mk)


def equal_groups(n, rng):
    def mk(r):
        g, k = r.randint(2, 9), r.randint(2, 9)
        return R(f"There are {g} bags with {k} dates in each bag. How many dates are there?",
                 f"هناك {g} أكياس في كل كيس {k} تمرات. كم تمرة في المجموع؟", g * k, near(g * k, [g + k, g * k + k, g * k - g]))
    return _collect(n, rng, mk)


def distributive(n, rng):
    def mk(r):
        a, b = r.randint(3, 9), r.randint(6, 9)
        c = r.randint(2, b - 2)
        return R(f"Complete: {a} × {b} = {a} × {c} + {a} × □", f"أكمل: {a} × {b} = {a} × {c} + {a} × □",
                 b - c, near(b - c, [b, c, a]))
    return _collect(n, rng, mk)


def pattern_rule(n, rng):
    def mk(r):
        start, add = r.randint(1, 20), r.randint(2, 12)
        k = r.randint(5, 8)
        ans = start + add * (k - 1)
        return R(f"A pattern starts at {start} and the rule is “add {add}”. What is term number {k}?",
                 f"نمط يبدأ بالعدد {start} وقاعدته «أضف {add}». ما الحد رقم {k}؟", ans,
                 near(ans, [start + add * k, ans - add, start * add]))
    return _collect(n, rng, mk)


def decimal_from_fraction(n, rng):
    def mk(r):
        if r.random() < 0.5:
            k = r.randint(1, 9)
            return R(f"Write {k}/10 as a decimal.", f"اكتب {k}/10 في صورة عدد عشري.", f"0.{k}", [f"0.0{k}", f"{k}.0", f"0.{k}0{k}"])
        k = r.randint(11, 99)
        if k % 10 == 0:
            return None
        return R(f"Write {k}/100 as a decimal.", f"اكتب {k}/100 في صورة عدد عشري.", f"0.{k}", [f"{k / 10:g}", f"0.0{k}", f"{k}.0"])
    return _collect(n, rng, mk)


def powers_of_ten(n, rng):
    def mk(r):
        x = round(r.randint(11, 999) / 10, 1)
        p = r.choice([10, 100, 1000])
        if r.random() < 0.5:
            ans = round(x * p, 4)
            return R(f"What is {fmt(x)} × {p}?", f"ما ناتج {fmt(x)} × {p}؟", ans, near(ans, [x * p / 10, x * p * 10, x + p], positive=True))
        ans = round(x / p, 5)
        return R(f"What is {fmt(x)} ÷ {p}?", f"ما ناتج {fmt(x)} ÷ {p}؟", ans, near(ans, [x / p * 10, x / p / 10, x * p]))
    return _collect(n, rng, mk)


def decimal_arith(n, rng, op="+"):
    def mk(r):
        a, b = round(r.randint(11, 999) / 100, 2), round(r.randint(11, 499) / 100, 2)
        if op == "-" and b > a:
            a, b = b, a
        if op == "x":
            a, b = round(r.randint(11, 99) / 10, 1), r.randint(2, 9)
            ans = round(a * b, 2)
            wrong = [round(a * b / 10, 2), round(a * b * 10, 1), round(a + b, 1)]
        elif op == "/":
            b = r.randint(2, 9)
            q = round(r.randint(11, 99) / 10, 1)
            a = round(q * b, 2)
            ans = q
            wrong = [round(q * 10, 1), round(q / 10, 2), round(a - b, 2)]
        else:
            ans = round(a + b, 2) if op == "+" else round(a - b, 2)
            wrong = [round(ans + 1, 2), round(ans / 10, 3), round(ans + 0.1, 2)]
        e, ar = OPS[op]
        return R(f"What is {fmt(a)} {e} {fmt(b)}?", f"ما ناتج {fmt(a)} {ar} {fmt(b)}؟", ans, near(ans, wrong))
    return _collect(n, rng, mk)


def order_ops(n, rng):
    def mk(r):
        a, b, c = r.randint(2, 9), r.randint(2, 9), r.randint(2, 9)
        if r.random() < 0.5:
            ans = a + b * c
            return R(f"What is {a} + {b} × {c}?", f"ما ناتج {a} + {b} × {c}؟", ans, near(ans, [(a + b) * c, a * b + c, ans + 1]))
        ans = (a + b) * c
        return R(f"What is ({a} + {b}) × {c}?", f"ما ناتج ({a} + {b}) × {c}؟", ans, near(ans, [a + b * c, a * b * c, ans - c]))
    return _collect(n, rng, mk)


def frac(x: Fraction) -> str:
    return fmt(x)


def fraction_mult(n, rng, whole=False):
    def mk(r):
        a = Fraction(r.randint(1, 5), r.randint(2, 6))
        if a.numerator >= a.denominator:
            return None
        if whole:
            k = r.choice([x for x in range(2, 13) if x % a.denominator == 0] or [a.denominator * 2])
            ans = a * k
            return R(f"What is {frac(a)} × {k}?", f"ما ناتج {frac(a)} × {k}؟", ans,
                     near(ans, [Fraction(a.numerator * k, a.denominator * k), Fraction(a.numerator + k, a.denominator), ans + 1]))
        b = Fraction(r.randint(1, 5), r.randint(2, 6))
        if b.numerator >= b.denominator:
            return None
        ans = a * b
        return R(f"What is {frac(a)} × {frac(b)}?", f"ما ناتج {frac(a)} × {frac(b)}؟", ans,
                 near(ans, [Fraction(a.numerator + b.numerator, a.denominator + b.denominator), a + b, a / b]))
    return _collect(n, rng, mk)


def fraction_div(n, rng, unit=True):
    def mk(r):
        if unit:
            d, k = r.randint(2, 6), r.randint(2, 6)
            if r.random() < 0.5:
                ans = Fraction(1, d * k)
                return R(f"What is 1/{d} ÷ {k}?", f"ما ناتج 1/{d} ÷ {k}؟", ans, near(ans, [Fraction(k, d), Fraction(1, d + k), Fraction(d, k)]))
            ans = k * d
            return R(f"What is {k} ÷ 1/{d}?", f"ما ناتج {k} ÷ 1/{d}؟", ans, near(ans, [Fraction(k, d), k + d, ans + d]))
        a = Fraction(r.randint(1, 7), r.randint(2, 8))
        b = Fraction(r.randint(1, 5), r.randint(2, 6))
        if a.numerator >= a.denominator or b.numerator >= b.denominator:
            return None
        ans = a / b
        return R(f"What is {frac(a)} ÷ {frac(b)}?", f"ما ناتج {frac(a)} ÷ {frac(b)}؟", ans, near(ans, [a * b, b / a, a - b]))
    return _collect(n, rng, mk)


def ratio_missing(n, rng):
    def mk(r):
        a, b, k = r.randint(1, 9), r.randint(2, 9), r.randint(2, 6)
        if a == b:
            return None
        return R(f"Complete the equivalent ratio:  {a} : {b} = {a * k} : ?", f"أكمل النسبة المتكافئة:  {a} : {b} = {a * k} : ?",
                 b * k, near(b * k, [b + k, a * k + (b - a), b * k + k]))
    return _collect(n, rng, mk)


def unit_rate(n, rng):
    def mk(r):
        q, p = r.randint(2, 9), r.randint(2, 12)
        tot = q * p
        return R(f"{q} pens cost {tot} dirhams. How much does 1 pen cost?", f"ثمن {q} أقلام {tot} درهمًا. كم ثمن القلم الواحد؟",
                 p, near(p, [tot - q, tot + q, q]), "AED", "درهم")
    return _collect(n, rng, mk)


def percent_of(n, rng):
    def mk(r):
        p = r.choice([10, 20, 25, 50, 75, 5, 15, 30, 40])
        base = r.choice([20, 40, 60, 80, 100, 120, 200, 240, 300, 400])
        ans = Fraction(p * base, 100)
        if ans.denominator != 1:
            return None
        ans = int(ans)
        return R(f"What is {p}% of {base}?", f"كم يساوي {p}% من {base}؟", ans, near(ans, [base - ans, p, ans * 10]))
    return _collect(n, rng, mk)


def percent_change(n, rng):
    def mk(r):
        kind = r.choice(["off", "vat", "up"])
        if kind == "vat":
            price = r.choice([20, 40, 60, 80, 100, 120, 200, 300, 400])
            ans = price * 105 // 100 if price * 105 % 100 == 0 else None
            if ans is None:
                return None
            return R(f"A toy costs {price} dirhams before 5% VAT. What is the price with VAT?",
                     f"ثمن لعبة {price} درهمًا قبل ضريبة القيمة المضافة 5%. كم ثمنها مع الضريبة؟",
                     ans, near(ans, [price + 5, price * 5 // 100, price - price * 5 // 100]), "AED", "درهم")
        p = r.choice([10, 20, 25, 50])
        price = r.choice([40, 80, 100, 120, 200, 240, 400])
        cut = price * p // 100
        if price * p % 100:
            return None
        if kind == "off":
            return R(f"A bag costs {price} dirhams. It is {p}% off. What is the new price?",
                     f"ثمن حقيبة {price} درهمًا وعليها خصم {p}%. ما ثمنها الجديد؟",
                     price - cut, near(price - cut, [cut, price - p, price + cut]), "AED", "درهم")
        return R(f"A price of {price} dirhams goes up by {p}%. What is the new price?",
                 f"ارتفع سعر قيمته {price} درهمًا بنسبة {p}%. ما السعر الجديد؟",
                 price + cut, near(price + cut, [price + p, price - cut, cut]), "AED", "درهم")
    return _collect(n, rng, mk)


def integers_compare(n, rng):
    def mk(r):
        if r.random() < 0.5:
            a, b = r.sample(range(-20, 21), 2)
            return ((f"Which number is greater: {fmt(a)} or {fmt(b)}?", f"أي العددين أكبر: {fmt(a)} أم {fmt(b)}؟"),
                    P(max(a, b)), [P(min(a, b)), ("They are equal", "متساويان")])
        a = r.randint(-30, -2)
        return R(f"What is the absolute value |{fmt(a)}|?", f"ما القيمة المطلقة |{fmt(a)}|؟", -a, near(-a, [a, 0, -a + 1], positive=False))
    return _collect(n, rng, mk)


def integer_ops(n, rng):
    def mk(r):
        a, b = r.randint(-12, 12), r.randint(-12, 12)
        if 0 in (a, b):
            return None
        op = r.choice(["+", "-", "x", "/"])
        if op == "/":
            a = a * b
        ans = {"+": a + b, "-": a - b, "x": a * b, "/": a // b}[op]
        e, ar = OPS[op]
        sb = f"({fmt(b)})" if b < 0 else fmt(b)
        return R(f"What is {fmt(a)} {e} {sb}?", f"ما ناتج {fmt(a)} {ar} {sb}؟", ans, near(ans, [-ans, abs(a) + abs(b), ans + 2], positive=False))
    return _collect(n, rng, mk)


def rational_ops(n, rng):
    def mk(r):
        a, b = round(r.randint(-90, 90) / 4, 2), round(r.randint(-90, 90) / 4, 2)
        if 0 in (a, b):
            return None
        op = r.choice(["+", "-"])
        ans = round(a + b if op == "+" else a - b, 2)
        e, ar = OPS[op]
        sb = f"({fmt(b)})" if b < 0 else fmt(b)
        return R(f"What is {fmt(a)} {e} {sb}?", f"ما ناتج {fmt(a)} {ar} {sb}؟", ans, near(ans, [-ans, round(abs(a) + abs(b), 2), round(ans + 1, 2)], positive=False))
    return _collect(n, rng, mk)


def mean_median(n, rng):
    def mk(r):
        k = r.choice([5, 5, 7])
        data = sorted(r.randint(1, 20) for _ in range(k))
        what = r.choice(["mean", "median", "range", "mode"])
        if what == "mean":
            if sum(data) % k:
                return None
            ans = sum(data) // k
        elif what == "median":
            ans = data[k // 2]
        elif what == "range":
            ans = data[-1] - data[0]
        else:
            c = {x: data.count(x) for x in data}
            top = max(c.values())
            if top == 1 or list(c.values()).count(top) > 1:
                return None
            ans = max(c, key=c.get)
        lab = {"mean": ("mean", "الوسط الحسابي"), "median": ("median", "الوسيط"), "range": ("range", "المدى"), "mode": ("mode", "المنوال")}[what]
        shuffled = data[:]
        r.shuffle(shuffled)
        ds = ", ".join(map(str, shuffled))
        others = [sum(data) // k, data[k // 2], data[-1] - data[0], data[0]]
        return R(f"Data: {ds}. What is the {lab[0]}?", f"البيانات: {ds.replace(', ', '، ')}. ما {lab[1]}؟", ans, near(ans, [o for o in others if o != ans]))
    return _collect(n, rng, mk)


def probability_simple(n, rng):
    def mk(r):
        a, b = r.randint(1, 9), r.randint(1, 9)
        ans = Fraction(a, a + b)
        return R(f"A bag has {a} red balls and {b} blue balls. You pick one without looking. What is the probability it is red?",
                 f"في كيس {a} كرات حمراء و{b} كرات زرقاء. تسحب كرة دون أن تنظر. ما احتمال أن تكون حمراء؟",
                 ans, near(ans, [Fraction(a, b) if b != a else Fraction(1, 1), Fraction(b, a + b), Fraction(1, a + b)]))
    return _collect(n, rng, mk)


def probability_compound(n, rng):
    cases = [
        ("You toss a coin twice. What is the probability of two heads?", "ترمي قطعة نقود مرتين. ما احتمال ظهور الصورة في المرتين؟", Fraction(1, 4), [Fraction(1, 2), Fraction(1, 3), Fraction(3, 4)]),
        ("You roll two dice. What is the probability that the sum is 7?", "ترمي حجري نرد. ما احتمال أن يكون المجموع 7؟", Fraction(1, 6), [Fraction(7, 36), Fraction(1, 12), Fraction(1, 2)]),
        ("You roll two dice. What is the probability of a double six?", "ترمي حجري نرد. ما احتمال ظهور ستة في الحجرين؟", Fraction(1, 36), [Fraction(1, 6), Fraction(1, 12), Fraction(2, 36)]),
        ("You roll one die and toss one coin. What is the probability of a 3 and heads?", "ترمي حجر نرد وقطعة نقود. ما احتمال ظهور 3 والصورة؟", Fraction(1, 12), [Fraction(1, 6), Fraction(1, 8), Fraction(2, 3)]),
        ("You roll two dice. What is the probability that the sum is 2?", "ترمي حجري نرد. ما احتمال أن يكون المجموع 2؟", Fraction(1, 36), [Fraction(1, 18), Fraction(1, 6), Fraction(2, 11)]),
        ("You toss a coin three times. What is the probability of three tails?", "ترمي قطعة نقود ثلاث مرات. ما احتمال ظهور الكتابة في المرات الثلاث؟", Fraction(1, 8), [Fraction(1, 6), Fraction(3, 8), Fraction(1, 3)]),
    ]
    return [R(e, a, ans, w) for e, a, ans, w in cases[:n]]


# --- algèbre ----------------------------------------------------------------------------

def evaluate_expr(n, rng):
    def mk(r):
        a, b, x = r.randint(2, 9), r.randint(1, 15), r.randint(2, 9)
        sign = r.choice(["+", "-"])
        ans = a * x + b if sign == "+" else a * x - b
        s = "+" if sign == "+" else MINUS
        return R(f"Find the value of {a}x {s} {b} when x = {x}.", f"أوجد قيمة {a}x {s} {b} عندما x = {x}.", ans,
                 near(ans, [a + x + b, a * (x + b), ans + a], positive=False))
    return _collect(n, rng, mk)


def one_step_eq(n, rng):
    def mk(r):
        x = r.randint(2, 15)
        if r.random() < 0.5:
            b = r.randint(2, 20)
            return R(f"Solve: x + {b} = {x + b}", f"حُلّ المعادلة: x + {b} = {x + b}", x, near(x, [x + 2 * b, b, x + b]))
        a = r.randint(2, 9)
        return R(f"Solve: {a}x = {a * x}", f"حُلّ المعادلة: {a}x = {a * x}", x, near(x, [a * x - a, a * x * a, a]))
    return _collect(n, rng, mk)


def two_step_eq(n, rng, distribute=False, both_sides=False):
    def mk(r):
        x = r.randint(-6, 12)
        a = r.randint(2, 7)
        b = r.randint(1, 12)
        if both_sides:
            c = r.randint(1, a - 1) if a > 1 else 1
            d = a * x + b - c * x
            return R(f"Solve: {a}x + {b} = {cf(c)}x + {fmt(d)}", f"حُلّ المعادلة: {a}x + {b} = {cf(c)}x + {fmt(d)}", x,
                     near(x, [-x, x + 1, Fraction(d - b, a + c)], positive=False))
        if distribute:
            rhs = a * (x - b)
            return R(f"Solve: {a}(x {MINUS} {b}) = {fmt(rhs)}", f"حُلّ المعادلة: {a}(x {MINUS} {b}) = {fmt(rhs)}", x,
                     near(x, [Fraction(rhs, a) - b, Fraction(rhs - b, a), -x], positive=False))
        rhs = a * x + b
        return R(f"Solve: {a}x + {b} = {fmt(rhs)}", f"حُلّ المعادلة: {a}x + {b} = {fmt(rhs)}", x,
                 near(x, [Fraction(rhs + b, a), Fraction(rhs, a), rhs - b], positive=False))
    return _collect(n, rng, mk)


def simplify_expr(n, rng):
    def mk(r):
        a, b, c = r.randint(2, 9), r.randint(1, 9), r.randint(1, 6)
        d, e = r.randint(1, 9), r.randint(1, 9)
        coef, const = a + b - c, d - e
        if coef == 0:
            return None

        def show(k, m):
            sc = "" if m == 0 else (f" + {m}" if m > 0 else f" {MINUS} {-m}")
            return f"{k}x{sc}"
        ans = show(coef, const)
        wrong = [show(a + b + c, d + e), show(coef + const, 0), show(a * b, const), f"{coef + const}x"]
        return (( f"Simplify: {a}x + {d} + {b}x {MINUS} {c}x {MINUS} {e}", f"بسّط: {a}x + {d} + {b}x {MINUS} {c}x {MINUS} {e}"),
                (ans, ans), [(w, w) for w in dict.fromkeys(wrong) if w != ans][:3])
    return _collect(n, rng, mk)


def exponent_laws(n, rng):
    def mk(r):
        b, m, k = r.randint(2, 9), r.randint(2, 7), r.randint(2, 6)
        kind = r.choice(["mul", "div", "pow", "eval"])
        if kind == "mul":
            return R(f"{b}^{m} × {b}^{k} = {b}^?", f"{b}^{m} × {b}^{k} = {b}^?", m + k, near(m + k, [m * k, m - k if m > k else m + k + 1, m]))
        if kind == "div":
            m = m + k
            return R(f"{b}^{m} ÷ {b}^{k} = {b}^?", f"{b}^{m} ÷ {b}^{k} = {b}^?", m - k, near(m - k, [m + k, Fraction(m, k), k]))
        if kind == "pow":
            return R(f"({b}^{m})^{k} = {b}^?", f"({b}^{m})^{k} = {b}^?", m * k, near(m * k, [m + k, m ** k, k]))
        e = r.randint(2, 4)
        b = r.randint(2, 5)
        return R(f"What is {b}^{e}?", f"ما قيمة {b}^{e}؟", b ** e, near(b ** e, [b * e, b + e, b ** (e - 1)]))
    return _collect(n, rng, mk)


def sci_notation(n, rng):
    def mk(r):
        mant = r.randint(11, 99)
        p = r.randint(3, 7)
        num = mant * 10 ** (p - 1)
        m = f"{mant / 10:g}"
        ans = f"{m} × 10^{p}"
        wrong = [f"{m} × 10^{p - 1}", f"{mant} × 10^{p}", f"{m} × 10^{p + 1}"]
        return ((f"Write {fmt(num)} in scientific notation.", f"اكتب العدد {fmt(num)} بالصيغة العلمية."), (ans, ans), [(w, w) for w in wrong])
    return _collect(n, rng, mk)


def square_roots(n, rng):
    def mk(r):
        if r.random() < 0.7:
            k = r.randint(4, 15)
            return R(f"What is √{k * k}?", f"ما قيمة √{k * k}؟", k, near(k, [k * k // 2, k + 1, k * 2]))
        k = r.randint(2, 6)
        return R(f"What is the cube root of {k ** 3}?", f"ما الجذر التكعيبي للعدد {k ** 3}؟", k, near(k, [k ** 3 // 3, k * k, k + 1]))
    return _collect(n, rng, mk)


def slope_two_points(n, rng):
    def mk(r):
        x1, y1 = r.randint(-5, 5), r.randint(-5, 5)
        m = r.choice([-3, -2, -1, 1, 2, 3, 4])
        dx = r.randint(1, 4)
        x2, y2 = x1 + dx, y1 + m * dx
        return R(f"What is the slope of the line through ({fmt(x1)}, {fmt(y1)}) and ({fmt(x2)}, {fmt(y2)})?",
                 f"ما ميل المستقيم المار بالنقطتين ({fmt(x1)}، {fmt(y1)}) و({fmt(x2)}، {fmt(y2)})؟",
                 m, near(m, [Fraction(dx, m * dx) if m else 1, -m, m * dx], positive=False),
                 fig=({"kind": "points", "p": [x1, y1], "q": [x2, y2]} if max(abs(x1), abs(y1), abs(x2), abs(y2)) <= 6 else None))
    return _collect(n, rng, mk)


def linear_function(n, rng):
    def mk(r):
        m, b = r.choice([-4, -3, -2, 2, 3, 4, 5]), r.randint(-9, 9)
        sb = "" if b == 0 else (f" + {b}" if b > 0 else f" {MINUS} {-b}")
        kind = r.choice(["eval", "intercept", "slope"])
        if kind == "eval":
            x = r.randint(-3, 5)
            ans = m * x + b
            return R(f"For y = {fmt(m)}x{sb}, what is y when x = {fmt(x)}?", f"في الدالة y = {fmt(m)}x{sb}، ما قيمة y عندما x = {fmt(x)}؟",
                     ans, near(ans, [m + x + b, m * x - b, -ans], positive=False))
        if kind == "intercept":
            return R(f"What is the y-intercept of y = {fmt(m)}x{sb}?", f"ما المقطع الصادي للمستقيم y = {fmt(m)}x{sb}؟", b,
                     near(b, [m, -b, b + m], positive=False))
        return R(f"What is the slope of y = {fmt(m)}x{sb}?", f"ما ميل المستقيم y = {fmt(m)}x{sb}؟", m, near(m, [b, -m, m + 1], positive=False))
    return _collect(n, rng, mk)


def line_through_points(n, rng):
    def mk(r):
        m, b = r.choice([-3, -2, 2, 3, 4]), r.randint(-8, 8)
        x = r.randint(1, 5)
        y = m * x + b
        return R(f"A line has slope {fmt(m)} and passes through ({x}, {fmt(y)}). What is its y-intercept b in y = {fmt(m)}x + b?",
                 f"مستقيم ميله {fmt(m)} ويمر بالنقطة ({x}، {fmt(y)}). ما مقطعه الصادي b في y = {fmt(m)}x + b؟",
                 b, near(b, [y + m * x, y, -b], positive=False))
    return _collect(n, rng, mk)


def linear_ineq(n, rng):
    def mk(r):
        a, x = r.randint(2, 6), r.randint(-4, 8)
        b = r.randint(1, 10)
        neg = r.random() < 0.35
        if neg:
            rhs = -a * x + b
            ans, flip = f"x < {fmt(x)}", f"x > {fmt(x)}"
            stem = f"Solve: {MINUS}{a}x + {b} > {fmt(rhs)}"
        else:
            rhs = a * x - b
            ans, flip = f"x > {fmt(x)}", f"x < {fmt(x)}"
            stem = f"Solve: {a}x {MINUS} {b} > {fmt(rhs)}"
        wrong = [flip, f"x > {fmt(x + 1)}" if not neg else f"x < {fmt(x - 1)}", f"x = {fmt(x)}"]
        return ((stem, stem.replace("Solve:", "حُلّ المتباينة:")), (ans, ans), [(w, w) for w in wrong])
    return _collect(n, rng, mk)


def systems_2x2(n, rng):
    def mk(r):
        x, y = r.randint(-5, 9), r.randint(-5, 9)
        if x == y:
            return None
        a, b = r.randint(1, 3), r.randint(1, 3)
        e1 = f"x + y = {fmt(x + y)}"
        e2 = f"{cf(a)}x {MINUS} {cf(b)}y = {fmt(a * x - b * y)}"
        return R(f"Solve the system {e1} and {e2}. What is x?", f"حُلّ النظام {e1} و{e2}. ما قيمة x؟", x,
                 near(x, [y, x + y, -x], positive=False))
    return _collect(n, rng, mk)


def factor_quadratic(n, rng):
    def mk(r):
        p, q = r.randint(-7, 7), r.randint(-7, 7)
        if p == q or 0 in (p, q):
            return None
        b, c = -(p + q), p * q

        def term(k, var):
            if k == 0:
                return ""
            s = "+" if k > 0 else MINUS
            v = "" if abs(k) == 1 and var else str(abs(k))
            return f" {s} {v}{var}"
        eq = f"x²{term(b, 'x')}{term(c, '')} = 0"
        lo, hi = sorted((p, q))
        ans = f"x = {fmt(lo)} or x = {fmt(hi)}"
        ans_ar = f"x = {fmt(lo)} أو x = {fmt(hi)}"
        w = [(-lo, -hi), (lo, -hi), (-lo, hi), (lo + 1, hi), (lo, hi + 1), (b, c)]
        wrong = [(f"x = {fmt(min(a_, b_))} or x = {fmt(max(a_, b_))}", f"x = {fmt(min(a_, b_))} أو x = {fmt(max(a_, b_))}")
                 for a_, b_ in w if a_ != b_]
        wrong = [x for x in dict.fromkeys(wrong) if x[0] != ans][:3]
        return ((f"Solve: {eq}", f"حُلّ المعادلة: {eq}"), (ans, ans_ar), wrong)
    return _collect(n, rng, mk)


def simplify_radical(n, rng):
    def mk(r):
        k, s = r.randint(2, 7), r.choice([2, 3, 5, 6, 7])
        ans = f"{k}√{s}"
        wrong = [f"{s}√{k}", f"{k * k}√{s}", f"{k}√{s * k}"]
        return ((f"Simplify √{k * k * s}.", f"بسّط √{k * k * s}."), (ans, ans), [(w, w) for w in wrong])
    return _collect(n, rng, mk)


def expand_binomial(n, rng):
    def mk(r):
        a, b = r.randint(-7, 9), r.randint(-7, 9)
        if 0 in (a, b):
            return None

        def sg(k):
            return f"+ {k}" if k > 0 else f"{MINUS} {-k}"
        return R(f"Expand (x {sg(a)})(x {sg(b)}) = x² + ?x {sg(a * b)}. What is the missing coefficient?",
                 f"انشر (x {sg(a)})(x {sg(b)}) = x² + ?x {sg(a * b)}. ما المعامل الناقص؟", a + b,
                 near(a + b, [a * b, a - b, -(a + b)], positive=False))
    return _collect(n, rng, mk)


def quadratic_vertex(n, rng):
    def mk(r):
        h, k = r.randint(-6, 6), r.randint(-6, 6)
        if r.random() < 0.5:
            hs = f"x {MINUS} {h}" if h > 0 else (f"x + {-h}" if h < 0 else "x")
            ks = "" if k == 0 else (f" + {k}" if k > 0 else f" {MINUS} {-k}")
            ans = f"({fmt(h)}, {fmt(k)})"
            wrong = [f"({fmt(-h)}, {fmt(k)})", f"({fmt(k)}, {fmt(h)})", f"({fmt(h)}, {fmt(-k)})"]
            return ((f"What is the vertex of y = ({hs})²{ks}?", f"ما رأس القطع y = ({hs})²{ks}؟"),
                    (ans, ans.replace(", ", "، ")), [(w, w.replace(", ", "، ")) for w in wrong if w != ans])
        b = -2 * h
        c = r.randint(-9, 9)
        bs = "" if b == 0 else (f" + {b}x" if b > 0 else f" {MINUS} {-b}x")
        cs = "" if c == 0 else (f" + {c}" if c > 0 else f" {MINUS} {-c}")
        return R(f"What is the axis of symmetry x = ? of y = x²{bs}{cs}?", f"ما محور التماثل x = ? للدالة y = x²{bs}{cs}؟", h,
                 near(h, [-h, b, c], positive=False))
    return _collect(n, rng, mk)


def discriminant(n, rng):
    def mk(r):
        a = 1
        b = r.randint(-8, 8)
        c = r.randint(-9, 16)
        d = b * b - 4 * a * c
        ans = 2 if d > 0 else (1 if d == 0 else 0)
        bs = "" if b == 0 else (f" + {b}x" if b > 0 else f" {MINUS} {-b}x")
        cs = "" if c == 0 else (f" + {c}" if c > 0 else f" {MINUS} {-c}")
        return R(f"How many real solutions does x²{bs}{cs} = 0 have?", f"كم حلًا حقيقيًا للمعادلة x²{bs}{cs} = 0؟", ans,
                 [x for x in (0, 1, 2, 3) if x != ans][:3])
    rows = _collect(n * 3, rng, mk)
    by = {}
    for r_ in rows:                                     # équilibrer 0, 1 et 2 solutions
        by.setdefault(r_[1][0], []).append(r_)
    out = []
    while len(out) < n and any(by.values()):
        for k in list(by):
            if by[k] and len(out) < n:
                out.append(by[k].pop(0))
    return out


def poly_remainder(n, rng):
    def mk(r):
        a, b, c = r.randint(-3, 3), r.randint(-5, 5), r.randint(-9, 9)
        x = r.randint(-3, 3)
        val = x ** 3 + a * x * x + b * x + c

        def t(k, v):
            return "" if k == 0 else (f" + {abs(k) if abs(k) != 1 or not v else ''}{v}" if k > 0 else f" {MINUS} {abs(k) if abs(k) != 1 or not v else ''}{v}")
        poly = f"x³{t(a, 'x²')}{t(b, 'x')}{t(c, '')}"
        return R(f"P(x) = {poly}. What is P({fmt(x)})?", f"P(x) = {poly}. ما قيمة P({fmt(x)})؟", val,
                 near(val, [val - 2 * c, -val, val + x], positive=False))
    return _collect(n, rng, mk)


def sequences(n, rng, kind="arith"):
    def mk(r):
        if kind == "arith":
            a, d, k = r.randint(-10, 20), r.choice([-5, -3, -2, 2, 3, 4, 5, 7]), r.randint(8, 20)
            ans = a + (k - 1) * d
            seq = ", ".join(fmt(a + i * d) for i in range(4))
            return R(f"The sequence {seq}, … is arithmetic. What is term number {k}?", f"المتتالية {seq.replace(', ', '، ')}، … حسابية. ما الحد رقم {k}؟",
                     ans, near(ans, [a + k * d, a * k, ans - d], positive=False))
        if kind == "geom":
            a, q, k = r.randint(1, 5), r.choice([2, 3]), r.randint(5, 7)
            ans = a * q ** (k - 1)
            seq = ", ".join(fmt(a * q ** i) for i in range(4))
            return R(f"The sequence {seq}, … is geometric. What is term number {k}?", f"المتتالية {seq.replace(', ', '، ')}، … هندسية. ما الحد رقم {k}؟",
                     ans, near(ans, [a * q ** k, a * q * k, ans // q]))
        a, d, k = r.randint(1, 10), r.randint(1, 6), r.randint(5, 20)
        ans = k * (2 * a + (k - 1) * d) // 2 if (k * (2 * a + (k - 1) * d)) % 2 == 0 else None
        if ans is None:
            return None
        return R(f"What is the sum of the first {k} terms of the arithmetic sequence {a}, {a + d}, {a + 2 * d}, …?",
                 f"ما مجموع أول {k} حدًا من المتتالية الحسابية {a}، {a + d}، {a + 2 * d}، …؟",
                 ans, near(ans, [k * (a + (k - 1) * d), a + (k - 1) * d, ans + d]))
    return _collect(n, rng, mk)


def matrix_det2(n, rng):
    def mk(r):
        a, b, c, d = (r.randint(-6, 9) for _ in range(4))
        ans = a * d - b * c
        m = f"[[{fmt(a)}, {fmt(b)}], [{fmt(c)}, {fmt(d)}]]"
        return R(f"What is the determinant of the matrix {m}?", f"ما محدِّد المصفوفة {m}؟", ans, near(ans, [a * d + b * c, a * b - c * d, -ans], positive=False))
    return _collect(n, rng, mk)


def logs(n, rng):
    def mk(r):
        b = r.choice([2, 3, 5, 10])
        k = r.randint(2, 6 if b < 5 else 4)
        if r.random() < 0.5:
            return R(f"What is log base {b} of {fmt(b ** k)}?", f"ما قيمة لوغاريتم {fmt(b ** k)} للأساس {b}؟", k, near(k, [b ** k // b, k + 1, b]))
        return R(f"Solve: {b}^x = {fmt(b ** k)}", f"حُلّ المعادلة: {b}^x = {fmt(b ** k)}", k, near(k, [b ** k // b, k - 1, b * k]))
    return _collect(n, rng, mk)


TRIG = {  # angle → (sin, cos, tan) en texte
    0: ("0", "1", "0"), 30: ("1/2", "√3/2", "√3/3"), 45: ("√2/2", "√2/2", "1"), 60: ("√3/2", "1/2", "√3"),
    90: ("1", "0", None), 120: ("√3/2", f"{MINUS}1/2", f"{MINUS}√3"), 135: ("√2/2", f"{MINUS}√2/2", f"{MINUS}1"),
    150: ("1/2", f"{MINUS}√3/2", f"{MINUS}√3/3"), 180: ("0", f"{MINUS}1", "0"), 210: (f"{MINUS}1/2", f"{MINUS}√3/2", "√3/3"),
}


def trig_values(n, rng, angles=(30, 45, 60, 90, 120, 150, 180, 210)):
    pool = [(a, f) for a in angles for f in range(3) if TRIG[a][f] is not None]
    rng.shuffle(pool)
    rows = []
    allv = sorted({v for t in TRIG.values() for v in t if v is not None})
    for a, f in pool[:n]:
        name = ("sin", "cos", "tan")[f]
        ans = TRIG[a][f]
        wrong = [v for v in [TRIG[a][(f + 1) % 3], TRIG[(a + 30) % 240 if (a + 30) % 240 in TRIG else 60][f]] + allv if v and v != ans]
        wrong = list(dict.fromkeys(wrong))[:3]
        rows.append(((f"What is {name} {a}°?", f"ما قيمة {name} {a}°؟"), (ans, ans), [(w, w) for w in wrong]))
    return rows


def right_trig(n, rng):
    def mk(r):
        ang = r.choice([30, 60])
        h = r.choice([4, 6, 8, 10, 12, 14, 20])
        opp = h // 2 if ang == 30 else None
        if opp is None:
            adj = h // 2
            return R(f"In a right triangle, the hypotenuse is {h} and one angle is 60°. How long is the side adjacent to the 60° angle?",
                     f"في مثلث قائم الزاوية، طول الوتر {h} وإحدى زواياه 60°. ما طول الضلع المجاور للزاوية 60°؟",
                     adj, near(adj, [h, h * 2, adj + 1]))
        return R(f"In a right triangle, the hypotenuse is {h} and one angle is 30°. How long is the side opposite the 30° angle?",
                 f"في مثلث قائم الزاوية، طول الوتر {h} وإحدى زواياه 30°. ما طول الضلع المقابل للزاوية 30°؟",
                 opp, near(opp, [h, h * 2, opp + 2]))
    return _collect(n, rng, mk)


def trig_identity(n, rng):
    triples = [(3, 4, 5), (5, 12, 13), (8, 15, 17), (7, 24, 25)]

    def mk(r):
        a, b, c = r.choice(triples)
        if r.random() < 0.5:
            a, b = b, a
        return R(f"θ is acute and sin θ = {a}/{c}. What is cos θ?", f"θ زاوية حادة و sin θ = {a}/{c}. ما قيمة cos θ؟",
                 Fraction(b, c), [Fraction(a, b), Fraction(c, b), Fraction(c - a, c)])
    return _collect(n, rng, mk)


def vectors(n, rng):
    triples = [(3, 4, 5), (6, 8, 10), (5, 12, 13), (8, 6, 10), (9, 12, 15)]

    def mk(r):
        if r.random() < 0.5:
            a, b, c = r.choice(triples)
            return R(f"What is the magnitude of the vector ({a}, {b})?", f"ما طول المتجه ({a}، {b})؟", c, near(c, [a + b, c * c, abs(a - b)]))
        a, b, c, d = (r.randint(-6, 6) for _ in range(4))
        ans = f"({fmt(a + c)}, {fmt(b + d)})"
        wrong = [f"({fmt(a - c)}, {fmt(b - d)})", f"({fmt(a * c)}, {fmt(b * d)})", f"({fmt(a + b)}, {fmt(c + d)})"]
        return ((f"({fmt(a)}, {fmt(b)}) + ({fmt(c)}, {fmt(d)}) = ?", f"({fmt(a)}، {fmt(b)}) + ({fmt(c)}، {fmt(d)}) = ؟"),
                (ans, ans.replace(", ", "، ")), [(w, w.replace(", ", "، ")) for w in dict.fromkeys(wrong) if w != ans])
    return _collect(n, rng, mk)


def complex_numbers(n, rng):
    def mk(r):
        kind = r.choice(["pow", "add", "mul"])

        def c(re, im):
            if im == 0:
                return fmt(re)
            s = "+" if im > 0 else MINUS
            v = "" if abs(im) == 1 else str(abs(im))
            return f"{fmt(re)} {s} {v}i"
        if kind == "pow":
            k = r.randint(2, 40)
            ans = ["1", "i", f"{MINUS}1", f"{MINUS}i"][k % 4]
            return ((f"What is i^{k}?", f"ما قيمة i^{k}؟"), (ans, ans), [(w, w) for w in ["1", "i", f"{MINUS}1", f"{MINUS}i"] if w != ans])
        a, b, cc, d = (r.randint(-5, 6) for _ in range(4))
        if 0 in (b, d):
            return None
        if kind == "add":
            ans = c(a + cc, b + d)
            wrong = [c(a - cc, b - d), c(a + b, cc + d), c(a * cc, b * d)]
            op = "+"
        else:
            ans = c(a * cc - b * d, a * d + b * cc)
            wrong = [c(a * cc + b * d, a * d + b * cc), c(a * cc, b * d), c(a * cc - b * d, a * d - b * cc)]
            op = "×"
        wrong = [w for w in dict.fromkeys(wrong) if w != ans]
        return ((f"({c(a, b)}) {op} ({c(cc, d)}) = ?", f"({c(a, b)}) {op} ({c(cc, d)}) = ؟"), (ans, ans), [(w, w) for w in wrong])
    return _collect(n, rng, mk)


def combinatorics(n, rng):
    def mk(r):
        nn, k = r.randint(4, 9), r.randint(2, 3)
        if r.random() < 0.5:
            ans = math.comb(nn, k)
            return R(f"In how many ways can you choose {k} students from {nn}?", f"بكم طريقة يمكن اختيار {k} طلاب من بين {nn}؟",
                     ans, near(ans, [math.perm(nn, k), nn * k, ans + nn]))
        ans = math.perm(nn, k)
        return R(f"In how many ways can {k} of {nn} runners finish first, second{' and third' if k == 3 else ''}?",
                 f"بكم طريقة يمكن أن يحتل {k} من بين {nn} عدّائين المراكز الأولى؟", ans, near(ans, [math.comb(nn, k), nn ** k, ans // 2]))
    return _collect(n, rng, mk)


# --- géométrie et mesure ----------------------------------------------------------------

def area_perimeter(n, rng, ask="area", missing=False):
    def mk(r):
        l, w = r.randint(2, 15), r.randint(2, 12)
        if l == w:
            return None
        if missing:
            a = l * w
            return R(f"A rectangle has an area of {a} cm² and a length of {l} cm. What is its width?",
                     f"مستطيل مساحته {a} سم² وطوله {l} سم. ما عرضه؟", w, near(w, [a - l, a // 2, l]), "cm", "سم")
        if ask == "area":
            return R(f"A rectangle is {l} cm long and {w} cm wide. What is its area?", f"مستطيل طوله {l} سم وعرضه {w} سم. ما مساحته؟",
                     l * w, near(l * w, [2 * (l + w), l + w, l * w + l]), "cm²", "سم²",
                     fig={"kind": "rectangle", "w": str(l), "h": str(w)})
        return R(f"A rectangle is {l} cm long and {w} cm wide. What is its perimeter?", f"مستطيل طوله {l} سم وعرضه {w} سم. ما محيطه؟",
                 2 * (l + w), near(2 * (l + w), [l * w, l + w, 2 * l + w]), "cm", "سم",
                 fig={"kind": "rectangle", "w": str(l), "h": str(w)})
    return _collect(n, rng, mk)


def area_triangle(n, rng):
    def mk(r):
        b, h = r.randint(2, 20), r.randint(2, 16)
        if (b * h) % 2:
            return None
        if r.random() < 0.3:
            return R(f"A parallelogram has a base of {b} m and a height of {h} m. What is its area?", f"متوازي أضلاع قاعدته {b} م وارتفاعه {h} م. ما مساحته؟",
                     b * h, near(b * h, [b * h // 2, b + h, 2 * (b + h)]), "m²", "م²")
        return R(f"A triangle has a base of {b} m and a height of {h} m. What is its area?", f"مثلث قاعدته {b} م وارتفاعه {h} م. ما مساحته؟",
                 b * h // 2, near(b * h // 2, [b * h, b + h, b * h // 4]), "m²", "م²")
    return _collect(n, rng, mk)


def volume_prism(n, rng, surface=False):
    def mk(r):
        l, w, h = r.randint(2, 10), r.randint(2, 8), r.randint(2, 6)
        if surface:
            s = 2 * (l * w + l * h + w * h)
            return R(f"A box is {l} cm × {w} cm × {h} cm. What is its total surface area?", f"صندوق أبعاده {l} سم × {w} سم × {h} سم. ما مساحته الكلية؟",
                     s, near(s, [l * w * h, l * w + l * h + w * h, 2 * (l + w + h)]), "cm²", "سم²")
        return R(f"A box is {l} cm long, {w} cm wide and {h} cm high. What is its volume?", f"صندوق طوله {l} سم وعرضه {w} سم وارتفاعه {h} سم. ما حجمه؟",
                 l * w * h, near(l * w * h, [l + w + h, l * w + h, 2 * (l * w + l * h + w * h)]), "cm³", "سم³")
    return _collect(n, rng, mk)


def circle(n, rng, cylinder=False):
    def mk(r):
        rad = r.randint(1, 10)
        if cylinder:
            h = r.randint(2, 10)
            v = round(3.14 * rad * rad * h, 2)
            return R(f"A cylinder has radius {rad} cm and height {h} cm. Using π ≈ 3.14, what is its volume?",
                     f"أسطوانة نصف قطرها {rad} سم وارتفاعها {h} سم. باستخدام π ≈ 3.14، ما حجمها؟",
                     v, near(v, [round(3.14 * 2 * rad * h, 2), round(3.14 * rad * h, 2), round(v * 2, 2)]), "cm³", "سم³")
        if r.random() < 0.5:
            c = round(2 * 3.14 * rad, 2)
            return R(f"A circle has radius {rad} cm. Using π ≈ 3.14, what is its circumference?", f"دائرة نصف قطرها {rad} سم. باستخدام π ≈ 3.14، ما محيطها؟",
                     c, near(c, [round(3.14 * rad, 2), round(3.14 * rad * rad, 2), round(c * 2, 2)]), "cm", "سم",
                     fig={"kind": "circle_radius", "r": str(rad)})
        a = round(3.14 * rad * rad, 2)
        return R(f"A circle has radius {rad} cm. Using π ≈ 3.14, what is its area?", f"دائرة نصف قطرها {rad} سم. باستخدام π ≈ 3.14، ما مساحتها؟",
                 a, near(a, [round(2 * 3.14 * rad, 2), round(3.14 * rad, 2), round(a * 2, 2)]), "cm²", "سم²",
                 fig={"kind": "circle_radius", "r": str(rad)})
    return _collect(n, rng, mk)


def angles(n, rng, kinds=("straight", "right", "triangle")):
    def mk(r):
        kind = r.choice(list(kinds))
        if kind == "straight":
            a = r.randint(20, 160)
            return R(f"Two angles make a straight line. One is {a}°. What is the other?", f"زاويتان على مستقيم واحد. إحداهما {a}°. ما الأخرى؟",
                     180 - a, near(180 - a, [90 - a if a < 90 else a - 90, 360 - a, a]), "°", "°",
                     fig={"kind": "straight_angles", "a": "?", "b": f"{a}°"})
        if kind == "right":
            a = r.randint(10, 80)
            return R(f"Two angles make a right angle. One is {a}°. What is the other?", f"زاويتان مجموعهما زاوية قائمة. إحداهما {a}°. ما الأخرى؟",
                     90 - a, near(90 - a, [180 - a, a, 90 + a]), "°", "°",
                     fig={"kind": "right_angle_split", "a": f"{a}°", "b": "?"})
        if kind == "vertical":
            a = r.randint(20, 160)
            return R(f"Two straight lines cross. One angle is {a}°. What is the angle opposite to it?", f"تقاطع مستقيمان. إحدى الزوايا {a}°. ما الزاوية المقابلة لها بالرأس؟",
                     a, near(a, [180 - a, 90, 360 - a]), "°", "°")
        if kind == "exterior":
            a, b = r.randint(20, 80), r.randint(20, 80)
            return R(f"In a triangle, two angles are {a}° and {b}°. What is the exterior angle at the third vertex?",
                     f"في مثلث، زاويتان قياساهما {a}° و{b}°. ما قياس الزاوية الخارجية عند الرأس الثالث؟",
                     a + b, near(a + b, [180 - a - b, 360 - a - b, a * 2]), "°", "°")
        a, b = r.randint(20, 90), r.randint(20, 70)
        return R(f"A triangle has angles of {a}° and {b}°. What is the third angle?", f"مثلث فيه زاويتان قياساهما {a}° و{b}°. ما قياس الزاوية الثالثة؟",
                 180 - a - b, near(180 - a - b, [360 - a - b, a + b, 90 - b if b < 90 else b]), "°", "°",
                 fig={"kind": "triangle_angles", "a": f"{a}°", "b": f"{b}°", "c": "?"})
    return _collect(n, rng, mk)


def pythagoras(n, rng):
    triples = [(3, 4, 5), (6, 8, 10), (5, 12, 13), (9, 12, 15), (8, 15, 17), (12, 16, 20), (7, 24, 25)]

    def mk(r):
        a, b, c = r.choice(triples)
        if r.random() < 0.6:
            return R(f"A right triangle has legs {a} and {b}. How long is the hypotenuse?", f"مثلث قائم الزاوية طولا ضلعي القائمة {a} و{b}. ما طول الوتر؟",
                     c, near(c, [a + b, a * a + b * b, c + 1]), fig={"kind": "right_triangle", "a": str(a), "b": str(b), "c": "?"})
        return R(f"A right triangle has hypotenuse {c} and one leg {a}. How long is the other leg?", f"مثلث قائم الزاوية طول وتره {c} وطول أحد ضلعيه {a}. ما طول الضلع الآخر؟",
                 b, near(b, [c - a, c + a, b + 1]), fig={"kind": "right_triangle", "a": str(a), "b": "?", "c": str(c)})
    return _collect(n, rng, mk)


def similarity(n, rng):
    def mk(r):
        a, k = r.randint(2, 9), r.choice([2, 3, 4, Fraction(3, 2), Fraction(5, 2)])
        b = r.randint(2, 12)
        a2 = a * k
        b2 = b * k
        if Fraction(a2).denominator != 1 or Fraction(b2).denominator != 1:
            return None
        return R(f"Two triangles are similar. A side of {a} cm matches a side of {fmt(a2)} cm. What side matches {b} cm?",
                 f"مثلثان متشابهان. ضلع طوله {a} سم يقابل ضلعًا طوله {fmt(a2)} سم. ما الضلع المقابل لضلع طوله {b} سم؟",
                 b2, near(b2, [b + (a2 - a), b * a, Fraction(b, k)]), "cm", "سم")
    return _collect(n, rng, mk)


def circle_arcs(n, rng):
    def mk(r):
        if r.random() < 0.5:
            c = r.choice([40, 60, 80, 100, 120, 140, 160])
            return R(f"A central angle measures {c}°. What is the inscribed angle on the same arc?", f"زاوية مركزية قياسها {c}°. ما قياس الزاوية المحيطية المرسومة على القوس نفسه؟",
                     c // 2, near(c // 2, [c, 2 * c, 180 - c]), "°", "°")
        rad, ang = r.randint(2, 12), r.choice([60, 90, 120, 180])
        frac_ = Fraction(ang, 360) * 2 * rad
        ans = f"{fmt(frac_)}π" if frac_ != 1 else "π"
        wrong = [f"{fmt(frac_ * 2)}π", f"{fmt(Fraction(ang, 360) * rad * rad)}π", f"{fmt(frac_ / 2)}π"]
        return ((f"A circle has radius {rad}. What is the length of an arc with central angle {ang}°?", f"دائرة نصف قطرها {rad}. ما طول قوس زاويته المركزية {ang}°؟"),
                (ans, ans), [(w, w) for w in dict.fromkeys(wrong) if w != ans])
    return _collect(n, rng, mk)


# --- analyse (G11–G12) ------------------------------------------------------------------

def limits(n, rng):
    def mk(r):
        a = r.randint(1, 6)
        if r.random() < 0.5:
            return R(f"What is the limit of (x² {MINUS} {a * a}) / (x {MINUS} {a}) as x → {a}?", f"ما نهاية (x² {MINUS} {a * a}) / (x {MINUS} {a}) عندما x → {a}؟",
                     2 * a, near(2 * a, [a, 0, a * a]))
        m, b = r.randint(2, 6), r.randint(-5, 9)
        return R(f"What is the limit of {m}x + {b} as x → {a}?" if b >= 0 else f"What is the limit of {m}x {MINUS} {-b} as x → {a}?",
                 f"ما نهاية {m}x + {b} عندما x → {a}؟" if b >= 0 else f"ما نهاية {m}x {MINUS} {-b} عندما x → {a}؟",
                 m * a + b, near(m * a + b, [m + b, m * a, m * a - b], positive=False))
    return _collect(n, rng, mk)


def derivative(n, rng, kind="power"):
    def mk(r):
        if kind == "chain":
            a, b, k = r.randint(2, 4), r.randint(-3, 5), r.choice([2, 3])
            x = r.choice([0, 1])
            ans = k * (a * x + b) ** (k - 1) * a
            bs = f"+ {b}" if b >= 0 else f"{MINUS} {-b}"
            return R(f"f(x) = ({a}x {bs})^{k}. What is f′({x})?", f"f(x) = ({a}x {bs})^{k}. ما قيمة f′({x})؟", ans,
                     near(ans, [k * (a * x + b) ** (k - 1), (a * x + b) ** k, ans * a], positive=False))
        a, b, c = r.randint(1, 5), r.randint(-6, 6), r.randint(-9, 9)
        x = r.randint(-3, 3)
        ans = 2 * a * x + b
        a_s = "" if a == 1 else str(a)
        bs = "" if b == 0 else (f" + {b}x" if b > 0 else f" {MINUS} {-b}x")
        cs = "" if c == 0 else (f" + {c}" if c > 0 else f" {MINUS} {-c}")
        if kind == "tangent":
            return R(f"What is the slope of the tangent to y = {a_s}x²{bs}{cs} at x = {fmt(x)}?", f"ما ميل المماس للمنحنى y = {a_s}x²{bs}{cs} عند x = {fmt(x)}؟",
                     ans, near(ans, [a * x * x + b * x + c, a * x + b, 2 * a + b], positive=False))
        return R(f"f(x) = {a_s}x²{bs}{cs}. What is f′({fmt(x)})?", f"f(x) = {a_s}x²{bs}{cs}. ما قيمة f′({fmt(x)})؟", ans,
                 near(ans, [a * x * x + b * x + c, a * x + b, 2 * a + b], positive=False))
    return _collect(n, rng, mk)


def integral(n, rng):
    def mk(r):
        a, k = r.randint(1, 4), r.randint(1, 4)
        if r.random() < 0.5:
            ans = a * k ** 3
            return R(f"What is the integral of {3 * a}x² from 0 to {k}?", f"ما قيمة تكامل {3 * a}x² من 0 إلى {k}؟", ans,
                     near(ans, [3 * a * k ** 2, a * k ** 2, 6 * a * k]))
        m = r.randint(1, 5)
        return R(f"What is the area under y = {2 * m}x from x = 0 to x = {k}?", f"ما المساحة تحت المنحنى y = {2 * m}x من x = 0 إلى x = {k}؟",
                 m * k * k, near(m * k * k, [2 * m * k, 2 * m * k * k, m * k]))
    return _collect(n, rng, mk)


def extrema(n, rng):
    def mk(r):
        h, k = r.randint(-5, 6), r.randint(-9, 9)
        b, c = -2 * h, h * h + k
        bs = "" if b == 0 else (f" + {b}x" if b > 0 else f" {MINUS} {-b}x")
        cs = "" if c == 0 else (f" + {c}" if c > 0 else f" {MINUS} {-c}")
        if r.random() < 0.5:
            return R(f"At which x does f(x) = x²{bs}{cs} have its minimum?", f"عند أي قيمة لـ x تبلغ الدالة f(x) = x²{bs}{cs} قيمتها الصغرى؟",
                     h, near(h, [-h, k, b], positive=False))
        return R(f"What is the minimum value of f(x) = x²{bs}{cs}?", f"ما القيمة الصغرى للدالة f(x) = x²{bs}{cs}؟", k,
                 near(k, [c, -k, h], positive=False))
    return _collect(n, rng, mk)


CALCS: Dict[str, Callable] = {f.__name__: f for f in [
    count_objects, compare_two, next_number, arith, missing_operand, place_value, round_to, skip_count, money_total,
    clock_after, elapsed_time, convert_units, data_table, equal_groups, distributive, pattern_rule,
    decimal_from_fraction, powers_of_ten, decimal_arith, order_ops, fraction_mult, fraction_div, ratio_missing, unit_rate,
    percent_of, percent_change, integers_compare, integer_ops, rational_ops, mean_median, probability_simple,
    probability_compound, evaluate_expr, one_step_eq, two_step_eq, simplify_expr, exponent_laws, sci_notation,
    square_roots, slope_two_points, linear_function, line_through_points, linear_ineq, systems_2x2, factor_quadratic,
    simplify_radical, expand_binomial, quadratic_vertex, discriminant, poly_remainder, sequences, matrix_det2, logs,
    trig_values, right_trig, trig_identity, vectors, complex_numbers, combinatorics, area_perimeter, area_triangle,
    volume_prism, circle, angles, pythagoras, similarity, circle_arcs, limits, derivative, integral, extrema,
]}
