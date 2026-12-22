/** The single definition of the signed content. Browser, server and hook must produce the same text; no node dependencies. */
import type { Approval } from './types.ts';

/** The WebAuthn challenge is the SHA-256 digest of this text. */
export const approvalPayload = (a: Pick<Approval, 'kind' | 'target' | 'text' | 'note' | 'nonce' | 'time'>): string =>
  JSON.stringify([a.kind, a.target, a.text, a.note, a.nonce, a.time]);

/** The question as the owner sees it. Its digest is part of the signature target; if the question changes later the signature no longer matches. */
export const questionContent = (q: { title: string; context: string; options: string[] }): string => JSON.stringify([q.title, q.context, q.options]);

export const answerTarget = (inboxId: string, digestHex: string): string => `${inboxId}#${digestHex.slice(0, 32)}`;

/** The message sent to the lead from a decision answer. */
export const answerCommandText = (inboxId: string, title: string, answer: string, note?: string): string =>
  `My decision for ${inboxId} "${title}": ${answer}${note ? `. Note: ${note}` : ''}`;
