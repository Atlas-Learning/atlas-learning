"use client";

import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, buttonClass, cx } from "@/components/ui";
import { Dalil } from "@/components/ds/Dalil";
import { Icon } from "@/components/ds/Icon";
import { AuthNotice, LangToggle, QUIET_LINK, Wordmark } from "@/components/access/AuthFrame";
import { api, setToken } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";

// Auth = SSO/OIDC uniquement (plus de mot de passe : cf. 0013_drop_direct_auth). Les boutons
// reflètent les providers activés côté serveur (/auth/providers). En prod : Keycloak (TOTP).
const PROVIDER_LABEL: Record<string, string> = {
  google: "Google",
  microsoft: "Microsoft",
  uaepass: "UAE PASS",
  clever: "Clever",
  classlink: "ClassLink",
  generic: "Atlas",
};

/**
 * Écran 1 · Connexion (maquettes v3 `Connexion`, `ConnexionAr`, états de `etats.md`) : panneau de
 * marque sombre avec Dalil, carte de connexion à côté. Sur téléphone, la carte seule, le logotype
 * au-dessus. Le mode démo ajoute une ligne par persona.
 */
export default function LoginPage() {
  const { t, lang, setLang } = useLang();
  const [providers, setProviders] = useState<string[] | null>(null);
  const [devLogin, setDevLogin] = useState(false);
  const [signupOpen, setSignupOpen] = useState(false);      // K2 : inscription libre ouverte ou non
  const [deleted, setDeleted] = useState(false);
  const [error, setError] = useState<"sso" | "link" | null>(null);
  // K1 : trois refus ont leur phrase (e-mail non garanti, compte déjà lié, compte inconnu).
  const [ssoReason, setSsoReason] = useState<string | null>(null);

  useEffect(() => {
    api
      .authProviders()
      .then((r) => {
        setProviders(r.providers);
        setDevLogin(!!r.dev_login);
      })
      .catch(() => setProviders([]));
    api.signupConfig().then((c) => setSignupOpen(c.open)).catch(() => setSignupOpen(false));
    const qs = new URLSearchParams(window.location.search);
    if (qs.get("sso_error")) { setError("sso"); setSsoReason(qs.get("sso_error")); }
    if (qs.get("admin_error")) setError("link");
    if (qs.get("deleted")) setDeleted(true);                   // K8 : retour après la suppression du compte
  }, []);

  return (
    <div className="min-h-screen bg-ground text-ink lg:grid lg:grid-cols-2">
      {/* Panneau de marque : absent sur téléphone. */}
      <aside className="sticky top-0 hidden h-screen flex-col justify-between gap-6 bg-night px-14 py-12 text-white lg:flex">
        <Wordmark inverse className="self-start" />
        <div className="flex flex-col gap-4">
          <Dalil pose="hello" theme="night" size={220} className="-ms-4" />
          <p className="max-w-[420px] text-balance font-display text-[36px] font-bold leading-[44px]">{t("app.tagline")}</p>
          <p className="max-w-[420px] text-brand-200">{t("acc.login.brand.body")}</p>
        </div>
        <div role="group" aria-label={t("acc.lang.label")} className="flex items-center gap-1 text-sm text-brand-200">
          <LangChoice current={lang} value="en" onPick={setLang}>English</LangChoice>
          <span aria-hidden>·</span>
          <LangChoice current={lang} value="ar" onPick={setLang}>العربية</LangChoice>
        </div>
      </aside>

      <main className="flex min-h-screen items-center justify-center px-5 py-10 sm:px-8 sm:py-12">
        <div className="flex w-full max-w-[400px] flex-col gap-4">
          <div className="mb-2 flex items-center justify-between gap-3 lg:hidden">
            <Wordmark />
            <LangToggle />
          </div>

          <h1 className="font-display text-[32px] font-bold leading-[38px]">{t("login.title")}</h1>
          {providers !== null && providers.length > 0 && <p className="text-ink-muted">{t(signupOpen ? "ind.login.sub" : "acc.login.sub")}</p>}

          {deleted && <p role="status" className="rounded-2xl border border-line bg-surface px-4 py-3 text-ink">{t("acct.deleted")}</p>}
          {error && (
            <AuthNotice
              action={error === "link" ? <a href="/staff/login" className={QUIET_LINK}>{t("acc.login.newlink")}</a> : undefined}
            >
              {t(error === "link" ? "login.link.error"
                : ssoReason === "unverified" || ssoReason === "conflict" || ssoReason === "unknown" ? (`login.sso.${ssoReason}` as DictKey)
                // Phase M (M2) : refus du courtier des écoles, chacun avec sa raison
                : ssoReason && ssoReason.startsWith("school_") ? (`login.sso.${ssoReason}` as DictKey)
                : "login.sso.error")}
            </AuthNotice>
          )}

          {providers === null ? (
            // Chargement : deux contours de bouton à la place des fournisseurs.
            <div role="status" aria-label={t("acc.login.providers.loading")} className="flex flex-col gap-4">
              <span className="block h-[52px] animate-pulse rounded-2xl bg-unmeasured" />
              <span className="block h-[52px] animate-pulse rounded-2xl bg-unmeasured" />
            </div>
          ) : providers.length === 0 ? (
            devLogin ? null : <EmptyState art="noResults" title={t("login.noprovider")} />
          ) : (
            <div className="flex flex-col gap-4 pb-1">
              {/* Phase M (M2, M4) : SSO de l'école par le courtier — l'e-mail oriente vers le fournisseur de l'école */}
              {providers.includes("schools") && <SchoolSignIn />}
              {providers.filter((key) => key !== "schools").map((key) => (
                // Navigation pleine page : /start redirige vers l'IdP (Keycloak → TOTP).
                <a key={key} href={`/api/oauth/${key}/start`} className={buttonClass("secondary", "w-full !min-h-[52px] !text-ink")}>
                  {t("login.sso.with")} {PROVIDER_LABEL[key] ?? key}
                </a>
              ))}
            </div>
          )}

          {/* K3 : l'enseignant individuel se connecte aussi par un lien reçu par e-mail. */}
          {signupOpen && (
            <a href="/link" className={buttonClass("secondary", "w-full !min-h-[52px] !text-ink")}>{t("ind.login.link")}</a>
          )}

          {devLogin && <DemoPersonas />}

          <div className="flex flex-col border-t border-line pt-3">
            {signupOpen && <a href="/signup" className={QUIET_LINK}>{t("ind.login.create")}</a>}
            {/* K4 : l'élève d'un enseignant individuel entre par sa carte. */}
            {signupOpen && <a href="/enter" className={QUIET_LINK}>{t("enter.from.login")}</a>}
            <a href="/parent" className={QUIET_LINK}>{t("login.parent")}</a>
            <a href="/staff/login" className={QUIET_LINK}>{t("login.staff")}</a>
          </div>
          {signupOpen && <p className="text-sm text-ink-muted">{t("ind.login.note")}</p>}
        </div>
      </main>
    </div>
  );
}

function LangChoice({ current, value, onPick, children }: {
  current: "en" | "ar"; value: "en" | "ar"; onPick: (l: "en" | "ar") => void; children: string;
}) {
  const on = current === value;
  return (
    <button type="button" lang={value} aria-pressed={on} onClick={() => onPick(value)}
      className={cx("min-h-[44px] rounded-xl px-1.5 hover:underline", on && "font-semibold text-white")}>
      {children}
    </button>
  );
}

// `featured: false` (U40) : compte replié derrière « Show all N students »
type Persona = { role: string; accounts: { email: string; school: string | null; featured?: boolean }[] };

/**
 * Démo : une ligne par persona (simulateur SSO `/dev/login`, fermé par défaut et en production).
 * Un persona à un seul compte s'ouvre d'un clic ; à plusieurs comptes, la ligne se déplie.
 */
function DemoPersonas() {
  const { t } = useLang();
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [allStudents, setAllStudents] = useState(false);
  useEffect(() => {
    api.devPersonas().then((r) => setPersonas(r.personas)).catch(() => setPersonas([]));
  }, []);
  async function signIn(email: string) {
    setBusy(email);
    try {
      const { token, sid } = await api.devLogin(email);
      setToken(token, sid);
      window.location.href = "/";       // la racine route chaque rôle vers son écran principal
    } catch {
      setBusy(null);
    }
  }
  if (personas.length === 0) return null;
  return (
    <section className="rounded-3xl border border-line bg-surface px-4 pb-2 pt-4">
      <h2 className="font-display text-lg font-bold text-ink">{t("persona.title")}</h2>
      <p className="mt-0.5 text-sm text-ink-muted">{t("persona.note")}</p>
      <ul className="mt-2 divide-y divide-line">
        {personas.map((p) => {
          const single = p.accounts.length === 1 ? p.accounts[0] : null;
          const expanded = open === p.role;
          return (
            <li key={p.role}>
              <button
                type="button"
                disabled={busy !== null}
                aria-expanded={single ? undefined : expanded}
                onClick={() => (single ? signIn(single.email) : setOpen(expanded ? null : p.role))}
                className="flex min-h-[60px] w-full items-center gap-3 py-2 text-start disabled:opacity-60"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-display font-semibold text-ink">{t(`persona.${p.role}` as DictKey)}</span>
                  <span className="block text-sm text-ink-muted">{t(`persona.${p.role}.desc` as DictKey)}</span>
                  <span className="block truncate text-sm text-ink-muted">
                    {single ? <AccountLabel a={single} /> : fill(t("acc.login.demo.accounts"), { n: p.accounts.length })}
                  </span>
                </span>
                <Icon name={single ? "chevron-right" : "chevron-down"} size={16}
                  className={cx("text-ink-muted", !single && expanded && "rotate-180")} />
              </button>
              {!single && expanded && (
                <ul aria-label={t("acc.login.demo.pick")} className="flex flex-col gap-1 pb-3">
                  {p.accounts.filter((a) => allStudents || a.featured !== false).map((a) => (
                    <li key={a.email}>
                      <button type="button" onClick={() => signIn(a.email)} disabled={busy !== null}
                        className="flex min-h-[44px] w-full items-center rounded-xl bg-ground px-3 text-start text-sm font-medium text-ink hover:bg-action-tint disabled:opacity-60">
                        <AccountLabel a={a} />
                      </button>
                    </li>
                  ))}
                  {/* U40 : tous les élèves de la démo, repliés derrière « Show all N students » */}
                  {p.accounts.some((a) => a.featured === false) && (
                    <li>
                      <Button variant="text" size="sm" aria-expanded={allStudents} onClick={() => setAllStudents((v) => !v)}>
                        {allStudents ? t("persona.students.fewer") : fill(t("persona.students.all"), { n: p.accounts.length })}
                      </Button>
                    </li>
                  )}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function AccountLabel({ a }: { a: { email: string; school: string | null } }) {
  return (
    <span>
      <span data-ltr>{a.email}</span>
      {a.school ? ` · ${a.school}` : ""}
    </span>
  );
}

function SchoolSignIn() {
  const { t } = useLang();
  const [email, setEmail] = useState("");
  const [none, setNone] = useState(false);
  const [busy, setBusy] = useState(false);
  const ok = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  return (
    <form className="flex flex-col gap-2" onSubmit={async (e) => {
      e.preventDefault();
      if (!ok) return;
      setBusy(true); setNone(false);
      // un domaine sans SSO d'école (gmail.com, école non cliente) : on le dit ici, sans détour par Keycloak
      const r = await api.schoolSso(email.trim()).catch(() => ({ sso: false }));
      if (r.sso) { window.location.href = `/api/oauth/schools/start?login_hint=${encodeURIComponent(email.trim())}`; return; }
      setBusy(false); setNone(true);
    }}>
      <label htmlFor="school-email" className="font-semibold text-ink">{t("login.school.label")}</label>
      <div className="flex flex-wrap gap-3">
        <input id="school-email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => { setEmail(e.target.value); setNone(false); }}
          placeholder="name@school.ae" dir="ltr"
          className="min-h-[52px] min-w-0 flex-[1_1_220px] rounded-2xl border border-hatch bg-surface px-4 text-base text-ink outline-none focus:border-action" />
        <button type="submit" disabled={!ok || busy} className={buttonClass("primary", "!min-h-[52px]")}>{t("login.school.go")}</button>
      </div>
      {none ? <p role="status" className="rounded-2xl bg-progress-tint px-4 py-3 text-[15px] text-ink">{t("login.school.none")}</p>
        : <p className="text-sm text-ink-muted">{t("login.school.note")}</p>}
    </form>
  );
}
