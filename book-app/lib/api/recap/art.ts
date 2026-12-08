// Background illustrations, drawn as SVG on the full 1080x1920 canvas.
export const K = {
  navy: "#182A3A",
  green: "#4C7A62",
  orange: "#FF6B4A",
  cream: "#F4EFE6",
  gray: "#DAD7D2",
  white: "#FFFFFF",
  paper: "#FBF7EF",
  orangeT: "#FFDFD3",
  greenT: "#DCE7DE",
  sand: "#EFD9C3",
  muted: "#5F6B74",
} as const;

const LEAF = "M0 0C-34 -34 -44 -92 0 -150C44 -92 34 -34 0 0Z";
const DARK = "#3D6650";
const LIGHT = "#6E987F";

function leaf(x: number, y: number, angle: number, scale: number, fill: string) {
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})"><path d="${LEAF}" fill="${fill}"/><path d="M0 -6V-128M0 -44L-17 -68M0 -44L17 -68M0 -80L-13 -100M0 -80L13 -100" stroke="#FFFFFF" stroke-opacity=".28" stroke-width="3" fill="none" stroke-linecap="round"/></g>`;
}

/** A branch growing up from (0,0). */
function branch(x: number, y: number, angle: number, scale: number) {
  const leaves = [
    leaf(-6, -70, -62, 0.85, DARK), leaf(2, -110, 58, 0.95, K.green), leaf(-2, -190, -52, 1, LIGHT),
    leaf(8, -240, 50, 0.95, DARK), leaf(6, -310, -42, 0.85, K.green), leaf(16, -350, 40, 0.75, LIGHT), leaf(16, -380, 4, 0.8, K.green),
  ].join("");
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})"><path d="M0 0C-10 -130 -4 -260 16 -390" stroke="${DARK}" stroke-width="8" fill="none" stroke-linecap="round"/>${leaves}</g>`;
}

/** A closed book lying flat: cover, page edges on the right, and a band on the spine. */
function flatBook(x: number, y: number, w: number, h: number, cover: string, shade: string) {
  return `<g transform="translate(${x} ${y})">
    <rect width="${w}" height="${h}" rx="26" fill="${cover}"/>
    <path d="M${w} 18H110a${h / 2 - 18} ${h / 2 - 18} 0 0 0 0 ${h - 36}H${w}Z" fill="${K.paper}"/>
    ${[0.36, 0.5, 0.64].map((t) => `<path d="M110 ${h * t}H${w - 14}" stroke="#DCCFB9" stroke-width="3"/>`).join("")}
    <rect x="30" width="14" height="${h}" fill="${shade}"/><rect x="56" width="6" height="${h}" fill="${shade}"/>
  </g>`;
}

function standingBook(x: number, base: number, w: number, h: number, angle: number, cover: string, band: string) {
  return `<g transform="translate(${x} ${base}) rotate(${angle})"><rect y="${-h}" width="${w}" height="${h}" rx="14" fill="${cover}"/><rect y="${-h + 46}" width="${w}" height="10" fill="${band}"/><rect y="${-h + 66}" width="${w}" height="5" fill="${band}"/><rect y="-70" width="${w}" height="10" fill="${band}"/><rect x="${w * 0.32}" y="${-h * 0.66}" width="${w * 0.36}" height="${h * 0.28}" rx="8" fill="${band}" opacity=".75"/></g>`;
}

function mug(x: number, y: number) {
  return `<g transform="translate(${x} ${y})">
    <path d="M196 46h30a48 48 0 0 1 0 96h-36" fill="none" stroke="#FFFDF8" stroke-width="22"/>
    <path d="M0 10H206V110a70 70 0 0 1 -70 70H70a70 70 0 0 1 -70 -70Z" fill="#FFFDF8"/>
    <path d="M150 180a70 70 0 0 0 56 -70V10H176V110a90 90 0 0 1 -26 70Z" fill="#EDE3D3"/>
    <ellipse cx="103" cy="12" rx="103" ry="20" fill="#EDE3D3"/><ellipse cx="103" cy="14" rx="88" ry="14" fill="#6B4630"/>
    <path d="M74 -30c-26 -34 24 -50 0 -90M128 -30c-26 -34 24 -50 0 -90" stroke="#D9C6AE" stroke-width="9" fill="none" stroke-linecap="round"/>
  </g>`;
}

function pot(x: number, y: number) {
  return `<path d="M${x} ${y}h190l-26 190a24 24 0 0 1 -24 20h-90a24 24 0 0 1 -24 -20Z" fill="#E9A98B"/><rect x="${x - 14}" y="${y - 10}" width="218" height="50" rx="16" fill="#DD9373"/>`;
}

const hills = (top: number) => `<path d="M0 ${top + 40}C180 ${top - 60} 330 ${top - 20} 520 ${top + 50}S880 ${top + 70} 1080 ${top - 40}V1920H0Z" fill="${K.sand}"/>
  <path d="M0 ${top + 150}C220 ${top + 60} 400 ${top + 110} 600 ${top + 150}S930 ${top + 170} 1080 ${top + 90}V1920H0Z" fill="${K.green}"/>`;

const spark = (x: number, y: number, scale = 1) =>
  `<g transform="translate(${x} ${y}) scale(${scale})" stroke="${K.orange}" stroke-width="11" stroke-linecap="round"><path d="M0 0L-14 -50M34 18L74 -22M46 60L102 56"/></g>`;

const SCENES: Record<number, string> = {
  1: `${branch(70, 1620, -14, 1.25)}${branch(10, 1640, 24, 0.95)}${hills(1570)}${flatBook(250, 1560, 640, 130, K.orange, "#E2553A")}${flatBook(300, 1440, 540, 120, K.green, DARK)}${mug(580, 1262)}${spark(850, 560, 1.2)}`,
  2: `${hills(1640)}${branch(880, 1580, -24, 0.42)}${branch(900, 1580, 4, 0.48)}${branch(915, 1580, 30, 0.42)}${pot(800, 1560)}
      ${standingBook(190, 1720, 88, 270, 0, K.green, "#A9C4B2")}${standingBook(286, 1720, 70, 220, 0, K.navy, "#F1C9A8")}${standingBook(364, 1720, 96, 290, 0, K.orange, "#FFD3C6")}${standingBook(468, 1720, 74, 240, 0, "#F6E3C8", "#D9A77F")}${standingBook(560, 1726, 84, 260, -13, LIGHT, "#DCE7DE")}${spark(870, 570)}`,
  3: `${hills(1640)}${spark(870, 570)}`,
  4: `${branch(-10, 1900, 10, 0.62)}${hills(1690)}${branch(1080, 1900, -12, 0.55)}${spark(880, 420)}`,
  5: `${branch(930, 1600, 14, 1.05)}${branch(1010, 1620, -12, 0.85)}${hills(1600)}${flatBook(330, 1590, 620, 120, K.navy, "#0F1D29")}${flatBook(390, 1480, 520, 110, K.orange, "#E2553A")}${spark(880, 570)}`,
};

const toDataUri = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

export const background = (index: number) =>
  toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920"><rect width="1080" height="1920" fill="${K.cream}"/><circle cx="1000" cy="120" r="420" fill="#FBF7EF"/>${SCENES[index]}</svg>`);

// Same shapes as app/components/ui/LogoMark.tsx.
export const LOGO = toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="280" height="268" viewBox="300 330 1400 1340"><rect x="396" y="348" width="322" height="1200" rx="92"/><rect x="490" y="400" width="129" height="60" rx="30" fill="#FFF"/><rect x="779" y="343" width="321" height="1200" rx="92" fill="#5C826D"/><rect x="873" y="395" width="130" height="60" rx="30" fill="#FFF"/><rect x="1218.3" y="420.1" width="306" height="1106" rx="92" fill="#F37449" transform="rotate(-9.84 1371.3 973.1)"/><rect x="1219.8" y="469.3" width="128" height="64" rx="32" fill="#FFF" transform="rotate(-9.84 1283.8 501.3)"/><rect x="313" y="1585" width="1374" height="71" rx="35.5"/></svg>`);

// 24x24 line icons (Lucide, the set both apps use).
const ICONS = {
  open: "M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z",
  bookmark: "m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z",
  lent: "m16 3 4 4-4 4M20 7H4M8 21l-4-4 4-4M4 17h16",
  check: "M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20M9 9.5l2 2 4-4",
  trophy: "M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0 0 12 0V2Z",
  calendar: "M8 2v4M16 2v4M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 10h18",
  pages: "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7ZM14 2v4a2 2 0 0 0 2 2h4M16 13H8M16 17H8M10 9H8",
  author: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  book: "M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20",
  start: "M13 2 3 14h9l-1 8 10-12h-9l1-8z",
} as const;
export type IconName = keyof typeof ICONS;

export const icon = (name: IconName, color: string) =>
  toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[name]}"/></svg>`);
