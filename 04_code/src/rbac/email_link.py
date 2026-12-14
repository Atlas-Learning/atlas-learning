"""Lien magique et code à 6 chiffres de l'enseignant individuel (phase K, K3) : écrans A2 et A3.

Un même e-mail porte un lien et un code. Le lien s'ouvre sur l'appareil qui lit le courrier ; le
code se tape sur celui qui a fait la demande. L'un ou l'autre, une seule fois, pendant 15 minutes.

Règles :

- **Réponse constante.** La demande répond de la même façon qu'un compte existe ou non. Ce qui
  arrive ensuite dépend de la preuve : compte individuel existant → connexion ; pas de compte et
  inscription demandée → création ; pas de compte et simple connexion → un billet court permet de
  finir l'inscription sans second e-mail.
- **Écoles clientes.** Une adresse dont le domaine est celui d'une organisation cliente ne reçoit
  pas de lien : ses enseignants passent par la connexion de l'école (engagement « pas de comptes
  directs »). Ce refus ne dit rien d'un compte, seulement du domaine.
- **Comptes d'école et du staff.** Un compte existant qui n'est pas un espace individuel ne
  s'ouvre pas par ce lien, même avec la preuve de l'adresse.
- **Rien de secret en base** : empreintes du lien et du code. Cinq essais de code par e-mail envoyé.
- **Pas de préchargement possible** : le lien mène à une page qui attend un clic ; ses secrets sont
  dans le fragment de l'adresse, que les filtres de messagerie n'envoient à aucun serveur.
"""
from __future__ import annotations

import hashlib
import hmac
import secrets
import uuid
from dataclasses import dataclass
from datetime import timedelta
from typing import Optional

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from src.models.base import ensure_utc, utcnow
from src.models.identity import EmailChallenge
from src.models.org import AppUser
from src.onboarding import individual as ind
from src.rbac.auth import make_token, parse_token

TTL_S = 15 * 60
MAX_ATTEMPTS = 5
TICKET_PURPOSE = "signup_email"


class LinkError(ValueError):
    """`reason` : invalid | expired | used | attempts | school | closed | terms | other_account."""

    def __init__(self, reason: str, detail: str = "", status: int = 400):
        super().__init__(detail or reason)
        self.reason, self.status = reason, status


@dataclass(frozen=True)
class Sent:
    challenge_id: uuid.UUID
    token: str        # part dans l'e-mail (lien), jamais dans la réponse de l'API
    code: str         # part dans l'e-mail, jamais dans la réponse de l'API
    lang: Optional[str]


@dataclass(frozen=True)
class Proven:
    """Issue d'une preuve réussie. Un seul des trois : `user` (session à ouvrir, `created` s'il
    vient d'être créé), ou `ticket` (adresse prouvée, inscription à finir)."""
    user: Optional[AppUser] = None
    created: bool = False
    ticket: Optional[str] = None
    email: Optional[str] = None


def _hash(challenge_id: uuid.UUID, secret: str) -> str:
    return hashlib.sha256(f"{challenge_id.hex}:{secret}".encode()).hexdigest()


def clean_email(email: str) -> str:
    email = (email or "").strip().lower()
    local, _, domain = email.partition("@")
    if not local or "." not in domain or " " in email or len(email) > 320:
        raise LinkError("invalid", "adresse e-mail invalide")
    return email


def start(s: Session, *, email: str, intent: str, accepted_version: Optional[str] = None,
          lang: Optional[str] = None) -> Sent:
    """Prépare l'envoi : crée le défi et rend le lien et le code à mettre dans l'e-mail. Ne commit pas."""
    email = clean_email(email)
    intent = "signup" if intent == "signup" else "login"
    org = ind.client_org_for(s, email)
    if org is not None:
        raise LinkError("school", org.name, 409)
    if intent == "signup":
        if not ind.signup_open():
            raise LinkError("closed", "inscription fermée", 403)
        if accepted_version != ind.TERMS_VERSION:
            raise LinkError("terms", "conditions non acceptées dans leur version en vigueur")
    now = utcnow()
    s.execute(delete(EmailChallenge).where(EmailChallenge.expires_at < now - timedelta(days=1)))   # ménage
    cid, token, code = uuid.uuid4(), secrets.token_urlsafe(32), f"{secrets.randbelow(1_000_000):06d}"
    s.add(EmailChallenge(id=cid, email=email, intent=intent, lang=lang if lang in ind.LANGS else None,
                         accepted_version=accepted_version if intent == "signup" else None,
                         token_hash=_hash(cid, token), code_hash=_hash(cid, code), created_at=now,
                         expires_at=now + timedelta(seconds=TTL_S)))
    return Sent(cid, token, code, lang if lang in ind.LANGS else None)


def _load(s: Session, challenge_id: uuid.UUID) -> EmailChallenge:
    ch = s.get(EmailChallenge, challenge_id)
    if ch is None:
        raise LinkError("invalid", "lien ou code inconnu", 401)
    if ch.consumed_at is not None:
        raise LinkError("used", "déjà utilisé", 401)
    if ensure_utc(ch.expires_at) <= utcnow():
        raise LinkError("expired", "expiré", 401)
    return ch


def peek(s: Session, challenge_id: uuid.UUID, token: str) -> str:
    """A3 : à qui ce lien ouvre-t-il la porte ? Lecture seule, rien n'est consommé."""
    ch = _load(s, challenge_id)
    if not hmac.compare_digest(_hash(ch.id, token or ""), ch.token_hash):
        raise LinkError("invalid", "lien inconnu", 401)
    return ch.email


def prove(s: Session, challenge_id: uuid.UUID, *, token: Optional[str] = None, code: Optional[str] = None) -> Proven:
    """Vérifie le lien OU le code, consomme le défi (une seule fois) et dit quoi faire ensuite.
    La consommation et le compte d'essais sont validés tout de suite."""
    ch = _load(s, challenge_id)
    if token is not None:
        ok = hmac.compare_digest(_hash(ch.id, token), ch.token_hash)
    else:
        if ch.attempts >= MAX_ATTEMPTS:
            raise LinkError("attempts", "trop d'essais", 429)
        digits = "".join(c for c in (code or "") if c.isdigit())
        ok = len(digits) == 6 and hmac.compare_digest(_hash(ch.id, digits), ch.code_hash)
        if not ok:
            ch.attempts += 1
            s.commit()                                     # l'essai compte même si la requête échoue
            raise LinkError("attempts" if ch.attempts >= MAX_ATTEMPTS else "invalid", "code incorrect",
                            429 if ch.attempts >= MAX_ATTEMPTS else 401)
    if not ok:
        raise LinkError("invalid", "lien inconnu", 401)
    # Consommation atomique : un lien et un code du même e-mail ne servent qu'une fois à eux deux.
    done = s.execute(update(EmailChallenge).where(EmailChallenge.id == ch.id, EmailChallenge.consumed_at.is_(None))
                     .values(consumed_at=utcnow()).execution_options(synchronize_session=False))
    s.commit()
    if done.rowcount != 1:
        raise LinkError("used", "déjà utilisé", 401)
    return _outcome(s, email=ch.email, intent=ch.intent, accepted_version=ch.accepted_version, lang=ch.lang)


def _outcome(s: Session, *, email: str, intent: str, accepted_version: Optional[str], lang: Optional[str]) -> Proven:
    user = s.execute(select(AppUser).where(AppUser.email == email)).scalar_one_or_none()
    if user is not None:
        if user.deleted_at is not None or not user.is_active or ind.individual_school(s, user.id) is None:
            raise LinkError("other_account", "ce compte se connecte autrement", 403)
        return Proven(user=user, email=email)
    if intent == "signup":
        try:
            user = ind.create_teacher(s, email=email, accepted_version=accepted_version, lang=lang, via="email")
        except ind.SignupError as e:
            raise LinkError(e.reason if e.reason in ("school", "closed", "terms") else "invalid", str(e), e.status)
        return Proven(user=user, created=True, email=email)
    if not ind.signup_open():
        raise LinkError("other_account", "aucun compte pour cette adresse", 403)
    # Adresse prouvée, pas de compte : un billet de 15 minutes pour finir l'inscription (cases à cocher).
    return Proven(ticket=make_token(email, purpose=TICKET_PURPOSE, ttl_s=TTL_S), email=email)


def finish(s: Session, *, ticket: str, accepted_version: Optional[str], lang: Optional[str]) -> AppUser:
    """Fin d'inscription après une preuve faite en « connexion » : le billet porte l'adresse prouvée."""
    try:
        email = parse_token(ticket or "", purpose=TICKET_PURPOSE)
    except ValueError:
        raise LinkError("expired", "billet expiré", 401)
    try:
        return ind.create_teacher(s, email=email, accepted_version=accepted_version, lang=lang, via="email")
    except ind.SignupError as e:
        if e.reason == "exists":
            raise LinkError("used", "compte déjà créé", 409)
        raise LinkError(e.reason if e.reason in ("school", "closed", "terms") else "invalid", str(e), e.status)
