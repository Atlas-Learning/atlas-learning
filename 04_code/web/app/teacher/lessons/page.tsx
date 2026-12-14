"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell, useMe } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";

import { EmptyState, ErrorPanel, Loading, PageHeader, buttonClass } from "@/components/ui";
import { SchoolItemRow } from "@/components/SchoolItemRow";
import { api } from "@/lib/api";
import { fill } from "@/lib/i18n";
import type { SchoolItem } from "@/lib/types";

// Mes exercices (refonte E2, G2) — maquette v2 « Enseignant · Mes exercices ». Hors mesure tant
// qu'Atlas ne les a pas revus : avancement vers le seuil (Q7), jamais un résultat d'élève.
export default function LibraryPage() {
  return (
    <AppShell>
      <Library />
    </AppShell>
  );
}

function Library() {
  const { t } = useLang();
  const me = useMe();
  // Retours test 2 : l'assistant n'apparaît que si l'IA est vraiment utilisable (activée par l'IT
  // de l'école ET clé Atlas valide) ; sans IA, l'import reste possible pour les fichiers CSV/JSON.
  const [aiOn, setAiOn] = useState(false);
  const schoolId = me?.schools?.[0]?.id;
  useEffect(() => {
    if (!schoolId) return;
    api.docImportCaps(schoolId).then((c) => setAiOn(!!c.ai)).catch(() => setAiOn(false));
  }, [schoolId]);
  const [items, setItems] = useState<SchoolItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => api.schoolItems().then((r) => setItems(r.items)).catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, []);

  if (error) return <ErrorPanel detail={error} />;
  if (!items) return <Loading label={t("common.loading")} />;
  return (
    <div>
      <PageHeader
        title={t("library.title")}
        subtitle={t("library.subtitle2")}
        actions={
          <div className="flex flex-wrap gap-3">
            {aiOn && <Link href="/teacher/assistant" className={buttonClass("secondary")}>{t("library.assistant")}</Link>}
            <Link href="/teacher/imports" className={buttonClass("secondary")}>{aiOn ? t("library.import") : t("library.import.file")}</Link>
            <Link href="/teacher/lessons/new" className={buttonClass("primary")}>{t("library.new")}</Link>
          </div>
        }
      />
      {items.some((x) => x.mine && x.suspect) && (
        <div className="mb-4 rounded-2xl bg-gold-50 px-5 py-4 text-[15px] font-semibold text-sand-800 ring-1 ring-gold-200" role="status">
          {fill(t("suspect.banner"), { n: items.filter((x) => x.mine && x.suspect).length })}
        </div>
      )}
      {items.length === 0 ? (
        <EmptyState art="noExercise" title={t("library.title")} body={t("library.empty")} />
      ) : (
        <ul className="rounded-2xl bg-white px-6 ring-1 ring-sand-200">
          {items.map((it) => <SchoolItemRow key={it.id} it={it} onRemoved={load} onChanged={load} />)}
        </ul>
      )}
    </div>
  );
}
