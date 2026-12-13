"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { ErrorPanel, Loading, PageHeader, StatRow, StatusPill, buttonClass, type StatusTone } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { api } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { ClassUsageStatus, ClassesUsage } from "@/lib/types";

// D2 · Classes et licences — refonte G4 (maquette v2 « direction-classes-et-licences »). Usage seulement : sièges, statut d'installation par
// classe, dernier check-in. Aucun résultat par classe (invariant 4) : les résultats sont dans
// « Preuves par niveau ». Les classes arrivent par le roster (IT) ; pas de création ici.
export default function ClassesPage({ params }: { params: { schoolId: string } }) {
  return (
    <AppShell>
      <Classes schoolId={params.schoolId} />
    </AppShell>
  );
}

const STATUS_TONE: Record<ClassUsageStatus, StatusTone> = {
  active_month: "teal",
  active_quarter: "navy",
  inactive: "neutral",
  teacher_invited: "navy",
  not_started: "neutral",
};

function Classes({ schoolId }: { schoolId: string }) {
  const { t, lang } = useLang();
  const me = useMe();
  const [data, setData] = useState<ClassesUsage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.classesUsage(schoolId).then(setData).catch((e) => setError(e.message));
  }, [schoolId]);

  if (error) return <ErrorPanel detail={error} />;
  if (!data) return <Loading label={t("common.loading")} />;

  const lic = data.licence;
  const STAGES = { demo: "usage.stage.demo", onboarding: "usage.stage.onboarding", pilot: "usage.stage.pilot", licensed: "usage.stage.licensed" } as const;
  const stageKey = lic.stage && lic.stage in STAGES ? STAGES[lic.stage as keyof typeof STAGES] : null;
  const canSeeEvidence = me?.roles.some((r) => r === "ped_admin" || r === "super_admin");
  // Q19 (tranché le 2026-12-12) : la direction ouvre le plan et les preuves d'une classe.
  const canOpenClass = canSeeEvidence;

  return (
    <div>
      <PageHeader
        eyebrow={t("usage.eyebrow")}
        title={t("usage.title")}
        actions={me?.roles.includes("it_admin") ? <Link href="/it/rosters" className={buttonClass("secondary")}>{t("usage.invite")}</Link> : undefined}
      />
      <StatRow
        items={[
          {
            value: lic.seats != null ? fill(t("evidence.of"), { a: lic.used, n: lic.seats }) : lic.used,
            label: lic.seats == null ? t("usage.seats.unlimited")
              : (lic.n_schools ?? 1) > 1 ? fill(t("usage.seats.group"), { org: lic.organization ?? "", k: lic.n_schools ?? 1, m: lic.school_used ?? 0 })
              : t("usage.seats.used"),
          },
          { value: fill(t("evidence.of"), { a: data.activity.teachers.mau, n: data.activity.teachers.total }), label: fill(t("usage.kpi.teachers"), { q: data.activity.teachers.qau }) },
          { value: fill(t("evidence.of"), { a: data.activity.students.mau, n: data.activity.students.total }), label: fill(t("usage.kpi.students"), { q: data.activity.students.qau }) },
        ]}
      />
      {lic.over && <p className="-mt-4 mb-6 text-[15px] font-semibold text-gold-700">{fill(t("usage.seats.over"), { n: lic.over_by })}</p>}

      <section className="mb-6 rounded-2xl bg-white p-6 ring-1 ring-sand-200">
        <h2 className="text-lg font-semibold text-sand-800">{t("usage.classes")}</h2>
        {data.classes.length === 0 ? (
          <p className="py-8 text-[15px] text-sand-500">{t("usage.empty")}</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-[15px]">
              <thead>
                <tr className="text-sm text-sand-500">
                  <th className="py-2 pe-4 text-start font-semibold">{t("usage.col.class")}</th>
                  <th className="py-2 pe-4 text-end font-semibold">{t("usage.col.students")}</th>
                  <th className="py-2 pe-4 text-start font-semibold">{t("usage.col.roster")}</th>
                  <th className="py-2 pe-4 text-start font-semibold">{t("usage.col.status")}</th>
                  <th className="py-2 text-start font-semibold">{t("usage.col.last")}</th>
                </tr>
              </thead>
              <tbody>
                {data.classes.map((c) => {
                  const name = `${c.grade != null ? `${t("usage.grade")} ${c.grade} · ` : ""}${c.name}`;
                  return (
                    <tr key={c.classroom_id} className="border-t border-sand-200">
                      <td className="py-3 pe-4 text-sand-800">
                        {canOpenClass ? <Link href={`/teacher/${c.classroom_id}/week`} className="text-brand-600 hover:underline">{name}</Link> : name}
                      </td>
                      <td className="py-3 pe-4 text-end tabular-nums text-sand-800">{c.n_students}</td>
                      <td className="py-3 pe-4 text-sand-800">{t(`usage.roster.${c.roster}` as const)}</td>
                      <td className="py-3 pe-4"><StatusPill tone={STATUS_TONE[c.status]}>{t(`usage.status.${c.status}` as const)}</StatusPill></td>
                      <td className="py-3 tabular-nums text-sand-800">{c.last_checkin_at ? formatDate(c.last_checkin_at, lang) : <span className="text-sand-500">{t("usage.none")}</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-4 text-sm text-sand-500">{t("usage.note")}</p>
      </section>

      <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
        <h2 className="text-lg font-semibold text-sand-800">{t("usage.licence")}</h2>
        <dl className="mt-4 grid gap-5 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-sand-500">{t("usage.plan")}</dt>
            <dd className="mt-1 text-[17px] font-semibold text-sand-800">
              {/* H29 : pas de « Pilot · Pilot » quand l'offre porte le même nom que l'étape */}
              {Array.from(new Set([stageKey ? t(stageKey) : null, lic.plan_label].filter(Boolean)
                .map((x) => String(x)))).filter((x, i, arr) => arr.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i)
                .join(" · ") || "—"}
            </dd>
          </div>
          {lic.pilot_end && (
            <div>
              <dt className="text-sm text-sand-500">{t("usage.pilot_end")}</dt>
              <dd className="mt-1 text-[17px] font-semibold tabular-nums text-sand-800">{formatDate(lic.pilot_end, lang)}</dd>
            </div>
          )}
          <div>
            <dt className="text-sm text-sand-500">{t("usage.curriculum")}</dt>
            <dd className="mt-1 text-[17px] font-semibold text-sand-800">
              {lic.curriculum ? (lang === "ar" ? lic.curriculum.name_ar : lic.curriculum.name_en) : t("usage.curriculum.atlas")}
            </dd>
          </div>
        </dl>
        {canSeeEvidence && (
          <Link href={`/admin/${schoolId}/report`} className="mt-6 inline-block text-[15px] font-semibold text-brand-600 hover:underline">
            {t("usage.evidence2")}
          </Link>
        )}
      </section>
    </div>
  );
}
