"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { BackLink } from "@/components/BackLink";
import { Button, ErrorPanel, PageHeader, buttonClass, cx } from "@/components/ui";
import { api } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";
import type { AssistantThread, DocImportCaps } from "@/lib/types";

// Phase I, I6 · assistant d'exercices. Conversation ÉCRITE : la demande se tape, se dicte
// (transcription du navigateur, aucune voix d'IA) ou s'écrit à la main (image lue par l'IA).
// Le brouillon se relit et se publie sur l'écran des dépôts (I3).
export default function AssistantPage() {
  return (
    <AppShell>
      <Assistant />
    </AppShell>
  );
}

const INPUT = "min-h-[44px] w-full rounded-xl bg-white px-4 py-2.5 text-[15px] text-sand-800 ring-1 ring-sand-300 outline-none focus:ring-2 focus:ring-brand-600";

type SpeechRec = { lang: string; continuous: boolean; interimResults: boolean; start: () => void; stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null };

function speechCtor(): (new () => SpeechRec) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

async function toB64(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...Array.from(buf.subarray(i, i + 0x8000)));
  return btoa(bin);
}

function Assistant() {
  const { t, lang } = useLang();
  const me = useMe();
  const classes = useMemo(() => me?.classrooms ?? [], [me]);
  const [classId, setClassId] = useState("");
  const [thread, setThread] = useState<AssistantThread | null>(null);
  const [caps, setCaps] = useState<DocImportCaps | null>(null);
  const [text, setText] = useState("");
  const [via, setVia] = useState<"typed" | "dictated" | "handwritten">("typed");
  const [file, setFile] = useState<File | null>(null);
  const [hand, setHand] = useState<string | null>(null);
  const [handOpen, setHandOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<SpeechRec | null>(null);
  const canDictate = !!speechCtor();
  const cls = classes.find((c) => c.id === classId);

  useEffect(() => { if (!classId && classes[0]) setClassId(classes[0].id); }, [classes, classId]);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("thread");
    if (id) api.assistantThread(id).then(setThread).catch(() => undefined);
  }, []);
  useEffect(() => { if (cls) api.docImportCaps(cls.school_id).then(setCaps).catch(() => setCaps(null)); }, [cls]);

  const toggleDictation = useCallback(() => {
    if (listening) { rec.current?.stop(); return; }
    const Ctor = speechCtor();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = lang === "ar" ? "ar-AE" : "en-GB";
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      let add = "";
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) add += e.results[i][0].transcript;
      if (add) { setText((x) => (x ? `${x} ${add.trim()}` : add.trim())); setVia("dictated"); }
    };
    r.onend = () => setListening(false);
    rec.current = r;
    r.start();
    setListening(true);
  }, [listening, lang]);

  async function send() {
    if (!cls || (!text.trim() && !hand && !file)) return;
    setBusy(true);
    setError(null);
    try {
      let th = thread;
      if (!th) th = await api.assistantStart({ school_id: cls.school_id, subject: cls.subject ?? "MATH", classroom_id: cls.id });
      const out = await api.assistantSend(th.id, {
        text, via: hand && !text.trim() ? "handwritten" : via,
        attachment_name: file?.name, attachment_base64: file ? await toB64(file) : undefined,
        handwriting_png_base64: hand ?? undefined,
      });
      setThread(out);
      window.history.replaceState(null, "", `/teacher/assistant?thread=${out.id}`);
      setText(""); setVia("typed"); setFile(null); setHand(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const aiOff = caps && !caps.ai;
  const atLimit = !!thread && thread.n_turns >= thread.max_turns;
  return (
    <div className="max-w-3xl">
      <BackLink href="/teacher/lessons">{t("nav.exercises")}</BackLink>
      <PageHeader title={t("asst.title")} subtitle={t("asst.subtitle")}
        actions={thread ? <Button variant="secondary" onClick={() => { setThread(null); window.history.replaceState(null, "", "/teacher/assistant"); }}>{t("asst.new")}</Button> : undefined} />

      {!thread && classes.length > 1 && (
        <label className="mb-4 block max-w-xs">
          <span className="mb-1.5 block text-sm font-semibold text-sand-700">{t("asst.class")}</span>
          <select id="asst-class" value={classId} onChange={(e) => setClassId(e.target.value)} className={INPUT}>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      )}
      {aiOff && (
        <p className="mb-4 rounded-xl bg-sand-100 px-4 py-3 text-sm text-sand-700">{t(`import.ai.off.${caps!.ai_reason ?? "no_key"}` as DictKey)}</p>
      )}
      {/* retours test 3 : sans IA, aucune zone de demande (même grisée) : l'écran s'arrête là */}
      {aiOff ? null : <>

      <section aria-live="polite" className="space-y-3">
        {(thread?.messages ?? []).length === 0 && <p className="text-sm text-sand-500">{t("asst.empty")}</p>}
        {(thread?.messages ?? []).map((m, i) => (
          <div key={i} className={cx("max-w-[85%] rounded-2xl px-4 py-3 text-[15px]",
            m.role === "teacher" ? "ms-auto bg-brand-50 text-sand-800" : "bg-white text-sand-800 ring-1 ring-sand-200")}>
            <p className="mb-1 text-xs font-semibold text-sand-500">
              {m.role === "teacher" ? t("asst.you") : t("asst.bot")}
              {m.via && m.via !== "typed" ? ` · ${t(`asst.via.${m.via}` as DictKey)}` : ""}
              {m.attachment ? ` · ${m.attachment}` : ""}
              {m.handwriting && m.text ? ` · ${t("asst.handwrite.attached")}` : ""}
            </p>
            <p className="whitespace-pre-wrap" dir="auto">{m.text || (m.handwriting ? t("asst.handwrite.attached") : "")}</p>
          </div>
        ))}
        {busy && <p className="text-sm text-sand-500" role="status">{t("asst.thinking")}</p>}
      </section>

      {thread?.draft && thread.draft.status === "ready" && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white px-5 py-4 ring-1 ring-sand-200">
          <div>
            <p className="font-semibold text-sand-800">{fill(t("asst.draft"), { n: thread.draft.summary.total })}</p>
            <p className="text-sm text-sand-500">{t("asst.draft.note")}</p>
          </div>
          <Link href={`/teacher/imports/${thread.draft.id}`} className={buttonClass("primary")}>{t("asst.draft.review")}</Link>
        </div>
      )}

      {error && <div className="mt-4"><ErrorPanel detail={error} /></div>}
      {atLimit ? <p className="mt-5 text-sm text-sand-600">{t("asst.limit")}</p> : (
        <div className="mt-5 rounded-2xl bg-white p-4 ring-1 ring-sand-200">
          <textarea id="asst-input" rows={3} value={text} dir="auto" placeholder={t("asst.placeholder")}
            onChange={(e) => { setText(e.target.value); if (via === "dictated" && !listening) setVia("dictated"); }}
            className={cx(INPUT, "resize-y")} disabled={!!aiOff} />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {canDictate && (
              <button type="button" onClick={toggleDictation} disabled={!!aiOff} aria-pressed={listening}
                className={cx(buttonClass("secondary"), listening && "ring-2 ring-brand-600")}>
                {listening ? t("asst.dictate.stop") : t("asst.dictate")}
              </button>
            )}
            <button type="button" onClick={() => setHandOpen(true)} disabled={!!aiOff} className={buttonClass("secondary")}>{t("asst.handwrite")}</button>
            <label className={cx(buttonClass("secondary"), "cursor-pointer", aiOff && "pointer-events-none opacity-50")}>
              {t("asst.attach")}
              <input type="file" className="sr-only" accept=".png,.jpg,.jpeg,.webp,.pdf,.docx,.txt,.md"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
            <span className="ms-auto" />
            <Button onClick={send} disabled={busy || !!aiOff || (!text.trim() && !hand && !file)}>{t("asst.send")}</Button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2 text-sm">
            {file && <Chip onRemove={() => setFile(null)} label={file.name} remove={t("asst.remove")} />}
            {hand && <Chip onRemove={() => setHand(null)} label={t("asst.handwrite.attached")} remove={t("asst.remove")} />}
          </div>
          {canDictate && <p className="mt-2 text-xs text-sand-500">{t("asst.dictate.note")}</p>}
        </div>
      )}
      {handOpen && <HandPad onCancel={() => setHandOpen(false)} onUse={(png) => { setHand(png); setHandOpen(false); }} />}
      </>}
    </div>
  );
}

function Chip({ label, onRemove, remove }: { label: string; onRemove: () => void; remove: string }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-sand-100 px-3 py-1 text-sand-700">
      <bdi>{label}</bdi>
      <button type="button" onClick={onRemove} className="font-semibold text-brand-700 hover:underline">{remove}</button>
    </span>
  );
}

/** Pavé d'écriture à la main : doigt, stylet ou souris ; l'image est envoyée à l'IA qui la lit. */
function HandPad({ onCancel, onUse }: { onCancel: () => void; onUse: (pngBase64: string) => void }) {
  const { t } = useLang();
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.strokeStyle = "#1b1a17";
    const onKey = (ev: KeyboardEvent) => { if (ev.key === "Escape") onCancel(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
  const pos = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return [(e.clientX - r.left) * (ref.current!.width / r.width), (e.clientY - r.top) * (ref.current!.height / r.height)];
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-sand-900/40 p-4" role="dialog" aria-modal="true" aria-label={t("asst.handwrite")}>
      <div className="w-full max-w-2xl rounded-2xl bg-white p-5">
        <p className="mb-3 text-sm text-sand-600">{t("asst.handwrite.help")}</p>
        <canvas ref={ref} width={900} height={420} dir="ltr" className="w-full touch-none rounded-xl ring-1 ring-sand-300"
          onPointerDown={(e) => { drawing.current = true; const [x, y] = pos(e); const c = ref.current!.getContext("2d")!; c.beginPath(); c.moveTo(x, y); (e.target as Element).setPointerCapture?.(e.pointerId); }}
          onPointerMove={(e) => { if (!drawing.current) return; const [x, y] = pos(e); const c = ref.current!.getContext("2d")!; c.lineTo(x, y); c.stroke(); setDirty(true); }}
          onPointerUp={() => { drawing.current = false; }} />
        <div className="mt-4 flex flex-wrap gap-3">
          <Button disabled={!dirty} onClick={() => onUse(ref.current!.toDataURL("image/png").split(",")[1])}>{t("asst.handwrite.use")}</Button>
          <Button variant="secondary" onClick={() => { const c = ref.current!; const x = c.getContext("2d")!; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); setDirty(false); }}>{t("asst.handwrite.clear")}</Button>
          <Button variant="secondary" onClick={onCancel}>{t("import.figure.cancel")}</Button>
        </div>
      </div>
    </div>
  );
}
