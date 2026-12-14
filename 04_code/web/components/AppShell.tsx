"use client";

import { Flash } from "@/components/Flash";
import { gradeLabel } from "@/lib/grade";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { Loading, cx, useDismiss, ErrorPanel } from "@/components/ui";
import { api, ApiError, clearToken, getToken, type SuperContext } from "@/lib/api";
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
  return me.classrooms[0]?.id ?? null;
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

export function AppShell({ children, narrow }: { children: React.ReactNode; narrow?: boolean }) {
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

  if (error) return <CenterMessage>{error}</CenterMessage>;
  if (!me) return <FullLoading />;

  const width = narrow ? "max-w-2xl" : "max-w-6xl";
  // Retours test 3 : une section ouverte par un rôle qui n'y a pas droit affiche partout le même
  // refus clair (au lieu de « Could not load integration » ou « Something went wrong »). Le
  // serveur refuse de toute façon ; ceci n'est que l'affichage.
  if (!sectionAllowed(me, pathname)) children = <ErrorPanel detail={translate("error.forbidden", currentLang())} />;
  return (
    <MeCtx.Provider value={me}>
      {shellKind(me) === "side" ? (
        <div className="min-h-screen bg-sand-50 md:flex">
          <Sidebar me={me} />
          <main className={cx("mx-auto w-full px-4 py-8 sm:px-8", width)}>
            <SuperScope me={me}><DeptBack me={me} /><Flash />{children}</SuperScope>
          </main>
        </div>
      ) : (
        <div className="min-h-screen bg-sand-50">
          <TopBar me={me} />
          <main className={cx("mx-auto px-4 py-8 sm:px-6", width)}><Flash />{children}</main>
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
    clearToken();
    router.replace("/login");
  };
}

function NavLink({ item, active, block }: { item: NavItem; active: boolean; block?: boolean }) {
  const { t } = useLang();
  if (block) {
    return (
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cx(
          "block rounded-xl px-3 py-2.5 text-[15px] font-semibold transition-colors",
          active ? "bg-brand-50 text-brand-600" : "text-sand-800 hover:bg-sand-50",
        )}
      >
        {t(item.key)}
      </Link>
    );
  }
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cx(
        "-mb-px flex h-16 items-center whitespace-nowrap border-b-2 px-2 text-[15px] font-semibold transition-colors",
        active ? "border-brand-600 text-brand-600" : "border-transparent text-sand-500 hover:text-sand-800",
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
      {/* Sur téléphone, le logo seul : la barre garde la place du sélecteur et du compte. */}
      <span className={cx("text-[17px] font-semibold text-sand-800", compact && "hidden sm:inline")}>{t("app.name")}</span>
    </Link>
  );
}

export function LangSwitch({ className }: { className?: string }) {
  const { toggle, lang } = useLang();
  return (
    <button onClick={toggle} className={cx("text-[15px] text-sand-800 hover:text-brand-600", className)} aria-label="Switch language">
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
    <header className="sticky top-0 z-20 border-b border-sand-200 bg-white">
      <div className="mx-auto flex h-16 min-w-0 max-w-6xl items-center gap-3 px-4 sm:gap-6 sm:px-6">
        <Brand compact />
        {me.roles.includes("teacher") && me.classrooms.length > 0 && <ClassSwitcher me={me} />}
        {me.roles.includes("parent") && me.child_student_ids.length > 0 && <ChildSwitcher me={me} />}
        {/* retours test 3 : en ligne seulement à partir de 1024 px ; en dessous (tablette), les
            entrées passent sur une seconde ligne qui défile — plus rien ne sort de l'écran */}
        <nav className="hidden items-stretch gap-5 lg:flex">
          {items.map((it) => <NavLink key={it.href} item={it} active={it.href === active} />)}
        </nav>
        <div className="ms-auto flex items-center gap-3 sm:gap-4">
          <LangSwitch />
          {/* H33 (retours test 2026-12) : un seul menu compte pour tout le monde (élève et parent compris) */}
          <AccountMenu me={me} confirmSignOut={isStudent && pathname.startsWith("/student")} />
        </div>
      </div>
      {items.length > 0 && (
        <nav className="flex gap-5 overflow-x-auto border-t border-sand-200 px-4 lg:hidden">
          {items.map((it) => <NavLink key={it.href} item={it} active={it.href === active} />)}
        </nav>
      )}
    </header>
  );
}

function AccountMenu({ me, confirmSignOut = false }: { me: Me; confirmSignOut?: boolean }) {
  const { t } = useLang();
  const confirm = useConfirm();
  const demo = useDemo();
  const rawSignOut = useSignOut();
  const [open, setOpen] = useState(false);
  const signOut = async () => {
    setOpen(false);           // retours test 3 : le menu ne reste pas ouvert derrière la confirmation
    if (confirmSignOut && !(await confirm({ body: t("shell.signout.confirm") }))) return;
    rawSignOut();
  };
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, open, useCallback(() => setOpen(false), []));
  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("shell.account")}
        className="grid h-11 w-11 place-items-center rounded-full bg-white text-sand-800 ring-1 ring-sand-200 hover:bg-sand-50"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <div role="menu" className="absolute end-0 top-12 z-30 w-64 rounded-2xl bg-white p-2 ring-1 ring-sand-200 shadow-lift">
          {me.display_name && <p className="truncate px-3 pt-2 text-[15px] font-semibold text-sand-800">{me.display_name}</p>}
          {me.email && <p className="truncate px-3 py-2 text-sm text-sand-500">{me.email}</p>}
          {demo && (
            <button role="menuitem" onClick={signOut} className="block w-full rounded-xl px-3 py-2.5 text-start text-[15px] text-sand-800 hover:bg-sand-50">
              {t("persona.switch")}
            </button>
          )}
          <button role="menuitem" onClick={signOut} className="block w-full rounded-xl px-3 py-2.5 text-start text-[15px] text-sand-800 hover:bg-sand-50">
            {t("nav.signout")}
          </button>
        </div>
      )}
    </div>
  );
}

const SELECT_CLASS =
  "min-h-[44px] max-w-[11rem] appearance-none truncate rounded-xl bg-white py-2 pe-10 ps-4 text-[15px] font-semibold text-sand-800 ring-1 ring-sand-200 hover:bg-sand-50 sm:max-w-xs";

function Chevron() {
  return (
    <svg className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-sand-800" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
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
  return (
    <div className="relative">
      <label htmlFor="class-switcher" className="sr-only">{t("shell.class.pick")}</label>
      <select id="class-switcher" aria-label={t("shell.class.pick")} value={current && me.classrooms.some((c) => c.id === current) ? current : ""}
        onChange={(e) => go(e.target.value)} className={SELECT_CLASS}>
        {/* classe hors de la liste (URL d'une autre classe) : aucune classe ne paraît choisie à tort */}
        {!(current && me.classrooms.some((c) => c.id === current)) && <option value="" disabled>{t("shell.class.pick")}</option>}
        {/* par niveau (maternelle d'abord), puis par nom : « 2A » avant « 10B » */}
        {[...me.classrooms].sort((a, b) => ((a.grade ?? 99) - (b.grade ?? 99)) || a.name.localeCompare(b.name, undefined, { numeric: true }))
          .map((c) => (
            <option key={c.id} value={c.id}>{fill(t("shell.class"), { name: c.name })}</option>
          ))}
      </select>
      <Chevron />
    </div>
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
    <div className="relative">
      <select aria-label={t("shell.child.pick")} value={current} onChange={(e) => router.push(`/parent/${e.target.value}`)} className={SELECT_CLASS}>
        {kids.map((k) => <option key={k.student_id} value={k.student_id}>{k.label}</option>)}
      </select>
      <Chevron />
    </div>
  );
}

function Sidebar({ me }: { me: Me }) {
  const { t } = useLang();
  const pathname = usePathname();
  const demo = useDemo();
  const signOut = useSignOut();
  const schoolName = (id: string) => me.schools.find((x) => x.id === id)?.name;
  const sections = sideNav(me, schoolName, pathname);
  const all = sections.flatMap((x) => x.items);
  const active = activeHref(all, pathname);
  const label = (l?: string) => (l === "__atlas__" ? t("nav.section.atlas") : l === "__super__" ? t("nav.section.super") : l);
  return (
    <>
      {/* Mobile : barre compacte avec les entrées en ligne. */}
      <header className="sticky top-0 z-20 border-b border-sand-200 bg-white md:hidden">
        <div className="flex h-16 items-center gap-3 px-4">
          <Brand compact />
          <div className="ms-auto flex items-center gap-4">
            <LangSwitch />
            <AccountMenu me={me} />
          </div>
        </div>
        {/* retours test 3 : toutes les entrées visibles (plusieurs lignes) plutôt qu'un défilement caché */}
        <nav className="flex flex-wrap gap-1 border-t border-sand-200 px-2 py-2">
          {all.map((it) => (
            <Link key={it.href} href={it.href} aria-current={it.href === active ? "page" : undefined}
              className={cx("whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold",
                it.href === active ? "bg-brand-50 text-brand-600" : "text-sand-800")}>
              {t(it.key)}
            </Link>
          ))}
        </nav>
      </header>
      {/* Bureau : barre latérale fixe. */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-e border-sand-200 bg-white px-4 py-6 md:flex">
        <div className="px-2"><Brand /></div>
        <nav className="mt-6 min-h-0 flex-1 space-y-5 overflow-y-auto pe-1">
          {sections.map((sec, i) => (
            <div key={i}>
              {label(sec.label) && <p className="mb-2 px-3 text-sm text-sand-500">{label(sec.label)}</p>}
              <div className="space-y-1">
                {sec.items.map((it) => <NavLink key={it.href} item={it} active={it.href === active} block />)}
              </div>
            </div>
          ))}
        </nav>
        <div className="space-y-1 border-t border-sand-200 pt-4">
          {me.email && <p className="truncate px-3 pb-1 text-xs text-sand-500">{me.email}</p>}
          <LangSwitch className="block w-full rounded-xl px-3 py-2.5 text-start hover:bg-sand-50" />
          {demo && (
            <button onClick={signOut} className="block w-full rounded-xl px-3 py-2.5 text-start text-[15px] text-sand-800 hover:bg-sand-50">
              {t("persona.switch")}
            </button>
          )}
          <button onClick={signOut} className="block w-full rounded-xl px-3 py-2.5 text-start text-[15px] text-sand-500 hover:bg-sand-50">
            {t("nav.signout")}
          </button>
        </div>
      </aside>
    </>
  );
}

export function Logo() {
  return (
    <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-white">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" strokeLinejoin="round" />
        <path d="M12 8v8M8 10v4M16 10v4" strokeLinecap="round" />
      </svg>
    </span>
  );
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
      <div className="rounded-2xl bg-white px-6 py-5 text-sm text-danger shadow-card">{children}</div>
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
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand-50 px-5 py-3 ring-1 ring-brand-100" role="status">
          <p className="text-[15px] text-sand-800">
            {fill(t("super.banner"), { where, subject: lang === "ar" ? ctx.subject.name_ar : ctx.subject.name_en })}
          </p>
          <Link href={`/super?school=${ctx.school.id}`} className="text-[15px] font-semibold text-brand-600 hover:underline">{t("super.banner.change")}</Link>
        </div>
      )}
      {children}
    </SuperCtx.Provider>
  );
}
