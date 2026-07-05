"use client";

import { ARABIC, MONO } from "@/lib/config";
import { useLang } from "@/lib/i18n";

// Section eyebrow ("01  The problem") — number stays Latin/mono, label localizes.
export default function Eyebrow({
  num,
  en,
  ar,
  color = "#55534A",
}: {
  num: string;
  en: string;
  ar: string;
  color?: string;
}) {
  const { ar: isAr } = useLang();
  return (
    <div
      style={
        isAr
          ? { fontFamily: ARABIC, fontSize: 13, color }
          : {
              fontFamily: MONO,
              fontSize: 12,
              letterSpacing: 1.2,
              textTransform: "uppercase",
              color,
            }
      }
    >
      <span
        style={{
          color: "var(--accent)",
          fontFamily: MONO,
          fontSize: 12,
          letterSpacing: 1.2,
        }}
      >
        {num}
      </span>{" "}
      &nbsp;{isAr ? ar : en}
    </div>
  );
}
