"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { fill } from "@/lib/i18n";
import { Button, EmptyState, ErrorPanel, Loading, PageHeader, StatusPill } from "@/components/ui";
import { Section, ShareBar } from "@/components/school/kit";
import { api } from "@/lib/api";
import type { ArCoverage, ArItem } from "@/lib/types";

/**
 * Console linguiste (Mouvement 02) — « faire descendre l'arabe dans le contenu ».
 * La machine (Groq/ALLaM) PROPOSE, le linguiste VALIDE. Le gate ar_validated reste
 * la seule porte vers le pool servi aux élèves.
 */
export default function ArabicConsolePage() {
  return (
    <AppShell>
      <ArabicConsole />
    </AppShell>
  );
}

function ArabicConsole() {
  const { t } = useLang();
  const [items, setItems] = useState<ArItem[] | null>(null);
  const [coverage, setCoverage] = useState<ArCoverage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () =>
    api
      .arPending()
      .then((r) => {
        setItems(r.items);
        setCoverage(r.coverage);
      })
      .catch((e) => setError(e.message));

  useEffect(() => {
    load();
  }, []);

  if (error) return <ErrorPanel detail={error} />;
  if (!items || !coverage) return <Loading label={t("common.loading")} />;

  const pct = Math.round(coverage.pct_validated * 100);

  // Maquette v3 « DirArabe » (écran 34) : l'anglais et l'arabe côte à côte, l'état en pastille.
  return (
    <div>
      <PageHeader title={t("ar.title")} subtitle={t("ar.subtitle")} />

      {/* Couverture AR — preuve mesurable de la descente (prérequis KSA). */}
      <Section
        className="mb-5"
        title={t("ar.coverage")}
        aside={(
          <span className="font-semibold tabular-nums text-ink">
            {coverage.ar_validated} <span className="font-normal text-ink-muted">{fill(t("ar.coverage.of"), { n: coverage.total_items })}</span>
          </span>
        )}
      >
        <ShareBar value={pct / 100} className="mb-2" />
      </Section>

      {items.length === 0 ? (
        <EmptyState art="upToDate" title={t("ar.none")} />
      ) : (
        <Section title={`${t("ar.pending.title")} · ${items.length}`}>
          <ul>
            {items.map((it) => (
              <ArRow key={it.item_id} item={it} onChanged={load} />
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

function ArRow({ item, onChanged }: { item: ArItem; onChanged: () => void }) {
  const { t } = useLang();
  const [busy, setBusy] = useState<"propose" | "validate" | null>(null);
  const [local, setLocal] = useState<ArItem>(item);

  const propose = async () => {
    setBusy("propose");
    try {
      setLocal(await api.arPropose(item.item_id));
    } finally {
      setBusy(null);
    }
  };
  const validate = async () => {
    setBusy("validate");
    try {
      await api.arValidate(item.item_id);
      onChanged(); // l'item quitte la worklist (linguist_validated)
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className="border-t border-line py-4 first:border-t-0">
      <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <div>
          <p className="text-[13px] font-medium text-ink-muted">{t("ar.en")}</p>
          <p className="mt-0.5 font-semibold text-ink" data-ltr>{local.content_en.stem}</p>
        </div>
        <div>
          <p className="text-[13px] font-medium text-ink-muted">{t("ar.ar")}</p>
          <p className="mt-0.5 text-ink" dir="rtl" lang="ar">
            {local.content_ar?.stem ?? <span className="text-ink-muted">{t("ar.notyet")}</span>}
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        {local.content_ar ? (
          <StatusPill tone={local.math_preserved ? "navy" : "amber"}>{local.math_preserved ? t("ar.math.ok") : t("ar.math.warn")}</StatusPill>
        ) : <span />}
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="text" onClick={propose} disabled={busy !== null}>
            {busy === "propose" ? t("ar.proposing") : t("ar.propose")}
          </Button>
          <Button variant="secondary" size="sm" onClick={validate} disabled={busy !== null || !local.content_ar}>
            {t("ar.validate")}
          </Button>
        </div>
      </div>
    </li>
  );
}
