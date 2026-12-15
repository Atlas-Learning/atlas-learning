"use client";

import { QUIET_LINK } from "@/components/access/AuthFrame";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/components/LanguageProvider";
import { Button, cx } from "@/components/ui";
import { Dalil } from "@/components/ds/Dalil";
import { Icon } from "@/components/ds/Icon";
import { LangToggle, Wordmark } from "@/components/access/AuthFrame";
import { CodeBoxes } from "@/components/access/CodeBoxes";
import { CardScanner } from "@/components/cards/CardScanner";
import { BIG, Stage, StudentFrame, bigFor } from "@/components/student/StudentShell";
import { ageFromGrade, type StudentAge } from "@/components/student/age";
import { ApiError, api, endSession, reasonOf, setToken } from "@/lib/api";
import { fill, type DictKey } from "@/lib/i18n";

type Step = "choose" | "scan" | "type" | "confirm";
type Who = { token: string; sid?: string; name: string; group: string | null; grade: number | null };
const AGE_KEY = "atlas.enter.age";

/**
 * C1 · Entrer, C2 · « C'est bien toi ? » (maquettes `b2c/C1Entrer…`, `C2CestBienToi…`, états
 * `CEtats`). L'élève scanne le QR de sa carte ou tape l'identifiant et le code écrits dessous.
 * Avant la connexion, le niveau n'est pas connu : l'écran prend la variante du dernier élève entré
 * sur cet appareil (une tablette de classe sert un seul niveau), sinon la variante G3 à G8.
 * Le QR ouvert par l'appareil photo arrive ici avec son jeton dans le fragment de l'adresse.
 */
export default function EnterPage() {
  const router = useRouter();
  const { t } = useLang();
  const [step, setStep] = useState<Step>("choose");
  const [age, setAge] = useState<StudentAge>("middle");
  const [id, setId] = useState("");
  const [code, setCode] = useState("");
  const [who, setWho] = useState<Who | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DictKey | null>(null);
  const started = useRef(false);

  const signIn = useCallback(async (body: { token?: string; login_id?: string; code?: string }) => {
    setBusy(true); setError(null);
    try {
      const r = await api.cardSignIn(body);
      const a = ageFromGrade(r.grade);
      try { window.localStorage.setItem(AGE_KEY, a); } catch { /* stockage indisponible */ }
      setAge(a); setWho(r); setStep("confirm");
    } catch (e) {
      const reason = reasonOf(e);
      setError(reason === "blocked" || (e instanceof ApiError && e.status === 429) ? "enter.err.blocked"
        : reason === "expired" ? "enter.err.expired" : reason === "unknown" ? "enter.err.unknown" : "enter.err.other");
      setCode("");
      setStep(body.token ? "choose" : "type");
    }
    setBusy(false);
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    try {
      const a = window.localStorage.getItem(AGE_KEY);
      if (a === "young" || a === "middle" || a === "senior") setAge(a);
    } catch { /* stockage indisponible */ }
    const k = new URLSearchParams(window.location.hash.replace(/^#/, "")).get("k");
    if (k) {
      // Le jeton ne reste pas dans l'adresse ni dans l'historique de l'appareil partagé.
      window.history.replaceState(null, "", window.location.pathname);
      signIn({ token: k });
    }
  }, [signIn]);

  const yes = () => {
    if (!who) return;
    setToken(who.token, who.sid);
    router.replace("/student");
  };
  const no = () => {
    if (who) { setToken(who.token, who.sid); endSession(); }   // la session ouverte par la carte est fermée
    setWho(null); setId(""); setCode(""); setStep("choose"); setError("enter.notme");
  };

  const young = age === "young";
  const art = age === "senior" ? undefined
    : <Dalil pose="hello" age={young ? "young" : "middle"} size={260} className="max-md:h-[130px] max-md:w-[130px]" />;
  const tile = cx("at-press flex flex-col items-center justify-center gap-3 rounded-[28px] border-2 border-hatch bg-surface font-display font-bold text-ink hover:border-action",
    young ? "min-h-[190px] min-w-[210px] px-6 text-[26px]" : "min-h-[140px] min-w-[160px] px-5 text-lg");
  const message = error && <p role="alert" className="max-w-[480px] rounded-2xl border-2 border-hatch bg-surface px-[18px] py-3.5 text-lg text-ink">{t(error)}</p>;

  return (
    <StudentFrame>
      <header className="flex min-h-[64px] flex-none items-center justify-between gap-3 px-4 sm:min-h-[76px] sm:px-7">
        <Wordmark height={30} />
        <LangToggle />
      </header>

      {step === "confirm" && who ? (
        <Stage age={age} art={art}
          title={<>{fill(t("enter.hello"), { name: "⁨" + who.name + "⁩" })}<br />{t("enter.isyou")}</>}>
          {who.group && <p className="order-first font-display text-lg text-sky-deep"><bdi>{who.group}</bdi></p>}
          <div className="flex flex-wrap gap-3.5 pt-1 max-md:justify-center">
            <Button className={bigFor(age)} onClick={yes}>{t("enter.yes")}</Button>
            <Button variant="secondary" className={bigFor(age)} onClick={no}>{t("enter.no")}</Button>
          </div>
          <p className="text-lg text-sky-deep">{t("enter.no.help")}</p>
        </Stage>
      ) : step === "scan" ? (
        <Stage age={age} title={t("enter.scan.title")}>
          <CardScanner label={t("enter.scan.title")} onToken={(k) => signIn({ token: k })}
            onUnavailable={() => { setError("enter.err.camera"); setStep("type"); }} />
          <p className="max-w-[480px] text-lg text-sky-deep">{t("enter.scan.help")}</p>
          <div><Button variant="secondary" className={BIG} onClick={() => { setError(null); setStep("type"); }}>{t("enter.type.instead")}</Button></div>
        </Stage>
      ) : step === "type" ? (
        <Stage age={age} art={art} title={t("enter.type.title")} titleClass="md:!text-[40px] md:!leading-[46px]">
          <div className="flex flex-col gap-1.5">
            <p className="font-display font-semibold">{t("enter.type.id")}</p>
            <CodeBoxes big alnum dashAfter={4} length={6} value={id} onChange={(v) => { setId(v); setError(null); }} label={t("enter.type.id")} autoFocus />
          </div>
          <div className="flex flex-col gap-1.5">
            <p className="font-display font-semibold">{t("enter.type.code")}</p>
            <CodeBoxes big length={6} value={code} onChange={(v) => { setCode(v); setError(null); }} label={t("enter.type.code")}
              invalid={error === "enter.err.unknown"} />
          </div>
          {message ?? <p className="max-w-[480px] text-lg text-sky-deep">{t("enter.type.help")}</p>}
          <div className="flex flex-wrap gap-3.5 max-md:justify-center">
            <Button className={cx(BIG, "min-w-[120px]")} disabled={busy || id.length !== 6 || code.length !== 6}
              onClick={() => signIn({ login_id: id, code })}>{t("enter.go")}</Button>
            <Button variant="secondary" className={BIG} onClick={() => { setError(null); setStep("scan"); }}>{t("enter.scan.instead")}</Button>
          </div>
        </Stage>
      ) : (
        <Stage age={age} art={art} title={t(young ? "enter.title.young" : age === "senior" ? "enter.title.senior" : "enter.title")}
          lead={young ? undefined : t(age === "senior" ? "enter.lead.senior" : "enter.lead")}>
          <div className="flex flex-wrap gap-4 max-md:justify-center">
            {/* [À CLARIFIER] le kit n'a pas d'icône « QR » ni « clavier » : icônes voisines en attendant. */}
            <button type="button" className={tile} disabled={busy} onClick={() => { setError(null); setStep("scan"); }}>
              <Icon name="search" size={young ? 56 : 40} className="text-action" />{t("enter.scan")}
            </button>
            <button type="button" className={tile} disabled={busy} onClick={() => { setError(null); setStep("type"); }}>
              <Icon name="pencil" size={young ? 56 : 40} className="text-action" />{t(young ? "enter.type.young" : "enter.type")}
            </button>
          </div>
          {/* L2 : le site public envoie ici tous les élèves ; celui d'une école passe par son compte. */}
          <p className="mt-6"><a href="/login" className={QUIET_LINK}>{t("enter.school")}</a></p>
          {message}
        </Stage>
      )}
    </StudentFrame>
  );
}
