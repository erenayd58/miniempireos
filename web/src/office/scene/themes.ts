/** Day and night light settings (docs/sanat-yonetimi.md, light section). */
export type ThemeName = 'day' | 'night';

export interface Theme {
  sun: string; sunIntensity: number;
  /** Direction toward the sun (or moon). */
  sunDir: [number, number, number];
  sky: string; ground: string; hemi: number;
  fill: string; fillIntensity: number;
  lamp: number;
  aoTint: [number, number, number];
  glow: number;
  night: number;
  halo: number;
  shaft: number;
  exposure: number;
  background: string;
  dropShadow: number;
}

export const THEMES: Record<ThemeName, Theme> = {
  day: {
    sun: '#FFDEB2', sunIntensity: 2.55, sunDir: [-0.66, 0.6, 0.36],
    sky: '#CFE0F0', ground: '#E0B48C', hemi: 2.0,
    fill: '#FFF1E0', fillIntensity: 0.7,
    lamp: 0.28,
    aoTint: [0.4, 0.29, 0.27],
    glow: 0.95, night: 0, halo: 0.06, shaft: 0.075,
    exposure: 1.04,
    background: 'radial-gradient(120% 100% at 38% 30%, #F4EADB 0%, #E3D8C8 46%, #BFC3B8 100%)',
    dropShadow: 0.34,
  },
  night: {
    sun: '#8EA6E8', sunIntensity: 0.8, sunDir: [-0.55, 0.68, 0.42],
    sky: '#7C86C4', ground: '#7A5560', hemi: 1.9,
    fill: '#B79AC4', fillIntensity: 0.42,
    lamp: 1.6,
    aoTint: [0.38, 0.3, 0.4],
    glow: 1.6, night: 1, halo: 0.3, shaft: 0,
    exposure: 1.12,
    background: 'radial-gradient(120% 100% at 45% 40%, #2B2F52 0%, #1B1E36 52%, #0F1120 100%)',
    dropShadow: 0.55,
  },
};
