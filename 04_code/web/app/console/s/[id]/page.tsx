"use client";

import { gradeLabel } from "@/lib/grade";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, ErrorPanel, Loading, PageHeader } from "@/components/ui";
import { BackLink } from "@/components/BackLink";
import { Card, Field, GrantForm, HistoryList, MembershipList, ShortId } from "@/components/Console";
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
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={t("console.sheet")}>
          <dl>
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
          {sch.classes.length === 0 ? <p className="text-[15px] text-sand-500">{t("usage.empty")}</p> : (
            <ul>
              {sch.classes.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 border-t border-sand-200 py-3 first:border-0">
                  <span className="text-[15px] font-semibold text-sand-800">{c.grade != null ? `${gradeLabel(t, c.grade)} · ` : ""}{c.name}</span>
                  {/* F4 · matière de la classe : l'historique garde sa propre matière */}
                  <select value={c.subject} aria-label={fill(t("console.class.subject"), { name: c.name })}
                    onChange={(e) => api.consoleClassroomSubject(c.id, e.target.value).then(setSch).catch((err) => setError(err.message))}
                    className="min-h-[36px] rounded-lg border border-sand-300 bg-white px-2 text-sm text-sand-800">
                    {sch.subjects.map((s) => <option key={s.code} value={s.code}>{lang === "ar" ? s.name_ar : s.name_en}</option>)}
                  </select>
                  <span className="ms-auto inline-flex gap-5 text-[15px]">
                    <Link href={`/teacher/${c.id}/week`} className="font-semibold text-brand-600 hover:underline">{t("super.open.week")}</Link>
                    <Link href={`/teacher/${c.id}`} className="font-semibold text-brand-600 hover:underline">{t("super.open.class")}</Link>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-sm text-sand-500">{t("console.classes.note")}</p>
        </Card>
        <Card title={fill(t("console.teachers.n"), { n: sch.n_teachers })}>
          {sch.teachers.length === 0 ? <p className="text-[15px] text-sand-500">{t("console.none")}</p> : (
            <ul>
              {sch.teachers.map((u) => (
                <li key={u.id} className="flex flex-wrap items-center gap-3 border-t border-sand-200 py-2.5 first:border-0">
                  <Link href={`/console/u/${u.id}`} className="text-[15px] font-semibold text-brand-600 hover:underline" data-ltr>{u.email}</Link>
                  {!u.is_active && <span className="text-sm text-sand-500">{t("console.locked")}</span>}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-sm text-sand-500">{t("console.teachers.note")}</p>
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
  const INPUT = "mt-2 min-h-[44px] w-full rounded-xl border border-sand-300 bg-white px-3 text-[15px] outline-none focus:border-brand-600";
  return (
    <form onSubmit={submit} className="mt-4 grid gap-4 border-t border-sand-200 pt-4 sm:grid-cols-[1fr_8rem]">
      <label className="block text-[15px] font-semibold text-sand-800">{t("console.org.name")}
        <input value={name} onChange={(e) => setName(e.target.value)} className={INPUT} />
      </label>
      <label className="block text-[15px] font-semibold text-sand-800">{t("console.country")}
        <input value={country} maxLength={2} onChange={(e) => setCountry(e.target.value.toUpperCase())} placeholder="AE" className={INPUT} data-ltr />
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" variant="secondary" disabled={busy}>{t("it5.save")}</Button>
        {msg && <span className={msg.ok ? "text-[15px] text-teal-700" : "text-[15px] text-gold-700"} role="status">{msg.text}</span>}
      </div>
    </form>
  );
}
