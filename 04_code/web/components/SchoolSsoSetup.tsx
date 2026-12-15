"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { Button, StatusPill, type StatusTone } from "@/components/ui";
import { INPUT, TEXTAREA } from "@/components/atlas/kit";
import { FormError } from "@/components/teacher-tools/kit";
import { api, ApiError } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";
import type { SchoolSsoConnection, SchoolSsoState } from "@/lib/types";

const TONE: Record<SchoolSsoConnection["status"], StatusTone> = { draft: "neutral", tested: "navy", active: "teal" };

/** Phase M (M3) : l'IT branche le SSO de son école (SAML ou OIDC) sur le courtier, l'essaie avec
 *  son propre compte, puis l'active. `base` : "/admin/school-sso" (IT) ou la route console. */
export function SchoolSsoSetup({ base, canTest = true }: { base: string; canTest?: boolean }) {
  const { t } = useLang();
  const confirm = useConfirm();
  const [st, setSt] = useState<SchoolSsoState | null>(null);
  const [protocol, setProtocol] = useState<"saml" | "oidc" | "ldap">("saml");
  // M9 : annuaire LDAP / Active Directory de l'école
  const [usersDn, setUsersDn] = useState("");
  const [vendor, setVendor] = useState<"ad" | "other">("ad");
  const [filter, setFilter] = useState("");
  const [affAttr, setAffAttr] = useState("");
  const [startTls, setStartTls] = useState(false);
  const [domain, setDomain] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [xml, setXml] = useState("");
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const polling = useRef<number | null>(null);

  const load = useCallback(() => api.schoolSsoState(base).then((s) => {
    setSt(s);
    setDomain((d) => d || s.domains[0] || "");
    return s;
  }).catch((e) => { setError(e instanceof ApiError ? e.detail : String(e)); return null; }), [base]);
  useEffect(() => { load(); return () => { if (polling.current) window.clearInterval(polling.current); }; }, [load]);

  const err = (e: unknown) => setError(e instanceof ApiError ? e.detail : String(e));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setNotice(null);
    try {
      await api.schoolSsoSave(base, protocol === "saml"
        ? { protocol, domain, source_url: sourceUrl.trim() || null, metadata_xml: xml.trim() || null }
        : protocol === "ldap"
          ? { protocol, domain, source_url: sourceUrl.trim(), client_id: clientId.trim(), client_secret: secret,
              ldap: { users_dn: usersDn.trim(), vendor, user_filter: filter.trim() || null,
                      affiliation_attr: affAttr.trim() || null, start_tls: startTls } }
          : { protocol, domain, source_url: sourceUrl.trim(), client_id: clientId.trim(), client_secret: secret });
      setSecret(""); setXml("");
      setNotice(t("sso.saved"));
      await load();
    } catch (x) { err(x); } finally { setBusy(false); }
  }
  async function test(c: SchoolSsoConnection) {
    setError(null); setNotice(null);
    try {
      const r = await api.schoolSsoTest(base, c.id);
      window.open(r.url, "_blank", "noopener");
      setNotice(fill(t("sso.test.open"), { d: r.domain }));
      // l'essai se passe dans l'autre onglet : on suit son résultat ici
      if (polling.current) window.clearInterval(polling.current);
      let n = 0;
      polling.current = window.setInterval(async () => {
        n += 1;
        const s = await load();
        const cur = s?.connections.find((x) => x.id === c.id);
        if ((cur && (cur.status !== "draft" || cur.last_error)) || n > 60) {
          if (polling.current) window.clearInterval(polling.current);
          if (cur?.status !== "draft") setNotice(t("sso.test.ok"));
        }
      }, 3000);
    } catch (x) { err(x); }
  }
  async function activate(c: SchoolSsoConnection, on: boolean) {
    if (!on && !(await confirm({ body: t("sso.deactivate.confirm"), danger: true, confirmLabel: t("sso.deactivate") }))) return;
    setBusy(true); setError(null); setNotice(null);
    try { await api.schoolSsoActivate(base, c.id, on); setNotice(t(on ? "sso.activated" : "sso.deactivated")); await load(); }
    catch (x) { err(x); } finally { setBusy(false); }
  }
  async function remove(c: SchoolSsoConnection) {
    if (!(await confirm({ body: t("sso.remove.confirm"), danger: true, confirmLabel: t("sso.remove") }))) return;
    setBusy(true); setError(null);
    try { setSt(await api.schoolSsoRemove(base, c.id)); } catch (x) { err(x); } finally { setBusy(false); }
  }

  if (!st) return error ? <FormError>{error}</FormError> : null;
  if (!st.available || !st.sp) return <p className="text-ink">{t("sso.unavailable")}</p>;
  if (st.domains.length === 0) return <p className="text-ink">{t("sso.needdomain")}</p>;
  const sp = st.sp;

  return (
    <div className="flex flex-col gap-4">
      {notice && <p role="status" className="rounded-2xl border border-teal-100 bg-mastered-tint px-4 py-3 text-[15px] text-ink">{notice}</p>}
      {st.connections.length > 0 && (
        <ul className="divide-y divide-line">
          {st.connections.map((c) => (
            <li key={c.id} className="flex flex-col gap-2 py-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="font-semibold text-ink">{c.protocol === "saml" ? "SAML 2.0" : c.protocol === "ldap" ? t("sso.ldap.short") : "OpenID Connect"}</span>
                <span className="text-ink-muted" data-ltr>{c.domain}</span>
                <StatusPill tone={TONE[c.status]}>{t(`sso.status.${c.status}` as DictKey)}</StatusPill>
                <span className="ms-auto flex flex-wrap gap-2">
                  {canTest && c.status !== "active" && <Button variant="secondary" size="sm" disabled={busy} onClick={() => test(c)}>{t("sso.test")}</Button>}
                  {c.status !== "active" && (
                    <Button size="sm" disabled={busy || c.status !== "tested"} title={c.status !== "tested" ? t("sso.activate.hint") : undefined}
                      onClick={() => activate(c, true)}>{t("sso.activate")}</Button>
                  )}
                  {c.status === "active" && <Button variant="secondary" size="sm" disabled={busy} onClick={() => activate(c, false)}>{t("sso.deactivate")}</Button>}
                  <Button variant="danger-text" size="sm" disabled={busy} onClick={() => remove(c)}>{t("sso.remove")}</Button>
                </span>
              </div>
              {c.status === "draft" && <p className="text-sm text-ink-muted">{t("sso.activate.hint")}</p>}
              {c.protocol === "ldap" && c.settings?.imported != null && (
                <p className="text-sm text-ink-muted">{fill(t("sso.ldap.imported"), { n: String(c.settings.imported) })}</p>
              )}
              {c.last_error && <p className="text-sm text-ink">{fill(t("sso.test.failed"), { r: c.last_error })}</p>}
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={save} className="flex flex-col gap-4 rounded-2xl bg-ground p-4">
        <fieldset className="flex flex-wrap gap-x-5 gap-y-2">
          <legend className="mb-2 font-semibold text-ink">{t("sso.protocol")}</legend>
          {(["saml", "oidc", "ldap"] as const).map((p) => (
            <label key={p} className="flex min-h-[44px] items-center gap-2 text-ink">
              <input type="radio" name="sso-protocol" checked={protocol === p} onChange={() => setProtocol(p)} />
              {p === "saml" ? t("sso.saml") : p === "oidc" ? t("sso.oidc") : t("sso.ldap")}
            </label>
          ))}
        </fieldset>
        <label className="flex flex-col gap-1.5 font-semibold text-ink">
          <span>{t("sso.domain")}</span>
          <select value={domain} onChange={(e) => setDomain(e.target.value)} className={INPUT}>
            {st.domains.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>

        <div className="rounded-2xl bg-surface p-4 text-sm text-ink">
          <p className="mb-2 font-semibold">{t(protocol === "ldap" ? "sso.give.ldap" : "sso.give")}</p>
          <dl className="grid gap-x-3 gap-y-1.5 sm:grid-cols-[auto_1fr]">
            {protocol === "saml" ? <>
              <dt className="font-semibold">{t("sso.sp.entity")}</dt><dd className="min-w-0 break-all"><code data-ltr>{sp.saml.entity_id}</code></dd>
              <dt className="font-semibold">{t("sso.sp.acs")}</dt><dd className="min-w-0 break-all"><code data-ltr>{sp.saml.acs_url}</code></dd>
              <dt className="font-semibold">{t("sso.sp.metadata")}</dt><dd className="min-w-0 break-all"><code data-ltr>{sp.saml.sp_metadata_url}</code></dd>
              <dt className="font-semibold">{t("sso.sp.nameid")}</dt><dd className="min-w-0 break-all"><code data-ltr>{sp.saml.name_id_format}</code></dd>
              <dt className="font-semibold">{t("sso.sp.attrs")}</dt><dd><span data-ltr>{sp.saml.attributes.join(", ")}</span></dd>
            </> : protocol === "ldap" ? <>
              <dt className="font-semibold">{t("sso.ldap.ips")}</dt>
              <dd className="min-w-0 break-all">{sp.ldap.egress_ips.length
                ? <code data-ltr>{sp.ldap.egress_ips.join(", ")}</code> : t("sso.ldap.ips.ask")}</dd>
              <dt className="font-semibold">{t("sso.ldap.port")}</dt><dd><code data-ltr>{sp.ldap.port}</code> (LDAPS)</dd>
              <dt className="font-semibold">{t("sso.ldap.account")}</dt><dd>{t("sso.ldap.account.v")}</dd>
              <dt className="font-semibold">{t("sso.sp.attrs")}</dt><dd><span data-ltr>{sp.ldap.attributes.join(", ")}</span></dd>
            </> : <>
              <dt className="font-semibold">{t("sso.sp.redirect")}</dt><dd className="min-w-0 break-all"><code data-ltr>{sp.oidc.redirect_uri}</code></dd>
              <dt className="font-semibold">{t("sso.sp.scopes")}</dt><dd><code data-ltr>{sp.oidc.scopes}</code></dd>
            </>}
          </dl>
        </div>

        {protocol === "saml" ? <>
          <label className="flex flex-col gap-1.5 font-semibold text-ink">
            <span>{t("sso.saml.url")}</span>
            <input value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://idp.school.ae/metadata.xml" className={INPUT} data-ltr />
          </label>
          <label className="flex flex-col gap-1.5 font-semibold text-ink">
            <span>{t("sso.saml.xml")}</span>
            <textarea value={xml} onChange={(e) => setXml(e.target.value)} rows={4} className={TEXTAREA} data-ltr />
          </label>
        </> : protocol === "ldap" ? <>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <label className="flex flex-col gap-1.5 font-semibold text-ink">
              <span>{t("sso.ldap.url")}</span>
              <input value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="ldaps://dc1.school.ae:636" className={INPUT} data-ltr />
            </label>
            <label className="flex flex-col gap-1.5 font-semibold text-ink">
              <span>{t("sso.ldap.vendor")}</span>
              <select value={vendor} onChange={(e) => setVendor(e.target.value as "ad" | "other")} className={INPUT}>
                <option value="ad">Active Directory</option>
                <option value="other">{t("sso.ldap.vendor.other")}</option>
              </select>
            </label>
          </div>
          <label className="inline-flex min-h-[44px] items-center gap-2 text-ink">
            <input type="checkbox" checked={startTls} onChange={(e) => setStartTls(e.target.checked)} />
            {t("sso.ldap.starttls")}
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 font-semibold text-ink"><span>{t("sso.ldap.binddn")}</span>
              <input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="CN=atlas-read,OU=Service,DC=school,DC=ae" className={INPUT} data-ltr autoComplete="off" /></label>
            <label className="flex flex-col gap-1.5 font-semibold text-ink"><span>{t("sso.ldap.password")}</span>
              <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} className={INPUT} data-ltr autoComplete="new-password" /></label>
          </div>
          <label className="flex flex-col gap-1.5 font-semibold text-ink"><span>{t("sso.ldap.usersdn")}</span>
            <input value={usersDn} onChange={(e) => setUsersDn(e.target.value)} placeholder="OU=Staff,DC=school,DC=ae" className={INPUT} data-ltr /></label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 font-semibold text-ink"><span>{t("sso.ldap.filter")}</span>
              <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="(memberOf=CN=Atlas,OU=Groups,DC=school,DC=ae)" className={INPUT} data-ltr /></label>
            <label className="flex flex-col gap-1.5 font-semibold text-ink"><span>{t("sso.ldap.aff")}</span>
              <input value={affAttr} onChange={(e) => setAffAttr(e.target.value)} placeholder="employeeType" className={INPUT} data-ltr /></label>
          </div>
          <p className="text-sm text-ink-muted">{t("sso.ldap.hint")}</p>
        </> : <>
          <label className="flex flex-col gap-1.5 font-semibold text-ink">
            <span>{t("sso.oidc.url")}</span>
            <input value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://idp.school.ae/.well-known/openid-configuration" className={INPUT} data-ltr />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 font-semibold text-ink"><span>{t("sso.oidc.client")}</span>
              <input value={clientId} onChange={(e) => setClientId(e.target.value)} className={INPUT} data-ltr autoComplete="off" /></label>
            <label className="flex flex-col gap-1.5 font-semibold text-ink"><span>{t("sso.oidc.secret")}</span>
              <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} className={INPUT} data-ltr autoComplete="new-password" /></label>
          </div>
        </>}
        {error && <FormError>{error}</FormError>}
        <div><Button type="submit" variant="secondary" disabled={busy}>{t("sso.save")}</Button></div>
        <p className="text-sm text-ink-muted">{t("sso.note")}</p>
      </form>
    </div>
  );
}
