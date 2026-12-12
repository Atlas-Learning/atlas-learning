"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { ErrorPanel, Loading, PageHeader, cx } from "@/components/ui";
import { api, type SuperClassroom, type SuperSchool, type SuperSubject } from "@/lib/api";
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
    if (schoolId) api.superClassrooms(schoolId).then((r) => setClasses(r.classrooms)).catch((e) => setError(e.message));
  }, [schoolId]);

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
  const pill = (on: boolean) =>
    cx("min-h-[44px] rounded-full border px-4 text-[15px]",
      on ? "border-2 border-brand-600 bg-brand-50 font-semibold text-brand-600" : "border-sand-300 bg-white text-sand-800 hover:border-brand-300");

  return (
    <div>
      <PageHeader eyebrow={t("super.eyebrow")} title={t("super.title")} subtitle={t("super.subtitle")} />

      {/* 1 · Matière */}
      <Step n={1} title={t("super.step.subject")}>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("super.step.subject")}>
          {subjects.map((s) => (
            <button key={s.code} role="radio" aria-checked={s.code === subject} className={pill(s.code === subject)}
              onClick={() => go({ subject: s.code, school: null })}>
              {lang === "ar" ? s.name_ar : s.name_en}
              <span className="ms-2 text-sm font-normal text-sand-500 tabular-nums">{fill(t("super.skills"), { n: s.n_skills })}</span>
            </button>
          ))}
        </div>
        <p className="mt-3 text-sm text-sand-500">{t("super.subject.note")}</p>
      </Step>

      {/* 2 · École */}
      <Step n={2} title={t("super.step.school")}>
        {schools.length > 6 && (
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("super.school.search")}
            aria-label={t("super.school.search")}
            className="mb-4 min-h-[44px] w-full max-w-md rounded-xl border border-sand-300 bg-white px-4 text-[15px] outline-none focus:border-brand-600" />
        )}
        {shownSchools.length === 0 ? (
          <p className="text-[15px] text-sand-500">{t("super.school.none")}</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {shownSchools.map((s) => (
              <li key={s.id}>
                <button onClick={() => go({ school: s.id })} aria-pressed={s.id === schoolId}
                  className={cx("h-full w-full rounded-2xl bg-white px-5 py-4 text-start transition-colors",
                    s.id === schoolId ? "bg-brand-50 ring-2 ring-brand-600" : "ring-1 ring-sand-200 hover:ring-brand-300")}>
                  <span className="block text-[17px] font-semibold text-sand-800">{s.name}</span>
                  <span className="mt-0.5 block text-sm text-sand-500">{[s.organization?.name, s.country].filter(Boolean).join(" · ")}</span>
                  <span className="mt-2 block text-sm tabular-nums text-sand-800">
                    {fill(t(s.n_classes === 1 ? "super.school.counts.one" : "super.school.counts"), { c: s.n_classes, s: s.n_students })}
                    {s.grades.length > 0 && ` · ${t("usage.grade")} ${grades(t, s.grades)}`}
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
            <p className="text-[15px] text-sand-500">{t("usage.empty")}</p>
          ) : (
            <div className="overflow-x-auto rounded-2xl bg-white px-6 py-2 ring-1 ring-sand-200">
              <table className="w-full text-[15px]">
                <thead>
                  <tr className="text-sm text-sand-500">
                    <th className="py-2 pe-4 text-start font-semibold">{t("usage.col.class")}</th>
                    <th className="py-2 pe-4 text-end font-semibold">{t("usage.col.students")}</th>
                    <th className="py-2 pe-4 text-start font-semibold">{t("usage.col.last")}</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody>
                  {classes.map((c) => (
                    <tr key={c.id} className="border-t border-sand-200">
                      <td className="py-3 pe-4 font-semibold text-sand-800">{c.grade != null ? `${t("usage.grade")} ${c.grade} · ` : ""}{c.name}</td>
                      <td className="py-3 pe-4 text-end tabular-nums text-sand-800">{c.n_students}</td>
                      <td className="py-3 pe-4 tabular-nums text-sand-800">{c.last_checkin_at ? formatDate(c.last_checkin_at, lang) : <span className="text-sand-500">{t("usage.none")}</span>}</td>
                      <td className="py-3 text-end">
                        <span className="inline-flex flex-wrap justify-end gap-x-5 gap-y-1">
                          <Link href={`/teacher/${c.id}/week`} className="font-semibold text-brand-600 hover:underline">{t("super.open.week")}</Link>
                          <Link href={`/teacher/${c.id}`} className="font-semibold text-brand-600 hover:underline">{t("super.open.class")}</Link>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
            <Link href={`/admin/${school.id}`} className="font-semibold text-brand-600 hover:underline">{t("super.open.school")}</Link>
            <Link href={`/admin/${school.id}/report`} className="font-semibold text-brand-600 hover:underline">{t("group.school.open")}</Link>
          </p>
          <p className="mt-3 text-sm text-sand-500">{t("super.audit.note")}</p>
        </Step>
      )}
    </div>
  );
}

function grades(t: (k: "group.grades.only" | "group.grades.range") => string, g: number[]) {
  return g.length === 1 ? fill(t("group.grades.only"), { a: g[0] }) : fill(t("group.grades.range"), { a: g[0], b: g[g.length - 1] });
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="mb-3 flex items-center gap-3 text-lg font-semibold text-sand-800">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-sand-100 text-[15px] tabular-nums text-sand-500" aria-hidden>{n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}
