/** Owner approval key: registration and signing with a platform authenticator (WebAuthn). Contract: docs/owner-approval.md. */
import { useEffect } from 'react';
import { create } from 'zustand';
import { answerTarget, approvalPayload, questionContent } from '@core/approval-payload.ts';
import type { Approval } from '@core/types.ts';
import { t } from '@/i18n/index.ts';

export interface KeyStatus { registered: boolean; fingerprint: string | null; credentialId: string | null }
export type Signature = Pick<Approval, 'nonce' | 'time' | 'authenticatorData' | 'clientDataJSON' | 'signature'>;

const useStore = create<{ status: KeyStatus | null }>(() => ({ status: null }));

async function call<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !data) throw new Error(data?.error ?? t('Cannot reach the MiniEmpireOS server.'));
  return data;
}

export async function refreshKey(): Promise<void> {
  useStore.setState({ status: await call<KeyStatus>('/api/approval/key') });
}
/** Registration status; null while unknown. */
export function useOwnerKey(): KeyStatus | null {
  const status = useStore((s) => s.status);
  useEffect(() => { if (!status) refreshKey().catch(() => {}); }, [status]);
  return status;
}

type Bytes = Uint8Array<ArrayBuffer>;
const toBase64 = (b: ArrayBuffer): string => btoa(String.fromCharCode(...new Uint8Array(b)));
const fromBase64 = (s: string): Bytes => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
const sha256 = async (s: string): Promise<ArrayBuffer> => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
const hex = (b: ArrayBuffer): string => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

function assertSupported(): void {
  if (location.hostname !== 'localhost') throw new Error(t('To sign, open the app at http://localhost:{port}.', { port: location.port }));
  if (!window.PublicKeyCredential) throw new Error(t('This browser does not support WebAuthn.'));
}
const webauthn = async <T>(run: () => Promise<Credential | null>): Promise<T> => {
  try {
    const credential = await run();
    if (!credential) throw new Error('empty');
    return credential as T;
  } catch {
    throw new Error(t('Windows Hello verification was not completed; nothing was sent.'));
  }
};

export async function registerKey(): Promise<void> {
  assertSupported();
  const { nonce } = await call<{ nonce: string }>('/api/approval/nonce', {});
  const credential = await webauthn<PublicKeyCredential>(() => navigator.credentials.create({
    publicKey: {
      rp: { id: 'localhost', name: 'MiniEmpireOS' },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'owner', displayName: 'Owner' },
      challenge: fromBase64(nonce),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
      timeout: 120_000,
    },
  }));
  const response = credential.response as AuthenticatorAttestationResponse;
  const publicKey = response.getPublicKey();
  if (!publicKey) throw new Error(t('The browser did not provide the public key.'));
  await call('/api/approval/key', {
    nonce, credentialId: toBase64(credential.rawId), publicKey: toBase64(publicKey),
    authenticatorData: toBase64(response.getAuthenticatorData()), clientDataJSON: toBase64(response.clientDataJSON),
  });
  await refreshKey();
}

async function sign(content: Pick<Approval, 'kind' | 'target' | 'text' | 'note'>): Promise<Signature> {
  assertSupported();
  await refreshKey();
  const key = useStore.getState().status;
  if (!key?.credentialId) throw new Error(t('First register the owner key in Settings.'));
  const { nonce, time } = await call<{ nonce: string; time: number }>('/api/approval/nonce', {});
  const challenge = await sha256(approvalPayload({ ...content, nonce, time }));
  const credential = await webauthn<PublicKeyCredential>(() => navigator.credentials.get({
    publicKey: { challenge, rpId: 'localhost', userVerification: 'required', timeout: 120_000, allowCredentials: [{ type: 'public-key', id: fromBase64(key.credentialId!) }] },
  }));
  const response = credential.response as AuthenticatorAssertionResponse;
  return { nonce, time, authenticatorData: toBase64(response.authenticatorData), clientDataJSON: toBase64(response.clientDataJSON), signature: toBase64(response.signature) };
}

/** `text` must be given as the server will store it (trimmed). */
export const signCommand = (text: string, project: string): Promise<Signature> => sign({ kind: 'command', target: project, text, note: '' });

export async function signAnswer(question: { id: string; title: string; context: string; options: string[] }, answer: string, note: string): Promise<Signature> {
  const digest = hex(await sha256(questionContent(question)));
  return sign({ kind: 'answer', target: answerTarget(question.id, digest), text: answer, note });
}
