"use client";

import { useLang } from "@/components/LanguageProvider";
import { buttonClass } from "@/components/ui";
import { Dalil } from "@/components/ds/Dalil";
import { AuthCard, AuthPage, AuthTitle } from "@/components/access/AuthFrame";

// Entrée d'onboarding self-service : l'IT admin lance le Sign-in Google (admin Workspace requis).
// Écran 4 (maquette v3 `Onboarding`).
export default function OnboardingPage() {
  const { t } = useLang();
  return (
    <AuthPage>
      <AuthCard>
        <Dalil pose="hello" size={120} className="-ms-2.5" />
        <AuthTitle>{t("onboarding.title")}</AuthTitle>
        <p className="text-ink-muted">{t("onboarding.body")}</p>
        {/* Navigation pleine page (redirige vers Google) — pas un fetch. */}
        <a href="/api/onboarding/google/start" className={buttonClass("primary", "w-full")}>
          {t("onboarding.cta")}
        </a>
        <p className="text-ink-muted">{t("onboarding.note")}</p>
      </AuthCard>
    </AuthPage>
  );
}
