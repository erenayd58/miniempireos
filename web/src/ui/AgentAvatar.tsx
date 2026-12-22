import type { AgentProfile } from '@core/types.ts';
import type { ReactNode } from 'react';
import { cn } from './cn.ts';
import { StatusDot, type PresenceKind } from './Status.tsx';

/**
 * Agent portrait. A vector bust generated from the `look` data in `organization.json`; it carries the same identity as the 3D character:
 * hair style and color, skin, outfit cut, accessories. The component does not import the data layer; roster info comes as props.
 * Drawn in a 64x64 coordinate system and stays readable between 20 and 96 px (fine face lines are dropped at small sizes).
 */

type Look = AgentProfile['look'];

const parse = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (hex: string, to: [number, number, number], t: number): string => {
  const [r, g, b] = parse(hex);
  const f = (a: number, z: number) => Math.round(a + (z - a) * t).toString(16).padStart(2, '0');
  return `#${f(r, to[0])}${f(g, to[1])}${f(b, to[2])}`;
};
const shade = (hex: string, t: number) => mix(hex, [14, 12, 16], t);
const tint = (hex: string, t: number) => mix(hex, [255, 250, 242], t);

const INK = '#1d1a1b';
const SHIRT = '#ece8e0';
const GOLD = '#f0d080';
const FRAME = '#22252d';

/** Left mirror of a piece drawn on the right side */
const Mirror = ({ children }: { children: ReactNode }) => <g transform="translate(64 0) scale(-1 1)">{children}</g>;
const Pair = ({ children }: { children: ReactNode }) => (
  <>
    {children}
    <Mirror>{children}</Mirror>
  </>
);

interface Palette { skin: string; skinDark: string; hair: string; hairDark: string; top: string; accent: string }

function HairBack({ style, p }: { style: Look['hairStyle']; p: Palette }) {
  switch (style) {
    case 'bob': return <path d="M16.5 45 C13.5 28 16 10.5 32 10 C48 10.5 50.5 28 47.5 45 Q32 49 16.5 45 Z" fill={p.hair} />;
    case 'long': return <path d="M15.5 56 C12 30 15 10 32 9.5 C49 10 52 30 48.5 56 Q32 61 15.5 56 Z" fill={p.hair} />;
    case 'afro': return <circle cx="32" cy="21" r="18.5" fill={p.hair} />;
    case 'ponytail':
      return (
        <>
          <path d="M43 17 C52.5 15.5 57 25 54 35 C52.8 39.5 50 42.5 47.5 41.5 C49.5 35 48.5 27 43.5 25 Z" fill={p.hair} />
          <path d="M45 22 C50 22 52 27 51.5 33" stroke={p.hairDark} strokeWidth="1" strokeLinecap="round" fill="none" opacity="0.55" />
        </>
      );
    case 'curly':
      return (
        <>
          <circle cx="19.5" cy="26" r="4.8" fill={p.hair} />
          <circle cx="44.5" cy="26" r="4.8" fill={p.hair} />
          <circle cx="18" cy="20" r="4.6" fill={p.hair} />
          <circle cx="46" cy="20" r="4.6" fill={p.hair} />
        </>
      );
    default: return null;
  }
}

function HairFront({ style, p }: { style: Look['hairStyle']; p: Palette }) {
  const line = { stroke: p.hairDark, strokeWidth: 1, strokeLinecap: 'round' as const, fill: 'none', opacity: 0.5 };
  switch (style) {
    case 'short':
      return (
        <>
          <path d="M19.4 27 C18.2 14.5 24 9.5 32 9.5 C40 9.5 45.8 14.5 44.6 27 C43.6 22 41 19 36.5 18 C31 19.4 25.5 19.6 21.8 21.4 C20.4 23 19.8 24.8 19.4 27 Z" fill={p.hair} />
          <path d="M26 12 C30 11 35 11.4 38.5 13" {...line} />
        </>
      );
    case 'sidepart':
      return (
        <>
          <path d="M19.4 28 C17.2 14 24 8.8 33 9.2 C41.5 9.6 46.4 15 44.6 28 C43.6 23 41.4 19.6 38 18.4 C33 20.4 26.5 20.8 22.6 19.6 C20.8 22 20 25 19.4 28 Z" fill={p.hair} />
          <path d="M26.5 10.6 C27.6 15.2 31.5 17.6 37.6 18.3" {...line} />
        </>
      );
    case 'buzz':
      return <path d="M20.2 26 C19.4 16.5 24.6 12.6 32 12.6 C39.4 12.6 44.6 16.5 43.8 26 C42.6 21.6 38.4 19.6 32 19.6 C25.6 19.6 21.4 21.6 20.2 26 Z" fill={p.hair} />;
    case 'bob':
      return (
        <>
          <path d="M19.4 29 C18.4 15.5 24 11 32 11 C40 11 45.6 15.5 44.6 29 C43.8 22.4 40 18.4 32 18.4 C24 18.4 20.2 22.4 19.4 29 Z" fill={p.hair} />
          <path d="M23 13.4 C27 12 34 12 38.5 13.6" {...line} />
        </>
      );
    case 'long':
      return (
        <>
          <Pair><path d="M19.4 27 C17.6 38 16.6 48 16 57 L24.6 57 C25.2 48.6 25.2 40 24 33 Z" fill={p.hair} /></Pair>
          <path d="M19.4 29 C17.4 14.5 24 9.2 32 9.2 C40 9.2 46.6 14.5 44.6 29 C43 22.4 38.6 17.6 32 15.8 C25.4 17.6 21 22.4 19.4 29 Z" fill={p.hair} />
          <path d="M32 10.5 C28.5 12.6 24.5 16 22 21" {...line} />
        </>
      );
    case 'bun':
      return (
        <>
          <circle cx="32" cy="7.6" r="5.6" fill={p.hair} />
          <path d="M26.6 9.8 C29 11.4 35 11.4 37.4 9.8" stroke={p.hairDark} strokeWidth="1" fill="none" opacity="0.5" strokeLinecap="round" />
          <path d="M19.8 27 C18.6 15.6 24.4 11.6 32 11.6 C39.6 11.6 45.4 15.6 44.2 27 C43 22 40.4 19 36 18 C31 19.4 25.6 19.6 22 21.4 C20.6 23 20 24.6 19.8 27 Z" fill={p.hair} />
        </>
      );
    case 'curly':
      return (
        <>
          {[[22.6, 19, 5.2], [26, 12.8, 5.6], [32, 10.4, 6], [38, 12.8, 5.6], [41.4, 19, 5.2], [27.5, 17, 4.4], [36.5, 17, 4.4]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={p.hair} />)}
          <circle cx="31" cy="9.4" r="2.2" fill={tint(p.hair, 0.18)} opacity="0.5" />
        </>
      );
    case 'afro':
      return <path d="M20.4 23 C20.8 17 26 14.4 32 14.4 C38 14.4 43.2 17 43.6 23 C40.4 19.6 36.4 18.4 32 18.4 C27.6 18.4 23.6 19.6 20.4 23 Z" fill={p.hair} />;
    case 'ponytail':
      return (
        <>
          <path d="M19.4 27 C18.2 14.5 24 9.5 32 9.5 C40 9.5 45.8 14.5 44.6 27 C43.6 22 41 19 36.5 18 C31 19.4 25.5 19.6 21.8 21.4 C20.4 23 19.8 24.8 19.4 27 Z" fill={p.hair} />
          <circle cx="45" cy="20.5" r="1.7" fill={p.accent} />
          <path d="M26 12 C30 11 35 11.4 38.5 13" {...line} />
        </>
      );
    case 'hijab': return null;
  }
}

function Torso({ look, p }: { look: Look; p: Palette }) {
  const { topStyle } = look;
  const body = 'M7 64 C7 53.5 14 47.5 24.5 46 L39.5 46 C50 47.5 57 53.5 57 64 Z';
  const base = topStyle === 'overalls' ? p.accent : p.top;
  return (
    <>
      {topStyle === 'hoodie' && <ellipse cx="32" cy="45.5" rx="14.5" ry="6.4" fill={shade(p.top, 0.22)} />}
      <path d={body} fill={base} />
      {topStyle === 'vest' && <Pair><path d="M7 64 C7 56 9 51.5 13.5 49 L17.5 64 Z" fill={SHIRT} /></Pair>}
      {topStyle === 'overalls' && (
        <Pair>
          <path d="M22.2 64 L22.2 55.4 Q22.2 52.8 24.8 52.8 L32 52.8 L32 64 Z" fill={p.top} />
          <path d="M23.8 53 L22.6 46.6" stroke={p.top} strokeWidth="4.2" />
          <circle cx="24" cy="54" r="1.1" fill={shade(p.top, 0.35)} />
        </Pair>
      )}
    </>
  );
}

function Neckline({ look, p }: { look: Look; p: Palette }) {
  const edge = shade(p.top, 0.28);
  const v = (
    <polygon points="28.2,45 35.8,45 32,53.5" fill={p.skinDark} />
  );
  switch (look.topStyle) {
    case 'tshirt':
    case 'overalls':
      return (
        <>
          <path d="M26.2 45.6 Q32 53 37.8 45.6 Z" fill={p.skinDark} />
          <path d="M25.6 45.2 Q32 53.6 38.4 45.2" stroke={look.topStyle === 'overalls' ? shade(p.accent, 0.25) : edge} strokeWidth="1.7" fill="none" strokeLinecap="round" />
        </>
      );
    case 'sweater':
      return (
        <>
          <path d="M24.6 44.6 C25.8 50.6 38.2 50.6 39.4 44.6 L38 43.6 C36 46.6 28 46.6 26 43.6 Z" fill={tint(p.top, 0.14)} stroke={edge} strokeWidth="0.9" strokeLinejoin="round" />
          <path d="M28 47.4 L28 49.4 M32 47.9 L32 49.9 M36 47.4 L36 49.4" stroke={edge} strokeWidth="0.8" opacity="0.6" />
        </>
      );
    case 'hoodie':
      return (
        <>
          <path d="M25.5 45 Q32 52.5 38.5 45 Z" fill={p.skinDark} />
          <path d="M29.2 49 L28.6 58 M34.8 49 L35.4 58" stroke={tint(p.top, 0.6)} strokeWidth="1.2" strokeLinecap="round" />
          <circle cx="28.5" cy="58.6" r="1" fill={tint(p.top, 0.6)} />
          <circle cx="35.5" cy="58.6" r="1" fill={tint(p.top, 0.6)} />
        </>
      );
    case 'shirt':
      return (
        <>
          {v}
          <Pair><path d="M24 46.4 L28.6 44.6 L32.4 55 L28.4 56 Z" fill={tint(p.top, 0.28)} stroke={edge} strokeWidth="0.8" strokeLinejoin="round" /></Pair>
          <path d="M32 55.5 V64" stroke={edge} strokeWidth="0.9" opacity="0.7" />
          <circle cx="32" cy="59.5" r="0.9" fill={edge} />
        </>
      );
    case 'blazer':
      return (
        <>
          <polygon points="27.2,45 36.8,45 32,63" fill={SHIRT} />
          {v}
          <Pair><path d="M21 49 L28.2 44.8 L32.4 57.6 L27.2 60.4 Z" fill={shade(p.top, 0.22)} stroke={shade(p.top, 0.4)} strokeWidth="0.7" strokeLinejoin="round" /></Pair>
        </>
      );
    case 'vest':
      return (
        <>
          <polygon points="26.2,45 37.8,45 32,60" fill={SHIRT} />
          {v}
          <Pair><path d="M25 45.8 L28.6 44.8 L30 49.4 Z" fill={SHIRT} stroke="#b9b3a8" strokeWidth="0.6" strokeLinejoin="round" /></Pair>
          <Pair><path d="M21.5 49.6 L26 46.5 L31.5 60.5 L24.5 64 Z" fill={shade(p.top, 0.16)} /></Pair>
        </>
      );
    case 'labcoat':
      return (
        <>
          <polygon points="27.6,45 36.4,45 32,57" fill={SHIRT} />
          {v}
          <Pair><path d="M19.5 50 L28 44.6 L32.6 59 L24 64 Z" fill={tint(p.top, 0.16)} stroke={shade(p.top, 0.25)} strokeWidth="0.8" strokeLinejoin="round" /></Pair>
          <rect x="40" y="55" width="7.4" height="6.4" rx="1" fill="none" stroke={shade(p.top, 0.3)} strokeWidth="0.9" />
        </>
      );
  }
}

function Accessories({ look, p, detail }: { look: Look; p: Palette; detail: boolean }) {
  const a = look.accessories;
  return (
    <>
      {a.includes('scarf') && (
        <>
          <path d="M36 52 L40.4 61 L35 62.4 L32 54 Z" fill={shade(p.accent, 0.2)} />
          <path d="M21.6 45.2 C26 51.8 38 51.8 42.4 45.2 L44 50.4 C38 57.4 26 57.4 20 50.4 Z" fill={p.accent} />
          <path d="M24 51 C29 54.6 35 54.6 40 51" stroke={shade(p.accent, 0.25)} strokeWidth="0.9" fill="none" opacity="0.7" />
        </>
      )}
      {a.includes('tie') && (
        <>
          <path d="M29.6 49.2 L34.4 49.2 L35.6 62 L32 64 L28.4 62 Z" fill={p.accent} />
          <path d="M30.2 46.4 L33.8 46.4 L34.6 49.8 L29.4 49.8 Z" fill={shade(p.accent, 0.2)} />
        </>
      )}
      {a.includes('badge') && (
        <>
          <path d="M28.6 45.6 L38.2 57.6 M36.4 45.6 L38.8 57.6" stroke={p.accent} strokeWidth="1.2" strokeLinecap="round" />
          <rect x="35" y="57" width="7.6" height="9" rx="1.4" fill="#f4f1ea" />
          <rect x="35" y="57" width="7.6" height="2.6" rx="1" fill={p.accent} />
          {detail && <path d="M36.6 62 H41 M36.6 64 H39.6" stroke="#8c867a" strokeWidth="0.8" strokeLinecap="round" />}
        </>
      )}
      {a.includes('glasses') && (
        <g fill="rgb(255 255 255 / 0.1)" stroke={FRAME} strokeWidth="1.3">
          <circle cx="27.4" cy="28.6" r="4.5" />
          <circle cx="36.6" cy="28.6" r="4.5" />
          <path d="M31.9 28.2 Q32 27.4 32.1 28.2 M22.9 28 L20.2 27.2 M41.1 28 L43.8 27.2" fill="none" strokeLinecap="round" />
        </g>
      )}
      {a.includes('earrings') && look.hairStyle !== 'hijab' && (
        <>
          <circle cx="19.5" cy="33.6" r="1.5" fill={GOLD} />
          <circle cx="44.5" cy="33.6" r="1.5" fill={GOLD} />
        </>
      )}
      {a.includes('headphones') && (
        <>
          <path d="M19 29.5 C17.4 9 46.6 9 45 29.5" stroke="#2a2d36" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <Pair><rect x="15.4" y="24.6" width="5.2" height="9.4" rx="2.6" fill={p.accent} stroke="#2a2d36" strokeWidth="0.8" /></Pair>
        </>
      )}
      {a.includes('beanie') && (
        <>
          <path d="M19.6 23.4 C18.6 7.6 45.4 7.6 44.4 23.4 Z" fill={p.accent} />
          <rect x="18.6" y="19.6" width="26.8" height="6" rx="3" fill={shade(p.accent, 0.2)} />
          {detail && <path d="M23 20.6 V24.6 M27 20.4 V24.8 M31 20.3 V24.9 M35 20.3 V24.9 M39 20.4 V24.8 M42.6 20.6 V24.6" stroke={shade(p.accent, 0.4)} strokeWidth="0.8" opacity="0.6" />}
        </>
      )}
      {a.includes('cap') && (
        <>
          <path d="M20 22.6 C19 8.4 45 8.4 44 22.6 Z" fill={p.accent} />
          <ellipse cx="32" cy="23.6" rx="16.4" ry="2.9" fill={shade(p.accent, 0.28)} />
          <circle cx="32" cy="10.4" r="1.3" fill={shade(p.accent, 0.28)} />
        </>
      )}
    </>
  );
}

export interface AgentAvatarProps {
  /** Name and `look` are enough */
  agent: Pick<AgentProfile, 'name' | 'look'>;
  /** Department color; the background is derived from it. Defaults to `look.accent`. */
  color?: string;
  presence?: PresenceKind;
  /** Pixels; readable between 20 and 96 */
  size?: number;
  /** Hide from screen readers if the name is written visibly next to it */
  decorative?: boolean;
  className?: string;
}

export function AgentAvatar({ agent, color, presence, size = 32, decorative, className }: AgentAvatarProps) {
  const { look } = agent;
  const detail = size >= 32;
  const rich = size >= 48;
  const skinDark = shade(look.skin, 0.13);
  const p: Palette = { skin: look.skin, skinDark, hair: look.hair, hairDark: shade(look.hair, 0.4), top: look.top, accent: look.accent };
  const hijab = look.hairStyle === 'hijab';
  const beard = look.accessories.includes('beard');
  const bg = `color-mix(in oklab, ${color ?? look.accent} 26%, var(--raised))`;
  const brow = shade(look.hair, 0.28);
  const dot = size >= 56 ? 12 : size >= 36 ? 10 : 8;

  return (
    <span
      className={cn('relative inline-block shrink-0 align-middle', className)}
      style={{ width: size, height: size }}
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': agent.name })}
    >
      <svg viewBox="0 0 64 64" width={size} height={size} className="block overflow-hidden rounded-full" aria-hidden>
        <rect width="64" height="64" fill={bg} />
        <HairBack style={look.hairStyle} p={p} />
        <Torso look={look} p={p} />
        {!hijab && <path d="M27.4 35 L36.6 35 L37.4 47 C35 49.4 29 49.4 26.6 47 Z" fill={skinDark} />}
        {!hijab && <ellipse cx="32" cy="42.4" rx="6.6" ry="2.4" fill={shade(look.skin, 0.28)} opacity="0.55" />}
        {!hijab && <Neckline look={look} p={p} />}
        {hijab && (
          <>
            <Neckline look={look} p={p} />
            <path d="M32 7.6 C19.6 7.6 14 17 14 28.4 C14 38.6 17 43 15 50.6 L11 64 L53 64 L49 50.6 C47 43 50 38.6 50 28.4 C50 17 44.4 7.6 32 7.6 Z" fill={p.hair} />
            <path d="M20 52 C26 57 38 57 44 52 M16 58 C25 62 39 62 48 58" stroke={p.hairDark} strokeWidth="1" fill="none" opacity="0.5" strokeLinecap="round" />
            <ellipse cx="32" cy="28.6" rx="10.6" ry="12.2" fill={look.skin} />
            <path d="M21.6 24 C24 17.6 40 17.6 42.4 24 C40 20.4 24 20.4 21.6 24 Z" fill={p.hair} />
          </>
        )}
        {!hijab && (
          <>
            <Pair><ellipse cx="19.8" cy="28.6" rx="2.3" ry="3.1" fill={skinDark} /></Pair>
            <ellipse cx="32" cy="27.6" rx="12.3" ry="13.3" fill={look.skin} />
            <HairFront style={look.hairStyle} p={p} />
          </>
        )}
        {/* face */}
        <ellipse cx="27.4" cy="28.6" rx="1.55" ry="2.05" fill={INK} />
        <ellipse cx="36.6" cy="28.6" rx="1.55" ry="2.05" fill={INK} />
        {rich && <circle cx="27.9" cy="27.8" r="0.5" fill="#fff" opacity="0.85" />}
        {rich && <circle cx="37.1" cy="27.8" r="0.5" fill="#fff" opacity="0.85" />}
        {detail && <path d="M24.2 24.6 Q27.2 23 30 24.4 M34 24.4 Q36.8 23 39.8 24.6" stroke={brow} strokeWidth="1.25" fill="none" strokeLinecap="round" />}
        {detail && <ellipse cx="32" cy="32.4" rx="1.4" ry="1" fill={shade(look.skin, 0.2)} />}
        {beard ? (
          <>
            <path d="M19.8 29 C19.4 41.4 25 45 32 45 C39 45 44.6 41.4 44.2 29 C42.6 35.2 38.6 37.4 32 37.4 C25.4 37.4 21.4 35.2 19.8 29 Z" fill={p.hair} />
            <ellipse cx="32" cy="34.4" rx="5.4" ry="1.9" fill={p.hair} />
            {detail && <path d="M29.8 36.6 Q32 37.8 34.2 36.6" stroke={tint(look.skin, 0.1)} strokeWidth="1.1" fill="none" strokeLinecap="round" opacity="0.9" />}
          </>
        ) : (
          detail && <path d="M29.6 35.6 Q32 37.4 34.4 35.6" stroke={shade(look.skin, 0.5)} strokeWidth="1.25" fill="none" strokeLinecap="round" />
        )}
        <Accessories look={look} p={p} detail={detail} />
      </svg>
      {presence && (
        <span className="absolute -bottom-0.5 -right-0.5 grid place-items-center rounded-full bg-surface" style={{ width: dot + 4, height: dot + 4 }}>
          <StatusDot presence={presence} size={dot} />
        </span>
      )}
    </span>
  );
}
