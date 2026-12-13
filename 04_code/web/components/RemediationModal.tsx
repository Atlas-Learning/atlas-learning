"use client";

import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Button, Spinner } from "@/components/ui";
import { FlagButton } from "@/components/FlagButton";
import { api } from "@/lib/api";
import type { RemediationPreview } from "@/lib/types";
import { MathText } from "@/components/MathText";

/**
 * Déclenchement remédiation (écran C, P0). Montre que l'outil AGIT, pas seulement diagnostique.
 * États : génération en cours → exercice prêt → assigné. L'exercice cible la cause racine.
 */
export function RemediationModal({
  competencyCode,
  classroomId,
  studentId,
  onClose,
}: {
  competencyCode: string;
  classroomId: string;
  studentId: string;
  onClose: () => void;
}) {
  const { t, lang, dir } = useLang();
  const [preview, setPreview] = useState<RemediationPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [assigned, setAssigned] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // H17 : Échap ferme la fenêtre, comme « Close » et un clic à côté.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // H17 : « Assign » crée un VRAI devoir de 5 questions pour cet élève sur l'étape manquante
  // (avant : le bouton ne faisait que changer de libellé, rien n'arrivait chez l'élève).
  async function assign() {
    if (!preview?.competency_id) return;
    setBusy(true); setError(null);
    try {
      const due = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
      const hw = await api.homeworkCreate(classroomId, {
        competency_ids: [preview.competency_id], n_questions: 5, due_on: due, student_ids: [studentId],
      });
      setAssigned(hw.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    setPreview(null);
    setAssigned(null);
    api
      .remediation(competencyCode, lang)
      .then(setPreview)
      .catch((e) => setError(e.message));
  }, [competencyCode, lang]);

  const targetLabel =
    preview && (lang === "ar" ? preview.competency_label_ar : preview.competency_label_en);

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-sand-900/40 p-0 sm:items-center sm:p-4"
      onClick={onClose}
      dir={dir}
    >
      <div
        className="w-full max-w-lg animate-fade-up rounded-t-2xl bg-white p-6 shadow-lift sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <h3 className="text-lg font-semibold text-sand-800">{t("remediation.title")}</h3>
            <p className="mt-0.5 text-sm text-sand-500">{t("remediation.targets")}</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-sand-400 hover:bg-sand-100" aria-label={t("common.close")}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {targetLabel && (
          <div className="mt-4 rounded-xl bg-gold-50 px-4 py-2.5 text-sm font-medium text-gold-700 ring-1 ring-gold-200">
            {targetLabel}
          </div>
        )}

        <div className="mt-4">
          {error && <p className="text-sm text-danger">{error}</p>}

          {!preview && !error && (
            <div className="flex items-center gap-3 py-8 text-sand-500">
              <Spinner /> <span className="text-sm">{t("remediation.generating")}</span>
            </div>
          )}

          {preview && !preview.available && (
            <p className="rounded-xl bg-sand-50 px-4 py-6 text-center text-sm text-sand-500">
              {t("remediation.none")}
            </p>
          )}

          {preview?.available && preview.content && (
            <div>
              <p className="mb-2 text-sm text-sand-500">{t("remediation.preview.note")}</p>
              <div className="rounded-xl bg-sand-50 p-4">
                <p className="text-base font-medium text-sand-800"><MathText text={preview.content.stem} /></p>
                {Array.isArray(preview.content.options) && (
                  <ul className="mt-2 list-disc ps-5 text-sm text-sand-800">
                    {preview.content.options.map((o, i) => <li key={i} className="num">{o}</li>)}
                  </ul>
                )}
              </div>
              {preview.item_id && <div className="mt-3"><FlagButton itemId={preview.item_id} /></div>}
            </div>
          )}
        </div>

        {assigned && (
          <p className="mt-4 text-sm text-sand-800">
            {t("remediation.assigned.note")}{" "}
            <a href={`/teacher/${classroomId}/homework/${assigned}`} className="font-semibold text-brand-600 hover:underline">{t("remediation.assigned.open")}</a>
          </p>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            {t("common.close")}
          </Button>
          {preview?.available && preview.competency_id && (
            <Button disabled={!!assigned || busy} onClick={assign}>
              {assigned ? t("remediation.assigned") : t("remediation.assign")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
