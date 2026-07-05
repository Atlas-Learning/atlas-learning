"use client";

import { ARABIC, MONO } from "@/lib/config";
import { useLang } from "@/lib/i18n";
import Eyebrow from "./Eyebrow";
import Reveal from "./Reveal";

const roleCards = [
  {
    label: "Student view",
    labelAr: "واجهة الطالب",
    name: "Student",
    nameAr: "الطالب",
    desc: "warm, encouraging, tablet-first",
    descAr: "تجربة محفّزة ومشجّعة، مصممة للأجهزة اللوحية أولاً",
  },
  {
    label: "Teacher view",
    labelAr: "واجهة المعلم",
    name: "Teacher",
    nameAr: "المعلم",
    desc: "dense, scannable, institutional",
    descAr: "عرض غني بالبيانات وسهل التصفح، بطابع مؤسسي",
  },
  {
    label: "Parent view",
    labelAr: "واجهة ولي الأمر",
    name: "Parent",
    nameAr: "ولي الأمر",
    desc: "reassuring, simple, mobile-first",
    descAr: "واجهة بسيطة ومطمئنة، مصممة للهاتف أولاً",
  },
];

export default function HowItWorks() {
  const { en, ar, t } = useLang();
  const monoLabel = (size: number) =>
    ar
      ? ({ fontFamily: ARABIC, fontSize: size + 1.5, color: "#A39D8C" } as const)
      : ({
          fontFamily: MONO,
          fontSize: size,
          letterSpacing: 1,
          textTransform: "uppercase",
          color: "#A39D8C",
        } as const);

  return (
    <section
      id="product"
      style={{
        background: "#F4F1EA",
        padding: "clamp(64px,9vw,112px) clamp(20px,5vw,48px)",
        borderTop: "1px solid #E7E2D6",
        borderBottom: "1px solid #E7E2D6",
      }}
    >
      <div style={{ maxWidth: 1140, margin: "0 auto" }}>
        <div style={{ maxWidth: 720 }}>
          <Eyebrow num="03" en="How it works" ar="كيف تعمل المنصة" />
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
              See Atlas in your school&apos;s workflow.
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
              شاهدوا منصة أطلس ضمن سير العمل اليومي في مدرستكم.
            </h3>
          )}
        </div>

        {/* illustrative mastery trajectory */}
        <Reveal
          style={{
            marginTop: 32,
            background: "#FFFFFF",
            border: "1px solid #E2DCCD",
            borderRadius: 16,
            padding: "clamp(20px,3vw,30px)",
          }}
        >
          <div dir={ar ? "rtl" : undefined} style={{ ...monoLabel(11), marginBottom: 22 }}>
            {t("The learning trajectory — illustrative", "مسار التعلّم — نموذج توضيحي")}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 0, minWidth: 0 }}>
            <span
              style={{
                width: 30,
                height: 30,
                borderRadius: "50%",
                background: "#15565E",
                flex: "none",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#F3EFE6",
                fontSize: 14,
              }}
            >
              ✓
            </span>
            <span style={{ flex: 1, height: 3, background: "#15565E", minWidth: 10 }} />
            <span style={{ width: 30, height: 30, borderRadius: "50%", background: "#2A8F98", flex: "none" }} />
            <span
              style={{
                flex: 1,
                height: 3,
                background: "linear-gradient(90deg, #2A8F98, #C99A3F)",
                minWidth: 10,
              }}
            />
            <span
              style={{
                position: "relative",
                flex: "none",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <span
                style={{
                  position: "absolute",
                  width: 46,
                  height: 46,
                  borderRadius: "50%",
                  background: "rgba(201,154,63,.2)",
                  animation: "atlasPulse 2.6s ease-in-out infinite",
                }}
              />
              <span
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: "50%",
                  background: "var(--accent)",
                  position: "relative",
                }}
              />
            </span>
            <span
              style={{
                flex: 1,
                height: 3,
                background:
                  "repeating-linear-gradient(90deg, #DED8C9, #DED8C9 5px, transparent 5px, transparent 10px)",
                minWidth: 10,
              }}
            />
            <span
              style={{
                width: 30,
                height: 30,
                borderRadius: "50%",
                border: "2px solid #D4CEBF",
                background: "#FBFAF6",
                flex: "none",
              }}
            />
            <span
              style={{
                flex: 1,
                height: 3,
                background:
                  "repeating-linear-gradient(90deg, #DED8C9, #DED8C9 5px, transparent 5px, transparent 10px)",
                minWidth: 10,
              }}
            />
            <span
              style={{
                width: 34,
                height: 34,
                borderRadius: 9,
                background: "rgba(201,154,63,.14)",
                border: "1px solid rgba(201,154,63,.4)",
                flex: "none",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--accent)",
                fontSize: 16,
              }}
            >
              ★
            </span>
          </div>
          <div
            dir={ar ? "rtl" : undefined}
            style={
              ar
                ? {
                    display: "flex",
                    gap: "14px 22px",
                    flexWrap: "wrap",
                    marginTop: 20,
                    fontFamily: ARABIC,
                    fontSize: 12.5,
                    color: "#8A8474",
                  }
                : {
                    display: "flex",
                    gap: "14px 22px",
                    flexWrap: "wrap",
                    marginTop: 20,
                    fontFamily: MONO,
                    fontSize: 11,
                    color: "#8A8474",
                  }
            }
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
              <span style={{ width: 9, height: 9, borderRadius: "50%", background: "#15565E" }} />
              {t("Mastered", "مهارات مُتقنة")}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
              <span style={{ width: 9, height: 9, borderRadius: "50%", background: "#C99A3F" }} />
              {t("Practicing now", "قيد التدريب حالياً")}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
              <span style={{ width: 9, height: 9, borderRadius: "50%", border: "2px solid #D4CEBF" }} />
              {t("Not yet reached", "لم تُدرَس بعد")}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
              <span style={{ color: "var(--accent)" }}>★</span>
              {t("Grade-level goal", "هدف الصف الدراسي")}
            </span>
          </div>
        </Reveal>

        {/* hero product frame */}
        <Reveal
          style={{
            marginTop: 36,
            background: "#FFFFFF",
            border: "1px solid #E2DCCD",
            borderRadius: 16,
            overflow: "hidden",
            boxShadow: "0 30px 60px -40px rgba(14,53,59,.4)",
          }}
        >
          <div
            style={{
              height: 40,
              display: "flex",
              alignItems: "center",
              gap: 7,
              padding: "0 16px",
              borderBottom: "1px solid #EDE8DC",
              background: "#FBFAF6",
            }}
          >
            <span style={{ width: 10, height: 10, borderRadius: "50%", background: "#E0DBCD" }} />
            <span style={{ width: 10, height: 10, borderRadius: "50%", background: "#E0DBCD" }} />
            <span style={{ width: 10, height: 10, borderRadius: "50%", background: "#E0DBCD" }} />
            <span
              style={{
                marginInlineStart: 14,
                ...(ar
                  ? { fontFamily: ARABIC, fontSize: 12.5, color: "#A39D8C" }
                  : { fontFamily: MONO, fontSize: 11, color: "#A39D8C" }),
              }}
            >
              {t("atlas · product screen", "أطلس · شاشة من المنصة")}
            </span>
          </div>
          <div
            style={{
              aspectRatio: "16 / 9",
              background:
                "repeating-linear-gradient(135deg, #F4F1EA, #F4F1EA 11px, #EFEBE0 11px, #EFEBE0 22px)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
            }}
          >
            <span
              style={
                ar
                  ? { fontFamily: ARABIC, fontSize: 14.5, color: "#6E6A5C" }
                  : {
                      fontFamily: MONO,
                      fontSize: 13,
                      letterSpacing: 1,
                      textTransform: "uppercase",
                      color: "#6E6A5C",
                    }
              }
            >
              {t("Product — hero screen", "الشاشة الرئيسية للمنصة")}
            </span>
            <span style={monoLabel(11)}>
              {t("Real MVP screenshot to be supplied", "ستُضاف لقطة شاشة حقيقية من المنصة لاحقاً")}
            </span>
          </div>
        </Reveal>

        {/* role-based views (feature, pending confirmation) */}
        <div style={{ marginTop: 32 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <h3
              dir={ar ? "rtl" : undefined}
              style={{
                fontSize: "clamp(17px,2vw,21px)",
                fontWeight: 600,
                letterSpacing: ar ? 0 : "-.01em",
                color: "#0E353B",
                ...(ar ? { fontFamily: ARABIC } : {}),
              }}
            >
              {t("A view for every role", "واجهة مخصصة لكل مستخدم")}
            </h3>
            <span
              dir={ar ? "rtl" : undefined}
              style={{
                display: "inline-block",
                ...(ar
                  ? { fontFamily: ARABIC, fontSize: 11.5 }
                  : { fontFamily: MONO, fontSize: 10, letterSpacing: 1, textTransform: "uppercase" as const }),
                color: "#8A6B1E",
                background: "rgba(201,154,63,.12)",
                border: "1px solid rgba(201,154,63,.32)",
                padding: "3px 8px",
                borderRadius: 6,
              }}
            >
              {t(
                "Confirm reflects actual MVP before finalizing",
                "بانتظار التأكد من مطابقتها للنسخة الأولى من المنصة"
              )}
            </span>
          </div>
          <Reveal
            style={{
              marginTop: 20,
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: 18,
            }}
          >
            {roleCards.map((c) => (
              <div key={c.name}>
                <div
                  style={{
                    aspectRatio: "4 / 3",
                    borderRadius: 12,
                    border: "1px solid #E2DCCD",
                    background:
                      "repeating-linear-gradient(135deg, #FCFBF7, #FCFBF7 10px, #F4F0E6 10px, #F4F0E6 20px)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <span
                    style={
                      ar
                        ? { fontFamily: ARABIC, fontSize: 12.5, color: "#8A8474" }
                        : {
                            fontFamily: MONO,
                            fontSize: 11,
                            letterSpacing: 1,
                            textTransform: "uppercase",
                            color: "#8A8474",
                          }
                    }
                  >
                    {ar ? c.labelAr : c.label}
                  </span>
                </div>
                <div
                  dir={ar ? "rtl" : undefined}
                  style={{
                    marginTop: 10,
                    fontSize: 13.5,
                    color: "#55534A",
                    ...(ar ? { fontFamily: ARABIC } : {}),
                  }}
                >
                  <strong style={{ color: "#0E353B", fontWeight: 600 }}>
                    {ar ? c.nameAr : c.name}
                  </strong>{" "}
                  — {ar ? c.descAr : c.desc}
                </div>
              </div>
            ))}
          </Reveal>
        </div>
      </div>
    </section>
  );
}
