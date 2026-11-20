import { useEffect } from 'react';
import { useOpsStore } from '../store/useOpsStore';
import { THEME_TOKENS } from '../theme/tokens';

/**
 * Orchestrates the three right-hand agent panes with ~850ms stagger when a workspace opens or replays,
 * so they appear to run in parallel while starting in sequence.
 * Each pane marks itself 'done' when its own thinking + streaming/reveal finishes.
 */
export function useAgentOrchestrator(ticketId: string | null, runNonce: number): void {
  const setPaneStatus = useOpsStore((s) => s.setPaneStatus);

  useEffect(() => {
    if (!ticketId) return;

    const isReduced = false;

    if (isReduced) {
      setPaneStatus('context', 'done');
      setPaneStatus('routing', 'done');
      setPaneStatus('sla', 'done');
      return;
    }

    setPaneStatus('context', 'idle');
    setPaneStatus('routing', 'idle');
    setPaneStatus('sla', 'idle');

    const stagger = THEME_TOKENS.motion.paneStaggerMs;

    const t1 = window.setTimeout(() => {
      setPaneStatus('context', 'running');
    }, 200);

    const t2 = window.setTimeout(() => {
      setPaneStatus('routing', 'running');
    }, 200 + stagger);

    const t3 = window.setTimeout(() => {
      setPaneStatus('sla', 'running');
    }, 200 + stagger * 2);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [ticketId, runNonce, setPaneStatus]);
}
