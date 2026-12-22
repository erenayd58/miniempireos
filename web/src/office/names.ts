import { t } from '@/i18n/index.ts';
import type { RoomId } from './layout.ts';

/** Displayed room name in the current language. Evaluated at call time, so it follows a language switch. */
export const roomName = (id: RoomId): string => ({
  library: t('Library'),
  owner: t("Owner's Office"),
  board: t('Boardroom'),
  ops: t('Operations Center'),
  research: t('Research Lab'),
  product: t('Product'),
  design: t('Design Studio'),
  'meeting-a': t('Meeting Room A'),
  'meeting-b': t('Meeting Room B'),
  lounge: t('Coffee & Lounge'),
  engineering: t('Engineering'),
  'ai-data': t('AI & Data'),
  growth: t('Marketing & Sales'),
  finance: t('Finance'),
  quality: t('Quality'),
  'corridor-n': t('Corridor'),
  'corridor-s': t('Corridor'),
} satisfies Record<RoomId, string>)[id];
