"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, ErrorPanel, Loading, PageHeader, SHOW_FIRST, ShowAll, StatusPill } from "@/components/ui";
import { SchoolToggles } from "@/components/ItConsole";
import { api, type AuditEntry } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";
import type { AdminStudentRow, DataGovernance } from "@/lib/types";

// I2 · Données et conformité — refonte G5 (maquette v2 « it-donnees-et-conformite »), plus le réglage IA (Q24). Où et quoi, rétention RÉELLE (plafond juridique,
// pas un sélecteur libre), export et effacement par élève, export du tenant, journal d'audit,
// documents fournisseurs (à rédiger, Q10 : affichés « à venir »).
export default function ITDataPage() {
  return (
    <AppShell narrow>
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

// Journal d'audit en phrases (« La direction a consulté la vue d'ensemble ») ; une action sans
// libellé reste lisible : « Autre action » et son code technique.
const AUDIT_TEXT: Record<string, DictKey> = {
  "organization.view_overview": "audit.organization.view_overview",
  "school.view_overview": "audit.school.view_overview",
  "school.view_evidence": "audit.school.view_evidence",
  "school.view_proof": "audit.school.view_proof",
  "school.export_evidence": "audit.school.export_evidence",
  "school.settings": "audit.school.settings",
  "department.view_review": "audit.department.view_review",
  "department.decision": "audit.department.decision",
  "student.view_profile": "audit.student.view_profile",
  "student.view_family_summary": "audit.student.view_family_summary",
  "student.view_trajectory": "audit.student.view_trajectory",
  "rostering.configure": "audit.rostering.configure",
  "rostering.sync_forced": "audit.rostering.sync_forced",
  "parents.invite": "audit.parents.invite",
  "compliance.export": "audit.compliance.export",
  "compliance.export_student": "audit.compliance.export_student",
  "compliance.erase_student": "audit.compliance.erase_student",
  "role.grant": "audit.role.grant",
  "role.revoke": "audit.role.revoke",
  "auth.sso_login": "audit.auth.sso_login",
  "plan.generate": "audit.plan.generate",
  "checkin.open": "audit.checkin.open",
  "checkin.close": "audit.checkin.close",
  "super.open_classroom": "audit.super.open_classroom",
  "super.open_student": "audit.super.open_student",
  "response.submit": "audit.response.submit",
  "auth.dev_login": "audit.auth.dev_login",
  "session.create": "audit.session.create",
  "checkin.join": "audit.checkin.join",
  "checkin.start": "audit.checkin.start",
  "plan_action.done": "audit.plan_action.done",
  "plan_action.dismiss": "audit.plan_action.dismiss",
  "plan_action.members": "audit.plan_action.members",
  "proof.compute": "audit.proof.compute",
  "classroom.view_gaps": "audit.classroom.view_gaps",
  "classroom.view_digest": "audit.classroom.view_digest",
  "guardian.link": "audit.guardian.link",
  "guardian.unlink": "audit.guardian.unlink",
  "parent.login": "audit.parent.login",
  "school_item.create": "audit.school_item.create",
};

function DataView() {
  const { t, lang } = useLang();
  const [gov, setGov] = useState<DataGovernance | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [allAudit, setAllAudit] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.dataGovernance(), api.adminAudit(50)])
      .then(([g, a]) => {
        setGov(g);
        setAudit(a.entries);
      })
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <ErrorPanel detail={error} />;
  if (!gov) return <Loading label={t("common.loading")} />;

  const list = (keys: string[]) => keys.map((k) => t(`it2.data.${k}` as DictKey)).join(", ");
  const fmt = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString(lang === "ar" ? "ar-u-nu-latn" : "en-GB", { dateStyle: "medium", timeStyle: "short" }) : "";
  const what = (e: AuditEntry) =>
    AUDIT_TEXT[e.action] ? t(AUDIT_TEXT[e.action]) : <>{t("audit.other")} · <code className="text-sm text-sand-500" data-ltr>{e.action}</code></>;
  const shownAudit = allAudit ? audit : audit.slice(0, SHOW_FIRST);
  const retention = fill(t("it2.retention.rule"), { n: gov.retention.days_after_leaving }) + " " + t("it2.retention.hold");

  return (
    <div>
      <PageHeader
        eyebrow={gov.organization.name}
        title={t("it2.title")}
        actions={
          <Button variant="secondary" onClick={async () => download(`atlas-export-${gov.organization.id}.json`, await api.adminExport())}>
            {t("it2.tenant.export")}
          </Button>
        }
      />
      <div className="space-y-6">
        <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
          <h2 className="text-lg font-semibold text-sand-800">{t("it2.where")}</h2>
          <table className="mt-3 w-full text-[15px]">
            <thead>
              <tr className="text-sm text-sand-500">
                <th className="w-1/3 py-2 pe-4 text-start font-semibold">{t("it5.col.question")}</th>
                <th className="py-2 text-start font-semibold">{t("it5.col.answer")}</th>
              </tr>
            </thead>
            <tbody>
              <Row label={t("it2.region")} value={lang === "ar" ? gov.hosting_region.ar : gov.hosting_region.en} />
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
            </tbody>
          </table>
        </section>

        {/* Q24 : import assisté par IA des documents de l'école, désactivé par défaut. */}
        <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
          <h2 className="text-lg font-semibold text-sand-800">{t("it5.ai.title")}</h2>
          <p className="mb-4 mt-1 text-[15px] text-sand-500">{t("it5.ai.body")}</p>
          <SchoolToggles field="ai_import_enabled" label={t("it5.ai.col")} />
        </section>

        <StudentData />

        <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
          <h2 className="text-lg font-semibold text-sand-800">{t("it2.audit")}</h2>
          {audit.length === 0 ? (
            <p className="mt-3 text-[15px] text-sand-500">{t("it.noaudit")}</p>
          ) : (
            <table className="mt-3 w-full text-[15px]">
              <thead>
                <tr className="text-sm text-sand-500">
                  <th className="w-1/3 py-2 pe-4 text-start font-semibold">{t("it5.col.when")}</th>
                  <th className="py-2 text-start font-semibold">{t("it5.col.what")}</th>
                </tr>
              </thead>
              <tbody>
                {shownAudit.map((e) => (
                  <tr key={e.id} className="border-t border-sand-200">
                    <td className="py-3 pe-4 font-semibold tabular-nums text-sand-800">{fmt(e.created_at)}</td>
                    <td className="py-3 text-sand-800">{what(e)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {audit.length > SHOW_FIRST && <ShowAll className="mt-4" total={audit.length} expanded={allAudit} onToggle={() => setAllAudit((v) => !v)} />}
        </section>

        <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
          <h2 className="text-lg font-semibold text-sand-800">{t("it2.docs")}</h2>
          <ul className="mt-3">
            {gov.documents.map((d) => (
              <li key={d.key} className="flex items-center justify-between gap-3 border-t border-sand-200 py-3 text-[15px] first:border-0">
                <span className="text-sand-800">{t(`it2.doc.${d.key}` as DictKey)}</span>
                <StatusPill>{t(`it2.doc.${d.status}` as DictKey)}</StatusPill>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <tr className="border-t border-sand-200 align-top">
      <th scope="row" className="py-3 pe-4 text-start font-semibold text-sand-800">{label}</th>
      <td className="py-3 text-sand-800">{value}</td>
    </tr>
  );
}

function StudentData() {
  const { t } = useLang();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<AdminStudentRow[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function search() {
    setMsg(null);
    setRows((await api.adminStudents(q.trim() || undefined)).students);
  }

  async function erase(r: AdminStudentRow) {
    if (!window.confirm(fill(t("it2.student.erase.confirm"), { s: r.label }))) return;
    await api.adminStudentErase(r.student_id);
    setRows((all) => (all ?? []).filter((x) => x.student_id !== r.student_id));
    setMsg(t("it2.student.erased"));
  }

  return (
    <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
      <h2 className="text-lg font-semibold text-sand-800">{t("it2.student.title")}</h2>
      <form
        className="mt-3"
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        <label htmlFor="it-student" className="block text-[15px] font-semibold text-sand-800">{t("it5.student.label")}</label>
        <div className="mt-2 flex gap-3">
          <input
            id="it-student"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-sand-300 bg-white px-4 text-[15px] outline-none focus:border-brand-600"
            data-ltr
          />
          <Button type="submit" variant="secondary">{t("it5.search")}</Button>
        </div>
      </form>
      {msg && <p className="mt-3 text-[15px] text-teal-700" role="status">{msg}</p>}
      {rows && (
        <ul className="mt-4">
          {rows.length === 0 && <li className="py-3 text-[15px] text-sand-500">{t("it2.student.none")}</li>}
          {rows.map((r) => (
            <li key={r.student_id} className="flex flex-wrap items-center gap-4 border-t border-sand-200 py-3 text-[15px]">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-sand-800" data-ltr>{r.label}</p>
                <p className="text-sm text-sand-500">
                  {[r.school, r.class].filter(Boolean).join(" · ")}
                  {r.legal_hold && <span className="ms-2 text-gold-700">· {t("it2.student.hold")}</span>}
                </p>
              </div>
              <Button variant="text" onClick={async () => download(`atlas-student-${r.student_id}.json`, await api.adminStudentExport(r.student_id))}>
                {t("it2.student.export")}
              </Button>
              <Button variant="text" onClick={() => erase(r)}>{t("it2.student.erase")}</Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
