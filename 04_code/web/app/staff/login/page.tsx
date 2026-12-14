"use client";

import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Button } from "@/components/ui";
import { Dalil } from "@/components/ds/Dalil";
import { AuthCard, AuthPage, AuthTitle, EmailField, QUIET_LINK } from "@/components/access/AuthFrame";
import { api } from "@/lib/api";

// Accès « sans SSO » pour les rôles attribués hors roster (dept_lead, group_admin ; le super
// admin aussi) : email → lien magique single-use → /login/confirm. Réponse constante côté API :
// la page n'indique jamais si le compte existe (docs/refonte/06-attribution-des-roles.md).
// Écran 3 (maquette v3 `ConnexionStaff`) : formulaire, puis « lien envoyé ».
export default function StaffRequestPage() {
  const { t } = useLang();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.staffRequestLink(email);
    } catch {
      /* réponse constante : même écran */
    } finally {
      setSent(true);
      setBusy(false);
    }
  }

  return (
    <AuthPage>
      {sent ? (
        <AuthCard>
          <Dalil pose="hello" size={120} className="-ms-2.5" />
          <AuthTitle>{t("staff.login.sent.title")}</AuthTitle>
          <p className="text-ink-muted">{t("staff.login.sent.body")}</p>
          <button type="button" onClick={() => setSent(false)} className={QUIET_LINK}>{t("acc.link.other")}</button>
          <a href="/login" className={QUIET_LINK}>{t("common.back")}</a>
        </AuthCard>
      ) : (
        <AuthCard>
          <form onSubmit={submit} className="flex flex-col gap-3.5">
            <AuthTitle>{t("staff.login.title")}</AuthTitle>
            <p className="text-ink-muted">{t("staff.login.intro")}</p>
            <EmailField label={t("acc.link.email.work")} value={email} onChange={setEmail} placeholder="name@school.example" />
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? t("acc.link.sending") : t("staff.login.submit")}
            </Button>
          </form>
          <a href="/login" className={QUIET_LINK}>{t("common.back")}</a>
        </AuthCard>
      )}
    </AuthPage>
  );
}
