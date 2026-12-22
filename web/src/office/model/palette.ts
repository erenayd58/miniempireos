/** Lit Model palette (docs/sanat-yonetimi.md). No pure white, pure black or neon. */
export const C = {
  oak: ['#C8955C', '#B98450', '#D6A66E'] as const,
  oakLight: '#D9AD78',
  oakDark: '#A9784A',
  birch: '#E6CDA3',
  cream: '#F3E9DC',
  creamShade: '#E4D5C0',
  paper: '#F6F0E4',
  sage: '#8FA693',
  sageDark: '#728A78',
  sageLight: '#A9BDAD',
  walnut: '#5E4130',
  walnutLight: '#7A573F',
  terracotta: '#C8643C',
  teal: '#1F6F78',
  tealLight: '#3E8F96',
  mustard: '#E2A93B',
  plantDark: '#4F8A5B',
  plantLight: '#79A96A',
  plantDeep: '#3F7350',
  ink: '#2A2622',
  charcoal: '#33363D',
  charcoalLight: '#4A4E57',
  steel: '#9A9690',
  steelLight: '#B8B3AA',
  brass: '#C9A25A',
  clay: '#C98E6B',
  rose: '#D98E86',
  sky: '#BFD6EA',
  denim: '#5F7F9E',
  plum: '#7C5C7E',
  screenOff: '#262A33',
};
export const wood = (i: number) => C.oak[((i % 3) + 3) % 3]!;

/** Department colors of the Venture Studio template; the office rugs and signs are baked from them. */
export type DeptColors = Record<string, string>;
