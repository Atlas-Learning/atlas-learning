"use client";

import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Button, TileMark } from "@/components/ui";
import { Banner, Dialog, FormError } from "@/components/teacher-tools/kit";
import { StudentPreview } from "@/components/teacher-tools/StudentPreview";
import { FlagButton } from "@/components/FlagButton";
import { api } from "@/lib/api";
import type { RemediationPreview } from "@/lib/types";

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
  const { t, lang } = useLang();
  const [preview, setPreview] = useState<RemediationPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [assigned, setAssigned] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // H17 : Échap ferme la fenêtre, comme « Close » et un clic à côté (géré par `Dialog`).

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
    <Dialog
      title={t("remediation.title")}
      sub={t("remediation.targets")}
      labelledBy="remediation-title"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t("common.close")}</Button>
          {preview?.available && preview.competency_id && (
            <Button disabled={!!assigned || busy} onClick={assign}>
              {assigned ? t("remediation.assigned") : t("remediation.assign")}
            </Button>
          )}
        </>
      }
    >
      {targetLabel && (
        <p className="flex items-center gap-2.5 font-display text-[17px] font-semibold text-ink">
          <TileMark kind="next" /> {targetLabel}
        </p>
      )}

      {error && <FormError>{error}</FormError>}

      {!preview && !error && (
        <div role="status" className="flex flex-col gap-2.5 rounded-2xl bg-ground p-4">
          <span className="block h-5 w-[80%] animate-pulse rounded-full bg-unmeasured" />
          <span className="block h-11 w-full animate-pulse rounded-[12px] bg-unmeasured" />
          <span className="text-sm text-ink-muted">{t("remediation.generating")}</span>
        </div>
      )}

      {preview && !preview.available && (
        <p className="rounded-2xl bg-ground px-4 py-6 text-center text-ink-muted">{t("remediation.none")}</p>
      )}

      {preview?.available && preview.content && (
        <div>
          <p className="mb-2 text-sm text-ink-muted">{t("remediation.preview.note")}</p>
          <StudentPreview stem={preview.content.stem ?? ""} options={Array.isArray(preview.content.options) ? preview.content.options : undefined} />
          {preview.item_id && <div className="mt-1"><FlagButton itemId={preview.item_id} /></div>}
        </div>
      )}

      {assigned && (
        <Banner tone="teal">
          {t("remediation.assigned.note")}{" "}
          <a href={`/teacher/${classroomId}/homework/${assigned}`} className="font-semibold text-action underline">{t("remediation.assigned.open")}</a>
        </Banner>
      )}
    </Dialog>
  );
}
