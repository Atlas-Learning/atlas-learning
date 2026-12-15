"use client";

import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { useSignOut } from "@/components/AppShell";
import { AuthCard, AuthPage, AuthTitle } from "@/components/access/AuthFrame";
import { Button, KitArtImage } from "@/components/ui";
import { api } from "@/lib/api";
import type { Me } from "@/lib/types";

/** Phase M (M2) : compte ouvert (souvent par le SSO de l'école) mais rien ne lui est encore
 *  rattaché — un enseignant sans classe, un responsable sans école. Avant, l'accueil le renvoyait
 *  sans un mot sur la page de connexion. */
export default function WaitingPage() {
  const { t } = useLang();
  const signOut = useSignOut();
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => { api.me().then(setMe).catch(() => setMe(null)); }, []);
  const teacher = !!me?.roles.includes("teacher");
  return (
    <AuthPage>
      <AuthCard>
        <KitArtImage art="planPending" className="!h-[120px] !w-[120px]" />
        <AuthTitle>{t("waiting.title")}</AuthTitle>
        <p className="text-ink">{t(teacher ? "waiting.body.teacher" : "waiting.body")}</p>
        {me?.email && <p className="text-sm text-ink-muted"><bdi dir="ltr">{me.email}</bdi></p>}
        <div className="flex flex-wrap gap-3 pt-1">
          <Button onClick={() => window.location.assign("/")}>{t("waiting.retry")}</Button>
          <Button variant="secondary" onClick={() => signOut()}>{t("nav.signout")}</Button>
        </div>
      </AuthCard>
    </AuthPage>
  );
}
