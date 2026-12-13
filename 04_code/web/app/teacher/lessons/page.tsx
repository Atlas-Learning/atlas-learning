"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { EmptyState, ErrorPanel, Loading, PageHeader, buttonClass } from "@/components/ui";
import { SchoolItemRow } from "@/components/SchoolItemRow";
import { api } from "@/lib/api";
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
            <Link href="/teacher/imports" className={buttonClass("secondary")}>{t("library.import")}</Link>
            <Link href="/teacher/lessons/new" className={buttonClass("primary")}>{t("library.new")}</Link>
          </div>
        }
      />
      {items.length === 0 ? (
        <EmptyState title={t("library.title")} body={t("library.empty")} />
      ) : (
        <ul className="rounded-2xl bg-white px-6 ring-1 ring-sand-200">
          {items.map((it) => <SchoolItemRow key={it.id} it={it} onRemoved={load} onChanged={load} />)}
        </ul>
      )}
    </div>
  );
}
