"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, Card, ErrorPanel, SectionTitle, cx } from "@/components/ui";
import { api } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";
import type { GraphNode, SchoolItemCheck, SchoolItemFormat } from "@/lib/types";

// E7 · Exercise builder (refonte E2). Compétence obligatoire, format, contrôles automatiques en
// direct (réponse recalculée, une seule bonne réponse en QCM), partage moi seul / département,
// mention claire « hors mesure jusqu'à revue ». Rien n'est écrit par un LLM (invariant 2).
export default function BuilderPage() {
  return (
    <AppShell>
      <Suspense>
        <Builder />
      </Suspense>
    </AppShell>
  );
}

const FORMATS: SchoolItemFormat[] = ["MCQ", "NUMERIC", "SHORT"];

function checkText(c: SchoolItemCheck, t: (k: DictKey) => string): string {
  const d = c.detail ?? "";
  if (c.key === "answer_computed" || c.key === "mcq_single_correct") {
    const detail = c.key === "answer_computed" ? d.split(": ").pop() ?? d : d;
    return fill(t(`builder.check.${c.key}.${c.status}` as DictKey), { d: detail });
  }
  if (c.key === "arabic") return t(`builder.check.arabic.${c.detail === "provided" ? "provided" : "missing"}` as DictKey);
  return t(`builder.check.${c.key}` as DictKey);
}

function Builder() {
  const { t, lang } = useLang();
  const me = useMe();
  const router = useRouter();
  const search = useSearchParams();

  const schools = useMemo(() => {
    const ids = new Map<string, string>();
    (me?.classrooms ?? []).forEach((c) => ids.set(c.school_id, me?.schools.find((s) => s.id === c.school_id)?.name ?? ""));
    (me?.department_scopes ?? []).forEach((d) => ids.set(d.school_id, me?.schools.find((s) => s.id === d.school_id)?.name ?? ""));
    return Array.from(ids.entries()).map(([id, name]) => ({ id, name }));
  }, [me]);

  const [nodes, setNodes] = useState<GraphNode[]>([]);
  const [schoolId, setSchoolId] = useState<string>("");
  const [competencyId, setCompetencyId] = useState<string>(search.get("competency") ?? "");
  const [format, setFormat] = useState<SchoolItemFormat>("NUMERIC");
  const [stemEn, setStemEn] = useState("");
  const [stemAr, setStemAr] = useState("");
  const [answer, setAnswer] = useState("");
  const [optionsText, setOptionsText] = useState("");
  const [share, setShare] = useState<"private" | "department">("private");
  const [checks, setChecks] = useState<SchoolItemCheck[]>([]);
  const [blocking, setBlocking] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [minResponses, setMinResponses] = useState(30);

  useEffect(() => {
    api.competencies().then((r) => setNodes(r.nodes.sort((a, b) => a.grade - b.grade || a.code.localeCompare(b.code)))).catch(() => setNodes([]));
    api.schoolItems().then((r) => setMinResponses(r.min_responses)).catch(() => undefined);   // seuil Q7
  }, []);
  useEffect(() => {
    if (!schoolId && schools[0]) setSchoolId(schools[0].id);
  }, [schools, schoolId]);

  const options = optionsText.split("\n").map((o) => o.trim()).filter(Boolean);

  // Contrôles en direct (débounce) : le même code que celui qui refusera l'enregistrement.
  useEffect(() => {
    if (!stemEn.trim() && !answer.trim()) {
      setChecks([]);
      setBlocking(true);
      return;
    }
    const h = setTimeout(() => {
      api
        .schoolItemCheck({ answer_format: format, stem_en: stemEn, answer, options: format === "MCQ" ? options : undefined, stem_ar: stemAr || undefined })
        .then((r) => {
          setChecks(r.checks);
          setBlocking(r.blocking);
        })
        .catch(() => undefined);
    }, 350);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stemEn, answer, optionsText, format, stemAr]);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api.schoolItemCreate({
        school_id: schoolId,
        competency_id: competencyId,
        answer_format: format,
        stem_en: stemEn,
        answer,
        options: format === "MCQ" ? options : undefined,
        stem_ar: stemAr || undefined,
        share_scope: share,
      });
      router.push("/teacher/lessons");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const label = (n: GraphNode) => `G${n.grade} · ${lang === "ar" ? n.label_ar : n.label_en}`;
  const INPUT = "mt-1 w-full rounded-xl border border-sand-300 bg-white px-3 py-2 text-sm text-sand-800 outline-none focus:border-brand-400";
  const canSave = !!schoolId && !!competencyId && !blocking && !busy;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-sand-500">{t("builder.eyebrow")}</p>
          <h1 className="mt-1 text-2xl font-semibold text-sand-800">{t("builder.title")}</h1>
        </div>
        <Button variant="accent" onClick={save} disabled={!canSave}>
          {t("builder.add")}
        </Button>
      </header>
      {error && <ErrorPanel detail={error} />}

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Card className="space-y-5 p-5">
          <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
            <label className="text-sm font-medium text-sand-700">
              {t("builder.skill")}
              <select value={competencyId} onChange={(e) => setCompetencyId(e.target.value)} className={INPUT}>
                <option value="">{t("builder.skill.pick")}</option>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {label(n)}
                  </option>
                ))}
              </select>
            </label>
            {schools.length > 1 && (
              <label className="text-sm font-medium text-sand-700">
                {t("builder.school")}
                <select value={schoolId} onChange={(e) => setSchoolId(e.target.value)} className={INPUT}>
                  {schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <div>
            <p className="text-sm font-medium text-sand-700">{t("builder.format")}</p>
            <div className="mt-1 flex flex-wrap gap-2" role="radiogroup">
              {FORMATS.map((f) => (
                <button
                  key={f}
                  role="radio"
                  aria-checked={format === f}
                  onClick={() => setFormat(f)}
                  className={cx(
                    "rounded-lg px-3 py-1.5 text-sm font-medium ring-1",
                    format === f ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-sand-600 ring-sand-300 hover:bg-sand-50",
                  )}
                >
                  {t(`builder.format.${f}` as DictKey)}
                </button>
              ))}
            </div>
          </div>

          <label className="block text-sm font-medium text-sand-700">
            {t("builder.stem.en")}
            <textarea value={stemEn} onChange={(e) => setStemEn(e.target.value)} rows={4} dir="ltr" className={INPUT} />
          </label>

          {format === "MCQ" && (
            <label className="block text-sm font-medium text-sand-700">
              {t("builder.options")}
              <textarea value={optionsText} onChange={(e) => setOptionsText(e.target.value)} rows={4} dir="ltr" className={cx(INPUT, "num")} />
            </label>
          )}

          <label className="block text-sm font-medium text-sand-700">
            {t("builder.answer")}
            <input value={answer} onChange={(e) => setAnswer(e.target.value)} dir="ltr" className={cx(INPUT, "num max-w-xs")} />
          </label>

          <label className="block text-sm font-medium text-sand-700">
            {t("builder.stem.ar")}
            <textarea value={stemAr} onChange={(e) => setStemAr(e.target.value)} rows={3} dir="rtl" className={INPUT} />
          </label>

          <div>
            <p className="text-sm font-medium text-sand-700">{t("builder.share")}</p>
            <div className="mt-1 flex gap-2" role="radiogroup">
              {(["private", "department"] as const).map((v) => (
                <button
                  key={v}
                  role="radio"
                  aria-checked={share === v}
                  onClick={() => setShare(v)}
                  className={cx(
                    "rounded-lg px-3 py-1.5 text-sm font-medium ring-1",
                    share === v ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-sand-600 ring-sand-300 hover:bg-sand-50",
                  )}
                >
                  {t(`builder.share.${v}` as DictKey)}
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-sand-500">{t("builder.share.note")}</p>
          </div>
        </Card>

        <div className="space-y-6">
          <Card className="p-5">
            <SectionTitle title={t("builder.checks")} />
            {checks.length === 0 ? (
              <p className="text-sm text-sand-400">{t("builder.check.required")}</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {checks.map((c, i) => (
                  <li key={`${c.key}-${i}`} className="flex items-start gap-2">
                    <span
                      aria-hidden
                      className={cx(
                        "mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full text-[10px] text-white",
                        c.status === "ok" ? "bg-teal-600" : c.status === "fail" ? "bg-gold-500" : "bg-sand-300",
                      )}
                    >
                      {c.status === "ok" ? "✓" : c.status === "fail" ? "!" : "i"}
                    </span>
                    <span className={c.status === "fail" ? "text-sand-800" : "text-sand-600"}>{checkText(c, t)}</span>
                  </li>
                ))}
              </ul>
            )}
            {blocking && checks.length > 0 && <p className="mt-3 text-xs text-gold-700">{t("builder.error.blocking")}</p>}
          </Card>

          <Card className="p-5">
            <SectionTitle title={t("builder.use")} />
            <p className="text-sm text-sand-700">{t("builder.use.now")}</p>
            <p className="mt-2 text-sm text-sand-600">{fill(t("builder.use.later"), { n: minResponses })}</p>
          </Card>

          <Card className="p-5">
            <SectionTitle title={t("builder.preview")} />
            <p className="text-base leading-relaxed text-sand-800" dir="ltr">
              {stemEn || "…"}
            </p>
            {format === "MCQ" && options.length > 0 && (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {options.map((o) => (
                  <span key={o} className="num rounded-xl border-2 border-sand-200 px-3 py-2 text-center text-sm text-sand-700">
                    {o}
                  </span>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
