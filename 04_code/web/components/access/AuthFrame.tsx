"use client";

import type { ReactNode } from "react";
import { useLang } from "@/components/LanguageProvider";
import { KitArtImage, Loading, cx, type KitArt } from "@/components/ui";

/**
 * Pièces communes des écrans sans coque (maquettes v3 : `Connexion`, `ConnexionConfirmer`,
 * `ConnexionStaff`, `Onboarding`, `LinguisteConnexion`, `ParentLien`…) : le logotype du kit, le
 * choix de langue, la carte centrée, le champ e-mail, l'encart d'erreur, le chargement plein écran.
 */

/** Logotype du kit (lot F1), anglais ou arabe selon la langue ; `inverse` sur un fond sombre. */
export function Wordmark({ inverse, height = 40, className }: { inverse?: boolean; height?: number; className?: string }) {
  const { lang, t } = useLang();
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/kit/V02/F1/${inverse ? "inverse" : "light"}/${lang}-inline.svg`}
      alt={t("app.name")}
      height={height}
      style={{ height, width: "auto" }}
      className={cx("shrink-0", className)}
    />
  );
}

/** Bascule de langue : elle nomme l'autre langue, dans son écriture. */
export function LangToggle({ className }: { className?: string }) {
  const { lang, toggle } = useLang();
  return (
    <button
      type="button"
      onClick={toggle}
      lang={lang === "en" ? "ar" : "en"}
      className={cx("min-h-[44px] rounded-xl px-2 text-base text-ink hover:underline", className)}
    >
      {lang === "en" ? "العربية" : "English"}
    </button>
  );
}

/** Page centrée : logotype et langue au-dessus d'une carte (staff, linguiste, onboarding). */
export function AuthPage({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ground text-ink">
      <main className="flex w-full max-w-[460px] flex-col gap-5 px-5 py-10 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <Wordmark />
          <LangToggle />
        </div>
        {children}
      </main>
    </div>
  );
}

export function AuthCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cx("flex flex-col gap-3.5 rounded-3xl border border-line bg-surface p-6 sm:p-7", className)}>
      {children}
    </section>
  );
}

export function AuthTitle({ children, as: Tag = "h1" }: { children: ReactNode; as?: "h1" | "h2" }) {
  return <Tag className="text-balance font-display text-[28px] font-bold leading-[34px] text-ink">{children}</Tag>;
}

/** Lien discret sous l'action (retour, autre adresse) : cible de 44 px, aligné au début. */
export const QUIET_LINK = "inline-flex min-h-[44px] items-center self-start font-semibold text-action hover:underline";

/** Champ e-mail avec son libellé visible. L'adresse se saisit toujours de gauche à droite. */
export function EmailField({ label, value, onChange, placeholder }: {
  label: string; value: string; onChange: (v: string) => void; placeholder: string;
}) {
  return (
    <label className="flex flex-col gap-1.5 font-semibold text-ink">
      {label}
      <input
        type="email"
        required
        value={value}
        onChange={(ev) => onChange(ev.target.value)}
        placeholder={placeholder}
        autoComplete="email"
        dir="ltr"
        className="min-h-[52px] w-full rounded-xl border border-hatch bg-surface px-3.5 text-base font-normal text-ink outline-none placeholder:text-ink-muted focus:border-action rtl:text-right"
      />
    </label>
  );
}

/** Erreur (modèle de `etats.md`) : l'illustration, ce qui s'est passé, quoi faire. Jamais de rouge. */
export function AuthNotice({ art = "expired", children, action }: { art?: KitArt; children: ReactNode; action?: ReactNode }) {
  return (
    <div role="alert" className="flex items-center gap-3 rounded-3xl border border-line bg-surface p-4">
      <KitArtImage art={art} className="!h-[72px] !w-[72px] shrink-0" />
      <div className="min-w-0">
        <p className="text-ink">{children}</p>
        {action}
      </div>
    </div>
  );
}

/** Chargement plein écran (aiguillage `/`, retour SSO) : la forme d'une page, jamais une roue seule. */
export function FullPageLoading() {
  const { t } = useLang();
  return (
    <div className="flex min-h-screen items-center justify-center bg-ground">
      <div className="w-full max-w-[460px] px-6">
        <Loading label={t("common.loading")} />
      </div>
    </div>
  );
}

/** Coque des pages publiques du parent (téléphone d'abord) : barre blanche, une seule colonne. */
export function ParentFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-ground text-ink">
      <header className="flex min-h-[60px] flex-none items-center justify-between gap-3 border-b border-line bg-surface px-5">
        <Wordmark height={30} />
        <LangToggle />
      </header>
      <main className="mx-auto flex w-full max-w-[440px] flex-1 flex-col gap-3.5 p-5">{children}</main>
    </div>
  );
}
