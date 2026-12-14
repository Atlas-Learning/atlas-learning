"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { SubjectTabs, subjectName } from "@/components/SubjectTabs";
import { EmptyState, ErrorPanel, Legend, Loading, PageHeader, SHOW_FIRST, ShowAll, StatRow } from "@/components/ui";
import { DataTable, EstimatedNote, RowTh, Section, ShareBar, Td, Th } from "@/components/school/kit";
import { api } from "@/lib/api";
import { fill } from "@/lib/i18n";
import { gradeLabel } from "@/lib/grade";
import type { SchoolOverview } from "@/lib/types";

// D0 · Vue d'ensemble de l'école — maquette v3 « DirVueEnsemble » (écran 31).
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
        guide="hello"
        eyebrow={[me?.schools.find((x) => x.id === schoolId)?.name, t("school.eyebrow")].filter(Boolean).join(" · ")}
        title={weakest ? fill(t("school.headline"), { skill: label(weakest), grade: weakest.grade ?? "" }) : t("school.headline.none")}
      />
      <SubjectTabs subjects={data.subjects} value={subject} onChange={(c) => { setData(null); setSubject(c); }} />
      <StatRow
        items={[
          // retours test 4 : les chiffres sont ceux de la matière choisie (et non de toute l'école)
          { value: data.n_students, label: fill(t("school.kpi.students.in"), { s: subjectName(data.subjects, subject, lang) }) },
          { value: data.classes.length, label: fill(t("school.kpi.classes.in"), { s: subjectName(data.subjects, subject, lang) }) },
          { value: comps.length, label: t("school.kpi.skills") },
          { value: avg == null ? "—" : `${Math.round(avg * 100)}%`, label: t("school.kpi.mastery2") },
        ]}
      />

      <div className="grid items-start gap-5 lg:grid-cols-5">
        {comps.length === 0 ? (
          <EmptyState className="lg:col-span-3" art="noCheckIn" title={t("sch.overview.empty")} />
        ) : (
          <Section className="lg:col-span-3" title={t("school.strengthen")}>
            <Legend className="mt-1" items={[{ kind: "mastered", label: t("school.legend.share") }]} />
            <ul className="mt-2">
              {shown.map((c, i) => (
                <li key={c.code} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 py-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto] ${i > 0 ? "border-t border-line" : ""}`}>
                  <span className="text-ink">
                    <span className="font-semibold">{label(c)}</span>
                    {c.grade != null && <span className="ms-2 whitespace-nowrap text-[13px] text-ink-muted">{t("evidence.col.grade")} {c.grade}</span>}
                  </span>
                  <ShareBar value={c.mastery_rate} className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto" />
                  <span className="text-end">
                    <span className="block font-display text-[17px] font-bold tabular-nums text-ink">{Math.round(c.mastery_rate * 100)}%</span>
                    <span className="block text-[13px] tabular-nums text-ink-muted">{fill(t("school.of.measured"), { n: c.n_measured })}</span>
                  </span>
                </li>
              ))}
            </ul>
            {comps.length > SHOW_FIRST && (
              <ShowAll className="mt-1" total={comps.length} expanded={all} onToggle={() => setAll((a) => !a)} />
            )}
          </Section>
        )}

        <Section className="lg:col-span-2" title={t("school.byclass2")}>
          <DataTable min={260}>
            <thead>
              <tr>
                <Th>{t("usage.col.class")}</Th>
                <Th>{t("evidence.col.grade")}</Th>
                <Th align="end">{t("usage.col.students")}</Th>
              </tr>
            </thead>
            <tbody>
              {data.classes.map((c) => (
                <tr key={c.classroom_id}>
                  <RowTh>
                    {canOpen ? <Link href={`/teacher/${c.classroom_id}/week`} className="text-action hover:underline">{c.name}</Link> : c.name}
                  </RowTh>
                  <Td>{c.grade != null ? gradeLabel(t, c.grade) : "—"}</Td>
                  <Td align="end" className="tabular-nums">{c.n_students}</Td>
                </tr>
              ))}
              <tr>
                <Td colSpan={2} className="text-ink-muted">{t("school.total")}</Td>
                <Td align="end" className="font-semibold tabular-nums">{data.n_students}</Td>
              </tr>
            </tbody>
          </DataTable>
        </Section>
      </div>
      {anyEstimated && <EstimatedNote className="mt-5">{t("school.legend.estimated")}</EstimatedNote>}
    </div>
  );
}
