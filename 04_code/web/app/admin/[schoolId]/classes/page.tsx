"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Card, Chip, ErrorPanel, Loading, SectionTitle, cx } from "@/components/ui";
import { api } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { ClassUsageStatus, ClassesUsage } from "@/lib/types";

// D2 · Classes et licences (refonte D2). Usage seulement : sièges, statut d'installation par
// classe, dernier check-in. Aucun résultat par classe (invariant 4) : les résultats sont dans
// « Preuves par niveau ». Les classes arrivent par le roster (IT) ; pas de création ici.
export default function ClassesPage({ params }: { params: { schoolId: string } }) {
  return (
    <AppShell>
      <Classes schoolId={params.schoolId} />
    </AppShell>
  );
}

const STATUS_STYLE: Record<ClassUsageStatus, string> = {
  active_month: "bg-teal-50 text-teal-700 ring-teal-100",
  active_quarter: "bg-brand-50 text-brand-700 ring-brand-100",
  inactive: "bg-gold-50 text-gold-700 ring-gold-200",
  teacher_invited: "bg-brand-50 text-brand-700 ring-brand-100",
  not_started: "bg-sand-100 text-sand-600 ring-sand-200",
};

function day(iso: string | null, lang: "en" | "ar") {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString(lang === "ar" ? "ar-u-nu-latn" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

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

  const school = me?.schools.find((s) => s.id === schoolId);
  const lic = data.licence;
  const usedPct = lic.seats ? Math.min(100, Math.round((lic.used / lic.seats) * 100)) : 0;
  const STAGES = { demo: "usage.stage.demo", onboarding: "usage.stage.onboarding", pilot: "usage.stage.pilot", licensed: "usage.stage.licensed" } as const;
  const stageKey = lic.stage && lic.stage in STAGES ? STAGES[lic.stage as keyof typeof STAGES] : null;
  const canSeeEvidence = me?.roles.some((r) => r === "ped_admin" || r === "super_admin");
  // Q19 (tranché le 2026-12-12) : la direction ouvre le plan et les preuves d'une classe.
  const canOpenClass = canSeeEvidence;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-sand-500">
            {school ? `${school.name} · ` : ""}
            {t("usage.eyebrow")}
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-sand-800">{t("usage.title")}</h1>
        </div>
        {me?.roles.includes("it_admin") && (
          <Link
            href="/it"
            className="rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-700"
          >
            {t("usage.invite")}
          </Link>
        )}
      </header>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-5">
          <SectionTitle title={t("usage.licence")} />
          <p className="text-sm text-sand-500">{t("usage.seats")}</p>
          {lic.seats != null ? (
            <>
              <p className="num mt-1 text-3xl font-semibold text-brand-700">
                {lic.used}
                <span className="text-base font-normal text-sand-400"> / {lic.seats}</span>
              </p>
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-sand-100" data-ltr>
                <div
                  className={cx("bar-fill h-full rounded-full", lic.over ? "bg-gold-400" : "bg-brand-500")}
                  style={{ width: `${usedPct}%` }}
                />
              </div>
              {lic.over && <p className="mt-2 text-xs text-gold-700">{fill(t("usage.seats.over"), { n: lic.over_by })}</p>}
            </>
          ) : (
            <p className="mt-1 text-sm text-sand-600">
              <span className="num font-semibold text-brand-700">{lic.used}</span> · {t("usage.seats.unlimited")}
            </p>
          )}
          <dl className="mt-5 space-y-2 text-sm">
            {(lic.plan_label || stageKey) && (
              <div className="flex justify-between gap-3">
                <dt className="text-sand-500">{t("usage.plan")}</dt>
                <dd className="text-end text-sand-800">
                  {stageKey && <Chip className="me-1 bg-sand-50 text-sand-700 ring-sand-200">{t(stageKey)}</Chip>}
                  {lic.plan_label}
                </dd>
              </div>
            )}
            {lic.pilot_end && (
              <div className="flex justify-between gap-3">
                <dt className="text-sand-500">{t("usage.pilot_end")}</dt>
                <dd className="tabular-nums text-sand-800">{day(lic.pilot_end, lang)}</dd>
              </div>
            )}
            <div className="flex justify-between gap-3">
              <dt className="text-sand-500">{t("usage.curriculum")}</dt>
              <dd className="text-end text-sand-800">
                {lic.curriculum ? (lang === "ar" ? lic.curriculum.name_ar : lic.curriculum.name_en) : t("usage.curriculum.atlas")}
              </dd>
            </div>
          </dl>
          {canSeeEvidence && (
            <Link href={`/admin/${schoolId}/report`} className="mt-4 inline-block text-sm font-medium text-brand-700 hover:underline">
              {t("usage.evidence")} <span className="rtl-flip inline-block" aria-hidden>→</span>
            </Link>
          )}
        </Card>

        <Card className="p-5 lg:col-span-2">
          {data.classes.length === 0 ? (
            <p className="py-10 text-center text-sm text-sand-400">{t("usage.empty")}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-sand-100 text-xs text-sand-500">
                    <th className="px-2 py-2 text-start font-semibold">{t("usage.col.class")}</th>
                    <th className="px-2 py-2 text-center font-semibold">{t("usage.col.students")}</th>
                    <th className="px-2 py-2 text-start font-semibold">{t("usage.col.roster")}</th>
                    <th className="px-2 py-2 text-start font-semibold">{t("usage.col.status")}</th>
                    <th className="px-2 py-2 text-start font-semibold">{t("usage.col.last")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.classes.map((c) => (
                    <tr key={c.classroom_id} className="border-b border-sand-100">
                      <td className="px-2 py-3 font-medium text-sand-800">
                        {c.grade != null && <span className="tabular-nums me-1.5 text-xs text-sand-400">{t("usage.grade")} {c.grade}</span>}
                        {canOpenClass ? (
                          <Link href={`/teacher/${c.classroom_id}/week`} className="text-brand-700 hover:underline">
                            {c.name}
                          </Link>
                        ) : (
                          c.name
                        )}
                      </td>
                      <td className="num px-2 py-3 text-center text-sand-600">{c.n_students}</td>
                      <td className="px-2 py-3 text-sand-600">{t(`usage.roster.${c.roster}` as const)}</td>
                      <td className="px-2 py-3">
                        <Chip className={STATUS_STYLE[c.status]}>
                          {t(`usage.status.${c.status}` as const)}
                        </Chip>
                      </td>
                      <td className="tabular-nums px-2 py-3 text-sand-500">{day(c.last_checkin_at, lang) ?? t("usage.none")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="tabular-nums mt-4 space-y-1 text-sm text-sand-600">
            <p>{fill(t("usage.active.teachers"), { m: data.activity.teachers.mau, q: data.activity.teachers.qau, n: data.activity.teachers.total })}</p>
            <p>{fill(t("usage.active.students"), { m: data.activity.students.mau, q: data.activity.students.qau, n: data.activity.students.total })}</p>
          </div>
          <p className="mt-3 text-xs text-sand-500">{t("usage.note")}</p>
        </Card>
      </div>
    </div>
  );
}
