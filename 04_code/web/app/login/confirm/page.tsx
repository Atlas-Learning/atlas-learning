"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { Button } from "@/components/ui";
import { AuthCard, AuthPage, AuthTitle, QUIET_LINK } from "@/components/access/AuthFrame";
import { api, ApiError, setToken } from "@/lib/api";

// Confirmation du lien magique SUPER_ADMIN — même patron anti-préchargement que
// /parent/confirm : le GET du lien email ne consomme rien, le clic humain POSTe le
// jeton (fragment #token=…, jamais envoyé aux serveurs) qui est consommé (single-use).
// Écran 2 (maquette v3 `ConnexionConfirmer`) : pendant l'envoi, le bouton dit « Opening… ».
export default function AdminConfirmPage() {
  const router = useRouter();
  const { t } = useLang();
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const hash = typeof window !== "undefined" ? window.location.hash : "";
    const tok = new URLSearchParams(hash.replace(/^#/, "")).get("token");
    if (tok) setLinkToken(tok);
    else router.replace("/login?admin_error=invalid");
  }, [router]);

  async function confirm() {
    if (!linkToken || busy) return;
    setBusy(true);
    try {
      const { token, sid } = await api.adminLoginConfirm(linkToken);
      setToken(token, sid);
      router.replace("/"); // la racine route selon le rôle (SUPER_ADMIN → console)
    } catch (e) {
      // M5 : l'école interdit le lien par e-mail à ses comptes → message de la page de connexion
      if (e instanceof ApiError && e.detail === "school_provider") { router.replace("/login?sso_error=school_provider"); return; }
      // `detail` = code machine (used | invalid | forbidden) → mêmes codes que le GET.
      const code =
        e instanceof ApiError && (e.detail === "invalid" || e.detail === "forbidden")
          ? e.detail
          : "used";
      router.replace(`/login?admin_error=${code}`);
    }
  }

  return (
    <AuthPage>
      <AuthCard>
        <AuthTitle>{t("magic.confirm.title")}</AuthTitle>
        <p className="text-ink-muted">{t("magic.confirm.body")}</p>
        <Button onClick={confirm} disabled={busy || !linkToken} className="w-full">
          {busy ? t("acc.confirm.opening") : t("magic.confirm.submit")}
        </Button>
        <a href="/login" className={QUIET_LINK}>{t("magic.back.login")}</a>
      </AuthCard>
    </AuthPage>
  );
}
