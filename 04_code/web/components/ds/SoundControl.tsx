"use client";

import { useLang } from "@/components/LanguageProvider";
import { Icon } from "@/components/ds/Icon";
import { sound, useMuted, useStudentSound } from "@/lib/sound";

/**
 * Commande muet de l'univers élève, toujours visible (kit V02). La monter arme le son de l'écran :
 * elle ne se place que dans la coque de l'élève, jamais côté adulte ni en projection.
 */
export function SoundControl() {
  const { t } = useLang();
  useStudentSound();
  const muted = useMuted();
  const label = muted ? t("sound.unmute") : t("sound.mute");
  return (
    <button
      type="button"
      aria-pressed={muted}
      aria-label={label}
      title={label}
      onClick={() => {
        sound.setMuted(!muted);
        if (muted) sound.play("toggle", { on: true });
      }}
      className="grid h-11 w-11 place-items-center rounded-full text-sand-800 hover:bg-sand-50 hover:text-brand-600"
    >
      <Icon name={muted ? "mute" : "sound"} size={22} />
    </button>
  );
}
