"use client";

import { useEffect, useState, type ReactNode } from "react";
import { LEGAL_DOCS, LEGAL_VERSION, loadLegal, type LegalDocKey, type LegalDocs, type LegalLang } from "@/content/legal";
import { C, CONTACT, DISPLAY } from "@/lib/config";
import { useLang } from "@/lib/i18n";

// Rendu des textes juridiques (copie de `web/content/legal/`, voir scripts/sync-legal.mjs).
// Mini-markdown, comme dans l'app : `## titre`, `- puce`, `| cellule | cellule |` (première ligne =
// en-tête), `**gras**`, paragraphes. Aucun HTML n'est interprété.
type Block = { kind: "h2"; text: string } | { kind: "p"; text: string } | { kind: "ul"; items: string[] } | { kind: "table"; rows: string[][] };

export function parseLegal(source: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of source.split("\n")) {
    const line = raw.trim();
    const last = blocks[blocks.length - 1];
    if (!line) continue;
    if (line.startsWith("## ")) blocks.push({ kind: "h2", text: line.slice(3) });
    else if (line.startsWith("- ")) {
      if (last && last.kind === "ul") last.items.push(line.slice(2)); else blocks.push({ kind: "ul", items: [line.slice(2)] });
    } else if (line.startsWith("|")) {
      const cells = line.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      if (last && last.kind === "table") last.rows.push(cells); else blocks.push({ kind: "table", rows: [cells] });
    } else blocks.push({ kind: "p", text: line });
  }
  return blocks;
}

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>);
}

export function LegalBlocks({ blocks }: { blocks: Block[] }) {
  return (
    <div className="legal">
      {blocks.map((b, i) => {
        if (b.kind === "h2") return <h2 key={i}>{b.text}</h2>;
        if (b.kind === "p") return <p key={i}>{inline(b.text)}</p>;
        if (b.kind === "ul") return <ul key={i}>{b.items.map((it, j) => <li key={j}>{inline(it)}</li>)}</ul>;
        const [head, ...rows] = b.rows;
        return (
          <div key={i} className="legal-table">
            <table>
              <thead><tr>{head.map((c, j) => <th key={j} scope="col">{c}</th>)}</tr></thead>
              <tbody>{rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{c}</td>)}</tr>)}</tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

/** Sections numérotées d'un texte (`## 2. …`), sans leur numéro : la page des données en reprend quelques-unes. */
export function sections(source: string, wanted: number[]): Block[] {
  const out: Block[] = [];
  let keep = false;
  for (const b of parseLegal(source)) {
    if (b.kind === "h2") {
      const m = b.text.match(/^(\d+)\.\s*(.*)$/);
      keep = !!m && wanted.includes(Number(m[1]));
      if (keep && m) out.push({ kind: "h2", text: m[2] });
    } else if (keep) out.push(b);
  }
  return out;
}

export function useLegal(lang: LegalLang): LegalDocs | null {
  const [docs, setDocs] = useState<LegalDocs | null>(null);
  useEffect(() => {
    let live = true;
    setDocs(null);
    loadLegal(lang).then((d) => { if (live) setDocs(d); });
    return () => { live = false; };
  }, [lang]);
  return docs;
}

export function useLegalNames(): Record<LegalDocKey, string> {
  const { t } = useLang();
  return {
    terms: t("Terms of use", "شروط الاستخدام"),
    sales: t("Terms of sale", "شروط البيع"),
    privacy: t("Privacy notice", "إشعار الخصوصية"),
    notice: t("Legal notice", "البيانات القانونية"),
  };
}

export function versionLabel(lang: "en" | "ar"): string {
  const d = new Date(`${LEGAL_VERSION}T00:00:00Z`);
  // chiffres occidentaux aussi en arabe
  const date = new Intl.DateTimeFormat(lang === "ar" ? "ar-AE-u-nu-latn" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d);
  return lang === "ar" ? `نسخة ${date}` : `Version of ${date}`;
}

const h1 = { fontFamily: DISPLAY, fontWeight: 700, fontSize: "clamp(28px, 4vw, 36px)", lineHeight: 1.2, color: C.ink } as const;
const note = { background: C.surface, border: `1px solid ${C.line}`, borderRadius: 16, padding: "12px 16px", fontSize: 15, color: C.muted } as const;

/** Un texte juridique entier : conditions, vente, confidentialité, mentions. */
export function LegalView({ doc }: { doc: LegalDocKey }) {
  const { lang, t } = useLang();
  const [french, setFrench] = useState(false);
  const shown: LegalLang = french ? "fr" : lang;
  const docs = useLegal(shown);
  const names = useLegalNames();
  return (
    <div className="wrap section" style={{ maxWidth: 824, display: "grid", gap: 16 }}>
      <nav className="legal-nav" aria-label={t("All documents", "كل الوثائق")}>
        {LEGAL_DOCS.map((d) => <a key={d} href={`/legal/${d}`} aria-current={d === doc ? "page" : undefined}>{names[d]}</a>)}
        <a href="/data">{t("What Atlas collects", "ما يجمعه أطلس")}</a>
      </nav>
      <div>
        <h1 style={h1}>{names[doc]}</h1>
        <p style={{ marginTop: 4, fontSize: 15, color: C.muted }}>{versionLabel(lang)}</p>
      </div>
      <p style={note}>
        {french
          ? t("You are reading the French original.", "أنت تقرأ النص الفرنسي الأصلي.")
          : t("This is a translation of the French original, provided for convenience.", "هذه ترجمة للنص الفرنسي الأصلي، مقدَّمة للتيسير.")}{" "}
        <button type="button" className="link" onClick={() => setFrench(!french)}
          style={{ background: "none", border: 0, padding: 0, font: "inherit", fontWeight: 600, cursor: "pointer", minHeight: 24 }}>
          {french ? t("Back to the translation", "العودة إلى الترجمة") : t("Read the French original", "اقرأ النص الفرنسي الأصلي")}
        </button>
      </p>
      {docs && <div lang={shown} dir={shown === "ar" ? "rtl" : "ltr"}><LegalBlocks blocks={parseLegal(docs[doc])} /></div>}
    </div>
  );
}

/** « What Atlas collects » : la liste publique, sur une page, tirée de la notice de confidentialité. */
export function DataView() {
  const { lang, t } = useLang();
  const docs = useLegal(lang);
  return (
    <div className="wrap section" style={{ maxWidth: 824, display: "grid", gap: 16 }}>
      <div>
        <p style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: 14, color: C.muted, marginBottom: 8 }}>{t("Privacy", "الخصوصية")}</p>
        <h1 style={h1}>{t("What Atlas collects, on one page", "ما يجمعه أطلس، في صفحة واحدة")}</h1>
        <p style={{ marginTop: 10, fontSize: 19, color: C.body }}>
          {t("Who is concerned, which data, what for, who else receives it and how long it is kept. These are the matching sections of our privacy notice, word for word.",
            "مَن المعنيّ، وأي بيانات، ولأي غرض، ومَن يستلمها أيضًا، وكم تُحفظ. هذه هي الأقسام المقابلة من إشعار الخصوصية لدينا، حرفيًا.")}
        </p>
        <p style={{ marginTop: 4, fontSize: 15, color: C.muted }}>{versionLabel(lang)}</p>
      </div>
      {docs && (
        <div dir={lang === "ar" ? "rtl" : "ltr"}>
          <LegalBlocks blocks={[...parseLegal(docs.privacy).slice(0, 2), ...sections(docs.privacy, [2, 4, 5, 7, 9])]} />
        </div>
      )}
      <p style={note}>
        {t("This page is a translation of the French original. ", "هذه الصفحة ترجمة للنص الفرنسي الأصلي. ")}
        <a className="link" href="/legal/privacy">{t("Read the full privacy notice", "اقرأ إشعار الخصوصية كاملًا")}</a>
        {t(". A question? Write to ", ". لديك سؤال؟ اكتب إلى ")}<a className="link" href={`mailto:${CONTACT}`} dir="ltr">{CONTACT}</a>.
      </p>
    </div>
  );
}
