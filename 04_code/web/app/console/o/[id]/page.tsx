"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, ErrorPanel, Loading, PageHeader, StatusPill } from "@/components/ui";
import { Dialog, INPUT, Inline, LINK, Row, Rows, TEXTAREA } from "@/components/atlas/kit";
import { SupportInbox } from "@/components/SupportInbox";
import { BackLink } from "@/components/BackLink";
import { Card, Field, GrantForm, HistoryList, MembershipList, ROW_LINK, ShortId, stageLabel } from "@/components/Console";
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
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card title={t("console.licence")} action={<Link href="/ops/tenants" className={LINK}>{t("nav.tenants")}</Link>}>
          <dl className="divide-y divide-line">
            <Field label={t("usage.seats.used")}>
              <span className="inline-flex flex-wrap items-center justify-end gap-2 tabular-nums">
                {org.seats != null ? fill(t("evidence.of"), { a: org.seats_used, n: org.seats }) : org.seats_used}
                {org.over_capacity && <StatusPill tone="amber">{t("console.over")}</StatusPill>}
              </span>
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
          <p className="mt-3 border-t border-line pt-3 text-ink-muted">
            {org.sso_providers.length > 0 ? fill(t("console.sso"), { p: org.sso_providers.join(", ") }) : t("it5.sso.none")}
          </p>
        </Card>
        <Card title={fill(t("console.schools.n"), { n: org.schools.length })}>
          <Rows>
            {org.schools.map((x) => (
              <Row key={x.id}>
                <div className="min-w-0 flex-1">
                  <p><Link href={`/console/s/${x.id}`} className={ROW_LINK}>{x.name}</Link></p>
                  <p className="text-sm tabular-nums text-ink-muted">
                    <code data-ltr>{x.short_id}</code>
                    {[x.country, fill(t("console.students.n"), { n: x.n_students })].filter(Boolean).map((v) => ` · ${v}`).join("")}
                  </p>
                </div>
              </Row>
            ))}
          </Rows>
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
    <form className="mt-2 flex flex-wrap items-center gap-3 border-t border-line pt-3" onSubmit={(e) => { e.preventDefault(); save({ seats: seats === "" ? null : Number(seats) }); }}>
      <label className="font-semibold text-ink" htmlFor="seats">{t("console.seats")}</label>
      <input id="seats" type="number" min={0} value={seats} onChange={(e) => setSeats(e.target.value)} className={`${INPUT} !w-28 tabular-nums`} />
      <Button type="submit" variant="secondary" disabled={busy}>{t("it5.save")}</Button>
      {saved && <Inline tone="ok">{t("mail.saved")}</Inline>}
      {error && <Inline tone="error">{error}</Inline>}
    </form>
  );
}

/** Domaine de connexion. Si l'organisation en a déjà un, le serveur répond « sensitive » : le
 * dialogue danger (etats.md, ligne 58) demande la confirmation, puis renvoie la même requête avec
 * `confirm_sensitive`. La garde reste côté serveur. */
function DomainForm({ org, onSaved }: { org: ConsoleOrg; onSaved: (o: ConsoleOrg) => void }) {
  const { t } = useLang();
  const [domain, setDomain] = useState(org.domain ?? "");
  const { busy, error, saved, save, setError } = useSave(org.id, onSaved);
  const sensitive = error === "sensitive";
  return (
    <>
    <form onSubmit={(e) => { e.preventDefault(); save({ domain: domain || null, confirm_sensitive: false }); }}>
      <label htmlFor="domain" className="block font-semibold text-ink">{t("console.org.domain")}</label>
      <div className="mt-1.5 flex flex-wrap gap-3">
        <input id="domain" value={domain} onChange={(e) => { setDomain(e.target.value); setError(null); }} placeholder="ecole.ae" className={`${INPUT} !w-auto min-w-[12rem] flex-1`} data-ltr />
        <Button type="submit" variant="secondary" disabled={busy || domain === (org.domain ?? "")}>{t("it5.save")}</Button>
      </div>
      <p className="mt-2 text-sm text-ink-muted">{t("it5.domains.body")}</p>
      {saved && <p className="mt-2"><Inline tone="ok">{t("mail.saved")}</Inline></p>}
      {error && !sensitive && <p className="mt-2"><Inline tone="error">{error}</Inline></p>}
    </form>
    {sensitive && (
      <Dialog danger title={t("console.sensitive.title")} body={t("console.sensitive.body")}
        onClose={() => setError(null)} confirmLabel={t("atl.console.domain.change")} busy={busy}
        onConfirm={() => save({ domain: domain || null, confirm_sensitive: true })} />
    )}
    </>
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
    <form onSubmit={submit} className="mt-2 border-t border-line pt-3">
      <label htmlFor="new-schools" className="block font-semibold text-ink">{t("console.schools.add")}</label>
      <textarea id="new-schools" value={names} onChange={(e) => setNames(e.target.value)} rows={2} dir="auto" className={`${TEXTAREA} mt-1.5`} />
      <p className="mt-1 text-sm text-ink-muted">{t("console.org.schools.help")}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button type="submit" variant="secondary" disabled={busy || !names.trim()}>{t("console.schools.create")}</Button>
        {error && <Inline tone="error">{error}</Inline>}
      </div>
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
      <label htmlFor="contact" className="block font-semibold text-ink">{t("console.support.contact")}</label>
      <input id="contact" value={contact} onChange={(e) => setContact(e.target.value)} dir="auto" className={`${INPUT} mt-1.5`} />
      <label htmlFor="notes" className="mt-4 block font-semibold text-ink">{t("console.support.notes")}</label>
      <textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} dir="auto" className={`${TEXTAREA} mt-1.5`} />
      <p className="mt-1 text-sm text-ink-muted">{t("console.support.help")}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button type="submit" variant="secondary" disabled={busy}>{t("it5.save")}</Button>
        {saved && <Inline tone="ok">{t("mail.saved")}</Inline>}
        {error && <Inline tone="error">{error}</Inline>}
      </div>
    </form>
  );
}
