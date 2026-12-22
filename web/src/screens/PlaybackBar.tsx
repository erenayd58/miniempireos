import { Pause, Play, SkipBack } from 'lucide-react';
import { useId } from 'react';
import { useT } from '@/i18n/index.ts';
import { SPEEDS, studio, useStudio, type Speed } from '@/data/index.ts';
import { IconButton, Segmented, Switch } from '@/ui/index.ts';
import { fmtClock, fmtDay } from './fmt.ts';

/** Bottom playback bar for replay and demo modes; shown on every screen and in the office. */
export function PlaybackBar() {
  const t = useT();
  const pb = useStudio((s) => s.playback);
  const mode = useStudio((s) => s.mode);
  const id = useId();
  if (!pb) return null;
  const span = pb.to - pb.from;
  const ticks = pb.period.filter((e) => e.type === 'meeting.started' || e.type === 'decision.recorded' || e.type === 'inbox.asked' || e.type === 'task.reviewed');
  return (
    <div className="flex items-center gap-3 border-t border-line bg-surface px-4 py-2" role="group" aria-label={t('Playback controls')}>
      <IconButton label={t('Rewind to start')} icon={SkipBack} size="sm" onClick={() => studio.seek(pb.from)} />
      <IconButton label={pb.playing ? t('Pause') : t('Play')} icon={pb.playing ? Pause : Play} size="sm" onClick={() => (pb.playing ? studio.pause() : studio.play())} />
      <span className="w-24 shrink-0 text-sm tabular-nums text-muted">{fmtDay(pb.now)} {fmtClock(pb.now)}</span>
      <div className="relative min-w-0 flex-1">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-1/2 h-4 -translate-y-1/2">
          {ticks.map((e) => <span key={e.id} className="absolute top-0 h-4 w-0.5 rounded bg-accent/60" style={{ left: `${((e.ts - pb.from) / span) * 100}%` }} />)}
        </div>
        <label htmlFor={id} className="sr-only">{t('Timeline')}</label>
        <input id={id} type="range" min={pb.from} max={pb.to} step={1000} value={Math.round(pb.now)} onChange={(e) => studio.seek(Number(e.target.value))} className="relative w-full accent-[var(--color-accent)]" />
      </div>
      <Segmented size="sm" label={t('Playback speed')} value={String(pb.speed)} onChange={(v) => studio.setSpeed(Number(v) as Speed)} items={SPEEDS.map((s) => ({ value: String(s), label: `${s}x` }))} />
      <Switch label={t('Skip silence')} checked={pb.skipSilence} onChange={studio.setSkipSilence} />
      {mode === 'replay' && <span className="hidden text-xs text-faint lg:inline">{t('Read-only')}</span>}
    </div>
  );
}
