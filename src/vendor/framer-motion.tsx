import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface MotionStyleState {
  opacity?: number;
  x?: number;
  y?: number;
  scale?: number;
  width?: string | number;
  height?: string | number;
}

export interface MotionTransition {
  duration?: number;
  delay?: number;
  ease?: readonly [number, number, number, number] | [number, number, number, number];
  layout?: {
    duration?: number;
    ease?: readonly [number, number, number, number] | [number, number, number, number];
  };
}

export interface MotionProps {
  initial?: MotionStyleState | false;
  animate?: MotionStyleState;
  exit?: MotionStyleState;
  transition?: MotionTransition;
  layoutId?: string;
}

// Store last recorded bounding box per layoutId for FLIP shared-element transitions
const layoutRectCache = new Map<string, DOMRect>();

function isReducedMotion(): boolean {
  return false;
}

function buildCssTransform(s?: MotionStyleState): string {
  if (!s) return 'none';
  const parts: string[] = [];
  if (s.x !== undefined || s.y !== undefined) {
    parts.push(`translate3d(${s.x ?? 0}px, ${s.y ?? 0}px, 0)`);
  }
  if (s.scale !== undefined) {
    parts.push(`scale(${s.scale})`);
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

function createMotionComponent<Tag extends keyof JSX.IntrinsicElements>(tag: Tag) {
  type Props = JSX.IntrinsicElements[Tag] & MotionProps;

  const Component = React.forwardRef<HTMLElement, Props>((props, externalRef) => {
    const {
      initial,
      animate,
      exit: _exit,
      transition,
      layoutId,
      style,
      children,
      ...rest
    } = props;

    const internalRef = useRef<HTMLElement | null>(null);
    const reduced = isReducedMotion();
    const [mounted, setMounted] = useState<boolean>(reduced || initial === false);

    const setRefs = (el: HTMLElement | null) => {
      internalRef.current = el;
      if (typeof externalRef === 'function') {
        externalRef(el);
      } else if (externalRef) {
        (externalRef as React.MutableRefObject<HTMLElement | null>).current = el;
      }
    };

    // Shared-element FLIP animation when layoutId matches a previously unmounted/clicked element
    useLayoutEffect(() => {
      const el = internalRef.current;
      if (!el || !layoutId || reduced) return;

      const prevRect = layoutRectCache.get(layoutId);
      const nextRect = el.getBoundingClientRect();

      if (prevRect && nextRect.width > 0 && nextRect.height > 0) {
        const dx = prevRect.left - nextRect.left;
        const dy = prevRect.top - nextRect.top;
        const sx = prevRect.width / nextRect.width;
        const sy = prevRect.height / nextRect.height;

        if (Math.abs(dx) > 2 || Math.abs(dy) > 2 || Math.abs(sx - 1) > 0.03) {
          const layoutDur = (transition?.layout?.duration ?? transition?.duration ?? 0.3) * 1000;
          const easeArr = transition?.layout?.ease ?? transition?.ease ?? [0.4, 0, 0.2, 1];
          const easing = `cubic-bezier(${easeArr.join(',')})`;

          if (typeof el.animate === 'function') {
            el.animate(
              [
                {
                  transformOrigin: 'top left',
                  transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`,
                },
                {
                  transformOrigin: 'top left',
                  transform: 'translate3d(0px, 0px, 0) scale(1, 1)',
                },
              ],
              {
                duration: layoutDur,
                easing,
              }
            );
          }
        }
      }

      layoutRectCache.set(layoutId, nextRect);

      return () => {
        if (el) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) {
            layoutRectCache.set(layoutId, r);
          }
        }
      };
    }, [layoutId, reduced, transition]);

    useEffect(() => {
      if (reduced || initial === false) {
        setMounted(true);
        return;
      }
      const timer = window.setTimeout(() => {
        setMounted(true);
      }, 16);
      return () => window.clearTimeout(timer);
    }, [reduced]);

    const activeState = mounted ? animate : initial || animate;
    const durationSec = transition?.duration ?? 0.25;
    const delaySec = transition?.delay ?? 0;
    const easeArr = transition?.ease ?? [0.4, 0, 0.2, 1];
    const cubic = `cubic-bezier(${easeArr.join(',')})`;

    const computedStyle: React.CSSProperties = {
      ...(style as React.CSSProperties),
      opacity: activeState?.opacity ?? (style as React.CSSProperties | undefined)?.opacity,
      transform:
        activeState && (activeState.x !== undefined || activeState.y !== undefined || activeState.scale !== undefined)
          ? buildCssTransform(activeState)
          : (style as React.CSSProperties | undefined)?.transform,
      width:
        activeState?.width !== undefined
          ? activeState.width
          : (style as React.CSSProperties | undefined)?.width,
      height:
        activeState?.height !== undefined
          ? activeState.height
          : (style as React.CSSProperties | undefined)?.height,
      transition: reduced
        ? 'none'
        : `opacity ${durationSec}s ${cubic} ${delaySec}s, transform ${durationSec}s ${cubic} ${delaySec}s, width ${durationSec}s ${cubic} ${delaySec}s, height ${durationSec}s ${cubic} ${delaySec}s`,
    };

    const recordRectOnMouseDown = (e: React.MouseEvent<HTMLElement>) => {
      if (layoutId && internalRef.current) {
        layoutRectCache.set(layoutId, internalRef.current.getBoundingClientRect());
      }
      const orig = (rest as { onMouseDown?: (ev: React.MouseEvent<HTMLElement>) => void }).onMouseDown;
      orig?.(e);
    };

    return React.createElement(
      tag,
      {
        ...rest,
        ref: setRefs,
        style: computedStyle,
        onMouseDown: recordRectOnMouseDown,
      },
      children
    );
  });

  Component.displayName = `motion.${String(tag)}`;
  return Component;
}

export const motion = {
  div: createMotionComponent('div'),
  button: createMotionComponent('button'),
  span: createMotionComponent('span'),
};

export const AnimatePresence: React.FC<{
  children: React.ReactNode;
  mode?: 'sync' | 'wait';
  initial?: boolean;
}> = ({ children }) => <>{children}</>;

export const LayoutGroup: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <>{children}</>
);
