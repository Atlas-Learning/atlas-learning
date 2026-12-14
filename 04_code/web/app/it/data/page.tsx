"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { Button, ErrorPanel, Loading, PageHeader, SHOW_FIRST, ShowAll, StatusPill } from "@/components/ui";
import { DataTable, FIELD, Note, RowTh, Section, SettingRow, Td, Th } from "@/components/school/kit";
import { SchoolToggles, useAdminSchools } from "@/components/ItConsole";
import { AUDIT_TEXT } from "@/lib/audit";
import { api, type AuditEntry } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";
import { instant } from "@/lib/format";
import type { AdminStudentRow, DataGovernance } from "@/lib/types";

// I2 · Données et conformité — maquette v3 « ITDonnees » (écran 42), plus le réglage IA (Q24). Où et quoi, rétention RÉELLE (plafond juridique,
// pas un sélecteur libre), export et effacement par élève, export du tenant, journal d'audit,
// documents fournisseurs (à rédiger, Q10 : affichés « à venir »).
export default function ITDataPage() {
  return (
    <AppShell>
      <DataView />
    </AppShell>
  );
}

function download(name: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function DataView() {
  const { t, lang } = useLang();
  const [gov, setGov] = useState<DataGovernance | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [allAudit, setAllAudit] = useState(false);
  const [auditTotal, setAuditTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const reloadAudit = () => api.adminAudit(200).then((a) => { setAudit(a.entries); setAuditTotal(a.total ?? a.entries.length); }).catch(() => undefined);
  useEffect(() => {
    Promise.all([api.dataGovernance(), api.adminAudit(200)])
      .then(([g, a]) => {
        setGov(g);
        setAudit(a.entries);
        setAuditTotal(a.total ?? a.entries.length);
      })
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <ErrorPanel detail={error} />;
  if (!gov) return <Loading label={t("common.loading")} />;

  const list = (keys: string[]) => keys.map((k) => t(`it2.data.${k}` as DictKey)).join(", ");
  const fmt = (iso: string | null) =>
    iso ? instant(iso).toLocaleString(lang === "ar" ? "ar-u-nu-latn" : "en-GB", { dateStyle: "medium", timeStyle: "short" }) : "";
  const what = (e: AuditEntry) =>
    // une action sans phrase : « Other action », le code technique seulement en infobulle
    AUDIT_TEXT[e.action]
      ? (e.action === "school.settings" && (e as AuditEntry & { fields?: string[] }).fields?.length
        // retours test 4 : quel réglage, pour quelle école
        ? fill(t("audit.school.settings.detail"), {
            what: ((e as AuditEntry & { fields?: string[] }).fields ?? []).map((f) => t(`audit.field.${f}` as DictKey)).join(", "),
            school: (e as AuditEntry & { school_name?: string }).school_name ?? "" })
        : t(AUDIT_TEXT[e.action]))
      : <span title={e.action}>{t("audit.other")}</span>;
  const shownAudit = allAudit ? audit : audit.slice(0, SHOW_FIRST);
  const retention = fill(t("it2.retention.rule"), { n: gov.retention.days_after_leaving }) + " " + t("it2.retention.hold");

  return (
    <div>
      <PageHeader
        eyebrow={[gov.organization.name, t("it.area")].filter(Boolean).join(" · ")}
        title={t("it2.title")}
        actions={
          <Button variant="secondary" onClick={async () => download(`atlas-export-${gov.organization.id}.json`, await api.adminExport())}>
            {t("it2.tenant.export")}
          </Button>
        }
      />
      <div className="flex flex-col gap-5">
        <Section title={t("it2.where")}>
          <dl>
            <Row first label={t("it2.region")} value={lang === "ar" ? gov.hosting_region.ar : gov.hosting_region.en} />
            <Row label={t("it2.collected")} value={list(gov.collected)} />
            <Row label={t("it2.notcollected")} value={list(gov.not_collected)} />
            <Row label={t("it2.ai")} value={t("it2.ai.none")} />
            {gov.applicable_law.map((l) => (
              <Row key={l.country} label={`${t("it2.law")} · ${l.country}`} value={lang === "ar" ? l.ar : l.en} />
            ))}
            <Row label={t("it2.audit")} value={t("it2.audit.value")} />
            <Row
              label={t("it2.retention")}
              value={gov.retention.legal_hold_students > 0 ? `${retention} ${fill(t("it2.retention.holds"), { n: gov.retention.legal_hold_students })}` : retention}
            />
          </dl>
        </Section>

        {/* Q24 : import assisté par IA des documents de l'école, désactivé par défaut. */}
        <Section title={t("it5.ai.title")} sub={t("it5.ai.body")}>
          <SchoolToggles field="ai_import_enabled" label={t("it5.ai.col")} onSaved={reloadAudit} />
        </Section>

        <StudentData />

        <Section title={t("it2.audit")}>
          {audit.length === 0 ? (
            <Note className="py-2">{t("it.noaudit")}</Note>
          ) : (
            <DataTable min={460}>
              <thead>
                <tr>
                  <Th className="w-1/3">{t("it5.col.when")}</Th>
                  <Th>{t("it5.col.what")}</Th>
                </tr>
              </thead>
              <tbody>
                {shownAudit.map((e) => (
                  <tr key={e.id}>
                    <RowTh className="whitespace-nowrap tabular-nums">{fmt(e.created_at)}</RowTh>
                    <Td>{what(e)}</Td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
          {audit.length > SHOW_FIRST && <ShowAll className="mt-1" total={audit.length} of={auditTotal} expanded={allAudit} onToggle={() => setAllAudit((v) => !v)} />}
          {/* U3 : le journal en compte plus que les lignes chargées, on le dit */}
          {auditTotal > audit.length && <Note className="mt-3">{fill(t("it2.audit.latest"), { k: audit.length, n: auditTotal })}</Note>}
        </Section>

        <Section title={t("it2.docs")}>
          {gov.documents.map((d, i) => (
            <SettingRow key={d.key} first={i === 0} title={<span className="font-normal">{t(`it2.doc.${d.key}` as DictKey)}</span>}>
              {d.status === "to_be_written" ? <DocRequest docKey={d.key} /> : <StatusPill>{t(`it2.doc.${d.status}` as DictKey)}</StatusPill>}
            </SettingRow>
          ))}
        </Section>
      </div>
    </div>
  );
}

/** H44 : un document pas encore publié se demande à Atlas (demande visible dans la console). */
function DocRequest({ docKey }: { docKey: string }) {
  const { t } = useLang();
  const [schools] = useAdminSchools();
  const schoolId = schools?.[0]?.id;
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  useEffect(() => {
    if (!schoolId) return;
    api.supportRequests(schoolId).then((r) => {
      if (r.requests.some((x) => x.kind === "document" && x.status === "open" && x.message.includes(`[${docKey}]`))) setState("sent");
    }).catch(() => undefined);
  }, [schoolId, docKey]);
  if (!schoolId) return <StatusPill>{t("it2.doc.to_be_written")}</StatusPill>;
  if (state === "sent") return <StatusPill tone="navy">{t("it2.doc.requested")}</StatusPill>;
  return (
    <Button variant="secondary" size="sm" disabled={state === "busy"} onClick={async () => {
      setState("busy");
      try {
        await api.supportRequestCreate(schoolId, { kind: "document", message: `${t(`it2.doc.${docKey}` as DictKey)} [${docKey}]` });
        setState("sent");
      } catch { setState("idle"); }
    }}>{t("it2.doc.request")}</Button>
  );
}

function Row({ label, value, first }: { label: string; value: string; first?: boolean }) {
  return (
    <div className={first ? "py-2.5" : "border-t border-line py-2.5"}>
      <dt className="font-semibold text-ink">{label}</dt>
      <dd className="text-sm text-ink-muted">{value}</dd>
    </div>
  );
}

function StudentData() {
  const { t } = useLang();
  const confirm = useConfirm();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<AdminStudentRow[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function search() {
    setMsg(null);
    setRows((await api.adminStudents(q.trim() || undefined)).students);
  }

  async function erase(r: AdminStudentRow) {
    if (!(await confirm({ body: fill(t("it2.student.erase.confirm"), { s: r.label }), danger: true }))) return;
    await api.adminStudentErase(r.student_id);
    setRows((all) => (all ?? []).filter((x) => x.student_id !== r.student_id));
    setMsg(t("it2.student.erased"));
  }

  return (
    <Section title={t("it2.student.title")}>
      <form
        className="pb-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        <label htmlFor="it-student" className="block font-semibold text-ink">{t("it5.student.label")}</label>
        <div className="mt-1.5 flex flex-wrap items-center gap-3">
          <input id="it-student" value={q} onChange={(e) => setQ(e.target.value)} className={`${FIELD} min-w-0 flex-[1_1_240px] !w-auto`} data-ltr />
          <Button type="submit" variant="secondary">{t("it5.search")}</Button>
        </div>
      </form>
      {msg && <p className="py-2" role="status"><StatusPill tone="teal">{msg}</StatusPill></p>}
      {rows && (
        <ul className="mt-1">
          {rows.length === 0 && <li className="border-t border-line py-3 text-ink-muted">{t("it2.student.none")}</li>}
          {rows.map((r) => (
            <li key={r.student_id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-2.5">
              <div className="min-w-0 flex-[1_1_220px]">
                <p className="truncate font-semibold text-ink" data-ltr>{r.label}</p>
                <p className="text-sm text-ink-muted">{[r.school, r.class].filter(Boolean).join(" · ")}</p>
              </div>
              {/* Conservation légale (etats.md, 42) : la donnée doit être gardée, dit sur la ligne. */}
              {r.legal_hold && <StatusPill tone="amber">{t("it2.student.hold")}</StatusPill>}
              <Button variant="secondary" size="sm" onClick={async () => download(`atlas-student-${r.student_id}.json`, await api.adminStudentExport(r.student_id))}>
                {t("it2.student.export")}
              </Button>
              {/* H20 : action destructive, séparée d'« Export » et marquée comme telle (lien rouge, puis dialogue danger) */}
              <Button variant="danger-text" onClick={() => erase(r)}>{t("it2.student.erase")}</Button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
