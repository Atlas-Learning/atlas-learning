"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { SubjectTabs } from "@/components/SubjectTabs";
import { Button, EmptyState, ErrorPanel, Legend, Loading, PageHeader, SHOW_FIRST, ShowAll, StatusPill, Tabs, cx } from "@/components/ui";
import { api } from "@/lib/api";
import { fill } from "@/lib/i18n";
import { gradeLabel } from "@/lib/grade";
import type { DepartmentReview, DeptAction, DeptRootCause } from "@/lib/types";

// C1 · Revue de département — refonte G4 (maquette v2 « coordinateur-revue-de-departement »). Un niveau, un mois : causes racines communes × classes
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
          <EmptyState art="denied" title={t("department.title")} body={t("department.noscope")} />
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
  const { t, lang } = useLang();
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
        eyebrow={`${gradeLabel(t, grade)} · ${t("department.title")}`}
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
            className="min-h-[44px] rounded-xl border border-sand-200 bg-white px-3 text-[15px] font-semibold text-sand-800"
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

      <section className="mb-6 rounded-2xl bg-white p-6 ring-1 ring-sand-200">
        <h2 className="text-lg font-semibold text-sand-800">{t("department.review.title")}</h2>
        {data.classes.length === 0 ? (
          <p className="py-6 text-[15px] text-sand-500">{t("department.noclass")}</p>
        ) : data.root_causes.length === 0 ? (
          <p className="py-6 text-[15px] text-sand-500">{t("department.review.empty")}</p>
        ) : (
          <RootCauseTable data={data} rows={shown} />
        )}
        {(anyEstimated || data.root_causes.length > SHOW_FIRST) && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            {anyEstimated ? <Legend items={[{ kind: "hatch-amber", label: t("department.estimated.legend") }]} /> : <span />}
            {data.root_causes.length > SHOW_FIRST && (
              <ShowAll total={data.root_causes.length} expanded={showAll} onToggle={() => setShowAll((v) => !v)} />
            )}
          </div>
        )}
      </section>

      <section className="mb-6 rounded-2xl bg-white p-6 ring-1 ring-sand-200">
        <h2 className="text-lg font-semibold text-sand-800">{t("department.actions.title")}</h2>
        {data.actions.length === 0 ? (
          <p className="py-6 text-[15px] text-sand-500">{t("department.actions.empty")}</p>
        ) : (
          <ActionsTable actions={data.actions} />
        )}
        <p className="mt-4 text-sm text-sand-500">{t("department.actions.note")}</p>
      </section>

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
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-[15px]">
        <thead>
          <tr className="text-sm text-sand-500">
            <th className="py-2 pe-4 text-start font-semibold">{t("department.review.col.step")}</th>
            <th className="py-2 pe-4 text-start font-semibold">{t("department.review.col.blocks")}</th>
            {data.classes.map((c) => (
              <th key={c.classroom_id} className="px-2 py-2 text-center font-semibold">
                {/* le coordinateur peut ouvrir la classe (nom de classe, jamais d'enseignant) */}
                <Link href={`/teacher/${c.classroom_id}`} className="hover:text-brand-600 hover:underline">{c.name}</Link>
              </th>
            ))}
            <th className="py-2 ps-2 text-start font-semibold">{t("department.review.col.reading")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const self = r.blocked.competency_id === r.root_cause.competency_id;
            return (
              <tr key={r.root_cause.competency_id} className="border-t border-sand-200 align-top">
                {/* H37 : des colonnes assez larges pour que les noms de compétences ne tiennent pas sur 4 lignes */}
                <td className="min-w-[14rem] py-3 pe-4 font-semibold text-sand-800">{label(r.root_cause, lang)}</td>
                <td className="min-w-[12rem] py-3 pe-4 text-sand-500">{self ? t("department.review.self") : label(r.blocked, lang)}</td>
                {data.classes.map((c) => {
                  const n = r.counts[c.classroom_id] ?? 0;
                  return (
                    <td key={c.classroom_id} className="px-2 py-2.5 text-center">
                      {/* ambre = prochaine étape, hachuré si estimé ; jamais de rouge (invariants 3 et 9) */}
                      <span
                        className={cx(
                          "inline-block min-w-[2.25rem] rounded-lg px-2 py-1 font-semibold tabular-nums",
                          n === 0 ? "text-sand-500" : r.measured ? "bg-gold-50 text-gold-700" : "hatch-amber text-sand-800 ring-1 ring-inset ring-gold-400",
                        )}
                      >
                        {n}
                      </span>
                    </td>
                  );
                })}
                <td className="py-3 ps-2 text-sand-800">{reading(r, t)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function effectText(a: DeptAction, t: ReturnType<typeof useLang>["t"]) {
  if (a.effect.state === "measured") return fill(t("department.effect.measured"), { u: a.effect.unlocked, n: a.effect.rechecked });
  return t(`department.effect.${a.effect.state}` as const);
}

function ActionsTable({ actions }: { actions: DeptAction[] }) {
  const { t, lang } = useLang();
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-[15px]">
        <thead>
          <tr className="text-sm text-sand-500">
            <th className="py-2 pe-4 text-start font-semibold">{t("department.actions.col.lesson")}</th>
            <th className="py-2 pe-4 text-start font-semibold">{t("department.actions.col.class")}</th>
            <th className="py-2 pe-4 text-start font-semibold">{t("department.actions.col.taught")}</th>
            <th className="py-2 text-start font-semibold">{t("department.actions.col.effect")}</th>
          </tr>
        </thead>
        <tbody>
          {actions.map((a) => {
            const title = a.lesson ? (lang === "ar" && a.lesson.title_ar ? a.lesson.title_ar : a.lesson.title_en) : label(a.root_cause, lang);
            const good = a.effect.state === "measured" && a.effect.unlocked > 0;
            return (
              <tr key={a.action_id} className="border-t border-sand-200">
                <td className="py-3 pe-4 font-semibold text-sand-800" dir="auto">{title}</td>
                <td className="py-3 pe-4 text-sand-800">{a.classroom_name}</td>
                <td className="py-3 pe-4 tabular-nums text-sand-800">{dayLabel(a.done_at, lang)}</td>
                <td className={cx("py-3 tabular-nums", good ? "font-semibold text-teal-700" : "text-sand-500")}>{effectText(a, t)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function PreviousDecision({ data }: { data: DepartmentReview }) {
  const { t, lang } = useLang();
  const prev = data.previous_decision!;
  return (
    <section className="mb-6 rounded-2xl bg-white p-6 ring-1 ring-sand-200">
      <p className="text-sm text-sand-500">{t("department.previous.title")} · {monthLabel(prev.month, lang)}</p>
      <p className="mt-2 text-lg font-semibold text-sand-800" dir="auto">{prev.text}</p>
      {prev.effect && prev.root_cause ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-[15px] text-sand-800">
          <StatusPill tone={prev.effect.blocked_now < prev.effect.blocked_then ? "teal" : "neutral"} className="text-sm">
            <span className="tabular-nums" dir="ltr">{prev.effect.blocked_then} → {prev.effect.blocked_now}</span>
          </StatusPill>
          <span>{fill(t("department.previous.blocked2"), { month: monthLabel(prev.month, lang) })}</span>
          {prev.effect.rechecked > 0 && (
            <span className="font-semibold text-teal-700">· {fill(t("department.previous.unlocked"), { u: prev.effect.unlocked, n: prev.effect.rechecked })}</span>
          )}
        </div>
      ) : (
        <p className="mt-3 text-[15px] text-sand-500">{t("department.previous.noroot")}</p>
      )}
    </section>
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
    <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
      <h2 className="text-lg font-semibold text-sand-800">{t("department.decision.title")}</h2>
      {data.decisions.length > 0 && (
        <ul className="mt-4 space-y-2">
          {data.decisions.map((d) => (
            <li key={d.id} className="rounded-xl bg-teal-50 px-4 py-3 text-[15px] text-sand-800">
              <StatusPill tone="teal" className="me-2">{t("department.decision.recorded")}</StatusPill>
              <span dir="auto">{d.text}</span>
              {d.root_cause && <span className="ms-2 text-sm text-sand-500">· {label(d.root_cause, lang)}</span>}
            </li>
          ))}
        </ul>
      )}
      {readOnly ? (
        <p className="mt-4 text-sm text-sand-500">{t("department.decision.past")}</p>
      ) : (<>
      <label htmlFor="dept-decision" className="mt-5 block text-[15px] font-semibold text-sand-800">
        {fill(t("department.decision.prompt"), { grade: data.grade })}
      </label>
      <textarea
        id="dept-decision"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        dir="auto"
        placeholder={t("department.decision.placeholder")}
        className="mt-2 w-full rounded-xl border border-sand-300 bg-white px-4 py-3 text-[15px] text-sand-800 focus:border-brand-600 focus:outline-none"
      />
      <label htmlFor="dept-root" className="mt-5 block text-[15px] font-semibold text-sand-800">{t("department.decision.root2")}</label>
      <select
        id="dept-root"
        value={root}
        onChange={(e) => setRoot(e.target.value)}
        className="mt-2 min-h-[44px] w-full max-w-md rounded-xl border border-sand-300 bg-white px-3 text-[15px] text-sand-800"
      >
        <option value="">{t("department.decision.root.none")}</option>
        {data.root_causes.map((r) => (
          <option key={r.root_cause.competency_id} value={r.root_cause.competency_id}>{label(r.root_cause, lang)}</option>
        ))}
      </select>
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <Button onClick={save} disabled={busy || !text.trim()}>{t("department.decision.record")}</Button>
        <p className="text-sm text-sand-500">{t("department.decision.next")}</p>
      </div>
      </>)}
      {error && <p className="mt-3 text-[15px] text-gold-700" role="alert">{error}</p>}
    </section>
  );
}
