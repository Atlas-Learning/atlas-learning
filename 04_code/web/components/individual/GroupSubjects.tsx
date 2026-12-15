"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { Button, Loading, cx } from "@/components/ui";
import { Icon } from "@/components/ds/Icon";
import { SubjectBadge } from "@/components/SubjectTabs";
import { api } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { Me } from "@/lib/types";

type Option = { code: string; name_en: string; name_ar: string; measurable: boolean };

/**
 * B6 · Matières du groupe d'un enseignant individuel (maquette `b2c/B6ChangerDeMatiereARevoir`) :
 * une pastille par matière suivie (chaque matière est une classe au-dessus des mêmes élèves), et
 * « Add a subject ». Seules les matières qui ont des compétences pour le niveau sont proposées ;
 * une matière sans question en mesure le dit. Affiché sur la semaine et sur la classe.
 */
export function GroupSubjects({ me }: { me: Me }) {
  const { t, lang } = useLang();
  const pathname = usePathname();
  const m = pathname.match(/^\/teacher\/([0-9a-f-]{36})(\/week)?$/);
  const on = !!me.individual && !!m;
  const [names, setNames] = useState<Record<string, { en: string; ar: string }>>({});
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<Option[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!on) return;
    api.subjectNames().then((r) => setNames(Object.fromEntries(r.subjects.map((x) => [x.code, { en: x.name_en, ar: x.name_ar }]))))
      .catch(() => undefined);
  }, [on]);
  const close = useCallback(() => setOpen(false), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) close(); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("mousedown", onDown); };
  }, [open, close]);

  if (!on || !m) return null;
  const mine = me.classrooms.filter((c) => c.school_id === me.classrooms.find((x) => x.id === m[1])?.school_id)
    .sort((a, b) => ((a.subject === "MATH" ? 0 : 1) - (b.subject === "MATH" ? 0 : 1)) || (a.subject ?? "").localeCompare(b.subject ?? ""));
  if (mine.length === 0) return null;
  const label = (code: string) => (lang === "ar" ? names[code]?.ar : names[code]?.en) ?? code;
  const toggle = () => {
    setOpen((o) => !o);
    setPicked([]); setError(false);
    if (!open) api.moreSubjects().then((r) => setOptions(r.subjects)).catch(() => setOptions([]));
  };
  const add = async () => {
    setBusy(true); setError(false);
    try {
      const r = await api.addSubjects(picked);
      // La liste des classes vient du compte : on recharge sur la matière ajoutée.
      window.location.assign(`/teacher/${r.classrooms[0].id}/week`);
    } catch { setBusy(false); setError(true); }
  };

  return (
    <div className="mb-4 flex flex-wrap gap-2.5" role="group" aria-label={t("subject.pick")}>
      {mine.map((c) => {
        const cur = c.id === m[1];
        return (
          <Link key={c.id} href={`/teacher/${c.id}${m[2] ?? ""}`} aria-current={cur ? "page" : undefined}
            className={cx("flex min-h-[48px] items-center gap-2.5 rounded-2xl border-2 bg-surface pe-4 ps-2 font-display text-[15px] text-ink",
              cur ? "border-action font-semibold" : "border-line font-medium hover:border-brand-200")}>
            <SubjectBadge code={c.subject ?? "MATH"} />
            {label(c.subject ?? "MATH")}
          </Link>
        );
      })}
      <div className="relative" ref={box}>
        <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={toggle}
          className="flex min-h-[48px] items-center gap-2 rounded-2xl border-2 border-dashed border-brand-200 px-4 font-display text-[15px] font-semibold text-action hover:border-action">
          <Icon name="plus" size={16} />{t("grp.add")}
        </button>
        {open && (
          <div role="dialog" aria-label={t("grp.add")}
            className="absolute start-0 top-14 z-20 flex w-[300px] max-w-[86vw] flex-col gap-3 rounded-3xl border border-line bg-surface p-4 shadow-[0_12px_32px_rgba(14,26,51,0.14)]">
            <div>
              <p className="font-display font-semibold text-ink">{fill(t("grp.add.title"), { name: `⁨${mine[0].name}⁩` })}</p>
              <p className="text-sm text-ink-muted">{t("grp.add.sub")}</p>
            </div>
            {options === null ? <Loading label={t("common.loading")} />
              : options.length === 0 ? <p className="text-ink-muted">{t("grp.add.none")}</p>
              : (
                <ul className="flex max-h-[280px] flex-col overflow-y-auto">
                  {options.map((o) => (
                    <li key={o.code}>
                      <label className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl px-1 hover:bg-ground">
                        <input type="checkbox" className="h-5 w-5 shrink-0 accent-action" checked={picked.includes(o.code)}
                          onChange={() => setPicked((old) => (old.includes(o.code) ? old.filter((x) => x !== o.code) : [...old, o.code]))} />
                        <SubjectBadge code={o.code} size={28} />
                        <span className="min-w-0">
                          <span className="block text-ink">{lang === "ar" ? o.name_ar : o.name_en}</span>
                          {!o.measurable && <span className="block text-xs text-ink-muted">{t("ind.welcome.noquestions")}</span>}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            {error && <p role="alert" className="text-sm text-ink">{t("grp.add.err")}</p>}
            {options !== null && options.length > 0 && (
              <Button disabled={busy || picked.length === 0} onClick={add} className="w-full">{t("grp.add.cta")}</Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
