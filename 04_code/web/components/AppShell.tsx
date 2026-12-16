"use client";

import { GroupSubjects } from "@/components/individual/GroupSubjects";
import { CreditsChip } from "@/components/credits/CreditsChip";
import { resetCredits } from "@/lib/credits";
import { Flash } from "@/components/Flash";
import { gradeLabel } from "@/lib/grade";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { SoundControl } from "@/components/ds/SoundControl";
import { Icon } from "@/components/ds/Icon";
import { SubjectBadge } from "@/components/SubjectTabs";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { ErrorPanel, Loading, cx, useDismiss } from "@/components/ui";
import { api, ApiError, clearToken, endSession, getToken, type SuperContext } from "@/lib/api";
import type { Me } from "@/lib/types";
import { DictKey, fill, translate } from "@/lib/i18n";

const MeCtx = createContext<Me | null>(null);
const SuperCtx = createContext<SuperContext | null>(null);
/** F2 : contexte de la classe (et de l'élève) ouverte par le super admin, sinon null. */
export const useSuperContext = () => useContext(SuperCtx);
export const useMe = () => useContext(MeCtx);

interface NavItem {
  href: string;
  key: DictKey;
}

interface NavSection {
  /** Libellé de contexte au-dessus des entrées (école, organisation, équipe Atlas). */
  label?: string;
  items: NavItem[];
}

/**
 * Refonte G1 (« Règles d'interface ») : barre du haut pour l'enseignant, l'élève et le parent
 * (trois entrées au plus, sélecteur de classe ou d'enfant) ; barre latérale avec sections pour
 * la direction, le coordinateur, le groupe, l'IT et l'équipe Atlas.
 */
const SIDE_ROLES = ["ped_admin", "dept_lead", "group_admin", "it_admin", "content_reviewer", "linguist", "super_admin"];

export function shellKind(me: Me): "top" | "side" {
  return me.roles.some((r) => SIDE_ROLES.includes(r)) ? "side" : "top";
}

/** Classe courante de l'enseignant : celle de l'URL si elle lui appartient, sinon la première. */
function currentClassId(me: Me, pathname: string): string | null {
  const m = pathname.match(/^\/teacher\/([0-9a-f-]{36})/);
  if (m && me.classrooms.some((c) => c.id === m[1])) return m[1];
  // retours test 4 : hors d'une page de classe, la dernière classe ouverte (pas la première de la liste)
  if (typeof window !== "undefined") {
    const last = window.sessionStorage.getItem("atlas.lastClass");
    if (last && me.classrooms.some((c) => c.id === last)) return last;
  }
  return me.classrooms[0]?.id ?? null;
}

/** Matière de la dernière classe ouverte (formulaires sans classe : exercice, import, assistant). */
export function lastClassSubject(me: Me | null): string | null {
  if (!me || typeof window === "undefined") return null;
  const last = window.sessionStorage.getItem("atlas.lastClass");
  return me.classrooms.find((c) => c.id === last)?.subject ?? null;
}

function topNav(me: Me, pathname: string): NavItem[] {
  const r = new Set(me.roles);
  const items: NavItem[] = [];
  if (r.has("teacher")) {
    const cid = currentClassId(me, pathname);
    if (cid) {
      items.push({ href: `/teacher/${cid}/week`, key: "nav.week" });
      items.push({ href: `/teacher/${cid}`, key: "nav.class" });
      // H36 (retours test 2026-12) : les devoirs ont leur entrée (avant : seulement par un lien retour)
      items.push({ href: `/teacher/${cid}/homework`, key: "hw.title" });
    }
    items.push({ href: "/teacher/lessons", key: "nav.exercises" });
  }
  return items;
}

function sideNav(me: Me, schoolName: (id: string) => string | undefined, pathname = ""): NavSection[] {
  const r = new Set(me.roles);
  const sections: NavSection[] = [];
  // F2 · Espace super admin : le sélecteur, puis la classe ouverte (semaine, classe et élèves).
  if (r.has("super_admin")) {
    const items: NavItem[] = [{ href: "/console", key: "nav.console" }, { href: "/super", key: "nav.super" },
      { href: "/super/imports", key: "nav.imports" }, { href: "/super/ai", key: "nav.ai" }];
    const open = superClassroom(me, pathname);
    if (open) items.push({ href: `/teacher/${open}/week`, key: "nav.week" }, { href: `/teacher/${open}`, key: "super.open.class" },
      { href: `/teacher/${open}/homework`, key: "hw.title" });
    sections.push({ label: "__super__", items });
  }
  if (r.has("ped_admin")) {
    const school = me.schools[0];
    if (school) sections.push({ label: school.name, items: [
      { href: `/admin/${school.id}`, key: "nav.school" },
      { href: `/admin/${school.id}/classes`, key: "nav.classes" },
      { href: `/admin/${school.id}/report`, key: "nav.report" },
      { href: `/admin/${school.id}/credits`, key: "nav.credits" },
    ] });
  }
  if (r.has("dept_lead")) {
    const schoolId = me.department_scopes[0]?.school_id;
    const items: NavItem[] = [];
    if (schoolId) items.push({ href: `/department/${schoolId}`, key: "nav.department" });
    items.push({ href: "/teacher/lessons", key: "nav.exercises" });
    sections.push({ label: schoolId ? schoolName(schoolId) : undefined, items });
  }
  if (r.has("teacher") && !r.has("dept_lead")) {
    const cid = me.classrooms[0]?.id;
    const items: NavItem[] = [];
    if (cid) items.push({ href: `/teacher/${cid}/week`, key: "nav.week" }, { href: `/teacher/${cid}`, key: "nav.class" });
    items.push({ href: "/teacher/lessons", key: "nav.exercises" });
    sections.push({ items });
  }
  if (r.has("group_admin")) {
    const org = me.organizations[0];
    if (org) {
      const items: NavItem[] = [{ href: `/group/${org.id}`, key: "nav.group" }];
      // H34 : le rapport d'une école ouvert depuis la vue groupe s'allume dans le menu
      const rep = pathname.match(/^\/admin\/([0-9a-f-]{36})\/report/);
      if (rep && !r.has("ped_admin")) items.push({ href: `/admin/${rep[1]}/report`, key: "nav.report" });
      sections.push({ label: org.name, items });
    }
  }
  if (r.has("it_admin")) {
    // G5 : la console IT en cinq pages (maquettes v2).
    sections.push({ label: me.organizations[0]?.name, items: [
      { href: "/it", key: "nav.setup" },
      { href: "/it/sign-in", key: "nav.signin" },
      { href: "/it/rosters", key: "nav.rosters" },
      { href: "/it/people", key: "nav.people" },
      { href: "/it/classes", key: "nav.it.classes" },
      { href: "/it/credits", key: "nav.credits" },
      { href: "/it/assistants", key: "nav.assistants" },
      { href: "/it/notifications", key: "nav.notifications" },
      { href: "/it/data", key: "nav.data" },
    ] });
  }
  const atlas: NavItem[] = [];
  if (r.has("content_reviewer") || r.has("super_admin")) {
    atlas.push({ href: "/ops/review", key: "nav.review" }, { href: "/ops/banks", key: "nav.banks" }, { href: "/ops/questions", key: "nav.questions" },
      { href: "/ops/lessons", key: "nav.lessons" });
  }
  // Refonte C3 / D6 : curriculums, écoles et pilotes — opérations Atlas, super admin seul.
  if (r.has("super_admin")) atlas.push({ href: "/ops/curricula", key: "nav.curricula" }, { href: "/ops/tenants", key: "nav.tenants" });
  if (r.has("linguist") || r.has("super_admin")) atlas.push({ href: "/linguist", key: "nav.linguist" });
  if (atlas.length) sections.push({ label: "__atlas__", items: atlas });
  return sections;
}

/** Classe ouverte par le super admin (F2) : une page /teacher/<id>/… dont il n'est pas l'enseignant. */
export function superClassroom(me: Me, pathname: string): string | null {
  if (!me.roles.includes("super_admin")) return null;
  const m = pathname.match(/^\/teacher\/([0-9a-f-]{36})(\/|$)/);
  if (!m || me.classrooms.some((c) => c.id === m[1])) return null;
  return m[1];
}

/**
 * Un seul élément actif, toujours : l'entrée dont l'adresse est le plus long préfixe du chemin.
 * Exception enseignant : groupe, preuve et check-in relèvent de « This week ».
 */
export function activeHref(items: NavItem[], pathname: string): string | null {
  const teacher = pathname.match(/^(\/teacher\/[0-9a-f-]{36})\/(week|actions|checkin|homework)(\/|$)/);
  if (teacher && !(teacher[2] === "homework" && items.some((it) => it.href === `${teacher[1]}/homework`))) {
    const week = items.find((it) => it.href === `${teacher[1]}/week`);
    if (week) return week.href;
  }
  // Phase I : l'import de documents relève de « Mes exercices »
  if (pathname.startsWith("/teacher/imports") || pathname.startsWith("/teacher/assistant")) pathname = "/teacher/lessons/imports";
  let best: string | null = null;
  for (const it of items) {
    if (pathname === it.href || pathname.startsWith(it.href + "/")) {
      if (!best || it.href.length > best.length) best = it.href;
    }
  }
  // Retours test 3 : une classe ouverte en lecture seule (coordinateur, direction) garde surlignée
  // l'entrée d'où l'on vient (revue de département, vue d'école)
  if (!best && pathname.startsWith("/teacher/")) {
    best = items.find((it) => it.href.startsWith("/department/"))?.href
      ?? items.find((it) => /^\/admin\/[0-9a-f-]{36}$/.test(it.href))?.href ?? null;
  }
  return best;
}

const SECTION_ROLES: [string, string[]][] = [
  ["/it", ["it_admin", "super_admin"]],
  ["/student", ["student"]],
  ["/parent/", ["parent"]],
  ["/ops/curricula", ["super_admin"]],
  ["/ops/tenants", ["super_admin"]],
  ["/ops", ["content_reviewer", "super_admin"]],
  ["/linguist", ["linguist", "super_admin"]],
  ["/super", ["super_admin"]],
  ["/console", ["super_admin"]],
  ["/department/", ["dept_lead", "super_admin"]],
  ["/group/", ["group_admin", "super_admin"]],
  ["/admin/", ["ped_admin", "group_admin", "super_admin"]],
  ["/teacher/", ["teacher", "dept_lead", "ped_admin", "super_admin"]],
];

function sectionAllowed(me: Me, pathname: string): boolean {
  const hit = SECTION_ROLES.find(([prefix]) => pathname === prefix.replace(/\/$/, "") || pathname.startsWith(prefix.endsWith("/") ? prefix : prefix + "/") || pathname === prefix);
  if (!hit) return true;
  if (!hit[1].some((r) => me.roles.includes(r as never))) return false;
  // un coordinateur n'a de revue de département que dans les écoles où il en a une
  const dep = pathname.match(/^\/department\/([0-9a-f-]{36})/);
  if (dep && !me.roles.includes("super_admin")) return (me.department_scopes ?? []).some((d) => d.school_id === dep[1]);
  return true;
}

function currentLang(): "en" | "ar" {
  return typeof window !== "undefined" && window.localStorage.getItem("atlas.lang") === "ar" ? "ar" : "en";
}

export function AppShell({ children, narrow, chrome }: { children: React.ReactNode; narrow?: boolean; chrome?: "none" }) {
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    api
      .me()
      .then(setMe)
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) {
          clearToken();
          router.replace("/login");
        } else {
          setError(e.message);
        }
      });
  }, [router]);

  useIdleSignOut(!!me?.own_card);
  useEffect(() => {
    if (me?.own_card) { try { window.sessionStorage.setItem(CARD_KEY, "1"); } catch { /* stockage indisponible */ } }
  }, [me]);

  if (error) return <CenterMessage>{error}</CenterMessage>;
  if (!me) return <FullLoading />;

  const width = narrow ? "max-w-2xl" : "max-w-[1000px]";
  // Retours test 3 : une section ouverte par un rôle qui n'y a pas droit affiche partout le même
  // refus clair. Le serveur refuse de toute façon ; ceci n'est que l'affichage.
  if (!sectionAllowed(me, pathname)) {
    children = <ErrorPanel detail={translate("error.forbidden", currentLang())} />;
    chrome = undefined;
  }
  // `chrome="none"` : l'univers élève a sa propre barre (pastel de la matière, carte, son) ;
  // la coque ne fournit alors que la session et le compte.
  if (chrome === "none") return <MeCtx.Provider value={me}>{children}</MeCtx.Provider>;
  return (
    <MeCtx.Provider value={me}>
      {shellKind(me) === "side" ? (
        <div className="min-h-screen bg-ground md:flex">
          <Sidebar me={me} />
          <main className={cx("w-full min-w-0 px-4 pb-12 pt-5 sm:px-10 sm:pt-7", narrow ? "mx-auto max-w-2xl" : "max-w-[1160px]")}>
            <SuperScope me={me}><DeptBack me={me} /><Flash />{children}</SuperScope>
          </main>
        </div>
      ) : (
        <div className="min-h-screen bg-ground">
          <TopBar me={me} />
          <main className={cx("mx-auto px-4 pb-12 pt-4 sm:px-8", width)}><Flash /><GroupSubjects me={me} />{children}</main>
        </div>
      )}
    </MeCtx.Provider>
  );
}

function useDemo() {
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    api.authProviders().then((r) => setDemo(!!r.dev_login)).catch(() => setDemo(false));
  }, []);
  return demo;
}

export function useSignOut() {
  const router = useRouter();
  return () => {
    endSession();          // K1 : la session est fermée côté serveur, le jeton oublié aussitôt
    resetCredits();
    // retours test 4 : la pause est rangée par élève (rien ne passe au suivant sur une tablette
    // partagée) ; on retire seulement l'ancienne clé commune et le bandeau en attente
    try {
      window.localStorage.removeItem("atlas.session.paused");
      window.sessionStorage.removeItem("atlas.flash");
    } catch { /* stockage indisponible */ }
    // K4 : un élève entré par sa carte revient à l'écran des cartes, pas à la connexion des adultes.
    let card = false;
    try { card = window.sessionStorage.getItem(CARD_KEY) === "1"; window.sessionStorage.removeItem(CARD_KEY); } catch { /* idem */ }
    router.replace(card ? "/enter" : "/login");
  };
}

/** K4 : posé par `/enter` quand un élève entre par sa carte (appareil partagé). */
export const CARD_KEY = "atlas.card";
const CARD_IDLE_MS = 60 * 60 * 1000;

/** Appareil partagé : un élève à carte est déconnecté après une heure sans geste. */
function useIdleSignOut(on: boolean) {
  const signOut = useSignOut();
  const ref = useRef(signOut);
  ref.current = signOut;
  useEffect(() => {
    if (!on) return;
    let timer = window.setTimeout(() => ref.current(), CARD_IDLE_MS);
    const reset = () => { window.clearTimeout(timer); timer = window.setTimeout(() => ref.current(), CARD_IDLE_MS); };
    const events = ["pointerdown", "keydown", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    return () => { window.clearTimeout(timer); events.forEach((e) => window.removeEventListener(e, reset)); };
  }, [on]);
}

/** Icône de chaque entrée de navigation (design system, coque latérale). */
const NAV_ICON: Partial<Record<DictKey, string>> = {
  "nav.week": "calendar", "nav.class": "class", "hw.title": "pencil", "nav.exercises": "copy", "super.open.class": "class",
  "nav.school": "home", "nav.classes": "class", "nav.report": "download", "nav.department": "calendar", "nav.group": "school",
  "nav.setup": "settings", "nav.signin": "lock", "nav.rosters": "copy", "nav.people": "student", "nav.credits": "skill", "nav.assistants": "link", "nav.notifications": "message",
  "nav.data": "eye", "nav.review": "filter", "nav.banks": "skill", "nav.questions": "help", "nav.lessons": "report",
  "nav.curricula": "map", "nav.tenants": "school", "nav.linguist": "language", "nav.console": "search", "nav.super": "project",
  "nav.imports": "download", "nav.ai": "settings",
};

function NavLink({ item, active, block, onClick }: { item: NavItem; active: boolean; block?: boolean; onClick?: () => void }) {
  const { t } = useLang();
  if (block) {
    return (
      <Link
        href={item.href}
        onClick={onClick}
        aria-current={active ? "page" : undefined}
        className={cx(
          "flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-[15px] transition-colors",
          active ? "bg-action-tint font-semibold text-action" : "font-medium text-ink hover:bg-ground",
        )}
      >
        <Icon name={NAV_ICON[item.key] ?? "skill"} size={20} />
        {t(item.key)}
      </Link>
    );
  }
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex min-h-[48px] shrink-0 items-center whitespace-nowrap px-3 text-[15px] transition-colors lg:min-h-[64px]",
        "max-lg:px-3.5 max-lg:font-display",
        active ? "font-semibold text-action shadow-[inset_0_-3px_0_var(--action)]" : "font-medium text-ink-muted hover:text-ink",
      )}
    >
      {t(item.key)}
    </Link>
  );
}

function Brand({ compact }: { compact?: boolean }) {
  const { t } = useLang();
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label={t("app.name")}>
      <Logo />
      {/* Sur téléphone, le symbole seul : la barre garde la place du sélecteur et du compte. */}
      <span className={cx("font-display text-[17px] font-semibold text-ink", compact && "hidden sm:inline")}>{t("app.name")}</span>
    </Link>
  );
}

export function LangSwitch({ className, icon }: { className?: string; icon?: boolean }) {
  const { t, toggle, lang } = useLang();
  return (
    <button type="button" onClick={toggle} lang={lang === "en" ? "ar" : "en"} aria-label={t("shell.lang.switch")}
      className={cx("min-h-[44px] text-[15px] text-ink hover:text-action", className)}>
      {icon && <Icon name="language" size={20} />}
      {lang === "en" ? "العربية" : "English"}
    </button>
  );
}

function TopBar({ me }: { me: Me }) {
  const { t } = useLang();
  const pathname = usePathname();
  const items = topNav(me, pathname);
  const active = activeHref(items, pathname);
  const isStudent = me.roles.includes("student") && !me.roles.includes("teacher") && !me.roles.includes("parent");
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-surface print:hidden">
      <div className="mx-auto flex min-h-[56px] min-w-0 max-w-[1120px] items-center gap-x-3 px-4 lg:min-h-[64px] sm:gap-x-5 sm:px-8">
        <Brand compact />
        {me.roles.includes("teacher") && me.classrooms.length > 0 && <ClassSwitcher me={me} />}
        {me.roles.includes("parent") && me.child_student_ids.length > 0 && <ChildSwitcher me={me} />}
        {/* retours test 3 : en ligne seulement à partir de 1024 px ; en dessous (tablette, téléphone),
            les entrées passent sur une seconde ligne qui défile : plus rien ne sort de l'écran */}
        <nav aria-label={t("shell.nav")} className="hidden grow gap-1 lg:flex">
          {items.map((it) => <NavLink key={it.href} item={it} active={it.href === active} />)}
        </nav>
        <div className="ms-auto flex items-center gap-2 sm:gap-3">
          {/* Le son n'existe que côté élève, avec sa commande muet toujours visible. */}
          {isStudent && <SoundControl />}
          {/* K6 : solde de crédits IA (absent pour un compte qui n'en a pas : staff, élève, parent) */}
          {me.roles.includes("teacher") && <CreditsChip />}
          <LangSwitch className="hidden px-3 sm:block" />
          {/* un seul menu compte pour tout le monde (élève et parent compris) */}
          <AccountMenu me={me} confirmSignOut={isStudent && pathname.startsWith("/student")} />
        </div>
      </div>
      {items.length > 0 && (
        <nav aria-label={t("shell.nav")} className="flex overflow-x-auto px-1.5 [scrollbar-width:none] lg:hidden">
          {items.map((it) => <NavLink key={it.href} item={it} active={it.href === active} />)}
        </nav>
      )}
    </header>
  );
}

const MENU_PANEL = "absolute z-30 flex flex-col gap-0.5 rounded-[18px] border border-line bg-surface p-2 shadow-[0_12px_32px_rgba(14,29,56,0.14)]";
const MENU_ITEM = "flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 py-1.5 text-start text-[15px] text-ink hover:bg-ground";

function AccountMenu({ me, confirmSignOut = false }: { me: Me; confirmSignOut?: boolean }) {
  const { t, toggle, lang } = useLang();
  const confirm = useConfirm();
  const demo = useDemo();
  const rawSignOut = useSignOut();
  const [open, setOpen] = useState(false);
  const signOut = async () => {
    setOpen(false); // retours test 3 : le menu ne reste pas ouvert derrière la confirmation
    const inSession = typeof document !== "undefined" && !!document.querySelector("[data-in-session]");
    if (confirmSignOut && !(await confirm({ body: t(inSession ? "shell.signout.confirm" : "shell.signout.plain") }))) return;
    rawSignOut();
  };
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, open, useCallback(() => setOpen(false), []));
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("shell.account")}
        className="grid h-11 w-11 place-items-center rounded-full border border-line bg-surface text-ink hover:bg-ground"
      >
        <Icon name="user" size={18} />
      </button>
      {open && (
        <div role="menu" aria-label={t("shell.account")} className={cx(MENU_PANEL, "end-0 top-12 w-64")}>
          {me.display_name && <p className="truncate px-3 pt-2 text-[15px] font-semibold text-ink">{me.display_name}</p>}
          {me.email && <p className="px-3 py-2 text-[13px] text-ink-muted [overflow-wrap:anywhere]">{me.email}</p>}
          <div className="mx-1 my-1.5 h-px bg-line" />
          {/* K8 : un enseignant individuel gère lui-même son compte (connexion, export, suppression). */}
          {me.individual && (
            <Link href="/account" role="menuitem" onClick={() => setOpen(false)} className={MENU_ITEM}>
              <Icon name="settings" size={20} /><span className="flex-1 font-medium">{t("acct.title")}</span>
            </Link>
          )}
          {/* J1 : un enseignant relie ici l'assistant qu'il utilise déjà. */}
          {me.roles.includes("teacher") && me.classrooms.length > 0 && (
            <Link href="/teacher/connector" role="menuitem" onClick={() => setOpen(false)} className={MENU_ITEM}>
              <Icon name="link" size={20} /><span className="flex-1 font-medium">{t("cn.title")}</span>
            </Link>
          )}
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

/** Sélecteur en pastille (classe, enfant) : le choix courant, un menu avec une ligne par choix. */
function PillMenu({ label, text, items, current, onPick }: {
  label: string; text: string; current: string | null; onPick: (id: string) => void;
  items: { id: string; title: string; sub?: string; subject?: string }[];
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, open, useCallback(() => setOpen(false), []));
  return (
    <div className="relative min-w-0" ref={ref}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={label} onClick={() => setOpen((o) => !o)}
        className="flex min-h-[44px] max-w-[46vw] items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-[15px] font-medium text-ink hover:bg-ground max-sm:font-display max-sm:font-semibold">
        <span className="truncate">{text}</span>
        <Icon name="chevron-down" size={14} />
      </button>
      {open && (
        <div role="menu" aria-label={label} className={cx(MENU_PANEL, "start-0 top-12 max-h-[70vh] w-72 overflow-y-auto")}>
          {items.map((it) => {
            const on = it.id === current;
            return (
              <button key={it.id} type="button" role="menuitem" aria-current={on ? "true" : undefined}
                onClick={() => { setOpen(false); onPick(it.id); }} className={cx(MENU_ITEM, on && "bg-action-tint hover:bg-action-tint")}>
                {it.subject && <SubjectBadge code={it.subject} />}
                <span className="min-w-0 flex-1">
                  <span className={cx("block truncate", on ? "font-semibold" : "font-medium")}>{it.title}</span>
                  {it.sub && <span className="block text-[13px] text-ink-muted">{it.sub}</span>}
                </span>
                {on && <Icon name="check" size={18} className="text-action" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Sélecteur de classe : garde la même page (semaine, classe…) pour la classe choisie. */
function ClassSwitcher({ me }: { me: Me }) {
  const { t } = useLang();
  const router = useRouter();
  const pathname = usePathname();
  // dernière classe ouverte : le formulaire d'exercice en prend la matière par défaut
  useEffect(() => {
    const m = pathname.match(/^\/teacher\/([0-9a-f-]{36})/);
    if (m && me.classrooms.some((c) => c.id === m[1])) window.sessionStorage.setItem("atlas.lastClass", m[1]);
  }, [pathname, me]);
  // une URL de classe hors de la liste (autre enseignant) : aucune classe sélectionnée à tort
  const m0 = pathname.match(/^\/teacher\/([0-9a-f-]{36})/);
  const current = m0 && !me.classrooms.some((c) => c.id === m0[1]) ? null : currentClassId(me, pathname);
  function go(id: string) {
    // Même écran pour la classe choisie : « My class » et fiche élève → classe, le reste → semaine.
    const m = pathname.match(/^\/teacher\/[0-9a-f-]{36}(\/.*)?$/);
    const sub = m ? m[1] ?? "" : null;
    router.push(`/teacher/${id}${sub === "" || (sub && sub.startsWith("/s/")) ? "" : "/week"}`);
  }
  const cur = me.classrooms.find((c) => c.id === current);
  // par niveau (maternelle d'abord), puis par nom : « 2A » avant « 10B »
  const sorted = [...me.classrooms].sort((a, b) => ((a.grade ?? 99) - (b.grade ?? 99)) || a.name.localeCompare(b.name, undefined, { numeric: true }));
  return (
    <PillMenu label={t("shell.class.pick")} current={cur?.id ?? null} onPick={go}
      text={cur ? fill(t("shell.class"), { name: cur.name }) : t("shell.class.pick")}
      items={sorted.map((c) => ({
        id: c.id, title: fill(t("shell.class"), { name: c.name }), subject: c.subject,
        sub: c.grade != null ? gradeLabel(t, c.grade) : undefined,
      }))} />
  );
}

/** Sélecteur d'enfant (fratries) : prénom venu de l'IdP de l'école (G0). */
function ChildSwitcher({ me }: { me: Me }) {
  const { t } = useLang();
  const router = useRouter();
  const pathname = usePathname();
  const [kids, setKids] = useState<{ student_id: string; label: string }[]>([]);
  useEffect(() => {
    api.parentChildren().then((r) => setKids(r.children)).catch(() => setKids([]));
  }, []);
  const m = pathname.match(/^\/parent\/([0-9a-f-]{36})/);
  const current = m?.[1] ?? me.child_student_ids[0];
  if (kids.length === 0) return null;
  return (
    <PillMenu label={t("shell.child.pick")} current={current} onPick={(id) => router.push(`/parent/${id}`)}
      text={kids.find((k) => k.student_id === current)?.label ?? t("shell.child.pick")}
      items={kids.map((k) => ({ id: k.student_id, title: k.label }))} />
  );
}

function Sidebar({ me }: { me: Me }) {
  const { t } = useLang();
  const pathname = usePathname();
  const demo = useDemo();
  const signOut = useSignOut();
  const [drawer, setDrawer] = useState(false);
  useEffect(() => { setDrawer(false); }, [pathname]);
  const schoolName = (id: string) => me.schools.find((x) => x.id === id)?.name;
  const sections = sideNav(me, schoolName, pathname);
  const all = sections.flatMap((s) => s.items);
  const active = activeHref(all, pathname);
  const current = all.find((it) => it.href === active);
  const label = (l?: string) => (l === "__atlas__" ? t("nav.section.atlas") : l === "__super__" ? t("nav.section.super") : l);
  const FOOT = "flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-start text-[15px] font-medium text-ink hover:bg-ground";
  const panel = (
    <>
      <div className="px-3 pb-2 pt-1"><Brand /></div>
      {/* retours test 4 : la liste défile ; la barre de défilement reste visible pour le signaler */}
      <nav aria-label={t("shell.nav")} className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto [scrollbar-gutter:stable] [scrollbar-width:thin]">
        {sections.map((sec, i) => (
          <div key={i} className="flex flex-col gap-0.5">
            {label(sec.label) && <p className="mx-3 mb-1 mt-3.5 text-xs font-semibold uppercase tracking-[0.04em] text-ink-muted">{label(sec.label)}</p>}
            {sec.items.map((it) => <NavLink key={it.href} item={it} active={it.href === active} block />)}
          </div>
        ))}
      </nav>
      <div className="mt-2 flex flex-col gap-0.5 border-t border-line pt-2 shadow-[0_-10px_12px_-12px_rgba(27,26,23,0.35)]">
        {me.email && <p className="px-3 py-2 text-[13px] text-ink-muted [overflow-wrap:anywhere]">{me.email}</p>}
        <LangSwitch icon className={cx(FOOT, "font-normal")} />
        {demo && (
          <button type="button" onClick={signOut} className={FOOT}><Icon name="refresh" size={20} />{t("persona.switch")}</button>
        )}
        <button type="button" onClick={signOut} className={FOOT}><Icon name="logout" size={20} />{t("nav.signout")}</button>
      </div>
    </>
  );
  return (
    <>
      {/* Téléphone : barre avec le titre de la page courante, le menu s'ouvre en tiroir. */}
      <header className="sticky top-0 z-20 flex min-h-[56px] items-center justify-between gap-2 border-b border-line bg-surface px-4 md:hidden print:hidden">
        <span className="flex min-w-0 items-center gap-2.5 font-display font-semibold text-ink">
          <Logo /><span className="truncate">{current ? t(current.key) : t("app.name")}</span>
        </span>
        <button type="button" aria-label={t(drawer ? "shell.menu.close" : "shell.menu.open")} aria-expanded={drawer} onClick={() => setDrawer((d) => !d)}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-line bg-surface text-ink">
          <Icon name={drawer ? "close" : "more"} size={20} />
        </button>
      </header>
      {drawer && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-night/45" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 start-0 flex w-[300px] max-w-[85vw] flex-col bg-surface px-3 py-4">{panel}</div>
        </div>
      )}
      {/* Bureau : barre latérale fixe. */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-e border-line bg-surface px-3 py-4 md:flex print:!hidden">{panel}</aside>
    </>
  );
}

export function Logo({ size = 30 }: { size?: number }) {
  // Symbole de la marque (charte, « Logo ») : il vient du code et ne se redessine pas.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/kit/V02/F2/favicon.svg" alt="" width={size} height={size} className="shrink-0" />;
}

function FullLoading() {
  const { t } = useLang();
  return (
    <div className="grid min-h-screen place-items-center bg-sand-50">
      <Loading label={t("common.loading")} />
    </div>
  );
}

function CenterMessage({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center bg-sand-50 px-4">
      <div role="alert" className="rounded-2xl bg-white px-6 py-5 text-sm text-danger shadow-card">{children}</div>
    </div>
  );
}

/**
 * F2 · Bandeau « vous consultez 4B · Al Noor en super admin ». L'appel à /super/context
 * journalise chaque ouverture d'une classe ou d'un élève (audit_log) et donne les libellés,
 * partagés avec la page par `useSuperContext`.
 */
/** H34 (retours test 2026-12) : le coordinateur qui ouvre une classe depuis la revue de
 * département retrouve un retour vers elle (vue enseignant en lecture seule). */
function DeptBack({ me }: { me: Me }) {
  const { t } = useLang();
  const pathname = usePathname();
  if (!me.roles.includes("dept_lead") || me.roles.includes("teacher")) return null;
  const cid = pathname.match(/^\/teacher\/([0-9a-f-]{36})/)?.[1];
  if (!cid) return null;
  const cls = me.classrooms.find((c) => c.id === cid);
  if (!cls) return null;
  return (
    <div className="mb-4">
      <Link href={`/department/${cls.school_id}`} className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-brand-600 hover:underline">
        <span aria-hidden className="rtl-flip">‹</span> {t("dept.back")}
      </Link>
    </div>
  );
}

function SuperScope({ me, children }: { me: Me; children: React.ReactNode }) {
  const { t, lang } = useLang();
  const pathname = usePathname();
  const classroomId = superClassroom(me, pathname);
  const studentId = pathname.match(/^\/teacher\/[0-9a-f-]{36}\/s\/([0-9a-f-]{36})/)?.[1];
  const [ctx, setCtx] = useState<SuperContext | null>(null);
  useEffect(() => {
    setCtx(null);
    if (classroomId) api.superContext(classroomId, studentId).then(setCtx).catch(() => setCtx(null));
  }, [classroomId, studentId]);
  const where = ctx ? [
    ctx.student?.display_name,
    `${ctx.classroom.grade != null ? `${gradeLabel(t, ctx.classroom.grade)} · ` : ""}${ctx.classroom.name}`,
    ctx.school.name,
  ].filter(Boolean).join(" · ") : "";
  // Le fournisseur est toujours là (valeur nulle d'abord) : la page ne se remonte pas quand le contexte arrive.
  return (
    <SuperCtx.Provider value={classroomId ? ctx : null}>
      {classroomId && ctx && (
        <div className="mb-5 flex min-h-[44px] flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-brand-100 bg-action-tint px-4 py-2 text-sm" role="status">
          <Icon name="eye" size={18} className="text-action" />
          <p className="text-ink">
            {fill(t("super.banner"), { where, subject: lang === "ar" ? ctx.subject.name_ar : ctx.subject.name_en })}
          </p>
          <Link href={`/super?school=${ctx.school.id}`} className="font-semibold text-action hover:underline">{t("super.banner.change")}</Link>
        </div>
      )}
      {children}
    </SuperCtx.Provider>
  );
}
