import type { ReactNode } from "react";

/**
 * Rendu des textes juridiques (`content/legal/`). Mini-markdown, volontairement réduit :
 * `## titre`, `- puce`, `| cellule | cellule |` (première ligne = en-tête), `**gras**`, paragraphes.
 * Aucun HTML n'est interprété : le texte est affiché tel quel.
 */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={i} className="font-semibold text-ink">{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>);
}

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

export function LegalDoc({ source }: { source: string }) {
  return (
    <div className="flex flex-col gap-3 text-ink">
      {parseLegal(source).map((b, i) => {
        if (b.kind === "h2") return <h2 key={i} className="mt-4 font-display text-xl font-bold text-ink">{b.text}</h2>;
        if (b.kind === "p") return <p key={i}>{inline(b.text)}</p>;
        if (b.kind === "ul") return <ul key={i} className="flex list-disc flex-col gap-1.5 ps-6">{b.items.map((it, j) => <li key={j}>{inline(it)}</li>)}</ul>;
        const [head, ...rows] = b.rows;
        return (
          <div key={i} className="overflow-x-auto rounded-2xl border border-line bg-surface">
            <table className="w-full min-w-[520px] text-start">
              <thead>
                <tr>{head.map((c, j) => <th key={j} className="border-b border-line px-3.5 py-2.5 text-start text-sm font-semibold text-ink-muted">{c}</th>)}</tr>
              </thead>
              <tbody>
                {rows.map((r, j) => (
                  <tr key={j} className="border-t border-line align-top">
                    {r.map((c, k) => <td key={k} className={k === 0 ? "px-3.5 py-2.5 font-semibold" : "px-3.5 py-2.5"}>{c}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}
