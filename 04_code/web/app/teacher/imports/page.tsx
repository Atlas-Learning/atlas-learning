"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { BackLink } from "@/components/BackLink";
import { Button, ErrorPanel, PageHeader, StatusPill, type StatusTone } from "@/components/ui";
import { api } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";
import type { DocImport, DocImportCaps } from "@/lib/types";

// Phase I, I3 · chaîne de dépôt : l'enseignant dépose ce qu'il a (photo de page, PDF, Word, texte,
// CSV, JSON) ; Atlas en tire un brouillon d'exercices rattachés à la carte, relu avant publication.
export default function ImportsPage() {
  return (
    <AppShell>
      <Imports />
    </AppShell>
  );
}

const INPUT = "min-h-[44px] w-full rounded-xl bg-white px-4 py-2.5 text-[15px] text-sand-800 ring-1 ring-sand-300 outline-none focus:ring-2 focus:ring-brand-600";
const TONE: Record<DocImport["status"], StatusTone> = { ready: "amber", published: "teal", discarded: "neutral", failed: "neutral" };

function Imports() {
  const { t, lang } = useLang();
  const me = useMe();
  const router = useRouter();
  const schools = useMemo(() => {
    const ids = new Map<string, string>();
    (me?.classrooms ?? []).forEach((c) => ids.set(c.school_id, me?.schools.find((s) => s.id === c.school_id)?.name ?? ""));
    (me?.department_scopes ?? []).forEach((d) => ids.set(d.school_id, me?.schools.find((s) => s.id === d.school_id)?.name ?? ""));
    return Array.from(ids.entries()).map(([id, name]) => ({ id, name }));
  }, [me]);
  const subjects = useMemo(() => {
    const set = new Set<string>((me?.classrooms ?? []).map((c) => c.subject ?? "MATH"));
    if (set.size === 0) set.add("MATH");
    return Array.from(set).sort((a, b) => (a === "MATH" ? -1 : b === "MATH" ? 1 : a.localeCompare(b)));
  }, [me]);
  const [schoolId, setSchoolId] = useState("");
  const [subject, setSubject] = useState("MATH");
  const [names, setNames] = useState<Record<string, { en: string; ar: string }>>({});
  const [caps, setCaps] = useState<DocImportCaps | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<DocImport[] | null>(null);

  useEffect(() => { if (!schoolId && schools[0]) setSchoolId(schools[0].id); }, [schools, schoolId]);
  useEffect(() => { if (!subjects.includes(subject)) setSubject(subjects[0]); }, [subjects, subject]);
  useEffect(() => {
    api.subjectNames().then((r) => setNames(Object.fromEntries(r.subjects.map((x) => [x.code, { en: x.name_en, ar: x.name_ar }])))).catch(() => undefined);
    api.docImports().then((r) => setHistory(r.imports)).catch(() => setHistory([]));
  }, []);
  useEffect(() => { if (schoolId) api.docImportCaps(schoolId).then(setCaps).catch(() => setCaps(null)); }, [schoolId]);

  const accept = caps ? [...caps.formats.structured, ...(caps.ai ? caps.formats.ai : [])].map((x) => `.${x}`).join(",") : ".csv,.json";

  async function submit() {
    if (!file || !schoolId) return;
    setBusy(true);
    setError(null);
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      let bin = "";
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...Array.from(buf.subarray(i, i + 0x8000)));
      const imp = await api.docImportCreate({ school_id: schoolId, subject, filename: file.name, data_base64: btoa(bin) });
      router.push(`/teacher/imports/${imp.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const subjectName = (c: string) => (lang === "ar" ? names[c]?.ar : names[c]?.en) ?? c;
  return (
    <div className="max-w-3xl">
      <BackLink href="/teacher/lessons">{t("nav.exercises")}</BackLink>
      <PageHeader title={t("import.title")} subtitle={t("import.subtitle")} />
      <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
        <div className="grid gap-4 sm:grid-cols-2">
          {schools.length > 1 && (
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-sand-700">{t("import.school")}</span>
              <select id="imp-school" value={schoolId} onChange={(e) => setSchoolId(e.target.value)} className={INPUT}>
                {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          )}
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-sand-700">{t("import.subject")}</span>
            <select id="imp-subject" value={subject} onChange={(e) => setSubject(e.target.value)} className={INPUT}>
              {subjects.map((c) => <option key={c} value={c}>{subjectName(c)}</option>)}
            </select>
          </label>
        </div>
        <label className="mt-5 block">
          <span className="mb-1.5 block text-sm font-semibold text-sand-700">{t("import.file")}</span>
          <input id="imp-file" type="file" accept={accept} onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-sand-700 file:me-4 file:rounded-xl file:border-0 file:bg-brand-50 file:px-4 file:py-2.5 file:font-semibold file:text-brand-700" />
          <span className="mt-2 block text-sm text-sand-500">{fill(t("import.file.help"), { mb: String(caps?.max_mb ?? 20) })}</span>
        </label>
        {caps && (
          <p className="mt-4 rounded-xl bg-sand-50 px-4 py-3 text-sm text-sand-600">
            {caps.ai ? t("import.ai.on") : t(`import.ai.off.${caps.ai_reason ?? "no_key"}` as DictKey)}
          </p>
        )}
        {error && <div className="mt-4"><ErrorPanel detail={error} /></div>}
        <div className="mt-5 flex items-center gap-4">
          <Button onClick={submit} disabled={!file || !schoolId || busy}>{t("import.submit")}</Button>
          {busy && <span className="text-sm text-sand-500" role="status">{t("import.reading")}</span>}
        </div>
      </section>

      <h2 className="mt-10 text-lg font-semibold text-sand-800">{t("import.history")}</h2>
      {history && history.length === 0 && <p className="mt-2 text-sm text-sand-500">{t("import.history.empty")}</p>}
      {history && history.length > 0 && (
        <ul className="mt-3 rounded-2xl bg-white px-6 ring-1 ring-sand-200">
          {history.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-sand-100 py-4 last:border-0">
              <div className="min-w-0">
                <Link href={`/teacher/imports/${h.id}`} className="font-semibold text-brand-700 hover:underline">
                  <bdi>{h.filename}</bdi>
                </Link>
                <p className="mt-0.5 text-sm text-sand-500">
                  {subjectName(h.subject)} · {fill(t("import.summary"), {
                    total: String(h.summary.total), ready: String(h.summary.ready),
                    duplicates: String(h.summary.duplicates), unmapped: String(h.summary.unmapped) })}
                </p>
              </div>
              <StatusPill tone={TONE[h.status]}>{t(`import.status.${h.status}` as DictKey)}</StatusPill>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
