import { trScreens } from './tr/screens.ts';
import { trCore } from './tr/core.ts';

/** Turkish translations. Key: the English source text used in `t('…')`. Split by area to keep files reviewable. */
export const tr: Record<string, string> = { ...trScreens, ...trCore };
