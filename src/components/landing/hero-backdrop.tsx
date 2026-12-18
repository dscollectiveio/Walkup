import type { CSSProperties } from "react";
import { BRAND, WalkupMark } from "@/components/mark";

/**
 * Faint brand shapes floating behind the hero: the full mark at a few sizes and tilts, plus loose pieces of it
 * (the gold keyhole coin, the cream and brick circles, the cream and brick pair). Each drifts on its own
 * timing so the group never moves in step. Decorative only. The separators take the hero's taupe.
 */
const TAUPE = "var(--w-land-taupe)";

type Float = { pos: string; opacity: number; r0: number; dx: number; dy: number; dr: number; dur: number; delay: number };

const floatStyle = (f: Float): CSSProperties =>
  ({
    opacity: f.opacity,
    "--r0": `${f.r0}deg`,
    "--dx": `${f.dx}px`,
    "--dy": `${f.dy}px`,
    "--dr": `${f.dr}deg`,
    "--dur": `${f.dur}s`,
    "--delay": `-${f.delay}s`,
  }) as CSSProperties;

function Piece({ f, children }: { f: Float; children: React.ReactNode }) {
  return (
    <span className={`hero-float absolute ${f.pos}`} style={floatStyle(f)}>
      {children}
    </span>
  );
}

const Coin = ({ size }: { size: number }) => (
  <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
    <circle cx="16" cy="16" r="14" fill={BRAND.gold} stroke={TAUPE} strokeWidth="2" />
    <circle cx="16" cy="13" r="3.6" fill={TAUPE} />
    <path d="M14.1 15.5H17.9L19.4 24H12.6Z" fill={TAUPE} />
  </svg>
);

const Disc = ({ size, fill }: { size: number; fill: string }) => (
  <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
    <circle cx="16" cy="16" r="14" fill={fill} stroke={TAUPE} strokeWidth="2" />
  </svg>
);

const Pair = ({ size }: { size: number }) => (
  <svg viewBox="0 0 56 32" width={size} height={(size * 32) / 56} aria-hidden="true">
    <circle cx="16" cy="16" r="13" fill={BRAND.cream} stroke={TAUPE} strokeWidth="2" />
    <circle cx="32" cy="16" r="13" fill={BRAND.brick} stroke={TAUPE} strokeWidth="2" />
  </svg>
);

export function HeroBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <Piece f={{ pos: "-left-8 top-[6%]", opacity: 0.13, r0: -14, dx: 26, dy: -30, dr: 7, dur: 26, delay: 4 }}>
        <WalkupMark variant="bare" background={TAUPE} size={150} title="" />
      </Piece>
      <Piece f={{ pos: "left-[47%] top-[9%]", opacity: 0.16, r0: 10, dx: -22, dy: 24, dr: 12, dur: 19, delay: 11 }}>
        <Coin size={54} />
      </Piece>
      <Piece f={{ pos: "left-[43%] top-[70%]", opacity: 0.11, r0: -8, dx: 30, dy: -18, dr: 9, dur: 31, delay: 17 }}>
        <Pair size={130} />
      </Piece>
      <Piece f={{ pos: "bottom-[7%] left-[7%]", opacity: 0.13, r0: 16, dx: -18, dy: -24, dr: 10, dur: 23, delay: 2 }}>
        <Disc size={62} fill={BRAND.brick} />
      </Piece>
      <Piece f={{ pos: "-bottom-10 -right-8", opacity: 0.09, r0: 12, dx: -26, dy: -20, dr: 5, dur: 34, delay: 20 }}>
        <WalkupMark variant="bare" background={TAUPE} size={210} title="" />
      </Piece>
      <Piece f={{ pos: "left-[28%] top-[3%]", opacity: 0.12, r0: 0, dx: 14, dy: 22, dr: 14, dur: 17, delay: 8 }}>
        <Disc size={34} fill={BRAND.cream} />
      </Piece>
      <Piece f={{ pos: "right-[9%] top-[44%]", opacity: 0.12, r0: -6, dx: 20, dy: 28, dr: 8, dur: 28, delay: 14 }}>
        <Coin size={40} />
      </Piece>
      <Piece f={{ pos: "left-[30%] bottom-[3%]", opacity: 0.1, r0: 6, dx: -24, dy: -14, dr: 6, dur: 24, delay: 6 }}>
        <WalkupMark variant="bare" background={TAUPE} size={84} title="" />
      </Piece>
    </div>
  );
}
