import { clsx, type ClassValue } from 'clsx';

/** Conditional class joiner. */
export const cn = (...inputs: ClassValue[]): string => clsx(inputs);
