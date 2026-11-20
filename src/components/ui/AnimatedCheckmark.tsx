import React, { useEffect, useRef, useState } from 'react';

interface AnimatedCheckmarkProps {
  title?: string;
  subtitle: string;
}

function easeOutCubic(x: number): number {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
}

/**
 * 60fps HTML5 Canvas animated circle + two-stage checkmark tick draw + halo burst.
 * Uses Date.now() + setInterval(16ms) and direct 2D canvas drawing so it cannot be
 * skipped or suppressed by CSS rules or OS reduced-motion media queries.
 */
export const AnimatedCheckmark: React.FC<AnimatedCheckmarkProps> = ({
  title = 'Issue resolved',
  subtitle,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [textVisible, setTextVisible] = useState<boolean>(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 120;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = size / 2;
    const cy = size / 2;
    const radius = 38;

    // Checkmark coordinates inside 120x120 canvas
    const p0 = { x: 42, y: 61 };
    const p1 = { x: 54, y: 73 };
    const p2 = { x: 80, y: 45 };

    const startTime = Date.now();
    let textTriggered = false;

    const drawFrame = () => {
      const elapsed = Date.now() - startTime;
      ctx.clearRect(0, 0, size, size);

      // 1. Circle sweep (0ms -> 520ms)
      const circleT = easeOutCubic(Math.min(1, elapsed / 520));

      // Soft inner green fill
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(125, 179, 138, ${(0.16 * circleT).toFixed(3)})`;
      ctx.fill();
      ctx.restore();

      // Progressive outer circle arc
      if (circleT > 0.01) {
        ctx.save();
        ctx.beginPath();
        const startAngle = -Math.PI / 2;
        const endAngle = startAngle + circleT * Math.PI * 2;
        ctx.arc(cx, cy, radius, startAngle, endAngle);
        ctx.strokeStyle = '#7DB38A';
        ctx.lineWidth = 3.5;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      }

      // 2. Two-segment checkmark tick draw (420ms -> 1120ms)
      if (elapsed > 420) {
        const checkRaw = Math.min(1, (elapsed - 420) / 700);
        ctx.save();
        ctx.beginPath();
        ctx.strokeStyle = '#ECECEC';
        ctx.lineWidth = 4.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        const split = 0.34;
        if (checkRaw <= split) {
          // Leg 1: downward short stroke (p0 -> p1)
          const leg1T = checkRaw / split;
          const curX = p0.x + (p1.x - p0.x) * leg1T;
          const curY = p0.y + (p1.y - p0.y) * leg1T;
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(curX, curY);
        } else {
          // Leg 1 complete + Leg 2: upward long stroke (p1 -> p2)
          const leg2T = easeOutCubic((checkRaw - split) / (1 - split));
          const curX = p1.x + (p2.x - p1.x) * leg2T;
          const curY = p1.y + (p2.y - p1.y) * leg2T;
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.lineTo(curX, curY);
        }

        ctx.stroke();
        ctx.restore();
      }

      // 3. Expanding completion ring & radial ticks (850ms -> 1550ms)
      if (elapsed > 850) {
        if (!textTriggered) {
          textTriggered = true;
          setTextVisible(true);
        }
        const burstT = Math.min(1, (elapsed - 850) / 700);
        const burstEase = easeOutCubic(burstT);
        const ringAlpha = (1 - burstEase) * 0.55;

        if (ringAlpha > 0.01) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, radius + burstEase * 16, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(125, 179, 138, ${ringAlpha.toFixed(3)})`;
          ctx.lineWidth = 2;
          ctx.stroke();

          // 8 radial burst rays around the circle
          for (let i = 0; i < 8; i += 1) {
            const angle = (i * Math.PI) / 4;
            const rInner = radius + 5 + burstEase * 8;
            const rOuter = radius + 10 + burstEase * 14;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(angle) * rInner, cy + Math.sin(angle) * rInner);
            ctx.lineTo(cx + Math.cos(angle) * rOuter, cy + Math.sin(angle) * rOuter);
            ctx.strokeStyle = `rgba(236, 236, 236, ${ringAlpha.toFixed(3)})`;
            ctx.lineWidth = 2;
            ctx.lineCap = 'round';
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    };

    drawFrame();
    const intervalId = window.setInterval(drawFrame, 16);

    return () => {
      window.clearInterval(intervalId);
    };
  }, []);

  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center gap-4 py-6">
      <canvas
        ref={canvasRef}
        style={{ width: '120px', height: '120px' }}
        className="block shrink-0"
      />

      <div
        style={{
          opacity: textVisible ? 1 : 0,
          transform: textVisible ? 'translateY(0px)' : 'translateY(6px)',
          transition: 'opacity 250ms ease-out, transform 250ms ease-out',
        }}
        className="space-y-2 px-4"
      >
        <h3 className="text-xl font-semibold text-primary tracking-tight">
          {title}
        </h3>
        <p className="text-xs text-secondary leading-relaxed">
          {subtitle}
        </p>
      </div>
    </div>
  );
};

export default AnimatedCheckmark;
