"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Logo, useMe, useSignOut } from "@/components/AppShell";
import { useConfirm } from "@/components/ConfirmDialog";
import { useLang } from "@/components/LanguageProvider";
import { Icon } from "@/components/ds/Icon";
import { SoundControl } from "@/components/ds/SoundControl";
import { FAMILY_CLASS, subjectStyle, type SubjectFamily } from "@/components/ds/subjects";
import { cx, useDismiss } from "@/components/ui";
import { api } from "@/lib/api";
import type { StudentAge } from "./age";

/**
 * Coque de l'univers élève (maquettes v3 : EleveAccueil, Question, EleveFin…). La page entière est
 * posée sur le pastel de la famille de la matière ; la barre porte le logo, la pastille de matière,
 * le compteur de tuiles, le son et le compte. Le son (`SoundControl`) est sur tous les écrans : le
 * monter arme le son de l'écran. Le compte garde la bascule de langue et la déconnexion, avec la
 * confirmation « tes réponses sont enregistrées ».
 */

export type SubjectOption = { code: string; name_en: string; name_ar: string };

/** Famille de couleur d'une matière ; `sky` (maths) quand la matière n'est pas connue. */
export function familyOf(code?: string | null): SubjectFamily {
  return code ? subjectStyle(code).family : "sky";
}

/** Tranche pleine sous les ronds et les pastilles blanches : le pastel de la page, assombri. */
const DEPTH = "shadow-[0_4px_0_rgba(14,29,56,0.1)]";
export const ROUND = cx("grid h-12 w-12 shrink-0 place-items-center rounded-full bg-surface text-ink", DEPTH);
export const PILL = "flex min-h-[44px] items-center gap-2 rounded-full bg-surface px-4 font-display text-[15px] font-semibold text-ink";

/** Fond de page : pastel de la famille, ou `mastered-tint` pour l'écran « tuile débloquée ». */
export function StudentFrame({ family = "sky", celebrate, children }: {
  family?: SubjectFamily; celebrate?: boolean; children: React.ReactNode;
}) {
  return (
    <div className={cx("flex min-h-screen flex-col text-ink", celebrate ? "bg-mastered-tint" : FAMILY_CLASS[family].bg)}>
      {children}
    </div>
  );
}

function SoundRound() {
  // `SoundControl` (socle) a sa propre cible de 44 px : on la pose dans le rond blanc de la maquette.
  return <span className={ROUND}><SoundControl /></span>;
}

const MENU_PANEL = "absolute z-30 flex flex-col gap-0.5 rounded-[18px] border border-line bg-surface p-2 shadow-[0_12px_32px_rgba(14,29,56,0.14)]";
const MENU_ITEM = "flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 py-1.5 text-start text-[15px] text-ink hover:bg-ground";

/** Menu du compte, le même que dans la coque commune : prénom, langue, changement de persona (démo),
 * déconnexion confirmée (les réponses sont déjà enregistrées). */
export function StudentAccount() {
  const me = useMe();
  const { t, toggle, lang } = useLang();
  const confirm = useConfirm();
  const rawSignOut = useSignOut();
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    api.authProviders().then((r) => setDemo(!!r.dev_login)).catch(() => setDemo(false));
  }, []);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, open, useCallback(() => setOpen(false), []));
  const signOut = async () => {
    setOpen(false);
    // retours test 5 : « vos réponses sont enregistrées » seulement quand une question est à l'écran
    const inSession = typeof document !== "undefined" && !!document.querySelector("[data-in-session]");
    if (!(await confirm({ body: t(inSession ? "shell.signout.confirm" : "shell.signout.plain") }))) return;
    rawSignOut();
  };
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}
        aria-label={t("shell.account")} className={cx(ROUND, "at-press hover:text-action")}>
        <Icon name="user" size={20} />
      </button>
      {open && (
        <div role="menu" aria-label={t("shell.account")} className={cx(MENU_PANEL, "end-0 top-14 w-64")}>
          {me?.display_name && <p className="truncate px-3 pt-2 font-display text-[15px] font-semibold text-ink">{me.display_name}</p>}
          {me?.email && <p className="px-3 py-2 text-[13px] text-ink-muted [overflow-wrap:anywhere]">{me.email}</p>}
          <div className="mx-1 my-1.5 h-px bg-line" />
          <button type="button" role="menuitem" onClick={() => { setOpen(false); toggle(); }} className={MENU_ITEM}>
            <Icon name="language" size={20} />
            <span className="flex-1">
              <span className="font-medium" lang={lang === "en" ? "ar" : "en"}>{lang === "en" ? "العربية" : "English"}</span><br />
              <span className="text-[13px] text-ink-muted">{t("shell.lang.switch")}</span>
            </span>
          </button>
          {demo && (
            <button type="button" role="menuitem" onClick={signOut} className={MENU_ITEM}>
              <Icon name="refresh" size={20} /><span className="flex-1 font-medium">{t("persona.switch")}</span>
            </button>
          )}
          <div className="mx-1 my-1.5 h-px bg-line" />
          <button type="button" role="menuitem" onClick={signOut} className={MENU_ITEM}>
            <Icon name="logout" size={20} /><span className="flex-1 font-medium">{t("nav.signout")}</span>
          </button>
        </div>
      )}
    </div>
  );
}

/** Pastille de matière : pictogramme au ton profond de la famille et nom en encre. Avec plusieurs
 * matières, c'est un menu : la carte et le fond suivent la matière choisie. */
export function SubjectPill({ code, subjects, onPick }: {
  code?: string | null; subjects?: SubjectOption[] | null; onPick?: (code: string) => void;
}) {
  const { t, lang } = useLang();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, open, useCallback(() => setOpen(false), []));
  if (!code) return null;
  const st = subjectStyle(code);
  const name = (s?: SubjectOption) => (s ? (lang === "ar" ? s.name_ar : s.name_en) : "");
  const current = subjects?.find((s) => s.code === code);
  const inner = (
    <>
      <Icon name={st.icon} size={22} className={FAMILY_CLASS[st.family].text} />
      <span className="truncate">{name(current)}</span>
    </>
  );
  if (!current) return null;
  if (!onPick || !subjects || subjects.length < 2) return <span className={cx(PILL, "min-w-0")}>{inner}</span>;
  return (
    <div className="relative min-w-0" ref={ref}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={`${t("subject.pick")} : ${name(current)}`}
        onClick={() => setOpen((o) => !o)} className={cx(PILL, "max-w-full")}>
        {inner}
        <Icon name="chevron-down" size={14} />
      </button>
      {open && (
        <div role="menu" aria-label={t("subject.pick")} className={cx(MENU_PANEL, "start-0 top-14 w-64")}>
          {subjects.map((s) => {
            const on = s.code === code;
            const sst = subjectStyle(s.code);
            return (
              <button key={s.code} type="button" role="menuitem" aria-current={on ? "true" : undefined}
                onClick={() => { setOpen(false); onPick(s.code); }} className={cx(MENU_ITEM, on && "bg-action-tint hover:bg-action-tint")}>
                <span className={cx("grid h-9 w-9 shrink-0 place-items-center rounded-xl", FAMILY_CLASS[sst.family].bg, FAMILY_CLASS[sst.family].text)}>
                  <Icon name={sst.icon} size={20} />
                </span>
                <span className={cx("min-w-0 flex-1 truncate font-display", on ? "font-semibold" : "font-medium")}>{name(s)}</span>
                {on && <Icon name="check" size={18} className="text-action" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Barre des écrans hors séance (accueil, rejoindre, fin) : logo, matière ; à droite, ce que l'écran
 * ajoute (`extra` : compteur de tuiles), puis le son et le compte. */
export function HomeBar({ subject, subjects, onPickSubject, extra, logo = true }: {
  subject?: string | null; subjects?: SubjectOption[] | null; onPickSubject?: (code: string) => void;
  extra?: React.ReactNode; logo?: boolean;
}) {
  const { t } = useLang();
  return (
    <header className="flex min-h-[64px] flex-none items-center justify-between gap-2 px-4 sm:min-h-[76px] sm:gap-4 sm:px-7">
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        {logo && <Link href="/student" aria-label={t("app.name")} className="shrink-0"><Logo size={40} /></Link>}
        <SubjectPill code={subject} subjects={subjects} onPick={onPickSubject} />
      </div>
      <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
        {extra}
        <SoundRound />
        <StudentAccount />
      </div>
    </header>
  );
}

/**
 * Barre d'une séance : pause (ou retour), progression teal sur piste blanche, « 5 of 8 », contexte
 * éventuel (question de sortie, évaluation de l'enseignant), son, compte. La barre suit le sens de
 * lecture : en arabe elle se remplit depuis la droite.
 */
export function SessionBar({ leading, fraction, label, shortLabel, ariaLabel, context, family = "sky" }: {
  leading?: React.ReactNode; fraction?: number | null; label?: string | null; ariaLabel?: string;
  /** Sur téléphone, la position en chiffres (« 5 / 8 ») : la barre garde sa place. */
  shortLabel?: string | null;
  context?: React.ReactNode; family?: SubjectFamily;
}) {
  const pct = fraction == null ? null : Math.max(0, Math.min(1, fraction)) * 100;
  return (
    <header className="flex-none px-4 sm:px-7">
      <div className="flex min-h-[64px] items-center gap-2.5 sm:min-h-[76px] sm:gap-4">
        {leading}
        {pct != null ? (
          <div role="img" aria-label={ariaLabel} className="flex h-[18px] min-w-0 flex-1 overflow-hidden rounded-full bg-surface sm:h-5">
            <div className="bar-fill rounded-full bg-mastered" style={{ width: `${pct}%` }} />
          </div>
        ) : <span className="flex-1" />}
        {label && (
          <span className={cx("shrink-0 whitespace-nowrap font-display text-sm font-semibold sm:text-[15px]", FAMILY_CLASS[family].text)}>
            <span className={cx(shortLabel && "max-sm:hidden")}>{label}</span>
            {shortLabel && <span className="num sm:hidden" aria-hidden>{shortLabel}</span>}
          </span>
        )}
        {context && <span className={cx(PILL, "hidden min-w-0 max-w-[320px] lg:flex")}><span className="truncate" dir="auto">{context}</span></span>}
        <SoundRound />
        <StudentAccount />
      </div>
      {/* Tablette étroite et téléphone : le contexte passe sous la barre, il ne serre pas la progression. */}
      {context && <p className={cx(PILL, "mb-1 w-fit max-w-full lg:hidden")}><span className="truncate" dir="auto">{context}</span></p>}
    </header>
  );
}

/** Rond blanc de la barre (pause, retour à l'accueil). `href` en fait un lien. */
export function RoundAction({ label, icon = "close", onClick, href }: { label: string; icon?: string; onClick?: () => void; href?: string }) {
  const cls = cx(ROUND, "at-press hover:text-action");
  if (href) return <Link href={href} aria-label={label} title={label} className={cls}><Icon name={icon} size={22} /></Link>;
  return <button type="button" aria-label={label} title={label} onClick={onClick} className={cls}><Icon name={icon} size={22} /></button>;
}

/**
 * Écran « scène » : une illustration à côté d'un grand titre, une phrase, les actions (fin de
 * séance, tuile débloquée, rejoindre, évaluation envoyée ou fermée). Sur téléphone, l'illustration
 * passe au-dessus. Sans illustration (lycée : aucun personnage), le texte seul, aligné au début.
 */
export function Stage({ art, title, titleClass, lead, children, actions, age = "middle" }: {
  art?: React.ReactNode; title: React.ReactNode; titleClass?: string; lead?: React.ReactNode;
  children?: React.ReactNode; actions?: React.ReactNode; age?: StudentAge;
}) {
  const young = age === "young";
  return (
    <main className="mx-auto flex w-full max-w-[1024px] flex-1 flex-col items-center justify-center gap-6 px-5 pb-10 pt-2 md:flex-row md:gap-12 md:px-14 md:pb-[60px]">
      {art && <div className="flex-none">{art}</div>}
      <div className={cx("flex min-w-0 flex-col gap-3.5", art ? "max-md:items-center max-md:text-center md:flex-1" : "w-full max-w-[720px]")}>
        <h1 className={cx("font-display font-bold", young ? "text-[44px] leading-[50px] md:text-[72px] md:leading-[78px]" : "text-[34px] leading-[40px] md:text-[52px] md:leading-[58px]", titleClass)}>{title}</h1>
        {lead && <div className={cx("font-display font-semibold", young ? "text-[26px] leading-8 md:text-[32px] md:leading-10" : "text-xl leading-7 md:text-2xl md:leading-[30px]")}>{lead}</div>}
        {children}
        {actions && <div className={cx("flex flex-wrap gap-3.5 pt-2.5", !!art && "max-md:justify-center")}>{actions}</div>}
      </div>
    </main>
  );
}

/** Texte courant d'une scène (19 px). */
export const STAGE_BODY = "text-lg leading-7 text-sand-700 md:text-[19px]";

/** Illustration d'une scène du kit, déjà retournée pour l'arabe (jamais retournée une seconde fois). */
export function StageArt({ src, className }: { src: string; className?: string }) {
  // Image décorative : le titre voisin porte le message.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" className={cx("h-[200px] w-[200px] md:h-[340px] md:w-[340px]", className)} />;
}

/** Grand bouton de l'univers élève (56 px, rayon 18), à poser sur `Button` ou `buttonClass`. */
export const BIG = "min-h-[56px] rounded-[18px] px-[30px] text-lg font-bold";
/** Très grand bouton des plus jeunes (maternelle à G2). */
export const HUGE = "min-h-[76px] rounded-[26px] px-11 text-[28px] font-bold";
export const bigFor = (age: StudentAge) => (age === "young" ? HUGE : BIG);
