"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, ErrorPanel, Loading, PageHeader, StatusPill } from "@/components/ui";
import { SupportInbox } from "@/components/SupportInbox";
import { BackLink } from "@/components/BackLink";
import { Card, Field, GrantForm, HistoryList, MembershipList, ShortId, stageLabel } from "@/components/Console";
import { api, ApiError, type ConsoleOrg } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { fill, type DictKey } from "@/lib/i18n";

// F2b · Fiche organisation : licence, domaine et connexion, écoles rattachées, administrateurs,
// consignes pour le support, historique. Le changement de domaine est une action sensible.
export default function ConsoleOrgPage({ params }: { params: { id: string } }) {
  return (
    <AppShell>
      <OrgView id={params.id} />
    </AppShell>
  );
}

function OrgView({ id }: { id: string }) {
  const { t, lang } = useLang();
  const [org, setOrg] = useState<ConsoleOrg | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api.consoleOrg(id).then(setOrg).catch((e) => setError(e.message));
  }, [id]);
  useEffect(() => { load(); }, [load]);
  if (error) return <ErrorPanel detail={error} />;
  if (!org) return <Loading label={t("common.loading")} />;
  // H29 : sans type saisi, on affiche l'étape (pilote, licence…) plutôt que « Type not set »
  const typeLabel = org.org_type ? t(`console.type.${org.org_type}` as DictKey)
    : org.stage ? t(`usage.stage.${org.stage}` as DictKey) : t("console.type.unset");
  return (
    <div>
      <BackLink href="/console">{t("console.title")}</BackLink>
      <PageHeader
        eyebrow={<>{t("console.organization")} · {typeLabel} · {t(org.structure === "single" ? "console.structure.single" : "console.structure.multi")}</>}
        title={org.name}
        actions={<ShortId value={org.short_id} />}
      />
      <SupportInbox organizationId={org.id} compact />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={t("console.licence")} action={<Link href="/ops/tenants" className="text-[15px] font-semibold text-brand-600 hover:underline">{t("nav.tenants")}</Link>}>
          <dl>
            <Field label={t("usage.seats.used")}>
              {org.seats != null ? fill(t("evidence.of"), { a: org.seats_used, n: org.seats }) : org.seats_used}
              {org.over_capacity && <StatusPill tone="amber" className="ms-2">{t("console.over")}</StatusPill>}
            </Field>
            <Field label={t("usage.plan")}>{(() => {
              const stage = org.stage ? stageLabel(t, org.stage) : null;
              if (stage && org.plan_label && org.plan_label.toLowerCase().startsWith(stage.toLowerCase())) return org.plan_label;
              return [stage, org.plan_label].filter(Boolean).join(" · ") || "—";
            })()}</Field>
            <Field label={t("console.pilot")}>{org.pilot_start ? `${formatDate(org.pilot_start, lang)} → ${formatDate(org.pilot_end, lang)}` : "—"}</Field>
          </dl>
          <SeatsForm org={org} onSaved={setOrg} />
        </Card>
        <Card title={t("console.signin")}>
          <DomainForm org={org} onSaved={setOrg} />
          <p className="mt-4 text-[15px] text-sand-500">
            {org.sso_providers.length > 0 ? fill(t("console.sso"), { p: org.sso_providers.join(", ") }) : t("it5.sso.none")}
          </p>
        </Card>
        <Card title={fill(t("console.schools.n"), { n: org.schools.length })}>
          <ul>
            {org.schools.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-3 border-t border-sand-200 py-3 first:border-0">
                <Link href={`/console/s/${x.id}`} className="text-[15px] font-semibold text-brand-600 hover:underline">{x.name}</Link>
                <code className="text-sm text-sand-500" data-ltr>{x.short_id}</code>
                <span className="ms-auto text-sm tabular-nums text-sand-500">{[x.country, fill(t("console.students.n"), { n: x.n_students })].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
          <AddSchools id={org.id} onSaved={setOrg} />
        </Card>
        <Card title={t("console.admins")}>
          <MembershipList rows={org.admins} show="person" onChanged={load} />
          <GrantForm roles={["it_admin", "group_admin"]} organizationId={org.id} onDone={load} />
        </Card>
        <Card title={t("console.support")}>
          <SupportForm org={org} onSaved={setOrg} />
        </Card>
        <Card title={t("it2.audit")}>
          <HistoryList rows={org.history} />
        </Card>
      </div>
    </div>
  );
}

const INPUT = "min-h-[44px] rounded-xl border border-sand-300 bg-white px-3 text-[15px] outline-none focus:border-brand-600";

function useSave(id: string, onSaved: (o: ConsoleOrg) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  async function save(body: Record<string, unknown>) {
    setBusy(true); setError(null); setSaved(false);
    try {
      onSaved(await api.consoleOrgPatch(id, body));
      setSaved(true);
      return true;
    } catch (e) {
      setError(e instanceof ApiError ? e.detail : (e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, saved, save, setError };
}

function SeatsForm({ org, onSaved }: { org: ConsoleOrg; onSaved: (o: ConsoleOrg) => void }) {
  const { t } = useLang();
  const [seats, setSeats] = useState(org.seats != null ? String(org.seats) : "");
  const { busy, error, saved, save } = useSave(org.id, onSaved);
  return (
    <form className="mt-4 flex flex-wrap items-center gap-3 border-t border-sand-200 pt-4" onSubmit={(e) => { e.preventDefault(); save({ seats: seats === "" ? null : Number(seats) }); }}>
      <label className="text-[15px] font-semibold text-sand-800" htmlFor="seats">{t("console.seats")}</label>
      <input id="seats" type="number" min={0} value={seats} onChange={(e) => setSeats(e.target.value)} className={`${INPUT} w-28`} />
      <Button type="submit" variant="secondary" disabled={busy}>{t("it5.save")}</Button>
      {saved && <span className="text-[15px] text-teal-700" role="status">{t("mail.saved")}</span>}
      {error && <span className="text-[15px] text-gold-700" role="alert">{error}</span>}
    </form>
  );
}

function DomainForm({ org, onSaved }: { org: ConsoleOrg; onSaved: (o: ConsoleOrg) => void }) {
  const { t } = useLang();
  const [domain, setDomain] = useState(org.domain ?? "");
  const [confirm, setConfirm] = useState(false);
  const { busy, error, saved, save, setError } = useSave(org.id, onSaved);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const ok = await save({ domain: domain || null, confirm_sensitive: confirm });
    if (ok) setConfirm(false);
  }
  const sensitive = error === "sensitive";
  return (
    <form onSubmit={submit}>
      <label htmlFor="domain" className="block text-[15px] font-semibold text-sand-800">{t("console.org.domain")}</label>
      <div className="mt-2 flex flex-wrap gap-3">
        <input id="domain" value={domain} onChange={(e) => { setDomain(e.target.value); setError(null); }} placeholder="ecole.ae" className={`${INPUT} min-w-[12rem] flex-1`} data-ltr />
        <Button type="submit" variant="secondary" disabled={busy || domain === (org.domain ?? "")}>{t("it5.save")}</Button>
      </div>
      <p className="mt-2 text-sm text-sand-500">{t("it5.domains.body")}</p>
      {sensitive && (
        <div className="mt-3 rounded-xl bg-gold-50 p-4">
          <p className="text-[15px] font-semibold text-gold-700">{t("console.sensitive.title")}</p>
          <p className="mt-1 text-[15px] text-sand-800">{t("console.sensitive.body")}</p>
          <label className="mt-3 flex items-center gap-2 text-[15px] text-sand-800">
            <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> {t("console.sensitive.confirm")}
          </label>
        </div>
      )}
      {saved && <p className="mt-2 text-[15px] text-teal-700" role="status">{t("mail.saved")}</p>}
      {error && !sensitive && <p className="mt-2 text-[15px] text-gold-700" role="alert">{error}</p>}
    </form>
  );
}

function AddSchools({ id, onSaved }: { id: string; onSaved: (o: ConsoleOrg) => void }) {
  const { t } = useLang();
  const [names, setNames] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      onSaved(await api.consoleOrgSchools(id, names.split("\n")));
      setNames("");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : (err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="mt-4 border-t border-sand-200 pt-4">
      <label htmlFor="new-schools" className="block text-[15px] font-semibold text-sand-800">{t("console.schools.add")}</label>
      <textarea id="new-schools" value={names} onChange={(e) => setNames(e.target.value)} rows={2} className={`${INPUT} mt-2 w-full py-2`} />
      <p className="mt-1 text-sm text-sand-500">{t("console.org.schools.help")}</p>
      <Button type="submit" variant="secondary" className="mt-3" disabled={busy || !names.trim()}>{t("console.schools.create")}</Button>
      {error && <p className="mt-2 text-[15px] text-gold-700" role="alert">{error}</p>}
    </form>
  );
}

function SupportForm({ org, onSaved }: { org: ConsoleOrg; onSaved: (o: ConsoleOrg) => void }) {
  const { t } = useLang();
  const [contact, setContact] = useState(org.support_contact ?? "");
  const [notes, setNotes] = useState(org.notes ?? "");
  const { busy, error, saved, save } = useSave(org.id, onSaved);
  return (
    <form onSubmit={(e) => { e.preventDefault(); save({ support_contact: contact, notes }); }}>
      <label htmlFor="contact" className="block text-[15px] font-semibold text-sand-800">{t("console.support.contact")}</label>
      <input id="contact" value={contact} onChange={(e) => setContact(e.target.value)} className={`${INPUT} mt-2 w-full`} />
      <label htmlFor="notes" className="mt-4 block text-[15px] font-semibold text-sand-800">{t("console.support.notes")}</label>
      <textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} dir="auto" className={`${INPUT} mt-2 w-full py-2`} />
      <p className="mt-1 text-sm text-sand-500">{t("console.support.help")}</p>
      <div className="mt-3 flex items-center gap-3">
        <Button type="submit" variant="secondary" disabled={busy}>{t("it5.save")}</Button>
        {saved && <span className="text-[15px] text-teal-700" role="status">{t("mail.saved")}</span>}
        {error && <span className="text-[15px] text-gold-700" role="alert">{error}</span>}
      </div>
    </form>
  );
}
