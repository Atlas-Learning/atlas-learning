"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, Card, Chip, ErrorPanel, Loading, SectionTitle } from "@/components/ui";
import { api, type AuditEntry } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";
import type { AdminStudentRow, DataGovernance } from "@/lib/types";

// I2 · Données et conformité (refonte D5). Où et quoi, rétention RÉELLE (plafond juridique,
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

function DataView() {
  const { t, lang } = useLang();
  const [gov, setGov] = useState<DataGovernance | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.dataGovernance(), api.adminAudit(12)])
      .then(([g, a]) => {
        setGov(g);
        setAudit(a.entries);
      })
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <ErrorPanel detail={error} />;
  if (!gov) return <Loading label={t("common.loading")} />;

  const list = (keys: string[]) => keys.map((k) => t(`it2.data.${k}` as DictKey)).join(", ");
  const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString(lang === "ar" ? "ar-u-nu-latn" : "en-GB") : "");

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-sand-500">
            {gov.organization.name} · {t("it1.eyebrow")}
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-sand-800">{t("it2.title")}</h1>
        </div>
        <Link href="/it" className="text-sm font-medium text-brand-700 hover:underline">
          <span className="rtl-flip inline-block" aria-hidden>←</span> {t("it2.back")}
        </Link>
      </header>

      <Card className="p-5">
        <SectionTitle title={t("it2.where")} />
        <dl className="divide-y divide-sand-100 text-sm">
          <Row label={t("it2.region")} value={gov.hosting_region ?? t("it2.region.unset")} muted={!gov.hosting_region} />
          <Row label={t("it2.collected")} value={list(gov.collected)} />
          <Row label={t("it2.notcollected")} value={list(gov.not_collected)} />
          <Row label={t("it2.ai")} value={t("it2.ai.none")} />
          {gov.applicable_law.map((l) => (
            <Row key={l.country} label={`${t("it2.law")} · ${l.country}`} value={lang === "ar" ? l.ar : l.en} />
          ))}
          <Row label={t("it2.audit")} value={t("it2.audit.value")} />
        </dl>
      </Card>

      <Card className="p-5">
        <SectionTitle title={t("it2.retention")} />
        <p className="text-sm text-sand-700">{fill(t("it2.retention.rule"), { n: gov.retention.days_after_leaving })}</p>
        <p className="mt-1 text-sm text-sand-500">{t("it2.retention.hold")}</p>
        {gov.retention.legal_hold_students > 0 && (
          <p className="tabular-nums mt-1 text-sm text-sand-600">{fill(t("it2.retention.holds"), { n: gov.retention.legal_hold_students })}</p>
        )}
      </Card>

      <StudentData />

      <Card className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <SectionTitle title={t("it.compliance")} />
          <Button variant="outline" onClick={async () => download(`atlas-export-${gov.organization.id}.json`, await api.adminExport())}>
            {t("it2.tenant.export")}
          </Button>
        </div>
        {audit.length === 0 ? (
          <p className="text-sm text-sand-500">{t("it.noaudit")}</p>
        ) : (
          <ul className="divide-y divide-sand-50 text-sm">
            {audit.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-4 py-2">
                <span className="font-medium text-sand-700" data-ltr>
                  {e.action}
                </span>
                <span className="tabular-nums shrink-0 text-xs text-sand-400">{fmt(e.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="p-5">
        <SectionTitle title={t("it2.docs")} />
        <ul className="divide-y divide-sand-100 text-sm">
          {gov.documents.map((d) => (
            <li key={d.key} className="flex items-center justify-between gap-3 py-2.5">
              <span className="text-sand-800">{t(`it2.doc.${d.key}` as DictKey)}</span>
              <Chip className="bg-sand-50 text-sand-500 ring-sand-200">{t(`it2.doc.${d.status}` as DictKey)}</Chip>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function Row({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="flex flex-wrap justify-between gap-3 py-2.5">
      <dt className="text-sand-500">{label}</dt>
      <dd className={muted ? "text-sand-400" : "text-end text-sand-800"}>{value}</dd>
    </div>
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
    <Card className="p-5">
      <SectionTitle title={t("it2.student.title")} />
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("it2.student.search")}
          className="min-w-0 flex-1 rounded-lg border border-sand-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-400"
          data-ltr
        />
        <Button type="submit" variant="outline" aria-label={t("it2.student.search")}>
          <span className="rtl-flip inline-block" aria-hidden>→</span>
        </Button>
      </form>
      {msg && <p className="mt-2 text-sm text-teal-700">{msg}</p>}
      {rows && (
        <ul className="mt-3 divide-y divide-sand-100 text-sm">
          {rows.length === 0 && <li className="py-3 text-sand-400">{t("it2.student.none")}</li>}
          {rows.map((r) => (
            <li key={r.student_id} className="flex flex-wrap items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-sand-800" data-ltr>
                  {r.label}
                </p>
                <p className="text-xs text-sand-500">
                  {[r.school, r.class].filter(Boolean).join(" · ")}
                  {r.legal_hold && <span className="ms-2 text-gold-700">· {t("it2.student.hold")}</span>}
                </p>
              </div>
              <button
                onClick={async () => download(`atlas-student-${r.student_id}.json`, await api.adminStudentExport(r.student_id))}
                className="text-xs font-medium text-brand-700 hover:underline"
              >
                {t("it2.student.export")}
              </button>
              <button onClick={() => erase(r)} className="text-xs font-medium text-sand-500 hover:text-danger">
                {t("it2.student.erase")}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
