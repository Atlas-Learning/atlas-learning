"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { Button, Loading, cx } from "@/components/ui";
import { Dalil } from "@/components/ds/Dalil";
import { Icon } from "@/components/ds/Icon";
import { SubjectBadge } from "@/components/SubjectTabs";
import { SUBJECT_STYLE, type SubjectFamily } from "@/components/ds/subjects";
import { ParentFrame } from "@/components/access/AuthFrame";
import { INPUT, Inline, Notice } from "@/components/atlas/kit";
import { api, ApiError, clearToken, getToken } from "@/lib/api";
import { gradeLabel } from "@/lib/grade";
import { fill, type DictKey } from "@/lib/i18n";
import type { Me } from "@/lib/types";

const COUNTRIES = ["AE", "SA", "QA", "KW", "BH", "OM"] as const;
const FAMILIES: SubjectFamily[] = ["sky", "lilac", "rose", "lime", "coral"];
const GRADES = Array.from({ length: 13 }, (_, g) => g);
type Option = { code: string; name_en: string; name_ar: string; measurable: boolean };

/**
 * B1 · Bienvenue (maquette `b2c/B1Bienvenue`, états `BEtats`) : pays, niveau, matières, langue.
 * Atlas ne propose que les matières qui ont des compétences pour le niveau choisi ; une matière
 * sans question en mesure le dit. À la validation, le groupe a une classe par matière.
 */
export default function WelcomePage() {
  const router = useRouter();
  const { t, lang, setLang } = useLang();
  const [me, setMe] = useState<Me | null>(null);
  const [country, setCountry] = useState<string>("AE");
  const [grade, setGrade] = useState(4);
  const [options, setOptions] = useState<Option[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!getToken()) { router.replace("/login"); return; }
    api.me().then((m) => {
      // Cet écran ne sert qu'une fois, à l'enseignant individuel qui n'a pas encore de classe.
      if (!m.individual || !m.needs_setup) { router.replace("/"); return; }
      setMe(m);
    }).catch((e) => {
      if (e instanceof ApiError && e.status === 401) clearToken();
      router.replace("/login");
    });
  }, [router]);

  useEffect(() => {
    if (!me) return;
    let live = true;
    setOptions(null);
    api.signupOptions(grade).then((r) => {
      if (!live) return;
      setOptions(r.subjects);
      // Les matières déjà cochées restent si elles existent encore à ce niveau.
      setPicked((old) => old.filter((c) => r.subjects.some((o) => o.code === c)));
    }).catch(() => { if (live) setOptions([]); });
    return () => { live = false; };
  }, [me, grade]);

  const byFamily = useMemo(() => FAMILIES.map((f) => ({
    family: f, subjects: (options ?? []).filter((o) => (SUBJECT_STYLE[o.code]?.family ?? "sky") === f),
  })).filter((g) => g.subjects.length > 0), [options]);
  const name = (o: Option) => (lang === "ar" ? o.name_ar : o.name_en);
  const quiet = (options ?? []).filter((o) => !o.measurable && picked.includes(o.code));

  if (!me) return <ParentFrame><Loading label={t("common.loading")} /></ParentFrame>;

  const toggle = (code: string) => setPicked((old) => (old.includes(code) ? old.filter((c) => c !== code) : [...old, code]));
  const submit = async () => {
    setBusy(true); setError(null);
    try {
      const r = await api.meSetup({ country: country === "OTHER" ? null : country, grade, subjects: picked,
        // Nom du groupe par défaut, à la manière des classes d'école (« 4A ») ; il se change en K4.
        name: grade === 0 ? "KG A" : `${grade}A`, lang });
      // Étape suivante : les élèves (onglet « Students » de la classe ; liste et cartes en K4).
      router.replace(`/teacher/${r.classrooms[0].id}?tab=students`);
    } catch {
      setBusy(false);
      setError(t("ind.welcome.err"));
    }
  };

  return (
    <ParentFrame>
      <div>
        <p className="text-sm text-ink-muted">{fill(t("ind.welcome.step"), { n: 1 })}</p>
        <div aria-hidden className="mt-1.5 flex gap-1.5">
          {[0, 1, 2].map((i) => <span key={i} className={cx("h-1.5 flex-1 rounded-full", i === 0 ? "bg-action" : "bg-unmeasured")} />)}
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Dalil pose="hello" size={72} />
        <h1 className="text-balance font-display text-[26px] font-bold leading-8">
          {me.first_name
            // Le prénom est isolé : en arabe, un prénom en lettres latines ne déplace pas la ponctuation.
            ? t("ind.welcome.title").split("{name}").map((part, i) => <span key={i}>{i > 0 && <bdi>{me.first_name}</bdi>}{part}</span>)
            : t("ind.welcome.title.noname")}
        </h1>
      </div>

      <label className="flex flex-col gap-1.5 font-semibold text-ink">
        {t("ind.welcome.country")}
        <select className={cx(INPUT, "font-normal")} value={country} onChange={(e) => setCountry(e.target.value)}>
          {COUNTRIES.map((c) => <option key={c} value={c}>{t(`ind.country.${c}` as DictKey)}</option>)}
          <option value="OTHER">{t("ind.welcome.country.other")}</option>
        </select>
        <span className="text-sm font-normal text-ink-muted">{t("ind.welcome.country.help")}</span>
      </label>

      <label className="flex flex-col gap-1.5 font-semibold text-ink">
        {t("ind.welcome.grade")}
        <select className={cx(INPUT, "font-normal")} value={grade} onChange={(e) => setGrade(Number(e.target.value))}>
          {GRADES.map((g) => <option key={g} value={g}>{gradeLabel(t, g)}</option>)}
        </select>
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="font-semibold text-ink">
          {t("ind.welcome.subjects")} <span className="font-normal text-ink-muted">· {t("ind.welcome.subjects.hint")}</span>
        </legend>
        {options === null ? <Loading label={t("common.loading")} />
          : options.length === 0 ? <p className="text-ink-muted">{t("ind.welcome.subjects.none")}</p>
          : byFamily.map((g) => (
            <div key={g.family} className="flex flex-col gap-1.5">
              <p className="text-sm font-semibold text-ink-muted">{t(`ind.family.${g.family}` as DictKey)}</p>
              <div className="flex flex-wrap gap-2">
                {g.subjects.map((o) => {
                  const on = picked.includes(o.code);
                  return (
                    <button key={o.code} type="button" role="checkbox" aria-checked={on} onClick={() => toggle(o.code)}
                      className={cx("flex min-h-[48px] items-center gap-2.5 rounded-2xl border-2 bg-surface pe-4 ps-2 text-start font-display text-[15px] text-ink",
                        on ? "border-action font-semibold" : "border-line font-medium hover:border-brand-200")}>
                      <span className="relative">
                        <SubjectBadge code={o.code} />
                        {on && <span className="absolute inset-0 grid place-items-center rounded-[10px] bg-action text-white"><Icon name="check" size={16} /></span>}
                      </span>
                      <span>
                        <span className="block">{name(o)}</span>
                        {!o.measurable && <span className="block text-xs font-normal text-ink-muted">{t("ind.welcome.noquestions")}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
      </fieldset>
      {quiet.map((o) => <Notice key={o.code}>{fill(t("ind.welcome.noquestions.note"), { name: name(o) })}</Notice>)}

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 font-semibold text-ink">{t("ind.welcome.lang")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["en", "ar"] as const).map((l) => (
            <label key={l} lang={l} className={cx("flex min-h-[52px] cursor-pointer items-center justify-center gap-2.5 rounded-2xl border-2 bg-surface font-display",
              lang === l ? "border-action font-semibold text-action" : "border-line font-medium text-ink")}>
              <input type="radio" name="lang" className="h-5 w-5 accent-action" checked={lang === l} onChange={() => setLang(l)} />
              {l === "en" ? "English" : "العربية"}
            </label>
          ))}
        </div>
      </fieldset>

      {error && <Inline tone="error">{error}</Inline>}
      <Button disabled={busy || picked.length === 0} onClick={submit} className="w-full !min-h-[56px]">{t("ind.welcome.next")}</Button>
    </ParentFrame>
  );
}
