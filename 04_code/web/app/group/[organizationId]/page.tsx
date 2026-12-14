"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { SubjectTabs, subjectName } from "@/components/SubjectTabs";
import { Button, EmptyState, ErrorPanel, Loading, PageHeader, StatRow, buttonClass } from "@/components/ui";
import { DataTable, Note, RowTh, Section, Td, Th } from "@/components/school/kit";
import { api } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { OrganizationOverview } from "@/lib/types";

// G1 · Vue multi-écoles — maquette v3 « GroupeVue » (écran 36). Par école : curriculum, niveaux, classes actives,
// déblocages par élève ; colonne de la cause commune principale. Comparaison sur le graphe
// commun, jamais sur des scores bruts de curriculum ; aucun résultat par enseignant ni par classe.
const WINDOW_DAYS = 90;

export default function GroupPage({ params }: { params: { organizationId: string } }) {
  return (
    <AppShell>
      <GroupView organizationId={params.organizationId} />
    </AppShell>
  );
}

function GroupView({ organizationId }: { organizationId: string }) {
  const { t, lang } = useLang();
  const [data, setData] = useState<OrganizationOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [subject, setSubject] = useState("MATH");

  useEffect(() => {
    api.organizationOverview(organizationId, WINDOW_DAYS, subject).then(setData).catch((e) => setError(e.message));
  }, [organizationId, subject]);

  if (error) return <ErrorPanel detail={error} />;
  if (!data) return <Loading label={t("common.loading")} />;

  const label = (c: { label_en: string; label_ar: string }) => (lang === "ar" ? c.label_ar : c.label_en);
  const top = data.common_causes[0];
  const headline = !top
    ? t("group.headline.none")
    : top.n_curricula > 1
      ? fill(t("group.headline.common"), { n: top.n_schools, c: top.n_curricula })
      : fill(t("group.headline.common.one"), { n: top.n_schools });

  function download() {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `atlas-group-${(data!.name ?? "group").replace(/\s+/g, "-").toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const grades = (g: number[]) =>
    g.length === 0
      ? t("group.grades.none")
      : g.length === 1
        ? fill(t("group.grades.only"), { a: g[0] })
        : fill(t("group.grades.range"), { a: g[0], b: g[g.length - 1] });

  const others = data.common_causes.slice(1, 4);

  return (
    <div>
      <PageHeader
        guide="hello"
        eyebrow={`${data.name ? `${data.name} · ` : ""}${fill(t("group.eyebrow2"), { d: WINDOW_DAYS, subject: subjectName(data.subjects, subject, lang) })}`}
        title={headline}
        actions={<Button onClick={download}>{t("group.download")}</Button>}
      />
      <SubjectTabs subjects={data.subjects} value={subject} onChange={(c) => { setData(null); setSubject(c); }} />

      <StatRow
        items={[
          { value: data.totals.schools, label: t("group.kpi.schools") },
          { value: data.totals.students, label: t("group.kpi.students") },
          {
            value: fill(t("evidence.of"), { a: data.totals.teachers_active.mau, n: data.totals.teachers_active.total }),
            label: fill(t("usage.kpi.teachers"), { q: data.totals.teachers_active.qau }),
          },
          { value: data.totals.unlocks, label: t("group.kpi.unlocks") },
        ]}
      />

      <Section className="mb-5" title={t("group.common.title")}>
        {top ? (
          <>
            <p className="text-ink">{fill(t("group.common.body2"), { root: label(top.root_cause), n: top.n_schools })}</p>
            {others.length > 0 && (
              <p className="mt-2 text-sm text-ink-muted">
                {t("group.common.others2")} <span className="text-ink">{others.map((c) => label(c.root_cause)).join(" · ")}</span>
              </p>
            )}
          </>
        ) : (
          <p className="text-ink">{t("group.common.empty")}</p>
        )}
      </Section>

      {data.schools.length === 0 ? (
        <EmptyState art="noStudents" title={t("sch.group.empty")} body={t("group.noschool")} />
      ) : (
        <>
          <Section label={t("group.kpi.schools")}>
            <DataTable min={860}>
              <thead>
                <tr>
                  <Th>{t("group.col.school")}</Th>
                  <Th>{t("group.col.curriculum")}</Th>
                  <Th>{t("group.col.grades")}</Th>
                  <Th>{t("group.col.classes")}</Th>
                  <Th>{t("group.col.teachers")}</Th>
                  <Th align="end">{t("group.col.unlocks")}</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {data.schools.map((sc) => (
                  <tr key={sc.school_id}>
                    <RowTh>{sc.name}</RowTh>
                    <Td>{sc.curriculum ? (lang === "ar" ? sc.curriculum.name_ar : sc.curriculum.name_en) : t("group.curriculum.atlas")}</Td>
                    <Td className="tabular-nums">{grades(sc.grades)}</Td>
                    <Td className="tabular-nums">{fill(t("group.classes.month"), { a: sc.classes_active, n: sc.classes_total })}</Td>
                    <Td className="tabular-nums">{fill(t("group.teachers.mq"), { m: sc.teachers.mau, q: sc.teachers.qau, n: sc.teachers.total })}</Td>
                    <Td align="end" className="tabular-nums">
                      {sc.unlocks_per_student != null ? sc.unlocks_per_student.toFixed(2) : <span className="text-ink-muted">{t("group.cell.nodata")}</span>}
                    </Td>
                    <Td align="end">
                      <Link href={`/admin/${sc.school_id}/report`} className={buttonClass("text", "whitespace-nowrap")}>{t("group.school.open")}</Link>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </Section>
          <Note className="mt-4">{t("group.common.note2")}</Note>
        </>
      )}
    </div>
  );
}
