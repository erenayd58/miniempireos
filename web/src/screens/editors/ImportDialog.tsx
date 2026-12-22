import { Upload } from 'lucide-react';
import { useState } from 'react';
import type { BundlePreview } from '@core/bundle.ts';
import { studio } from '@/data/index.ts';
import { t, useT } from '@/i18n/index.ts';
import { Badge, Button, Dialog, Field, Select, Textarea } from '@/ui/index.ts';
import { actions, run } from '../writes.ts';

/** Import an agent or team bundle: read the file, look at what it contains, then confirm. */
export function ImportDialog({ onClose }: { onClose(): void }) {
  useT();
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<BundlePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [onConflict, setOnConflict] = useState<'skip' | 'replace' | 'rename'>('rename');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const check = async (value: string) => {
    setText(value); setPreview(null); setConfirm(false);
    if (!value.trim()) { setError(null); return; }
    try { setPreview(await studio.previewBundle(value)); setError(null); } catch (e) { setError((e as Error).message); }
  };
  const pick = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 1_000_000) { setError(t('This file is too large to be a bundle (limit 1 MB).')); return; }
    void file.text().then(check);
  };
  const apply = async () => {
    setBusy(true);
    const ok = await run(async () => {
      const r = await actions.applyBundle(text, onConflict, confirm);
      const parts = [r.added.length && t('{n} added', { n: r.added.length }), r.replaced.length && t('{n} replaced', { n: r.replaced.length }), r.skipped.length && t('{n} skipped', { n: r.skipped.length })].filter(Boolean);
      return parts.join(', ');
    }, t('Import finished.'));
    setBusy(false);
    if (ok) onClose();
  };
  const blocked = !preview || (preview.elevatedCount > 0 && !confirm);
  return (
    <Dialog
      open onClose={onClose} size="lg" title={t('Import agents')}
      footer={<div className="flex w-full justify-end gap-2"><Button onClick={onClose}>{t('Cancel')}</Button><Button variant="primary" loading={busy} disabled={blocked} onClick={() => void apply()}>{t('Import')}</Button></div>}
    >
      <div className="flex flex-col gap-4 overflow-y-auto p-4 text-sm">
        <p className="text-muted">{t('A bundle is a plain JSON file with agent profiles and prompts. Nothing runs on import, and you see everything before it is saved.')}</p>
        <div className="flex items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-line bg-raised px-3 py-1.5 hover:border-line-strong"><Upload size={14} aria-hidden />{t('Choose a file')}<input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} /></label>
          <span className="text-faint">{t('or paste the JSON below')}</span>
        </div>
        <Field label={t('Bundle JSON')} error={error ?? undefined}><Textarea rows={5} className="font-mono text-xs" value={text} onChange={(e) => void check(e.target.value)} /></Field>
        {preview && (
          <div className="flex flex-col gap-3 rounded-md border border-line p-3">
            <div><span className="font-medium">{preview.meta.name}</span> <Badge>{preview.kind === 'team' ? t('team') : t('agent')}</Badge>{preview.meta.author && <span className="text-muted"> · {preview.meta.author}</span>}</div>
            {preview.meta.description && <p className="text-muted">{preview.meta.description}</p>}
            <ul className="flex flex-col gap-1">
              {preview.agents.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-2"><span className="font-medium">{a.name}</span><span className="text-muted">{a.title}</span><code className="text-xs text-faint">{a.id}</code>
                  {a.exists && <Badge tone="warning">{t('already exists')}</Badge>}{a.elevated && <Badge tone="danger">{t('shell access')}</Badge>}{a.looksLikeSecret && <Badge tone="danger">{t('possible secret')}</Badge>}
                </li>
              ))}
            </ul>
            {preview.newDepartments.length > 0 && <p className="text-muted">{t('New departments: {list}', { list: preview.newDepartments.join(', ') })}</p>}
            {preview.warnings.map((w) => <p key={w} className="text-warning">{w}</p>)}
            {preview.agents.some((a) => a.exists) && (
              <Field label={t('If an agent with the same id exists')}>
                <Select value={onConflict} onChange={(e) => setOnConflict(e.target.value as typeof onConflict)}>
                  <option value="rename">{t('Keep both (rename the new one)')}</option><option value="skip">{t('Skip it')}</option><option value="replace">{t('Replace it')}</option>
                </Select>
              </Field>
            )}
            {preview.elevatedCount > 0 && (
              <label className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-3"><input type="checkbox" className="mt-0.5" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /><span>{t('I read the prompts of the agents with shell access and trust this source.')}</span></label>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
