"use client";

import katex from "katex";

/** Texte d'une question (phase I, étape 1) : les maths restent de gauche à droite dans une phrase
 * arabe. Deux formes :
 *  - formule TeX entre `$…$` (x², racines, fractions écrites \\frac{a}{b}) → rendue par KaTeX ;
 *  - expressions simples déjà écrites en texte (3/4, 2 1/2 + 1/4…) → isolées de gauche à droite.
 * Le reste suit la direction de la langue. */
const SIMPLE = /((?:\d+\s+)?[\dx]+\/\d+(?:\s*[+\-−×=]\s*(?:\d+\s+)?[\dx]+(?:\/\d+)?)*)/;

function Simple({ text }: { text: string }) {
  const parts = text.split(SIMPLE);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? <bdi key={i} dir="ltr" className="num whitespace-nowrap">{p}</bdi> : <span key={i}>{p}</span>,
      )}
    </>
  );
}

export function MathText({ text }: { text?: string | null }) {
  if (!text) return null;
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
