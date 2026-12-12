"use client";

import { ARABIC, MONO } from "@/lib/config";
import { useLang } from "@/lib/i18n";
import Eyebrow from "./Eyebrow";
import Reveal from "./Reveal";

const founders = [
  {
    name: "Nassim Boughazi",
    photo: "/founders/nassim.jpg",
    role: "Co-founder · Engineering & go-to-market",
    roleAr: "شريك مؤسس · الهندسة ودخول السوق",
    bio: "Builds Atlas end to end and drives its market entry. At Atlas he leads product engineering alongside growth, partnerships and go-to-market across the GCC.",
    bioAr:
      "يتولى بناء منصة أطلس من طرف إلى طرف ويقود دخولها إلى السوق. يشرف في أطلس على هندسة المنتج إلى جانب النمو والشراكات والتوسع في دول الخليج.",
    linkedin: "https://www.linkedin.com/in/nassimboughazi/",
  },
  {
    name: "Yasmine Al Bydeoi",
    photo: "/founders/yasmine.jpg",
    role: "Co-founder · Pedagogy & localization",
    roleAr: "شريكة مؤسسة · المناهج والتوطين",
    bio: "Instructional designer and localization expert who has built e-learning for international teams. At Atlas she leads pedagogy, curriculum mapping and learning-experience localization.",
    bioAr:
      "مصممة تعليمية وخبيرة توطين، طوّرت تجارب تعلم إلكتروني لفرق دولية. تقود في أطلس أصول التدريس ومواءمة المناهج وتوطين تجربة التعلم.",
    linkedin: "https://www.linkedin.com/in/yasmine-al-bydeoi-b159ab213/",
  },
];

export default function About() {
  const { en, ar, t } = useLang();

  return (
    <section
      id="about"
      style={{ background: "#FBFAF6", padding: "clamp(64px,9vw,112px) clamp(20px,5vw,48px)" }}
    >
      <div style={{ maxWidth: 1140, margin: "0 auto" }}>
        <div style={{ maxWidth: 720 }}>
          <Eyebrow num="06" en="About" ar="نبذة عنا" />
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
              About Atlas Learning.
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
              نبذة عن أطلس للتعلّم.
            </h3>
          )}
          <div
            style={{
              marginTop: 20,
              border: "1px solid #E7E2D6",
              borderRadius: 14,
              background: "#FCFBF7",
              padding: 24,
            }}
          >
            {en && (
              <p style={{ fontSize: 15, lineHeight: 1.65, color: "#4A483F" }}>
                Atlas Learning is an education-technology company building a bilingual,
                Arabic–English mastery platform for K-12 schools across the GCC. We started from a
                simple conviction: schools in the region deserve to see — and prove — exactly how
                much each student is learning, in the languages they actually teach in. Atlas pairs
                learning science with a measurement engine that tracks mastery skill by skill, so
                teachers can act early and leaders can show real progress.
              </p>
            )}
            {ar && (
              <p
                dir="rtl"
                style={{
                  fontFamily: ARABIC,
                  fontSize: 14,
                  lineHeight: 1.85,
                  color: "#6E6A5C",
                }}
              >
                أطلس للتعلّم شركة تقنيات تعليمية تبني منصة ثنائية اللغة (عربية–إنجليزية) لقياس
                الإتقان في مراحل التعليم المدرسي (K-12) بدول الخليج. انطلقنا من قناعة بسيطة: تستحق مدارس
                المنطقة أن ترى — وأن تُثبت — بدقة مقدار ما يتعلمه كل طالب، وباللغات التي تُدرَّس
                بها فعلاً. تجمع منصة أطلس بين علوم التعلم ومحرك قياس يتتبع الإتقان مهارةً تلو
                الأخرى، ليتحرك المعلمون مبكراً ويقدّم القادة أدلة ملموسة على التقدم.
              </p>
            )}
          </div>
        </div>

        <Reveal
          style={{
            marginTop: 32,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: 20,
            maxWidth: 760,
          }}
        >
          {founders.map((f) => (
            <div
              key={f.name}
              style={{
                background: "#FFFFFF",
                border: "1px solid #E7E2D6",
                borderRadius: 16,
                padding: 26,
                display: "flex",
                gap: 18,
                alignItems: "flex-start",
              }}
            >
              <div
                style={{
                  position: "relative",
                  width: 76,
                  height: 76,
                  borderRadius: "50%",
                  flex: "none",
                  border: "1px solid #E2DCCD",
                  background:
                    "repeating-linear-gradient(135deg, #F4F1EA, #F4F1EA 8px, #EDE8DC 8px, #EDE8DC 16px)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  overflow: "hidden",
                }}
              >
                <span
                  style={
                    ar
                      ? { fontFamily: ARABIC, fontSize: 10.5, color: "#A39D8C" }
                      : {
                          fontFamily: MONO,
                          fontSize: 9,
                          letterSpacing: 1,
                          textTransform: "uppercase",
                          color: "#A39D8C",
                        }
                  }
                >
                  {t("Photo", "صورة")}
                </span>
                {/* the photo covers the placeholder; a missing file 404s and reveals it */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={f.photo}
                  alt={f.name}
                  style={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    borderRadius: "50%",
                  }}
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 18, fontWeight: 600, color: "#0E353B" }}>{f.name}</div>
                <div
                  dir={ar ? "rtl" : undefined}
                  style={
                    ar
                      ? { marginTop: 5, fontFamily: ARABIC, fontSize: 12.5, color: "#A39D8C" }
                      : {
                          marginTop: 5,
                          fontFamily: MONO,
                          fontSize: 11,
                          letterSpacing: ".5px",
                          textTransform: "uppercase",
                          color: "#A39D8C",
                        }
                  }
                >
                  {ar ? f.roleAr : f.role}
                </div>
                {en && (
                  <p style={{ marginTop: 12, fontSize: 13.5, lineHeight: 1.6, color: "#55534A" }}>
                    {f.bio}
                  </p>
                )}
                {ar && (
                  <p
                    dir="rtl"
                    style={{
                      marginTop: 12,
                      fontFamily: ARABIC,
                      fontSize: 13,
                      lineHeight: 1.75,
                      color: "#55534A",
                    }}
                  >
                    {f.bioAr}
                  </p>
                )}
                <a
                  href={f.linkedin}
                  target="_blank"
                  rel="noopener"
                  className="a-link-in"
                  style={ar ? { fontFamily: ARABIC } : undefined}
                >
                  <span style={{ color: "var(--accent)" }}>in</span> {t("LinkedIn", "لينكدإن")} ↗
                </a>
              </div>
            </div>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
