"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Card, EmptyState, ErrorPanel, Loading, cx } from "@/components/ui";
import { SchoolItemRow } from "@/components/SchoolItemRow";
import { api } from "@/lib/api";
import type { SchoolItem } from "@/lib/types";

// Bibliothèque d'exercices de l'école (refonte E2). Hors mesure tant qu'Atlas ne les a pas revus :
// on montre l'avancement vers le seuil de réponses (Q7), jamais un résultat d'élève.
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
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-sand-800">{t("library.title")}</h1>
          <p className="mt-1 text-sm text-sand-500">{t("library.subtitle")}</p>
        </div>
        <Link href="/teacher/lessons/new" className={cx("rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-700")}>
          + {t("library.new")}
        </Link>
      </header>
      {items.length === 0 ? (
        <EmptyState title={t("library.title")} body={t("library.empty")} />
      ) : (
        <Card className="p-5">
          <ul className="space-y-3">
            {items.map((it) => (
              <SchoolItemRow key={it.id} it={it} onRemoved={load} />
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
