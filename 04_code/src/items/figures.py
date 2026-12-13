"""Figures des questions (phase I, étape 1).

Le contenu d'une question peut porter :
- `figure` : figure de l'énoncé — {"asset_id": "<uuid>"} (image déposée) ou {"svg": "<svg…>"}
  (figure générée par le code, étape 2), avec `alt` (texte alternatif dans la langue du contenu) ;
- `option_figures` : une figure par option, même forme, alignée sur `options`.
Les formules s'écrivent entre `$…$` (notation TeX, rendue par KaTeX côté interface).

`sanitize_svg` retire scripts, gestionnaires d'événements et liens externes : un SVG déposé
n'exécute jamais rien (il est en plus affiché en <img>, où les scripts ne tournent pas).
"""
from __future__ import annotations

import re
from typing import Optional

_FORBIDDEN = re.compile(r"<\s*(script|foreignObject|iframe|object|embed)\b.*?(</\s*\1\s*>|/>)", re.I | re.S)
_EVENTS = re.compile(r"\s+on[a-z]+\s*=\s*(\"[^\"]*\"|'[^']*'|[^\s>]+)", re.I)
_HREF = re.compile(r"\s+(xlink:)?href\s*=\s*(\"(?!#)[^\"]*\"|'(?!#)[^']*')", re.I)
_DOCTYPE = re.compile(r"<!DOCTYPE[^>]*>|<!ENTITY[^>]*>", re.I)


class FigureError(ValueError):
    pass


def sanitize_svg(text: str) -> str:
    if "<svg" not in text.lower():
        raise FigureError("ce fichier SVG ne contient pas d'élément <svg>")
    out = _DOCTYPE.sub("", text)
    out = _FORBIDDEN.sub("", out)
    out = _EVENTS.sub("", out)
    out = _HREF.sub("", out)
    if re.search(r"javascript:", out, re.I):
        out = re.sub(r"javascript:[^\"']*", "", out, flags=re.I)
    return out.strip()


def validate_figure(fig: Optional[dict], where: str = "figure") -> Optional[dict]:
    """Forme d'une figure de contenu ; None si absente."""
    if fig is None:
        return None
    if not isinstance(fig, dict):
        raise FigureError(f"{where} : objet attendu")
    keep = {}
    if fig.get("asset_id"):
        keep["asset_id"] = str(fig["asset_id"])
    elif fig.get("svg"):
        keep["svg"] = sanitize_svg(str(fig["svg"]))
    else:
        raise FigureError(f"{where} : asset_id ou svg requis")
    alt = (fig.get("alt") or "").strip()
    if alt:
        keep["alt"] = alt[:300]
    return keep
