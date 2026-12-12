"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, ErrorPanel, Loading, PageHeader, StatusPill, cx } from "@/components/ui";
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
    <div>
      <PageHeader eyebrow={t("imp.eyebrow")} title={t("imp.title")} subtitle={t("imp.subtitle")} />

      <label className="mb-6 block max-w-xs text-sm text-sand-500">
        {t("imp.subject")}
        <select value={subject} onChange={(e) => setSubject(e.target.value)}
          className="mt-1 min-h-[44px] w-full rounded-xl border border-sand-300 bg-white px-3 text-[15px] text-sand-800">
          {subjects.map((s) => <option key={s.code} value={s.code}>{name(s)}</option>)}
        </select>
      </label>

      <div className="grid gap-6 lg:grid-cols-2">
        <UploadCard mode="file" subject={subject} accept={caps.file_types.join(",")}
          title={t("imp.file.title")} help={t("imp.file.help")} />
        <UploadCard mode="ai" subject={subject} accept={caps.document_types.join(",")}
          title={t("imp.doc.title")} help={t("imp.doc.help")} disabledNote={caps.ai_available ? null : t("imp.doc.off")} />
      </div>

      <h2 className="mb-3 mt-10 text-lg font-semibold text-sand-800">{t("imp.history")}</h2>
      {rows.length === 0 ? (
        <p className="text-[15px] text-sand-500">{t("imp.none")}</p>
      ) : (
        <ul className="rounded-2xl bg-white px-6 ring-1 ring-sand-200">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-sand-200 py-4 first:border-0">
              <Link href={`/super/imports/${r.id}`} className="text-[15px] font-semibold text-brand-600 hover:underline">{r.filename}</Link>
              <span className="text-sm text-sand-500">{name(r.subject)} · {t(r.source === "ai" ? "imp.source.ai" : "imp.source.file")}
                {r.created_at ? ` · ${formatDate(r.created_at, lang)}` : ""}</span>
              <span className="text-sm tabular-nums text-sand-800">
                {fill(t("imp.counts"), { c: r.counts.competencies, p: r.counts.prerequisites, i: r.counts.items })}
              </span>
              <span className="ms-auto flex gap-2">
                <StatusPill tone={r.status === "published" ? "teal" : r.status === "draft" ? "navy" : "neutral"}>
                  {t(`imp.status.${r.status}` as "imp.status.draft")}
                </StatusPill>
                {r.status === "draft" && (
                  <StatusPill tone={r.n_errors ? "amber" : "teal"}>
                    {r.n_errors ? fill(t("imp.errors"), { n: r.n_errors }) : t("imp.ready")}
                  </StatusPill>
                )}
              </span>
            </li>
          ))}
        </ul>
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
  return (
    <section className={cx("rounded-2xl bg-white p-6 ring-1 ring-sand-200", off && "opacity-70")}>
      <h2 className="text-[17px] font-semibold text-sand-800">{title}</h2>
      <p className="mt-1 text-[15px] text-sand-500">{help}</p>
      {off ? (
        <>
          <p className="mt-4 text-[15px] font-semibold text-sand-800">{disabledNote}</p>
          <Link href="/super/ai" className="mt-2 inline-block text-[15px] font-semibold text-brand-600 hover:underline">{t("ai.setup")}</Link>
        </>
      ) : (
        <>
          <input ref={input} type="file" accept={accept} className="sr-only" aria-label={`${title} · ${t("imp.choose")}`}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={() => input.current?.click()}>{t("imp.choose")}</Button>
            <span className="text-sm text-sand-800" dir="ltr">{file?.name ?? ""}</span>
          </div>
          {err && <p className="mt-3 text-sm text-sand-800">{err}</p>}
          <Button className="mt-4" disabled={!file || busy} onClick={submit}>
            {busy && mode === "ai" ? t("imp.reading") : t("imp.create")}
          </Button>
        </>
      )}
    </section>
  );
}
