import React, { CSSProperties, useEffect, useRef } from 'react';

export type RaysColor =
  | { mode: 'single'; color: string }
  | { mode: 'multi'; color1: string; color2: string }
  | { mode: 'random' };

export interface RaysAnimation {
  animate: boolean;
  speed: number;
}

export interface RaysProps {
  intensity?: number;
  rays?: number;
  reach?: number;
  position?: number;
  radius?: string;
  backgroundColor?: string;
  animation?: RaysAnimation;
  raysColor?: RaysColor;
  className?: string;
  style?: CSSProperties;
}

function hexToRgbNormalized(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{3,6}$/.test(clean)) {
    return [0.388, 0.604, 1.0]; // #639AFF default
  }
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const num = parseInt(full.slice(0, 6), 16);
  return [
    ((num >> 16) & 255) / 255,
    ((num >> 8) & 255) / 255,
    (num & 255) / 255,
  ];
}

const VERTEX_SHADER = `
  attribute vec2 a_position;
  varying vec2 v_uv;
  void main() {
    v_uv = vec2(a_position.x * 0.5 + 0.5, 0.5 - a_position.y * 0.5);
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  precision highp float;
  varying vec2 v_uv;

  uniform vec2 u_resolution;
  uniform float u_time;
  uniform float u_intensity;
  uniform float u_rays;
  uniform float u_reach;
  uniform float u_position;
  uniform vec3 u_color1;
  uniform vec3 u_color2;
  uniform int u_colorMode;

  vec3 cosinePalette(float t) {
    vec3 a = vec3(0.50, 0.55, 0.75);
    vec3 b = vec3(0.40, 0.40, 0.35);
    vec3 c = vec3(1.0, 1.0, 1.0);
    vec3 d = vec3(0.00, 0.25, 0.55);
    return a + b * cos(6.28318 * (c * t + d));
  }

  void main() {
    float aspect = u_resolution.x / max(1.0, u_resolution.y);
    vec2 uv = v_uv;

    // Light origin above the top edge at horizontal u_position (default 0.5)
    vec2 source = vec2(u_position, -0.22);
    vec2 delta = uv - source;
    delta.x *= clamp(aspect * 0.55, 0.65, 1.25);

    float dist = length(delta);
    // Angle from top source (0 = straight down, fans out -1.3..+1.3 across top width)
    float angle = atan(delta.x, max(0.001, delta.y));

    // Reach normalization (default reach = 16)
    float reachNorm = clamp(u_reach / 16.0, 0.35, 2.5);

    // 1. Broad volumetric beams matching the ~7-9 soft shafts in Spell UI Light Rays
    float freq = max(2.0, u_rays * 0.22);
    float t = u_time;

    float wave1 = 0.5 + 0.5 * cos(angle * freq + sin(t * 0.45 + angle * 1.8) * 0.65);
    float wave2 = 0.5 + 0.5 * cos(angle * (freq * 0.68) - t * 0.32 + 1.35);
    float wave3 = 0.5 + 0.5 * sin(angle * (freq * 1.38) + t * 0.24 + 2.7);

    float beamProfile = wave1 * 0.50 + wave2 * 0.32 + wave3 * 0.18;
    // Soft gaussian shaping so valleys are dark blue haze and peaks are bright soft shafts
    float shafts = pow(clamp(beamProfile, 0.0, 1.0), 2.15);

    // 2. Wide top atmospheric haze so top-left and top-right corners are also softly lit
    float verticalReach = clamp(0.76 * reachNorm, 0.35, 1.15);
    float verticalFade = pow(smoothstep(verticalReach, -0.05, uv.y), 1.45);
    float radialAtten = exp(-dist * (1.05 / reachNorm));
    float wideCone = pow(clamp(cos(angle * 0.58), 0.0, 1.0), 1.15);

    // Combine ambient top haze + distinct volumetric ray shafts
    float ambientHaze = verticalFade * radialAtten * 0.42;
    float rayShafts = shafts * verticalFade * radialAtten * wideCone * 0.95;

    // 3. Bright convergence glow right at the top-center origin where rays meet
    float originConvergence = exp(-dist * dist / (0.16 * reachNorm)) * verticalFade * 0.48;

    // Overall intensity (default intensity = 13)
    float intensityScale = (u_intensity / 13.0) * 1.08;
    float totalLight = clamp((ambientHaze + rayShafts + originConvergence) * intensityScale, 0.0, 1.0);

    // Color evaluation
    vec3 baseColor = u_color1;
    if (u_colorMode == 1) {
      float mixT = clamp(0.5 + 0.5 * sin(angle * 1.8 + t * 0.2), 0.0, 1.0);
      baseColor = mix(u_color1, u_color2, mixT);
    } else if (u_colorMode == 2) {
      float paletteT = fract(angle * 0.45 + t * 0.04);
      baseColor = cosinePalette(paletteT);
    }

    // Soft lighter core highlight along the brightest ray peaks near the top
    float coreHighlight = clamp((rayShafts + originConvergence) * 0.48 * intensityScale, 0.0, 0.62);
    vec3 finalRgb = mix(baseColor, mix(baseColor, vec3(1.0), 0.72), coreHighlight);

    gl_FragColor = vec4(finalRgb * totalLight, totalLight);
  }
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export const Rays: React.FC<RaysProps> = ({
  intensity = 13,
  rays = 32,
  reach = 16,
  position = 50,
  radius = '0px',
  backgroundColor = '#000',
  animation = { animate: true, speed: 10 },
  raysColor = { mode: 'single', color: '#639AFF' },
  className = '',
  style,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl =
      canvas.getContext('webgl', {
        alpha: true,
        premultipliedAlpha: true,
        antialias: true,
        depth: false,
      }) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);

    if (!gl) return;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;

    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const posLoc = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(program, 'u_resolution');
    const uTime = gl.getUniformLocation(program, 'u_time');
    const uIntensity = gl.getUniformLocation(program, 'u_intensity');
    const uRays = gl.getUniformLocation(program, 'u_rays');
    const uReach = gl.getUniformLocation(program, 'u_reach');
    const uPosition = gl.getUniformLocation(program, 'u_position');
    const uCol1 = gl.getUniformLocation(program, 'u_color1');
    const uCol2 = gl.getUniformLocation(program, 'u_color2');
    const uColMode = gl.getUniformLocation(program, 'u_colorMode');

    let c1: [number, number, number] = [0.388, 0.604, 1.0];
    let c2: [number, number, number] = [1.0, 1.0, 1.0];
    let modeInt = 0;

    if (raysColor.mode === 'single') {
      modeInt = 0;
      c1 = hexToRgbNormalized(raysColor.color);
      c2 = c1;
    } else if (raysColor.mode === 'multi') {
      modeInt = 1;
      c1 = hexToRgbNormalized(raysColor.color1);
      c2 = hexToRgbNormalized(raysColor.color2);
    } else {
      modeInt = 2;
    }

    const handleResize = () => {
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.floor((rect.width || window.innerWidth) * dpr));
      const h = Math.max(1, Math.floor((rect.height || window.innerHeight) * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    handleResize();
    window.addEventListener('resize', handleResize);

    const isReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const shouldAnimate = animation.animate && !isReduced;
    const speedFactor = (animation.speed ?? 10) / 10;

    let rafId: number | undefined;
    const startTime = performance.now();

    const render = (now: number) => {
      const elapsed = shouldAnimate ? ((now - startTime) / 1000) * speedFactor : 0;

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform1f(uIntensity, Math.max(0, Math.min(100, intensity)));
      gl.uniform1f(uRays, Math.max(1, rays));
      gl.uniform1f(uReach, Math.max(1, Math.min(100, reach)));
      gl.uniform1f(uPosition, Math.max(0, Math.min(100, position)) / 100);
      gl.uniform3fv(uCol1, c1);
      gl.uniform3fv(uCol2, c2);
      gl.uniform1i(uColMode, modeInt);

      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if (shouldAnimate) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (rafId !== undefined) window.cancelAnimationFrame(rafId);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [intensity, rays, reach, position, animation, raysColor]);

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
      style={{
        backgroundColor,
        borderRadius: radius,
        zIndex: 0,
        ...style,
      }}
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
};

export default Rays;
