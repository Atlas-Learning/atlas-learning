"use client";

import type { ReactNode } from "react";
import { ARABIC } from "@/lib/config";
import { useLang } from "@/lib/i18n";
import Eyebrow from "./Eyebrow";
import Reveal from "./Reveal";

const svgProps = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "var(--accent)",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

const cards: {
  icon: ReactNode;
  titleEn: string;
  titleAr: string;
  bodyEn: string;
  bodyAr: string;
}[] = [
  {
    icon: (
      <svg {...svgProps}>
        <path d="M13 2.5 L5 13.5 H11 L10 21.5 L19 9.5 H13 Z" />
      </svg>
    ),
    titleEn: "Easy to implement",
    titleAr: "سهولة التطبيق",
    bodyEn:
      "Bring in a class, run a short diagnostic, and Atlas maps every student's starting point — no long IT project to reach first value.",
    bodyAr:
      "يبدأ الأمر بصف دراسي واحد وتقييم تشخيصي قصير، فترسم المنصة نقطة انطلاق كل طالب — من دون أي مشروع تقني معقد.",
  },
  {
    icon: (
      <svg {...svgProps}>
        <path d="M12 6.4C12 6.4 9.6 4.4 3.4 4.9 V18 C9.6 17.5 12 19.4 12 19.4 S14.4 17.5 20.6 18 V4.9 C14.4 4.4 12 6.4 12 6.4 Z" />
        <path d="M12 6.4 V19.4" />
      </svg>
    ),
    titleEn: "Curriculum-aligned",
    titleAr: "التوافق مع المنهاج الدراسي",
    bodyEn:
      "Skills map to the curriculum frameworks your school already teaches, so mastery data speaks the same language as your reporting to regulators.",
    bodyAr:
      "تُربط المهارات بالمنهاج المعتمد في مدرستكم، لتتحدث بيانات الإتقان اللغة نفسها التي تعتمدها تقاريركم للجهات المعنية بالتعليم.",
  },
  {
    icon: (
      <svg {...svgProps}>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.4 V12 L15 14" />
      </svg>
    ),
    titleEn: "Less teacher workload",
    titleAr: "تخفيف العبء عن المعلمين",
    bodyEn:
      "Atlas does the tracking and flags who needs what, so teachers spend less time assembling data and more time teaching the students in front of them.",
    bodyAr:
      "تتولى المنصة تتبع مستوى كل طالب وتحدد احتياجاته، ليقضي المعلمون وقتاً أقل في تجميع البيانات ووقتاً أطول في التدريس الفعلي.",
  },
  {
    icon: (
      <svg {...svgProps}>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M3.5 12 H20.5" />
        <path d="M12 3.5 C14.6 6 14.6 18 12 20.5 C9.4 18 9.4 6 12 3.5 Z" />
      </svg>
    ),
    titleEn: "Bilingual & RTL native",
    titleAr: "ثنائية اللغة بواجهة عربية أصيلة",
    bodyEn:
      "Arabic isn't an afterthought — the interface, right-to-left experience and reporting are bilingual by design, with Arabic learning content expanding.",
    bodyAr:
      "لم تكن اللغة العربية إضافة لاحقة — فالواجهة والتجربة والتقارير ثنائية اللغة بحكم التصميم، مع توسع مستمر في المحتوى التعليمي العربي.",
  },
];

export default function Why() {
  const { en, ar } = useLang();

  return (
    <section
      id="why"
      style={{
        position: "relative",
        overflow: "hidden",
        background: "#FBFAF6",
        padding: "clamp(64px,9vw,112px) clamp(20px,5vw,48px)",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: -80,
          right: -90,
          width: 300,
          height: 300,
          borderRadius: "50%",
          border: "1.5px solid rgba(201,154,63,.12)",
          animation: "atlasDrift2 20s ease-in-out infinite",
          pointerEvents: "none",
        }}
      />
      <div style={{ maxWidth: 1140, margin: "0 auto" }}>
        <div style={{ maxWidth: 720 }}>
          <Eyebrow num="04" en="Why schools choose Atlas" ar="ما يميّز منصة أطلس" />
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
              Built for the realities of running a school.
            </h2>
          )}
          {ar && (
            <h3
              dir="rtl"
              style={{
                marginTop: 8,
                fontFamily: ARABIC,
                fontSize: "clamp(18px,2.2vw,24px)",
                lineHeight: 1.4,
                fontWeight: 600,
                color: "#15565E",
              }}
            >
              منصة صُممت لواقع العمل المدرسي اليومي.
            </h3>
          )}
          {en && (
            <p style={{ marginTop: 14, fontSize: 15, lineHeight: 1.6, color: "#4A483F", maxWidth: 560 }}>
              Not a feature list — the four things that decide whether a platform survives a real
              school year in the Gulf.
            </p>
          )}
          {ar && (
            <p
              dir="rtl"
              style={{
                marginTop: 14,
                fontFamily: ARABIC,
                fontSize: 14.5,
                lineHeight: 1.75,
                color: "#4A483F",
                maxWidth: 560,
              }}
            >
              ليست قائمة ميزات — بل العوامل الأربعة التي تحدد نجاح أي منصة تعليمية خلال عام دراسي
              كامل في مدارس دول الخليج.
            </p>
          )}
        </div>

        <Reveal
          style={{
            marginTop: 32,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
            gap: 18,
          }}
        >
          {cards.map((c) => (
            <div
              key={c.titleEn}
              style={{ background: "#FFFFFF", border: "1px solid #E7E2D6", borderRadius: 14, padding: 22 }}
            >
              <span
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 9,
                  background: "#F1EDE3",
                  border: "1px solid #E5E0D3",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {c.icon}
              </span>
              {en && (
                <div style={{ marginTop: 14, fontSize: 15.5, fontWeight: 600, color: "#0E353B" }}>
                  {c.titleEn}
                </div>
              )}
              {ar && (
                <div
                  dir="rtl"
                  style={{
                    marginTop: 3,
                    fontFamily: ARABIC,
                    fontSize: 14,
                    fontWeight: 600,
                    color: "#15565E",
                  }}
                >
                  {c.titleAr}
                </div>
              )}
              {en && (
                <p style={{ marginTop: 10, fontSize: 13.5, lineHeight: 1.6, color: "#55534A" }}>
                  {c.bodyEn}
                </p>
              )}
              {ar && (
                <p
                  dir="rtl"
                  style={{
                    marginTop: 8,
                    fontFamily: ARABIC,
                    fontSize: 13,
                    lineHeight: 1.75,
                    color: "#7A756A",
                  }}
                >
                  {c.bodyAr}
                </p>
              )}
            </div>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
