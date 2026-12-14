"""AI Pass (phase K, K7) : acheter des crédits IA en une fois, sans abonnement.

- **Qui achète** : l'enseignant individuel, pour lui (offre Atlas One). Le pass d'école, acheté par
  l'IT ou la direction, arrive en K9.
- **Ce qu'il achète** : 100 crédits pour AED 55, valables 12 mois, consommés après le forfait.
- **Où** : acheteurs résidant hors de l'Union européenne, d'abord aux Émirats (CGV §2). Les pays
  ouverts se règlent par `ATLAS_PASS_COUNTRIES` (défaut : `AE`). L'acheteur déclare son pays de
  résidence à l'achat (Q60).
- **TVA** : « TVA incluse » ne s'affiche et ne s'écrit sur le reçu que si `ATLAS_VAT_REGISTERED=1`,
  c'est-à-dire une fois Atlas immatriculé auprès de l'autorité fiscale des Émirats (Q61). Le prix
  payé ne change pas.
- **Rétractation** : l'acheteur demande la mise à disposition immédiate et renonce à son droit de
  rétractation (CGV §6) ; son accord est daté sur la commande. Aucun remboursement.
- **Paiement hébergé** : Atlas ne voit jamais de carte (`src/payments/provider.py`).
- **Confirmation rejouable** : le message du prestataire peut arriver deux fois, ou après le retour
  de l'acheteur. La commande ne passe à « payée » qu'une fois, sous verrou ; les crédits portent une
  clé unique par commande ; le reçu a un numéro unique.
"""
from __future__ import annotations

import os
import uuid
from datetime import datetime, timedelta
from typing import List, Optional

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from src.audit import log_action
from src.models.base import ensure_utc, utcnow
from src.models.credits import CreditEntry
from src.models.org import AppUser
from src.models.payments import AIPassOrder
from src.onboarding import individual as ind
from src.payments import provider as pay

PRODUCTS = {"teacher_100": {"credits": 100, "amount_minor": 5500, "currency": "AED", "months": 12}}
#: Pays de l'Union européenne : l'AI Pass n'y est pas vendu (CGV §2), quel que soit le réglage.
EU = frozenset("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".split())


class PassError(Exception):
    """`reason` : not_eligible | closed | country | waiver | product | unknown."""

    def __init__(self, reason: str, status: int = 400):
        super().__init__(reason)
        self.reason, self.status = reason, status


def countries() -> List[str]:
    raw = os.environ.get("ATLAS_PASS_COUNTRIES", "AE")
    return [c for c in dict.fromkeys(x.strip().upper() for x in raw.split(",")) if len(c) == 2 and c not in EU]


def vat_included() -> bool:
    return os.environ.get("ATLAS_VAT_REGISTERED") == "1"


def eligible(s: Session, user_id: uuid.UUID) -> bool:
    """L'enseignant individuel achète pour lui. Un enseignant d'école n'achète pas (K9)."""
    return ind.individual_school(s, user_id) is not None


def available(s: Session, user_id: uuid.UUID) -> bool:
    return eligible(s, user_id) and pay.get_provider() is not None and bool(countries())


def catalog(s: Session, user_id: uuid.UUID) -> dict:
    school = ind.individual_school(s, user_id)
    prov = pay.get_provider()
    return {
        "eligible": school is not None, "open": prov is not None and bool(countries()),
        "provider": prov.name if prov is not None else None,
        "countries": countries(), "country": school.country if school is not None else None,
        "vat_included": vat_included(),
        "products": [{"code": code, "credits": p["credits"], "amount_minor": p["amount_minor"], "currency": p["currency"],
                      "months": p["months"]} for code, p in PRODUCTS.items()],
    }


def payload(o: AIPassOrder) -> dict:
    return {"id": str(o.id), "status": o.status, "product": o.product, "credits": o.credits,
            "amount_minor": o.amount_minor, "currency": o.currency, "vat_included": o.vat_included,
            "receipt_no": o.receipt_no, "buyer_email": o.buyer_email, "country": o.country,
            "created_at": ensure_utc(o.created_at).isoformat(),
            "paid_at": ensure_utc(o.paid_at).isoformat() if o.paid_at else None,
            "valid_until": ensure_utc(o.expires_at).date().isoformat() if o.expires_at else None}


def start(s: Session, user: AppUser, *, product: str, country: str, waiver: bool, lang: str, web_base: str) -> dict:
    """Crée la commande et la page de paiement du prestataire. Valide (commit) la commande : elle
    doit exister quand le message du prestataire arrive."""
    if not eligible(s, user.id):
        raise PassError("not_eligible", 403)
    prov = pay.get_provider()
    if prov is None or not countries():
        raise PassError("closed", 409)
    if product not in PRODUCTS:
        raise PassError("product")
    country = (country or "").strip().upper()
    if country not in countries():
        raise PassError("country")
    if waiver is not True:
        raise PassError("waiver")
    p = PRODUCTS[product]
    order = AIPassOrder(user_id=user.id, buyer_email=user.email, product=product, credits=p["credits"],
                        amount_minor=p["amount_minor"], currency=p["currency"], vat_included=vat_included(),
                        country=country, lang=lang if lang in ("en", "ar") else "en", waiver_at=utcnow(),
                        status="pending", provider=prov.name)
    s.add(order)
    s.flush()
    back = f"{web_base}/teacher/credits/pass/return?order={order.id}"
    try:
        ref, url = prov.create_checkout(order_id=str(order.id), label=f"Atlas Learning · Teacher AI Pass · {p['credits']} AI credits",
                                        amount_minor=p["amount_minor"], currency=p["currency"], email=user.email,
                                        success_url=back, cancel_url=back + "&left=1", lang=order.lang)
    except pay.PaymentError:
        s.rollback()
        raise
    order.provider_ref = ref
    log_action(s, action="ai_pass.checkout_started", user_id=user.id, resource_type="ai_pass_order", resource_id=order.id,
               details={"product": product, "country": country, "provider": prov.name})
    s.commit()
    return {"order_id": str(order.id), "url": url}


def _plus_months(d: datetime, months: int) -> datetime:
    """Même jour, `months` mois plus tard (le 29 février et les fins de mois reculent au dernier jour)."""
    y, m = divmod(d.month - 1 + months, 12)
    year, month = d.year + y, m + 1
    for day in (d.day, 30, 29, 28):
        try:
            return d.replace(year=year, month=month, day=day)
        except ValueError:
            continue
    return d + timedelta(days=30 * months)


def _next_receipt_no(s: Session, now: datetime) -> str:
    year = now.year
    n = s.execute(select(func.count()).select_from(AIPassOrder).where(AIPassOrder.receipt_no.like(f"AP-{year}-%"))).scalar_one()
    return f"AP-{year}-{n + 1:06d}"


def settle(s: Session, ref: str, outcome: str, sender=None, web_base: str = "") -> Optional[AIPassOrder]:
    """Applique l'issue d'un paiement à sa commande. Rejouable : une commande payée le reste, ses
    crédits ne sont écrits qu'une fois. Valide (commit). Rend None pour une référence inconnue."""
    order = s.execute(select(AIPassOrder).where(AIPassOrder.provider_ref == ref).with_for_update()).scalar_one_or_none()
    if order is None:
        return None
    if order.status == "paid" or outcome == "pending":
        return order
    if outcome in ("failed", "canceled"):
        order.status = outcome
        s.commit()
        return order
    now = utcnow()
    months = PRODUCTS.get(order.product, {}).get("months", 12)
    for _ in range(5):                                  # deux paiements au même instant : numéro suivant
        try:
            with s.begin_nested():
                order.status, order.paid_at = "paid", now
                order.expires_at = _plus_months(now, months)
                order.receipt_no = _next_receipt_no(s, now)
                s.flush()
            break
        except IntegrityError:
            s.refresh(order)
    else:                                               # pragma: no cover - cinq collisions d'affilée
        raise PassError("unknown", 503)
    key = f"pass:{order.id}"
    if order.user_id is not None and s.execute(select(CreditEntry.id).where(CreditEntry.key == key)).first() is None:
        s.add(CreditEntry(user_id=order.user_id, kind="purchase", reserve="pass", amount=order.credits,
                          expires_at=order.expires_at, key=key, label=order.receipt_no, created_at=now))
    log_action(s, action="ai_pass.paid", user_id=order.user_id, resource_type="ai_pass_order", resource_id=order.id,
               details={"receipt_no": order.receipt_no, "credits": order.credits, "amount_minor": order.amount_minor})
    s.commit()
    if sender is not None:
        try:
            from src.notify.templates import ai_pass_receipt_email
            subject, html, text = ai_pass_receipt_email(payload(order), f"{web_base}/teacher/credits/receipt/{order.id}")
            sender.send(to=order.buyer_email, subject=subject, html=html, text=text)
        except Exception:                               # le reçu reste téléchargeable dans l'app
            import logging
            logging.getLogger(__name__).exception("AI Pass : reçu non envoyé pour %s", order.id)
    return order


def owned(s: Session, user_id: uuid.UUID, order_id: uuid.UUID) -> AIPassOrder:
    o = s.get(AIPassOrder, order_id)
    if o is None or o.user_id != user_id:
        raise PassError("unknown", 404)
    return o


def refresh(s: Session, user_id: uuid.UUID, order_id: uuid.UUID, *, left: bool = False, sender=None, web_base: str = "") -> AIPassOrder:
    """Retour de l'acheteur : si le message du prestataire n'est pas encore arrivé, on lui redemande
    l'état. `left` : l'acheteur a quitté la page de paiement sans payer."""
    o = owned(s, user_id, order_id)
    if o.status != "pending" or not o.provider_ref:
        return o
    prov = pay.get_provider()
    outcome = "pending"
    if prov is not None and prov.name == o.provider:
        try:
            outcome = prov.fetch(o.provider_ref).outcome
        except pay.PaymentError:
            outcome = "pending"
    if outcome == "pending" and left:
        outcome = "canceled"
    return settle(s, o.provider_ref, outcome, sender, web_base) or o
