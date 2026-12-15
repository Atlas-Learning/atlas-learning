"""Prestataire de paiement : une seule porte (phase K, K7).

Atlas ne voit jamais de carte : l'acheteur paie sur la page hébergée du prestataire, qui prévient
Atlas par un message SIGNÉ. Rien d'autre du reste du code ne connaît le prestataire : le changer
ne touche que ce fichier.

- `StripeProvider` : Stripe Checkout par son API HTTP (pas de SDK à installer). Clés :
  `STRIPE_SECRET_KEY` et `STRIPE_WEBHOOK_SECRET`.
- `SimulatedProvider` : en démo et en test seulement (jamais en production). Sa « page de paiement »
  est une page de l'app ; ses messages sont signés et vérifiés comme ceux de Stripe.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import time
from dataclasses import dataclass
from typing import Optional, Tuple

OUTCOMES = ("paid", "failed", "canceled", "pending")
TOLERANCE_S = 300                       # un message signé de plus de cinq minutes est refusé


class PaymentError(Exception):
    """Le prestataire a refusé ou n'a pas répondu ; `status` pour la réponse HTTP."""

    def __init__(self, message: str, status: int = 502):
        super().__init__(message)
        self.status = status


@dataclass(frozen=True)
class Event:
    ref: str                            # identifiant de la session de paiement chez le prestataire
    outcome: str                        # paid | failed | canceled | pending
    event_id: str = ""


def _is_prod() -> bool:
    return os.environ.get("ATLAS_ENV", "dev").lower() in ("prod", "production")


def sign(secret: str, payload: bytes, t: Optional[int] = None) -> str:
    """En-tête de signature au format de Stripe : `t=<horodatage>,v1=<HMAC-SHA256 de "t.payload">`."""
    t = int(time.time()) if t is None else t
    mac = hmac.new(secret.encode(), f"{t}.".encode() + payload, hashlib.sha256).hexdigest()
    return f"t={t},v1={mac}"


def verify(secret: str, payload: bytes, header: str, now: Optional[float] = None) -> bool:
    try:
        parts = dict(p.split("=", 1) for p in (header or "").split(",") if "=" in p)
        t = int(parts["t"])
    except (KeyError, ValueError):
        return False
    if abs((now if now is not None else time.time()) - t) > TOLERANCE_S:
        return False
    expected = hmac.new(secret.encode(), f"{t}.".encode() + payload, hashlib.sha256).hexdigest()
    sent = [v for k, v in (p.split("=", 1) for p in header.split(",") if "=" in p) if k == "v1"]
    return any(hmac.compare_digest(expected, v) for v in sent)


class StripeProvider:
    name = "stripe"
    API = "https://api.stripe.com/v1"

    def __init__(self, secret_key: str, webhook_secret: str):
        self._key, self._whsec = secret_key, webhook_secret

    def _call(self, method: str, path: str, data: Optional[dict] = None) -> dict:
        import httpx
        try:
            r = httpx.request(method, f"{self.API}{path}", data=data, auth=(self._key, ""), timeout=20)
        except httpx.HTTPError as e:
            raise PaymentError(f"prestataire injoignable : {type(e).__name__}")
        if r.status_code >= 400:
            raise PaymentError(f"prestataire : {r.status_code}", 502)
        return r.json()

    def create_checkout(self, *, order_id: str, label: str, amount_minor: int, currency: str, email: Optional[str],
                        success_url: str, cancel_url: str, lang: str = "en") -> Tuple[str, str]:
        data = {
            "mode": "payment", "client_reference_id": order_id, "success_url": success_url, "cancel_url": cancel_url,
            "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": currency.lower(),
            "line_items[0][price_data][unit_amount]": str(amount_minor),
            "line_items[0][price_data][product_data][name]": label,
            "metadata[order_id]": order_id, "payment_intent_data[metadata][order_id]": order_id,
            "locale": "ar" if lang == "ar" else "en",
        }
        if email:
            data["customer_email"] = email
        out = self._call("POST", "/checkout/sessions", data)
        return out["id"], out["url"]

    @staticmethod
    def _outcome(session: dict, event_type: str = "") -> str:
        if event_type == "checkout.session.expired" or session.get("status") == "expired":
            return "canceled"
        if event_type == "checkout.session.async_payment_failed":
            return "failed"
        if session.get("payment_status") == "paid":
            return "paid"
        return "pending"

    def parse_event(self, payload: bytes, signature: str) -> Optional[Event]:
        """Message signé du prestataire → événement, ou None s'il ne nous concerne pas.
        Lève `PaymentError` (400) si la signature est fausse."""
        if not verify(self._whsec, payload, signature):
            raise PaymentError("signature refusée", 400)
        try:
            ev = json.loads(payload)
            kind, session = ev["type"], ev["data"]["object"]
        except (ValueError, KeyError, TypeError):
            raise PaymentError("message illisible", 400)
        if not kind.startswith("checkout.session."):
            return None
        return Event(ref=session.get("id", ""), outcome=self._outcome(session, kind), event_id=ev.get("id", ""))

    def fetch(self, ref: str) -> Event:
        """Relit l'état d'un paiement chez le prestataire (retour de l'acheteur avant le message)."""
        return Event(ref=ref, outcome=self._outcome(self._call("GET", f"/checkout/sessions/{ref}")))


class SimulatedProvider:
    """Faux prestataire, pour la démo et les tests. La page de paiement est `/pay/simulated`."""
    name = "simulated"
    SECRET = "simulated-webhook-secret"

    def __init__(self, web_base: str):
        self._web = web_base

    def create_checkout(self, *, order_id: str, label: str, amount_minor: int, currency: str, email: Optional[str],
                        success_url: str, cancel_url: str, lang: str = "en") -> Tuple[str, str]:
        from urllib.parse import quote
        ref = f"sim_{order_id.replace('-', '')}"
        # la page simulée revient où le vrai prestataire reviendrait (enseignant ou école)
        back = success_url[len(self._web):] if success_url.startswith(self._web) else ""
        return ref, f"{self._web}/pay/simulated?ref={ref}&order={order_id}&back={quote(back, safe='')}"

    def event_for(self, ref: str, outcome: str) -> Tuple[bytes, str]:
        """Le message signé qu'enverrait le prestataire pour cette issue."""
        kind = {"paid": "checkout.session.completed", "failed": "checkout.session.async_payment_failed",
                "canceled": "checkout.session.expired", "pending": "checkout.session.completed"}[outcome]
        session = {"id": ref, "payment_status": "paid" if outcome == "paid" else "unpaid",
                   "status": "expired" if outcome == "canceled" else "complete"}
        payload = json.dumps({"id": f"evt_{ref}_{outcome}", "type": kind, "data": {"object": session}}).encode()
        return payload, sign(self.SECRET, payload)

    def parse_event(self, payload: bytes, signature: str) -> Optional[Event]:
        if not verify(self.SECRET, payload, signature):
            raise PaymentError("signature refusée", 400)
        ev = json.loads(payload)
        session = ev["data"]["object"]
        return Event(ref=session["id"], outcome=StripeProvider._outcome(session, ev["type"]), event_id=ev["id"])

    def fetch(self, ref: str) -> Event:
        return Event(ref=ref, outcome="pending")


def simulated_allowed() -> bool:
    return (not _is_prod()) and os.environ.get("OIDC_DEV_LOGIN") == "1"


def get_provider():
    """Stripe si ses deux clés sont là ; sinon le faux prestataire en démo ; sinon None (achat fermé)."""
    key, whsec = os.environ.get("STRIPE_SECRET_KEY"), os.environ.get("STRIPE_WEBHOOK_SECRET")
    if key and whsec:
        return StripeProvider(key, whsec)
    if simulated_allowed():
        return SimulatedProvider(os.environ.get("WEB_BASE_URL", "http://localhost:3000").rstrip("/"))
    return None
