import React, { useEffect, useState } from 'react';
import { THEME_TOKENS } from '../../theme/tokens';

interface StreamingTextProps {
  text: string;
  /** When true, streams text word-by-word with a blinking cursor. When false, renders immediately. */
  animate?: boolean;
  /** Optional base milliseconds per word (defaults to THEME_TOKENS.motion.wordStreamMinMs..MaxMs: 65-115ms). */
  wordDelayMs?: number;
  /** Optional key that restarts streaming when incremented (e.g. Replay Demo Stream). */
  runKey?: number;
  className?: string;
}

/**
 * Smooth word-by-word text streamer with a blinking terminal cursor (`▍`).
 * Uses the TicketMind motion tokens (65-115ms/word) for a natural, readable LLM cadence.
 */
export const StreamingText: React.FC<StreamingTextProps> = ({
  text,
  animate = false,
  wordDelayMs,
  runKey = 0,
  className,
}) => {
  const words = text ? text.split(' ') : [];
  const [visibleWords, setVisibleWords] = useState<number>(() => (animate ? 1 : words.length));

  useEffect(() => {
    if (!animate) {
      setVisibleWords(words.length);
      return;
    }

    if (words.length <= 1) {
      setVisibleWords(words.length);
      return;
    }

    setVisibleWords(1);
    let current = 1;
    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | undefined;

    const minMs = wordDelayMs ? Math.max(40, wordDelayMs - 20) : THEME_TOKENS.motion.wordStreamMinMs;
    const maxMs = wordDelayMs ? wordDelayMs + 25 : THEME_TOKENS.motion.wordStreamMaxMs;
    const nextDelay = () => Math.floor(minMs + Math.random() * (maxMs - minMs + 1));

    const tick = () => {
      if (cancelled) return;
      current += 1;
      setVisibleWords(current);
      if (current < words.length) {
        timerId = setTimeout(tick, nextDelay());
      }
    };

    timerId = setTimeout(tick, nextDelay());

    return () => {
      cancelled = true;
      if (timerId !== undefined) clearTimeout(timerId);
    };
  }, [text, animate, wordDelayMs, runKey, words.length]);

  const isStreaming = animate && visibleWords < words.length;
  const shown = animate ? words.slice(0, visibleWords).join(' ') : text;

  return (
    <span className={className} data-streaming={isStreaming ? 'true' : 'false'}>
      {shown}
      {isStreaming && (
        <span
          aria-hidden="true"
          className="inline-block ml-0.5 text-primary animate-stream-cursor"
        >
          ▍
        </span>
      )}
    </span>
  );
};
