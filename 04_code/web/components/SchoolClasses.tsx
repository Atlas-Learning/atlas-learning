"use client";

import { useCallback, useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { Button, EmptyState, StatusPill } from "@/components/ui";
import { INPUT } from "@/components/atlas/kit";
import { FormError } from "@/components/teacher-tools/kit";
import { api, ApiError, type ClassImportReport, type SchoolClass } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";

type Subject = { code: string; name_en: string; name_ar: string };
const GRADES = Array.from({ length: 13 }, (_, i) => i);   // 0 = maternelle (KG), puis 1 à 12

/** Classes d'une école sans annuaire : créer, nommer, rattacher enseignants et élèves par e-mail,
 *  importer un CSV (vérification d'abord, puis import tout-ou-rien), archiver. Les classes de
 *  l'annuaire se lisent ici mais ne se modifient pas. Utilisé par /it/classes et la console. */
export function SchoolClasses({ organizationId, fixedSchoolId }: { organizationId?: string; fixedSchoolId?: string }) {
  const { t, lang } = useLang();
  const [schools, setSchools] = useState<{ id: string; name: string }[] | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [schoolId, setSchoolId] = useState(fixedSchoolId ?? "");
  const [classes, setClasses] = useState<SchoolClass[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const errText = useCallback((e: unknown) => {
    if (e instanceof ApiError) {
      const code = typeof e.data?.code === "string" ? e.data.code : null;
      const key = code ? (`cls.err.${code}` as DictKey) : null;
      const txt = key ? t(key) : "";
      return txt && txt !== key ? txt : t("cls.err.generic");
    }
    return t("cls.err.generic");
  }, [t]);

  useEffect(() => {
    api.classSchools(organizationId).then((r) => {
      setSchools(r.schools); setSubjects(r.subjects);
      if (!fixedSchoolId && r.schools.length > 0) setSchoolId((cur) => cur || r.schools[0].id);
    }).catch((e) => setError(errText(e)));
  }, [organizationId, fixedSchoolId, errText]);

  const load = useCallback(() => {
    if (!schoolId) return;
    api.schoolClasses(schoolId).then(setClasses).catch((e) => setError(errText(e)));
  }, [schoolId, errText]);
  useEffect(() => { setClasses(null); load(); }, [load]);

  const subjectName = (code: string) => {
    const s = subjects.find((x) => x.code === code);
    return s ? (lang === "ar" ? s.name_ar : s.name_en) : code;
  };
  const gradeName = (g: number | null) => g == null ? "" : g === 0 ? t("cls.grade.kg") : fill(t("cls.grade.n"), { g });
  const done = (msg: string) => { setError(null); setNotice(msg); load(); };
  const fail = (e: unknown) => { setNotice(null); setError(errText(e)); };

  if (schools && schools.length === 0) return <p className="text-ink-muted">{t("cls.noschool")}</p>;

  return (
    <div className="flex flex-col gap-5">
      {!fixedSchoolId && schools && schools.length > 1 && (
        <label className="flex max-w-sm flex-col gap-1.5 font-semibold text-ink">
          <span>{t("cls.school")}</span>
          <select value={schoolId} onChange={(e) => setSchoolId(e.target.value)} className={INPUT}>
            {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
      )}
      {notice && <p role="status" className="rounded-xl bg-mastered-tint px-4 py-2 text-ink">{notice}</p>}
      {error && <FormError>{error}</FormError>}

      {schoolId && (
        <div className="grid gap-4 lg:grid-cols-2">
          <NewClass subjects={subjects} gradeName={gradeName} subjectName={subjectName}
            onCreate={(body) => api.createSchoolClass(schoolId, body).then(() => done(t("cls.created"))).catch(fail)} />
          <ImportCsv schoolId={schoolId} onDone={() => done(t("cls.import.done"))} onError={fail} />
        </div>
      )}

      {classes === null ? null : classes.length === 0 ? (
        <EmptyState art="noStudents" title={t("cls.empty.title")} body={t("cls.empty.body")} />
      ) : (
        <ul className="flex flex-col gap-3">
          {classes.map((c) => (
            <ClassRow key={c.id} c={c} gradeName={gradeName} subjectName={subjectName}
              onChanged={(msg) => done(msg)} onError={fail} />
          ))}
        </ul>
      )}
    </div>
  );
}

function NewClass({ subjects, gradeName, subjectName, onCreate }: {
  subjects: Subject[]; gradeName: (g: number) => string; subjectName: (c: string) => string;
  onCreate: (b: { name: string; grade: number; subject: string }) => Promise<void>;
}) {
  const { t } = useLang();
  const [name, setName] = useState("");
  const [grade, setGrade] = useState(4);
  const [subject, setSubject] = useState("MATH");
  const [busy, setBusy] = useState(false);
  return (
    <form className="flex flex-col gap-3 rounded-2xl bg-sand-50 p-4" onSubmit={async (e) => {
      e.preventDefault(); if (!name.trim()) return;
      setBusy(true); await onCreate({ name: name.trim(), grade, subject }); setBusy(false); setName("");
    }}>
      <p className="font-semibold text-ink">{t("cls.new")}</p>
      <label className="flex flex-col gap-1.5 font-semibold text-ink"><span>{t("cls.name")}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="4B" className={INPUT} maxLength={80} required /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 font-semibold text-ink"><span>{t("cls.grade")}</span>
          <select value={grade} onChange={(e) => setGrade(Number(e.target.value))} className={INPUT}>
            {GRADES.map((g) => <option key={g} value={g}>{gradeName(g)}</option>)}
          </select></label>
        <label className="flex flex-col gap-1.5 font-semibold text-ink"><span>{t("cls.subject")}</span>
          <select value={subject} onChange={(e) => setSubject(e.target.value)} className={INPUT}>
            {subjects.map((s) => <option key={s.code} value={s.code}>{subjectName(s.code)}</option>)}
          </select></label>
      </div>
      <div><Button type="submit" size="sm" disabled={busy || !name.trim()}>{t("cls.create")}</Button></div>
    </form>
  );
}

function ImportCsv({ schoolId, onDone, onError }: { schoolId: string; onDone: () => void; onError: (e: unknown) => void }) {
  const { t } = useLang();
  const [text, setText] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [report, setReport] = useState<ClassImportReport | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (dryRun: boolean) => {
    if (text == null) return;
    setBusy(true);
    try {
      const r = await api.importSchoolClasses(schoolId, text, dryRun);
      setReport(r);
      if (r.applied) { setText(null); setFileName(null); setReport(null); onDone(); }
    } catch (e) { onError(e); } finally { setBusy(false); }
  };
  const ok = report && report.errors.length === 0 && report.dry_run;
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line p-4">
      <p className="font-semibold text-ink">{t("cls.import")}</p>
      <p className="text-sm text-ink-muted">{t("cls.import.hint")}</p>
      <code dir="ltr" className="block overflow-x-auto rounded-lg bg-ground px-3 py-2 text-start text-sm text-ink">class,grade,subject,role,email,first_name</code>
      {/* Bouton traduit : le champ fichier natif du navigateur reste dans sa langue (« Choose File »). */}
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex min-h-[44px] cursor-pointer items-center rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink focus-within:border-action">
          {t("cls.import.file")}
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={async (e) => {
            const f = e.target.files?.[0]; setReport(null); setFileName(f ? f.name : null);
            setText(f ? await f.text() : null);
          }} />
        </label>
        <span className="text-sm text-ink-muted" data-ltr>{fileName ?? t("cls.import.nofile")}</span>
      </div>
      {report && report.errors.length > 0 && (
        <div className="rounded-xl bg-ground p-3 text-sm text-ink">
          <p className="mb-1 font-semibold">{t("cls.import.errors")}</p>
          <ul className="list-disc ps-5">{report.errors.slice(0, 30).map((e, i) => (
            <li key={i}>{fill(t("cls.import.line"), { n: e.line })} · {t(`cls.err.${e.error}` as DictKey) !== `cls.err.${e.error}` ? t(`cls.err.${e.error}` as DictKey) : t("cls.err.generic")}</li>))}</ul>
        </div>
      )}
      {ok && <p role="status" className="text-sm text-ink">{fill(t("cls.import.preview"), {
        rows: report.rows, classes: report.classes_created.length, teachers: report.teachers, students: report.students })}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" disabled={busy || text == null} onClick={() => run(true)}>{t("cls.import.check")}</Button>
        {ok && <Button size="sm" disabled={busy} onClick={() => run(false)}>{t("cls.import.apply")}</Button>}
      </div>
    </div>
  );
}

function ClassRow({ c, gradeName, subjectName, onChanged, onError }: {
  c: SchoolClass; gradeName: (g: number | null) => string; subjectName: (code: string) => string;
  onChanged: (msg: string) => void; onError: (e: unknown) => void;
}) {
  const { t } = useLang();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(c.name);
  const [grade, setGrade] = useState(c.grade ?? 0);
  const [teacher, setTeacher] = useState("");
  const [lines, setLines] = useState("");
  const [lineError, setLineError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try { await fn(); onChanged(msg); } catch (e) { onError(e); } finally { setBusy(false); }
  };
  const parseLines = (): { email: string; first_name: string }[] | null => {
    const out: { email: string; first_name: string }[] = [];
    const rows = lines.split("\n").map((l) => l.trim()).filter(Boolean);
    for (let i = 0; i < rows.length; i++) {
      const [email, ...rest] = rows[i].split(/[,;\t]/);
      const first = rest.join(" ").trim();
      if (!email?.includes("@") || !first) { setLineError(fill(t("cls.students.parse"), { n: i + 1 })); return null; }
      out.push({ email: email.trim(), first_name: first });
    }
    setLineError(null);
    return out;
  };

  return (
    <li className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-lg font-bold text-ink">{c.name}</p>
          <p className="text-sm text-ink-muted">{gradeName(c.grade)} · {subjectName(c.subject)} · {fill(t("cls.students.count"), { n: c.students.length })}
            {c.teachers.length > 0 && <> · <span data-ltr>{c.teachers.map((x) => x.email).join(", ")}</span></>}</p>
        </div>
        <div className="flex items-center gap-2">
          <StatusPill tone="neutral">{c.source === "roster" ? t("cls.source.roster") : t("cls.source.manual")}</StatusPill>
          <Button size="sm" variant="secondary" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? t("cls.close") : t("cls.open")}</Button>
        </div>
      </div>

      {open && (
        <div className="mt-4 flex flex-col gap-4 border-t border-line pt-4">
          {!c.editable && <p className="text-sm text-ink-muted">{t("cls.roster.note")}</p>}
          {c.editable && (
            <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
              <label className="flex flex-col gap-1.5 font-semibold text-ink"><span>{t("cls.name")}</span>
                <input value={name} onChange={(e) => setName(e.target.value)} className={INPUT} maxLength={80} /></label>
              <label className="flex flex-col gap-1.5 font-semibold text-ink"><span>{t("cls.grade")}</span>
                <select value={grade} onChange={(e) => setGrade(Number(e.target.value))} className={INPUT}>
                  {GRADES.map((g) => <option key={g} value={g}>{gradeName(g)}</option>)}
                </select></label>
              <Button size="sm" variant="secondary" disabled={busy || !name.trim()}
                onClick={() => act(() => api.updateSchoolClass(c.id, { name: name.trim(), grade }), t("cls.saved"))}>{t("cls.rename")}</Button>
            </div>
          )}

          <div>
            <p className="font-semibold text-ink">{t("cls.teachers")}</p>
            {c.teachers.length === 0 ? <p className="text-sm text-ink-muted">{t("cls.teachers.none")}</p> : (
              <ul className="divide-y divide-line">{c.teachers.map((x) => (
                <li key={x.user_id} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="text-ink" data-ltr>{x.email}</span>
                  {c.editable && <Button size="sm" variant="danger-text" disabled={busy} onClick={async () => {
                    if (await confirm({ body: t("cls.teacher.remove.confirm"), danger: true, confirmLabel: t("cls.remove") }))
                      act(() => api.removeClassTeacher(c.id, x.user_id), t("cls.saved"));
                  }}>{t("cls.remove")}</Button>}
                </li>))}</ul>
            )}
            {c.editable && (
              <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(e) => {
                e.preventDefault(); if (!teacher.trim()) return;
                act(() => api.addClassTeacher(c.id, teacher.trim()), t("cls.teacher.added")).then(() => setTeacher(""));
              }}>
                <label className="flex min-w-[16rem] flex-1 flex-col gap-1.5 text-sm font-semibold text-ink"><span>{t("cls.teacher.email")}</span>
                  <input type="email" value={teacher} onChange={(e) => setTeacher(e.target.value)} className={INPUT} data-ltr /></label>
                <Button type="submit" size="sm" disabled={busy || !teacher.trim()}>{t("cls.teacher.add")}</Button>
              </form>
            )}
          </div>

          <div>
            <p className="font-semibold text-ink">{t("cls.students")}</p>
            {c.students.length === 0 ? <p className="text-sm text-ink-muted">{t("cls.students.none")}</p> : (
              <ul className="divide-y divide-line">{c.students.map((x) => (
                <li key={x.student_id} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="text-ink">{x.first_name} {x.email && <span className="text-sm text-ink-muted" data-ltr>· {x.email}</span>}</span>
                  {c.editable && <Button size="sm" variant="danger-text" disabled={busy} onClick={async () => {
                    if (await confirm({ body: t("cls.student.remove.confirm"), danger: true, confirmLabel: t("cls.remove") }))
                      act(() => api.removeClassStudent(c.id, x.student_id), t("cls.saved"));
                  }}>{t("cls.remove")}</Button>}
                </li>))}</ul>
            )}
            {c.editable && (
              <div className="mt-2 flex flex-col gap-2">
                <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink"><span>{t("cls.students.add")}</span>
                  <textarea value={lines} onChange={(e) => setLines(e.target.value)} rows={4}
                    className={`${INPUT} py-2`} placeholder="lina@school.ae, Lina" data-ltr /></label>
                <p className="text-sm text-ink-muted">{t("cls.students.hint")}</p>
                {lineError && <FormError>{lineError}</FormError>}
                <div><Button size="sm" disabled={busy || !lines.trim()} onClick={() => {
                  const rows = parseLines(); if (!rows) return;
                  act(() => api.addClassStudents(c.id, rows), t("cls.students.added")).then(() => setLines(""));
                }}>{t("cls.students.add")}</Button></div>
              </div>
            )}
          </div>

          {c.editable && (
            <div className="border-t border-line pt-3">
              <Button size="sm" variant="danger" disabled={busy} onClick={async () => {
                if (await confirm({ body: t("cls.archive.confirm"), danger: true, confirmLabel: t("cls.archive") }))
                  act(() => api.archiveSchoolClass(c.id), t("cls.archived"));
              }}>{t("cls.archive")}</Button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}
