import { useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useUi, type PanelTarget } from './state.ts';

/**
 * Opens the matching panel at `/path/:id`. If the panel closes or switches to another item, returns to the parent path,
 * so the URL matches the screen and the same item can be selected again.
 */
export function useDeepLink(kind: PanelTarget['kind'], base: string) {
  const { id } = useParams();
  const navigate = useNavigate();
  const panel = useUi((s) => s.panel);
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!id) { opened.current = null; return; }
    const { openAgent, openTask } = useUi.getState();
    (kind === 'agent' ? openAgent : openTask)(id);
  }, [id, kind]);
  useEffect(() => {
    if (!id) return;
    if (panel?.kind === kind && panel.id === id) opened.current = id;
    else if (opened.current === id) { opened.current = null; navigate(base, { replace: true }); }
  }, [id, panel, kind, base, navigate]);
}
