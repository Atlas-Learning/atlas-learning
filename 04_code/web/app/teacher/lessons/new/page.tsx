"use client";

import { Suspense, useEffect, useMemo, useState, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { MathText } from "@/components/MathText";
import { Figure } from "@/components/Figure";
import { Button, ErrorPanel, PageHeader, buttonClass, cx } from "@/components/ui";
import { BackLink } from "@/components/BackLink";
import { api } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";
import { gradeLabel } from "@/lib/grade";
import { checkText } from "@/lib/checks";
import type { GraphNode, ItemFigure, SchoolItemCheck, SchoolItemFormat } from "@/lib/types";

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

function Builder() {
  const { t, lang } = useLang();
  const confirm = useConfirm();
  const me = useMe();
  const router = useRouter();
  const search = useSearchParams();

  const schools = useMemo(() => {
    const ids = new Map<string, string>();
    (me?.classrooms ?? []).forEach((c) => ids.set(c.school_id, me?.schools.find((s) => s.id === c.school_id)?.name ?? ""));
    (me?.department_scopes ?? []).forEach((d) => ids.set(d.school_id, me?.schools.find((s) => s.id === d.school_id)?.name ?? ""));
    return Array.from(ids.entries()).map(([id, name]) => ({ id, name }));
  }, [me]);

  // F6 : matières des classes de l'enseignant (les maths par défaut) ; la liste des compétences
  // et les contrôles suivent la matière choisie.
  const subjects = useMemo(() => {
    const set = new Set<string>((me?.classrooms ?? []).map((c) => c.subject ?? "MATH"));
    if (set.size === 0) set.add("MATH");
    return Array.from(set).sort((a, b) => (a === "MATH" ? -1 : b === "MATH" ? 1 : a.localeCompare(b)));
  }, [me]);
  const [subject, setSubject] = useState<string>("MATH");
  const subjectInit = useRef(false);
  const [subjectNames, setSubjectNames] = useState<Record<string, { en: string; ar: string }>>({});
  const [nodes, setNodes] = useState<GraphNode[]>([]);
  const [schoolId, setSchoolId] = useState<string>("");
  const [competencyId, setCompetencyId] = useState<string>(search.get("competency") ?? "");
  const [format, setFormat] = useState<SchoolItemFormat>("NUMERIC");
  const [stemEn, setStemEn] = useState("");
  const [stemAr, setStemAr] = useState("");
  const [answer, setAnswer] = useState("");
  const [optionsText, setOptionsText] = useState("");
  const [share, setShare] = useState<"private" | "department" | "organization">("private");
  // Phase I : figure de l'énoncé (image déposée), texte alternatif EN et AR.
  const [figure, setFigure] = useState<ItemFigure | null>(null);
  const [figAltAr, setFigAltAr] = useState("");
  const [figBusy, setFigBusy] = useState(false);
  const [figError, setFigError] = useState<string | null>(null);
  const [figRemoved, setFigRemoved] = useState(false);
  const [checks, setChecks] = useState<SchoolItemCheck[]>([]);
  const [blocking, setBlocking] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [minResponses, setMinResponses] = useState(30);
  // H39 : « Edit » ouvre le même formulaire sur un exercice existant (compétence et format fixes).
  const editId = search.get("edit");
  const [editLoaded, setEditLoaded] = useState(!editId);
  useEffect(() => {
    if (!editId) return;
    api.schoolItemGet(editId).then((it) => {
      if (it.competency) setCompetencyId(it.competency.competency_id);
      setFormat(it.answer_format);
      setStemEn(it.content_en.stem);
      setAnswer(it.content_en.answer);
      setOptionsText((it.content_en.options ?? []).join("\n"));
      setStemAr(it.content_ar?.stem ?? "");
      setShare(it.share_scope === "department" || it.share_scope === "organization" ? it.share_scope : "private");
      setFigure(it.content_en.figure ?? null);
      setFigAltAr(it.content_ar?.figure?.alt ?? "");
      if (it.owner_school_id) setSchoolId(it.owner_school_id);
      setEditLoaded(true);
    }).catch((e) => setError((e as Error).message));
  }, [editId]);

  useEffect(() => {
    api.schoolItems().then((r) => setMinResponses(r.min_responses)).catch(() => undefined);   // seuil Q7
    api.subjectNames().then((r) => setSubjectNames(Object.fromEntries(r.subjects.map((x) => [x.code, { en: x.name_en, ar: x.name_ar }]))))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    // retours test 3 : la matière de la dernière classe ouverte (depuis 10B Chemistry : la chimie)
    const last = window.sessionStorage.getItem("atlas.lastClass");
    const lastSubject = (me?.classrooms ?? []).find((c) => c.id === last)?.subject;
    if (!subjectInit.current && lastSubject && subjects.includes(lastSubject)) { subjectInit.current = true; setSubject(lastSubject); }
    else if (!subjects.includes(subject)) setSubject(subjects[0]);
  }, [subjects, subject]);
  useEffect(() => {
    if (!me) return;                      // attendre les classes (et leur matière) avant de charger
    let stale = false;                    // une réponse d'une matière précédente n'écrase pas la liste
    api.competencies({ subject }).then((r) => {
      if (stale) return;
      const sorted = r.nodes.sort((a, b) => a.grade - b.grade || a.code.localeCompare(b.code));
      setNodes(sorted);
      setCompetencyId((cur) => (sorted.some((n) => n.id === cur) ? cur : ""));
    }).catch(() => { if (!stale) setNodes([]); });
    return () => { stale = true; };
  }, [subject, me]);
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
        .schoolItemCheck({ answer_format: format, stem_en: stemEn, answer, options: format === "MCQ" ? options : undefined,
          stem_ar: stemAr || undefined, competency_id: competencyId || undefined })
        .then((r) => {
          setChecks(r.checks);
          setBlocking(r.blocking);
        })
        .catch(() => undefined);
    }, 350);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stemEn, answer, optionsText, format, stemAr, competencyId]);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      if (editId) {
        await api.schoolItemPatch(editId, {
          stem_en: stemEn, answer, options: format === "MCQ" ? options : undefined, stem_ar: stemAr, share_scope: share,
          ...(figure ? { figure } : figRemoved ? { clear_figure: true } : {}),
        });
        router.push("/teacher/lessons");
        return;
      }
      await api.schoolItemCreate({
        school_id: schoolId,
        competency_id: competencyId,
        answer_format: format,
        stem_en: stemEn,
        answer,
        options: format === "MCQ" ? options : undefined,
        stem_ar: stemAr || undefined,
        share_scope: share,
        figure: figure ?? undefined,
        figure_alt_ar: figAltAr.trim() || undefined,
      });
      router.push("/teacher/lessons");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const label = (n: GraphNode) => `${gradeLabel(t, n.grade)} · ${lang === "ar" ? n.label_ar : n.label_en}`;
  const INPUT = "min-h-[44px] w-full rounded-xl bg-white px-4 py-2.5 text-[15px] text-sand-800 ring-1 ring-sand-300 outline-none focus:ring-2 focus:ring-brand-600";
  const LABEL = "mb-2 block text-[15px] font-semibold text-sand-800";
  const canSave = !!schoolId && !!competencyId && !blocking && !busy && editLoaded;

  return (
    <div>
      {/* retours test 2 : le lien retour prévient aussi avant d'abandonner un brouillon */}
      <div className="mb-6"><BackLink onClick={async () => {
        const dirty = !!(stemEn.trim() || answer.trim() || optionsText.trim() || stemAr.trim());
        if (dirty && !(await confirm({ body: t("builder.cancel.confirm") }))) return;
        router.push("/teacher/lessons");
      }}>{t("library.title")}</BackLink></div>
      <PageHeader title={t(editId ? "builder.title.edit" : "builder.title")} />
      {error && <div className="mb-6"><ErrorPanel detail={error} /></div>}

      <div className="grid gap-8 lg:grid-cols-[1fr_24rem]">
        <section className="space-y-6 rounded-2xl bg-white p-6 ring-1 ring-sand-200">
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              {subjects.length > 1 && (
                <div className="mb-4">
                  <label htmlFor="b-subject" className={LABEL}>{t("builder.subject")}</label>
                  <select id="b-subject" value={subject} onChange={(e) => setSubject(e.target.value)} className={INPUT}>
                    {subjects.map((c) => (
                      <option key={c} value={c}>{subjectNames[c] ? (lang === "ar" ? subjectNames[c].ar : subjectNames[c].en) : c}</option>
                    ))}
                  </select>
                </div>
              )}
              <label htmlFor="b-skill" className={LABEL}>{t("builder.skill")}</label>
              <select id="b-skill" value={competencyId} onChange={(e) => setCompetencyId(e.target.value)} className={INPUT} disabled={!!editId}>
                <option value="">{t("builder.skill.pick")}</option>
                {/* retours test 3 : par niveau, puis par nom dans la langue affichée */}
                {[...nodes].sort((a, b) => a.grade - b.grade || label(a).localeCompare(label(b), lang))
                  .map((n) => <option key={n.id} value={n.id}>{label(n)}</option>)}
              </select>
              {schools.length > 1 && (
                <div className="mt-4">
                  <label htmlFor="b-school" className={LABEL}>{t("builder.school")}</label>
                  <select id="b-school" value={schoolId} onChange={(e) => setSchoolId(e.target.value)} className={INPUT}>
                    {schools.map((sc) => <option key={sc.id} value={sc.id}>{sc.name}</option>)}
                  </select>
                </div>
              )}
            </div>
            <div>
              <label htmlFor="b-share" className={LABEL}>{t("builder.share")}</label>
              <select id="b-share" value={share} onChange={(e) => setShare(e.target.value as "private" | "department" | "organization")} className={INPUT}>
                {(["private", "department", "organization"] as const).map((v) => <option key={v} value={v}>{t(`builder.share.${v}` as DictKey)}</option>)}
              </select>
              <p className="mt-2 text-sm text-sand-500">{t("builder.share.note")}</p>
            </div>
          </div>

          <div>
            <label htmlFor="b-stem" className={LABEL}>{t("builder.stem.en2")}</label>
            <textarea id="b-stem" value={stemEn} onChange={(e) => setStemEn(e.target.value)} rows={3} dir="ltr" className={INPUT} />
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <p className={LABEL}>{t("builder.format")}</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("builder.format")}>
                {FORMATS.map((f) => (
                  <button key={f} role="radio" aria-checked={format === f} onClick={() => setFormat(f)} disabled={!!editId && format !== f}
                    className={cx("min-h-[44px] whitespace-nowrap rounded-xl px-4 text-[15px] font-semibold ring-1",
                      format === f ? "bg-brand-50 text-brand-600 ring-2 ring-brand-600" : "bg-white text-sand-800 ring-sand-300 hover:bg-sand-50")}>
                    {t(`builder.format.${f}` as DictKey)}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor="b-answer" className={LABEL}>{t(format === "NUMERIC" ? "builder.answer.number" : "builder.answer")}</label>
              <input id="b-answer" value={answer} onChange={(e) => setAnswer(e.target.value)} dir="ltr" className={cx(INPUT, "tabular-nums")} />
              <ul className="mt-2 space-y-1.5">
                {checks.filter((c) => c.key !== "arabic").map((c, i) => (
                  <li key={`${c.key}-${i}`} className={cx("flex items-start gap-2 text-sm font-semibold",
                    c.status === "ok" ? "text-teal-700" : c.status === "fail" ? "text-gold-700" : "text-sand-500")}>
                    <span aria-hidden className="mt-0.5">{c.status === "ok" ? "✓" : c.status === "fail" ? "!" : "i"}</span>
                    {checkText(c, t)}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {format === "MCQ" && (
            <div>
              <label htmlFor="b-options" className={LABEL}>{t("builder.options")}</label>
              <textarea id="b-options" value={optionsText} onChange={(e) => setOptionsText(e.target.value)} rows={4} dir="ltr" className={cx(INPUT, "tabular-nums")} />
            </div>
          )}

          {/* Phase I : figure de l'énoncé */}
          <div>
            <p className={LABEL}>{t("builder.figure")}</p>
            {figure ? (
              <div className="space-y-3">
                <Figure figure={figure} className="justify-start" />
                <label className="block text-sm font-semibold text-sand-800">
                  {t("builder.figure.alt")}
                  <input value={figure.alt ?? ""} onChange={(e) => setFigure({ ...figure, alt: e.target.value })} dir="ltr" className={cx(INPUT, "mt-1")} />
                </label>
                <label className="block text-sm font-semibold text-sand-800">
                  {t("builder.figure.alt.ar")}
                  <input value={figAltAr} onChange={(e) => setFigAltAr(e.target.value)} dir="rtl" className={cx(INPUT, "mt-1")} />
                </label>
                <Button variant="text" onClick={() => { setFigure(null); setFigRemoved(true); }}>{t("builder.figure.remove")}</Button>
              </div>
            ) : (
              <label className={cx(buttonClass("secondary"), "cursor-pointer", figBusy && "opacity-60")}>
                {figBusy ? t("common.loading") : t("builder.figure.add")}
                <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" disabled={figBusy}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setFigError(null); setFigBusy(true);
                    try {
                      const b64 = await new Promise<string>((resolve, reject) => {
                        const r = new FileReader();
                        r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
                        r.onerror = () => reject(r.error);
                        r.readAsDataURL(file);
                      });
                      const up = await api.assetUpload({ school_id: schoolId || undefined, filename: file.name, mime: file.type, data_base64: b64 });
                      setFigure({ asset_id: up.asset_id, alt: "" }); setFigRemoved(false);
                    } catch (err) { setFigError((err as Error).message); } finally { setFigBusy(false); e.target.value = ""; }
                  }} />
              </label>
            )}
            {figError && <p className="mt-2 text-sm text-sand-800">{figError}</p>}
            <p className="mt-2 text-sm text-sand-500">{t("builder.figure.help")}</p>
          </div>

          <div>
            <label htmlFor="b-ar" className={LABEL}>{t("builder.stem.ar2")}</label>
            <textarea id="b-ar" value={stemAr} onChange={(e) => setStemAr(e.target.value)} rows={3} dir="rtl" className={INPUT} />
            <p className="mt-2 text-sm text-sand-500">{t(stemAr.trim() ? "builder.check.arabic.provided" : "builder.ar.help")}</p>
          </div>

          <div className="border-t border-sand-200 pt-6">
            <div className="flex flex-wrap items-center gap-4">
              <Button onClick={save} disabled={!canSave}>{t("builder.save")}</Button>
              <Button variant="text" onClick={async () => {
                const dirty = !!(stemEn.trim() || answer.trim() || optionsText.trim() || stemAr.trim());
                if (dirty && !(await confirm({ body: t("builder.cancel.confirm") }))) return;
                router.push("/teacher/lessons");
              }}>{t("builder.cancel")}</Button>
            </div>
            {/* H18 : dire ce qui manque quand « Save » est grisé */}
            {!canSave && !busy && (
              <p className="mt-3 text-sm text-sand-500">
                {!competencyId ? t("builder.missing.skill") : !stemEn.trim() ? t("builder.missing.stem")
                  : !answer.trim() ? t("builder.missing.answer") : blocking ? t("builder.missing.checks") : !schoolId ? t("builder.missing.school") : null}
              </p>
            )}
            {blocking && checks.length > 0 && <p className="mt-3 text-sm text-gold-700">{t("builder.error.blocking")}</p>}
            <p className="mt-4 text-[15px] text-sand-500">{t("builder.use.now")} {fill(t("builder.use.later"), { n: minResponses })}</p>
          </div>
        </section>

        <aside className="min-w-0">
          <p className="mb-3 text-[15px] font-semibold text-sand-800">{t("builder.preview")}</p>
          {/* retours test 3 : un mot très long passe à la ligne au lieu de chevaucher le formulaire */}
          <div className="min-w-0 rounded-2xl bg-white p-6 ring-1 ring-sand-200 [overflow-wrap:anywhere]">
            <p className="text-lg font-semibold leading-relaxed text-sand-800" dir="auto">{stemEn ? <MathText text={stemEn} /> : "…"}</p>
            <Figure figure={figure} className="mt-4" />
            {format === "MCQ" ? (
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {options.map((o) => (
                  <span key={o} className="tabular-nums rounded-xl px-3 py-3 text-center text-[15px] font-semibold text-sand-800 ring-1 ring-sand-300"><MathText text={o} /></span>
                ))}
              </div>
            ) : (
              <div className="mt-4 min-h-[44px] rounded-xl px-4 py-2.5 text-[15px] text-sand-500 ring-1 ring-sand-300">
                {t(format === "NUMERIC" ? "builder.preview.number" : "builder.preview.text")}
              </div>
            )}
            <div className="mt-4 flex justify-end">
              <span className="inline-flex min-h-[44px] items-center rounded-xl bg-sand-100 px-5 text-sm font-semibold text-sand-500">{t("builder.preview.submit")}</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
