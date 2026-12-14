"use client";

import { useState } from "react";
import { FAQS } from "@/lib/faq";
import { useLang } from "@/lib/i18n";
import { H2 } from "./ui";

export default function Faq() {
  const { en, t } = useLang();
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="faq" className="section">
      <div className="wrap">
        <H2 style={{ marginBottom: 24 }}>{t("Questions school leaders ask us", "أسئلة يطرحها علينا قادة المدارس")}</H2>
        <div>
          {FAQS.map((f, i) => {
            const shown = open === i;
            return (
              <div key={f.q} className="faq-item">
                <h3 style={{ margin: 0 }}>
                  <button type="button" className="faq-q" aria-expanded={shown} aria-controls={`faq-${i}`} onClick={() => setOpen(shown ? null : i)}>
                    <span>{en ? f.q : f.qAr}</span>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"
                      aria-hidden="true" style={{ flex: "none" }}>
                      <path d="M5 12h14" />{!shown && <path d="M12 5v14" />}
                    </svg>
                  </button>
                </h3>
                <div id={`faq-${i}`} className="faq-a" hidden={!shown}>
                  {(en ? f.a : f.aAr).map((p) => <p key={p}>{p}</p>)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
