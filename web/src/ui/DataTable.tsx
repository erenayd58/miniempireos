import type { KeyboardEvent, ReactNode } from 'react';
import { cn } from './cn.ts';

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell(row: T): ReactNode;
  /** CSS width (e.g. `8rem`); if omitted it shares the remaining space */
  width?: string;
  align?: 'left' | 'right';
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey(row: T): string;
  /** Accessible table name */
  caption: string;
  onRowClick?(row: T): void;
  selectedKey?: string | null;
  empty?: ReactNode;
  className?: string;
}

/** Plain table: header, row lines, optional row selection. Sorting and paging are up to the caller. */
export function DataTable<T>({ columns, rows, rowKey, caption, onRowClick, selectedKey, empty, className }: DataTableProps<T>) {
  const onKey = (row: T) => (e: KeyboardEvent) => { if (onRowClick && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onRowClick(row); } };
  return (
    <div className={cn('overflow-x-auto', className)}>
      <table className="w-full border-collapse text-base">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line">
            {columns.map((c) => (
              <th key={c.key} scope="col" style={{ width: c.width }} className={cn('h-8 whitespace-nowrap px-3 text-xs font-medium text-muted', c.align === 'right' ? 'text-right' : 'text-left')}>{c.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const key = rowKey(row);
            return (
              <tr
                key={key}
                tabIndex={onRowClick ? 0 : undefined}
                aria-selected={onRowClick ? key === selectedKey : undefined}
                onClick={onRowClick && (() => onRowClick(row))}
                onKeyDown={onKey(row)}
                className={cn('border-b border-line last:border-b-0', onRowClick && 'cursor-pointer transition-colors hover:bg-raised', key === selectedKey && 'bg-raised')}
              >
                {columns.map((c) => (
                  <td key={c.key} className={cn('h-10 px-3 align-middle', c.align === 'right' && 'text-right')}>{c.cell(row)}</td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && empty}
    </div>
  );
}
