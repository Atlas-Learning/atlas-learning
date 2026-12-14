"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { SubjectTabs } from "@/components/SubjectTabs";
import { Button, EmptyState, ErrorPanel, Loading, PageHeader, SHOW_FIRST, ShowAll, StatusPill, Tabs, cx } from "@/components/ui";
import { ActionError, DataTable, EstimatedNote, FIELD, Note, RowTh, Section, Td, Th } from "@/components/school/kit";
import { api } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { DictKey } from "@/lib/i18n";
import { gradeLabel } from "@/lib/grade";
import type { DepartmentReview, DeptAction, DeptRootCause } from "@/lib/types";

// C1 · Revue de département — maquette v3 « DepRevue » (écran 35). Un niveau, un mois : causes racines communes × classes
// (effectifs, jamais de nom), actions menées et effet mesuré par leçon et classe (jamais
// d'enseignant, invariant 4), décision du mois ; la revue s'ouvre sur l'effet de la décision
// précédente. Action principale : consigner la décision.
export default function DepartmentPage({ params }: { params: { schoolId: string } }) {
  return (
    <AppShell>
      <Suspense>
        <DepartmentView schoolId={params.schoolId} />
      </Suspense>
    </AppShell>
  );
}

function monthLabel(key: string, lang: "en" | "ar") {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(lang === "ar" ? "ar-u-nu-latn" : "en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function dayLabel(iso: string, lang: "en" | "ar") {
  return new Date(iso).toLocaleDateString(lang === "ar" ? "ar-u-nu-latn" : "en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

function DepartmentView({ schoolId }: { schoolId: string }) {
  const { t } = useLang();
  const me = useMe();
  const router = useRouter();
  const search = useSearchParams();

  const grades = useMemo(
    () =>
      (me?.department_scopes ?? [])
        .filter((d) => d.school_id === schoolId)
        .map((d) => d.grade)
        .sort((a, b) => a - b),
    [me, schoolId],
  );
  const requested = Number(search.get("grade"));
  const grade = grades.includes(requested) ? requested : grades[0] ?? null;
  const month = search.get("month") ?? undefined;
  const school = me?.schools.find((s) => s.id === schoolId);

  const go = (g: number, m?: string) =>
    router.replace(`/department/${schoolId}?grade=${g}${m ? `&month=${m}` : ""}`);

  return (
    <div>
      {grades.length === 0 || grade == null ? (
        <>
          <Header title={t("department.title")} school={school?.name} subtitle={t("department.subtitle")} />
          <EmptyState art="denied" title={t("sch.dept.noscope")} body={t("department.noscope")} />
        </>
      ) : (
        <Review schoolId={schoolId} schoolName={school?.name} grade={grade} month={month} grades={grades} onGo={go} />
      )}
    </div>
  );
}

function Header({ title, school, subtitle }: { title: string; school?: string; subtitle: string }) {
  return <PageHeader eyebrow={school} title={title} subtitle={subtitle} />;
}

function Review({
  schoolId,
  schoolName,
  grade,
  month,
  grades,
  onGo,
}: {
  schoolId: string;
  schoolName?: string;
  grade: number;
  month?: string;
  grades: number[];
  onGo: (g: number, m?: string) => void;
}) {
  const { t: tt, lang } = useLang();
  // retours test 4 : sur un mois passé, « this month » devient « in November »
  const isPast = !!month && month < new Date().toISOString().slice(0, 7);
  const t = (k: DictKey) => {
    const v = tt(k);
    if (!isPast || !month) return v;
    const ml = monthLabel(month, lang);
    // retours test 5 : formes précises d'abord (« in in November 2026's », « Decision for this month »)
    return v.replace(/in this month's/g, `in the ${ml}`).replace(/this month's/g, `the ${ml}`)
      .replace(/(for|in) this month/g, `$1 ${ml}`).replace(/this month/g, `in ${ml}`)
      .replace(/قرار هذا الشهر/g, `قرار ${ml}`).replace(/لهذا الشهر/g, `لـ${ml}`).replace(/(في )?هذا الشهر/g, `في ${ml}`);
  };
  const [data, setData] = useState<DepartmentReview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [subject, setSubject] = useState("MATH");

  const load = useCallback(() => {
    setError(null);
    api.departmentReview(schoolId, grade, month, subject).then(setData).catch((e) => setError(e.message));
  }, [schoolId, grade, month, subject]);
  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  if (error) return <ErrorPanel detail={error} />;
  if (!data) return <Loading label={t("common.loading")} />;

  const top = data.root_causes[0];
  // H6 : un titre factuel (compétence et nombre d'élèves), plus « la plupart des élèves »
  const topSkill = top ? (lang === "ar" ? top.root_cause.label_ar : top.root_cause.label_en) : "";
  const headline = !top
    ? t("department.headline.none")
    : top.pattern === "all_classes"
      ? fill(t("department.headline.common"), { skill: topSkill })
      : fill(t("department.headline.top"), { skill: topSkill, n: top.total });

  const shown = showAll ? data.root_causes : data.root_causes.slice(0, SHOW_FIRST);
  const anyEstimated = data.root_causes.some((r) => !r.measured);

  return (
    <>
      <PageHeader
        guide="plan"
        eyebrow={[schoolName, t("department.title"), gradeLabel(t, grade)].filter(Boolean).join(" · ")}
        title={headline}
        subtitle={fill(t("department.summary"), {
          classes: data.classes.length,
          students: data.n_students,
          measured: data.skills.measured,
          total: data.skills.total,
          grade,
        })}
        actions={
          <select
            aria-label={t("department.month")}
            value={data.month}
            onChange={(e) => onGo(grade, e.target.value)}
            className={cx(FIELD, "!w-auto font-semibold")}
          >
            {data.months.map((m) => (
              <option key={m} value={m}>{monthLabel(m, lang)}</option>
            ))}
          </select>
        }
      />
      <SubjectTabs subjects={data.subjects} value={subject} onChange={setSubject} />
      {grades.length > 1 && (
        <Tabs
          tabs={grades.map((g) => ({ key: String(g), label: gradeLabel(t, g) }))}
          active={String(grade)}
          onChange={(g) => onGo(Number(g))}
        />
      )}

      {data.previous_decision && <PreviousDecision data={data} />}

      <Section className="mb-5" title={t("department.review.title")}>
        <p className="-mt-1 mb-3 text-sm text-ink-muted">{t("department.review.note")}</p>
        {data.classes.length === 0 ? (
          <Note className="py-3">{t("department.noclass")}</Note>
        ) : data.root_causes.length === 0 ? (
          <Note className="py-3">{t("department.review.empty")}</Note>
        ) : (
          <RootCauseTable data={data} rows={shown} />
        )}
        {data.root_causes.length > SHOW_FIRST && (
          <ShowAll className="mt-1" total={data.root_causes.length} expanded={showAll} onToggle={() => setShowAll((v) => !v)} />
        )}
      </Section>
      {anyEstimated && <EstimatedNote className="-mt-2 mb-5">{t("department.estimated.legend")}</EstimatedNote>}

      <Section className="mb-5" title={t("department.actions.title")}>
        {data.actions.length === 0 ? (
          <Note className="py-3">{t("department.actions.empty")}</Note>
        ) : (
          <ActionsTable actions={data.actions} />
        )}
        <Note className="mt-2">{t("department.actions.note")}</Note>
      </Section>

      <DecisionCard data={data} schoolId={schoolId} onSaved={load} />
    </>
  );
}

function label(c: { label_en: string; label_ar: string }, lang: "en" | "ar") {
  return lang === "ar" ? c.label_ar : c.label_en;
}

function reading(r: DeptRootCause, t: (k: Parameters<ReturnType<typeof useLang>["t"]>[0]) => string) {
  if (r.earlier_grade != null) return fill(t("department.pattern.earlier"), { grade: r.earlier_grade });
  if (r.pattern === "concentrated") return fill(t("department.pattern.concentrated"), { class: r.concentrated_in ?? "" });
  return t(`department.pattern.${r.pattern}` as const);
}

function RootCauseTable({ data, rows }: { data: DepartmentReview; rows: DeptRootCause[] }) {
  const { t, lang } = useLang();
  return (
    <DataTable min={640 + data.classes.length * 72}>
      <thead>
        <tr>
          <Th>{t("department.review.col.step")}</Th>
          <Th>{t("department.review.col.blocks")}</Th>
          {data.classes.map((c) => (
            <Th key={c.classroom_id} align="center">
              {/* le coordinateur peut ouvrir la classe (nom de classe, jamais d'enseignant) */}
              <Link href={`/teacher/${c.classroom_id}`} className="font-semibold text-action hover:underline">{c.name}</Link>
            </Th>
          ))}
          <Th>{t("department.review.col.reading")}</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const self = r.blocked.competency_id === r.root_cause.competency_id;
          return (
            <tr key={r.root_cause.competency_id}>
              {/* H37 : des colonnes assez larges pour que les noms de compétences ne tiennent pas sur 4 lignes */}
              <RowTh className="min-w-[14rem]">{label(r.root_cause, lang)}</RowTh>
              <Td className="min-w-[12rem] text-ink-muted">{self ? t("department.review.self") : label(r.blocked, lang)}</Td>
              {data.classes.map((c) => {
                const n = r.counts[c.classroom_id] ?? 0;
                return (
                  <Td key={c.classroom_id} align="center">
                    {/* ambre = prochaine étape, hachuré si estimé ; jamais de rouge (invariants 3 et 9) */}
                    <span
                      className={cx(
                        "inline-block min-w-[2.5rem] rounded-lg p-1 font-semibold tabular-nums",
                        n === 0 ? "font-normal text-ink-muted" : r.measured ? "bg-progress-tint text-ink" : "hatch-amber text-ink",
                      )}
                    >
                      {/* le chiffre reste lisible sur la hachure : un fond clair sous le nombre */}
                      <span className={cx("block rounded-md px-1", n > 0 && !r.measured && "bg-surface/85")}>{n}</span>
                    </span>
                  </Td>
                );
              })}
              <Td className="min-w-[12rem]">{reading(r, t)}</Td>
            </tr>
          );
        })}
      </tbody>
    </DataTable>
  );
}

function effectText(a: DeptAction, t: ReturnType<typeof useLang>["t"]) {
  if (a.effect.state === "measured") return fill(t("department.effect.measured"), { u: a.effect.unlocked, n: a.effect.rechecked });
  return t(`department.effect.${a.effect.state}` as const);
}

function ActionsTable({ actions }: { actions: DeptAction[] }) {
  const { t, lang } = useLang();
  return (
    <DataTable min={600}>
      <thead>
        <tr>
          <Th>{t("department.actions.col.lesson")}</Th>
          <Th>{t("department.actions.col.class")}</Th>
          <Th>{t("department.actions.col.taught")}</Th>
          <Th>{t("department.actions.col.effect")}</Th>
        </tr>
      </thead>
      <tbody>
        {actions.map((a) => {
          const title = a.lesson ? (lang === "ar" && a.lesson.title_ar ? a.lesson.title_ar : a.lesson.title_en) : label(a.root_cause, lang);
          const good = a.effect.state === "measured" && a.effect.unlocked > 0;
          return (
            <tr key={a.action_id}>
              <RowTh><span dir="auto">{title}</span></RowTh>
              <Td>{a.classroom_name}</Td>
              <Td className="whitespace-nowrap tabular-nums">{dayLabel(a.done_at, lang)}</Td>
              <Td>
                <StatusPill tone={good ? "teal" : a.effect.state === "recheck_scheduled" ? "amber" : "neutral"}>
                  <span className="tabular-nums">{effectText(a, t)}</span>
                </StatusPill>
              </Td>
            </tr>
          );
        })}
      </tbody>
    </DataTable>
  );
}

function PreviousDecision({ data }: { data: DepartmentReview }) {
  const { t, lang } = useLang();
  const prev = data.previous_decision!;
  return (
    <Section className="mb-5" title={t("department.previous.title")} sub={monthLabel(prev.month, lang)}>
      <p className="text-ink" dir="auto">{prev.text}</p>
      {prev.effect && prev.root_cause ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink-muted">
          <StatusPill tone={prev.effect.blocked_now < prev.effect.blocked_then ? "teal" : "neutral"}>
            <span className="tabular-nums" dir="ltr">{prev.effect.blocked_then} → {prev.effect.blocked_now}</span>
          </StatusPill>
          <span>{fill(t("department.previous.blocked2"), { month: monthLabel(prev.month, lang) })}</span>
          {prev.effect.rechecked > 0 && (
            <span className="font-semibold text-ink">{fill(t("department.previous.unlocked"), { u: prev.effect.unlocked, n: prev.effect.rechecked })}</span>
          )}
        </div>
      ) : (
        <Note className="mt-1">{t("department.previous.noroot")}</Note>
      )}
    </Section>
  );
}

function DecisionCard({ data, schoolId, onSaved }: { data: DepartmentReview; schoolId: string; onSaved: () => void }) {
  const { t, lang } = useLang();
  const [text, setText] = useState("");
  // H37 (retours test 2026-12) : pas de compétence pré-choisie — « None » par défaut
  const [root, setRoot] = useState<string>("");
  // H37 : un mois passé avec une décision enregistrée est en lecture seule
  const nowKey = new Date().toISOString().slice(0, 7);
  const readOnly = data.month < nowKey && data.decisions.length > 0;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api.recordDecision(schoolId, {
        grade: data.grade,
        month: data.month,
        text,
        root_cause_competency_id: root || null,
        subject: data.subject,
      });
      setText("");
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title={t("department.decision.title")}>
      {data.decisions.length > 0 && (
        <ul className="mb-2">
          {data.decisions.map((d, i) => (
            <li key={d.id} className={cx("flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 text-ink", i > 0 && "border-t border-line")}>
              <StatusPill tone="teal">{t("department.decision.recorded")}{d.created_at ? ` · ${dayLabel(d.created_at, lang)}` : ""}</StatusPill>
              <span className="min-w-0 flex-[1_1_240px]">
                <span dir="auto">{d.text}</span>
                {d.root_cause && <span className="block text-sm text-ink-muted">{label(d.root_cause, lang)}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {readOnly ? (
        <Note className="pb-1">{t("department.decision.past")}</Note>
      ) : (
        <div className="flex flex-col gap-4 pb-1.5">
          <label htmlFor="dept-decision" className="flex flex-col gap-1.5 font-semibold text-ink">
            {fill(t("department.decision.prompt"), { grade: data.grade })}
            <textarea
              id="dept-decision"
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              dir="auto"
              placeholder={t("department.decision.placeholder")}
              className={cx(FIELD, "py-3 font-normal")}
            />
          </label>
          <label htmlFor="dept-root" className="flex flex-col gap-1.5 font-semibold text-ink">
            {t("department.decision.root2")}
            <select id="dept-root" value={root} onChange={(e) => setRoot(e.target.value)} className={cx(FIELD, "max-w-md font-normal")}>
              <option value="">{t("department.decision.root.none")}</option>
              {data.root_causes.map((r) => (
                <option key={r.root_cause.competency_id} value={r.root_cause.competency_id}>{label(r.root_cause, lang)}</option>
              ))}
            </select>
          </label>
          {error && <ActionError>{error}</ActionError>}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <Button onClick={save} disabled={busy || !text.trim()}>{t("department.decision.record")}</Button>
            <Note>{t("department.decision.next")}</Note>
          </div>
        </div>
      )}
      {readOnly && error && <ActionError>{error}</ActionError>}
    </Section>
  );
}
