"use client";

import { useRef, useState } from "react";
import { sound } from "@/lib/sound";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { BackLink } from "@/components/BackLink";
import { useLang } from "@/components/LanguageProvider";
import { Button, cx } from "@/components/ui";
import { api, ApiError } from "@/lib/api";

// S1 · Rejoindre (refonte G3, maquette v2 « eleve-rejoindre-un-check-in ») : quatre cases,
// avance automatique, collage accepté, un seul bouton (gris tant que le code est incomplet).
export default function JoinPage() {
  return (
    <AppShell narrow>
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
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      refs.current[index - 1]?.focus();
      setDigits((d) => d.map((x, i) => (i === index - 1 ? "" : x)));
      e.preventDefault();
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
    <div>
    <BackLink href="/student">{t("join.back")}</BackLink>
    <div className="flex min-h-[60vh] flex-col items-center justify-center py-10 text-center">
      <h1 className="text-3xl font-semibold text-sand-800 sm:text-4xl">{t("join.title")}</h1>
      <p className="mt-3 text-lg text-sand-500">{t("join.body")}</p>
      {/* Le code se lit toujours de gauche à droite, même en arabe. */}
      <div className="mt-8 flex gap-3" dir="ltr" role="group" aria-label={t("checkin.code")}>
        {digits.map((d, i) => (
          <input
            key={i}
            ref={(el) => { refs.current[i] = el; }}
            value={d}
            onChange={(e) => setFrom(i, e.target.value)}
            onKeyDown={(e) => onKeyDown(i, e)}
            inputMode="numeric"
            autoComplete="off"
            maxLength={i === 0 ? LEN : 1}
            autoFocus={i === 0}
            aria-label={`${t("checkin.code")} ${i + 1}`}
            className={cx(
              "num h-20 w-16 rounded-2xl border-2 bg-white text-center text-4xl font-semibold text-sand-800 caret-transparent outline-none [-webkit-text-fill-color:currentColor] sm:h-24 sm:w-[4.5rem]",
              error ? "border-gold-400" : "border-sand-300 focus:border-brand-600",
            )}
          />
        ))}
      </div>
      {/* place réservée : le message n'aplatit pas la page quand il apparaît */}
      <p className="mt-4 min-h-[1.5rem] text-[15px] font-medium text-gold-700" role="alert">{error ?? ""}</p>
      <Button className="mt-8 w-full max-w-[12.5rem] py-3.5 text-lg" disabled={code.length !== LEN || busy} onClick={join}>
        {t("join.submit")}
      </Button>
    </div>
    </div>
  );
}
