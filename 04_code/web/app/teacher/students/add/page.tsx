"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { BackLink } from "@/components/BackLink";
import Link from "next/link";
import { Button, Loading, buttonClass, cx } from "@/components/ui";
import { Icon } from "@/components/ds/Icon";
import { ParentFrame } from "@/components/access/AuthFrame";
import { INPUT, Inline, TEXTAREA } from "@/components/atlas/kit";
import { api, ApiError, getToken, reasonOf } from "@/lib/api";
import { fill } from "@/lib/i18n";
import { buildRoster, splitRoster } from "@/lib/roster";
import type { CardRoster } from "@/lib/types";

/** Isole un texte (prénoms) de la phrase qui le porte : pas de ponctuation déplacée en arabe. */
const iso = (s: string) => `\u2068${s}\u2069`;

const namesOf = (e: unknown) => {
  const d = (e as ApiError).data ?? {};
  return Array.isArray(d.names) ? d.names.join(", ") : String(d.message ?? "");
};

/**
 * B2 · Mes élèves (maquette `b2c/B2MesEleves`, états `BEtats`) : l'enseignant colle sa liste ou
 * dépose un CSV. Le nom de famille est retiré dans le navigateur (`lib/roster.ts`) : seul le prénom
 * part au serveur, avec une initiale quand deux élèves portent le même.
 * `?first=1` : deuxième étape de l'installation (barre d'étapes, retour vers la bienvenue).
 */
export default function AddStudentsPage() {
  const router = useRouter();
  const { t } = useLang();
  const [roster, setRoster] = useState<CardRoster | null>(null);
  const [first, setFirst] = useState(false);
  const [group, setGroup] = useState("");
  const [mode, setMode] = useState<"paste" | "csv">("paste");
  const [text, setText] = useState("");
  const [csv, setCsv] = useState<{ name: string; rows: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!getToken()) { router.replace("/login"); return; }
    setFirst(new URLSearchParams(window.location.search).get("first") === "1");
    api.myStudents().then((r) => { setRoster(r); setGroup(r.group.name); })
      .catch((e) => router.replace(e instanceof ApiError && e.status === 409 ? "/welcome" : "/"));
  }, [router]);

  const raw = useMemo(() => (mode === "csv" ? csv?.rows ?? [] : splitRoster(text)), [mode, csv, text]);
  const built = useMemo(() => buildRoster(raw, (roster?.students ?? []).map((s) => s.name)), [raw, roster]);
  if (!roster) return <ParentFrame><Loading label={t("common.loading")} /></ParentFrame>;

  const n = built.entries.length;
  const total = roster.count + n;
  const over = total > roster.cap;
  const initialed = built.entries.filter((e) => e.initialed).map((e) => e.name);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    setCsv({ name: f.name, rows: splitRoster(await f.text(), true) });
  };
  const submit = async () => {
    setBusy(true); setError(null);
    try {
      await api.addStudents(built.entries.map((e) => e.name), group.trim() || undefined);
      router.replace(`/teacher/students/cards${first ? "?first=1" : ""}`);
    } catch (e) {
      setBusy(false);
      const reason = reasonOf(e);
      setError(reason === "cap" ? fill(t("cards.add.err.cap"), { n: roster.cap })
        : reason === "duplicate" || reason === "family_name" ? fill(t(`cards.add.err.${reason}`), { names: iso(namesOf(e)) })
        : t("cards.add.err"));
    }
  };

  return (
    <ParentFrame>
      <BackLink href={first ? "/" : "/teacher/students"}>{t(first ? "cards.back.home" : "cards.back.students")}</BackLink>
      {first && (
        <div>
          <p className="text-sm text-ink-muted">{fill(t("ind.welcome.step"), { n: 2 })}</p>
          <div aria-hidden className="mt-1.5 flex gap-1.5">
            {[0, 1, 2].map((i) => <span key={i} className={cx("h-1.5 flex-1 rounded-full", i <= 1 ? "bg-action" : "bg-unmeasured")} />)}
          </div>
        </div>
      )}
      <h1 className="text-balance font-display text-[26px] font-bold leading-8">{t("cards.add.title")}</h1>

      <label className="flex flex-col gap-1.5 font-semibold text-ink">
        {t("cards.add.group")}
        <input className={cx(INPUT, "font-normal")} value={group} maxLength={80} onChange={(e) => setGroup(e.target.value)} />
      </label>

      <div role="tablist" className="flex border-b border-line">
        {(["paste", "csv"] as const).map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
            className={cx("-mb-px min-h-[48px] flex-1 border-b-[3px] font-display text-[15px]",
              mode === m ? "border-action font-semibold text-action" : "border-transparent font-medium text-ink-muted")}>
            {t(`cards.add.${m}`)}
          </button>
        ))}
      </div>

      {mode === "paste" ? (
        <label className="flex flex-col gap-1.5 font-semibold text-ink">
          {t("cards.add.paste.label")}
          <textarea className={cx(TEXTAREA, "min-h-[132px] font-normal")} value={text} onChange={(e) => setText(e.target.value)}
            placeholder={t("cards.add.paste.placeholder")} />
        </label>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="font-semibold text-ink">{t("cards.add.csv.label")}</p>
          <input ref={file} type="file" accept=".csv,.txt,text/csv,text/plain" className="sr-only" aria-label={t("cards.add.csv.pick")}
            onChange={(e) => onFile(e.target.files?.[0])} />
          <Button variant="secondary" onClick={() => file.current?.click()} className="w-full">{t("cards.add.csv.pick")}</Button>
          {csv && <p className="text-sm text-ink-muted"><bdi>{csv.name}</bdi></p>}
          <p className="text-sm text-ink-muted">{t("cards.add.csv.help")}</p>
        </div>
      )}

      <div className="flex gap-3 rounded-2xl border border-line bg-surface p-4 text-sm text-ink">
        <Icon name="info" size={20} className="mt-0.5 shrink-0" />
        <p><strong className="font-semibold">{t("cards.add.keep.lead")}</strong> {t("cards.add.keep.body")}</p>
      </div>

      <section className="flex flex-col gap-3 rounded-3xl border border-line bg-surface p-4" aria-live="polite">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-display text-lg font-bold">{t("cards.add.preview")}</h2>
          <p className="num text-ink">{fill(t("cards.count"), { n: total, cap: roster.cap })}</p>
        </div>
        <div aria-hidden className="h-2 overflow-hidden rounded-full bg-unmeasured">
          <div className="h-full rounded-full bg-action" style={{ width: `${Math.min(100, (100 * total) / roster.cap)}%` }} />
        </div>
        {n === 0 ? <p className="text-ink-muted">{t("cards.add.preview.empty")}</p> : (
          <ul className="flex flex-wrap gap-2">
            {built.entries.map((e) => (
              <li key={e.name} className={cx("rounded-full border px-3 py-1.5 text-[15px]", e.initialed ? "border-brand-200 bg-brand-50" : "border-line")}>
                <bdi>{e.name}</bdi>
              </li>
            ))}
          </ul>
        )}
        {initialed.length > 0 && <p className="border-t border-line pt-3 text-sm text-ink">{fill(t("cards.add.initialed"), { names: iso(initialed.join(", ")) })}</p>}
        {built.twice.length > 0 && <p className="text-sm text-ink">{fill(t("cards.add.twice"), { names: iso(Array.from(new Set(built.twice)).join(", ")) })}</p>}
        {built.clash.length > 0 && <p className="text-sm text-ink">{fill(t("cards.add.clash"), { names: iso(Array.from(new Set(built.clash)).join(", ")) })}</p>}
        {built.skipped.length > 0 && <p className="text-sm text-ink">{fill(t("cards.add.skipped"), { names: iso(built.skipped.slice(0, 5).join(", ")) })}</p>}
      </section>

      {over && (
        <section role="alert" className="flex flex-col gap-3 rounded-3xl border border-line bg-surface p-5">
          <h2 className="text-balance font-display text-lg font-bold text-ink">{fill(t("lim.title"), { n: roster.cap })}</h2>
          <p className="text-ink">{fill(t("lim.body"), { n: roster.cap })}</p>
          <dl className="rounded-2xl bg-ground px-4 py-2 text-ink">
            <div className="flex justify-between gap-4 py-1"><dt>{t("lim.students")}</dt><dd className="num font-semibold">{fill(t("cards.count"), { n: total, cap: roster.cap })}</dd></div>
            <div className="flex justify-between gap-4 py-1"><dt>{t("lim.groups")}</dt><dd className="num font-semibold">{fill(t("cards.count"), { n: 1, cap: 1 })}</dd></div>
          </dl>
          <p className="text-ink-muted">{t("lim.school")}</p>
          <Link href="/account/school" className={buttonClass("secondary", "w-full")}>{t("lim.cta")}</Link>
        </section>
      )}
      {error && <Inline tone="error">{error}</Inline>}
      <Button disabled={busy || n === 0 || over || !group.trim()} onClick={submit} className="w-full !min-h-[56px]">
        {n === 0 ? t("cards.add.submit.none") : fill(t("cards.add.submit"), { n })}
      </Button>
    </ParentFrame>
  );
}
