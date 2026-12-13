"""Générateurs de figures SVG (phase I, I2, décision du 2026-12-13).

Une figure de banque est construite par du CODE à partir des mêmes nombres que la réponse :
elle est juste par construction. Jamais de modèle de génération d'images (inexact pour une
figure mathématique), jamais d'appel d'IA (invariant 2).

Chaque générateur renvoie une `spec` (dict sérialisable) ; `render(spec)` produit la figure
du contenu d'une question : `{"svg", "alt", "spec"}` en anglais, et `render(spec, "ar")` la
même image avec un texte alternatif arabe. Les figures ne contiennent que des chiffres 0-9,
des symboles (°, ?) et des formes : la même image sert en anglais et en arabe.

Couleurs neutres (encre et sable clair), jamais celles de la maîtrise (invariant 9).
"""
from __future__ import annotations

import math
from typing import Callable, Dict, List, Optional, Sequence, Tuple

INK = "#1f2a44"       # traits et textes
FILL = "#1e3a8a"      # parties prises / ombrées
EMPTY = "#ece7dd"     # parties vides
GRID = "#d8d2c6"      # quadrillage
FONT = "font-family=\"IBM Plex Sans, Arial, sans-serif\""


def _svg(w: int, h: int, body: str) -> str:
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
            f'role="img">{body}</svg>')


def _text(x: float, y: float, s: str, size: int = 16, anchor: str = "middle", weight: str = "500") -> str:
    return (f'<text x="{x:.1f}" y="{y:.1f}" {FONT} font-size="{size}" font-weight="{weight}" '
            f'fill="{INK}" text-anchor="{anchor}" dominant-baseline="middle">{s}</text>')


# --- fractions ------------------------------------------------------------------------

def _fraction_bar(a: int, b: int) -> str:
    w, h, x0, y0, bw, bh = 320, 80, 10, 10, 300, 60
    part = bw / b
    rects = "".join(
        f'<rect x="{x0 + i * part:.2f}" y="{y0}" width="{part:.2f}" height="{bh}" '
        f'fill="{FILL if i < a else EMPTY}" stroke="{INK}" stroke-width="2"/>' for i in range(b))
    return _svg(w, h, rects)


def _fraction_circle(a: int, b: int) -> str:
    cx = cy = 80
    r = 70
    if b == 1:
        return _svg(160, 160, f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{FILL if a else EMPTY}" stroke="{INK}" stroke-width="2"/>')
    paths = []
    for i in range(b):
        t0, t1 = -math.pi / 2 + 2 * math.pi * i / b, -math.pi / 2 + 2 * math.pi * (i + 1) / b
        x0, y0 = cx + r * math.cos(t0), cy + r * math.sin(t0)
        x1, y1 = cx + r * math.cos(t1), cy + r * math.sin(t1)
        large = 1 if (t1 - t0) > math.pi else 0
        paths.append(f'<path d="M{cx},{cy} L{x0:.2f},{y0:.2f} A{r},{r} 0 {large} 1 {x1:.2f},{y1:.2f} Z" '
                     f'fill="{FILL if i < a else EMPTY}" stroke="{INK}" stroke-width="2"/>')
    return _svg(160, 160, "".join(paths))


def _number_line(b: int, mark: int, lo: int = 0, hi: int = 1) -> str:
    w, h, x0, x1, y = 360, 90, 30, 330, 40
    body = [f'<line x1="{x0}" y1="{y}" x2="{x1}" y2="{y}" stroke="{INK}" stroke-width="2"/>']
    n = b * (hi - lo)
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n
        big = i % b == 0
        body.append(f'<line x1="{x:.2f}" y1="{y - (12 if big else 8)}" x2="{x:.2f}" y2="{y + (12 if big else 8)}" '
                    f'stroke="{INK}" stroke-width="2"/>')
        if big:
            body.append(_text(x, y + 30, str(lo + i // b)))
    xm = x0 + (x1 - x0) * mark / n
    body.append(f'<circle cx="{xm:.2f}" cy="{y}" r="7" fill="{FILL}"/>')
    body.append(_text(xm, y - 26, "?", 18, weight="700"))
    return _svg(w, h, "".join(body))


# --- mesure -----------------------------------------------------------------------------

def _clock(h: int, m: int) -> str:
    cx = cy = 90
    r = 80
    body = [f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="#ffffff" stroke="{INK}" stroke-width="3"/>']
    for i in range(60):
        t = 2 * math.pi * i / 60 - math.pi / 2
        big = i % 5 == 0
        r1 = r - (10 if big else 5)
        body.append(f'<line x1="{cx + r1 * math.cos(t):.2f}" y1="{cy + r1 * math.sin(t):.2f}" '
                    f'x2="{cx + r * math.cos(t):.2f}" y2="{cy + r * math.sin(t):.2f}" stroke="{INK}" '
                    f'stroke-width="{2 if big else 1}"/>')
    for k in range(1, 13):
        t = 2 * math.pi * k / 12 - math.pi / 2
        body.append(_text(cx + (r - 21) * math.cos(t), cy + (r - 21) * math.sin(t), str(k), 15))
    ta = 2 * math.pi * ((h % 12) + m / 60) / 12 - math.pi / 2
    tm = 2 * math.pi * m / 60 - math.pi / 2
    body.append(f'<line x1="{cx}" y1="{cy}" x2="{cx + 32 * math.cos(ta):.2f}" y2="{cy + 32 * math.sin(ta):.2f}" '
                f'stroke="{INK}" stroke-width="6" stroke-linecap="round"/>')
    body.append(f'<line x1="{cx}" y1="{cy}" x2="{cx + 46 * math.cos(tm):.2f}" y2="{cy + 46 * math.sin(tm):.2f}" '
                f'stroke="{FILL}" stroke-width="4" stroke-linecap="round"/>')
    body.append(f'<circle cx="{cx}" cy="{cy}" r="5" fill="{INK}"/>')
    return _svg(180, 180, "".join(body))


def _rectangle(w_: str, h_: str) -> str:
    body = (f'<rect x="40" y="20" width="220" height="120" fill="{EMPTY}" stroke="{INK}" stroke-width="2"/>'
            + _text(150, 158, w_) + _text(22, 80, h_, anchor="middle"))
    return _svg(300, 175, body)


def _circle_radius(r_: str) -> str:
    body = (f'<circle cx="90" cy="90" r="75" fill="{EMPTY}" stroke="{INK}" stroke-width="2"/>'
            f'<circle cx="90" cy="90" r="4" fill="{INK}"/>'
            f'<line x1="90" y1="90" x2="165" y2="90" stroke="{FILL}" stroke-width="3"/>'
            + _text(127, 76, r_))
    return _svg(190, 180, body)


# --- géométrie --------------------------------------------------------------------------

def _right_triangle(a: str, b: str, c: str) -> str:
    """Triangle rectangle : `a` vertical, `b` horizontal, `c` hypoténuse (« ? » pour l'inconnue)."""
    A, B, C = (50, 20), (50, 160), (290, 160)
    body = (f'<polygon points="{A[0]},{A[1]} {B[0]},{B[1]} {C[0]},{C[1]}" fill="{EMPTY}" stroke="{INK}" stroke-width="2"/>'
            f'<polyline points="{B[0]},{B[1] - 16} {B[0] + 16},{B[1] - 16} {B[0] + 16},{B[1]}" fill="none" stroke="{INK}" stroke-width="2"/>'
            + _text(30, 90, a) + _text(170, 182, b) + _text(186, 76, c))
    return _svg(320, 200, body)


def _straight_angles(a: str, b: str) -> str:
    """Deux angles adjacents sur une droite (`a` à gauche, `b` à droite)."""
    deg = 115
    t = math.radians(deg)
    ox, oy = 170, 130
    rx, ry = ox + 120 * math.cos(t), oy - 120 * math.sin(t)
    body = (f'<line x1="30" y1="{oy}" x2="310" y2="{oy}" stroke="{INK}" stroke-width="2"/>'
            f'<line x1="{ox}" y1="{oy}" x2="{rx:.2f}" y2="{ry:.2f}" stroke="{INK}" stroke-width="2"/>'
            f'<path d="M{ox + 34},{oy} A34,34 0 0 0 {ox + 34 * math.cos(t):.2f},{oy - 34 * math.sin(t):.2f}" fill="none" stroke="{FILL}" stroke-width="2"/>'
            f'<path d="M{ox + 26 * math.cos(t):.2f},{oy - 26 * math.sin(t):.2f} A26,26 0 0 0 {ox - 26},{oy}" fill="none" stroke="{FILL}" stroke-width="2"/>'
            + _text(ox + 64, oy - 26, b) + _text(ox - 62, oy - 24, a))
    return _svg(340, 160, body)


def _right_angle_split(a: str, b: str) -> str:
    ox, oy = 60, 170
    t = math.radians(40)
    body = (f'<line x1="{ox}" y1="{oy}" x2="300" y2="{oy}" stroke="{INK}" stroke-width="2"/>'
            f'<line x1="{ox}" y1="{oy}" x2="{ox}" y2="20" stroke="{INK}" stroke-width="2"/>'
            f'<line x1="{ox}" y1="{oy}" x2="{ox + 200 * math.cos(t):.2f}" y2="{oy - 200 * math.sin(t):.2f}" stroke="{INK}" stroke-width="2"/>'
            f'<polyline points="{ox},{oy - 16} {ox + 16},{oy - 16} {ox + 16},{oy}" fill="none" stroke="{INK}" stroke-width="2"/>'
            + _text(ox + 92, oy - 30, a) + _text(ox + 44, oy - 100, b))
    return _svg(320, 190, body)


def _triangle_angles(a: str, b: str, c: str) -> str:
    A, B, C = (40, 170), (300, 170), (120, 30)
    body = (f'<polygon points="{A[0]},{A[1]} {B[0]},{B[1]} {C[0]},{C[1]}" fill="{EMPTY}" stroke="{INK}" stroke-width="2"/>'
            + _text(A[0] + 40, A[1] - 16, a) + _text(B[0] - 46, B[1] - 14, b) + _text(C[0] + 4, C[1] + 34, c))
    return _svg(340, 190, body)


def _points(p: Sequence[int], q: Sequence[int]) -> str:
    """Deux points dans un repère de −6 à 6, avec leurs coordonnées."""
    size, lo, hi = 260, -6, 6
    pad = 20
    step = (size - 2 * pad) / (hi - lo)

    def X(x):
        return pad + (x - lo) * step

    def Y(y):
        return size - pad - (y - lo) * step
    body = []
    for k in range(lo, hi + 1):
        body.append(f'<line x1="{X(k):.1f}" y1="{Y(lo):.1f}" x2="{X(k):.1f}" y2="{Y(hi):.1f}" stroke="{GRID}" stroke-width="1"/>')
        body.append(f'<line x1="{X(lo):.1f}" y1="{Y(k):.1f}" x2="{X(hi):.1f}" y2="{Y(k):.1f}" stroke="{GRID}" stroke-width="1"/>')
    body.append(f'<line x1="{X(lo):.1f}" y1="{Y(0):.1f}" x2="{X(hi):.1f}" y2="{Y(0):.1f}" stroke="{INK}" stroke-width="2"/>')
    body.append(f'<line x1="{X(0):.1f}" y1="{Y(lo):.1f}" x2="{X(0):.1f}" y2="{Y(hi):.1f}" stroke="{INK}" stroke-width="2"/>')
    body.append(f'<line x1="{X(p[0]):.1f}" y1="{Y(p[1]):.1f}" x2="{X(q[0]):.1f}" y2="{Y(q[1]):.1f}" stroke="{FILL}" stroke-width="2" stroke-dasharray="6 4"/>')
    for (x, y) in (p, q):
        lab = f"({_n(x)}, {_n(y)})"
        dy = -14 if y < hi - 1 else 14
        body.append(f'<circle cx="{X(x):.1f}" cy="{Y(y):.1f}" r="5" fill="{FILL}"/>')
        body.append(_text(X(x), Y(y) + dy, lab, 13))
    return _svg(size, size, "".join(body))


def _n(x) -> str:
    return ("−" + str(abs(x))) if x < 0 else str(x)


# --- spécifications, rendu, textes alternatifs --------------------------------------------

_DRAW: Dict[str, Callable[..., str]] = {
    "fraction_bar": lambda s: _fraction_bar(s["a"], s["b"]),
    "fraction_circle": lambda s: _fraction_circle(s["a"], s["b"]),
    "number_line": lambda s: _number_line(s["b"], s["mark"], s.get("lo", 0), s.get("hi", 1)),
    "clock": lambda s: _clock(s["h"], s["m"]),
    "rectangle": lambda s: _rectangle(s["w"], s["h"]),
    "circle_radius": lambda s: _circle_radius(s["r"]),
    "right_triangle": lambda s: _right_triangle(s["a"], s["b"], s["c"]),
    "straight_angles": lambda s: _straight_angles(s["a"], s["b"]),
    "right_angle_split": lambda s: _right_angle_split(s["a"], s["b"]),
    "triangle_angles": lambda s: _triangle_angles(s["a"], s["b"], s["c"]),
    "points": lambda s: _points(s["p"], s["q"]),
}


def _alt(spec: dict, lang: str) -> str:
    ar = lang == "ar"
    unknown = "مجهول" if ar else "unknown"
    # « ? » (la valeur demandée) se lit en mots pour un lecteur d'écran
    spec = {k: (unknown if v == "?" else v) for k, v in spec.items()}
    k = spec["kind"]
    if k == "fraction_bar":
        return (f"شريط مقسوم إلى {spec['b']} أجزاء متساوية، {spec['a']} منها مظللة" if ar
                else f"A bar split into {spec['b']} equal parts, {spec['a']} of them shaded")
    if k == "fraction_circle":
        return (f"دائرة مقسومة إلى {spec['b']} أجزاء متساوية، {spec['a']} منها مظللة" if ar
                else f"A circle split into {spec['b']} equal parts, {spec['a']} of them shaded")
    if k == "number_line":
        return (f"خط أعداد من {spec.get('lo', 0)} إلى {spec.get('hi', 1)}، كل وحدة مقسومة إلى {spec['b']} أجزاء متساوية، ونقطة على العلامة رقم {spec['mark']}" if ar
                else f"A number line from {spec.get('lo', 0)} to {spec.get('hi', 1)}, each whole split into {spec['b']} equal parts, with a point at tick {spec['mark']}")
    if k == "clock":
        t = f"{spec['h']}:{spec['m']:02d}"
        return f"ساعة بعقارب تشير إلى {t}" if ar else f"A clock with hands showing {t}"
    if k == "rectangle":
        return (f"مستطيل طوله {spec['w']} وعرضه {spec['h']}" if ar
                else f"A rectangle {spec['w']} long and {spec['h']} wide")
    if k == "circle_radius":
        return f"دائرة نصف قطرها {spec['r']}" if ar else f"A circle with radius {spec['r']}"
    if k == "right_triangle":
        return (f"مثلث قائم الزاوية: الضلعان {spec['a']} و{spec['b']}، والوتر {spec['c']}" if ar
                else f"A right triangle: legs {spec['a']} and {spec['b']}, hypotenuse {spec['c']}")
    if k == "straight_angles":
        return (f"زاويتان متجاورتان على مستقيم: {spec['a']} و{spec['b']}" if ar
                else f"Two angles side by side on a straight line: {spec['a']} and {spec['b']}")
    if k == "right_angle_split":
        return (f"زاوية قائمة مقسومة إلى زاويتين: {spec['a']} و{spec['b']}" if ar
                else f"A right angle split into two angles: {spec['a']} and {spec['b']}")
    if k == "triangle_angles":
        return (f"مثلث زواياه {spec['a']} و{spec['b']} و{spec['c']}" if ar
                else f"A triangle with angles {spec['a']}, {spec['b']} and {spec['c']}")
    if k == "points":
        p = f"({_n(spec['p'][0])}, {_n(spec['p'][1])})"
        q = f"({_n(spec['q'][0])}, {_n(spec['q'][1])})"
        return (f"نقطتان في مستوى إحداثي: {p} و{q}" if ar
                else f"Two points on a coordinate grid: {p} and {q}")
    raise KeyError(k)


KINDS: Tuple[str, ...] = tuple(_DRAW)


def render(spec: dict, lang: str = "en") -> dict:
    """Figure du contenu d'une question : `{"svg", "alt", "spec"}`."""
    kind = spec.get("kind")
    if kind not in _DRAW:
        raise KeyError(f"figure inconnue : {kind!r}")
    return {"svg": _DRAW[kind](spec), "alt": _alt(spec, lang), "spec": dict(spec)}


def spec(kind: str, **params) -> dict:
    out = {"kind": kind}
    out.update(params)
    return out


def figure_pair(s: Optional[dict]) -> Optional[Tuple[dict, dict]]:
    """(figure anglaise, figure arabe) pour une spec, ou None."""
    if not s:
        return None
    return render(s, "en"), render(s, "ar")


def all_examples() -> List[dict]:
    """Un exemple par type de figure (tests et page de démonstration)."""
    return [
        spec("fraction_bar", a=3, b=4), spec("fraction_circle", a=2, b=6),
        spec("number_line", b=4, mark=3), spec("clock", h=3, m=45),
        spec("rectangle", w="12", h="5"), spec("circle_radius", r="7"),
        spec("right_triangle", a="6", b="8", c="?"), spec("straight_angles", a="?", b="65°"),
        spec("right_angle_split", a="35°", b="?"), spec("triangle_angles", a="50°", b="60°", c="?"),
        spec("points", p=[-2, 1], q=[3, 4]),
    ]
