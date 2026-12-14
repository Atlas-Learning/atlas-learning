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
import { Button, ErrorPanel, Loading, PageHeader, StatusPill, buttonClass, cx } from "@/components/ui";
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

const INPUT = "min-h-[40px] w-full rounded-xl bg-white px-3 py-2 text-[15px] text-sand-800 ring-1 ring-sand-300 outline-none focus:ring-2 focus:ring-brand-600";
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

  useEffect(() => {
    api.docImport(importId).then((r) => {
      setImp(r);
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

  return (
    <div className="max-w-4xl">
      <BackLink href="/teacher/imports">{t("import.history")}</BackLink>
      {/* le nom du fichier (souvent latin) est isolé : pas de ponctuation déplacée en arabe */}
      <PageHeader title={<>{t("import.review.title").split("{f}")[0]}<bdi dir="auto">{imp.filename}</bdi>{t("import.review.title").split("{f}")[1] ?? ""}</>}
        subtitle={open ? t("import.review.subtitle") : t("import.closed")} />
      <p className="-mt-2 mb-6 text-sm text-sand-600">
        {fill(t("import.summary"), { total: String(s.total), ready: String(s.ready), duplicates: String(s.duplicates), unmapped: String(s.unmapped) })}
      </p>
      {imp.method === "variants" && imp.requested && imp.requested > s.total && (
        <p className="-mt-4 mb-6 text-sm text-sand-600">
          {fill(t("variants.fewer"), { n: String(s.total), m: String(imp.requested) })}
        </p>
      )}
      {published !== null && (
        <div className="mb-6 rounded-2xl bg-teal-50 px-5 py-4 text-sand-800 ring-1 ring-teal-200" role="status">
          <p className="font-semibold">{published === 1 ? t("import.published.one") : fill(t("import.published"), { n: String(published) })}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Link href="/teacher/lessons" className={buttonClass("primary")}>{t("import.goto.library")}</Link>
            <Link href="/teacher/imports" className={buttonClass("secondary")}>{t("import.new")}</Link>
          </div>
        </div>
      )}
      {error && <div className="mb-4"><ErrorPanel detail={error} /></div>}
      {notice && <p className="mb-4 text-sm font-semibold text-teal-700" role="status">{notice}</p>}

      <ol className="space-y-4">
        {exercises.map((e) => (
          <li key={e.key} className={cx("rounded-2xl bg-white p-5 ring-1", e.include ? "ring-sand-300" : "ring-sand-200 opacity-80")}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <label className="flex items-center gap-2 text-sm font-semibold text-sand-800">
                <input type="checkbox" checked={e.include} disabled={!open} onChange={(ev) => edit(e.key, { include: ev.target.checked })}
                  className="h-5 w-5 accent-brand-700" />
                {t("import.include")}
                {e.page ? <span className="font-normal text-sand-500">· {fill(t("import.page"), { n: String(e.page) })}</span> : null}
              </label>
              <div className="flex flex-wrap gap-2">
                {e.duplicate_of && <StatusPill tone="neutral">{t(`import.duplicate.${e.duplicate_of.kind}` as DictKey)}</StatusPill>}
                <StatusPill tone={e.competency_code ? "navy" : "amber"}>{t(`import.mapping.${e.competency_code ? (dirty[e.key]?.competency_code !== undefined ? "teacher" : e.mapping) : "unmapped"}` as DictKey)}</StatusPill>
              </div>
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-[1fr_220px]">
              <div className="space-y-3">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-sand-500">{t("import.question_en")}</span>
                  <textarea dir="ltr" rows={2} value={e.stem_en} disabled={!open} onChange={(ev) => edit(e.key, { stem_en: ev.target.value })} className={INPUT} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-sand-500">{t("import.question_ar")}</span>
                  <textarea dir="rtl" rows={2} value={e.stem_ar} disabled={!open} onChange={(ev) => edit(e.key, { stem_ar: ev.target.value })} className={cx(INPUT, "font-ar")} />
                </label>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-sand-500">{t("import.format")}</span>
                    <select value={e.answer_format} disabled={!open} onChange={(ev) => edit(e.key, { answer_format: ev.target.value as SchoolItemFormat })} className={INPUT}>
                      {FORMATS.map((f) => <option key={f} value={f}>{t(`builder.format.${f}` as DictKey)}</option>)}
                    </select>
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-sand-500">{t("import.answer")}</span>
                    <input dir="ltr" value={e.answer} disabled={!open} onChange={(ev) => edit(e.key, { answer: ev.target.value })} className={INPUT} />
                  </label>
                </div>
                {e.answer_format === "MCQ" && (
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-sand-500">{t("import.options")}</span>
                    <textarea dir="ltr" rows={Math.max(3, e.options.length)} value={e.options.join("\n")} disabled={!open}
                      onChange={(ev) => edit(e.key, { options: ev.target.value.split("\n") })} className={INPUT} />
                  </label>
                )}
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-sand-500">{t("import.skill")}</span>
                  <select value={e.competency_code} disabled={!open} onChange={(ev) => edit(e.key, { competency_code: ev.target.value })}
                    className={cx(INPUT, !e.competency_code && "ring-gold-400")}>
                    <option value="">{t("import.skill.none")}</option>
                    {[...nodes].sort((a, b) => a.grade - b.grade || label(a).localeCompare(label(b), lang))
                      .map((n) => <option key={n.code} value={n.code}>{label(n)}</option>)}
                  </select>
                </label>
              </div>

              <div>
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-sand-500">{t("import.figure")}</span>
                {e.figure && !dirty[e.key]?.remove_figure ? <Figure figure={e.figure} /> : <div className="rounded-xl border border-dashed border-sand-300 px-3 py-6 text-center text-xs text-sand-400">—</div>}
                {open && imp.can_recrop && (
                  <div className="mt-2 flex flex-col items-start gap-1">
                    <button type="button" className="text-sm font-semibold text-brand-700 hover:underline" onClick={() => setCropKey(e.key)}>
                      {t(e.figure ? "import.figure.adjust" : "import.figure.add")}
                    </button>
                    {e.figure && (
                      <button type="button" className="text-sm font-semibold text-brand-700 hover:underline"
                        onClick={() => save([{ key: e.key, remove_figure: true }])}>{t("import.figure.remove")}</button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {(e.checks ?? []).filter((c) => c.key !== "arabic").length > 0 && (
              <ul className="mt-3 space-y-1">
                {e.checks.filter((c) => c.key !== "arabic").map((c, i) => (
                  <li key={`${c.key}-${i}`} className={cx("text-sm", c.status === "fail" ? "font-semibold text-gold-700" : c.status === "ok" ? "text-teal-700" : "text-sand-500")}>
                    {/* pas de relecteur pour les exercices de l'école (décision du 2026-12-13) */}
                    {(c.key === "answer_computed" && c.status === "info") || (c.key as string) === "answer_reviewer"
                      ? t("import.check.unverified") : checkText(c, t)}
                  </li>
                ))}
              </ul>
            )}
            {open && e.include && reason(e) && <p className="mt-2 text-sm font-semibold text-gold-700">{t(`import.reason.${reason(e)}` as DictKey)}</p>}
            {e.stem_en.includes("$") && <p className="mt-2 text-sm text-sand-600" dir="ltr"><MathText text={e.stem_en} /></p>}
          </li>
        ))}
      </ol>

      {open && (
        <div className="sticky bottom-0 mt-6 flex flex-wrap items-end gap-4 border-t border-sand-200 bg-sand-50/95 py-4 backdrop-blur">
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-sand-700">{t("import.scope")}</span>
            <select id="imp-scope" value={scope} onChange={(ev) => setScope(ev.target.value as typeof scope)} className={INPUT}>
              {(["organization", "department", "private"] as const).map((v) => <option key={v} value={v}>{t(`builder.share.${v}` as DictKey)}</option>)}
            </select>
          </label>
          <Button variant="secondary" disabled={busy || Object.keys(dirty).length === 0}
            onClick={async () => { if (await save()) setNotice(t("import.saved")); }}>{t("import.save")}</Button>
          <Button disabled={busy || ready === 0} onClick={publish}>{ready === 1 ? t("import.publish.one") : fill(t("import.publish"), { n: String(ready) })}</Button>
          {ready === 0 && <span className="text-sm text-sand-500">{t("import.publish.none")}</span>}
          <button type="button" onClick={discard} className="ms-auto text-sm font-semibold text-sand-600 hover:underline">{t("import.discard")}</button>
        </div>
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
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => { if (ev.key === "Escape") onCancel(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
  const at = (ev: React.PointerEvent): [number, number] => {
    const r = area.current!.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))];
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-sand-900/40 p-4" role="dialog" aria-modal="true" aria-label={t("import.figure.adjust")}>
      <div className="max-h-full w-full max-w-3xl overflow-auto rounded-2xl bg-white p-5">
        <p className="mb-3 text-sm text-sand-600">{t("import.figure.help")}</p>
        {pages > 1 && (
          <div className="mb-3 flex items-center gap-3 text-sm">
            <Button variant="secondary" disabled={page <= 1} onClick={() => { setPage(page - 1); setBox(null); }}>{t("import.page.prev")}</Button>
            <span className="font-semibold text-sand-700">{fill(t("import.page.of"), { n: String(page), m: String(pages) })}</span>
            <Button variant="secondary" disabled={page >= pages} onClick={() => { setPage(page + 1); setBox(null); }}>{t("import.page.next")}</Button>
          </div>
        )}
        {/* la page reste dans son sens d'origine : le cadre se dessine sur l'image, pas sur le texte */}
        <div ref={area} dir="ltr" className="relative mx-auto w-fit cursor-crosshair touch-none select-none"
          onPointerDown={(ev) => { const p = at(ev); start.current = p; setBox([p[0], p[1], 0, 0]); (ev.target as Element).setPointerCapture?.(ev.pointerId); }}
          onPointerMove={(ev) => { if (!start.current) return; const [x0, y0] = start.current; const [x1, y1] = at(ev);
            setBox([Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)]); }}
          onPointerUp={() => { start.current = null; }}>
          {/* page entière visible avec les boutons : hauteur limitée, le cadre suit la taille affichée */}
          {url ? <img src={url} alt="" className="block max-h-[60vh] w-auto max-w-full" draggable={false} /> : <div className="h-64 w-96 animate-pulse bg-sand-100" />}
          {box && box[2] > 0 && box[3] > 0 && (
            <div className="pointer-events-none absolute border-2 border-brand-600 bg-brand-600/10"
              style={{ left: `${box[0] * 100}%`, top: `${box[1] * 100}%`, width: `${box[2] * 100}%`, height: `${box[3] * 100}%` }} />
          )}
        </div>
        <div className="mt-4 flex gap-3">
          <Button disabled={!box || box[2] < 0.02 || box[3] < 0.02} onClick={() => box && onApply(box, page)}>{t("import.figure.apply")}</Button>
          <Button variant="secondary" onClick={onCancel}>{t("import.figure.cancel")}</Button>
        </div>
      </div>
    </div>
  );
}
