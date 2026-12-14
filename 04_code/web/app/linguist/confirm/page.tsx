"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { Button } from "@/components/ui";
import { AuthCard, AuthPage, AuthTitle } from "@/components/access/AuthFrame";
import { api, ApiError, setToken } from "@/lib/api";

// Confirmation du lien magique LINGUISTE — même patron anti-préchargement que
// /login/confirm (super-admin) : le GET du lien email ne consomme rien, le clic humain
// POSTe le jeton (fragment #token=…, jamais envoyé aux serveurs) → consommé (single-use).
// Écran 44 (maquette v3 `LinguisteConfirmer`).
export default function LinguistConfirmPage() {
  const router = useRouter();
  const { t } = useLang();
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const hash = typeof window !== "undefined" ? window.location.hash : "";
    const tok = new URLSearchParams(hash.replace(/^#/, "")).get("token");
    if (tok) setLinkToken(tok);
    else router.replace("/linguist/login?linguist_error=invalid");
  }, [router]);

  async function confirm() {
    if (!linkToken || busy) return;
    setBusy(true);
    try {
      const { token, sid } = await api.linguistLoginConfirm(linkToken);
      setToken(token, sid);
      router.replace("/linguist"); // file de validation AR
    } catch (e) {
      // `detail` = code machine (used | invalid | forbidden).
      const code =
        e instanceof ApiError && (e.detail === "invalid" || e.detail === "forbidden")
          ? e.detail
          : "used";
      router.replace(`/linguist/login?linguist_error=${code}`);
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
      </AuthCard>
    </AuthPage>
  );
}
