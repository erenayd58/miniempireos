import { Building2, FlaskConical, Gauge, Gavel, Inbox, LayoutDashboard, ListChecks, MessagesSquare, Network, Package, Rocket, Settings, Telescope, type LucideIcon } from 'lucide-react';
import { t } from '@/i18n/index.ts';

export type CountKey = 'inbox' | 'tasks' | 'meetings';
export interface NavItem { to: string; label: string; icon: LucideIcon; count?: CountKey; keywords?: string }
export interface NavGroup { label: string | null; items: NavItem[] }

/** Navigation tree. Paths are the router contract; order and groups are set here. Built on call so labels follow the language. */
export const navGroups = (): NavGroup[] => [
  {
    label: null,
    items: [
      { to: '/', label: t('Command Center'), icon: LayoutDashboard, keywords: t('home overview dashboard') },
      { to: '/office', label: t('Virtual Office'), icon: Building2, keywords: t('office 3d scene characters') },
      { to: '/decisions', label: t('Decision Inbox'), icon: Inbox, count: 'inbox', keywords: t('question approval pending decision') },
    ],
  },
  {
    label: t('Work'),
    items: [
      { to: '/tasks', label: t('Tasks'), icon: ListChecks, count: 'tasks', keywords: t('board kanban task') },
      { to: '/chat', label: t('Team Chat'), icon: MessagesSquare, keywords: t('message conversation feed') },
      { to: '/boardroom', label: t('Boardroom'), icon: Gavel, count: 'meetings', keywords: t('meeting decision board') },
    ],
  },
  {
    label: t('Knowledge'),
    items: [
      { to: '/research', label: t('Research'), icon: Telescope, keywords: t('finding competitor market') },
      { to: '/deliverables', label: t('Deliverables'), icon: Package, keywords: t('output file report') },
      { to: '/experiments', label: t('Experiments'), icon: FlaskConical, keywords: t('hypothesis test') },
    ],
  },
  {
    label: t('Company'),
    items: [
      { to: '/team', label: t('Organization'), icon: Network, keywords: t('team agent roster department') },
      { to: '/usage', label: t('Usage'), icon: Gauge, keywords: t('cost token limit') },
      { to: '/projects', label: t('Projects'), icon: Rocket, keywords: t('venture project') },
      { to: '/settings', label: t('Settings'), icon: Settings, keywords: t('preferences configuration') },
    ],
  },
];

export const navItems = (): NavItem[] => navGroups().flatMap((g) => g.items);

export const isActive = (path: string, to: string): boolean => (to === '/' ? path === '/' : path === to || path.startsWith(`${to}/`));

/** Search form: lowercase, accent-free, dotless i mapped to i, so Turkish text matches without diacritics. */
export const fold = (s: string): string =>
  s.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0131/g, 'i');
