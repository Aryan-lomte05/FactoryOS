/**
 * The forge: molten copper moving under graphite, and embers rising off it.
 *
 * One full-screen fragment shader, written against raw WebGL rather than
 * three.js so the console does not pull the 3D chunk just to draw a glow.
 * Domain-warped noise gives the slow folding of metal in a crucible; thin
 * ridges of that field are the veins of molten copper; a hash grid scrolled
 * upward gives the sparks. The pointer is a little heat.
 *
 * Decoration, all of it, and disposable:
 *   - no WebGL                  -> renders nothing, the page reads the same
 *   - prefers-reduced-motion    -> one still frame, no loop
 *   - off screen / tab hidden   -> the loop stops
 */

import { useEffect, useRef, type ReactElement } from 'react';
import clsx from 'clsx';

const VERT = `
attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;
uniform vec2 u_focus;
uniform float u_intensity;
uniform float u_veins;
uniform float u_embers;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = m * p;
    a *= 0.5;
  }
  return v;
}

/* Black body, roughly: dark red, then copper, then pale straw at the hottest. */
vec3 heat(float t) {
  vec3 c = mix(vec3(0.0), vec3(0.32, 0.05, 0.02), smoothstep(0.0, 0.3, t));
  c = mix(c, vec3(0.886, 0.463, 0.235), smoothstep(0.25, 0.7, t));
  c = mix(c, vec3(1.0, 0.84, 0.64), smoothstep(0.75, 1.0, t));
  return c;
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  vec2 p = (gl_FragCoord.xy - 0.5 * u_res) / u_res.y;
  float t = u_time * 0.035;

  vec2 q = vec2(fbm(p * 1.5 + vec2(0.0, t)), fbm(p * 1.5 + vec2(5.2, -t)));
  vec2 r = vec2(fbm(p * 1.5 + 3.0 * q + vec2(1.7, 9.2) + t * 1.3),
                fbm(p * 1.5 + 3.0 * q + vec2(8.3, 2.8) - t));
  float f = fbm(p * 1.5 + 3.0 * r);

  float ridge = clamp(1.0 - abs(f - 0.52) * 8.0, 0.0, 1.0);
  ridge = ridge * ridge * ridge;

  vec2 aspect = vec2(u_res.x / u_res.y, 1.0);
  vec2 df = (uv - u_focus) * aspect;
  float glow = exp(-dot(df, df) * 2.4);
  vec2 dm = (uv - u_mouse) * aspect;
  float mouseHeat = exp(-dot(dm, dm) * 14.0) * 0.7;

  float v = ridge * (0.22 + glow * 0.95 + mouseHeat) * u_veins;
  vec3 col = heat(clamp(v, 0.0, 1.0)) * v * 1.5;
  col += vec3(0.886, 0.463, 0.235) * glow * 0.11;
  col += vec3(0.886, 0.463, 0.235) * (f - 0.4) * 0.06 * glow;

  float e = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 g = uv * aspect * (12.0 + fi * 8.0);
    g.y -= u_time * (0.32 + fi * 0.16);
    g.x += sin(g.y * 0.35 + fi * 4.0 + u_time * 0.2) * 0.55;
    vec2 id = floor(g);
    vec2 gv = fract(g) - 0.5;
    float h = hash(id + fi * 17.0);
    if (h > 0.935) {
      vec2 off = vec2(hash(id + 3.1) - 0.5, hash(id + 7.7) - 0.5) * 0.6;
      float s = length(gv - off);
      float twinkle = 0.55 + 0.45 * sin(u_time * 3.0 + h * 40.0);
      e += (smoothstep(0.09, 0.0, s) + smoothstep(0.3, 0.0, s) * 0.15) * twinkle * (1.0 - fi * 0.22);
    }
  }
  e *= (0.18 + glow * 1.1 + mouseHeat) * u_embers;
  col += vec3(1.0, 0.6, 0.3) * e;

  float vig = smoothstep(0.35, 1.25, length((uv - 0.5) * vec2(1.25, 1.0)));
  col *= 1.0 - vig * 0.7;

  gl_FragColor = vec4(col * u_intensity, 1.0);
}
`;

interface ForgeProps {
  /** Overall brightness, 0..1. */
  readonly intensity?: number;
  /** How much molten flow shows. */
  readonly veins?: number;
  /** How many sparks. */
  readonly embers?: number;
  /** Where the furnace door is, in 0..1 of the canvas (y up). */
  readonly focus?: readonly [number, number];
  /** Internal resolution as a share of the CSS size; the glow is soft, so low is fine. */
  readonly scale?: number;
  readonly className?: string;
}

export function Forge({
  intensity = 1,
  veins = 1,
  embers = 1,
  focus = [0.82, 0.9],
  scale = 0.6,
  className,
}: ForgeProps): ReactElement {
  const canvas = useRef<HTMLCanvasElement>(null);
  const settings = useRef({ intensity, veins, embers, focus });
  settings.current = { intensity, veins, embers, focus };

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    // A canvas that never draws shows as a pale rectangle, so it stays hidden
    // until the first frame is on it, and for good if WebGL is unavailable.
    el.style.visibility = 'hidden';
    const gl = el.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!gl || gl.isContextLost()) return;

    const program = link(gl, VERT, FRAG);
    if (!program) return;

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, 'a_pos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    gl.useProgram(program);

    const u = {
      res: gl.getUniformLocation(program, 'u_res'),
      time: gl.getUniformLocation(program, 'u_time'),
      mouse: gl.getUniformLocation(program, 'u_mouse'),
      focus: gl.getUniformLocation(program, 'u_focus'),
      intensity: gl.getUniformLocation(program, 'u_intensity'),
      veins: gl.getUniformLocation(program, 'u_veins'),
      embers: gl.getUniformLocation(program, 'u_embers'),
    };

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const mouse = { x: -1, y: -1, tx: -1, ty: -1 };
    let visible = true;
    let frame = 0;
    const start = performance.now();

    const resize = (): void => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2) * scale;
      const w = Math.max(1, Math.round(el.clientWidth * dpr));
      const h = Math.max(1, Math.round(el.clientHeight * dpr));
      if (el.width !== w || el.height !== h) {
        el.width = w;
        el.height = h;
        gl.viewport(0, 0, w, h);
      }
    };

    const draw = (): void => {
      resize();
      mouse.x += (mouse.tx - mouse.x) * 0.06;
      mouse.y += (mouse.ty - mouse.y) * 0.06;
      const s = settings.current;
      gl.uniform2f(u.res, el.width, el.height);
      gl.uniform1f(u.time, reduced ? 12 : (performance.now() - start) / 1000);
      gl.uniform2f(u.mouse, mouse.x, mouse.y);
      gl.uniform2f(u.focus, s.focus[0], s.focus[1]);
      gl.uniform1f(u.intensity, s.intensity);
      gl.uniform1f(u.veins, s.veins);
      gl.uniform1f(u.embers, s.embers);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      el.style.visibility = 'visible';
    };

    const loop = (): void => {
      frame = 0;
      if (!visible || document.hidden) return;
      draw();
      frame = requestAnimationFrame(loop);
    };

    const wake = (): void => {
      if (reduced) {
        draw();
        return;
      }
      if (!frame && visible && !document.hidden) frame = requestAnimationFrame(loop);
    };

    const onMove = (e: PointerEvent): void => {
      const r = el.getBoundingClientRect();
      mouse.tx = (e.clientX - r.left) / r.width;
      mouse.ty = 1 - (e.clientY - r.top) / r.height;
      if (mouse.x < 0) {
        mouse.x = mouse.tx;
        mouse.y = mouse.ty;
      }
    };

    const io = new IntersectionObserver((entries) => {
      visible = entries.some((e) => e.isIntersecting);
      wake();
    });
    io.observe(el);
    const ro = new ResizeObserver(() => (reduced ? draw() : wake()));
    ro.observe(el);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pointermove', onMove, { passive: true });
    wake();

    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('pointermove', onMove);
      // The context is not force-lost here: React's development double-mount
      // reuses this same canvas, and a lost context cannot compile again.
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    };
  }, [scale]);

  return <canvas ref={canvas} className={clsx('forge', className)} aria-hidden="true" />;
}

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn('Forge shader did not compile; the glow is skipped.', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function link(gl: WebGLRenderingContext, vert: string, frag: string): WebGLProgram | null {
  const vs = compile(gl, gl.VERTEX_SHADER, vert);
  const fs = compile(gl, gl.FRAGMENT_SHADER, frag);
  if (!vs || !fs) return null;
  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Forge shader did not link; the glow is skipped.', gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  return program;
}
