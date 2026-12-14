"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, EmptyState, ErrorPanel, Loading, PageHeader, StatusPill, buttonClass, cx } from "@/components/ui";
import { Icon } from "@/components/ds/Icon";
import { Field, INPUT, Inline, Panel, Row, Rows } from "@/components/atlas/kit";
import { api, ApiError, type CurriculumImportRow, type ImportCaps, type SuperSubject } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { fill } from "@/lib/i18n";
import { readB64 } from "@/lib/files";

// F5 · Import de programmes (super admin) : un fichier structuré ou un document lu par l'IA
// devient un BROUILLON, revu sur /super/imports/[id] puis publié. Rien n'atteint les élèves avant.
export default function ImportsPage() {
  return (
    <AppShell>
      <ImportsView />
    </AppShell>
  );
}

function ImportsView() {
  const { t, lang } = useLang();
  const [subjects, setSubjects] = useState<SuperSubject[] | null>(null);
  const [caps, setCaps] = useState<ImportCaps | null>(null);
  const [rows, setRows] = useState<CurriculumImportRow[] | null>(null);
  const [subject, setSubject] = useState("MATH");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.superSubjects().then((r) => {
      setSubjects(r.subjects);
      const empty = r.subjects.find((s) => s.n_skills === 0);
      if (empty) setSubject(empty.code);
    }).catch((e) => setError(e.message));
    api.importCaps().then(setCaps).catch((e) => setError(e.message));
    api.imports().then((r) => setRows(r.imports)).catch((e) => setError(e.message));
  }, []);

  if (error) return <ErrorPanel detail={error} />;
  if (!subjects || !caps || !rows) return <Loading label={t("common.loading")} />;
  const name = (s: { name_en: string; name_ar: string }) => (lang === "ar" ? s.name_ar : s.name_en);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader eyebrow={t("imp.eyebrow")} title={t("imp.title")} subtitle={t("imp.subtitle")} />

      <Field label={t("imp.subject")} className="-mt-5 max-w-xs">
        <select value={subject} onChange={(e) => setSubject(e.target.value)} className={INPUT}>
          {subjects.map((s) => <option key={s.code} value={s.code}>{name(s)}</option>)}
        </select>
      </Field>

      <div className="grid gap-5 lg:grid-cols-2">
        <UploadCard mode="file" subject={subject} accept={caps.file_types.join(",")}
          title={t("imp.file.title")} help={t("imp.file.help")} />
        <UploadCard mode="ai" subject={subject} accept={caps.document_types.join(",")}
          title={t("imp.doc.title")} help={t("imp.doc.help")} disabledNote={caps.ai_available ? null : t("imp.doc.off")} />
      </div>

      {rows.length === 0 ? (
        <EmptyState art="noResults" title={t("imp.history")} body={t("imp.none")} />
      ) : (
        <Panel title={t("imp.history")}>
          <Rows>
            {rows.map((r) => (
              <Row key={r.id}>
                <div className="min-w-0 flex-[1_1_280px]">
                  <Link href={`/super/imports/${r.id}`} className="font-semibold text-action hover:underline" dir="ltr">{r.filename}</Link>
                  <p className="text-sm text-ink-muted">
                    {name(r.subject)} · {t(r.source === "ai" ? "imp.source.ai" : "imp.source.file")}
                    {r.created_at ? ` · ${formatDate(r.created_at, lang)}` : ""}
                    {" · "}<span className="tabular-nums">{fill(t("imp.counts"), { c: r.counts.competencies, p: r.counts.prerequisites, i: r.counts.items })}</span>
                  </p>
                </div>
                <span className="flex flex-wrap gap-2">
                  <StatusPill tone={r.status === "published" ? "teal" : r.status === "draft" ? "navy" : "neutral"}>
                    {t(`imp.status.${r.status}` as "imp.status.draft")}
                  </StatusPill>
                  {r.status === "draft" && (
                    <StatusPill tone={r.n_errors ? "amber" : "teal"}>
                      {r.n_errors ? fill(t("imp.errors"), { n: r.n_errors }) : t("imp.ready")}
                    </StatusPill>
                  )}
                </span>
              </Row>
            ))}
          </Rows>
        </Panel>
      )}
    </div>
  );
}

function UploadCard({ mode, subject, accept, title, help, disabledNote }: {
  mode: "file" | "ai"; subject: string; accept: string; title: string; help: string; disabledNote?: string | null;
}) {
  const { t } = useLang();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const off = !!disabledNote;
  const submit = async () => {
    if (!file) return;
    setBusy(true); setErr(null);
    try {
      const body = { subject, filename: file.name, content_b64: await readB64(file) };
      const d = mode === "ai" ? await api.importDocument(body) : await api.importFile(body);
      router.push(`/super/imports/${d.id}`);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : String(e));
      setBusy(false);
    }
  };
  // Zone de dépôt (maquette « SuperImports ») : contour en pointillés ; on choisit un fichier ou on
  // le dépose, puis on crée le brouillon. Sans IA, la carte l'explique et renvoie au réglage.
  return (
    <section aria-label={title}
      onDragOver={(e) => { if (!off) e.preventDefault(); }}
      onDrop={(e) => { if (off) return; e.preventDefault(); setFile(e.dataTransfer.files?.[0] ?? null); }}
      className={cx("flex flex-col items-center gap-2.5 rounded-3xl border-2 border-dashed bg-surface px-6 py-6 text-center", off ? "border-line" : "border-brand-300")}>
      <Icon name="download" size={36} className={off ? "text-ink-muted" : "text-action"} />
      <h2 className="font-display text-xl font-bold text-ink">{title}</h2>
      <p className="max-w-md text-ink-muted">{help}</p>
      {off ? (
        <>
          <p className="font-semibold text-ink">{disabledNote}</p>
          <Link href="/super/ai" className={buttonClass("secondary")}>{t("ai.setup")}</Link>
        </>
      ) : (
        <>
          <input ref={input} type="file" accept={accept} className="sr-only" aria-label={`${title} · ${t("imp.choose")}`}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          {file && <p className="font-semibold text-ink" dir="ltr">{file.name}</p>}
          {err && <Inline tone="error">{err}</Inline>}
          <div className="mt-1 flex flex-wrap items-center justify-center gap-3">
            <Button variant="secondary" onClick={() => input.current?.click()}>{t("imp.choose")}</Button>
            {file && (
              <Button disabled={busy} onClick={submit}>
                {busy && mode === "ai" ? t("imp.reading") : t("imp.create")}
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
