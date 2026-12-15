"use client";

import { OutOfCredits } from "@/components/credits/OutOfCredits";
import { refreshCredits, renewLabel, useCredits, type CreditGap } from "@/lib/credits";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { BackLink } from "@/components/BackLink";
import { Button, EmptyState, PageHeader, buttonClass, cx } from "@/components/ui";
import { Banner, Dialog, Field, FormColumn, FormError, Panel, Select, dropZoneClass, textareaClass } from "@/components/teacher-tools/kit";
import { Icon } from "@/components/ds/Icon";
import { api, ApiError } from "@/lib/api";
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
  // retours test 4 : par niveau (KG d'abord), puis par nom, comme le sélecteur de l'en-tête
  const classes = useMemo(() => [...(me?.classrooms ?? [])].sort((a, b) => ((a.grade ?? 99) - (b.grade ?? 99))
    || a.name.localeCompare(b.name, undefined, { numeric: true })), [me]);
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
  // K6 : solde de crédits, et ce qui manque quand il ne suffit pas (la demande reste dans le champ).
  const credits = useCredits();
  const [gap, setGap] = useState<CreditGap | null>(null);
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

  // K7 : la demande en cours est gardée dans l'onglet (aller-retour vers l'AI Pass et le paiement).
  useEffect(() => {
    try { const d = window.sessionStorage.getItem("atlas.asst.draft"); if (d) setText(d); } catch { /* stockage indisponible */ }
  }, []);
  useEffect(() => {
    try { if (text) window.sessionStorage.setItem("atlas.asst.draft", text); else window.sessionStorage.removeItem("atlas.asst.draft"); } catch { /* idem */ }
  }, [text]);

  const pays = !!credits?.applies;
  const cost = pays ? (file ? credits!.prices.assistant_file : credits!.prices.assistant) : 0;
  // Contrôle avant l'action : solde insuffisant = bouton inactif et manque chiffré, avant tout appel.
  const short = pays && credits!.total < cost && credits!.total > 0;

  async function send() {
    if (!cls || (!text.trim() && !hand && !file)) return;
    setBusy(true);
    setError(null);
    setGap(null);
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
      if (e instanceof ApiError && e.status === 402 && e.data) setGap(e.data as unknown as CreditGap);
      else setError((e as Error).message);
    } finally {
      setBusy(false);
      refreshCredits();
    }
  }

  const aiOff = caps && !caps.ai;
  const atLimit = !!thread && thread.n_turns >= thread.max_turns;
  const messages = thread?.messages ?? [];
  const tool = (extra?: string | false) => cx(buttonClass("secondary", undefined, "sm"), extra);
  return (
    <FormColumn className="!max-w-[760px]">
      <BackLink href="/teacher/lessons">{t("nav.exercises")}</BackLink>
      <PageHeader guide="hello" title={t("asst.title")} subtitle={t("asst.subtitle")}
        actions={thread ? <Button variant="secondary" onClick={() => { setThread(null); window.history.replaceState(null, "", "/teacher/assistant"); }}>{t("asst.new")}</Button> : undefined} />

      {!thread && classes.length > 1 && (
        <Field label={t("asst.class")} className="mb-5 max-w-xs">
          <Select id="asst-class" value={classId} onChange={(e) => setClassId(e.target.value)}>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
      )}
      {aiOff && (
        <EmptyState art="denied" className="mb-5" title={t(caps!.ai_reason === "no_key" ? "tt.asst.off.title.nokey" : "tt.asst.off.title")} body={t(`import.ai.off.${caps!.ai_reason ?? "no_key"}` as DictKey)} />
      )}
      {/* retours test 3 (U5) : sans IA, aucune zone de demande (même grisée) : l'écran s'arrête là */}
      {aiOff ? null : <>

      <section aria-live="polite" className="flex flex-col gap-3.5">
        {messages.length === 0 && !aiOff && (
          <Panel>
            <p className="text-ink-muted">{t("asst.empty")}</p>
            <p className="mt-3 font-semibold text-ink">{t("tt.asst.examples")}</p>
            <ul className="mt-2 flex flex-col gap-2">
              {(["tt.asst.example.1", "tt.asst.example.2", "tt.asst.example.3"] as const).map((k) => (
                <li key={k}>
                  <button type="button" onClick={() => setText(t(k))}
                    className="flex min-h-[48px] w-full items-center gap-3 rounded-[14px] border-2 border-line bg-surface px-3.5 py-2 text-start text-ink hover:border-brand-200">
                    <Icon name="message" size={18} className="text-action" />
                    <span className="min-w-0">{t(k)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        {messages.map((m, i) => (
          <div key={i} className={cx("max-w-[85%] rounded-[20px] border px-[18px] py-3.5 text-ink",
            m.role === "teacher" ? "ms-auto border-brand-200 bg-action-tint" : "border-line bg-surface")}>
            <p className="mb-1 text-sm font-semibold text-ink-muted">
              {m.role === "teacher" ? t("asst.you") : t("asst.bot")}
              {m.via && m.via !== "typed" ? ` · ${t(`asst.via.${m.via}` as DictKey)}` : ""}
              {m.attachment ? <> · <bdi>{m.attachment}</bdi></> : ""}
              {m.handwriting && m.text ? ` · ${t("asst.handwrite.attached")}` : ""}
            </p>
            <p className="whitespace-pre-wrap" dir="auto">{m.text || (m.handwriting ? t("asst.handwrite.attached") : "")}</p>
          </div>
        ))}
        {busy && (
          <div role="status" className="max-w-[85%] self-start rounded-[20px] border border-line bg-surface px-[18px] py-3.5">
            <p className="mb-1 text-sm font-semibold text-ink-muted">{t("asst.bot")}</p>
            <p className="text-ink-muted">{t("asst.thinking")}</p>
          </div>
        )}
      </section>

      {thread?.draft && thread.draft.status === "ready" && (
        <Panel className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="min-w-0 flex-[1_1_260px]">
            <p className="font-display text-[17px] font-semibold text-ink">{fill(t("asst.draft"), { n: thread.draft.summary.total })}</p>
            <p className="text-sm text-ink-muted">{t("asst.draft.note")}</p>
          </div>
          <Link href={`/teacher/imports/${thread.draft.id}`} className={buttonClass("secondary")}>{t("asst.draft.review")}</Link>
        </Panel>
      )}

      {error && <FormError className="mt-4">{error}</FormError>}
      {gap && <OutOfCredits gap={gap} kind="assistant" copyText={text.trim() || undefined} onKeep={() => setGap(null)} />}
      {!gap && pays && credits!.low && (
        <Banner tone="neutral" className="mt-4">
          <strong className="font-semibold">{fill(t("cr.low.lead"), { n: credits!.total })}</strong>{" "}
          {fill(t("cr.low.body"), { n: credits!.monthly.of, date: renewLabel(credits!.monthly.renews_on, lang) })}
          {credits!.school && <> {t("cr.low.school")}</>}
        </Banner>
      )}
      {atLimit ? <Banner tone="amber" className="mt-5">{t("asst.limit")}</Banner> : (
        <>
        {canDictate && !aiOff && <p className="mt-5 text-sm text-ink-muted">{t("asst.dictate.note")}</p>}
        <div className={cx("z-10 mt-3 pb-4 pt-3 [border-image:linear-gradient(var(--line)_1px,var(--surface)_1px)_fill_0/0/0_100vmax]", !aiOff && "sticky bottom-0")}>
          <textarea id="asst-input" rows={2} value={text} dir="auto" placeholder={t("asst.placeholder")} aria-label={t("asst.title")}
            onChange={(e) => { setText(e.target.value); if (via === "dictated" && !listening) setVia("dictated"); }}
            className={cx(textareaClass, "resize-y !rounded-[20px]")} disabled={!!aiOff} />
          {(file || hand) && (
            <div className="mt-2 flex flex-wrap gap-2">
              {file && <Chip onRemove={() => setFile(null)} label={file.name} remove={t("asst.remove")} />}
              {hand && <Chip onRemove={() => setHand(null)} label={t("asst.handwrite.attached")} remove={t("asst.remove")} />}
            </div>
          )}
          <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
            {canDictate && (
              <button type="button" onClick={toggleDictation} disabled={!!aiOff} aria-pressed={listening}
                className={tool(listening && "!bg-action-tint")}>
                {listening && <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-progress at-blink" />}
                {listening ? t("asst.dictate.stop") : t("asst.dictate")}
              </button>
            )}
            <button type="button" onClick={() => setHandOpen(true)} disabled={!!aiOff} className={tool()}>
              <Icon name="pencil" size={16} />{t("asst.handwrite")}
            </button>
            <label className={tool(aiOff ? "pointer-events-none" : "cursor-pointer")} aria-disabled={aiOff ? true : undefined}>
              <Icon name="link" size={16} />{t("asst.attach")}
              <input type="file" className="sr-only" accept=".png,.jpg,.jpeg,.webp,.pdf,.docx,.txt,.md" disabled={!!aiOff}
                onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
            <span className="ms-auto" />
            <Button onClick={send} disabled={busy || !!aiOff || short || (!text.trim() && !hand && !file)}>
              {t("asst.send")}
              {pays && <span className="num ms-2 rounded-full bg-white/20 px-2 py-0.5 text-[13px] font-semibold">{fill(t(cost === 1 ? "cr.cost.one" : "cr.cost.n"), { n: cost })}</span>}
            </Button>
          </div>
          {pays && (
            <p className="mt-2 text-sm text-ink-muted" role={short ? "status" : undefined}>
              {short ? fill(t("cr.short"), { need: cost, have: credits!.total })
                : fill(t("cr.line.asst"), { n: credits!.total, one: credits!.prices.assistant, file: credits!.prices.assistant_file })}
            </p>
          )}
        </div>
        </>
      )}
      {handOpen && <HandPad onCancel={() => setHandOpen(false)} onUse={(png) => { setHand(png); setHandOpen(false); }} />}
      </>}
    </FormColumn>
  );
}

function Chip({ label, onRemove, remove }: { label: string; onRemove: () => void; remove: string }) {
  return (
    <span className="inline-flex min-h-[40px] items-center gap-1 rounded-full bg-action-tint py-1 pe-1.5 ps-3.5 font-medium text-ink">
      <bdi className="max-w-[220px] truncate">{label}</bdi>
      <button type="button" onClick={onRemove} aria-label={`${remove} ${label}`} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-action hover:bg-surface">
        <Icon name="close" size={14} />
      </button>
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
  }, []);
  const pos = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return [(e.clientX - r.left) * (ref.current!.width / r.width), (e.clientY - r.top) * (ref.current!.height / r.height)];
  };
  const clear = () => { const c = ref.current!; const x = c.getContext("2d")!; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); setDirty(false); };
  return (
    <Dialog wide title={t("asst.handwrite")} sub={t("asst.handwrite.help")} labelledBy="hand-title" onClose={onCancel}
      footer={<>
        <Button variant="text" disabled={!dirty} onClick={clear}>{t("asst.handwrite.clear")}</Button>
        <Button variant="secondary" onClick={onCancel}>{t("import.figure.cancel")}</Button>
        <Button disabled={!dirty} onClick={() => onUse(ref.current!.toDataURL("image/png").split(",")[1])}>{t("asst.handwrite.use")}</Button>
      </>}>
      <canvas ref={ref} width={900} height={420} dir="ltr" className={cx(dropZoneClass, "w-full touch-none")}
        onPointerDown={(e) => { drawing.current = true; const [x, y] = pos(e); const c = ref.current!.getContext("2d")!; c.beginPath(); c.moveTo(x, y); (e.target as Element).setPointerCapture?.(e.pointerId); }}
        onPointerMove={(e) => { if (!drawing.current) return; const [x, y] = pos(e); const c = ref.current!.getContext("2d")!; c.lineTo(x, y); c.stroke(); setDirty(true); }}
        onPointerUp={() => { drawing.current = false; }} />
    </Dialog>
  );
}
