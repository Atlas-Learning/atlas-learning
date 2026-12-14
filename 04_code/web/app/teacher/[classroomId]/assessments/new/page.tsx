"use client";

import { flash } from "@/components/Flash";
import { gradeLabel } from "@/lib/grade";
import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { BackLink } from "@/components/BackLink";
import { MathText } from "@/components/MathText";
import Link from "next/link";
import { Button, ErrorPanel, KitArtImage, Loading, PageHeader, buttonClass, cx } from "@/components/ui";
import { ChoiceCard, Field, FormError, Panel, PanelTitle, StickyBar, inputClass, labelClass, linkClass } from "@/components/teacher-tools/kit";
import { Icon } from "@/components/ds/Icon";
import { api } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { GraphNode, SchoolItem, StudentRow } from "@/lib/types";

// Phase I, I4 · composer une évaluation : les exercices de l'enseignant (ses exercices et ceux
// partagés avec lui), dans SON ordre, pour toute la classe ou quelques élèves.
export default function NewSequencePage() {
  return (
    <AppShell>
      <NewSequence />
    </AppShell>
  );
}

const INPUT = inputClass;

function NewSequence() {
  const { t, lang } = useLang();
  const router = useRouter();
  const { classroomId } = useParams<{ classroomId: string }>();
  const [items, setItems] = useState<SchoolItem[] | null>(null);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [className, setClassName] = useState("");
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [note, setNote] = useState("");
  const [order, setOrder] = useState<string[]>([]);
  const [who, setWho] = useState<"all" | "some">("all");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  // Banque Atlas (décision du 2026-12-13) : questions en mesure de la matière de la classe
  const [nodes, setNodes] = useState<GraphNode[]>([]);
  const [bankSkill, setBankSkill] = useState("");
  const [bank, setBank] = useState<{ id: string; stem: string }[] | null>(null);
  const [bankStems, setBankStems] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const me = useMe();
  const classSubject = me?.classrooms.find((c) => c.id === classroomId)?.subject ?? null;

  useEffect(() => {
    if (!me) return;
    // retours test 4 : seulement les exercices de la matière de la classe
    api.schoolItems().then((r) => setItems(r.items.filter((x) => x.status === "class_use"
      && (!classSubject || (x.competency as { subject?: string } | null)?.subject === classSubject)))).catch((e) => setError(e.message));
    api.classStudents(classroomId).then((r) => { setStudents(r.students); setClassName(r.name); }).catch(() => undefined);
    api.competencies({ classroomId }).then((g) => setNodes(g.nodes)).catch(() => undefined);
  }, [classroomId, me, classSubject]);
  useEffect(() => {
    if (!bankSkill) { setBank(null); return; }
    api.sequenceBank(classroomId, bankSkill).then((r) => {
      setBank(r.items);
      setBankStems((m) => ({ ...m, ...Object.fromEntries(r.items.map((x) => [x.id, x.stem])) }));
    }).catch(() => setBank([]));
  }, [classroomId, bankSkill]);

  const byId = useMemo(() => new Map((items ?? []).map((x) => [x.id, x])), [items]);
  const toggle = (id: string) => setOrder((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  const move = (i: number, d: -1 | 1) => setOrder((o) => {
    const j = i + d;
    if (j < 0 || j >= o.length) return o;
    const n = [...o];
    [n[i], n[j]] = [n[j], n[i]];
    return n;
  });
  const missing = !title.trim() ? t("seq.missing.title") : order.length === 0 ? t("seq.missing.items")
    : who === "some" && picked.size === 0 ? t("seq.missing.students") : null;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const r = await api.sequenceCreate(classroomId, {
        title: title.trim(), item_ids: order, due_on: due || undefined, note: note.trim() || undefined,
        student_ids: who === "some" ? Array.from(picked) : undefined,
      });
      flash("seq_created");
      router.push(`/teacher/${classroomId}/assessments/${r.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  if (error && !items) return <ErrorPanel detail={error} />;
  if (!items) return <Loading label={t("common.loading")} />;
  const skill = (x: SchoolItem) => x.competency ? (lang === "ar" ? x.competency.label_ar || x.competency.label_en : x.competency.label_en) : "";

  const pickRow = (id: string, stem: string, detail?: string) => (
    <li key={id} className="border-t border-line first:border-t-0">
      <label className={cx("flex min-h-[56px] cursor-pointer items-center gap-3 py-2.5", order.includes(id) && "font-semibold")}>
        <input type="checkbox" value={id} aria-label={stem} checked={order.includes(id)} onChange={() => toggle(id)} className="h-5 w-5 shrink-0 accent-action" />
        <span className="min-w-0">
          <span className="block font-semibold text-ink" dir="ltr"><MathText text={stem} /></span>
          {detail && <span className="block text-sm font-normal text-ink-muted">{detail}</span>}
        </span>
      </label>
    </li>
  );
  const arrow = "grid h-11 w-11 shrink-0 place-items-center rounded-full text-action hover:bg-action-tint disabled:text-hatch disabled:hover:bg-transparent";

  return (
    <div>
      <BackLink href={`/teacher/${classroomId}?tab=assessments`}>{t("seq.title")}</BackLink>
      <PageHeader title={fill(t("seq.new.title"), { c: className })} subtitle={t("seq.not_mastery")} />

      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-5">
          <Panel className={cx(items.length > 0 && "!pb-2")}>
            <PanelTitle sub={items.length > 0 ? t("seq.pick.help") : undefined}>{t("seq.mine")}</PanelTitle>
            {items.length === 0 ? (
              <div className="flex flex-col items-center gap-2 pt-2 text-center">
                <KitArtImage art="noExercise" className="!h-[120px] !w-[120px]" />
                <p className="text-ink-muted">{t("seq.pick.empty")}</p>
                <Link href="/teacher/lessons/new" className={linkClass}>{t("library.new")}</Link>
              </div>
            ) : (
              <ul className="relative mt-3 max-h-[26rem] overflow-auto border-t border-line pe-1">
                {items.map((x) => pickRow(x.id, x.content_en.stem, skill(x)))}
              </ul>
            )}
          </Panel>
          <Panel className={cx(bank && bank.length > 0 && "!pb-2")}>
            <PanelTitle sub={t("seq.bank.help")}>{t("seq.bank")}</PanelTitle>
            <div className="relative mt-3">
              <select id="seq-bank-skill" aria-label={t("seq.bank.skill")} value={bankSkill} onChange={(e) => setBankSkill(e.target.value)} className={cx(INPUT, "appearance-none pe-10")}>
                <option value="">{t("seq.bank.skill")}</option>
                {[...nodes].map((n) => ({ n, l: `${gradeLabel(t, n.grade)} · ${lang === "ar" ? n.label_ar || n.label_en : n.label_en}` }))
                  .sort((a, b) => a.n.grade - b.n.grade || a.l.localeCompare(b.l, lang))
                  .map(({ n, l }) => <option key={n.id} value={n.id}>{l}</option>)}
              </select>
              <Icon name="chevron-down" size={16} className="pointer-events-none absolute end-3.5 top-4 text-ink-muted" />
            </div>
            {bank && bank.length === 0 && (
              <div className="flex flex-col items-center gap-1 pt-3 text-center">
                <KitArtImage art="noResults" className="!h-[120px] !w-[120px]" />
                <p className="text-ink-muted">{t("seq.bank.empty")}</p>
              </div>
            )}
            {bank && bank.length > 0 && (
              <ul id="seq-bank" className="relative mt-3 max-h-[20rem] overflow-auto border-t border-line pe-1">
                {bank.map((x) => pickRow(x.id, x.stem))}
              </ul>
            )}
          </Panel>
        </div>

        <Panel className="flex min-w-0 flex-[1.15_1_380px] flex-col gap-[18px]">
          <PanelTitle>{t("seq.pick")} · {order.length}</PanelTitle>
          <Field label={t("seq.field.title")}>
            <input id="seq-title" aria-label={t("seq.field.title")} value={title} maxLength={120} dir="auto" onChange={(e) => setTitle(e.target.value)} className={INPUT} />
          </Field>
          {order.length > 0 && (
            <ol className="border-y border-line">
              {order.map((id, i) => (
                <li key={id} className="flex items-center gap-2 border-t border-line py-2 first:border-t-0">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-action-tint font-display text-[15px] font-semibold tabular-nums text-ink">{i + 1}</span>
                  <span className="min-w-0 flex-1 ps-1">
                    <span className="block truncate font-semibold text-ink" dir="ltr"><MathText text={byId.get(id)?.content_en.stem ?? bankStems[id] ?? ""} /></span>
                    <span className="block truncate text-sm text-ink-muted">{byId.has(id) ? skill(byId.get(id) as SchoolItem) : t("seq.atlas")}</span>
                  </span>
                  <button type="button" aria-label={t("seq.up")} disabled={i === 0} onClick={() => move(i, -1)} className={arrow}>
                    <Icon name="chevron-down" size={18} className="rotate-180" />
                  </button>
                  <button type="button" aria-label={t("seq.down")} disabled={i === order.length - 1} onClick={() => move(i, 1)} className={arrow}>
                    <Icon name="chevron-down" size={18} />
                  </button>
                  <button type="button" aria-label={t("seq.remove")} onClick={() => toggle(id)} className={arrow}>
                    <Icon name="close" size={18} />
                  </button>
                </li>
              ))}
            </ol>
          )}
          <div className="flex flex-wrap gap-4">
            <Field label={t("seq.field.due")} className="flex-[1_1_180px]">
              <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={INPUT} />
            </Field>
          </div>
          <Field label={t("seq.field.note")}>
            <input value={note} maxLength={280} dir="auto" onChange={(e) => setNote(e.target.value)} className={INPUT} />
          </Field>
          <fieldset className="flex flex-col gap-2">
            <legend className={cx(labelClass, "pb-2")}>{t("seq.field.who")}</legend>
            {(["all", "some"] as const).map((w) => (
              <ChoiceCard key={w} name="who" checked={who === w} onChange={() => setWho(w)} title={t(w === "all" ? "seq.who.all" : "seq.who.some")}
                sub={w === "some" && who === "some" ? fill(t("tt.picked"), { n: picked.size }) : undefined} />
            ))}
            {who === "some" && (
              <div className="mt-1 grid gap-2 sm:grid-cols-2">
                {students.map((st) => (
                  <label key={st.student_id} className={cx("flex min-h-[44px] cursor-pointer items-center gap-3 rounded-[12px] border px-3 text-[15px] text-ink",
                    picked.has(st.student_id) ? "border-action bg-action-tint font-semibold" : "border-line bg-surface hover:border-brand-200")}>
                    <input type="checkbox" value={st.student_id} aria-label={st.display_name ?? undefined} checked={picked.has(st.student_id)} className="h-[18px] w-[18px] accent-action"
                      onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(st.student_id)) n.delete(st.student_id); else n.add(st.student_id); return n; })} />
                    <bdi>{st.display_name}</bdi>
                  </label>
                ))}
              </div>
            )}
          </fieldset>
          {error && <FormError>{error}</FormError>}
        </Panel>
      </div>

      <StickyBar note={missing ?? undefined}>
        <Link href={`/teacher/${classroomId}?tab=assessments`} className={buttonClass("secondary")}>{t("common.cancel")}</Link>
        <Button onClick={submit} disabled={busy || !!missing}>{t("seq.create")}</Button>
      </StickyBar>
    </div>
  );
}
