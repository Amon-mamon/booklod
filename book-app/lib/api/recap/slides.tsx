/* eslint-disable @next/next/no-img-element, jsx-a11y/alt-text -- drawn into a PNG by next/og, never rendered as HTML */
import type { CSSProperties, ReactNode } from "react";
import { busiestSentence, monthList, periodLabel, plural, type Recap, type RecapBook } from "../services/recap";
import { background, icon, K, LOGO, type IconName } from "./art";
import type { Cover } from "./covers";

// next/og only understands flexbox, and every element with several children needs display: flex.
export const WIDTH = 1080;
export const HEIGHT = 1920;
const SIDE = 84;
const CONTENT = WIDTH - SIDE * 2;

// next/og downloads every emoji from a public CDN while drawing, with no timeout. Leave them out.
const EMOJI = /(?![©®™])[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}][\uFE0F\u200D]*|[\uFE0F\u20E3]/gu;
export const withoutEmoji = (text: string) => text.replace(EMOJI, "").replace(/\s+/g, " ").trim();

/** Cuts long titles and names, so one book can't push the rest off the slide. */
const clip = (text: string, max: number) => {
  const chars = [...withoutEmoji(text)];
  return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : chars.join("");
};

function Frame({ index, children }: { index: number; children: ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", width: WIDTH, height: HEIGHT, padding: `170px ${SIDE}px 0`, fontFamily: "Poppins", fontWeight: 500, color: K.navy, position: "relative" }}>
      <img src={background(index)} width={WIDTH} height={HEIGHT} style={{ position: "absolute", top: 0, left: 0 }} />
      <div style={{ display: "flex", alignItems: "center" }}>
        <img src={LOGO} width={74} height={71} />
        <div style={{ display: "flex", marginLeft: 20, fontSize: 50, fontWeight: 700, letterSpacing: -1 }}>
          <span>Book</span>
          <span style={{ color: K.green }}>l</span>
          <span style={{ color: K.orange }}>od</span>
        </div>
      </div>
      {children}
    </div>
  );
}

function Heading({ lines, accent, size = 104 }: { lines: string[]; accent?: string; size?: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", marginTop: 70, fontSize: size, fontWeight: 700, lineHeight: 1.08, letterSpacing: -3 }}>
      {lines.map((line) => <div key={line} style={{ display: "flex" }}>{line}</div>)}
      {accent ? <div style={{ display: "flex", color: K.orange }}>{accent}</div> : null}
    </div>
  );
}

function Pill({ name, children }: { name: IconName; children: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", alignSelf: "flex-start", background: K.orangeT, borderRadius: 60, padding: "24px 40px", fontSize: 38, fontWeight: 600 }}>
      <img src={icon(name, K.orange)} width={48} height={48} style={{ marginRight: 22 }} />
      {children}
    </div>
  );
}

function CoverSlide({ recap }: { recap: Recap }) {
  return (
    <Frame index={1}>
      <Heading lines={[`Your ${recap.year}`, "Year in"]} accent="Books" size={158} />
      <div style={{ display: "flex", marginTop: 40, fontSize: 50, fontWeight: 600 }}>Your reading journey so far.</div>
      <div style={{ display: "flex", margin: "18px 0 46px", width: 800, fontSize: 38, lineHeight: 1.45, color: K.muted }}>
        Here’s a look at your reading journey this year with Booklod.
      </div>
      <Pill name="calendar">{periodLabel(recap)}</Pill>
      <Site />
    </Frame>
  );
}

const Site = () => (
  <div style={{ display: "flex", position: "absolute", left: 0, top: 1752, width: WIDTH, justifyContent: "center", fontSize: 40, fontWeight: 600, color: K.white }}>booklod.com</div>
);

function NumbersSlide({ recap }: { recap: Recap }) {
  const { totals } = recap;
  const cards: Array<{ label: string; value: number; bg: string; color: string; name: IconName }> = [
    { label: "Finished", value: totals.finished, bg: K.orange, color: K.white, name: "check" },
    { label: "Reading", value: totals.reading, bg: K.green, color: K.white, name: "open" },
    { label: "To Read", value: totals.toRead, bg: K.gray, color: K.navy, name: "bookmark" },
    { label: "Lent Out", value: totals.lentOut, bg: K.white, color: K.navy, name: "lent" },
  ];
  return (
    <Frame index={2}>
      <Heading lines={["Your Reading"]} accent="Numbers" size={124} />
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", marginTop: 64, width: CONTENT }}>
        {cards.map((card) => (
          <div key={card.label} style={{ display: "flex", flexDirection: "column", width: 440, height: 372, marginBottom: 32, padding: "38px 42px", borderRadius: 48, background: card.bg, color: card.color }}>
            <div style={{ display: "flex", alignItems: "center", fontSize: 42, fontWeight: 600 }}>
              <img src={icon(card.name, card.color)} width={60} height={60} style={{ marginRight: 20 }} />
              {card.label}
            </div>
            <div style={{ display: "flex", marginTop: 26, fontSize: card.value > 999 ? 130 : 180, fontWeight: 700, lineHeight: 1.1, letterSpacing: -6 }}>{card.value}</div>
          </div>
        ))}
      </div>
    </Frame>
  );
}

function TimelineSlide({ recap }: { recap: Recap }) {
  const sentence = busiestSentence(recap);
  const top = Math.max(4, ...recap.months.flatMap((m) => [m.finished, m.started]));
  const step = Math.ceil(top / 4);
  const max = step * 4;
  const chart = 600;
  const barWidth = recap.months.length > 8 ? 24 : 34;
  const height = (n: number) => (n === 0 ? 0 : Math.max(14, (n / max) * chart));
  const hasActivity = recap.months.some((m) => m.finished + m.started > 0);
  const legend = (color: string, label: string) => (
    <div style={{ display: "flex", alignItems: "center", marginRight: 48 }}>
      <div style={{ display: "flex", width: 30, height: 30, borderRadius: 15, background: color, marginRight: 16 }} />
      {label}
    </div>
  );
  return (
    <Frame index={3}>
      <Heading lines={["Your Reading"]} accent="Timeline" size={124} />
      <div style={{ display: "flex", flexDirection: "column", marginTop: 34, height: 150, fontSize: 46, lineHeight: 1.4 }}>
        <div style={{ display: "flex" }}>{sentence || (hasActivity ? "Every book has its month." : "Your timeline starts with your next book.")}</div>
        {sentence ? <div style={{ display: "flex", fontSize: 60, lineHeight: 1.3, fontWeight: 700, color: K.orange }}>{`${monthList(recap.busiestMonths)}!`}</div> : null}
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 34, width: CONTENT, padding: "44px 36px 36px", borderRadius: 48, background: K.white }}>
        <div style={{ display: "flex", fontSize: 36, fontWeight: 600, marginBottom: 46 }}>
          {legend(K.orange, "Finished")}
          {legend(K.green, "Started reading")}
        </div>
        <div style={{ display: "flex", position: "relative", height: chart, width: 840 }}>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} style={{ display: "flex", position: "absolute", left: 0, top: chart - (i / 4) * chart - 22, width: 840, height: 44, alignItems: "center" }}>
              <div style={{ display: "flex", width: 46, fontSize: 30, color: K.muted }}>{i * step}</div>
              <div style={{ display: "flex", flexGrow: 1, height: 3, background: "#EEE9DF" }} />
            </div>
          ))}
          <div style={{ display: "flex", position: "absolute", left: 56, top: 0, width: 784, height: chart }}>
            {recap.months.map((m) => (
              <div key={m.month} style={{ display: "flex", flexGrow: 1, flexBasis: 0, height: chart, alignItems: "flex-end", justifyContent: "center", borderRadius: 20, background: recap.busiestMonths.includes(m.month) ? "rgba(255,107,74,0.14)" : "transparent" }}>
                <div style={{ display: "flex", width: barWidth, height: height(m.finished), background: K.orange, borderRadius: "10px 10px 0 0" }} />
                <div style={{ display: "flex", width: barWidth, height: height(m.started), marginLeft: 4, background: K.green, borderRadius: "10px 10px 0 0" }} />
              </div>
            ))}
          </div>
        </div>
        <div style={{ display: "flex", marginTop: 18, marginLeft: 56, width: 784 }}>
          {recap.months.map((m) => {
            const busiest = recap.busiestMonths.includes(m.month);
            return (
              <div key={m.month} style={{ display: "flex", flexGrow: 1, flexBasis: 0, justifyContent: "center", fontSize: recap.months.length > 9 ? 25 : 29, fontWeight: busiest ? 700 : 500, color: busiest ? K.orange : K.navy }}>{m.label}</div>
            );
          })}
        </div>
      </div>
    </Frame>
  );
}

const GRID_HEIGHT = 980;

/** Columns, rows and text for a number of books. Past 30, the last place says how many more there are. */
export function bookGrid(count: number) {
  const [cols, rows] = count <= 1 ? [1, 1] : count <= 2 ? [2, 1] : count <= 4 ? [2, 2] : count <= 6 ? [3, 2] : count <= 9 ? [3, 3] : count <= 12 ? [4, 3] : count <= 20 ? [5, 4] : [6, 5];
  const places = cols * rows;
  const gap = cols > 4 ? 18 : 28;
  const withText = count <= 9;
  const cellWidth = Math.floor((CONTENT - gap * (cols - 1)) / cols);
  const cellHeight = Math.floor((GRID_HEIGHT - gap * (rows - 1)) / rows);
  const textHeight = withText ? 92 : 0;
  return { cols, rows, gap, cellWidth, cellHeight, textHeight, withText, shown: count > places ? places - 1 : count, cover: { width: cellWidth, height: cellHeight - textHeight } };
}

function Book({ book, cover, width, height }: { book: RecapBook; cover: Cover | null; width: number; height: number }) {
  if (cover) {
    // The original file at its own size, scaled to fit the box (it is no longer resized beforehand).
    const scale = Math.min(width / cover.width, height / cover.height);
    return <img src={cover.src} width={Math.round(cover.width * scale)} height={Math.round(cover.height * scale)} style={{ borderRadius: 10, boxShadow: "0 8px 18px rgba(24,42,58,0.22)", backgroundColor: "#FFFFFF", objectFit: "contain" }} />;
  }
  // No cover saved: a plain card with the title, not an invented cover.
  const cardWidth = Math.min(width, Math.round(height * 0.66));
  const fontSize = Math.max(17, Math.round(cardWidth / 8.5));
  return (
    <div style={{ display: "flex", width: cardWidth, height: Math.min(height, Math.round(cardWidth * 1.5)), padding: Math.round(cardWidth * 0.08), alignItems: "center", justifyContent: "center", textAlign: "center", overflow: "hidden", borderRadius: 10, background: K.white, border: `3px solid ${K.gray}`, fontSize, fontWeight: 600, lineHeight: 1.25, wordBreak: "break-word" }}>
      {clip(book.title, 46)}
    </div>
  );
}

function FinishedSlide({ recap, covers }: { recap: Recap; covers: Array<Cover | null> }) {
  const count = recap.finished.length;
  const { cols, rows, gap, cellWidth, cellHeight, textHeight, withText, shown, cover: box } = bookGrid(count);
  const extra = count - shown;
  const cell: CSSProperties = { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: cellWidth, height: cellHeight };
  const places = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => r * cols + c).filter((i) => i < shown + (extra ? 1 : 0)));
  return (
    <Frame index={4}>
      <Heading lines={["Books You"]} accent="Finished" size={124} />
      {count === 0 ? (
        <div style={{ display: "flex", flexDirection: "column", marginTop: 90, width: CONTENT, padding: "90px 70px", borderRadius: 48, background: K.white, alignItems: "center", textAlign: "center" }}>
          <img src={icon("open", K.green)} width={150} height={150} />
          <div style={{ display: "flex", marginTop: 44, fontSize: 56, fontWeight: 700 }}>Your next chapter awaits</div>
          <div style={{ display: "flex", marginTop: 20, fontSize: 40, lineHeight: 1.45, color: K.muted, justifyContent: "center" }}>Books you finish this year will appear here.</div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 44, width: CONTENT, height: GRID_HEIGHT, justifyContent: "space-between" }}>
            {places.map((row, r) => (
              <div key={r} style={{ display: "flex", justifyContent: "center", height: cellHeight }}>
                {row.map((i, c) => (
                  <div key={i} style={{ ...cell, marginLeft: c === 0 ? 0 : gap }}>
                    {i < shown ? (
                      <Book book={recap.finished[i]} cover={covers[i] ?? null} width={box.width} height={box.height} />
                    ) : (
                      <div style={{ display: "flex", fontSize: 44, fontWeight: 700, color: K.orange }}>{`+${extra}`}</div>
                    )}
                    {withText && i < shown ? (
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", height: textHeight, paddingTop: 14, width: cellWidth }}>
                        <div style={{ display: "flex", fontSize: 27, fontWeight: 600, lineHeight: 1.25, whiteSpace: "nowrap" }}>{clip(recap.finished[i].title, Math.floor(cellWidth / 17))}</div>
                        <div style={{ display: "flex", fontSize: 24, lineHeight: 1.3, color: K.muted, whiteSpace: "nowrap" }}>{clip(recap.finished[i].author, Math.floor(cellWidth / 15))}</div>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div style={{ display: "flex", marginTop: 40, justifyContent: "center" }}>
            <Pill name="check">{`${plural(count, "book")} finished so far`}</Pill>
          </div>
        </div>
      )}
    </Frame>
  );
}

function MilestonesSlide({ recap }: { recap: Recap }) {
  return (
    <Frame index={5}>
      <Heading lines={["Your Reading"]} accent="Milestones" size={124} />
      <div style={{ display: "flex", flexDirection: "column", marginTop: 56, width: CONTENT }}>
        {recap.milestones.map((m) => (
          <div key={m.label} style={{ display: "flex", alignItems: "center", height: 186, marginBottom: 24, padding: "0 44px", borderRadius: 44, background: K.white }}>
            <div style={{ display: "flex", width: 112, height: 112, borderRadius: 56, alignItems: "center", justifyContent: "center", background: K.orangeT }}>
              <img src={icon(m.icon, K.orange)} width={62} height={62} />
            </div>
            <div style={{ display: "flex", flexDirection: "column", marginLeft: 36, width: 670 }}>
              <div style={{ display: "flex", fontSize: 35, color: K.muted }}>{m.label}</div>
              <div style={{ display: "flex", fontSize: [...m.value].length > 17 ? 42 : 62, fontWeight: 700, lineHeight: 1.2, letterSpacing: -1, color: K.orange, whiteSpace: "nowrap" }}>{clip(m.value, 28)}</div>
            </div>
          </div>
        ))}
        {recap.milestones.length === 0 ? (
          <div style={{ display: "flex", flexDirection: "column", padding: "80px 60px", borderRadius: 48, background: K.white, alignItems: "center" }}>
            <img src={icon("bookmark", K.orange)} width={140} height={140} />
            <div style={{ display: "flex", marginTop: 40, fontSize: 52, fontWeight: 700 }}>Your story is just starting</div>
            <div style={{ display: "flex", marginTop: 18, fontSize: 36, color: K.muted }}>Finish a book to reach your first milestone.</div>
          </div>
        ) : null}
      </div>
      <Site />
    </Frame>
  );
}

export function slideElement(recap: Recap, index: number, covers: Array<Cover | null>) {
  if (index === 1) return <CoverSlide recap={recap} />;
  if (index === 2) return <NumbersSlide recap={recap} />;
  if (index === 3) return <TimelineSlide recap={recap} />;
  if (index === 4) return <FinishedSlide recap={recap} covers={covers} />;
  return <MilestonesSlide recap={recap} />;
}
