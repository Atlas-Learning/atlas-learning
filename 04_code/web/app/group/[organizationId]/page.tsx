"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, Card, Chip, EmptyState, ErrorPanel, Loading, SectionTitle, cx } from "@/components/ui";
import { api } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { OrganizationOverview } from "@/lib/types";

// G1 · Vue multi-écoles (refonte D3). Par école : curriculum, niveaux, classes actives,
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

  useEffect(() => {
    api.organizationOverview(organizationId, WINDOW_DAYS).then(setData).catch((e) => setError(e.message));
  }, [organizationId]);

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

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-sand-500">
            {data.name ? `${data.name} · ` : ""}
            {fill(t("group.eyebrow"), { n: data.totals.schools, d: WINDOW_DAYS })}
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-sand-800">{headline}</h1>
          <p className="mt-1 text-sm text-sand-500">{t("group.subtitle")}</p>
        </div>
        <Button variant="outline" onClick={download}>
          {t("group.download")}
        </Button>
      </header>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi value={data.totals.schools} label={t("group.kpi.schools")} />
        <Kpi value={data.totals.students} label={t("group.kpi.students")} />
        <Kpi value={`${data.totals.teachers_active.mau} / ${data.totals.teachers_active.total}`} label={t("group.kpi.teachers")} />
        <Kpi value={data.totals.unlocks} label={t("group.kpi.unlocks")} />
      </div>

      {data.schools.length === 0 ? (
        <EmptyState title={t("group.title")} body={t("group.noschool")} />
      ) : (
        <Card className="p-5">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-sand-100 text-xs text-sand-500">
                  <th className="px-2 py-2 text-start font-semibold">{t("group.col.school")}</th>
                  <th className="px-2 py-2 text-start font-semibold">{t("group.col.curriculum")}</th>
                  <th className="px-2 py-2 text-start font-semibold">{t("group.col.grades")}</th>
                  <th className="px-2 py-2 text-start font-semibold">{t("group.col.classes")}</th>
                  <th className="px-2 py-2 text-start font-semibold">{t("group.col.teachers")}</th>
                  <th className="px-2 py-2 text-start font-semibold">{t("group.col.unlocks")}</th>
                  {top && <th className="px-2 py-2 text-start font-semibold">{label(top.root_cause)}</th>}
                  <th className="px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {data.schools.map((sc) => {
                  const hasData = sc.unlocks_per_student != null;
                  const shares = top?.school_ids.includes(sc.school_id);
                  return (
                    <tr key={sc.school_id} className="border-b border-sand-100">
                      <td className="px-2 py-3 font-medium text-sand-800">{sc.name}</td>
                      <td className="px-2 py-3 text-sand-600">
                        {sc.curriculum ? (lang === "ar" ? sc.curriculum.name_ar : sc.curriculum.name_en) : t("group.curriculum.atlas")}
                      </td>
                      <td className="tabular-nums px-2 py-3 text-sand-600">{grades(sc.grades)}</td>
                      <td className="tabular-nums px-2 py-3 text-sand-600">
                        {fill(t("evidence.of"), { a: sc.classes_active, n: sc.classes_total })}
                      </td>
                      <td className="num px-2 py-3 text-sand-600">
                        {sc.teachers.mau} · {sc.teachers.qau}
                        <span className="text-sand-400"> / {sc.teachers.total}</span>
                      </td>
                      <td className="num px-2 py-3">
                        {hasData ? (
                          <span className="font-semibold text-teal-700">{sc.unlocks_per_student!.toFixed(2)}</span>
                        ) : (
                          <span className="text-sand-400">{t("group.cell.nodata")}</span>
                        )}
                      </td>
                      {top && (
                        <td className="px-2 py-3">
                          {shares ? (
                            <Chip className="border-gold-300 bg-gold-50 text-gold-700 ring-gold-200">{t("group.cell.common")}</Chip>
                          ) : (
                            <span className="text-sand-400">{sc.root_causes.length ? t("group.cell.absent") : t("group.cell.nodata")}</span>
                          )}
                        </td>
                      )}
                      <td className="px-2 py-3 text-end">
                        <Link
                          href={`/admin/${sc.school_id}/report`}
                          className="rounded-lg bg-brand-50 px-3 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-100"
                        >
                          {t("group.school.open")}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <SectionTitle title={t("group.common.title")} />
          {top ? (
            <>
              <p className="text-sm leading-relaxed text-sand-700">
                {fill(t("group.common.body"), {
                  root: label(top.root_cause),
                  n: top.n_schools,
                  curricula: top.n_curricula > 1 ? fill(t("group.common.curricula"), { c: top.n_curricula }) : "",
                })}
              </p>
              {data.common_causes.length > 1 && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-sand-500">
                  {t("group.common.others")} :
                  {data.common_causes.slice(1, 4).map((c) => (
                    <span key={c.root_cause.competency_id} className="tabular-nums rounded-md bg-sand-50 px-2 py-1 text-sand-700 ring-1 ring-sand-200">
                      {label(c.root_cause)} · {c.n_schools}
                    </span>
                  ))}
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-sand-500">{t("group.common.empty")}</p>
          )}
          <p className={cx("mt-3 text-xs text-sand-500")}>{t("group.common.note")}</p>
        </Card>
        <Card className="bg-sand-25 p-5">
          <SectionTitle title={t("group.settings.title")} />
          <p className="text-sm text-sand-600">{t("group.settings.body")}</p>
        </Card>
      </div>
    </div>
  );
}

function Kpi({ value, label }: { value: number | string; label: string }) {
  return (
    <Card className="p-4">
      <p className="num text-2xl font-semibold text-brand-700">{value}</p>
      <p className="mt-0.5 text-xs text-sand-500">{label}</p>
    </Card>
  );
}
