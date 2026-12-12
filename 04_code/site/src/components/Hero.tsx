"use client";

import { ARABIC, DEMO_MAILTO, MONO, SHOW_GRID } from "@/lib/config";
import { useLang } from "@/lib/i18n";

export default function Hero() {
  const { en, ar, t } = useLang();
  const arFont = ar ? { fontFamily: ARABIC } : undefined;

  return (
    <section
      id="top"
      style={{
        position: "relative",
        background: "#FBFAF6",
        overflow: "hidden",
        borderBottom: "1px solid #E7E2D6",
      }}
    >
      {SHOW_GRID && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage:
              "linear-gradient(to right, rgba(14,53,59,.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(14,53,59,.045) 1px, transparent 1px)",
            backgroundSize: "46px 46px",
            WebkitMaskImage: "radial-gradient(120% 90% at 78% 32%, #000, transparent 72%)",
            maskImage: "radial-gradient(120% 90% at 78% 32%, #000, transparent 72%)",
            pointerEvents: "none",
          }}
        />
      )}
      <div
        style={{
          position: "absolute",
          bottom: -130,
          left: -110,
          width: 340,
          height: 340,
          borderRadius: "50%",
          border: "1.5px solid rgba(42,143,152,.10)",
          animation: "atlasDrift 19s ease-in-out infinite",
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: -70,
          right: "6%",
          width: 180,
          height: 180,
          borderRadius: "50%",
          border: "1.5px solid rgba(201,154,63,.12)",
          animation: "atlasDrift2 15s ease-in-out infinite",
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "relative",
          maxWidth: 1140,
          margin: "0 auto",
          padding: "clamp(56px,9vw,116px) clamp(20px,5vw,48px) clamp(28px,4vw,40px)",
          display: "flex",
          gap: "clamp(32px,6vw,64px)",
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <div style={{ flex: "1 1 500px", minWidth: 280, animation: "atlasRise .6s ease both" }}>
          <div
            style={
              ar
                ? {
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 9,
                    fontFamily: ARABIC,
                    fontSize: 13,
                    color: "#15565E",
                  }
                : {
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 9,
                    fontFamily: MONO,
                    fontSize: 11.5,
                    letterSpacing: 1.6,
                    textTransform: "uppercase",
                    color: "#15565E",
                  }
            }
          >
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--accent)" }} />
            {t("For K-12 school leaders", "لقيادات التعليم المدرسي (K-12)")}
          </div>
          {en && (
            <h1
              style={{
                marginTop: 20,
                fontSize: "clamp(34px,5vw,58px)",
                lineHeight: 1.18,
                letterSpacing: "-.025em",
                fontWeight: 600,
                color: "#0E353B",
              }}
            >
              Give your school the{" "}
              <span style={{ borderBottom: "4px solid var(--accent)", paddingBottom: 0 }}>
                proof of learning
              </span>{" "}
              families and regulators ask for.
            </h1>
          )}
          {ar && (
            <h2
              dir="rtl"
              style={{
                marginTop: 14,
                fontFamily: ARABIC,
                fontSize: "clamp(22px,3vw,34px)",
                lineHeight: 1.35,
                fontWeight: 600,
                color: "#15565E",
              }}
            >
              امنحوا مدرستكم دليلاً ملموساً على التعلّم يطمئن أولياء الأمور ويلبي متطلبات الجهات المعنية بالتعليم.
            </h2>
          )}
          {en && (
            <p
              style={{
                marginTop: 22,
                fontSize: "clamp(16px,1.7vw,19px)",
                lineHeight: 1.6,
                color: "#4A483F",
                maxWidth: 560,
              }}
            >
              Atlas continuously measures each student&apos;s mastery — skill by skill — and shows
              teachers exactly where to focus, so your school can demonstrate real progress.
            </p>
          )}
          {ar && (
            <p
              dir="rtl"
              style={{
                marginTop: 12,
                fontFamily: ARABIC,
                fontSize: "clamp(15px,1.6vw,17px)",
                lineHeight: 1.85,
                color: "#5C5A50",
                maxWidth: 560,
              }}
            >
              تقيس منصة أطلس مستوى إتقان كل طالب بشكل مستمر — مهارةً تلو الأخرى — وتوجّه
              المعلمين إلى مواطن التركيز بدقة، لتتمكن مدرستكم من إثبات تقدّم ملموس وقابل للقياس.
            </p>
          )}
          <div style={{ marginTop: 30, display: "flex", gap: 14, flexWrap: "wrap" }}>
            <a href={DEMO_MAILTO} className="a-btn-primary" style={arFont}>
              {t("Book a demo", "طلب عرض توضيحي")}
            </a>
            <a href="#product" className="a-btn-ghost" style={arFont}>
              {t("See how it works ↓", "استكشفوا كيف تعمل ↓")}
            </a>
          </div>
        </div>

        {/* animated knowledge-graph / mastery orbit */}
        <div
          style={{
            flex: "1 1 300px",
            minWidth: 240,
            display: "flex",
            justifyContent: "center",
            animation: "atlasRise .8s ease both",
          }}
        >
          <div style={{ position: "relative", width: "min(360px, 74vw)", aspectRatio: "1" }}>
            <div style={{ position: "absolute", inset: 0, border: "1.5px solid #DED8C9", borderRadius: "50%" }} />
            <div style={{ position: "absolute", inset: "17%", border: "1.5px solid #CBC4B2", borderRadius: "50%" }} />
            <div style={{ position: "absolute", inset: "34%", border: "1.5px solid #2A8F98", borderRadius: "50%" }} />
            <div style={{ position: "absolute", inset: 0, animation: "atlasSpin 26s linear infinite" }}>
              <span
                style={{
                  position: "absolute",
                  top: "50%",
                  left: "50%",
                  width: "50%",
                  height: 1,
                  background: "linear-gradient(90deg, rgba(42,143,152,.4), transparent)",
                  transformOrigin: "left center",
                }}
              />
              <span
                style={{
                  position: "absolute",
                  top: "50%",
                  left: "50%",
                  width: "50%",
                  height: 1,
                  background: "linear-gradient(90deg, rgba(201,154,63,.4), transparent)",
                  transformOrigin: "left center",
                  transform: "rotate(140deg)",
                }}
              />
            </div>
            <div style={{ position: "absolute", inset: 0, animation: "atlasSpin 34s linear infinite" }}>
              <span
                style={{
                  position: "absolute",
                  top: -6,
                  left: "50%",
                  marginLeft: -6,
                  width: 12,
                  height: 12,
                  borderRadius: "50%",
                  background: "#15565E",
                }}
              />
              <span
                style={{
                  position: "absolute",
                  bottom: "7%",
                  right: "4%",
                  width: 9,
                  height: 9,
                  borderRadius: "50%",
                  background: "#2A8F98",
                }}
              />
            </div>
            <div style={{ position: "absolute", inset: "17%", animation: "atlasSpinRev 22s linear infinite" }}>
              <span
                style={{
                  position: "absolute",
                  top: "50%",
                  left: -5,
                  marginTop: -5,
                  width: 10,
                  height: 10,
                  borderRadius: "50%",
                  background: "var(--accent)",
                }}
              />
              <span
                style={{
                  position: "absolute",
                  top: "4%",
                  right: "12%",
                  width: 7,
                  height: 7,
                  borderRadius: "50%",
                  border: "2px solid #CBC4B2",
                  background: "#FBFAF6",
                }}
              />
            </div>
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <span
                style={{
                  position: "absolute",
                  width: 36,
                  height: 36,
                  borderRadius: "50%",
                  background: "rgba(224,180,92,.18)",
                  animation: "atlasPulse 3.2s ease-in-out infinite",
                }}
              />
              <span style={{ width: 16, height: 16, borderRadius: "50%", background: "var(--accent)" }} />
            </div>
          </div>
        </div>
      </div>

      {/* metadata strip */}
      <div style={{ position: "relative", borderTop: "1px solid #E7E2D6" }}>
        <div
          dir={ar ? "rtl" : undefined}
          style={
            ar
              ? {
                  maxWidth: 1140,
                  margin: "0 auto",
                  padding: "14px clamp(20px,5vw,48px)",
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "10px 22px",
                  fontFamily: ARABIC,
                  fontSize: 13,
                  color: "#8A8474",
                }
              : {
                  maxWidth: 1140,
                  margin: "0 auto",
                  padding: "14px clamp(20px,5vw,48px)",
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "10px 22px",
                  fontFamily: MONO,
                  fontSize: 11.5,
                  letterSpacing: ".6px",
                  textTransform: "uppercase",
                  color: "#8A8474",
                }
          }
        >
          <span>{t("For K-12 schools", "للتعليم المدرسي (K-12)")}</span>
          <span style={{ color: "#CFC8B8" }}>·</span>
          <span>{t("Bilingual EN / AR", "ثنائية اللغة: عربية وإنجليزية")}</span>
          <span style={{ color: "#CFC8B8" }}>·</span>
          <span>{t("RTL native", "واجهة عربية أصيلة")}</span>
          <span style={{ color: "#CFC8B8" }}>·</span>
          <span>{t("Built for the GCC", "صُممت لدول الخليج")}</span>
          {ar && (
            <>
              <span style={{ color: "#CFC8B8" }}>·</span>
              <span style={{ fontFamily: ARABIC, fontSize: 13.5, color: "#15565E" }}>
                أطلس للتعلّم
              </span>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
