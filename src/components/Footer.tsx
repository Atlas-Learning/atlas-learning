"use client";

import { ARABIC, MONO } from "@/lib/config";
import { useLang } from "@/lib/i18n";

export default function Footer() {
  const { ar } = useLang();

  return (
    <footer
      style={{
        background: "#FBFAF6",
        borderTop: "1px solid #E7E2D6",
        padding: "28px clamp(20px,5vw,48px)",
      }}
    >
      <div
        style={{
          maxWidth: 1140,
          margin: "0 auto",
          display: "flex",
          alignItems: "center",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span
            style={{
              width: 24,
              height: 24,
              borderRadius: 7,
              background: "#0E353B",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flex: "none",
            }}
          >
            <span style={{ width: 9, height: 9, border: "2px solid var(--accent)", borderRadius: "50%" }} />
          </span>
          <span style={{ fontWeight: 700, fontSize: 15, color: "#0E353B" }}>Atlas Learning</span>
          {ar && (
            <span style={{ fontFamily: ARABIC, fontSize: 15, color: "#A39D8C", fontWeight: 500 }}>
              أطلس للتعلّم
            </span>
          )}
        </span>
        <span style={{ flex: 1 }} />
        <span style={{ fontFamily: MONO, fontSize: 12, color: "#8A8474" }}>© 2026</span>
        <span style={{ color: "#CFC8B8" }}>·</span>
        <a href="https://atlaslearning.ae" target="_blank" rel="noopener" className="a-foot">
          atlaslearning.ae
        </a>
      </div>
    </footer>
  );
}
