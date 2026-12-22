import type { Priority, TaskStatus } from '@core/types.ts';
import { cn } from './cn.ts';
import { t, useT } from '@/i18n/index.ts';

/** Labels are getters, so they are translated when read and follow the current language. */
export const taskStatusLabel: Record<TaskStatus, string> = {
  get backlog() { return t('Backlog'); },
  get todo() { return t('To do'); },
  get in_progress() { return t('In progress'); },
  get blocked() { return t('Blocked'); },
  get review() { return t('In review'); },
  get done() { return t('Done'); },
};
export const priorityLabel: Record<Priority, string> = {
  get low() { return t('Low'); },
  get normal() { return t('Normal'); },
  get high() { return t('High'); },
  get urgent() { return t('Urgent'); },
};

interface IconProps { size?: number; className?: string; /** Hides the accessible name when used next to visible text */ decorative?: boolean }

/** Six stages, six distinct shapes: dashed ring, empty ring, half full, struck-through fill, three-quarters full, checked fill. */
export function TaskStatusIcon({ status, size = 16, className, decorative }: IconProps & { status: TaskStatus }) {
  useT();
  const a11y = decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': taskStatusLabel[status] };
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={cn('shrink-0', className)} {...a11y}>
      {status === 'backlog' && <circle cx="8" cy="8" r="6" stroke="var(--faint)" strokeWidth="1.5" strokeDasharray="2.2 2.2" />}
      {status === 'todo' && <circle cx="8" cy="8" r="6" stroke="var(--muted)" strokeWidth="1.5" />}
      {status === 'in_progress' && (
        <>
          <circle cx="8" cy="8" r="6" stroke="var(--accent)" strokeWidth="1.5" />
          <path d="M8 8 L8 4.5 A3.5 3.5 0 0 1 8 11.5 Z" fill="var(--accent)" />
        </>
      )}
      {status === 'blocked' && (
        <>
          <circle cx="8" cy="8" r="7" fill="var(--danger)" />
          <path d="M4.75 8h6.5" stroke="var(--danger-fg)" strokeWidth="1.75" strokeLinecap="round" />
        </>
      )}
      {status === 'review' && (
        <>
          <circle cx="8" cy="8" r="6" stroke="var(--info)" strokeWidth="1.5" />
          <path d="M8 8 L8 4.5 A3.5 3.5 0 1 1 4.5 8 Z" fill="var(--info)" />
        </>
      )}
      {status === 'done' && (
        <>
          <circle cx="8" cy="8" r="7" fill="var(--success)" />
          <path d="M5 8.2l2.1 2.1L11 6.2" stroke="var(--bg)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

/** Priority: bar count (1, 2, 3) and an exclamation mark for urgent; does not depend on color. */
export function PriorityIcon({ priority, size = 16, className, decorative }: IconProps & { priority: Priority }) {
  useT();
  const a11y = decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': t('Priority: {name}', { name: priorityLabel[priority] }) };
  if (priority === 'urgent') {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" className={cn('shrink-0', className)} {...a11y}>
        <rect x="1.5" y="1.5" width="13" height="13" rx="3.5" fill="var(--danger)" />
        <path d="M8 4.5v4.2" stroke="var(--danger-fg)" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="8" cy="11.2" r="1" fill="var(--danger-fg)" />
      </svg>
    );
  }
  const level = priority === 'high' ? 3 : priority === 'normal' ? 2 : 1;
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" className={cn('shrink-0', className)} {...a11y}>
      {[0, 1, 2].map((i) => (
        <rect key={i} x={2 + i * 4.5} y={10 - i * 3.5} width="3" height={4 + i * 3.5} rx="1" fill={i < level ? 'var(--fg)' : 'var(--line-strong)'} />
      ))}
    </svg>
  );
}
