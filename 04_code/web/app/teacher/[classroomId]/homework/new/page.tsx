"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import Link from "next/link";
import { Icon } from "@/components/ds/Icon";
import { Button, ErrorPanel, Loading, PageHeader, buttonClass, cx } from "@/components/ui";
import { ChoiceCard, Field, FormColumn, FormError, Panel, StickyBar, inputClass, labelClass, linkClass, pillClass } from "@/components/teacher-tools/kit";
import { BackLink } from "@/components/BackLink";
import { api, ApiError } from "@/lib/api";
import { DOMAIN_ORDER, domainFor, domainLabel } from "@/lib/domains";
import { gradeLabel } from "@/lib/grade";
import { fill, DICT } from "@/lib/i18n";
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
  // Habillage : la liste complète des compétences se replie quand la compétence vient d'un groupe.
  const [pickerOpen, setPickerOpen] = useState(true);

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
      if (n) { setSkills(new Set([n.id])); setPickerOpen(false); }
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
    // retours test 3 (U15) : les domaines des banques de matières après ceux des fractions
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
  const pill = pillClass;

  return (
    <form onSubmit={submit}>
      <FormColumn>
        <BackLink href={`/teacher/${classroomId}/homework`}>{t("hw.title")}</BackLink>
        <PageHeader title={t("hw.set")} subtitle={t("hw.set.sub")} />

        <Panel className="flex flex-col gap-[18px]">
          <div className="flex flex-col gap-2">
            <h2 className={labelClass}>{fill(t("hw.skills"), { n: skills.size })}</h2>
            {skills.size > 0 && (
              <ul className="flex flex-wrap items-center gap-2">
                {nodes.filter((n) => skills.has(n.id)).map((n) => {
                  const label = lang === "ar" ? n.label_ar : n.label_en;
                  return (
                    <li key={n.id} className="inline-flex min-h-[40px] items-center gap-1 rounded-full bg-action-tint py-1 pe-1.5 ps-3.5 font-medium text-ink">
                      {label}
                      <button type="button" aria-label={fill(t("tt.remove.named"), { name: label })} onClick={() => setSkills((s) => toggle(s, n.id))}
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-action hover:bg-surface">
                        <Icon name="close" size={14} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <button type="button" aria-expanded={pickerOpen} onClick={() => setPickerOpen((o) => !o)} className={cx(linkClass, "self-start")}>
              <Icon name={pickerOpen ? "chevron-down" : "plus"} size={16} />
              {pickerOpen ? t("tt.skills.hide") : t("tt.skills.add")}
            </button>
            {pickerOpen && (
            <div className="flex max-h-[380px] flex-col gap-4 overflow-y-auto rounded-2xl border border-line bg-ground p-3.5">
              {byDomain.map(({ d, items }) => (
                <fieldset key={d}>
                  <legend className="mb-2 text-sm text-ink-muted">{domainLabel(t, d, (k) => k in DICT)}</legend>
                  <div className="flex flex-wrap gap-2">
                    {items.map((n) => (
                      <label key={n.id} className={cx(pill(skills.has(n.id)), "py-1.5")}>
                        <input type="checkbox" className="sr-only" value={n.id} aria-label={lang === "ar" ? n.label_ar : n.label_en} checked={skills.has(n.id)} onChange={() => setSkills((s) => toggle(s, n.id))} />
                        {lang === "ar" ? n.label_ar : n.label_en}
                        <span className="ms-2 whitespace-nowrap text-sm font-normal text-ink-muted">{gradeLabel(t, n.grade)}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
            )}
          </div>

          <div className="flex flex-wrap gap-4">
            <div className="flex flex-[1_1_240px] flex-col gap-1.5">
              <p className={labelClass} id="hw-count">{t("hw.count")}</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="hw-count">
                {COUNTS.map((c) => (
                  <button key={c} type="button" role="radio" aria-checked={c === count} className={cx(pill(c === count), "min-w-[52px] justify-center tabular-nums")} onClick={() => setCount(c)}>{c}</button>
                ))}
              </div>
              <p className="text-sm text-ink-muted">{fill(t("hw.count.help"), { m: Math.round(count * 1.2) })}</p>
            </div>
            <Field label={t("hw.due.label")} className="flex-[1_1_200px]">
              <input type="date" required value={due} min={inDays(0)} onChange={(e) => setDue(e.target.value)} className={inputClass} />
            </Field>
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className={cx(labelClass, "pb-2")}>{t("hw.who")}</legend>
            <ChoiceCard name="hw-who" checked={who === "class"} onChange={() => setWho("class")} title={fill(t("hw.who.class"), { n: students.length })} />
            <ChoiceCard name="hw-who" checked={who === "some"} onChange={() => setWho("some")} title={t("hw.who.some")}
              sub={who === "some" ? fill(t("tt.picked"), { n: picked.size }) : undefined} />
            {who === "some" && (
              <div className="mt-1 grid gap-2 sm:grid-cols-3">
                {students.map((st) => (
                  <label key={st.student_id} className={cx("flex min-h-[44px] cursor-pointer items-center gap-3 rounded-[12px] border px-3 text-[15px] text-ink",
                    picked.has(st.student_id) ? "border-action bg-action-tint font-semibold" : "border-line bg-surface hover:border-brand-200")}>
                    <input type="checkbox" className="h-[18px] w-[18px] accent-action" value={st.student_id} aria-label={st.display_name ?? undefined} checked={picked.has(st.student_id)} onChange={() => setPicked((p) => toggle(p, st.student_id))} />
                    {st.display_name}
                  </label>
                ))}
              </div>
            )}
          </fieldset>

          <Field label={t("hw.note")}>
            <input value={note} maxLength={280} onChange={(e) => setNote(e.target.value)} dir="auto" placeholder={t("hw.note.ph")} className={inputClass} />
          </Field>
          {error && <FormError>{error}</FormError>}
        </Panel>

        <StickyBar note={t("hw.counts.note")}>
          <Link href={`/teacher/${classroomId}/homework`} className={buttonClass("secondary")}>{t("common.cancel")}</Link>
          <Button type="submit" disabled={!ready || busy}>{t("hw.assign")}</Button>
        </StickyBar>
      </FormColumn>
    </form>
  );
}
