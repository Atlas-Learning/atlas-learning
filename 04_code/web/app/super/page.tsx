"use client";

import { gradeLabel } from "@/lib/grade";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, ErrorPanel, Loading, PageHeader, cx } from "@/components/ui";
import { SubjectBadge } from "@/components/SubjectTabs";
import { Field, INPUT, Inline, LINK, Panel, Pills, TD, TH } from "@/components/atlas/kit";
import { api, ApiError, type SuperClassroom, type SuperSchool, type SuperSubject } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { fill } from "@/lib/i18n";

// F2 · Espace super admin : matière → école → classe, puis les vues enseignant (semaine, classe,
// fiche élève). Le choix vit dans l'URL (?subject=&school=) pour que « retour » le retrouve.
// Chaque classe ou élève ouvert ensuite est journalisé par le bandeau (/super/context).
export default function SuperPage() {
  return (
    <AppShell>
      <Suspense>
        <SuperView />
      </Suspense>
    </AppShell>
  );
}

function SuperView() {
  const { t, lang } = useLang();
  const router = useRouter();
  const search = useSearchParams();
  const subject = search.get("subject") ?? "MATH";
  const schoolId = search.get("school");
  const [subjects, setSubjects] = useState<SuperSubject[] | null>(null);
  const [schools, setSchools] = useState<SuperSchool[] | null>(null);
  const [classes, setClasses] = useState<SuperClassroom[] | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.superSubjects().then((r) => setSubjects(r.subjects)).catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    setSchools(null);
    api.superSchools(subject).then((r) => setSchools(r.schools)).catch((e) => setError(e.message));
  }, [subject]);
  useEffect(() => {
    setClasses(null);
    if (schoolId) api.superClassrooms(schoolId, subject).then((r) => setClasses(r.classrooms)).catch((e) => setError(e.message));
  }, [schoolId, subject]);

  if (error) return <ErrorPanel detail={error} />;
  if (!subjects || !schools) return <Loading label={t("common.loading")} />;

  const go = (params: Record<string, string | null>) => {
    const p = new URLSearchParams(search.toString());
    Object.entries(params).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
    router.replace(`/super?${p.toString()}`);
  };
  const school = schools.find((s) => s.id === schoolId) ?? null;
  const needle = q.trim().toLowerCase();
  const shownSchools = needle
    ? schools.filter((s) => `${s.name} ${s.organization?.name ?? ""}`.toLowerCase().includes(needle))
    : schools;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader eyebrow={t("super.eyebrow")} title={t("super.title")} subtitle={t("super.subtitle")} />

      {/* 1 · Matière */}
      <Step n={1} title={t("super.step.subject")} className="-mt-5">
        <Pills label={t("super.step.subject")} active={subject} className="!mb-0" onChange={(c) => go({ subject: c, school: null })}
          // retours test 5 : maths d'abord, puis ordre alphabétique du nom (pas du code)
          items={[...subjects].sort((a, b) => (a.code === "MATH" ? -1 : b.code === "MATH" ? 1
            : (lang === "ar" ? a.name_ar : a.name_en).localeCompare(lang === "ar" ? b.name_ar : b.name_en))).map((s) => ({
            key: s.code, lead: <SubjectBadge code={s.code} />,
            label: <>{lang === "ar" ? s.name_ar : s.name_en}<span className="text-sm font-normal tabular-nums text-ink-muted">{fill(t("super.skills"), { n: s.n_skills })}{s.hidden ? ` · ${t("super.subject.hidden")}` : ""}</span></>,
          }))} />
        <p className="mt-3 text-sm text-ink-muted">{t("super.subject.note")}</p>
        <AddSubject onAdded={(s) => { setSubjects([...subjects, s]); go({ subject: s.code, school: null }); }} />
      </Step>

      {/* 2 · École */}
      <Step n={2} title={t("super.step.school")}>
        {schools.length > 6 && (
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("super.school.search")}
            aria-label={t("super.school.search")} className={cx(INPUT, "mb-4 max-w-md")} />
        )}
        {shownSchools.length === 0 ? (
          <EmptyState art="noStudents" title={t("super.school.none")} className="!border-0 !py-3" />
        ) : (
          <ul className="grid gap-3 pb-1.5 sm:grid-cols-2 xl:grid-cols-3">
            {shownSchools.map((s) => (
              <li key={s.id}>
                <button onClick={() => go({ school: s.id })} aria-pressed={s.id === schoolId}
                  aria-label={[s.name, s.organization?.name, s.country].filter(Boolean).join(" · ")}
                  className={cx("h-full w-full rounded-2xl border-2 bg-surface px-4 py-3 text-start",
                    s.id === schoolId ? "border-action" : "border-line hover:border-brand-200")}>
                  <span className="block font-display text-[17px] font-bold text-ink">{s.name}</span>
                  <span className="mt-0.5 block text-sm text-ink-muted">{[s.organization?.name, s.country].filter(Boolean).join(" · ")}</span>
                  <span className="mt-2 block text-sm tabular-nums text-ink">
                    {fill(t(s.n_classes === 1 ? "super.school.counts.one" : "super.school.counts"), { c: s.n_classes, s: s.n_students })}
                    {s.grades.length > 0 && ` · ${t("usage.grade")} ${grades(t, s.grades)}`.replace(/(^ · )\S+ 0\b/, "$1KG")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Step>

      {/* 3 · Classe, puis ses élèves depuis la page de la classe */}
      {school && (
        <Step n={3} title={fill(t("super.step.class"), { school: school.name })}>
          {!classes ? (
            <Loading label={t("common.loading")} />
          ) : classes.length === 0 ? (
            <p className="py-3 text-ink-muted">{t("usage.empty")}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px]">
                <thead>
                  <tr>
                    <th className={TH}>{t("usage.col.class")}</th>
                    <th className={cx(TH, "!text-end")}>{t("usage.col.students")}</th>
                    <th className={TH}>{t("usage.col.last")}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {classes.map((c) => (
                    <tr key={c.id} className="border-t border-line">
                      <td className={cx(TD, "font-semibold")}>{c.grade != null ? `${gradeLabel(t, c.grade)} · ` : ""}{c.name}</td>
                      <td className={cx(TD, "text-end tabular-nums")}>{c.n_students}</td>
                      <td className={cx(TD, "tabular-nums")}>{c.last_checkin_at ? formatDate(c.last_checkin_at, lang) : <span className="text-ink-muted">{t("usage.none")}</span>}</td>
                      <td className="py-1 text-end">
                        <span className="inline-flex flex-wrap justify-end gap-x-5">
                          <Link href={`/teacher/${c.id}/week`} className={LINK}>{t("super.open.week")}</Link>
                          <Link href={`/teacher/${c.id}`} className={LINK}>{t("super.open.class")}</Link>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-1 flex flex-wrap gap-x-6 border-t border-line pt-1">
            <Link href={`/admin/${school.id}`} className={LINK}>{t("super.open.school")}</Link>
            <Link href={`/admin/${school.id}/report`} className={LINK}>{t("group.school.open")}</Link>
          </p>
          <p className="pb-1.5 text-sm text-ink-muted">{t("super.audit.note")}</p>
        </Step>
      )}
    </div>
  );
}

// F4 · ajouter une matière au registre (vide : son programme arrive avec l'import, F5).
function AddSubject({ onAdded }: { onAdded: (s: SuperSubject) => void }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [en, setEn] = useState("");
  const [ar, setAr] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!open) {
    return (
      <Button variant="text" className="mt-1 !px-0" onClick={() => setOpen(true)}>{t("super.subject.add")}</Button>
    );
  }
  const ready = /^[A-Za-z][A-Za-z0-9_]{1,31}$/.test(code.trim()) && en.trim() !== "" && ar.trim() !== "";
  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      const s = await api.superAddSubject({ code: code.trim().toUpperCase(), name_en: en.trim(), name_ar: ar.trim() });
      setOpen(false); setCode(""); setEn(""); setAr("");
      onAdded(s);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-3 flex max-w-2xl flex-col gap-4 rounded-2xl bg-ground p-4">
      <div>
        <h3 className="font-display text-[17px] font-bold text-ink">{t("super.subject.add")}</h3>
        <p className="mt-0.5 text-sm text-ink-muted">{t("super.subject.add.help")}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t("super.subject.code")}>
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="SCIENCE" dir="ltr" className={INPUT} />
        </Field>
        <Field label={t("super.subject.name_en")}>
          <input value={en} onChange={(e) => setEn(e.target.value)} placeholder="Science" dir="ltr" className={INPUT} />
        </Field>
        <Field label={t("super.subject.name_ar")}>
          <input value={ar} onChange={(e) => setAr(e.target.value)} placeholder="العلوم" dir="rtl" className={cx(INPUT, "font-ar")} />
        </Field>
      </div>
      {err && <Inline tone="error">{err}</Inline>}
      <div className="flex flex-wrap gap-3">
        <Button disabled={!ready || busy} onClick={submit}>{t("super.subject.create")}</Button>
        <Button variant="secondary" onClick={() => setOpen(false)}>{t("lessons.cancel")}</Button>
      </div>
    </div>
  );
}

function grades(t: (k: "group.grades.only" | "group.grades.range") => string, g: number[]) {
  return g.length === 1 ? fill(t("group.grades.only"), { a: g[0] }) : fill(t("group.grades.range"), { a: g[0], b: g[g.length - 1] });
}

/** Une étape du choix : carte blanche, numéro dans une pastille sable, titre en Rubik. */
function Step({ n, title, children, className }: { n: number; title: string; children: React.ReactNode; className?: string }) {
  return (
    <Panel className={className} title={
      <span className="flex items-center gap-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-unmeasured font-sans text-[15px] font-semibold tabular-nums text-ink" aria-hidden>{n}</span>
        {title}
      </span>
    }>
      <div className="pt-1.5">{children}</div>
    </Panel>
  );
}
