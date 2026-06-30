/**
 * Cross-platform shadow helper.
 *
 * React Native 0.76+ (and react-native-web) supports the CSS-style
 * `boxShadow` string. The legacy `shadow{Color,Offset,Opacity,Radius}` props
 * have been deprecated on web ("shadow* style props are deprecated. Use
 * boxShadow."). This helper produces a single string that works on iOS,
 * Android (new arch) and Web.
 *
 * Usage:
 *   ...shadow({ x: 0, y: 2, blur: 8, color: '#000', opacity: 0.08 })
 *
 * Returns: { boxShadow: '0px 2px 8px rgba(0, 0, 0, 0.08)' }
 */

type Hex = `#${string}`;

function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '').trim();
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const num = parseInt(h, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function rgba(color: string, alpha: number): string {
  if (color.startsWith('rgb')) return color;
  try {
    const [r, g, b] = hexToRgb(color);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  } catch {
    return color;
  }
}

export function shadow(opts: {
  x?: number;
  y?: number;
  blur?: number;
  spread?: number;
  color?: Hex | string;
  opacity?: number;
}): { boxShadow: string } {
  const x = opts.x ?? 0;
  const y = opts.y ?? 2;
  const blur = opts.blur ?? 8;
  const spread = opts.spread ?? 0;
  const color = opts.color ?? '#000000';
  const opacity = opts.opacity ?? 0.08;
  const colorStr = rgba(color, opacity);
  const spreadStr = spread ? ` ${spread}px` : '';
  return { boxShadow: `${x}px ${y}px ${blur}px${spreadStr} ${colorStr}` };
}
