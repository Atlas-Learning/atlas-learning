"use client";

import { Suspense, useEffect, useMemo, useState, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { Figure } from "@/components/Figure";
import { Button, PageHeader, cx } from "@/components/ui";
import { CheckLine, Field, FormError, Panel, Segmented, Select, StickyBar, dropZoneClass, inputClass, labelClass, linkClass, textareaClass } from "@/components/teacher-tools/kit";
import { StudentPreview } from "@/components/teacher-tools/StudentPreview";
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
  // retours test 4 : un lien de l'en-tête ne fait pas perdre un brouillon sans prévenir
  const draftRef = useRef(false);
  draftRef.current = !!(stemEn.trim() || answer.trim() || optionsText.trim() || stemAr.trim());
  const confirmLeave = useConfirm();
  const leaving = useRef(false);
  useEffect(() => {
    const onClick = async (e: MouseEvent) => {
      if (!draftRef.current || leaving.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = (e.target as HTMLElement | null)?.closest("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || !a.href.startsWith(window.location.origin)) return;
      const to = a.href.slice(window.location.origin.length);
      if (to === window.location.pathname + window.location.search) return;
      e.preventDefault();
      e.stopPropagation();
      if (await confirmLeave({ body: t("builder.cancel.confirm"), danger: true, confirmLabel: t("confirm.leave"), cancelLabel: t("confirm.stay") })) { leaving.current = true; router.push(to); }
    };
    document.addEventListener("click", onClick, true);
    const onUnload = (e: BeforeUnloadEvent) => { if (draftRef.current && !leaving.current) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", onUnload);
    return () => { document.removeEventListener("click", onClick, true); window.removeEventListener("beforeunload", onUnload); };
  }, [confirmLeave, router, t]);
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
    // retours test 3 (U31) : la matière de la dernière classe ouverte (depuis 10B Chemistry : la chimie)
    const last = window.sessionStorage.getItem("atlas.lastClass");
    const lastSubject = (me?.classrooms ?? []).find((c) => c.id === last)?.subject;
    const preferred = lastSubject && subjects.includes(lastSubject) ? lastSubject : null;
    if (!subjectInit.current && preferred) { subjectInit.current = true; setSubject(preferred); }
    // (un second passage de l'effet, mode strict de React, ne doit pas retomber sur la première matière)
    else if (!subjects.includes(subject)) setSubject(preferred ?? subjects[0]);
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
        leaving.current = true; router.push("/teacher/lessons");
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
      leaving.current = true; router.push("/teacher/lessons");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const label = (n: GraphNode) => `${gradeLabel(t, n.grade)} · ${lang === "ar" ? n.label_ar : n.label_en}`;
  const INPUT = inputClass;
  const LABEL = labelClass;
  const canSave = !!schoolId && !!competencyId && !blocking && !busy && editLoaded;
  // retours test 2 : quitter prévient avant d'abandonner un brouillon (dialogue danger, etats.md)
  const leave = async () => {
    const dirty = !!(stemEn.trim() || answer.trim() || optionsText.trim() || stemAr.trim());
    if (dirty && !(await confirm({ body: t("builder.cancel.confirm"), danger: true, confirmLabel: t("confirm.leave"), cancelLabel: t("confirm.stay") }))) return;
    leaving.current = true; router.push("/teacher/lessons");
  };
  // H18 : dire ce qui manque quand « Save » est grisé
  const missing = !canSave && !busy
    ? (!competencyId ? t("builder.missing.skill") : !stemEn.trim() ? t("builder.missing.stem")
      : !answer.trim() ? t("builder.missing.answer") : blocking ? t("builder.missing.checks") : !schoolId ? t("builder.missing.school") : null)
    : null;
  const shownChecks = checks.filter((c) => c.key !== "arabic");

  return (
    <div>
      <BackLink onClick={leave}>{t("library.title")}</BackLink>
      <PageHeader title={t(editId ? "builder.title.edit" : "builder.title")} />
      {error && <FormError className="mb-5">{error}</FormError>}

      <div className="flex flex-wrap items-start gap-5">
        <Panel className="flex min-w-0 flex-[1.4_1_420px] flex-col gap-[18px]">
          {subjects.length > 1 && (
            <Field label={t("builder.subject")} htmlFor="b-subject">
              <Select id="b-subject" value={subject} onChange={(e) => setSubject(e.target.value)}>
                {/* retours test 4 : par nom affiché, pas par code */}
                {[...subjects].sort((a, b) => (subjectNames[a]?.[lang] ?? a).localeCompare(subjectNames[b]?.[lang] ?? b, lang)).map((c) => (
                  <option key={c} value={c}>{subjectNames[c] ? (lang === "ar" ? subjectNames[c].ar : subjectNames[c].en) : c}</option>
                ))}
              </Select>
            </Field>
          )}
          <Field label={t("builder.skill")} htmlFor="b-skill">
            <Select id="b-skill" value={competencyId} onChange={(e) => setCompetencyId(e.target.value)} disabled={!!editId}>
              <option value="">{t("builder.skill.pick")}</option>
              {/* retours test 3 (U51) : par niveau, puis par nom dans la langue affichée */}
              {[...nodes].sort((a, b) => a.grade - b.grade || label(a).localeCompare(label(b), lang))
                .map((n) => <option key={n.id} value={n.id}>{label(n)}</option>)}
            </Select>
          </Field>
          {schools.length > 1 && (
            <Field label={t("builder.school")} htmlFor="b-school">
              <Select id="b-school" value={schoolId} onChange={(e) => setSchoolId(e.target.value)}>
                {schools.map((sc) => <option key={sc.id} value={sc.id}>{sc.name}</option>)}
              </Select>
            </Field>
          )}

          <div className="flex flex-col gap-1.5">
            <p className={LABEL}>{t("builder.format")}</p>
            <Segmented label={t("builder.format")} value={format} onChange={setFormat} disabled={(f) => !!editId && format !== f}
              options={FORMATS.map((f) => ({ key: f, label: t(`builder.format.${f}` as DictKey) }))} />
          </div>

          <Field label={t("builder.stem.en2")} htmlFor="b-stem">
            <textarea id="b-stem" value={stemEn} onChange={(e) => setStemEn(e.target.value)} rows={3} dir="auto" className={textareaClass} />
            {/* retours test 4 : de l'arabe dans le champ anglais est signalé (il a son propre champ) */}
            {/[\u0600-\u06FF]/.test(stemEn) && <p className="text-sm text-gold-700" role="status">{t("builder.lang.mismatch")}</p>}
          </Field>

          {format === "MCQ" && (
            <Field label={t("builder.options")} htmlFor="b-options">
              <textarea id="b-options" value={optionsText} onChange={(e) => setOptionsText(e.target.value)} rows={4} dir="ltr" className={cx(textareaClass, "tabular-nums")} />
            </Field>
          )}

          <Field label={t(format === "NUMERIC" ? "builder.answer.number" : "builder.answer")} htmlFor="b-answer">
            <input id="b-answer" value={answer} onChange={(e) => setAnswer(e.target.value)} dir="ltr" className={cx(INPUT, "tabular-nums")} />
          </Field>

          {/* Phase I : figure de l'énoncé */}
          <div className="flex flex-col gap-1.5">
            <p className={LABEL}>{t("builder.figure")}</p>
            {figure ? (
              <div className="flex flex-col gap-3 rounded-2xl border border-line p-3.5">
                <Figure figure={figure} className="justify-start" />
                <Field label={t("builder.figure.alt")}>
                  <input value={figure.alt ?? ""} onChange={(e) => setFigure({ ...figure, alt: e.target.value })} dir="ltr" className={INPUT} />
                </Field>
                <Field label={t("builder.figure.alt.ar")}>
                  <input value={figAltAr} onChange={(e) => setFigAltAr(e.target.value)} dir="rtl" className={INPUT} />
                </Field>
                <Button variant="text" className="self-start" onClick={() => { setFigure(null); setFigRemoved(true); }}>{t("builder.figure.remove")}</Button>
              </div>
            ) : (
              <label className={cx(dropZoneClass, "flex min-h-[84px] cursor-pointer items-center justify-center px-4 py-3 text-center font-semibold text-action hover:bg-action-tint", figBusy && "opacity-60")}>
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
            {figError && <FormError>{figError}</FormError>}
            <p className="text-sm text-ink-muted">{t("builder.figure.help")}</p>
          </div>

          <Field label={t("builder.stem.ar2")} htmlFor="b-ar" hint={t(stemAr.trim() ? "builder.check.arabic.provided" : "builder.ar.help")}>
            <textarea id="b-ar" value={stemAr} onChange={(e) => setStemAr(e.target.value)} rows={3} dir="rtl" className={textareaClass} />
          </Field>

          <Field label={t("builder.share")} htmlFor="b-share" hint={t("builder.share.note")}>
            <Select id="b-share" value={share} onChange={(e) => setShare(e.target.value as "private" | "department" | "organization")}>
              {(["private", "department", "organization"] as const).map((v) => <option key={v} value={v}>{t(`builder.share.${v}` as DictKey)}</option>)}
            </Select>
          </Field>
        </Panel>

        <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-4 lg:sticky lg:top-[84px]">
          <p className={LABEL}>{t("builder.preview")}</p>
          {/* retours test 3 : un mot très long passe à la ligne au lieu de chevaucher le formulaire */}
          <div dir="ltr" className="min-w-0 [overflow-wrap:anywhere]">
            <StudentPreview stem={stemEn || "…"} options={format === "MCQ" ? options : undefined}
              figure={figure ? <Figure figure={figure} /> : undefined}>
              {format !== "MCQ" && (
                <div className="mt-3 flex min-h-[52px] items-center rounded-[14px] border-2 border-hatch bg-surface px-4 text-ink-muted">
                  {t(format === "NUMERIC" ? "builder.preview.number" : "builder.preview.text")}
                </div>
              )}
            </StudentPreview>
          </div>
          <Panel className="!px-5 !py-4">
            <h2 className="font-semibold text-ink">{t("tt.builder.before")}</h2>
            {shownChecks.length > 0 && (
              <ul className="mt-2 flex flex-col gap-2">
                {shownChecks.map((c, i) => <CheckLine key={`${c.key}-${i}`} status={c.status}>{checkText(c, t)}</CheckLine>)}
              </ul>
            )}
            {missing && <p className="mt-2 text-[15px] text-ink">{missing}</p>}
            {blocking && checks.length > 0 && <p className="mt-2 text-sm text-ink-muted">{t("builder.error.blocking")}</p>}
            <p className="mt-2 text-sm text-ink-muted">{t("builder.use.now")} {fill(t("builder.use.later"), { n: minResponses })}</p>
          </Panel>
        </aside>
      </div>

      <StickyBar>
        <Button variant="secondary" onClick={leave}>{t("builder.cancel")}</Button>
        <Button onClick={save} disabled={!canSave}>{t("builder.save")}</Button>
      </StickyBar>
    </div>
  );
}
