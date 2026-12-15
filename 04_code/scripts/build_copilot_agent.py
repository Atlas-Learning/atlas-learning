"""Construit le paquet « Atlas Learning » pour Microsoft 365 Copilot (phase J, J6).

Remplit `deploy/copilot-agent/*.json` (domaine de l'app, référence du coffre OAuth, identifiant de
l'application), dessine les deux icônes exigées et produit une archive à déposer dans le centre
d'administration Microsoft 365. Mode d'emploi : `deploy/copilot-agent/README.md`.

    .venv/bin/python scripts/build_copilot_agent.py --domain app.atlaslearning.ae \\
        --oauth-ref <référence du portail développeur> [--app-id <uuid>] [--out atlas-copilot-agent.zip]
"""
from __future__ import annotations

import argparse
import io
import json
import re
import sys
import uuid
import zipfile
from pathlib import Path

SRC = Path(__file__).resolve().parents[1] / "deploy" / "copilot-agent"
FILES = ("manifest.json", "declarativeAgent.json", "ai-plugin.json")
NAVY = (31, 63, 119, 255)


def _icon(size: int, outline: bool) -> bytes:
    """Sigle Atlas (hexagone). Couleur : 192 px sur fond plein ; contour : 32 px, blanc sur transparent."""
    import math
    from PIL import Image, ImageDraw
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0) if outline else NAVY)
    d = ImageDraw.Draw(img)
    c, r = size / 2, size * (0.42 if outline else 0.30)
    pts = [(c + r * math.cos(math.radians(a)), c + r * math.sin(math.radians(a))) for a in range(-90, 270, 60)]
    d.line(pts + [pts[0]], fill=(255, 255, 255, 255), width=max(2, size // 16), joint="curve")
    for dx, h in ((-0.33, 0.30), (0, 0.55), (0.33, 0.30)):
        x = c + dx * r
        d.line([(x, c - h * r), (x, c + h * r)], fill=(255, 255, 255, 255), width=max(2, size // 16))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def render(domain: str, oauth_ref: str, app_id: str) -> dict:
    """Les trois fichiers remplis (nom → objet JSON). Refuse un champ resté vide ou mal formé."""
    if not re.fullmatch(r"[a-z0-9.-]+\.[a-z]{2,}", domain):
        raise ValueError("domaine attendu sans https:// ni chemin, par exemple app.atlaslearning.ae")
    if not oauth_ref.strip():
        raise ValueError("référence du coffre OAuth manquante (--oauth-ref)")
    uuid.UUID(app_id)
    out = {}
    for name in FILES:
        text = (SRC / name).read_text(encoding="utf-8")
        text = text.replace("{{APP_DOMAIN}}", domain).replace("{{OAUTH_REFERENCE_ID}}", oauth_ref.strip()).replace("{{APP_ID}}", app_id)
        if "{{" in text:
            raise ValueError(f"{name} : champ non rempli")
        out[name] = json.loads(text)
    return out


def build(domain: str, oauth_ref: str, app_id: str, dest: Path) -> Path:
    files = render(domain, oauth_ref, app_id)
    with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in files.items():
            z.writestr(name, json.dumps(data, ensure_ascii=False, indent=2))
        z.writestr("color.png", _icon(192, outline=False))
        z.writestr("outline.png", _icon(32, outline=True))
    return dest


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--domain", required=True, help="domaine public de l'app, sans https://")
    ap.add_argument("--oauth-ref", required=True, help="référence de l'enregistrement OAuth dans le portail développeur Microsoft")
    ap.add_argument("--app-id", default=None, help="identifiant de l'application (UUID) ; à garder d'une version à l'autre")
    ap.add_argument("--out", default="atlas-copilot-agent.zip")
    a = ap.parse_args(argv)
    app_id = a.app_id or str(uuid.uuid4())
    try:
        dest = build(a.domain, a.oauth_ref, app_id, Path(a.out))
    except ValueError as e:
        print(f"refusé : {e}", file=sys.stderr)
        return 2
    print(f"paquet : {dest}\nidentifiant de l'application : {app_id} (à réutiliser avec --app-id pour une mise à jour)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
