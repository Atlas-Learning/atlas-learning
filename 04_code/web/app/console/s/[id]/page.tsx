"use client";

import { gradeLabel } from "@/lib/grade";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, ErrorPanel, Loading, PageHeader, StatusPill } from "@/components/ui";
import { Field as FormField, INPUT, INPUT_SM, Inline, LINK, Row, Rows } from "@/components/atlas/kit";
import { BackLink } from "@/components/BackLink";
import { SchoolClasses } from "@/components/SchoolClasses";
import { Card, Field, GrantForm, HistoryList, MembershipList, ROW_LINK, ShortId } from "@/components/Console";
import { api, ApiError, type ConsoleSchool } from "@/lib/api";
import { fill } from "@/lib/i18n";

// F2b · Fiche école : fiche (nom, pays), équipe de direction et coordination, enseignants,
// classes (ouvertes dans les vues enseignant, F2), réglages en lecture, historique.
export default function ConsoleSchoolPage({ params }: { params: { id: string } }) {
  return (
    <AppShell>
      <SchoolView id={params.id} />
    </AppShell>
  );
}

function SchoolView({ id }: { id: string }) {
  const { t, lang } = useLang();
  const [sch, setSch] = useState<ConsoleSchool | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api.consoleSchool(id).then(setSch).catch((e) => setError(e.message));
  }, [id]);
  useEffect(() => { load(); }, [load]);
  if (error) return <ErrorPanel detail={error} />;
  if (!sch) return <Loading label={t("common.loading")} />;
  return (
    <div>
      {sch.organization ? (
        <BackLink href={`/console/o/${sch.organization.id}`}>{sch.organization.name}</BackLink>
      ) : (
        <BackLink href="/console">{t("console.title")}</BackLink>
      )}
      <PageHeader eyebrow={t("console.school")} title={sch.name} actions={<ShortId value={sch.short_id} />} />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card title={t("console.sheet")}>
          <dl className="divide-y divide-line">
            <Field label={t("console.students")}>{sch.n_students}</Field>
            <Field label={t("console.teachers")}>{sch.n_teachers}</Field>
            <Field label={t("it1.parents.monthly")}>{sch.family_mail_enabled ? t("common.on") : t("common.off")}</Field>
            <Field label={t("it5.ai.col")}>{sch.ai_import_enabled ? t("common.on") : t("common.off")}</Field>
          </dl>
          <SchoolForm sch={sch} onSaved={setSch} />
        </Card>
        <Card title={t("console.staff")}>
          <MembershipList rows={sch.staff} show="person" onChanged={load} />
          <GrantForm roles={["ped_admin", "dept_lead"]} schoolId={sch.id} onDone={load} />
        </Card>
        <Card title={fill(t("console.classes.n"), { n: sch.classes.length })}>
          {sch.classes.length === 0 ? <EmptyState art="noStudents" title={t("usage.empty")} className="!border-0 !px-0 !py-2" /> : (
            <Rows>
              {sch.classes.map((c) => (
                <Row key={c.id}>
                  <span className="min-w-[7rem] flex-1 font-semibold text-ink">{c.grade != null ? `${gradeLabel(t, c.grade)} · ` : ""}{c.name}</span>
                  {/* F4 · matière de la classe : l'historique garde sa propre matière */}
                  <select value={c.subject} aria-label={fill(t("console.class.subject"), { name: c.name })}
                    onChange={(e) => api.consoleClassroomSubject(c.id, e.target.value).then(setSch).catch((err) => setError(err.message))}
                    className={`${INPUT_SM} !w-auto max-w-full`}>
                    {sch.subjects.map((s) => <option key={s.code} value={s.code}>{lang === "ar" ? s.name_ar : s.name_en}</option>)}
                  </select>
                  <span className="-mt-1 flex w-full flex-wrap gap-x-5">
                    <Link href={`/teacher/${c.id}/week`} className={LINK}>{t("super.open.week")}</Link>
                    <Link href={`/teacher/${c.id}`} className={LINK}>{t("super.open.class")}</Link>
                  </span>
                </Row>
              ))}
            </Rows>
          )}
          <p className="mt-2 text-sm text-ink-muted">{t("console.classes.note")}</p>
        </Card>
        {/* Écoles sans annuaire : créer les classes, y rattacher enseignants et élèves (2026-12-16) */}
        {sch.organization && !sch.organization.individual && (
          <Card title={t("cls.manage")}>
            <SchoolClasses fixedSchoolId={sch.id} organizationId={sch.organization.id} />
          </Card>
        )}
        <Card title={fill(t("console.teachers.n"), { n: sch.n_teachers })}>
          {sch.teachers.length === 0 ? <p className="text-ink-muted">{t("console.none")}</p> : (
            <Rows>
              {sch.teachers.map((u) => (
                <Row key={u.id}>
                  <Link href={`/console/u/${u.id}`} className={`${ROW_LINK} break-all`} data-ltr>{u.email}</Link>
                  {!u.is_active && <StatusPill>{t("console.locked")}</StatusPill>}
                </Row>
              ))}
            </Rows>
          )}
          <p className="mt-2 text-sm text-ink-muted">{t("console.teachers.note")}</p>
        </Card>
        <Card title={t("it2.audit")}>
          <HistoryList rows={sch.history} />
        </Card>
      </div>
    </div>
  );
}

function SchoolForm({ sch, onSaved }: { sch: ConsoleSchool; onSaved: (s: ConsoleSchool) => void }) {
  const { t } = useLang();
  const [name, setName] = useState(sch.name);
  const [country, setCountry] = useState(sch.country ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      onSaved(await api.consoleSchoolPatch(sch.id, { name, country: country || null }));
      setMsg({ ok: true, text: t("mail.saved") });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.detail : (err as Error).message });
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="mt-2 grid gap-4 border-t border-line pt-3 sm:grid-cols-[1fr_8rem]">
      <FormField label={t("console.org.name")}>
        <input value={name} onChange={(e) => setName(e.target.value)} className={INPUT} dir="auto" />
      </FormField>
      <FormField label={t("console.country")}>
        <input value={country} maxLength={2} onChange={(e) => setCountry(e.target.value.toUpperCase())} placeholder="AE" className={INPUT} data-ltr />
      </FormField>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" variant="secondary" disabled={busy}>{t("it5.save")}</Button>
        {msg && <Inline tone={msg.ok ? "ok" : "error"}>{msg.text}</Inline>}
      </div>
    </form>
  );
}
