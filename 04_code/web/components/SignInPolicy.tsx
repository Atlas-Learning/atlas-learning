"use client";

import { useCallback, useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Copyable } from "@/components/DomainManager";
import { Button, Toggle } from "@/components/ui";
import { INPUT } from "@/components/atlas/kit";
import { FormError } from "@/components/teacher-tools/kit";
import { api, ApiError } from "@/lib/api";
import type { DictKey } from "@/lib/i18n";
import type { JitAccount, SignInPolicy as Policy } from "@/lib/types";

const PROVIDER_KEY: Record<string, DictKey> = {
  schools: "sip.p.schools", google: "sip.p.google", microsoft: "sip.p.microsoft",
  clever: "sip.p.clever", classlink: "sip.p.classlink", uaepass: "sip.p.uaepass", email_link: "sip.p.email_link",
};

/** Phase M (M5) : réglages de connexion de l'organisation — annuaire rattaché (Entra, Google
 *  Workspace), moyens de connexion autorisés, comptes enseignants créés à la première connexion,
 *  lien de portail. `base` : "/admin/sign-in-policy" (IT) ou la route console. */
export function SignInPolicy({ base }: { base: string }) {
  const { t } = useLang();
  const [p, setP] = useState<Policy | null>(null);
  const [tenants, setTenants] = useState("");
  const [roles, setRoles] = useState("");
  const [clever, setClever] = useState("");
  const [classlink, setClasslink] = useState("");
  const [affiliations, setAffiliations] = useState("");
  const [accounts, setAccounts] = useState<JitAccount[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fillText = (x: Policy) => {
    setTenants(x.entra_tenant_ids.join(", ")); setRoles(x.jit_entra_roles.join(", ")); setAffiliations(x.jit_affiliations.join(", "));
    setClever(x.clever_district_ids.join(", ")); setClasslink(x.classlink_tenant_ids.join(", "));
  };
  const load = useCallback(() => {
    api.jitAccounts(base).then((r) => setAccounts(r.accounts)).catch(() => setAccounts([]));
    return api.signInPolicy(base).then((x) => {
      setP(x); fillText(x);
    }).catch((e) => setError(e instanceof ApiError ? e.detail : String(e)));
  }, [base]);
  useEffect(() => { load(); }, [load]);

  if (!p) return error ? <FormError>{error}</FormError> : null;
  const set = (patch: Partial<Policy>) => { setP({ ...p, ...patch }); setNotice(null); };
  const toggleIn = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const restricted = p.allowed_providers !== null;
  const list = (v: string) => v.split(/[\s,]+/).filter(Boolean);
  const shown = p.options.providers.filter((k) => p.options.usable.includes(k) || (p.allowed_providers ?? []).includes(k));

  async function save() {
    if (!p) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const x = await api.signInPolicySave(base, {
        entra_tenant_ids: list(tenants), google_domains: p.google_domains,
        clever_district_ids: list(clever), classlink_tenant_ids: list(classlink),
        allowed_providers: p.allowed_providers, jit_enabled: p.jit_enabled, jit_domains: p.jit_domains,
        jit_school_id: p.jit_school_id, jit_entra_roles: list(roles), jit_affiliations: list(affiliations),
        jit_staff_only_domains: p.jit_staff_only_domains.filter((d) => p.jit_domains.includes(d)), portal_link: p.portal_link,
      });
      setP(x); fillText(x); setNotice(t("sip.saved"));
    } catch (e) {
      setError(e instanceof ApiError ? e.detail : String(e));
    } finally {
      setBusy(false);
    }
  }

  const box = "flex flex-col gap-3 rounded-2xl bg-sand-50 p-4";
  const check = "inline-flex min-h-[44px] items-center gap-2 text-ink";
  return (
    <div className="flex flex-col gap-4">
      {notice && <p role="status" className="rounded-xl bg-mastered-tint px-4 py-2 text-ink">{notice}</p>}
      {error && <FormError>{error}</FormError>}

      <section className={box} aria-labelledby="sip-dir">
        <h3 id="sip-dir" className="font-semibold text-ink">{t("sip.dir")}</h3>
        <p className="text-sm text-ink-muted">{t("sip.dir.hint")}</p>
        <label className="flex flex-col gap-1.5 font-semibold text-ink">
          <span>{t("sip.tenant")}</span>
          <input value={tenants} onChange={(e) => { setTenants(e.target.value); setNotice(null); }} className={INPUT}
                 placeholder="00000000-0000-0000-0000-000000000000" data-ltr autoComplete="off" />
          <span className="text-sm font-normal text-ink-muted">{t("sip.tenant.hint")}</span>
        </label>
        <fieldset>
          <legend className="font-semibold text-ink">{t("sip.google")}</legend>
          {p.options.domains.length === 0 ? <p className="text-sm text-ink-muted">{t("sso.needdomain")}</p> : (
            <div className="flex flex-wrap gap-x-5">
              {p.options.domains.map((d) => (
                <label key={d} className={check}>
                  <input type="checkbox" checked={p.google_domains.includes(d)}
                         onChange={() => set({ google_domains: toggleIn(p.google_domains, d) })} />
                  <span data-ltr>{d}</span>
                </label>
              ))}
            </div>
          )}
          <p className="text-sm text-ink-muted">{t("sip.google.hint")}</p>
        </fieldset>
        {/* M8 : écoles de programme américain */}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 font-semibold text-ink">
            <span>{t("sip.clever")}</span>
            <input value={clever} onChange={(e) => { setClever(e.target.value); setNotice(null); }} className={INPUT} data-ltr autoComplete="off" />
          </label>
          <label className="flex flex-col gap-1.5 font-semibold text-ink">
            <span>{t("sip.classlink")}</span>
            <input value={classlink} onChange={(e) => { setClasslink(e.target.value); setNotice(null); }} className={INPUT} data-ltr autoComplete="off" />
          </label>
        </div>
        <p className="text-sm text-ink-muted">{t("sip.edu.hint")}</p>
      </section>

      <section className={box} aria-labelledby="sip-allowed">
        <h3 id="sip-allowed" className="font-semibold text-ink">{t("sip.allowed")}</h3>
        <fieldset className="flex flex-col">
          <legend className="sr-only">{t("sip.allowed")}</legend>
          <label className={check}>
            <input type="radio" name="sip-allowed" checked={!restricted} onChange={() => set({ allowed_providers: null })} />
            {t("sip.allowed.all")}
          </label>
          <label className={check}>
            <input type="radio" name="sip-allowed" checked={restricted}
                   onChange={() => set({ allowed_providers: p.options.usable.slice() })} />
            {t("sip.allowed.only")}
          </label>
        </fieldset>
        {restricted && (
          <div className="flex flex-wrap gap-x-5 ps-6">
            {shown.map((k) => (
              <label key={k} className={check}>
                <input type="checkbox" checked={(p.allowed_providers ?? []).includes(k)}
                       onChange={() => set({ allowed_providers: toggleIn(p.allowed_providers ?? [], k) })} />
                {t(PROVIDER_KEY[k] ?? "sip.p.schools")}
              </label>
            ))}
          </div>
        )}
        <p className="text-sm text-ink-muted">{t("sip.allowed.hint")}</p>
      </section>

      <section className={box} aria-labelledby="sip-jit">
        <h3 id="sip-jit" className="font-semibold text-ink">{t("sip.jit")}</h3>
        <Toggle checked={p.jit_enabled} label={t("sip.jit.toggle")}
                onChange={(on) => set({ jit_enabled: on, jit_school_id: p.jit_school_id ?? p.options.schools[0]?.id ?? null })} />
        <p className="text-sm text-ink-muted">{t("sip.jit.hint")}</p>
        {p.jit_enabled && (
          <>
            <fieldset>
              <legend className="font-semibold text-ink">{t("sip.jit.domains")}</legend>
              <div className="flex flex-wrap gap-x-5">
                {p.options.domains.map((d) => (
                  <label key={d} className={check}>
                    <input type="checkbox" checked={p.jit_domains.includes(d)}
                           onChange={() => set({ jit_domains: toggleIn(p.jit_domains, d) })} />
                    <span data-ltr>{d}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="flex flex-col gap-1.5 font-semibold text-ink">
              <span>{t("sip.jit.school")}</span>
              <select value={p.jit_school_id ?? ""} onChange={(e) => set({ jit_school_id: e.target.value || null })} className={INPUT}>
                {p.options.schools.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
            <fieldset className="flex flex-col gap-3 rounded-xl bg-white p-3">
              <legend className="sr-only">{t("sip.staff")}</legend>
              <p className="font-semibold text-ink">{t("sip.staff")}</p>
              <p className="text-sm text-ink-muted">{t("sip.staff.hint")}</p>
              <label className="flex flex-col gap-1.5 font-semibold text-ink">
                <span>{t("sip.staff.roles")}</span>
                <input value={roles} onChange={(e) => { setRoles(e.target.value); setNotice(null); }} className={INPUT} data-ltr autoComplete="off" />
                <span className="text-sm font-normal text-ink-muted">{t("sip.staff.roles.hint")}</span>
              </label>
              <label className="flex flex-col gap-1.5 font-semibold text-ink">
                <span>{t("sip.staff.aff")}</span>
                <input value={affiliations} onChange={(e) => { setAffiliations(e.target.value); setNotice(null); }} className={INPUT} data-ltr autoComplete="off" />
                <span className="text-sm font-normal text-ink-muted">{t("sip.staff.aff.hint")}</span>
              </label>
              {p.jit_domains.length > 0 && (
                <div>
                  <p className="font-semibold text-ink">{t("sip.staff.only")}</p>
                  <div className="flex flex-wrap gap-x-5">
                    {p.jit_domains.map((d) => (
                      <label key={d} className={check}>
                        <input type="checkbox" checked={p.jit_staff_only_domains.includes(d)}
                               onChange={() => set({ jit_staff_only_domains: toggleIn(p.jit_staff_only_domains, d) })} />
                        <span data-ltr>{d}</span>
                      </label>
                    ))}
                  </div>
                  <p className="text-sm text-ink-muted">{t("sip.staff.only.hint")}</p>
                </div>
              )}
            </fieldset>
          </>
        )}
        {accounts.length > 0 && (
          <div>
            <p className="font-semibold text-ink">{t("sip.jit.accounts")}</p>
            <ul className="flex flex-col divide-y divide-line">
              {accounts.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="min-w-0 break-all text-ink"><span data-ltr>{a.email}</span>
                    {!a.active && <span className="ms-2 text-sm text-ink-muted">· {t("sip.jit.off")}</span>}</span>
                  <Button size="sm" variant="secondary" disabled={busy}
                          onClick={() => api.jitAccountActive(base, a.id, !a.active).then((r) => setAccounts(r.accounts))
                            .catch((e) => setError(e instanceof ApiError ? e.detail : String(e)))}>
                    {a.active ? t("sip.jit.deactivate") : t("sip.jit.reactivate")}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className={box} aria-labelledby="sip-portal">
        <h3 id="sip-portal" className="font-semibold text-ink">{t("sip.portal")}</h3>
        <Toggle checked={p.portal_link} label={t("sip.portal.toggle")} onChange={(on) => set({ portal_link: on })} />
        <p className="text-sm text-ink-muted">{t("sip.portal.hint")}</p>
        {p.portal_link && <Copyable value={p.portal_url} />}
      </section>

      <div><Button onClick={save} disabled={busy}>{t("sip.save")}</Button></div>
    </div>
  );
}
