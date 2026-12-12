"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, Card, Chip, EmptyState, ErrorPanel, Loading, SectionTitle, cx } from "@/components/ui";
import { api } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { DepartmentReview, DeptAction, DeptRootCause } from "@/lib/types";

// C1 · Revue de département (refonte D1). Un niveau, un mois : causes racines communes × classes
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
    <div className="space-y-6">
      {grades.length === 0 || grade == null ? (
        <>
          <Header title={t("department.title")} school={school?.name} subtitle={t("department.subtitle")} />
          <EmptyState title={t("department.title")} body={t("department.noscope")} />
        </>
      ) : (
        <Review schoolId={schoolId} schoolName={school?.name} grade={grade} month={month} grades={grades} onGo={go} />
      )}
    </div>
  );
}

function Header({ title, school, subtitle }: { title: string; school?: string; subtitle: string }) {
  return (
    <header>
      <h1 className="text-2xl font-semibold text-sand-800">
        {title}
        {school ? <span className="text-sand-400"> · {school}</span> : null}
      </h1>
      <p className="mt-1 text-sm text-sand-500">{subtitle}</p>
    </header>
  );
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

  const load = useCallback(() => {
    setError(null);
    api.departmentReview(schoolId, grade, month).then(setData).catch((e) => setError(e.message));
  }, [schoolId, grade, month]);
  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  if (error) return <ErrorPanel detail={error} />;
  if (!data) return <Loading label={t("common.loading")} />;

  const top = data.root_causes[0];
  const headline = !top
    ? t("department.headline.none")
    : top.pattern === "all_classes"
      ? t("department.headline.common")
      : t("department.headline.top");

  return (
    <>
      <header className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-sand-500">
          {t("department.grade")} {grade} · {t("department.title")} · {monthLabel(data.month, lang)}
          {schoolName ? ` · ${schoolName}` : ""}
        </p>
        <h1 className="text-2xl font-semibold text-sand-800">{headline}</h1>
        <p className="tabular-nums text-sm text-sand-500">
          {fill(t("department.summary"), {
            classes: data.classes.length,
            students: data.n_students,
            measured: data.skills.measured,
            total: data.skills.total,
            grade,
          })}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {grades.length > 1 &&
            grades.map((g) => (
              <button
                key={g}
                onClick={() => onGo(g)}
                aria-pressed={g === grade}
                className={cx(
                  "tabular-nums rounded-lg px-3 py-1.5 text-sm font-medium ring-1",
                  g === grade ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-sand-600 ring-sand-300 hover:bg-sand-50",
                )}
              >
                {t("department.grade")} {g}
              </button>
            ))}
          <label className="ms-auto flex items-center gap-2 text-sm text-sand-500">
            {t("department.month")}
            <select
              value={data.month}
              onChange={(e) => onGo(grade, e.target.value)}
              className="rounded-lg border border-sand-300 bg-white px-2 py-1.5 text-sm text-sand-700"
            >
              {data.months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m, lang)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>

      {data.previous_decision && <PreviousDecision data={data} />}

      <Card className="p-5">
        <SectionTitle title={t("department.review.title")} />
        {data.classes.length === 0 ? (
          <p className="py-6 text-center text-sm text-sand-400">{t("department.noclass")}</p>
        ) : data.root_causes.length === 0 ? (
          <p className="py-6 text-center text-sm text-sand-400">{t("department.review.empty")}</p>
        ) : (
          <RootCauseTable data={data} />
        )}
      </Card>

      <Card className="p-5">
        <SectionTitle title={t("department.actions.title")} />
        {data.actions.length === 0 ? (
          <p className="py-6 text-center text-sm text-sand-400">{t("department.actions.empty")}</p>
        ) : (
          <ActionsTable actions={data.actions} />
        )}
        <p className="mt-3 text-xs text-sand-500">{t("department.actions.note")}</p>
      </Card>

      <DecisionCard data={data} schoolId={schoolId} onSaved={load} />

      <Card className="p-5">
        <SectionTitle title={t("department.classes")} />
        <ul className="flex flex-wrap gap-2">
          {data.classes.map((c) => (
            <li key={c.classroom_id}>
              <Link
                href={`/teacher/${c.classroom_id}`}
                className="inline-flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-100"
              >
                {c.name}
                <span className="num text-xs text-brand-500">{c.n_students}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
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

function RootCauseTable({ data }: { data: DepartmentReview }) {
  const { t, lang } = useLang();
  const max = Math.max(1, ...data.root_causes.flatMap((r) => Object.values(r.counts)));
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-sand-100 text-xs text-sand-500">
            <th className="px-2 py-2 text-start font-semibold">{t("department.review.col.step")}</th>
            {data.classes.map((c) => (
              <th key={c.classroom_id} className="px-2 py-2 text-center font-semibold">
                {c.name}
              </th>
            ))}
            <th className="px-2 py-2 text-start font-semibold">{t("department.review.col.reading")}</th>
          </tr>
        </thead>
        <tbody>
          {data.root_causes.map((r) => (
            <tr key={r.root_cause.competency_id} className="border-b border-sand-100 align-middle">
              <td className="px-2 py-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-md border border-gold-300 bg-gold-50 px-2 py-1 text-[13px] font-semibold text-gold-700">
                    {label(r.root_cause, lang)}
                  </span>
                  <span className="rtl-flip inline-block text-sand-400" aria-hidden>
                    →
                  </span>
                  <span className="rounded-md border border-sand-200 bg-sand-50 px-2 py-1 text-[13px] text-sand-700">
                    {label(r.blocked, lang)}
                  </span>
                  {!r.measured && (
                    <Chip className="hatch-estimated bg-sand-50 text-sand-600 ring-sand-300">{t("department.estimated")}</Chip>
                  )}
                </div>
              </td>
              {data.classes.map((c) => {
                const n = r.counts[c.classroom_id] ?? 0;
                // Intensité ambre (prochaine étape), jamais de rouge (invariant 9).
                const alpha = n === 0 ? 0 : 0.15 + 0.55 * (n / max);
                return (
                  <td key={c.classroom_id} className="px-1 py-2 text-center">
                    <span
                      className={cx("num inline-block min-w-[2.5rem] rounded-md px-2 py-1.5 font-semibold", n === 0 ? "text-sand-300" : "text-gold-700")}
                      style={n ? { backgroundColor: `rgba(220,154,44,${alpha.toFixed(2)})` } : undefined}
                    >
                      {n}
                    </span>
                  </td>
                );
              })}
              <td className="px-2 py-3 text-sand-600">{reading(r, t)}</td>
            </tr>
          ))}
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
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-sand-100 text-xs text-sand-500">
            <th className="px-2 py-2 text-start font-semibold">{t("department.actions.col.lesson")}</th>
            <th className="px-2 py-2 text-start font-semibold">{t("department.actions.col.class")}</th>
            <th className="px-2 py-2 text-start font-semibold">{t("department.actions.col.taught")}</th>
            <th className="px-2 py-2 text-start font-semibold">{t("department.actions.col.effect")}</th>
          </tr>
        </thead>
        <tbody>
          {actions.map((a) => {
            const title = a.lesson
              ? lang === "ar" && a.lesson.title_ar
                ? a.lesson.title_ar
                : a.lesson.title_en
              : label(a.root_cause, lang);
            return (
              <tr key={a.action_id} className="border-b border-sand-100">
                <td className="px-2 py-3 text-sand-800" dir="auto">
                  {title}
                </td>
                <td className="px-2 py-3 text-sand-600">{a.classroom_name}</td>
                <td className="tabular-nums px-2 py-3 text-sand-500">{dayLabel(a.done_at, lang)}</td>
                <td className="px-2 py-3">
                  <span
                    className={cx(
                      "tabular-nums text-sm",
                      a.effect.state === "measured" && a.effect.unlocked > 0 ? "font-semibold text-teal-700" : "text-sand-500",
                    )}
                  >
                    {effectText(a, t)}
                  </span>
                </td>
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
    <Card className="border-s-4 border-teal-500 p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-sand-500">
        {t("department.previous.title")} · {monthLabel(prev.month, lang)}
      </p>
      <p className="mt-2 text-sand-800" dir="auto">
        {prev.text}
      </p>
      {prev.effect && prev.root_cause ? (
        <div className="tabular-nums mt-3 space-y-1 text-sm text-sand-600">
          <p>
            {fill(t("department.previous.blocked"), {
              root: label(prev.root_cause, lang),
              then: prev.effect.blocked_then,
              now: prev.effect.blocked_now,
              month: monthLabel(prev.month, lang),
            })}
          </p>
          {prev.effect.rechecked > 0 && (
            <p className="font-medium text-teal-700">
              {fill(t("department.previous.unlocked"), { u: prev.effect.unlocked, n: prev.effect.rechecked })}
            </p>
          )}
        </div>
      ) : (
        <p className="mt-3 text-sm text-sand-500">{t("department.previous.noroot")}</p>
      )}
    </Card>
  );
}

function DecisionCard({ data, schoolId, onSaved }: { data: DepartmentReview; schoolId: string; onSaved: () => void }) {
  const { t, lang } = useLang();
  const [text, setText] = useState("");
  const [root, setRoot] = useState<string>(data.root_causes[0]?.root_cause.competency_id ?? "");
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
    <Card className="p-5">
      <SectionTitle title={t("department.decision.title")} subtitle={fill(t("department.decision.prompt"), { grade: data.grade })} />
      {data.decisions.length > 0 && (
        <ul className="mb-4 space-y-2">
          {data.decisions.map((d) => (
            <li key={d.id} className="rounded-xl border border-teal-100 bg-teal-50 px-4 py-3 text-sm text-sand-800">
              <span className="me-2 text-xs font-semibold uppercase tracking-wide text-teal-700">{t("department.decision.recorded")}</span>
              <span dir="auto">{d.text}</span>
              {d.root_cause && <span className="ms-2 text-xs text-sand-500">· {label(d.root_cause, lang)}</span>}
            </li>
          ))}
        </ul>
      )}
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        dir="auto"
        placeholder={t("department.decision.placeholder")}
        className="w-full rounded-xl border border-sand-300 bg-white px-3 py-2 text-sm text-sand-800 focus:border-brand-400 focus:outline-none"
      />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-sand-600">
          {t("department.decision.root")}
          <select
            value={root}
            onChange={(e) => setRoot(e.target.value)}
            className="rounded-lg border border-sand-300 bg-white px-2 py-1.5 text-sm text-sand-700"
          >
            <option value="">{t("department.decision.root.none")}</option>
            {data.root_causes.map((r) => (
              <option key={r.root_cause.competency_id} value={r.root_cause.competency_id}>
                {label(r.root_cause, lang)}
              </option>
            ))}
          </select>
        </label>
        <Button className="ms-auto" onClick={save} disabled={busy || !text.trim()}>
          {t("department.decision.record")}
        </Button>
      </div>
      <p className="mt-2 text-xs text-sand-500">{t("department.decision.next")}</p>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </Card>
  );
}
