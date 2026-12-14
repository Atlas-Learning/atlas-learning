"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Logo } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { cx } from "@/components/ui";
import type { CheckInProgress } from "@/lib/types";

/**
 * Mise en page projetable (E2, maquettes v3 « EnsCheckin » et « EnsCheckinFerme ») : fond `night`,
 * code en très grand (un chiffre par carte), compteurs lisibles de loin, une tuile anonyme par
 * élève (invariant 5 : aucun nom, aucun identifiant — le serveur n'en envoie pas). En plein écran,
 * rendu dans <body> (portail) : rien de l'application ne dépasse. Aucun son.
 * `children` : les boutons de la projection, en haut, côté fin.
 */
export function ProjectionLayout({
  code,
  progress,
  fullscreen,
  open,
  closed,
  title,
  children,
}: {
  code: string | null;
  progress: CheckInProgress | null;
  fullscreen?: boolean;
  /** Check-in ouvert : un élève pas encore arrivé est « en attente », pas « absent ». */
  open?: boolean;
  /** Check-in fermé : le code ne sert plus. Ni ouvert ni fermé (planifié) : pas encore de code. */
  closed?: boolean;
  /** Titre de la projection (classe, type de check-in) : jamais un nom d'élève. */
  title?: string;
  children?: React.ReactNode;
}) {
  const { t, dir } = useLang();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const c = progress?.counts;
  const absentKey = open ? "checkin.waiting" : "checkin.absent";
  const digits = (code ?? "····").split("");
  const big = !!fullscreen;
  const counters = c ? ([
    ["joined", t("checkin.joined")], ["in_progress", t("checkin.inprogress")],
    ["finished", t("checkin.finished")], ["absent", t(absentKey)],
  ] as const) : [];
  const body = (
    <div dir={dir} className={cx("flex flex-col bg-night text-ground",
      big ? "fixed inset-0 z-[100] gap-7 overflow-auto px-6 py-8 sm:px-14 sm:py-10" : "gap-6 rounded-3xl px-5 py-6 sm:px-8 sm:py-8")}>
      {(big || children) && (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <span className={cx("flex min-w-0 items-center gap-3 font-display font-semibold", big ? "text-[22px]" : "text-lg")}>
            {big && <Logo size={40} />}
            {big && title}
          </span>
          {children && <div className="flex flex-wrap items-center gap-3">{children}</div>}
        </div>
      )}
      <div className={cx("flex min-h-0 flex-1 flex-wrap items-center", big ? "gap-x-16 gap-y-10" : "gap-x-12 gap-y-8")}>
        <div className="flex flex-none flex-col gap-3.5">
          <p className={cx("text-brand-200", big ? "text-2xl" : "text-lg")}>{/* retours test 3 : un check-in fermé ne demande plus de saisir le code */}
            {closed ? t("checkin.code.closed") : open === false ? t("checkin.scheduled") : t("checkin.code.hint")}</p>
          <div role="img" aria-label={`${t("checkin.code2")} ${digits.join(" ")}`} dir="ltr" className={cx("flex", big ? "gap-[18px]" : "gap-2.5 sm:gap-3", closed && "opacity-50")}>
            {digits.map((d, i) => (
              <span key={i} className={cx("grid place-items-center bg-ground font-display font-bold tabular-nums text-night",
                big ? "h-[172px] w-[132px] rounded-[28px] text-[112px]" : "h-[84px] w-[64px] rounded-[18px] text-[52px] sm:h-[104px] sm:w-[80px] sm:rounded-[20px] sm:text-[66px]")}>
                {d}
              </span>
            ))}
          </div>
        </div>
        <div className={cx("flex min-w-0 flex-[1_1_300px] flex-col", big ? "gap-6" : "gap-5")}>
          {c && (
            <dl className={cx("flex flex-wrap", big ? "gap-x-10 gap-y-4" : "gap-x-8 gap-y-3")}>
              {counters.map(([k, label]) => (
                <div key={k} className="flex flex-col-reverse">
                  <dt className={cx("text-brand-200", big ? "text-xl" : "text-base")}>{label}</dt>
                  <dd className={cx("font-display font-bold tabular-nums", big ? "text-[56px] leading-[60px]" : "text-[40px] leading-[44px]")}>
                    {c[k]}
                    {k === "joined" && <span className={cx("font-sans font-normal text-brand-200", big ? "text-xl" : "text-base")}> {t("checkin.of")} {c.expected}</span>}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <div className={cx("flex flex-wrap", big ? "max-w-[620px] gap-3" : "max-w-[520px] gap-2.5")}>
            {(progress?.tiles ?? []).map((tile, i) => (
              <span
                key={i}
                className={cx(
                  "grid place-items-center font-display text-[15px] font-bold text-night",
                  big ? "h-11 w-11 rounded-[14px]" : "h-10 w-10 rounded-xl",
                  tile.state === "finished" && "bg-mastered",
                  tile.state === "in_progress" && "bg-progress",
                  tile.state === "absent" && "border-2 border-brand-400",
                )}
              >
                {tile.state === "in_progress" && <span className="tabular-nums" data-ltr>{fillQ(t("checkin.tile.q"), tile.n_answered + 1)}</span>}
              </span>
            ))}
          </div>
          <div className={cx("flex flex-col gap-2 text-brand-200", big ? "text-base" : "text-sm")}>
            <p>{t("checkin.tiles.hint2")}</p>
            <ul className="flex flex-wrap gap-x-6 gap-y-2">
              <li className="flex items-center gap-2"><span className="h-4 w-4 rounded-[5px] bg-mastered" />{t("checkin.finished")}</li>
              <li className="flex items-center gap-2"><span className="h-4 w-4 rounded-[5px] bg-progress" />{t("checkin.legend.inprogress")}</li>
              <li className="flex items-center gap-2"><span className="h-4 w-4 rounded-[5px] border-2 border-brand-400" />{t(absentKey)}</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
  if (fullscreen && mounted) return createPortal(body, document.body);
  return body;
}

/** Bouton d'une projection sur fond `night` : clair à tranche (action), ou contour (sortie). */
export function projectionButtonClass(kind: "solid" | "outline") {
  return cx(
    "inline-flex min-h-[52px] items-center justify-center rounded-2xl px-6 font-display text-[17px] font-bold disabled:opacity-60",
    kind === "solid"
      ? "bg-ground text-night shadow-[0_5px_0_var(--brand-300)] active:translate-y-[5px] active:shadow-none motion-reduce:active:translate-y-0"
      : "border-2 border-brand-300 text-ground hover:bg-white/10",
  );
}

const fillQ = (s: string, n: number) => s.replace("{n}", String(n));
