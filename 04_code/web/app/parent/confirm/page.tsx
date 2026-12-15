"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { Button } from "@/components/ui";
import { Dalil } from "@/components/ds/Dalil";
import { AuthTitle, ParentFrame, QUIET_LINK } from "@/components/access/AuthFrame";
import { api, ApiError, setToken } from "@/lib/api";

// Étape de confirmation anti-préchargement : le GET du lien email ne consomme PAS le
// jeton (les scanners — Outlook SafeLinks, prévisualisation — suivent les liens en GET
// et brûleraient 100 % des liens avant le clic du parent). Le jeton du LIEN arrive dans
// le fragment (#token=…, jamais envoyé aux serveurs) ; le clic humain sur « Continuer »
// POSTe le jeton, consommé alors atomiquement (single-use) côté API.
// Écran 28 (maquette v3 `ParentConfirmer`), téléphone d'abord.
export default function ParentConfirmPage() {
  const router = useRouter();
  const { t } = useLang();
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const hash = typeof window !== "undefined" ? window.location.hash : "";
    const tok = new URLSearchParams(hash.replace(/^#/, "")).get("token");
    if (tok) setLinkToken(tok);
    else router.replace("/parent?error=invalid");
  }, [router]);

  async function confirm() {
    if (!linkToken || busy) return;
    setBusy(true);
    try {
      const { token, sid } = await api.parentLoginConfirm(linkToken);
      setToken(token, sid);
      router.replace("/"); // la racine route le parent → /parent/{enfant}
    } catch (e) {
      // M5 : l'école interdit le lien par e-mail à ses comptes → message de la page de connexion
      if (e instanceof ApiError && e.detail === "school_provider") { router.replace("/login?sso_error=school_provider"); return; }
      // `detail` = code machine renvoyé par l'API (used | invalid) → même UI que le GET.
      const code = e instanceof ApiError && e.detail === "invalid" ? "invalid" : "used";
      router.replace(`/parent?error=${code}`);
    }
  }

  return (
    <ParentFrame>
      <Dalil pose="hello" size={140} className="-ms-3" />
      <AuthTitle>{t("magic.confirm.title")}</AuthTitle>
      <p className="text-ink-muted">{t("magic.confirm.body")}</p>
      <Button onClick={confirm} disabled={busy || !linkToken} className="w-full">
        {busy ? t("acc.confirm.opening") : t("magic.confirm.submit")}
      </Button>
      {/* H35 (retours test 2026-12) : retour vers la connexion */}
      <a href="/login" className={QUIET_LINK}>{t("magic.back.login")}</a>
    </ParentFrame>
  );
}
