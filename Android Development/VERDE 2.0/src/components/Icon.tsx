// VERDE's own icon set: simple outline icons drawn as SVG paths, so the app doesn't depend on emoji
// (which look different on every phone). They take the colour you give them, so both themes work.

import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

type Shape =
  | { k: 'p'; d: string }
  | { k: 'r'; x: number; y: number; w: number; h: number; rx: number }
  | { k: 'c'; cx: number; cy: number; r: number };

const p = (d: string): Shape => ({ k: 'p', d });
const r = (x: number, y: number, w: number, h: number, rx: number): Shape => ({ k: 'r', x, y, w, h, rx });
const c = (cx: number, cy: number, rad: number): Shape => ({ k: 'c', cx, cy, r: rad });

const ICONS = {
  home: [p('M3.5 11 12 3.8 20.5 11v8.2a1.3 1.3 0 0 1-1.3 1.3H15v-5.6H9v5.6H4.8a1.3 1.3 0 0 1-1.3-1.3z')],
  map: [p('M9 4 3.5 6.2v13.6L9 17.6l6 2.4 5.5-2.2V4.2L15 6.4z'), p('M9 4v13.6M15 6.4V20')],
  cal: [r(3.8, 5, 16.4, 15.2, 3.2), p('M3.8 10h16.4M8 3v3.6M16 3v3.6'), p('m9.2 15 2 2 3.8-3.8')],
  user: [c(12, 8.2, 3.8), p('M4.5 20c.9-3.7 3.9-5.6 7.5-5.6s6.6 1.9 7.5 5.6')],
  cam: [
    p('M4 8.2a2 2 0 0 1 2-2h2l1.2-1.8h5.6L16 6.2h2a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z'),
    c(12, 12.6, 3.4),
  ],
  chip: [
    r(6.5, 6.5, 11, 11, 2.4),
    r(9.8, 9.8, 4.4, 4.4, 0.8),
    p('M9.5 3.5v3M14.5 3.5v3M9.5 17.5v3M14.5 17.5v3M3.5 9.5h3M3.5 14.5h3M17.5 9.5h3M17.5 14.5h3'),
  ],
  phone: [r(6.8, 2.8, 10.4, 18.4, 2.6), p('M10.6 18.2h2.8')],
  img: [r(3.8, 4.8, 16.4, 14.4, 3), c(9, 10, 1.6), p('m4.5 17 4.8-4.4 3.4 3 2.6-2.2 4.2 3.6')],
  chat: [
    p('M4 6.4A2.4 2.4 0 0 1 6.4 4h11.2A2.4 2.4 0 0 1 20 6.4v7.2a2.4 2.4 0 0 1-2.4 2.4H11l-4.2 3.6V16h-.4A2.4 2.4 0 0 1 4 13.6z'),
  ],
  back: [p('m14.5 5.5-6.5 6.5 6.5 6.5')],
  next: [p('m9.5 5.5 6.5 6.5-6.5 6.5')],
  arrow: [p('M4 12h15M13.5 6.5 19 12l-5.5 5.5')],
  hand: [
    p('M9 11V5.6a1.5 1.5 0 0 1 3 0V10m0-1.2a1.5 1.5 0 0 1 3 0V11m0-.8a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.2a5 5 0 0 1-4-2L4.6 15.4a1.5 1.5 0 0 1 2.3-1.9L9 15.6'),
  ],
  trash: [p('M5 7h14M9.5 7V4.8h5V7M7 7l.8 12.2h8.4L17 7')],
  pin: [p('M12 21s6-5.4 6-10a6 6 0 0 0-12 0c0 4.6 6 10 6 10z'), c(12, 11, 2.2)],
  gear: [
    p('M10.3 3.6h3.4l.5 2.1 1.6.9 2-.7 1.7 2.9-1.5 1.5v1.8l1.5 1.5-1.7 2.9-2-.7-1.6.9-.5 2.1h-3.4l-.5-2.1-1.6-.9-2 .7-1.7-2.9 1.5-1.5v-1.8L4.5 9.8l1.7-2.9 2 .7 1.6-.9z'),
    c(12, 12, 2.6),
  ],
  history: [c(12, 12, 9), p('M12 7v5l3 2')],
  tag: [
    p('M12 3.2l2.2 1.6 2.7-.1.9 2.6 2.2 1.6-.8 2.6.8 2.6-2.2 1.6-.9 2.6-2.7-.1L12 20.8l-2.2-1.6-2.7.1-.9-2.6-2.2-1.6.8-2.6-.8-2.6 2.2-1.6.9-2.6 2.7.1z'),
    p('m9 15 6-6'),
    c(9.4, 9.4, 0.9),
    c(14.6, 14.6, 0.9),
  ],
  bell: [p('M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0')],
  heart: [p('M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20z')],
  gift: [
    r(4, 10.5, 16, 9.5, 2),
    r(3, 7, 18, 3.5, 1.2),
    p('M12 7v13M12 7c-1.5-3-5-3-5-1s3 1 5 1zm0 0c1.5-3 5-3 5-1s-3 1-5 1z'),
  ],
  help: [c(12, 12, 9), p('M9.6 9.6a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1.1.9-1.1 1.7M12 16.8v.1')],
  flag: [p('M6 20V4M6 5h11l-2 3.5 2 3.5H6')],
  shop: [p('M5.2 8.2h13.6l-1 11.6a1.3 1.3 0 0 1-1.3 1.2H7.5a1.3 1.3 0 0 1-1.3-1.2z'), p('M9 8.2V6.8a3 3 0 0 1 6 0v1.4')],
  mic: [r(9, 3.2, 6, 11.5, 3), p('M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6')],
  plug: [p('M9 3.5v4.2M15 3.5v4.2M6.5 7.7h11v3.2a5.5 5.5 0 0 1-11 0zM12 16.4V21')],
  list: [p('M8.5 6H20M8.5 12H20M8.5 18H20'), c(4.5, 6, 1), c(4.5, 12, 1), c(4.5, 18, 1)],
} satisfies Record<string, Shape[]>;

export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  size = 22,
  color,
  strokeWidth = 1.8,
}: {
  name: IconName;
  size?: number;
  color: string;
  strokeWidth?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessible={false}>
      {ICONS[name].map((s, i) => {
        const common = { stroke: color, strokeWidth, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
        if (s.k === 'p') return <Path key={i} d={s.d} {...common} />;
        if (s.k === 'r') return <Rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.rx} {...common} />;
        return <Circle key={i} cx={s.cx} cy={s.cy} r={s.r} {...common} />;
      })}
    </Svg>
  );
}
