"use client";

import { QRCodeSVG } from "qrcode.react";
import { cx } from "@/components/ui";
import { translate } from "@/lib/i18n";
import type { StudentCardData } from "@/lib/types";

/** Langue de la carte, choisie par l'enseignant : indépendante de la langue de son écran. */
export type CardLang = "en" | "ar";

/** Textes de la carte, dans SA langue (pas celle de l'écran). */
const label = (lang: CardLang) => ({
  brand: translate("card.brand", lang), id: translate("card.id", lang), code: translate("card.code", lang),
  redo: translate("card.redo", lang),
});

/**
 * Carte de connexion d'un élève (maquettes `b2c/B3CartesDeConnexion`, `B3FeuilleA4DesCartes`) :
 * prénom, QR, identifiant, code. Noir et blanc, pour l'impression. Identifiant et code toujours de
 * gauche à droite, en chiffres occidentaux, même sur une carte en arabe.
 */
export function LoginCard({ card, group, lang, small }: { card: StudentCardData; group: string; lang: CardLang; small?: boolean }) {
  const l = label(lang);
  const code = card.code ? `${card.code.slice(0, 3)} ${card.code.slice(3)}` : "— — —";
  return (
    <div dir={lang === "ar" ? "rtl" : "ltr"} lang={lang}
      className={cx("flex break-inside-avoid flex-col rounded-xl border-2 border-dashed border-ink bg-surface text-ink", small ? "gap-1 p-2.5" : "gap-1.5 px-4 py-3")}>
      <div className={cx("flex items-center justify-between gap-2 font-display font-semibold", small ? "text-[9px]" : "text-xs")}>
        <span>{l.brand}</span>
        <bdi className="truncate font-normal">{group}</bdi>
      </div>
      <p className={cx("truncate font-display font-bold", small ? "text-sm" : "text-xl")}><bdi>{card.name}</bdi></p>
      <div className="flex items-center gap-3">
        {card.qr_url
          ? <QRCodeSVG value={card.qr_url} size={small ? 52 : 76} level="M" fgColor="currentColor" bgColor="transparent" aria-hidden />
          : <span className={cx("grid place-items-center border border-ink text-center", small ? "h-[52px] w-[52px] text-[8px]" : "h-[76px] w-[76px] text-xs")}>{l.redo}</span>}
        <div className="min-w-0">
          <p className={cx("font-display font-semibold tracking-wide", small ? "text-[8px]" : "text-[10px]")}>{l.id}</p>
          <p dir="ltr" className={cx("num font-display font-bold tracking-wider", small ? "text-xs" : "text-lg")}>{card.login_id}</p>
          <p className={cx("font-display font-semibold tracking-wide", small ? "mt-0.5 text-[8px]" : "mt-1 text-[10px]")}>{l.code}</p>
          <p dir="ltr" className={cx("num font-display font-bold tracking-wider", small ? "text-xs" : "text-lg")}>{code}</p>
        </div>
      </div>
    </div>
  );
}
