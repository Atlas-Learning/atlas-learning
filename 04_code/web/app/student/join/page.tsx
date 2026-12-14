"use client";

import { useRef, useState } from "react";
import { sound } from "@/lib/sound";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageProvider";
import { Dalil } from "@/components/ds/Dalil";
import { BIG, HomeBar, RoundAction, Stage, StudentFrame } from "@/components/student/StudentShell";
import { useStudentAge } from "@/components/student/age";
import { Button, cx } from "@/components/ui";
import { api, ApiError } from "@/lib/api";

// S1 · Rejoindre (écran 25, maquettes v3 EleveRejoindre, EleveRejoindreErreur,
// EleveRejoindreAutreClasse) : Dalil, quatre cases, avance automatique, collage accepté, un seul
// bouton (gris tant que le code est incomplet). Code inconnu ou fermé, autre classe : bandeau ambre.
export default function JoinPage() {
  return (
    <AppShell chrome="none">
      <JoinView />
    </AppShell>
  );
}

const LEN = 4;

function JoinView() {
  const { t, lang } = useLang();
  const router = useRouter();
  const [digits, setDigits] = useState<string[]>(Array(LEN).fill(""));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const age = useStudentAge();
  const code = digits.join("");

  function setFrom(index: number, raw: string) {
    const clean = raw.replace(/\D/g, "");
    if (!clean) {
      setDigits((d) => d.map((x, i) => (i === index ? "" : x)));
      return;
    }
    setDigits((d) => {
      const next = [...d];
      for (let k = 0; k < clean.length && index + k < LEN; k++) next[index + k] = clean[k];
      return next;
    });
    refs.current[Math.min(index + clean.length, LEN - 1)]?.focus();
    setError(null);
  }

  function onKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    // Retours test 2 : un chiffre tapé remplace celui de la case, sans sélection de texte (la
    // sélection rendue en gris par certains navigateurs cachait les chiffres).
    if (/^\d$/.test(e.key)) {
      e.preventDefault();
      setFrom(index, e.key);
      return;
    }
    // retours test 4 : retour arrière toujours géré ici (le curseur peut être avant le chiffre) :
    // il efface la case, ou la précédente si celle-ci est déjà vide
    if (e.key === "Backspace" || e.key === "Delete") {
      e.preventDefault();
      if (digits[index]) setDigits((d) => d.map((x, i) => (i === index ? "" : x)));
      else if (e.key === "Backspace" && index > 0) {
        refs.current[index - 1]?.focus();
        setDigits((d) => d.map((x, i) => (i === index - 1 ? "" : x)));
      }
      setError(null);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const step = e.key === "ArrowRight" ? 1 : -1;   // les cases restent de gauche à droite
      refs.current[Math.max(0, Math.min(LEN - 1, index + step))]?.focus();
    } else if (e.key === "Enter" && code.length === LEN) {
      join();
    }
  }

  async function join() {
    if (code.length !== LEN || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.joinCheckin(code, lang);
      sound.play("join");
      router.push(`/student?session=${r.session_id}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setError(t("join.error.code"));
      else if (e instanceof ApiError && e.status === 403) setError(t("join.error.member"));
      else setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <StudentFrame>
      {/* La matière du check-in n'est pas connue avant d'avoir rejoint : fond sky, sans pastille. */}
      <div className="flex items-center">
        <span className="ps-4 sm:ps-7"><RoundAction label={t("join.back")} icon="chevron-left" href="/student" /></span>
        <div className="min-w-0 flex-1"><HomeBar logo={false} /></div>
      </div>
      <Stage
        age={age}
        art={age === "senior" ? undefined : <Dalil pose="hello" age={age === "young" ? "young" : "middle"} size={260} className="max-md:h-[130px] max-md:w-[130px]" />}
        title={t("join.title")}
        titleClass="md:!text-[44px] md:!leading-[50px]"
      >
        {/* Le code se lit toujours de gauche à droite, même en arabe. */}
        <div className="mt-1.5 flex gap-2.5 sm:gap-3.5" dir="ltr" role="group" aria-label={t("checkin.code")}>
          {digits.map((d, i) => (
            <input
              key={i}
              ref={(el) => { refs.current[i] = el; }}
              value={d}
              onChange={(e) => setFrom(i, e.target.value)}
              onKeyDown={(e) => onKeyDown(i, e)}
              onFocus={(e) => { const el = e.currentTarget; requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length)); }}
              onClick={(e) => { const el = e.currentTarget; el.setSelectionRange(el.value.length, el.value.length); }}
              inputMode="numeric"
              // retours test 5 : la saisie automatique du navigateur cachait la phrase d'aide
              autoComplete="one-time-code"
              name={`atlas-code-${i}`}
              data-1p-ignore
              data-lpignore="true"
              maxLength={i === 0 ? LEN : 1}
              autoFocus={i === 0}
              aria-label={`${t("checkin.code")} ${i + 1}`}
              className={cx(
                "num h-[92px] w-[72px] rounded-[22px] border-2 bg-surface text-center font-display text-[44px] font-bold text-ink caret-transparent outline-none focus-visible:outline-none [-webkit-text-fill-color:currentColor] focus:border-[3px] focus:border-action sm:h-28 sm:w-[92px] sm:text-[56px]",
                error ? "border-progress" : "border-hatch",
              )}
            />
          ))}
        </div>
        {/* place réservée : le message n'aplatit pas la page quand il apparaît */}
        {error ? (
          <p className="max-w-[480px] rounded-2xl border-2 border-progress/50 bg-progress-tint px-[18px] py-3.5 text-lg text-ink" role="alert">{error}</p>
        ) : (
          <p className="min-h-[58px] max-w-[480px] text-lg text-sky-deep">{t("join.body")}</p>
        )}
        <div>
          <Button className={cx(BIG, "min-w-[170px]")} disabled={code.length !== LEN || busy} onClick={join}>
            {t("join.submit")}
          </Button>
        </div>
      </Stage>
    </StudentFrame>
  );
}
