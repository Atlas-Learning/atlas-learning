"use client";

import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { Button } from "@/components/ui";
import { AuthCard, AuthPage, AuthTitle } from "@/components/access/AuthFrame";
import { Inline } from "@/components/atlas/kit";
import { api } from "@/lib/api";

type Outcome = "paid" | "failed" | "pending" | "canceled";

/**
 * Page de paiement SIMULÉE (démo et tests seulement ; le serveur la refuse en production et dès
 * que de vraies clés sont réglées). Elle tient la place de la page hébergée du prestataire : on y
 * choisit l'issue du paiement, puis on revient dans Atlas comme après un vrai paiement.
 */
export default function SimulatedPayPage() {
  const { t } = useLang();
  const [ref, setRef] = useState("");
  const [order, setOrder] = useState("");
  const [home, setHome] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setRef(q.get("ref") ?? ""); setOrder(q.get("order") ?? "");
    // retour : un chemin de l'app seulement (jamais une autre adresse)
    const b = q.get("back") ?? "";
    setHome(b.startsWith("/") && !b.startsWith("//") ? b : "");
  }, []);
  const back = (left = false) => window.location.assign(`${home || `/teacher/credits/pass/return?order=${order}`}${left ? "&left=1" : ""}`);
  const play = async (outcome: Outcome) => {
    setBusy(true); setError(false);
    try {
      if (outcome !== "canceled") await api.simulatePayment(ref, outcome);
      back(outcome === "canceled");
    } catch { setBusy(false); setError(true); }
  };
  return (
    <AuthPage>
      <AuthCard>
        <AuthTitle>{t("sim.title")}</AuthTitle>
        <p className="text-ink">{t("sim.body")}</p>
        {error && <Inline tone="error">{t("sim.err")}</Inline>}
        <Button disabled={busy || !ref} onClick={() => play("paid")} className="w-full">{t("sim.paid")}</Button>
        <Button variant="secondary" disabled={busy || !ref} onClick={() => play("failed")} className="w-full">{t("sim.failed")}</Button>
        <Button variant="secondary" disabled={busy || !ref} onClick={() => play("pending")} className="w-full">{t("sim.pending")}</Button>
        <Button variant="secondary" disabled={busy || !order} onClick={() => play("canceled")} className="w-full">{t("sim.left")}</Button>
      </AuthCard>
    </AuthPage>
  );
}
