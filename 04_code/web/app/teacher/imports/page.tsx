"use client";

import { OutOfCredits } from "@/components/credits/OutOfCredits";
import { refreshCredits, useCredits, type CreditGap } from "@/lib/credits";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell, lastClassSubject, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { BackLink } from "@/components/BackLink";
import { Button, KitArtImage, PageHeader, StatusPill, buttonClass, cx, type StatusTone } from "@/components/ui";
import Link from "next/link";
import { Banner, Field, FormError, ListRow, Panel, PanelTitle, Select, dropZoneClass, inputClass, textareaClass } from "@/components/teacher-tools/kit";
import { Icon } from "@/components/ds/Icon";
import { api, ApiError } from "@/lib/api";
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

/**
 * J5 · Mode sans connecteur : une consigne à copier dans n'importe quel assistant, sa réponse à
 * coller ici. Même brouillon et mêmes contrôles qu'un fichier déposé ; aucune IA côté Atlas.
 */
function PasteFromAssistant({ schoolId, subject }: { schoolId: string; subject: string }) {
  const { t } = useLang();
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DictKey | null>(null);
  const copy = async () => {
    setError(null);
    try {
      const { brief } = await api.assistantBrief(schoolId, subject);
      await navigator.clipboard.writeText(brief);
      setCopied(true);
    } catch { setCopied(false); setError("cn.error"); }
  };
  const check = async () => {
    if (!text.trim()) { setError("cn.paste.err.empty"); return; }
    setBusy(true); setError(null);
    try {
      const imp = await api.docImportPaste({ school_id: schoolId, subject, title, text });
      router.push(`/teacher/imports/${imp.id}`);
    } catch (e) {
      const reason = e instanceof ApiError ? e.reason : null;
      setError(reason && ["not_json", "empty", "too_many", "no_skills", "too_long"].includes(reason) ? (`cn.paste.err.${reason}` as DictKey) : "cn.error");
      setBusy(false);
    }
  };
  return (
    <Panel className="mt-5">
      <PanelTitle sub={t("cn.paste.sub")}>{t("cn.paste.title")}</PanelTitle>
      <ol className="mt-3 flex list-decimal flex-col gap-4 ps-6 text-ink">
        <li>
          <p>{t("cn.paste.1")}</p>
          <Button variant="secondary" className="mt-2" onClick={copy}>{t(copied ? "cn.paste.copied" : "cn.paste.copy")}</Button>
          <span role="status" className="sr-only">{copied ? t("cn.paste.copied") : ""}</span>
        </li>
        <li>
          <p>{t("cn.paste.2")}</p>
          <div className="mt-2 flex flex-col gap-3">
            <Field label={t("cn.paste.label")} htmlFor="paste-text">
              <textarea id="paste-text" dir="auto" rows={6} value={text} onChange={(e) => setText(e.target.value)}
                className={cx(textareaClass, "font-mono text-sm")} />
            </Field>
            <Field label={t("cn.paste.name")} htmlFor="paste-title" className="max-w-md">
              <input id="paste-title" dir="auto" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
            </Field>
            {error && <FormError>{t(error)}</FormError>}
            <div><Button onClick={check} disabled={busy}>{t("cn.paste.check")}</Button></div>
          </div>
        </li>
      </ol>
      <p className="mt-4"><Link href="/teacher/connector" className="font-semibold text-action hover:underline">{t("cn.paste.connect")}</Link></p>
    </Panel>
  );
}

const TONE: Record<DocImport["status"], StatusTone> = { ready: "navy", published: "teal", discarded: "neutral", failed: "neutral" };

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
  const [over, setOver] = useState(false);   // habillage : un fichier survole la zone de dépôt
  // K6 : un document lu par l'IA coûte des crédits ; un fichier structuré (CSV, JSON) est gratuit.
  const credits = useCredits();
  const [gap, setGap] = useState<CreditGap | null>(null);

  useEffect(() => { if (!schoolId && schools[0]) setSchoolId(schools[0].id); }, [schools, schoolId]);
  // retours test 4 : la matière de la dernière classe ouverte, pas la première par ordre alphabétique
  const subjectInit = useRef(false);
  useEffect(() => {
    if (!me) return;
    const last = lastClassSubject(me);
    if (!subjectInit.current && last && subjects.includes(last)) { subjectInit.current = true; setSubject(last); return; }
    // retours test 5 (V24) : forme fonctionnelle — en développement l'effet tourne deux fois et
    // la valeur lue ici pouvait être l'ancienne, ce qui remettait la première matière (Arabic)
    setSubject((cur) => (subjects.includes(cur) ? cur : subjects[0]));
  }, [subjects, me]);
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
      if (e instanceof ApiError && e.status === 402 && e.data) setGap(e.data as unknown as CreditGap);
      else setError((e as Error).message);
      setBusy(false);
      refreshCredits();
    }
  }
  const ext = file ? (file.name.split(".").pop() ?? "").toLowerCase() : "";
  const byAi = !!file && !!caps?.ai && (caps.formats.ai as string[]).some((x) => x.replace(/^\./, "") === ext);
  const pays = !!credits?.applies && byAi;
  const cost = pays ? credits!.prices.document : 0;
  const short = pays && credits!.total < cost;

  const subjectName = (c: string) => (lang === "ar" ? names[c]?.ar : names[c]?.en) ?? c;
  return (
    <div>
      <BackLink href="/teacher/lessons">{t("nav.exercises")}</BackLink>
      <PageHeader title={t("import.title")} subtitle={t("import.subtitle")} />

      <section aria-label={t("import.file")}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) setFile(f); }}
        className={cx(dropZoneClass, "flex flex-col items-center gap-3 px-5 py-7 text-center", over ? "!bg-action-tint" : "!bg-surface")}>
        <Icon name="download" size={36} className="text-action" />
        <h2 className="font-display text-xl font-bold text-ink">{file ? <bdi>{file.name}</bdi> : t("tt.import.drop")}</h2>
        <p className="max-w-xl text-sm text-ink-muted">{fill(t("import.file.help"), { mb: String(caps?.max_mb ?? 20) })}</p>
        <label className={cx(buttonClass("secondary"), "cursor-pointer")}>
          {file ? t("tt.import.change") : t("tt.import.choose")}
          <input id="imp-file" type="file" accept={accept} className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <div className="mt-1 flex w-full max-w-xl flex-wrap items-end justify-center gap-4 text-start">
          {schools.length > 1 && (
            <Field label={t("import.school")} className="flex-[1_1_200px]">
              <Select id="imp-school" value={schoolId} onChange={(e) => setSchoolId(e.target.value)}>
                {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
          )}
          <Field label={t("import.subject")} className="flex-[1_1_200px]">
            <Select id="imp-subject" value={subject} onChange={(e) => setSubject(e.target.value)}>
              {subjects.map((c) => <option key={c} value={c}>{subjectName(c)}</option>)}
            </Select>
          </Field>
          <Button onClick={submit} disabled={!file || !schoolId || busy || (short && credits!.total > 0)}>
            {t("import.submit")}
            {pays && <span className="num ms-2 rounded-full bg-white/20 px-2 py-0.5 text-[13px] font-semibold">{fill(t("cr.cost.n"), { n: cost })}</span>}
          </Button>
        </div>
        {pays && !gap && (
          <p className="text-sm text-ink" role="status">
            {short ? fill(t("cr.short"), { need: cost, have: credits!.total })
              : fill(t("cr.line.doc"), { cost, n: credits!.total, left: credits!.total - cost })}
          </p>
        )}
        {busy && <StatusPill tone="amber"><span role="status">{t("import.reading")}</span></StatusPill>}
        {error && <FormError className="text-start">{error}</FormError>}
      </section>
      {gap && <OutOfCredits gap={gap} kind="document" onKeep={() => setGap(null)} />}
      {credits?.applies && <p className="mt-3 text-sm text-ink-muted">{fill(t("cr.doc.note"), { n: credits.prices.document })}</p>}
      {caps && (
        caps.ai
          ? <p className="mt-3 text-sm text-ink-muted">{t("import.ai.on")}</p>
          : <Banner tone="neutral" className="mt-3">{t(`import.ai.off.${caps.ai_reason ?? "no_key"}` as DictKey)}</Banner>
      )}

      {schoolId && <PasteFromAssistant schoolId={schoolId} subject={subject} />}

      <Panel className={cx("mt-5", history && history.length > 0 && "!pb-1.5")}>
        <PanelTitle>{t("import.history")}</PanelTitle>
        {history && history.length === 0 && (
          <div className="flex flex-col items-center gap-1 pt-1 text-center">
            <KitArtImage art="noResults" className="!h-[120px] !w-[120px]" />
            <p className="text-ink-muted">{t("import.history.empty")}</p>
          </div>
        )}
        {history && history.length > 0 && (
          <ul className="mt-2">
            {history.map((h) => (
              <ListRow key={h.id} href={`/teacher/imports/${h.id}`} title={<bdi>{h.filename}</bdi>}
                detail={<>{subjectName(h.subject)} · {fill(t("import.summary"), {
                  total: String(h.summary.total), ready: String(h.summary.ready),
                  duplicates: String(h.summary.duplicates), unmapped: String(h.summary.unmapped) })}</>}
                end={<StatusPill tone={TONE[h.status]}>{t(`import.status.${h.status}` as DictKey)}</StatusPill>} />
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
