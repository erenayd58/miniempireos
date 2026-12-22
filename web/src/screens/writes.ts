import { t } from '@/i18n/index.ts';
import { toast } from '@/ui/index.ts';
import { studio, useStudio } from '@/data/index.ts';

/** Writing is only enabled in live mode; otherwise buttons are disabled and the reason is shown. */
export const useCanWrite = () => useStudio((s) => s.mode === 'live');
export const readOnlyHint = () => t('Changes cannot be made in replay and demo modes.');

/** Runs the action and toasts the error message on failure. Returns `true` on success. */
export async function run(action: () => Promise<unknown>, success?: string): Promise<boolean> {
  try {
    await action();
    if (success) toast(success, 'success');
    return true;
  } catch (error) {
    toast(error instanceof Error ? error.message : t('The action failed.'), 'danger');
    return false;
  }
}
export const actions = studio.actions;
