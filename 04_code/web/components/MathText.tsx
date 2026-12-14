"use client";

import katex from "katex";

/** Texte d'une question (phase I, étape 1) : les maths restent de gauche à droite dans une phrase
 * arabe. Deux formes :
 *  - formule TeX entre `$…$` (x², racines, fractions écrites \\frac{a}{b}) → rendue par KaTeX ;
 *  - expressions simples déjà écrites en texte (3/4, 2 1/2 + 1/4…) → isolées de gauche à droite.
 * Le reste suit la direction de la langue. */
// Retours test 3 : toute expression (« 598 ÷ 23 », « g = 9.8 », « −8 », « 3 × □ = 12 », « 57° »)
// est isolée de gauche à droite — sinon l'algorithme bidi l'inversait dans une phrase arabe
// (« 23 ÷ 598 », « 8- »), ce qui change la question. Un terme : nombre (décimal, fraction,
// nombre mixte, degré, %) ou symbole d'une lettre (x, g, π, √, □) ; une expression : des termes
// reliés par des opérateurs, ou un nombre négatif seul, ou une fraction seule.
const NUM = String.raw`\d+(?:\.\d+)?(?:\s+\d+\/\d+|\/\d+)?[°%]?`;
// formule chimique (H₂O, 2NaCl, CO₂) : un ou plusieurs éléments, indices compris
const CHEM = String.raw`\d*(?:[A-Z][a-z]?[₀-₉]*)+(?![a-z])`;
const SYM = String.raw`(?<![A-Za-z])[a-zπ√□](?![A-Za-z])`;
const TERM = String.raw`(?:${CHEM}|[-−]?(?:${NUM})|${SYM}(?:\d+)?|√\d+)`;
const OP = String.raw`[+\-−×÷*/=<>≤≥^≈≠→⇌]`;
const SIMPLE = new RegExp(String.raw`((?:${TERM})(?:\s*${OP}\s*(?:${TERM}))+|(?<![\w.])[-−]\d+(?:\.\d+)?|\d+\/\d+)`, "u");

function Simple({ text }: { text: string }) {
  const parts = text.split(new RegExp(SIMPLE.source, "gu"));
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? <bdi key={i} dir="ltr" className="num whitespace-nowrap">{p}</bdi> : <Plain key={i} text={p} />,
      )}
    </>
  );
}

// Retours test 3 : un nombre et son unité ne se séparent pas en fin de ligne (« 0.2 s »),
// et le degré se colle au nombre (« 272 ° » → « 272° »).
/** Retours test 5 : un nombre et son unité (« 22.5 كغ/م² ») ne se séparent pas en fin de ligne. */
function Plain({ text }: { text: string }) {
  const parts = text.split(/(\d+(?:\.\d+)?\u00A0[^\s,،؟?.;:)]+)/u);
  if (parts.length === 1) return <span>{text}</span>;
  return <span>{parts.map((p, i) => (i % 2 === 1 ? <span key={i} className="whitespace-nowrap">{p}</span> : p))}</span>;
}

const UNIT_RE = /(\d)[ \u00A0]+(°C|°F|°|%|km\/h|m\/s²|m\/s|kg|km|cm|mm|mL|ml|mol|kJ|kPa|Pa|Hz|kWh|kW|s|min|h|m|g|N|J|W|V|A|K|L)(?![A-Za-z\u0600-\u06FF])/g;
// retours test 4 : unités arabes (م، سم، كغ، ث، م/ث²…) : le nombre et l'unité ne se séparent pas non plus
const AR_UNIT_RE = /(\d)[ \u00A0]+((?:كم\/س|م\/ث²|م\/ث|كم|سم|مم|مل|كغ|غ|م|ث|د|س|ل|نيوتن|جول|واط|فولت|أمبير|°م)(?:\/[\u0600-\u06FF²³]+)?)(?![\u0600-\u06FF])/g;
function tidyUnits(t: string): string {
  return t.replace(UNIT_RE, (_m, d: string, u: string) => (u.startsWith("°") || u === "%" ? `${d}${u}` : `${d}\u00A0${u}`))
    .replace(AR_UNIT_RE, (_m, d: string, u: string) => `${d}\u00A0${u}`)
    // retours test 5 : un signe d'opération ne reste pas seul en fin de ligne
    .replace(/ ([×÷=+−]) (?=\S)/g, "\u00A0$1\u00A0");
}

export function MathText({ text: raw }: { text?: string | null }) {
  if (!raw) return null;
  const text = tidyUnits(raw);
  if (!text.includes("$")) return <Simple text={text} />;
  const parts = text.split(/\$([^$]+)\$/);
  return (
    <>
      {parts.map((p, i) => {
        if (i % 2 === 0) return <Simple key={i} text={p} />;
        let html = "";
        try {
          html = katex.renderToString(p, { throwOnError: false, output: "html" });
        } catch {
          return <bdi key={i} dir="ltr">{p}</bdi>;
        }
        return <bdi key={i} dir="ltr" className="inline-block" dangerouslySetInnerHTML={{ __html: html }} />;
      })}
    </>
  );
}
