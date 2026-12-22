/**
 * Development page that opens the office on its own; the roster comes alive with the demo scenario (no network data).
 * ?theme=night  ?quality=low|medium|high  ?perf  ?focus=x,z,zoom[,y]  ?room=lounge  ?sec=agent  ?empty (no events)
 */
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import '@fontsource-variable/inter';
import '../styles.css';
import { studio } from '@/data/index.ts';
import { useUi } from '@/screens/state.ts';
import { OfficeView, type Focus, type Quality } from './OfficeView.tsx';
import OfficePage from './OfficePage.tsx';
import type { ThemeName } from './scene/themes.ts';

const params = new URLSearchParams(location.search);
const [fx, fz, fk, fy] = (params.get('focus') ?? '').split(',').map(Number);
const focus: Focus | undefined = params.has('focus') ? { x: fx!, z: fz!, zoom: fk!, y: fy } : undefined;
declare global { interface Window { __studio?: typeof studio; __ui?: typeof useUi } }
window.__studio = studio;
window.__ui = useUi;

function Dev() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!params.has('empty')) studio.startDemo();
    if (params.has('sec')) useUi.getState().openAgent(params.get('sec')!);
    setReady(true);
    return () => studio.stop();
  }, []);
  if (!ready) return null;
  if (focus || params.has('theme')) return <OfficeView theme={(params.get('theme') as ThemeName | null) ?? 'day'} quality={(params.get('quality') as Quality | null) ?? 'auto'} perf={params.has('perf')} focus={focus} />;
  return <div style={{ position: 'relative', width: '100%', height: '100%' }}><OfficePage /></div>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><Dev /></BrowserRouter></StrictMode>);
