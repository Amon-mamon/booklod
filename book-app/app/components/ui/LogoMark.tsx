interface LogoMarkProps {
  size?: number;
}

// Brand logo traced from the 2000px master artwork; colors are the logo's own, not the UI theme.
// The same shapes live in book-mobile-app/src/components/ui/LogoMark.tsx.
export function LogoMark({ size = 34 }: LogoMarkProps) {
  return (
    <svg width={size} height={(size * 1340) / 1400} viewBox="300 330 1400 1340" fill="none" aria-hidden="true">
      <rect x="396" y="348" width="322" height="1200" rx="92" fill="#000000" />
      <rect x="490" y="400" width="129" height="60" rx="30" fill="#FFFFFF" />
      <rect x="779" y="343" width="321" height="1200" rx="92" fill="#5C826D" />
      <rect x="873" y="395" width="130" height="60" rx="30" fill="#FFFFFF" />
      <rect x="1218.3" y="420.1" width="306" height="1106" rx="92" fill="#F37449" transform="rotate(-9.84 1371.3 973.1)" />
      <rect x="1219.8" y="469.3" width="128" height="64" rx="32" fill="#FFFFFF" transform="rotate(-9.84 1283.8 501.3)" />
      <rect x="313" y="1585" width="1374" height="71" rx="35.5" fill="#000000" />
    </svg>
  );
}
