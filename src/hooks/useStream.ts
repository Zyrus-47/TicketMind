import { useEffect, useRef, useState } from 'react';
import { THEME_TOKENS } from '../theme/tokens';

function prefersReducedMotion(): boolean {
  return false;
}

/**
 * Steps through agent reasoning/thinking stages ("Thinking...", "Scanning...", "Summarizing...")
 * before transitioning to the output streaming phase.
 */
export function useThinkingPhases(
  stages: readonly string[],
  shouldRun: boolean,
  onDone?: () => void
): { currentPhaseLabel: string | null; isThinking: boolean; isThinkingComplete: boolean } {
  const [phaseIdx, setPhaseIdx] = useState<number>(0);
  const [isThinkingComplete, setIsThinkingComplete] = useState<boolean>(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (!shouldRun) {
      setPhaseIdx(0);
      setIsThinkingComplete(false);
      return;
    }

    if (prefersReducedMotion() || stages.length === 0) {
      setPhaseIdx(stages.length);
      setIsThinkingComplete(true);
      onDoneRef.current?.();
      return;
    }

    setPhaseIdx(0);
    setIsThinkingComplete(false);
    let current = 0;
    let timerId: number | undefined;
    let cancelled = false;

    const advance = () => {
      if (cancelled) return;
      current += 1;
      if (current >= stages.length) {
        setIsThinkingComplete(true);
        onDoneRef.current?.();
        return;
      }
      setPhaseIdx(current);
      timerId = window.setTimeout(advance, THEME_TOKENS.motion.thinkingStageMs);
    };

    timerId = window.setTimeout(advance, THEME_TOKENS.motion.thinkingStageMs);

    return () => {
      cancelled = true;
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [shouldRun, stages]);

  const isThinking = shouldRun && !isThinkingComplete;
  const currentPhaseLabel = isThinking ? stages[phaseIdx] ?? stages[stages.length - 1] : null;

  return { currentPhaseLabel, isThinking, isThinkingComplete };
}

/**
 * Streams text word by word with randomized 65-115ms delays and exposes a blinking cursor state.
 */
export function useStream(
  text: string,
  shouldRun: boolean,
  onDone?: () => void
): { displayedText: string; isStreaming: boolean; isComplete: boolean } {
  const [wordIndex, setWordIndex] = useState<number>(0);
  const [isComplete, setIsComplete] = useState<boolean>(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const words = text ? text.split(' ') : [];

  useEffect(() => {
    if (!shouldRun) {
      setWordIndex(0);
      setIsComplete(false);
      return;
    }

    if (prefersReducedMotion() || words.length === 0) {
      setWordIndex(words.length);
      setIsComplete(true);
      onDoneRef.current?.();
      return;
    }

    setWordIndex(0);
    setIsComplete(false);
    let current = 0;
    let timerId: number | undefined;
    let cancelled = false;

    const step = () => {
      if (cancelled) return;
      current += 1;
      setWordIndex(current);
      if (current >= words.length) {
        setIsComplete(true);
        onDoneRef.current?.();
        return;
      }
      const min = THEME_TOKENS.motion.wordStreamMinMs;
      const max = THEME_TOKENS.motion.wordStreamMaxMs;
      const delay = Math.floor(min + Math.random() * (max - min + 1));
      timerId = window.setTimeout(step, delay);
    };

    timerId = window.setTimeout(step, THEME_TOKENS.motion.wordStreamMinMs);

    return () => {
      cancelled = true;
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [text, shouldRun, words.length]);

  const displayedText = shouldRun ? words.slice(0, wordIndex).join(' ') : '';
  const isStreaming = shouldRun && !isComplete;

  return { displayedText, isStreaming, isComplete };
}

/**
 * Reveals items in a list one by one with a 480-680ms delay between items.
 */
export function useSequentialReveal(
  totalCount: number,
  shouldRun: boolean,
  onDone?: () => void
): { visibleCount: number; isDone: boolean } {
  const [visibleCount, setVisibleCount] = useState<number>(0);
  const [isDone, setIsDone] = useState<boolean>(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (!shouldRun) {
      setVisibleCount(0);
      setIsDone(false);
      return;
    }

    if (prefersReducedMotion() || totalCount === 0) {
      setVisibleCount(totalCount);
      setIsDone(true);
      onDoneRef.current?.();
      return;
    }

    setVisibleCount(0);
    setIsDone(false);
    let current = 0;
    let timerId: number | undefined;
    let cancelled = false;

    const step = () => {
      if (cancelled) return;
      current += 1;
      setVisibleCount(current);
      if (current >= totalCount) {
        setIsDone(true);
        onDoneRef.current?.();
        return;
      }
      const min = THEME_TOKENS.motion.itemRevealMinMs;
      const max = THEME_TOKENS.motion.itemRevealMaxMs;
      const delay = Math.floor(min + Math.random() * (max - min + 1));
      timerId = window.setTimeout(step, delay);
    };

    timerId = window.setTimeout(step, THEME_TOKENS.motion.itemRevealMinMs);

    return () => {
      cancelled = true;
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [totalCount, shouldRun]);

  return { visibleCount, isDone };
}
