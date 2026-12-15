"use client";

import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { buttonClass, cx } from "@/components/ui";
import { LangToggle, Wordmark } from "@/components/access/AuthFrame";
import type { DictKey } from "@/lib/i18n";

const CONTACT = "contact@atlaslearning.ae";
const PROVIDERS: { id: string; name: string; steps: number }[] = [
  { id: "claude", name: "Claude", steps: 4 },
  { id: "chatgpt", name: "ChatGPT", steps: 4 },
  { id: "gemini", name: "Gemini", steps: 4 },
  { id: "copilot", name: "Microsoft 365 Copilot", steps: 4 },
];

/**
 * J6 · Aide « Connect your AI assistant » : une marche à suivre par fournisseur. Page publique, sans
 * connexion (un admin IT la lit avant d'avoir un compte). Les étapes viennent des pages d'aide des
 * fournisseurs, relevées le 2026-12-15 et pas encore jouées sur de vrais comptes : la page le dit.
 * Aucune promesse sur ce qu'une offre permet. Pas de maquette : états selon `etats.md`.
 */
export default function AssistantsHelpPage() {
  const { t } = useLang();
  const k = (key: string) => t(key as DictKey);
  const mail = t("ah.contact").split("{mail}");
  return (
    <div className="min-h-screen bg-ground text-ink">
      <header className="flex min-h-[60px] items-center justify-between gap-3 border-b border-line bg-surface px-5">
        <Link href="/" aria-label={t("app.name")}><Wordmark height={30} /></Link>
        <LangToggle />
      </header>
      <main className="mx-auto flex w-full max-w-[820px] flex-col gap-5 px-5 py-8">
        <div>
          <h1 className="text-balance font-display text-[32px] font-bold leading-[38px]">{t("ah.title")}</h1>
          <p className="mt-2 text-lg text-ink">{t("ah.sub")}</p>
        </div>
        <nav aria-label={t("ah.steps")} className="flex flex-wrap gap-x-5 gap-y-1">
          {PROVIDERS.map((p) => <a key={p.id} href={`#${p.id}`} className="inline-flex min-h-[44px] items-center font-semibold text-action hover:underline">{p.name}</a>)}
          <a href="#other" className="inline-flex min-h-[44px] items-center font-semibold text-action hover:underline">{t("cn.paste.title")}</a>
        </nav>

        <Card title={t("ah.before.title")}>
          <Steps items={["ah.before.1", "ah.before.2", "ah.before.3"].map(k)} />
          <Link href="/teacher/connector" className={cx(buttonClass("secondary"), "mt-4")}>{t("ah.open")}</Link>
        </Card>

        {PROVIDERS.map((p) => (
          <Card key={p.id} id={p.id} title={p.name}>
            <p className="text-ink"><span className="font-semibold">{t("ah.who")} : </span>{k(`ah.${p.id}.who`)}</p>
            <h3 className="pb-1 pt-4 font-semibold text-ink">{t("ah.steps")}</h3>
            <Steps items={Array.from({ length: p.steps }, (_, i) => k(`ah.${p.id}.${i + 1}`))} />
            {p.id === "copilot" && (
              <a href={`mailto:${CONTACT}?subject=Atlas%20Learning%20agent%20for%20Microsoft%20365%20Copilot`} className={cx(buttonClass("secondary"), "mt-4")}>{t("ah.copilot.ask")}</a>
            )}
          </Card>
        ))}
        <p className="text-sm text-ink-muted">{t("ah.dated")}</p>

        <Card id="other" title={t("ah.other.title")}>
          <p className="text-ink">{t("ah.other.body")}</p>
          <Link href="/teacher/imports" className={cx(buttonClass("secondary"), "mt-4")}>{t("ah.other.cta")}</Link>
        </Card>

        <Card title={t("ah.try.title")}>
          <ul className="flex flex-col gap-2">
            {["ah.try.1", "ah.try.2", "ah.try.3", "ah.try.4"].map((key) => (
              <li key={key} dir="auto" className="rounded-2xl border border-line bg-ground px-4 py-2.5 text-ink">{k(key)}</li>
            ))}
          </ul>
          <p className="pt-4 text-ink">{t("ah.try.note")}</p>
        </Card>

        <Card title={t("ah.fix.title")}>
          <dl className="flex flex-col gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i}>
                <dt className="font-semibold text-ink">{k(`ah.fix.${i}.q`)}</dt>
                <dd className="text-ink">{k(`ah.fix.${i}.a`)}</dd>
              </div>
            ))}
          </dl>
          <p className="pt-4 text-ink">{mail[0]}<a href={`mailto:${CONTACT}`} dir="ltr" className="font-semibold text-action hover:underline">{CONTACT}</a>{mail[1]}</p>
        </Card>
      </main>
    </div>
  );
}

function Card({ title, id, children }: { title: string; id?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 rounded-3xl border border-line bg-surface px-6 pb-5 pt-5">
      <h2 className="pb-3 font-display text-xl font-bold text-ink"><bdi>{title}</bdi></h2>
      {children}
    </section>
  );
}

function Steps({ items }: { items: string[] }) {
  return <ol className="flex list-decimal flex-col gap-2 ps-6 text-ink">{items.map((x) => <li key={x}>{x}</li>)}</ol>;
}
