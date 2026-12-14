"use client";

import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Button } from "@/components/ui";
import { AuthCard, AuthNotice, AuthPage, AuthTitle, EmailField, QUIET_LINK } from "@/components/access/AuthFrame";
import { api } from "@/lib/api";

// Accès linguiste sans mot de passe (staff Atlas global) : on saisit son email → lien
// magique single-use. Même patron que /parent et /admin (super-admin).
// Écran 43 (maquette v3 `LinguisteConnexion`) : formulaire, « envoyé », lien expiré.
export default function LinguistRequestPage() {
  const { t } = useLang();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    // Codes d'erreur renvoyés par le GET du lien magique (linguist_error=used|invalid|forbidden).
    if (new URLSearchParams(window.location.search).get("linguist_error")) setExpired(true);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.linguistRequestLink(email);
      setSent(true);
    } catch {
      setSent(true); // réponse constante : on ne révèle jamais si l'email est linguiste
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthPage>
      {sent ? (
        <AuthCard>
          <AuthTitle>{t("ling.login.sent.title")}</AuthTitle>
          <p className="text-ink-muted">{t("ling.login.sent.body")}</p>
          <button type="button" onClick={() => setSent(false)} className={QUIET_LINK}>{t("acc.link.other")}</button>
        </AuthCard>
      ) : (
        <>
          {expired && <AuthNotice>{t("parent.login.expired")}</AuthNotice>}
          <AuthCard>
            <form onSubmit={submit} className="flex flex-col gap-3.5">
              <AuthTitle>{t("ling.login.title")}</AuthTitle>
              <p className="text-ink-muted">{t("ling.login.intro")}</p>
              <EmailField label={t("acc.link.email.yours")} value={email} onChange={setEmail} placeholder="name@example.com" />
              <Button type="submit" disabled={busy} className="w-full">
                {busy ? t("acc.link.sending") : t("ling.login.submit")}
              </Button>
            </form>
          </AuthCard>
        </>
      )}
    </AuthPage>
  );
}
