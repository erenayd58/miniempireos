/**
 * Owner approval verification (docs/owner-approval.md). `origin='ui'` is not proof; the only proof is a
 * WebAuthn signature verified against the registered public key. The server checks on accept, the hook on delivery.
 */
import { createHash, createPublicKey, verify as verifySignature } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { answerCommandText, answerTarget, approvalPayload, questionContent } from './approval-payload.ts';
import { dbPath, ROOT } from './db.ts';
import { redact, redactDeep } from './redact.ts';
import type { Approval, EventData, OwnerCommand } from './types.ts';

export const RP_ID = 'localhost';
/** Only the UI's own address: the rpId does not depend on the port, so a page on another localhost port could otherwise obtain signatures. */
export const uiOrigin = (): string => `http://localhost:${process.env.STUDIO_PORT ?? 4317}`;
export const NONCE_TTL = 5 * 60_000;

export interface OwnerKey { credentialId: string; publicKey: string; alg: -7; createdAt: number }

/** STUDIO_OWNER_KEY is for experiments and tests only; a wrong key shows up as a fingerprint mismatch. */
export const keyFile = (root = ROOT): string => process.env.STUDIO_OWNER_KEY ?? path.join(root, 'company', 'owner-key.json');

export function readKey(file = keyFile()): OwnerKey | null {
  try {
    const k = JSON.parse(fs.readFileSync(file, 'utf8')) as OwnerKey;
    return typeof k.publicKey === 'string' && typeof k.credentialId === 'string' ? k : null;
  } catch { return null; }
}

const sha256 = (data: string | Buffer): Buffer => createHash('sha256').update(data).digest();
export const fingerprint = (k: OwnerKey): string => sha256(Buffer.from(k.publicKey, 'base64')).toString('hex').slice(0, 16);

const publicKeyOf = (spki: string) => {
  const key = createPublicKey({ key: Buffer.from(spki, 'base64'), format: 'der', type: 'spki' });
  if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') throw new Error('not an ES256 key');
  return key;
};

/** Fields every browser response shares: operation type, challenge, origin, site and user verification. */
function checkClient(type: 'webauthn.create' | 'webauthn.get', challenge: string, clientDataJSON: Buffer, authData: Buffer): string | null {
  let client: { type?: unknown; challenge?: unknown; origin?: unknown; crossOrigin?: unknown };
  try { client = JSON.parse(clientDataJSON.toString('utf8')) as typeof client; } catch { return 'client data is malformed'; }
  if (client?.type !== type) return 'wrong operation type';
  if (client.challenge !== challenge) return 'signed content does not match';
  if (client.origin !== uiOrigin() || client.crossOrigin === true) return 'wrong origin';
  if (authData.length < 37 || !authData.subarray(0, 32).equals(sha256(RP_ID))) return 'wrong site identity';
  // UP (0x01) and UV (0x04): the user was present and verified by the platform authenticator.
  if ((authData[32]! & 0x05) !== 0x05) return 'no user verification';
  return null;
}

/** Checks a registration response; returns the reason if invalid. */
export function checkRegistration(p: { nonce: string; publicKey: string; authenticatorData: string; clientDataJSON: string }): string | null {
  try { publicKeyOf(p.publicKey); } catch { return 'public key must be ES256 (P-256)'; }
  return checkClient('webauthn.create', p.nonce, Buffer.from(p.clientDataJSON, 'base64'), Buffer.from(p.authenticatorData, 'base64'));
}

/** Verifies the signature; null if valid, otherwise the reason. */
export function checkApproval(key: OwnerKey | null, a: Approval): string | null {
  if (!key) return 'no registered owner key';
  try {
    const authData = Buffer.from(a.authenticatorData, 'base64');
    const clientData = Buffer.from(a.clientDataJSON, 'base64');
    const problem = checkClient('webauthn.get', sha256(approvalPayload(a)).toString('base64url'), clientData, authData);
    if (problem) return problem;
    const ok = verifySignature('sha256', Buffer.concat([authData, sha256(clientData)]), publicKeyOf(key.publicKey), Buffer.from(a.signature, 'base64'));
    return ok ? null : 'signature could not be verified';
  } catch { return 'signature format is malformed'; }
}

export const questionDigest = (q: { title: string; context: string; options: string[] }): string => sha256(questionContent(q)).toString('hex');

/** If redaction at record time would alter signed fields, the signature could not be verified later. */
export const survivesRedaction = (a: Approval): boolean => JSON.stringify(redactDeep(a, 20_000)) === JSON.stringify(a);

const eventData = <T>(db: DatabaseSync, type: string, field: string, value: string): { id: number; data: T } | null => {
  const row = db.prepare(`SELECT id, data FROM events WHERE type = ? AND json_extract(data, '$.${field}') = ? ORDER BY id LIMIT 1`).get(type, value) as { id: number; data: string } | undefined;
  return row ? { id: row.id, data: JSON.parse(row.data) as T } : null;
};

const ledgerFile = () => path.join(path.dirname(dbPath()), 'imzali-teslim.log');
const delivered = (nonce: string): boolean => {
  try { return fs.readFileSync(ledgerFile(), 'utf8').split('\n').includes(nonce); } catch { return false; }
};

export type Verdict = { signed: true; fingerprint: string; time: number } | { signed: false; reason: string | null };

/** Whether the signature is valid and the displayed text equals the signed content. */
function judge(db: DatabaseSync, a: Approval, key: OwnerKey | null, matches: (question: EventData['inbox.asked'] | null) => boolean): Verdict {
  const no = (reason: string): Verdict => ({ signed: false, reason });
  const problem = checkApproval(key, a);
  if (problem) return no(problem);
  let question: EventData['inbox.asked'] | null = null;
  if (a.kind === 'answer') {
    question = eventData<EventData['inbox.asked']>(db, 'inbox.asked', 'inboxId', a.target.split('#')[0]!)?.data ?? null;
    if (!question || answerTarget(question.inboxId, questionDigest(question)) !== a.target) return no('question differs from the signed one');
  }
  return matches(question) ? { signed: true, fingerprint: fingerprint(key!), time: a.time } : no('text differs from the signed one');
}

/** `deliver`: the hook passes true on delivery; a signature delivered a second time counts as unsigned. */
export function verifyCommand(db: DatabaseSync, c: OwnerCommand, deliver = false, key = readKey()): Verdict {
  const event = eventData<EventData['command.queued']>(db, 'command.queued', 'commandId', c.id);
  const a = event?.data.approval;
  if (!event || !a) return { signed: false, reason: null };
  const earlier = db.prepare("SELECT 1 FROM events WHERE type = 'command.queued' AND json_extract(data, '$.approval.nonce') = ? AND id < ? LIMIT 1").get(a.nonce, event.id);
  if (earlier || (deliver && delivered(a.nonce))) return { signed: false, reason: 'signature already used' };
  const verdict = judge(db, a, key, (q) => {
    if (a.kind === 'command') return c.text === a.text && (c.project ?? '') === a.target;
    return !!q && c.text === redact(answerCommandText(q.inboxId, q.title, a.text, a.note || undefined).trim(), 20_000);
  });
  if (verdict.signed && deliver) fs.appendFileSync(ledgerFile(), `${a.nonce}\n`);
  return verdict;
}

export function verifyAnswer(db: DatabaseSync, inboxId: string, answer: string | null, note: string | null, key = readKey()): Verdict {
  const a = eventData<EventData['inbox.answered']>(db, 'inbox.answered', 'inboxId', inboxId)?.data.approval;
  if (!a) return { signed: false, reason: null };
  return judge(db, a, key, () => a.kind === 'answer' && a.target.startsWith(`${inboxId}#`) && a.text === answer && a.note === (note ?? ''));
}

export const approvalLabel = (v: Verdict): string =>
  v.signed ? `SIGNED (${v.fingerprint}, ${new Date(v.time).toLocaleString('en-US')})` : `UNSIGNED${v.reason ? ` (signature rejected: ${v.reason})` : ''}`;

/** Quotes free text on a single line; a message cannot forge a "SIGNED" line. */
export const quote = (text: string): string => JSON.stringify(text).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
