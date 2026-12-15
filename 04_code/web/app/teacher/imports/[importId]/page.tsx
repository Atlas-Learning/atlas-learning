"use client";

import { gradeLabel } from "@/lib/grade";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { useConfirm } from "@/components/ConfirmDialog";
import { BackLink } from "@/components/BackLink";
import { Figure } from "@/components/Figure";
import { MathText } from "@/components/MathText";
import { Button, ErrorPanel, Loading, PageHeader, StatusPill, buttonClass, cx, type StatusTone } from "@/components/ui";
import { Banner, CheckLine, Dialog, Field, FormError, Panel, Select, StickyBar, dropZoneClass, inputClass, linkClass, textareaClass } from "@/components/teacher-tools/kit";
import { api } from "@/lib/api";
import { checkText } from "@/lib/checks";
import { fill, type DictKey } from "@/lib/i18n";
import type { DocImport, DocImportExercise, GraphNode, SchoolItemFormat } from "@/lib/types";

// Phase I, I3 · relecture du brouillon : l'enseignant coche, corrige, rattache à une compétence
// EXISTANTE (aucune n'est créée), recadre une figure, puis publie dans son organisation.
export default function ImportReviewPage() {
  return (
    <AppShell>
      <Review />
    </AppShell>
  );
}

const INPUT = inputClass;
const STATUS_TONE: Record<DocImport["status"], StatusTone> = { ready: "navy", published: "teal", discarded: "neutral", failed: "neutral" };
const FORMATS: SchoolItemFormat[] = ["MCQ", "NUMERIC", "SHORT"];
type Change = Partial<DocImportExercise> & { key: number; remove_figure?: boolean };

function Review() {
  const { t, lang } = useLang();
  const confirm = useConfirm();
  const router = useRouter();
  const { importId } = useParams<{ importId: string }>();
  const [imp, setImp] = useState<DocImport | null>(null);
  const [nodes, setNodes] = useState<GraphNode[]>([]);
  const [dirty, setDirty] = useState<Record<number, Change>>({});
  const [scope, setScope] = useState<"private" | "department" | "organization">("organization");
  const [scopeInit, setScopeInit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState<number | null>(null);
  const [cropKey, setCropKey] = useState<number | null>(null);
  // Habillage : une ligne par exercice ; « Edit » déplie ses champs.
  const [openKeys, setOpenKeys] = useState<Set<number>>(new Set());
  const toggleOpen = (k: number) => setOpenKeys((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  useEffect(() => {
    api.docImport(importId).then((r) => {
      setImp(r);
      // retours test 3 (U28) : le partage reprend celui de l'exercice d'origine
      if (!scopeInit && r.default_share) setScope(r.default_share);
      setScopeInit(true);
      api.competencies({ subject: r.subject }).then((g) => setNodes(g.nodes)).catch(() => undefined);
    }).catch((e) => setError((e as Error).message));
  }, [importId]);

  const exercises = useMemo(() => (imp?.exercises ?? []).map((e) => ({ ...e, ...(dirty[e.key] ?? {}) })), [imp, dirty]);
  const label = (n: GraphNode) => `${gradeLabel(t, n.grade)} · ${lang === "ar" ? n.label_ar || n.label_en : n.label_en}`;
  const edit = (key: number, patch: Partial<Change>) => setDirty((d) => ({ ...d, [key]: { ...(d[key] ?? { key }), ...patch, key } }));

  async function save(extra: Change[] = []): Promise<DocImport | null> {
    const changes = [...Object.values(dirty), ...extra];
    if (changes.length === 0) return imp;
    setBusy(true);
    setError(null);
    try {
      const r = await api.docImportPatch(importId, changes);
      setImp(r);
      setDirty({});
      return r;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    const r = await save();
    if (!r) return;
    setBusy(true);
    try {
      const res = await api.docImportPublish(importId, scope);
      setPublished(res.created.length);
      setImp(await api.docImport(importId));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function discard() {
    if (!(await confirm({ body: t("import.discard.confirm"), danger: true }))) return;
    await api.docImportDiscard(importId);
    router.push("/teacher/imports");
  }

  if (error && !imp) return <ErrorPanel detail={error} />;
  if (!imp) return <Loading label={t("common.loading")} />;
  const open = imp.status === "ready";
  const ready = exercises.filter((e) => e.include && !reason(e)).length;
  const s = imp.summary;

  const skillLabel = (code: string) => { const n = nodes.find((x) => x.code === code); return n ? label(n) : ""; };
  return (
    <div>
      <BackLink href="/teacher/imports">{t("import.history")}</BackLink>
      {/* le nom du fichier (souvent latin) est isolé : pas de ponctuation déplacée en arabe */}
      <PageHeader
        eyebrow={<span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {fill(t("import.summary"), { total: String(s.total), ready: String(s.ready), duplicates: String(s.duplicates), unmapped: String(s.unmapped) })}
          <StatusPill tone={STATUS_TONE[imp.status]}>{t(`import.status.${imp.status}` as DictKey)}</StatusPill>
        </span>}
        title={<>{t("import.review.title").split("{f}")[0]}<bdi dir="auto">{imp.filename}</bdi>{t("import.review.title").split("{f}")[1] ?? ""}</>}
        subtitle={open ? t("import.review.subtitle") : t("import.closed")} />
      {/* J2 : brouillon déposé par l'assistant de l'enseignant ; c'est ici que l'humain relit. */}
      {(imp.method === "connector" || imp.method === "pasted") && open && <Banner tone="navy" className="mb-5">{t("cn.import.from")}</Banner>}
      {/* retours test 3 (U28) : combien de variantes Atlas a pu faire, et pourquoi */}
      {imp.method === "variants" && !!imp.requested && imp.requested > s.total && (
        <Banner tone="navy" className="mb-5">{fill(t("variants.fewer"), { n: String(s.total), m: String(imp.requested) })}</Banner>
      )}
      {published !== null && (
        <Banner tone="teal" className="mb-5" title={published === 1 ? t("import.published.one") : fill(t("import.published"), { n: String(published) })}
          action={<span className="flex flex-wrap gap-3">
            <Link href="/teacher/imports" className={buttonClass("text")}>{t("import.new")}</Link>
            <Link href="/teacher/lessons" className={buttonClass("secondary", undefined, "sm")}>{t("import.goto.library")}</Link>
          </span>} />
      )}
      {error && <FormError className="mb-4">{error}</FormError>}
      {notice && <Banner tone="teal" className="mb-4">{notice}</Banner>}

      <ol className="flex flex-col gap-3.5">
        {exercises.map((e) => {
          const why = open && e.include ? reason(e) : null;
          const expanded = openKeys.has(e.key);
          const hasFigure = !!e.figure && !dirty[e.key]?.remove_figure;
          const shownChecks = (e.checks ?? []).filter((c) => c.key !== "arabic");
          return (
          <Panel as="li" key={e.key} className={cx("!py-[18px]", !e.include && "bg-ground")}>
            <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
              <label className={cx("flex min-h-[44px] shrink-0 items-center gap-2.5 font-semibold text-ink", open && "cursor-pointer")}>
                <input type="checkbox" checked={e.include} disabled={!open} onChange={(ev) => edit(e.key, { include: ev.target.checked })}
                  aria-label={t("import.include")} className="h-5 w-5 accent-action" />
                <span>{t("tt.import.keep")}</span>
              </label>
              <div className="min-w-0 flex-[1_1_300px] py-1">
                <p className="font-display text-[17px] font-semibold leading-6 text-ink" dir="ltr">{e.stem_en.trim() ? <MathText text={e.stem_en} /> : "…"}</p>
                <p className="mt-0.5 text-sm text-ink-muted">
                  {[skillLabel(e.competency_code), t(`builder.format.${e.answer_format}` as DictKey), e.page ? fill(t("import.page"), { n: String(e.page) }) : null].filter(Boolean).join(" · ")}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {e.duplicate_of && <StatusPill tone="neutral">{t(`import.duplicate.${e.duplicate_of.kind}` as DictKey)}</StatusPill>}
                  <StatusPill tone={e.competency_code ? "navy" : "amber"} className="!whitespace-normal py-1">{t(`import.mapping.${e.competency_code ? (dirty[e.key]?.competency_code !== undefined ? "teacher" : e.mapping) : "unmapped"}` as DictKey)}</StatusPill>
                </div>
                {why && <Banner tone="amber" role="note" className="mt-2.5 !rounded-[12px] !py-2">{t(`import.reason.${why}` as DictKey)}</Banner>}
              </div>
              {hasFigure && !expanded && <div className="w-[88px] shrink-0 overflow-hidden rounded-[12px] border border-line"><Figure figure={e.figure} /></div>}
              <div className="flex flex-wrap items-center gap-x-5">
                <button type="button" aria-expanded={expanded} onClick={() => toggleOpen(e.key)} className={linkClass}>
                  {expanded ? t("tt.import.edit.done") : open ? t("tt.import.edit") : t("tt.import.details")}
                </button>
                {open && imp.can_recrop && (
                  <button type="button" className={linkClass} onClick={() => setCropKey(e.key)}>
                    {t(e.figure ? "import.figure.adjust" : "import.figure.add")}
                  </button>
                )}
              </div>
            </div>

            {expanded && (
            <div className="mt-4 flex flex-wrap items-start gap-5 border-t border-line pt-4">
              <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-3.5">
                <Field label={t("import.question_en")}>
                  <textarea dir="ltr" rows={2} value={e.stem_en} disabled={!open} onChange={(ev) => edit(e.key, { stem_en: ev.target.value })} className={textareaClass} />
                </Field>
                <Field label={t("import.question_ar")}>
                  <textarea dir="rtl" rows={2} value={e.stem_ar} disabled={!open} onChange={(ev) => edit(e.key, { stem_ar: ev.target.value })} className={cx(textareaClass, "font-ar")} />
                </Field>
                <div className="flex flex-wrap gap-3.5">
                  <Field label={t("import.format")} className="flex-[1_1_160px]">
                    <Select value={e.answer_format} disabled={!open} onChange={(ev) => edit(e.key, { answer_format: ev.target.value as SchoolItemFormat })}>
                      {FORMATS.map((f) => <option key={f} value={f}>{t(`builder.format.${f}` as DictKey)}</option>)}
                    </Select>
                  </Field>
                  <Field label={t("import.answer")} className="flex-[2_1_220px]">
                    <input dir="ltr" value={e.answer} disabled={!open} onChange={(ev) => edit(e.key, { answer: ev.target.value })} className={INPUT} />
                  </Field>
                </div>
                {e.answer_format === "MCQ" && (
                  <Field label={t("import.options")}>
                    <textarea dir="ltr" rows={Math.max(3, e.options.length)} value={e.options.join("\n")} disabled={!open}
                      onChange={(ev) => edit(e.key, { options: ev.target.value.split("\n") })} className={textareaClass} />
                  </Field>
                )}
                <Field label={t("import.skill")}>
                  <Select value={e.competency_code} disabled={!open} onChange={(ev) => edit(e.key, { competency_code: ev.target.value })}
                    className={cx(!e.competency_code && "!border-progress")}>
                    <option value="">{t("import.skill.none")}</option>
                    {[...nodes].sort((a, b) => a.grade - b.grade || label(a).localeCompare(label(b), lang))
                      .map((n) => <option key={n.code} value={n.code}>{label(n)}</option>)}
                  </Select>
                </Field>
              </div>

              <div className="flex w-full flex-col gap-1.5 sm:w-[220px]">
                <span className="font-semibold text-ink">{t("import.figure")}</span>
                {hasFigure ? <div className="overflow-hidden rounded-[12px] border border-line"><Figure figure={e.figure} /></div>
                  : <div className={cx(dropZoneClass, "px-3 py-6 text-center text-sm text-ink-muted")}>—</div>}
                {open && imp.can_recrop && e.figure && (
                  <button type="button" className={cx(linkClass, "self-start")}
                    onClick={() => save([{ key: e.key, remove_figure: true }])}>{t("import.figure.remove")}</button>
                )}
              </div>
            </div>
            )}

            {(expanded || shownChecks.some((c) => c.status === "fail")) && shownChecks.length > 0 && (
              <ul className="mt-3 flex flex-col gap-2 border-t border-line pt-3">
                {shownChecks.filter((c) => expanded || c.status === "fail").map((c, i) => (
                  <CheckLine key={`${c.key}-${i}`} status={c.status}>
                    {/* pas de relecteur pour les exercices de l'école (décision du 2026-12-13) */}
                    {(c.key === "answer_computed" && c.status === "info") || (c.key as string) === "answer_reviewer"
                      ? t("import.check.unverified") : checkText(c, t)}
                  </CheckLine>
                ))}
              </ul>
            )}
          </Panel>
          );
        })}
      </ol>

      {open && (
        <>
          <div className="mt-5 flex flex-wrap items-end gap-x-4 gap-y-3">
            <Field label={t("import.scope")} className="flex-[0_1_260px]">
              <Select id="imp-scope" value={scope} onChange={(ev) => setScope(ev.target.value as typeof scope)}>
                {(["organization", "department", "private"] as const).map((v) => <option key={v} value={v}>{t(`builder.share.${v}` as DictKey)}</option>)}
              </Select>
            </Field>
            <Button variant="danger-text" onClick={discard}>{t("import.discard")}</Button>
          </div>
          <StickyBar note={ready === 0 ? t("import.publish.none") : fill(t("tt.import.kept"), { a: ready, n: exercises.length })}>
            <Button variant="secondary" className="max-sm:!min-h-[44px] max-sm:!px-3.5 max-sm:!text-[15px]" disabled={busy || Object.keys(dirty).length === 0}
              onClick={async () => { if (await save()) setNotice(t("import.saved")); }}>{t("import.save")}</Button>
            <Button className="max-sm:!px-4 max-sm:!text-[15px]" disabled={busy || ready === 0} onClick={publish}>{ready === 1 ? t("import.publish.one") : fill(t("import.publish"), { n: String(ready) })}</Button>
          </StickyBar>
        </>
      )}

      {cropKey !== null && (
        <CropDialog importId={importId} initial={exercises.find((x) => x.key === cropKey)?.figure_box ?? null}
          page={exercises.find((x) => x.key === cropKey)?.page ?? 1} pages={imp.source_pages ?? 1}
          onCancel={() => setCropKey(null)}
          onApply={async (box, page) => { const k = cropKey; setCropKey(null); await save([{ key: k, figure_box: box, page }]); }} />
      )}
    </div>
  );
}

// Raison de non-publication calculée côté client sur les valeurs en cours d'édition (la réponse
// du serveur fait foi après enregistrement).
function reason(e: DocImportExercise): DocImportExercise["publishable_reason"] {
  if (!e.stem_en.trim() || !e.answer.trim()) return "missing_text";
  if (!e.competency_code) return "unmapped";
  if (e.blocking) return "checks";
  return null;
}

function CropDialog({ importId, initial, page: initialPage, pages, onCancel, onApply }: {
  importId: string; initial: number[] | null; page: number; pages: number; onCancel: () => void;
  onApply: (box: number[], page: number) => void;
}) {
  const { t } = useLang();
  const [url, setUrl] = useState<string | null>(null);
  const [page, setPage] = useState(Math.min(Math.max(1, initialPage), Math.max(1, pages)));
  const [box, setBox] = useState<number[] | null>(initial);
  const start = useRef<[number, number] | null>(null);
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let u: string | null = null;
    setUrl(null);
    api.docImportSourceUrl(importId, page).then((x) => { u = x; setUrl(x); }).catch(() => undefined);
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [importId, page]);
  const at = (ev: React.PointerEvent): [number, number] => {
    const r = area.current!.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))];
  };
  return (
    <Dialog wide title={t("import.figure.adjust")} sub={t("import.figure.help")} labelledBy="crop-title" onClose={onCancel}
      footer={<>
        <Button variant="text" disabled={!box} onClick={() => setBox(null)}>{t("asst.handwrite.clear")}</Button>
        <Button variant="secondary" onClick={onCancel}>{t("import.figure.cancel")}</Button>
        <Button disabled={!box || box[2] < 0.02 || box[3] < 0.02} onClick={() => box && onApply(box, page)}>{t("import.figure.apply")}</Button>
      </>}>
      {pages > 1 && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => { setPage(page - 1); setBox(null); }}>{t("import.page.prev")}</Button>
          <span className="font-semibold text-ink">{fill(t("import.page.of"), { n: String(page), m: String(pages) })}</span>
          <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => { setPage(page + 1); setBox(null); }}>{t("import.page.next")}</Button>
        </div>
      )}
      <div className={cx(dropZoneClass, "p-2")}>
        {/* la page reste dans son sens d'origine : le cadre se dessine sur l'image, pas sur le texte */}
        <div ref={area} dir="ltr" className="relative mx-auto w-fit cursor-crosshair touch-none select-none"
          onPointerDown={(ev) => { const p = at(ev); start.current = p; setBox([p[0], p[1], 0, 0]); (ev.target as Element).setPointerCapture?.(ev.pointerId); }}
          onPointerMove={(ev) => { if (!start.current) return; const [x0, y0] = start.current; const [x1, y1] = at(ev);
            setBox([Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)]); }}
          onPointerUp={() => { start.current = null; }}>
          {/* page entière visible avec les boutons : hauteur limitée, le cadre suit la taille affichée */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {url ? <img src={url} alt="" className="block max-h-[52vh] w-auto max-w-full rounded-[10px]" draggable={false} /> : <div className="h-64 w-80 max-w-full animate-pulse rounded-[10px] bg-unmeasured" />}
          {box && box[2] > 0 && box[3] > 0 && (
            <div className="pointer-events-none absolute border-2 border-action bg-action/10"
              style={{ left: `${box[0] * 100}%`, top: `${box[1] * 100}%`, width: `${box[2] * 100}%`, height: `${box[3] * 100}%` }} />
          )}
        </div>
      </div>
    </Dialog>
  );
}
