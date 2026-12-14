"use client";

import { gradeLabel } from "@/lib/grade";
import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { BackLink } from "@/components/BackLink";
import { MathText } from "@/components/MathText";
import { Button, ErrorPanel, Loading, PageHeader, cx } from "@/components/ui";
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

const INPUT = "min-h-[44px] w-full rounded-xl bg-white px-4 py-2.5 text-[15px] text-sand-800 ring-1 ring-sand-300 outline-none focus:ring-2 focus:ring-brand-600";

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

  useEffect(() => {
    api.schoolItems().then((r) => setItems(r.items.filter((x) => x.status === "class_use"))).catch((e) => setError(e.message));
    api.classStudents(classroomId).then((r) => { setStudents(r.students); setClassName(r.name); }).catch(() => undefined);
    api.competencies({ classroomId }).then((g) => setNodes(g.nodes)).catch(() => undefined);
  }, [classroomId]);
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
      router.push(`/teacher/${classroomId}/assessments/${r.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  if (error && !items) return <ErrorPanel detail={error} />;
  if (!items) return <Loading label={t("common.loading")} />;
  const skill = (x: SchoolItem) => x.competency ? (lang === "ar" ? x.competency.label_ar || x.competency.label_en : x.competency.label_en) : "";

  return (
    <div className="max-w-4xl">
      <BackLink href={`/teacher/${classroomId}?tab=assessments`}>{t("seq.title")}</BackLink>
      <PageHeader title={fill(t("seq.new.title"), { c: className })} subtitle={t("seq.not_mastery")} />

      <section className="rounded-2xl bg-white p-6 ring-1 ring-sand-200">
        <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-sand-700">{t("seq.field.title")}</span>
            <input id="seq-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} className={INPUT} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-sand-700">{t("seq.field.due")}</span>
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={INPUT} />
          </label>
        </div>
        <label className="mt-4 block">
          <span className="mb-1.5 block text-sm font-semibold text-sand-700">{t("seq.field.note")}</span>
          <input value={note} maxLength={280} onChange={(e) => setNote(e.target.value)} className={INPUT} />
        </label>
        <fieldset className="mt-5">
          <legend className="mb-2 text-sm font-semibold text-sand-700">{t("seq.field.who")}</legend>
          <div className="flex flex-wrap gap-5">
            {(["all", "some"] as const).map((w) => (
              <label key={w} className="flex items-center gap-2 text-[15px] text-sand-800">
                <input type="radio" name="who" checked={who === w} onChange={() => setWho(w)} className="accent-brand-700" />
                {t(w === "all" ? "seq.who.all" : "seq.who.some")}
              </label>
            ))}
          </div>
          {who === "some" && (
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              {students.map((st) => (
                <label key={st.student_id} className="flex items-center gap-2 text-sm text-sand-800">
                  <input type="checkbox" checked={picked.has(st.student_id)} className="accent-brand-700"
                    onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(st.student_id)) n.delete(st.student_id); else n.add(st.student_id); return n; })} />
                  <bdi>{st.display_name}</bdi>
                </label>
              ))}
            </div>
          )}
        </fieldset>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="text-lg font-semibold text-sand-800">{t("seq.pick")}</h2>
          <p className="mt-1 text-sm text-sand-500">{t("seq.pick.help")}</p>
          <h3 className="mt-4 text-[15px] font-semibold text-sand-700">{t("seq.mine")}</h3>
          {items.length === 0 ? <p className="mt-4 text-sm text-sand-600">{t("seq.pick.empty")}</p> : (
            <ul className="mt-3 max-h-[28rem] overflow-auto rounded-2xl bg-white px-4 ring-1 ring-sand-200">
              {items.map((x) => (
                <li key={x.id} className="border-b border-sand-100 py-3 last:border-0">
                  <label className="flex items-start gap-3">
                    <input type="checkbox" checked={order.includes(x.id)} onChange={() => toggle(x.id)} className="mt-1 h-5 w-5 accent-brand-700" />
                    <span className="min-w-0">
                      <span className="block font-medium text-sand-800" dir="ltr"><MathText text={x.content_en.stem} /></span>
                      <span className="block text-xs text-sand-500">{skill(x)}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          <h3 className="mt-6 text-[15px] font-semibold text-sand-700">{t("seq.bank")}</h3>
          <p className="mt-1 text-sm text-sand-500">{t("seq.bank.help")}</p>
          <select id="seq-bank-skill" value={bankSkill} onChange={(e) => setBankSkill(e.target.value)} className={cx(INPUT, "mt-2")}>
            <option value="">{t("seq.bank.skill")}</option>
            {[...nodes].map((n) => ({ n, l: `${gradeLabel(t, n.grade)} · ${lang === "ar" ? n.label_ar || n.label_en : n.label_en}` }))
              .sort((a, b) => a.n.grade - b.n.grade || a.l.localeCompare(b.l, lang))
              .map(({ n, l }) => <option key={n.id} value={n.id}>{l}</option>)}
          </select>
          {bank && bank.length === 0 && <p className="mt-2 text-sm text-sand-500">{t("seq.bank.empty")}</p>}
          {bank && bank.length > 0 && (
            <ul id="seq-bank" className="mt-3 max-h-[20rem] overflow-auto rounded-2xl bg-white px-4 ring-1 ring-sand-200">
              {bank.map((x) => (
                <li key={x.id} className="border-b border-sand-100 py-3 last:border-0">
                  <label className="flex items-start gap-3">
                    <input type="checkbox" checked={order.includes(x.id)} onChange={() => toggle(x.id)} className="mt-1 h-5 w-5 accent-brand-700" />
                    <span className="font-medium text-sand-800" dir="ltr"><MathText text={x.stem} /></span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <h2 className="text-lg font-semibold text-sand-800">{t("seq.order")} · {order.length}</h2>
          <ol className="mt-3 space-y-2">
            {order.map((id, i) => (
              <li key={id} className="flex items-center gap-3 rounded-xl bg-white px-4 py-3 ring-1 ring-sand-200">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-sand-800" dir="ltr"><MathText text={byId.get(id)?.content_en.stem ?? bankStems[id] ?? ""} /></span>
                {!byId.has(id) && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">{t("seq.atlas")}</span>}
                <button type="button" aria-label={t("seq.up")} disabled={i === 0} onClick={() => move(i, -1)}
                  className={cx("rounded-lg px-2 py-1 text-sand-600 hover:bg-sand-100", i === 0 && "opacity-30")}>↑</button>
                <button type="button" aria-label={t("seq.down")} disabled={i === order.length - 1} onClick={() => move(i, 1)}
                  className={cx("rounded-lg px-2 py-1 text-sand-600 hover:bg-sand-100", i === order.length - 1 && "opacity-30")}>↓</button>
                <button type="button" onClick={() => toggle(id)} className="text-sm font-semibold text-sand-600 hover:underline">{t("seq.remove")}</button>
              </li>
            ))}
          </ol>
        </section>
      </div>

      {error && <div className="mt-4"><ErrorPanel detail={error} /></div>}
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <Button onClick={submit} disabled={busy || !!missing}>{t("seq.create")}</Button>
        {missing && <span className="text-sm text-sand-500">{missing}</span>}
      </div>
    </div>
  );
}
