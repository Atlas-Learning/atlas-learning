"use client";

import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { Button, buttonClass, cx } from "@/components/ui";
import { Dalil } from "@/components/ds/Dalil";
import { Icon } from "@/components/ds/Icon";
import { fill } from "@/lib/i18n";

export type StartState = { group: string; students: number; cards_handed: boolean; first_checkin: boolean };

/**
 * B5 · Première semaine (maquette `b2c/B5PremiereSemaineARevoir`) : trois étapes avant le premier
 * check-in d'un enseignant individuel. Élèves ajoutés, cartes distribuées (déclaratif, ou un élève
 * déjà entré par sa carte), premier check-in lancé. Une seule action pleine : la prochaine étape.
 * « Done » en bleu marine, pas en teal : ce n'est pas une maîtrise (invariant 9).
 */
export function FirstSteps({ start, eyebrow, busy, noMeasure, onHanded, onLaunch }: {
  start: StartState; eyebrow: string; busy: boolean; noMeasure: boolean; onHanded: () => void; onLaunch: () => void;
}) {
  const { t } = useLang();
  const hasStudents = start.students > 0;
  const next = !hasStudents ? 1 : !start.cards_handed ? 2 : 3;
  const Step = ({ n, done, title, body, children }: { n: number; done: boolean; title: string; body: string; children?: React.ReactNode }) => (
    <li className="flex gap-4 border-t border-line py-5">
      <span aria-hidden className={cx("grid h-10 w-10 shrink-0 place-items-center rounded-full font-display font-bold",
        done ? "bg-action text-white" : "bg-action-tint text-action")}>
        {done ? <Icon name="check" size={18} /> : n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-ink">{title}</h2>
          <span className={cx("shrink-0 text-sm font-semibold", done ? "text-action" : "text-ink-muted")}>{t(done ? "start.done" : "start.todo")}</span>
        </div>
        <p className="text-ink-muted">{body}</p>
        {children && <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1">{children}</div>}
      </div>
    </li>
  );
  const LINK = "inline-flex min-h-[44px] items-center font-semibold text-action hover:underline";
  return (
    <div className="flex flex-col gap-3">
      <section className="rounded-3xl border border-line bg-surface px-5 pt-6 sm:px-7">
        <div className="flex items-center gap-4 pb-5">
          <Dalil pose="hello" size={76} />
          <div className="min-w-0">
            <p className="text-sm text-ink-muted">{eyebrow}</p>
            <h1 className="text-balance font-display text-[26px] font-bold leading-8 text-ink">{t("start.title")}</h1>
          </div>
        </div>
        <ol>
          <Step n={1} done={hasStudents} title={t("start.s1")}
            body={hasStudents ? fill(t("start.s1.done"), { n: start.students, name: `⁨${start.group}⁩` }) : t("start.s1.todo")}>
            {hasStudents
              ? <Link href="/teacher/students" className={LINK}>{t("start.s1.manage")}</Link>
              : <Link href="/teacher/students/add" className={buttonClass("primary")}>{t("cards.add.cta")}</Link>}
          </Step>
          <Step n={2} done={start.cards_handed} title={t("start.s2")} body={t("start.s2.body")}>
            {hasStudents && (
              <>
                <Link href="/teacher/students/cards" className={start.cards_handed ? LINK : buttonClass(next === 2 ? "primary" : "secondary")}>{t("start.s2.print")}</Link>
                {!start.cards_handed && <button type="button" className={LINK} disabled={busy} onClick={onHanded}>{t("start.s2.handed")}</button>}
              </>
            )}
          </Step>
          <Step n={3} done={false} title={t("start.s3")} body={t(noMeasure ? "start.s3.nomeasure" : "start.s3.body")}>
            {hasStudents && !noMeasure && (
              <Button variant={next === 3 ? "primary" : "secondary"} disabled={busy} onClick={onLaunch}>{t("start.s3.launch")}</Button>
            )}
          </Step>
        </ol>
      </section>
      <p className="px-1 text-sm text-ink-muted">{t("start.after")}</p>
    </div>
  );
}
