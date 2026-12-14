"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, ErrorPanel, Loading, PageHeader, StatRow, StatusPill, buttonClass, type StatusTone } from "@/components/ui";
import { Banner, DataTable, Note, RowTh, Section, Td, Th } from "@/components/school/kit";
import { SupportRequests } from "@/components/SupportRequests";
import { formatDate } from "@/lib/format";
import { api, type SupportKind } from "@/lib/api";
import { fill } from "@/lib/i18n";
import { gradeLabel } from "@/lib/grade";
import type { ClassUsageStatus, ClassesUsage } from "@/lib/types";

// D2 · Classes et licences — maquette v3 « DirClasses » (écran 32). Usage seulement : sièges, statut d'installation par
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
  active_month: "navy",
  active_quarter: "navy",
  inactive: "neutral",
  teacher_invited: "navy",
  not_started: "neutral",
  no_measure: "neutral",
};

function Classes({ schoolId }: { schoolId: string }) {
  const { t, lang } = useLang();
  const me = useMe();
  const [data, setData] = useState<ClassesUsage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [askKind, setAskKind] = useState<SupportKind>("add_class");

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
  // H43 : la direction (et l'admin IT) demande à Atlas une classe, des places ou un contact.
  const canAsk = me?.roles.some((r) => r === "ped_admin" || r === "it_admin" || r === "super_admin");
  const ask = (k: SupportKind) => {
    setAskKind(k);
    requestAnimationFrame(() => document.getElementById("ask-atlas")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const school = me?.schools.find((x) => x.id === schoolId)?.name;
  const plan = (() => {
    // H29 : pas de « Pilot · Pilot » quand l'offre porte le même nom que l'étape
    const stage = stageKey ? t(stageKey) : null;
    const label = lic.plan_label ?? null;
    if (stage && label && label.toLowerCase().startsWith(stage.toLowerCase())) return label;
    return [stage, label].filter(Boolean).join(" · ") || "—";
  })();

  return (
    <div>
      <PageHeader guide="report"
        eyebrow={[school, t("usage.eyebrow")].filter(Boolean).join(" · ")}
        title={t("usage.title")}
        actions={(
          <>
            {canAsk && <Button variant="secondary" onClick={() => ask("add_class")}>{t("support.addclass")}</Button>}
            {me?.roles.includes("it_admin") && <Link href="/it/rosters" className={buttonClass("secondary")}>{t("usage.invite")}</Link>}
          </>
        )}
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
      {/* Dépassement de places (etats.md, 32) : bandeau ambre, rien n'est bloqué. */}
      {lic.over && (
        <Banner
          className="mb-5"
          action={canAsk ? <Button variant="text" onClick={() => ask("seats")}>{t("support.licence")}</Button> : undefined}
        >
          {fill(t("usage.seats.over"), { n: lic.over_by })}
        </Banner>
      )}

      {data.classes.length === 0 ? (
        <EmptyState className="mb-5" art="noStudents" title={t("sch.classes.empty.title")} body={t("sch.classes.empty.body")} />
      ) : (
        <Section className="mb-5" label={t("usage.classes")}>
          {/* retours test 4 : sur téléphone, une carte par classe (pas de défilement de côté) */}
          <ul className="sm:hidden">
            {data.classes.map((c) => (
              <li key={c.classroom_id} className="flex flex-col gap-1 border-t border-line py-3 first:border-0">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    {canOpenClass ? <Link href={`/teacher/${c.classroom_id}/week`} className="text-action hover:underline">{c.name}</Link> : c.name}
                  </span>
                  <StatusPill tone={STATUS_TONE[c.status]}>{t(`usage.status.${c.status}` as const)}</StatusPill>
                </span>
                <span className="text-sm text-ink-muted">
                  {[c.grade != null ? gradeLabel(t, c.grade) : null, fill(t("common.n_students"), { n: c.n_students }),
                    c.last_checkin_at ? formatDate(c.last_checkin_at, lang) : t("usage.none"), t(`usage.roster.${c.roster}` as const)].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
          </ul>
          <DataTable min={620} className="hidden sm:block">
            <thead>
              <tr>
                <Th>{t("usage.col.class")}</Th>
                <Th>{t("evidence.col.grade")}</Th>
                <Th align="end">{t("usage.col.students")}</Th>
                <Th>{t("usage.col.last")}</Th>
                <Th>{t("usage.col.roster")}</Th>
                <Th>{t("usage.col.status")}</Th>
              </tr>
            </thead>
            <tbody>
              {data.classes.map((c) => (
                <tr key={c.classroom_id}>
                  <RowTh>
                    {canOpenClass ? <Link href={`/teacher/${c.classroom_id}/week`} className="text-action hover:underline">{c.name}</Link> : c.name}
                  </RowTh>
                  <Td>{c.grade != null ? gradeLabel(t, c.grade) : "—"}</Td>
                  <Td align="end" className="tabular-nums">{c.n_students}</Td>
                  <Td className="tabular-nums">{c.last_checkin_at ? formatDate(c.last_checkin_at, lang) : <span className="text-ink-muted">{t("usage.none")}</span>}</Td>
                  <Td>{t(`usage.roster.${c.roster}` as const)}</Td>
                  <Td><StatusPill tone={STATUS_TONE[c.status]}>{t(`usage.status.${c.status}` as const)}</StatusPill></Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </Section>
      )}
      <Note className="mb-5">{t("usage.note")}</Note>

      <Section title={t("usage.licence")}>
        <dl className="mt-1 grid gap-x-6 gap-y-4 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-ink-muted">{t("usage.plan")}</dt>
            <dd className="font-semibold text-ink">{plan}</dd>
          </div>
          {lic.pilot_end && (
            <div>
              <dt className="text-sm text-ink-muted">{t("usage.pilot_end")}</dt>
              <dd className="font-semibold tabular-nums text-ink">{formatDate(lic.pilot_end, lang)}</dd>
            </div>
          )}
          <div>
            <dt className="text-sm text-ink-muted">{t("usage.curriculum")}</dt>
            <dd className="font-semibold text-ink">
              {lic.curriculum ? (lang === "ar" ? lic.curriculum.name_ar : lic.curriculum.name_en) : t("usage.curriculum.atlas")}
            </dd>
          </div>
        </dl>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line pt-3">
          {canAsk && <Button variant="secondary" size="sm" onClick={() => ask("seats")}>{t("support.licence")}</Button>}
          {canAsk && <Button variant="text" onClick={() => ask("contact")}>{t("support.contact")}</Button>}
          {canSeeEvidence && <Link href={`/admin/${schoolId}/report`} className={buttonClass("text")}>{t("usage.evidence2")}</Link>}
        </div>
      </Section>
      {canAsk && <SupportRequests schoolId={schoolId} kinds={["add_class", "seats", "contact"]} initialKind={askKind} />}
    </div>
  );
}
