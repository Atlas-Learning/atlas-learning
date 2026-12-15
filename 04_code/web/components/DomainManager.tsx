"use client";

import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { Button, StatusPill } from "@/components/ui";
import { INPUT } from "@/components/atlas/kit";
import { FormError } from "@/components/teacher-tools/kit";
import { api, ApiError } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { OrgDomain, OrgDomainList } from "@/lib/types";

/** Phase M (M1) : domaines d'e-mail d'une organisation, prouvés par un enregistrement DNS TXT.
 *  `base` : "/admin/domains" (admin IT de l'école) ou `/console/organizations/<id>/domains`
 *  (super admin, qui peut déclarer un domaine prouvé d'emblée : `canTrust`). */
export function DomainManager({ base, canTrust = false }: { base: string; canTrust?: boolean }) {
  const { t } = useLang();
  const confirm = useConfirm();
  const [data, setData] = useState<OrgDomainList | null>(null);
  const [value, setValue] = useState("");
  const [trusted, setTrusted] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = () => api.orgDomains(base).then(setData).catch((e) => setError(e instanceof ApiError ? e.detail : String(e)));
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [base]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    setBusy("add"); setError(null); setNotice(null);
    try {
      const d = await api.orgDomainAdd(base, { domain: value.trim(), trusted: canTrust && trusted });
      setValue(""); setTrusted(false);
      setNotice(fill(t(d.verified ? "dom.added.verified" : "dom.added"), { d: d.domain }));
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : String(err));
    } finally { setBusy(null); }
  }
  async function verify(d: OrgDomain) {
    setBusy(d.id); setError(null); setNotice(null);
    try {
      const r = await api.orgDomainVerify(base, d.id);
      setNotice(fill(t(r.verified ? "dom.verified.ok" : "dom.verified.no"), { d: r.domain, name: r.txt_name }));
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : String(err));
    } finally { setBusy(null); }
  }
  async function remove(d: OrgDomain) {
    if (!(await confirm({ body: fill(t("dom.remove.confirm"), { d: d.domain }), danger: true, confirmLabel: t("dom.remove") }))) return;
    setBusy(d.id); setError(null); setNotice(null);
    try {
      setData(await api.orgDomainRemove(base, d.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : String(err));
    } finally { setBusy(null); }
  }

  return (
    <div className="flex flex-col gap-3">
      {notice && <p role="status" className="rounded-2xl border border-teal-100 bg-mastered-tint px-4 py-3 text-[15px] text-ink">{notice}</p>}
      {data && data.domains.length === 0 && <p className="py-1 text-ink">{t("it1.domains.none")}</p>}
      {data && data.domains.length > 0 && (
        <ul className="divide-y divide-line">
          {data.domains.map((d) => (
            <li key={d.id} className="flex flex-col gap-2 py-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="font-semibold text-ink" data-ltr>{d.domain}</span>
                {d.primary && <StatusPill tone="navy">{t("dom.primary")}</StatusPill>}
                <StatusPill tone={d.verified ? "teal" : "neutral"}>{t(d.verified ? "dom.status.verified" : "dom.status.pending")}</StatusPill>
                <span className="ms-auto flex flex-wrap items-center gap-2">
                  {!d.verified && <Button variant="secondary" size="sm" disabled={busy !== null} onClick={() => verify(d)}>{t("dom.verify")}</Button>}
                  <Button variant="danger-text" size="sm" disabled={busy !== null} onClick={() => remove(d)}>{t("dom.remove")}</Button>
                </span>
              </div>
              {!d.verified && (
                <div className="rounded-2xl bg-ground px-4 py-3 text-sm text-ink">
                  <p className="mb-2">{t("dom.howto")}</p>
                  <dl className="grid gap-x-3 gap-y-1 sm:grid-cols-[auto_1fr]">
                    <dt className="font-semibold">{t("dom.txt.type")}</dt><dd><span data-ltr>TXT</span></dd>
                    <dt className="font-semibold">{t("dom.txt.name")}</dt><dd className="min-w-0"><Copyable value={d.txt_name} /></dd>
                    <dt className="font-semibold">{t("dom.txt.value")}</dt><dd className="min-w-0"><Copyable value={d.txt_value} /></dd>
                  </dl>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-[12rem] flex-1 flex-col gap-1.5 font-semibold text-ink">
          <span>{t("dom.add.label")}</span>
          <input value={value} onChange={(e) => { setValue(e.target.value); setError(null); }} placeholder="school.ae"
            className={INPUT} data-ltr autoComplete="off" />
        </label>
        <Button type="submit" variant="secondary" disabled={busy !== null || !value.trim()}>{t("dom.add")}</Button>
      </form>
      {canTrust && (
        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={trusted} onChange={(e) => setTrusted(e.target.checked)} />
          {t("dom.trusted")}
        </label>
      )}
      {error && <FormError>{error}</FormError>}
      <p className="text-sm text-ink-muted">{t("dom.note")}</p>
    </div>
  );
}

/** Valeur DNS à copier : passe à la ligne dans une colonne étroite (console), de gauche à droite. */
export function Copyable({ value }: { value: string }) {
  const { t } = useLang();
  const [copied, setCopied] = useState(false);
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1">
      <code className="min-w-0 break-all rounded-xl bg-unmeasured px-2.5 py-1 text-sm font-semibold text-ink" data-ltr>{value}</code>
      <button type="button" className="inline-flex min-h-[44px] items-center px-2 text-[15px] font-semibold text-action hover:underline"
        onClick={() => { navigator.clipboard?.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
        {copied ? t("console.copied") : t("console.copy")}
      </button>
    </span>
  );
}
