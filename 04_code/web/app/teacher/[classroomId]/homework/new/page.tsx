"use client";

import { gradeLabel } from "@/lib/grade";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Button, ErrorPanel, Loading, PageHeader, cx } from "@/components/ui";
import { BackLink } from "@/components/BackLink";
import { api, ApiError } from "@/lib/api";
import { DOMAIN_ORDER, domainFor, domainLabel } from "@/lib/domains";
import { fill, type DictKey, DICT } from "@/lib/i18n";
import type { GraphNode, StudentRow } from "@/lib/types";

// F3 · Assigner un devoir maison : compétences, nombre de questions, échéance, toute la classe ou
// quelques élèves. Depuis un groupe (« Set as homework »), la compétence et les élèves arrivent
// pré-cochés par l'URL (?competency=&students=).
export default function NewHomeworkPage({ params }: { params: { classroomId: string } }) {
  return (
    <AppShell>
      <Suspense>
        <NewHomework classroomId={params.classroomId} />
      </Suspense>
    </AppShell>
  );
}

const COUNTS = [5, 8, 10, 15];

function inDays(n: number) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

function NewHomework({ classroomId }: { classroomId: string }) {
  const { t, lang } = useLang();
  const router = useRouter();
  const search = useSearchParams();
  const [nodes, setNodes] = useState<GraphNode[] | null>(null);
  const [students, setStudents] = useState<StudentRow[] | null>(null);
  const [skills, setSkills] = useState<Set<string>>(new Set());
  const [count, setCount] = useState(8);
  const [due, setDue] = useState(inDays(3));
  const [who, setWho] = useState<"class" | "some">("class");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.competencies({ classroomId }).then((r) => setNodes(r.nodes)).catch((e) => setError(e.message));
    api.classStudents(classroomId).then((r) => setStudents(r.students)).catch((e) => setError(e.message));
  }, [classroomId]);
  // Pré-sélection depuis un groupe (code ou id de compétence, élèves)
  useEffect(() => {
    if (!nodes) return;
    const c = search.get("competency");
    if (c) {
      const n = nodes.find((x) => x.id === c || x.code === c);
      if (n) setSkills(new Set([n.id]));
    }
    const st = search.get("students");
    if (st) { setPicked(new Set(st.split(",").filter(Boolean))); setWho("some"); }
  }, [nodes, search]);

  const byDomain = useMemo(() => {
    const groups = new Map<string, GraphNode[]>();
    for (const n of nodes ?? []) {
      const d = domainFor(n as GraphNode & { domain?: string | null });
      groups.set(d, [...(groups.get(d) ?? []), n]);
    }
    const order = [...(DOMAIN_ORDER as readonly string[]).filter((d) => groups.has(d)),
      ...Array.from(groups.keys()).filter((d) => d.startsWith("bank:"))];
    return order.map((d) => ({ d, items: (groups.get(d) ?? []).sort((a, b) => a.grade - b.grade) }));
  }, [nodes]);

  if (error && (!nodes || !students)) return <ErrorPanel detail={error} />;
  if (!nodes || !students) return <Loading label={t("common.loading")} />;

  const toggle = (set: Set<string>, v: string) => { const n = new Set(set); n.has(v) ? n.delete(v) : n.add(v); return n; };
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const hw = await api.homeworkCreate(classroomId, {
        competency_ids: Array.from(skills), n_questions: count, due_on: due,
        student_ids: who === "some" ? Array.from(picked) : null, note: note || null,
      });
      router.push(`/teacher/${classroomId}/homework/${hw.id}?done=hw_created`);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : (err as Error).message);
      setBusy(false);
    }
  }
  const ready = skills.size > 0 && (who === "class" || picked.size > 0) && !!due;
  const pill = (on: boolean) => cx("min-h-[44px] rounded-full border px-4 text-[15px]",
    on ? "border-2 border-brand-600 bg-brand-50 font-semibold text-brand-600" : "border-sand-300 bg-white text-sand-800 hover:border-brand-300");

  return (
    <form onSubmit={submit}>
      <BackLink href={`/teacher/${classroomId}/homework`}>{t("hw.title")}</BackLink>
      <PageHeader title={t("hw.set")} subtitle={t("hw.set.sub")} />

      <section className="mb-6 rounded-2xl bg-white p-6 ring-1 ring-sand-200">
        <h2 className="text-lg font-semibold text-sand-800">{fill(t("hw.skills"), { n: skills.size })}</h2>
        <div className="mt-3 space-y-5">
          {byDomain.map(({ d, items }) => (
            <fieldset key={d}>
              <legend className="mb-2 text-[15px] font-semibold text-sand-500">{domainLabel(t, d, (k) => k in DICT)}</legend>
              <div className="flex flex-wrap gap-2">
                {items.map((n) => (
                  <label key={n.id} className={cx(pill(skills.has(n.id)), "inline-flex cursor-pointer items-center")}>
                    <input type="checkbox" className="sr-only" value={n.id} aria-label={lang === "ar" ? n.label_ar : n.label_en} checked={skills.has(n.id)} onChange={() => setSkills((s) => toggle(s, n.id))} />
                    {lang === "ar" ? n.label_ar : n.label_en}
                    <span className="ms-2 text-sm font-normal text-sand-500">{gradeLabel(t, n.grade)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      </section>

      <section className="mb-6 grid gap-6 rounded-2xl bg-white p-6 ring-1 ring-sand-200 sm:grid-cols-2">
        <div>
          <p className="text-[15px] font-semibold text-sand-800">{t("hw.count")}</p>
          <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={t("hw.count")}>
            {COUNTS.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={c === count} className={pill(c === count)} onClick={() => setCount(c)}>{c}</button>
            ))}
          </div>
          <p className="mt-2 text-sm text-sand-500">{fill(t("hw.count.help"), { m: Math.round(count * 1.2) })}</p>
        </div>
        <label className="block text-[15px] font-semibold text-sand-800">{t("hw.due.label")}
          <input type="date" required value={due} min={inDays(0)} onChange={(e) => setDue(e.target.value)}
            className="mt-2 block min-h-[44px] rounded-xl border border-sand-300 bg-white px-3 text-[15px] font-normal outline-none focus:border-brand-600" />
        </label>
      </section>

      <section className="mb-6 rounded-2xl bg-white p-6 ring-1 ring-sand-200">
        <p className="text-[15px] font-semibold text-sand-800">{t("hw.who")}</p>
        <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={t("hw.who")}>
          <button type="button" role="radio" aria-checked={who === "class"} className={pill(who === "class")} onClick={() => setWho("class")}>
            {fill(t("hw.who.class"), { n: students.length })}
          </button>
          <button type="button" role="radio" aria-checked={who === "some"} className={pill(who === "some")} onClick={() => setWho("some")}>
            {t("hw.who.some")}
          </button>
        </div>
        {who === "some" && (
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            {students.map((st) => (
              <label key={st.student_id} className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl px-3 text-[15px] text-sand-800 ring-1 ring-sand-200 hover:bg-sand-50">
                <input type="checkbox" value={st.student_id} aria-label={st.display_name ?? undefined} checked={picked.has(st.student_id)} onChange={() => setPicked((p) => toggle(p, st.student_id))} />
                {st.display_name}
              </label>
            ))}
          </div>
        )}
        <label className="mt-5 block text-[15px] font-semibold text-sand-800">{t("hw.note")}
          <input value={note} maxLength={280} onChange={(e) => setNote(e.target.value)} dir="auto" placeholder={t("hw.note.ph")}
            className="mt-2 block min-h-[44px] w-full rounded-xl border border-sand-300 bg-white px-3 text-[15px] font-normal outline-none focus:border-brand-600" />
        </label>
      </section>

      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={!ready || busy}>{t("hw.assign")}</Button>
        <p className="text-sm text-sand-500">{t("hw.counts.note")}</p>
      </div>
      {error && <p className="mt-3 text-[15px] text-gold-700" role="alert">{error}</p>}
    </form>
  );
}
