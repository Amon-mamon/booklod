import type { ReactNode } from "react";
import { C } from "../../../app/components/theme";

// A tiny Markdown subset renderer for the legal docs: headings, paragraphs,
// "- " lists, "> " quotes, **bold**, [text](https://...) and bare https URLs.
// It builds React elements from text only (never HTML), so nothing in the
// document can inject markup.

type Block =
  | { kind: "h1" | "h2" | "p" | "quote"; text: string }
  | { kind: "list"; items: string[] };

export function parseBlocks(markdown: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: string[] | null = null;
  const flush = () => {
    if (para.length) blocks.push({ kind: "p", text: para.join(" ") });
    if (list) blocks.push({ kind: "list", items: list });
    para = [];
    list = null;
  };
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      flush();
    } else if (line.startsWith("## ")) {
      flush();
      blocks.push({ kind: "h2", text: line.slice(3) });
    } else if (line.startsWith("# ")) {
      flush();
      blocks.push({ kind: "h1", text: line.slice(2) });
    } else if (line.startsWith("> ")) {
      flush();
      blocks.push({ kind: "quote", text: line.slice(2) });
    } else if (line.startsWith("- ")) {
      if (para.length) flush();
      list = list ?? [];
      list.push(line.slice(2));
    } else {
      if (list) flush();
      para.push(line);
    }
  }
  flush();
  return blocks;
}

const INLINE = /\*\*(.+?)\*\*|\[([^\]]+)\]\((https:\/\/[^)\s]+)\)|(https:\/\/[^\s)]+[^\s).,;])/g;

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const match of text.matchAll(INLINE)) {
    const index = match.index ?? 0;
    if (index > last) nodes.push(text.slice(last, index));
    if (match[1] !== undefined) {
      nodes.push(<strong key={key++}>{renderInline(match[1])}</strong>);
    } else {
      const href = match[3] ?? match[4];
      const label = match[2] ?? match[4];
      nodes.push(
        <a key={key++} href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2" style={{ color: C.green }}>
          {label}
        </a>,
      );
    }
    last = index + match[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

/** Drops the doc-index number from the title ("2. Terms & Conditions" -> "Terms & Conditions"). */
function titleOf(text: string): string {
  return text.replace(/^\d+\.\s+/, "");
}

/** The draft banner text without the internal "See [README](README.md)" pointer. */
function draftText(text: string): string {
  return text.replace(/\s*See \[README\]\([^)]*\)\.?\s*$/, "").trim();
}

export function LegalDocument({ markdown }: { markdown: string }) {
  const blocks = parseBlocks(markdown);
  return (
    <article className="px-4 sm:px-6 py-12 sm:py-16">
      <div className="max-w-2xl mx-auto" style={{ color: C.navy }}>
        {blocks.map((block, i) => {
          switch (block.kind) {
            case "h1":
              return (
                <h1 key={i} className="text-2xl sm:text-3xl font-bold mb-4">
                  {titleOf(block.text)}
                </h1>
              );
            case "h2":
              return (
                <h2 key={i} className="text-lg font-semibold mt-8 mb-2">
                  {renderInline(block.text)}
                </h2>
              );
            case "quote":
              return (
                <p key={i} role="note" className="text-xs rounded-lg px-3 py-2 mb-4" style={{ background: C.orangeT, color: C.navy }}>
                  {renderInline(draftText(block.text))}
                </p>
              );
            case "list":
              return (
                <ul key={i} className="list-disc pl-5 space-y-2 text-sm leading-relaxed mb-3">
                  {block.items.map((item, j) => (
                    <li key={j}>{renderInline(item)}</li>
                  ))}
                </ul>
              );
            default:
              return (
                <p key={i} className="text-sm leading-relaxed mb-3">
                  {renderInline(block.text)}
                </p>
              );
          }
        })}
      </div>
    </article>
  );
}
