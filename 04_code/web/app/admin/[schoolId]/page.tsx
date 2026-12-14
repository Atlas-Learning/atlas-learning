"use client";

import { gradeLabel } from "@/lib/grade";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { SubjectTabs } from "@/components/SubjectTabs";
import { ErrorPanel, Legend, Loading, PageHeader, SHOW_FIRST, ShowAll, StatRow } from "@/components/ui";
import { api } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { SchoolOverview } from "@/lib/types";

// D0 · Vue d'ensemble de l'école — refonte G4 (maquette v2 « direction-vue-d-ensemble »).
// Le titre donne la compétence la plus faible ; les taux ne portent que sur les élèves MESURÉS
// et chaque ligne dit sur combien (invariant 3). Les classes : effectif et niveau seulement,
// jamais de résultat par classe (invariant 4).
const MIN_MEASURED = 3; // en dessous, une compétence ne fait pas le titre

export default function AdminDashboardPage({ params }: { params: { schoolId: string } }) {
  return (
    <AppShell>
      <Dashboard schoolId={params.schoolId} />
    </AppShell>
  );
}

function Dashboard({ schoolId }: { schoolId: string }) {
  const { t, lang } = useLang();
  const me = useMe();
  const [data, setData] = useState<SchoolOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [subject, setSubject] = useState("MATH");

  useEffect(() => {
    api.schoolOverview(schoolId, subject).then(setData).catch((e) => setError(e.message));
  }, [schoolId, subject]);

  if (error) return <ErrorPanel detail={error} />;
  if (!data) return <Loading label={t("common.loading")} />;

  const label = (c: SchoolOverview["competencies"][number]) => (lang === "ar" ? c.label_ar || c.label : c.label);
  const comps = data.competencies; // déjà triées, les plus faibles d'abord
  const avg = comps.length ? comps.reduce((a, c) => a + c.mastery_rate, 0) / comps.length : null;
  // Décision du 2026-12-12 : le titre ne retient que les compétences du niveau enseigné (les
  // niveaux des classes de l'école) ; la liste complète reste en dessous.
  const taught = new Set(data.classes.map((c) => c.grade).filter((g): g is number => g != null));
  const weakest = comps.find((c) => c.n_measured >= MIN_MEASURED && c.grade != null && taught.has(c.grade));
  // H6 : la liste suit le titre (niveaux enseignés) ; « Show all grades » montre le reste
  // Retours test 2 : par défaut, la liste ne montre que les compétences mesurées sur assez d'élèves,
  // comme le titre ; sinon une compétence à 0 % mesurée sur un seul élève contredisait le titre.
  const inTaught = comps.filter((c) => c.grade != null && taught.has(c.grade) && c.n_measured >= MIN_MEASURED);
  const listed = all || inTaught.length === 0 ? comps : inTaught;
  const shown = all ? comps : listed.slice(0, SHOW_FIRST);
  const anyEstimated = comps.some((c) => (c.n_estimated ?? 0) > 0);
  // Q19 : la direction peut ouvrir une classe (son plan de la semaine).
  const canOpen = me?.roles.some((r) => r === "ped_admin" || r === "super_admin");

  return (
    <div>
      <PageHeader
        eyebrow={t("school.eyebrow")}
        title={weakest ? fill(t("school.headline"), { skill: label(weakest), grade: weakest.grade ?? "" }) : t("school.headline.none")}
      />
      <SubjectTabs subjects={data.subjects} value={subject} onChange={(c) => { setData(null); setSubject(c); }} />
      <StatRow
        items={[
          { value: data.n_students, label: t("school.kpi.students") },
          { value: data.classes.length, label: t("school.kpi.classes") },
          { value: comps.length, label: t("school.kpi.skills") },
          { value: avg == null ? "—" : `${Math.round(avg * 100)}%`, label: t("school.kpi.mastery2") },
        ]}
      />

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200 lg:col-span-3">
          <h2 className="text-lg font-semibold text-sand-800">{t("school.strengthen")}</h2>
          <Legend className="mt-2" items={[{ kind: "mastered", label: t("school.legend.share") }]} />
          {comps.length === 0 ? (
            <p className="py-8 text-[15px] text-sand-500">{t("common.notmeasured")}</p>
          ) : (
            <ul className="mt-4 space-y-4">
              {shown.map((c) => (
                <li key={c.code} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto]">
                  <span className="text-[15px] text-sand-800">{label(c)}{c.grade != null && <span className="ms-2 text-xs text-sand-500">{t("evidence.col.grade")} {c.grade}</span>}</span>
                  <span className="col-span-2 row-start-2 h-2.5 overflow-hidden rounded-full bg-sand-100 sm:col-span-1 sm:row-start-auto">
                    <span className="block h-full rounded-full bg-teal-500" style={{ width: `${Math.round(c.mastery_rate * 100)}%` }} />
                  </span>
                  <span className="text-end">
                    <span className="block text-[15px] font-semibold tabular-nums text-sand-800">{Math.round(c.mastery_rate * 100)}%</span>
                    <span className="block text-xs tabular-nums text-sand-500">{fill(t("school.of.measured"), { n: c.n_measured })}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {anyEstimated && (
            <Legend className="mt-5 border-t border-sand-200 pt-4" items={[{ kind: "hatch", label: t("school.legend.estimated") }]} />
          )}
          {comps.length > SHOW_FIRST && (
            <ShowAll className="mt-4" total={comps.length} expanded={all} onToggle={() => setAll((a) => !a)} />
          )}
        </section>

        <section className="self-start rounded-2xl bg-white p-6 ring-1 ring-sand-200 lg:col-span-2">
          <h2 className="text-lg font-semibold text-sand-800">{t("school.byclass2")}</h2>
          <table className="mt-3 w-full text-[15px]">
            <thead>
              <tr className="text-sm text-sand-500">
                <th className="py-2 text-start font-semibold">{t("usage.col.class")}</th>
                <th className="py-2 text-start font-semibold">{t("evidence.col.grade")}</th>
                <th className="py-2 text-end font-semibold">{t("usage.col.students")}</th>
              </tr>
            </thead>
            <tbody>
              {data.classes.map((c) => (
                <tr key={c.classroom_id} className="border-t border-sand-200">
                  <td className="py-3 font-semibold text-sand-800">
                    {canOpen ? <Link href={`/teacher/${c.classroom_id}/week`} className="text-brand-600 hover:underline">{c.name}</Link> : c.name}
                  </td>
                  <td className="py-3 text-sand-800">{c.grade != null ? `${gradeLabel(t, c.grade)}` : "—"}</td>
                  <td className="py-3 text-end tabular-nums text-sand-800">{c.n_students}</td>
                </tr>
              ))}
              <tr className="border-t border-sand-200">
                <td className="py-3 text-sand-500" colSpan={2}>{t("school.total")}</td>
                <td className="py-3 text-end font-semibold tabular-nums text-sand-800">{data.n_students}</td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
