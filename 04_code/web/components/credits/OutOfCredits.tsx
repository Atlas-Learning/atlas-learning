"use client";

import { useState } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { Button, buttonClass } from "@/components/ui";
import { Icon } from "@/components/ds/Icon";
import { rememberPassBack, renewLabel, useCredits, type CreditGap } from "@/lib/credits";
import { fill } from "@/lib/i18n";

/**
 * D3 · Crédits épuisés (maquettes `b2c/D3CreditsEpuisesAssistant`, `D3CreditsEpuisesDepot`) : ce
 * qui est gardé, puis les sorties, toutes de même poids (aucun bouton plein). « Get an AI Pass »
 * (K7) n'apparaît que si l'achat est ouvert à ce compte ; elle ne passe jamais devant les autres.
 * `copyText` : la demande à coller dans son propre assistant (mode sans connecteur, J5).
 */
export function OutOfCredits({ gap, kind, copyText, onKeep }: {
  gap: CreditGap; kind: "assistant" | "document"; copyText?: string; onKeep: () => void;
}) {
  const { t, lang } = useLang();
  const [copied, setCopied] = useState(false);
  const credits = useCredits();
  const renew = renewLabel(gap.renews_on, lang);
  const copy = async () => {
    try { await navigator.clipboard.writeText(copyText ?? ""); setCopied(true); } catch { setCopied(false); }
  };
  const Exit = ({ icon, title, body, children }: { icon: string; title: string; body: string; children: React.ReactNode }) => (
    <li className="flex flex-col gap-2.5 rounded-3xl border border-line bg-surface p-5">
      <div className="flex items-center gap-3">
        <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-action-tint text-action"><Icon name={icon} size={20} /></span>
        <h3 className="font-display text-lg font-bold text-ink">{title}</h3>
      </div>
      <p className="flex-1 text-ink">{body}</p>
      <div>{children}</div>
    </li>
  );
  return (
    <section role="alert" className="mt-5 flex flex-col gap-4 rounded-[28px] border border-line bg-ground p-5 sm:p-6">
      <h2 className="text-balance font-display text-xl font-bold text-ink">
        {gap.have === 0 ? fill(t("cr.out.title"), { n: gap.monthly }) : fill(t("cr.out.title.short"), { need: gap.need, have: gap.have })}
      </h2>
      <p className="flex items-start gap-2.5 rounded-2xl border border-line bg-surface px-4 py-3 text-ink">
        <Icon name="check" size={18} className="mt-1 shrink-0 text-action" />
        <span><strong className="font-semibold">{t(kind === "assistant" ? "cr.out.saved.asst" : "cr.out.saved.doc")}</strong> {t("cr.out.saved.note")}</span>
      </p>
      <ul className="grid gap-4 sm:grid-cols-2">
        {credits?.applies && credits.pass_available && (
          <Exit icon="plus" title={t("cr.out.pass")} body={t("cr.out.pass.body")}>
            <Link href="/teacher/credits/pass" onClick={rememberPassBack} className={buttonClass("secondary")}>{t("cr.out.pass.cta")}</Link>
          </Exit>
        )}
        <Exit icon="calendar" title={t("cr.out.wait")} body={fill(t(kind === "assistant" ? "cr.out.wait.asst" : "cr.out.wait.doc"), { n: gap.monthly, date: renew })}>
          <Button variant="secondary" onClick={onKeep}>{t(kind === "assistant" ? "cr.out.wait.cta" : "cr.out.wait.cta.doc")}</Button>
        </Exit>
        {credits?.applies && credits.school && (
          <Exit icon="message" title={t("cr.out.school")} body={t("cr.out.school.body")}>{null}</Exit>
        )}
        {kind === "assistant" && copyText && (
          <Exit icon="copy" title={t("cr.out.own")} body={t("cr.out.own.body")}>
            <Button variant="secondary" onClick={copy}>{t(copied ? "cr.out.own.copied" : "cr.out.own.cta")}</Button>
          </Exit>
        )}
        <Exit icon="pencil" title={t("cr.out.write")} body={t(kind === "assistant" ? "cr.out.write.asst" : "cr.out.write.doc")}>
          <Link href="/teacher/lessons/new" className={buttonClass("secondary")}>{t("cr.out.write.cta")}</Link>
        </Exit>
      </ul>
    </section>
  );
}
