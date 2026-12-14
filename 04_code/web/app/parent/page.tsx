"use client";

import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Button } from "@/components/ui";
import { Dalil } from "@/components/ds/Dalil";
import { AuthNotice, AuthTitle, EmailField, ParentFrame, QUIET_LINK } from "@/components/access/AuthFrame";
import { api } from "@/lib/api";

// Accès parent sans mot de passe : on saisit son email → on reçoit un lien magique.
// Écran 27 (maquettes v3 `ParentLien`, `ParentLienEnvoye`, lien expiré de `etats.md`), téléphone d'abord.
export default function ParentRequestPage() {
  const { t } = useLang();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("error")) setExpired(true);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.parentRequestLink(email);
      setSent(true);
    } catch {
      setSent(true); // réponse constante : on n'indique jamais si le compte existe
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <ParentFrame>
        <Dalil pose="hello" size={140} className="-ms-3" />
        <AuthTitle>{t("parent.login.sent.title")}</AuthTitle>
        <p className="text-ink-muted">{t("parent.login.sent.body")}</p>
        <div className="rounded-3xl border border-line bg-surface px-4 py-3.5">
          <p className="font-semibold text-ink">{t("acc.parent.sent.help.title")}</p>
          <p className="text-sm text-ink-muted">{t("acc.parent.sent.help.body")}</p>
        </div>
        <button type="button" onClick={() => setSent(false)} className={QUIET_LINK}>{t("acc.link.other")}</button>
      </ParentFrame>
    );
  }

  return (
    <ParentFrame>
      {expired ? <AuthNotice>{t("parent.login.expired")}</AuthNotice> : <Dalil pose="hello" size={140} className="-ms-3" />}
      <form onSubmit={submit} className="flex flex-col gap-3.5">
        <AuthTitle>{t("parent.login.title")}</AuthTitle>
        <p className="text-ink-muted">{t("parent.login.intro")}</p>
        <EmailField label={t("acc.link.email.yours")} value={email} onChange={setEmail} placeholder="name@example.com" />
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? t("acc.link.sending") : t("parent.login.submit")}
        </Button>
      </form>
      <p className="mt-auto pt-4 text-[13px] text-ink-muted">{t("acc.parent.promise")}</p>
    </ParentFrame>
  );
}
