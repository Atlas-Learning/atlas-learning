"use client";

import { ARABIC, DEMO_MAILTO, MONO, PILOT_MAILTO } from "@/lib/config";
import { useLang } from "@/lib/i18n";
import Eyebrow from "./Eyebrow";
import Reveal from "./Reveal";

export default function Contact() {
  const { en, ar, t } = useLang();
  const arFont = ar ? { fontFamily: ARABIC } : undefined;

  return (
    <section
      id="contact"
      style={{
        background: "#F4F1EA",
        padding: "clamp(64px,9vw,112px) clamp(20px,5vw,48px)",
        borderTop: "1px solid #E7E2D6",
      }}
    >
      <div style={{ maxWidth: 1140, margin: "0 auto" }}>
        <Eyebrow num="08" en="Book a demo" ar="طلب عرض توضيحي" />
        {en && (
          <h2
            style={{
              marginTop: 14,
              fontSize: "clamp(24px,3vw,36px)",
              lineHeight: 1.15,
              letterSpacing: "-.025em",
              fontWeight: 600,
              color: "#0E353B",
            }}
          >
            See Atlas with your school&apos;s context.
          </h2>
        )}
        {ar && (
          <h2
            dir="rtl"
            style={{
              marginTop: 14,
              fontFamily: ARABIC,
              fontSize: "clamp(21px,2.6vw,30px)",
              lineHeight: 1.3,
              fontWeight: 600,
              color: "#0E353B",
            }}
          >
            شاهدوا منصة أطلس في سياق مدرستكم.
          </h2>
        )}
        {en && (
          <p
            style={{
              marginTop: 16,
              fontSize: "clamp(15px,1.6vw,17px)",
              lineHeight: 1.6,
              color: "#4A483F",
              maxWidth: 520,
            }}
          >
            Request a live demo or a classroom pilot. Reach us directly — no form.
          </p>
        )}
        {ar && (
          <p
            dir="rtl"
            style={{
              marginTop: 16,
              fontFamily: ARABIC,
              fontSize: "clamp(15px,1.6vw,17px)",
              lineHeight: 1.8,
              color: "#4A483F",
              maxWidth: 520,
            }}
          >
            اطلبوا عرضاً توضيحياً مباشراً أو برنامجاً تجريبياً في صفوفكم. تواصلوا معنا مباشرة —
            من دون أي نماذج.
          </p>
        )}

        <Reveal style={{ marginTop: 28, display: "flex", gap: 14, flexWrap: "wrap" }}>
          <a href={DEMO_MAILTO} className="a-btn-primary" style={arFont}>
            {t("Book a demo", "طلب عرض توضيحي")}
          </a>
          <a href={PILOT_MAILTO} className="a-btn-ghost a-btn-ghost--light" style={arFont}>
            {t("Request a pilot", "طلب برنامج تجريبي")}
          </a>
        </Reveal>

        <a href={DEMO_MAILTO} className="a-mail">contact@atlaslearning.ae</a>
        <div
          dir={ar ? "rtl" : undefined}
          style={
            ar
              ? { marginTop: 12, fontFamily: ARABIC, fontSize: 12.5, color: "#A39D8C" }
              : { marginTop: 12, fontFamily: MONO, fontSize: 11, letterSpacing: ".5px", color: "#A39D8C" }
          }
        >
          {t(
            "Placeholder — replace with real mailbox once set up.",
            "نص مؤقت — يُستبدل بالبريد الإلكتروني الفعلي عند تجهيزه."
          )}
        </div>
      </div>
    </section>
  );
}
