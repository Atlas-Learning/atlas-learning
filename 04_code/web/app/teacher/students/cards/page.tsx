"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { BackLink } from "@/components/BackLink";
import { Button, Loading, cx } from "@/components/ui";
import { ParentFrame, QUIET_LINK } from "@/components/access/AuthFrame";
import { LoginCard, type CardLang } from "@/components/cards/LoginCard";
import { api, getToken } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { CardSheet } from "@/lib/types";

const PER_SHEET = 10;

/**
 * B3 · Cartes de connexion (maquettes `b2c/B3CartesDeConnexion`, `B3FeuilleA4DesCartes`) : les
 * cartes du groupe, la langue des cartes, l'impression en feuilles A4 de dix cartes, en noir et
 * blanc. « Download PDF » de la maquette passe par l'impression du navigateur (« Enregistrer en
 * PDF ») : pas de second chemin de rendu. `?first=1` : troisième étape de l'installation.
 */
export default function CardsPage() {
  const router = useRouter();
  const { t, lang } = useLang();
  const [sheet, setSheet] = useState<CardSheet | null>(null);
  const [first, setFirst] = useState(false);
  const [cardLang, setCardLang] = useState<CardLang>(lang);
  const [all, setAll] = useState(false);
  const [home, setHome] = useState("/");

  useEffect(() => {
    if (!getToken()) { router.replace("/login"); return; }
    setFirst(new URLSearchParams(window.location.search).get("first") === "1");
    api.studentCards().then(setSheet).catch(() => router.replace("/"));
    api.myStudents().then((r) => setHome(`/teacher/${r.group.classroom_id}/week`)).catch(() => undefined);
  }, [router]);

  if (!sheet) return <ParentFrame><Loading label={t("common.loading")} /></ParentFrame>;
  const cards = sheet.cards;
  const sheets = Array.from({ length: Math.ceil(cards.length / PER_SHEET) }, (_, i) => cards.slice(i * PER_SHEET, (i + 1) * PER_SHEET));
  const shown = all ? cards : cards.slice(0, 6);

  return (
    <>
      <div className="print:hidden">
        <ParentFrame>
          <BackLink href={first ? "/teacher/students/add?first=1" : "/teacher/students"}>{t("cards.back.students")}</BackLink>
          {first && (
            <div>
              <p className="text-sm text-ink-muted">{fill(t("ind.welcome.step"), { n: 3 })}</p>
              <div aria-hidden className="mt-1.5 flex gap-1.5">
                {[0, 1, 2].map((i) => <span key={i} className="h-1.5 flex-1 rounded-full bg-action" />)}
              </div>
            </div>
          )}
          <h1 className="text-balance font-display text-[26px] font-bold leading-8">{t("cards.print.title")}</h1>
          <p className="text-ink">{t("cards.print.body")}</p>

          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 font-semibold text-ink">{t("cards.print.lang")}</legend>
            <div className="grid grid-cols-2 gap-2">
              {(["en", "ar"] as const).map((l) => (
                <label key={l} lang={l} className={cx("flex min-h-[52px] cursor-pointer items-center justify-center gap-2.5 rounded-2xl border-2 bg-surface font-display",
                  cardLang === l ? "border-action font-semibold text-action" : "border-line font-medium text-ink")}>
                  <input type="radio" name="card-lang" className="h-5 w-5 accent-action" checked={cardLang === l} onChange={() => setCardLang(l)} />
                  {l === "en" ? "English" : "العربية"}
                </label>
              ))}
            </div>
          </fieldset>

          <Button disabled={cards.length === 0} onClick={() => window.print()} className="w-full !min-h-[56px]">{t("cards.print.cta")}</Button>
          <p className="text-sm text-ink-muted">{t("cards.print.pdf")}</p>

          <section className="flex flex-col gap-3 rounded-3xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-ink-muted">{fill(t("cards.print.n"), { n: cards.length, s: sheets.length })}</p>
              {cards.length > 6 && (
                <button type="button" className={cx(QUIET_LINK, "!self-auto")} onClick={() => setAll((a) => !a)}>
                  {t(all ? "cards.print.fewer" : "cards.print.all")}
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {shown.map((c) => <LoginCard key={c.id} card={c} group={sheet.group.name} lang={cardLang} small />)}
            </div>
          </section>

          <p className="text-sm text-ink-muted">{fill(t("cards.print.note"), { date: new Date(`${sheet.expires_on}T00:00:00`).toLocaleDateString(lang === "ar" ? "ar-AE-u-nu-latn" : "en-GB", { day: "numeric", month: "long", year: "numeric" }) })}</p>
          <Button variant={first ? "primary" : "secondary"} onClick={() => router.push(first ? home : "/teacher/students")} className="w-full !min-h-[56px]">
            {t(first ? "cards.print.week" : "cards.back.students")}
          </Button>
        </ParentFrame>
      </div>

      {/* Feuilles A4 : ce qui s'imprime, et rien d'autre. */}
      <div className="hidden bg-surface text-ink print:block" dir={cardLang === "ar" ? "rtl" : "ltr"} lang={cardLang}>
        <style>{"@page { size: A4; margin: 12mm; }"}</style>
        {sheets.map((group, i) => (
          <section key={i} className={cx("flex flex-col gap-3", i < sheets.length - 1 && "break-after-page")}>
            <header className="flex items-baseline justify-between gap-4 border-b-2 border-ink pb-2 text-sm">
              <p className="font-display font-bold"><bdi>{sheet.group.name}</bdi> · {cardLang === "ar" ? "بطاقات الدخول" : "sign-in cards"}</p>
              <p>{cardLang === "ar" ? `الورقة ${i + 1} من ${sheets.length} · قصّ على الخطوط المنقّطة` : `Sheet ${i + 1} of ${sheets.length} · cut along the dotted lines`}</p>
            </header>
            <div className="grid grid-cols-2 gap-3">
              {group.map((c) => <LoginCard key={c.id} card={c} group={sheet.group.name} lang={cardLang} />)}
            </div>
            <p className="text-xs">
              {cardLang === "ar"
                ? "احتفظ بالبطاقات في الصف. كل بطاقة تفتح أطلس لطالب واحد فقط. بطاقة مفقودة: طلابي ‹ بطاقة جديدة."
                : "Keep the cards in class. A card opens Atlas for one student only. Lost card: Students › New card."}
            </p>
          </section>
        ))}
      </div>
    </>
  );
}
