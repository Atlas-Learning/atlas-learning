"use client";

import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Logo } from "@/components/AppShell";
import { api, setToken } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";

// Auth = SSO/OIDC uniquement (plus de mot de passe : cf. 0013_drop_direct_auth). Les boutons
// reflètent les providers activés côté serveur (/auth/providers). En prod : Keycloak (TOTP).
const PROVIDER_LABEL: Record<string, string> = {
  google: "Google",
  microsoft: "Microsoft",
  uaepass: "UAE PASS",
  generic: "Atlas",
};

export default function LoginPage() {
  const { t, toggle, lang } = useLang();
  const [providers, setProviders] = useState<string[] | null>(null);
  const [devLogin, setDevLogin] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .authProviders()
      .then((r) => {
        setProviders(r.providers);
        setDevLogin(!!r.dev_login);
      })
      .catch(() => setProviders([]));
    const qs = new URLSearchParams(window.location.search);
    if (qs.get("sso_error")) setError(t("login.sso.error"));
    if (qs.get("admin_error")) setError(t("login.link.error"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Panneau marque. */}
      <aside className="relative hidden flex-col justify-between bg-brand-800 p-10 text-white lg:flex">
        <div className="flex items-center gap-2">
          <Logo />
          <span className="text-lg font-semibold">{t("app.name")}</span>
        </div>
        <div className="max-w-md">
          <h1 className="text-3xl font-semibold leading-tight">{t("app.tagline")}</h1>
          <p className="mt-4 text-brand-100/80">
            {lang === "ar"
              ? "نُظهر مسار تعلّم الطفل — قابلًا للقياس والإثبات — مهارةً مهارة."
              : "We make a child's learning trajectory visible and provable — skill by skill."}
          </p>
        </div>
        <div className="h-1 w-24 rounded-full bg-gold-400" />
      </aside>

      {/* Connexion. */}
      <div className="flex flex-col items-center justify-center bg-sand-50 px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-6 flex items-center justify-between">
            <h2 className="text-xl font-semibold text-sand-800">{t("login.title")}</h2>
            <button onClick={toggle} className="text-sm font-medium text-brand-600 hover:underline">
              {lang === "en" ? "العربية" : "English"}
            </button>
          </div>

          {error && <p className="mb-4 text-sm text-danger">{error}</p>}

          {providers === null ? (
            <p className="text-sm text-sand-500">{t("common.loading")}</p>
          ) : providers.length === 0 ? (
            devLogin ? null : <p className="rounded-xl border border-sand-200 bg-white p-4 text-sm text-sand-500">
              {t("login.noprovider")}
            </p>
          ) : (
            <div className="space-y-2">
              {providers.map((key) => (
                // Navigation pleine page : /start redirige vers l'IdP (Keycloak → TOTP).
                <a
                  key={key}
                  href={`/api/oauth/${key}/start`}
                  className="block w-full rounded-xl bg-brand-600 px-3.5 py-3 text-center text-sm font-semibold text-white hover:bg-brand-700"
                >
                  {t("login.sso.with")} {PROVIDER_LABEL[key] ?? key}
                </a>
              ))}
            </div>
          )}

          {devLogin && <DemoPersonas />}

          <p className="mt-6 text-center text-sm text-sand-500">
            <a href="/parent" className="font-medium text-brand-600 hover:underline">
              {t("login.parent")}
            </a>
          </p>
          <p className="mt-2 text-center text-sm text-sand-500">
            <a href="/staff/login" className="font-medium text-brand-600 hover:underline">
              {t("login.staff")}
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}

/** Démo : un clic par persona (simulateur SSO `/dev/login`, fermé par défaut et en production). */
function DemoPersonas() {
  const { t } = useLang();
  const [personas, setPersonas] = useState<{ role: string; accounts: { email: string; school: string | null; featured?: boolean }[] }[]>([]);
  const [allStudents, setAllStudents] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    api.devPersonas().then((r) => setPersonas(r.personas)).catch(() => setPersonas([]));
  }, []);
  async function signIn(email: string) {
    setBusy(email);
    try {
      const { token } = await api.devLogin(email);
      setToken(token);
      window.location.href = "/";       // la racine route chaque rôle vers son écran principal
    } catch {
      setBusy(null);
    }
  }
  if (personas.length === 0) return null;
  return (
    <div className="mt-6 rounded-xl border border-gold-200 bg-gold-50/50 p-4">
      <p className="text-sm font-semibold text-sand-800">{t("persona.title")}</p>
      <p className="mt-0.5 text-xs text-sand-500">{t("persona.note")}</p>
      <ul className="mt-3 space-y-2">
        {personas.map((p) => (
          <li key={p.role} className="rounded-lg bg-white p-2.5 ring-1 ring-sand-200">
            <p className="text-sm font-medium text-sand-800">{t(`persona.${p.role}` as DictKey)}</p>
            <p className="text-xs text-sand-500">{t(`persona.${p.role}.desc` as DictKey)}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {p.accounts.filter((a) => allStudents || a.featured !== false).map((a) => (
                <button
                  key={a.email}
                  onClick={() => signIn(a.email)}
                  disabled={busy !== null}
                  className="rounded-md bg-brand-50 px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-100 disabled:opacity-50"
                  data-ltr
                >
                  {a.email}
                  {a.school ? ` · ${a.school}` : ""}
                </button>
              ))}
              {p.accounts.some((a) => a.featured === false) && (
                <button onClick={() => setAllStudents((v) => !v)} className="px-2 py-1 text-xs font-semibold text-brand-600 hover:underline">
                  {allStudents ? t("persona.students.fewer") : fill(t("persona.students.all"), { n: p.accounts.length })}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
