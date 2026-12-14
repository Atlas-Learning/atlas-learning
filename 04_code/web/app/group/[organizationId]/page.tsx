"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { SubjectTabs, subjectName } from "@/components/SubjectTabs";
import { Button, EmptyState, ErrorPanel, Loading, PageHeader, StatRow } from "@/components/ui";
import { api } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { OrganizationOverview } from "@/lib/types";

// G1 · Vue multi-écoles — refonte G4 (maquette v2 « groupe-scolaire-vue-groupe »). Par école : curriculum, niveaux, classes actives,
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
        eyebrow={`${data.name ? `${data.name} · ` : ""}${fill(t("group.eyebrow2"), { d: WINDOW_DAYS, subject: subjectName(data.subjects, subject, lang) })}`}
        title={headline}
        actions={<Button onClick={download}>{t("group.download")}</Button>}
      />
      <SubjectTabs subjects={data.subjects} value={subject} onChange={(c) => { setData(null); setSubject(c); }} />

      <section className="mb-6 rounded-2xl bg-white p-6 ring-1 ring-sand-200">
        <p className="text-sm text-sand-500">{t("group.common.title")}</p>
        {top ? (
          <>
            <p className="mt-2 text-lg font-semibold leading-snug text-sand-800">
              {fill(t("group.common.body2"), { root: label(top.root_cause), n: top.n_schools })}
            </p>
            {others.length > 0 && (
              <p className="mt-3 text-[15px] text-sand-800">
                <span className="text-sand-500">{t("group.common.others2")} </span>
                {others.map((c) => label(c.root_cause)).join(" · ")}
              </p>
            )}
          </>
        ) : (
          <p className="mt-2 text-[15px] text-sand-800">{t("group.common.empty")}</p>
        )}
      </section>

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

      {data.schools.length === 0 ? (
        <EmptyState art="noResults" title={t("group.title")} body={t("group.noschool")} />
      ) : (
        <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
          <h2 className="text-lg font-semibold text-sand-800">{t("group.kpi.schools")}</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-[15px]">
              <thead>
                <tr className="text-sm text-sand-500">
                  <th className="py-2 pe-4 text-start font-semibold">{t("group.col.school")}</th>
                  <th className="py-2 pe-4 text-start font-semibold">{t("group.col.curriculum")}</th>
                  <th className="py-2 pe-4 text-start font-semibold">{t("group.col.grades")}</th>
                  <th className="py-2 pe-4 text-start font-semibold">{t("group.col.classes")}</th>
                  <th className="py-2 pe-4 text-start font-semibold">{t("group.col.teachers")}</th>
                  <th className="py-2 pe-4 text-end font-semibold">{t("group.col.unlocks")}</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {data.schools.map((sc) => (
                  <tr key={sc.school_id} className="border-t border-sand-200 align-top">
                    <td className="py-3 pe-4 font-semibold text-sand-800">{sc.name}</td>
                    <td className="py-3 pe-4 text-sand-800">
                      {sc.curriculum ? (lang === "ar" ? sc.curriculum.name_ar : sc.curriculum.name_en) : t("group.curriculum.atlas")}
                    </td>
                    <td className="py-3 pe-4 tabular-nums text-sand-800">{grades(sc.grades)}</td>
                    <td className="py-3 pe-4 tabular-nums text-sand-800">{fill(t("group.classes.month"), { a: sc.classes_active, n: sc.classes_total })}</td>
                    <td className="py-3 pe-4 tabular-nums text-sand-800">{fill(t("group.teachers.mq"), { m: sc.teachers.mau, q: sc.teachers.qau, n: sc.teachers.total })}</td>
                    <td className="py-3 pe-4 text-end tabular-nums text-sand-800">
                      {sc.unlocks_per_student != null ? sc.unlocks_per_student.toFixed(2) : <span className="text-sand-500">{t("group.cell.nodata")}</span>}
                    </td>
                    <td className="py-3 text-end">
                      <Link href={`/admin/${sc.school_id}/report`} className="whitespace-nowrap font-semibold text-brand-600 hover:underline">
                        {t("group.school.open")}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-sm text-sand-500">{t("group.common.note2")}</p>
        </section>
      )}
    </div>
  );
}
