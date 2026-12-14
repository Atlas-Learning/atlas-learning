"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useLang } from "@/components/LanguageProvider";
import { cx } from "@/components/ui";
import type { CheckInProgress } from "@/lib/types";

/**
 * Mise en page projetable (E2, refonte G2) : code en très grand, compteurs lisibles de loin, une
 * tuile anonyme par élève (invariant 5 : aucun nom, aucun identifiant — le serveur n'en envoie
 * pas). En plein écran, rendu dans <body> (portail) : rien de l'application ne dépasse.
 */
export function ProjectionLayout({
  code,
  progress,
  fullscreen,
  open,
  children,
}: {
  code: string | null;
  progress: CheckInProgress | null;
  fullscreen?: boolean;
  /** Check-in ouvert : un élève pas encore arrivé est « en attente », pas « absent ». */
  open?: boolean;
  children?: React.ReactNode;
}) {
  const { t, dir } = useLang();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const c = progress?.counts;
  const absentKey = open ? "checkin.waiting" : "checkin.absent";
  const body = (
    <div dir={dir} className={cx("bg-brand-800 text-white", fullscreen ? "fixed inset-0 z-[100] overflow-auto p-10 sm:p-14" : "rounded-2xl p-6 sm:p-8")}>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div>
          <p className="text-lg text-brand-100">{t("checkin.code2")}</p>
          <p className={cx("mt-2 font-bold tabular-nums tracking-[0.12em]", fullscreen ? "text-[9rem] leading-none" : "text-7xl")} data-ltr>
            {code ?? "····"}
          </p>
          {/* retours test 3 : un check-in fermé ne demande plus de saisir le code */}
          <p className="mt-4 text-lg text-brand-100">{t(open === false ? "checkin.code.closed" : "checkin.code.hint")}</p>
          {c && (
            <dl className="mt-8 grid grid-cols-2 gap-4">
              {(["joined", "in_progress", "finished", "absent"] as const).map((k) => (
                <div key={k} className="rounded-2xl bg-white/10 px-5 py-4">
                  <dd className="text-4xl font-semibold tabular-nums">{c[k]}<span className="text-xl font-normal text-brand-100"> {t("checkin.of")} {c.expected}</span></dd>
                  <dt className="mt-1 text-base text-brand-100">{t(k === "absent" ? absentKey : `checkin.${k === "in_progress" ? "inprogress" : k}` as "checkin.joined")}</dt>
                </div>
              ))}
            </dl>
          )}
        </div>
        <div>
          <p className="mb-4 text-lg text-brand-100">{t("checkin.tiles.hint2")}</p>
          <div className="grid grid-cols-6 gap-3 sm:grid-cols-8">
            {(progress?.tiles ?? []).map((tile, i) => (
              <div
                key={i}
                className={cx(
                  "grid aspect-square place-items-center rounded-xl text-lg font-semibold",
                  tile.state === "finished" && "bg-teal-300 text-brand-900",
                  tile.state === "in_progress" && "bg-gold-300 text-brand-900",
                  tile.state === "absent" && "bg-white/10",
                )}
              >
                {tile.state === "in_progress" && <span className="tabular-nums" data-ltr>{fillQ(t("checkin.tile.q"), tile.n_answered + 1)}</span>}
              </div>
            ))}
          </div>
          <ul className="mt-6 flex flex-wrap gap-x-8 gap-y-2 text-base text-brand-100">
            <li className="flex items-center gap-2"><span className="h-4 w-4 rounded bg-white/10 ring-1 ring-white/20" />{t(absentKey)}</li>
            <li className="flex items-center gap-2"><span className="h-4 w-4 rounded bg-gold-300" />{t("checkin.legend.inprogress")}</li>
            <li className="flex items-center gap-2"><span className="h-4 w-4 rounded bg-teal-300" />{t("checkin.finished")}</li>
          </ul>
          {children}
        </div>
      </div>
    </div>
  );
  if (fullscreen && mounted) return createPortal(body, document.body);
  return body;
}

const fillQ = (s: string, n: number) => s.replace("{n}", String(n));
