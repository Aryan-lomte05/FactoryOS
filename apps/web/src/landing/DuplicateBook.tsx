/**
 * The duplicate book, in WebGL.
 *
 * A clothbound voucher pad lying on the desk. On top, the original: the
 * bench's cost as a clerk writes it. Under it a sheet of carbon, and under
 * that the pink copy, where the same voucher carries the working, written
 * through in carbon.
 *
 * The original and the carbon peel back together from the bottom corner. The
 * curl is done in the vertex shader: each sheet is a finely divided plane, and
 * every point between the corner and the fold line is wrapped round a
 * cylinder and laid back over the sheet. The two sheets share one axis on
 * concentric radii, so they bend as one stack and never pass through each
 * other; once folded back, the carbon's inked side lies face up, as it would.
 *
 * Three things drive the peel: scrolling through the hero (the main one),
 * dragging the corner (it springs back when let go, as paper does), and
 * hovering near it (the corner lifts a little, to say it can be lifted).
 */

import { useEffect, useRef, type ReactElement } from 'react';
import * as THREE from 'three';
import { fontsReady, paintCopy, paintOriginal, type SheetData } from './sheets';

const W = 3.9;
const H = 5.2;
const R = 0.34;
const FOLD = new THREE.Vector2(-0.42, 1).normalize();
const CORNER = new THREE.Vector2(W / 2, -H / 2);
/** Distance along the fold direction from the corner to the far corner, plus the roll itself. */
const REACH = new THREE.Vector2(-W, H).dot(FOLD) + Math.PI * R + 0.4;
const HOVER_LIFT = 0.075;
const HINT_PX = 170;
const GRAB_PX = 230;
const NARROW_PX = 900;

const vertex = /* glsl */ `
  uniform float uA;
  uniform float uR;
  uniform float uZ;
  uniform vec2 uC;
  uniform vec2 uN;
  varying vec2 vUv;
  varying vec3 vView;
  varying float vS;
  const float PI = 3.14159265;
  void main() {
    vec2 p = position.xy;
    float s = dot(p - uC, uN);
    float x = uA - s;
    vec3 pos = vec3(p, uZ);
    if (x > 0.0) {
      float th = x / uR;
      float s2;
      float z;
      if (th < PI) {
        s2 = uA - uR * sin(th);
        z = uR * (1.0 - cos(th));
      } else {
        s2 = uA + (x - PI * uR);
        z = 2.0 * uR;
      }
      pos.xy = p + uN * (s2 - s);
      pos.z = uZ + z;
    }
    vUv = uv;
    vS = s;
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    vView = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

const fragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uHasMap;
  uniform vec3 uFront;
  uniform vec3 uBack;
  uniform float uSheen;
  uniform float uGrain;
  uniform float uShadeOn;
  uniform float uShadeA;
  varying vec2 vUv;
  varying vec3 vView;
  varying float vS;
  void main() {
    vec3 n = normalize(cross(dFdx(vView), dFdy(vView)));
    vec3 l = normalize(vec3(-0.45, 0.6, 0.66));
    vec3 v = normalize(-vView);
    float diff = max(dot(n, l), 0.0);
    vec3 base = gl_FrontFacing
      ? mix(uFront, texture2D(uMap, vUv).rgb, uHasMap)
      : uBack;
    float fleck = fract(sin(dot(floor(vUv * vec2(900.0, 1200.0)), vec2(12.9898, 78.233))) * 43758.5453);
    base *= 1.0 - uGrain * fleck;
    float light = mix(0.58, 1.06, diff);
    float spec = pow(max(dot(n, normalize(l + v)), 0.0), 36.0) * uSheen;
    float shade = 1.0;
    if (uShadeOn > 0.5) {
      float d = uShadeA - vS;
      if (d > 0.0) shade = 1.0 - 0.34 * exp(-d / 0.5);
    }
    gl_FragColor = vec4(base * light * shade + spec, 1.0);
  }
`;

interface Sheet {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  readonly uniforms: Record<string, THREE.IUniform>;
}

/**
 * The output is not colour-converted (the paper textures are painted in sRGB
 * and must reach the screen as painted), so flat colours are passed raw too.
 */
function raw(hex: string): THREE.Color {
  return new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace);
}

function makeSheet(opts: {
  w: number;
  h: number;
  z: number;
  radius: number;
  map?: THREE.Texture;
  front: string;
  back: string;
  sheen: number;
  grain?: number;
  shade?: boolean;
}): Sheet {
  const uniforms: Record<string, THREE.IUniform> = {
    uA: { value: -10 },
    uR: { value: opts.radius },
    uZ: { value: opts.z },
    uC: { value: CORNER.clone() },
    uN: { value: FOLD.clone() },
    uMap: { value: opts.map ?? null },
    uHasMap: { value: opts.map ? 1 : 0 },
    uFront: { value: raw(opts.front) },
    uBack: { value: raw(opts.back) },
    uSheen: { value: opts.sheen },
    uGrain: { value: opts.grain ?? 0 },
    uShadeOn: { value: opts.shade ? 1 : 0 },
    uShadeA: { value: -10 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    side: THREE.DoubleSide,
  });
  const geometry = new THREE.PlaneGeometry(opts.w, opts.h, 110, 146);
  return { mesh: new THREE.Mesh(geometry, material), uniforms };
}

function texture(canvas: HTMLCanvasElement, renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

/** A soft shadow for the pad to sit in, drawn once on a canvas. */
function shadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 640;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.filter = 'blur(34px)';
    ctx.fillStyle = 'rgba(40, 30, 18, 0.55)';
    ctx.fillRect(86, 86, 340, 468);
  }
  return new THREE.CanvasTexture(c);
}

export function DuplicateBook({
  data,
  progress,
}: {
  data: SheetData;
  /** Scroll-driven peel, 0 to 1, read every frame. */
  progress: () => number;
}): ReactElement {
  const host = useRef<HTMLDivElement>(null);
  const read = useRef(progress);
  read.current = progress;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let disposed = false;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      el.dataset.state = 'no-webgl';
      return;
    }
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    el.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('aria-hidden', 'true');

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let dirty = true;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 1, 60);
    scene.add(new THREE.AmbientLight(0xffffff, 0.9));
    const sun = new THREE.DirectionalLight(0xffffff, 0.55);
    sun.position.set(-3, 4, 8);
    scene.add(sun);

    const pad = new THREE.Group();
    scene.add(pad);

    // The cover, the block of copies beneath, and the shadow the pad casts.
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(W * 1.55, H * 1.45),
      new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }),
    );
    shadow.position.set(0.22, -0.3, -0.2);
    pad.add(shadow);

    const cover = new THREE.Mesh(
      new THREE.BoxGeometry(W + 0.34, H + 0.3, 0.07),
      new THREE.MeshLambertMaterial({ color: raw('#2b2a35') }),
    );
    cover.position.set(0.02, 0.06, -0.135);
    pad.add(cover);

    const block = new THREE.Mesh(
      new THREE.BoxGeometry(W - 0.01, H - 0.01, 0.09),
      new THREE.MeshLambertMaterial({ color: raw('#ddd3bd') }),
    );
    block.position.set(0, 0, -0.05);
    pad.add(block);

    const copy = makeSheet({ w: W, h: H, z: 0, radius: R, front: '#f2dfd6', back: '#eadbd2', sheen: 0, shade: true });
    const carbon = makeSheet({
      w: W - 0.05,
      h: H - 0.08,
      z: 0.004,
      radius: R + 0.004,
      front: '#2a2934',
      back: '#302c8c',
      sheen: 0.22,
      grain: 0.12,
    });
    const original = makeSheet({ w: W, h: H, z: 0.008, radius: R, front: '#fbf8f1', back: '#f1ebde', sheen: 0.04 });
    pad.add(copy.mesh, carbon.mesh, original.mesh);

    // Paint the forms once the faces they are printed in have loaded.
    void fontsReady().then(() => {
      if (disposed) return;
      original.uniforms.uMap!.value = texture(paintOriginal(data), renderer);
      original.uniforms.uHasMap!.value = 1;
      copy.uniforms.uMap!.value = texture(paintCopy(data), renderer);
      copy.uniforms.uHasMap!.value = 1;
      dirty = true;
    });

    /* ---- layout ---------------------------------------------------------- */

    let width = 1;
    let height = 1;
    const layout = (): void => {
      width = el.clientWidth || 1;
      height = el.clientHeight || 1;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      // Same breakpoint as the stylesheet: below it the pad gets its own band under the copy.
      const wide = window.innerWidth > NARROW_PX;
      // Wide: the pad lies to the right, cropped by the edge of the desk.
      // Narrow: it sits lower, centred, under the headline.
      camera.position.set(0, -7.2, wide ? 12.4 : 13.2);
      camera.lookAt(0, 0.2, 0);
      camera.updateProjectionMatrix();
      const span = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 12.4 * camera.aspect;
      pad.position.set(wide ? Math.min(span * 0.46, 3.6) : 0, wide ? 0.15 : -0.1, 0);
      pad.rotation.set(0, 0, wide ? 0.14 : 0.06);
      dirty = true;
    };
    const ro = new ResizeObserver(layout);
    ro.observe(el);
    layout();

    /* ---- the hand ---------------------------------------------------------- */

    let hover = 0;
    let drag = 0;
    let grab: { x: number; y: number; diag: number } | null = null;
    const cornerPx = (): THREE.Vector2 => {
      pad.updateMatrixWorld();
      const v = new THREE.Vector3(CORNER.x, CORNER.y, 0).applyMatrix4(pad.matrixWorld).project(camera);
      return new THREE.Vector2((v.x * 0.5 + 0.5) * width, (-v.y * 0.5 + 0.5) * height);
    };
    const local = (e: PointerEvent): THREE.Vector2 => {
      const r = el.getBoundingClientRect();
      return new THREE.Vector2(e.clientX - r.left, e.clientY - r.top);
    };
    const onMove = (e: PointerEvent): void => {
      const p = local(e);
      if (grab) {
        drag = Math.min(1, Math.hypot(p.x - grab.x, p.y - grab.y) / grab.diag);
        return;
      }
      const d = p.distanceTo(cornerPx());
      hover = d < HINT_PX ? HOVER_LIFT * (1 - d / HINT_PX) + 0.02 : 0;
      el.style.cursor = d < GRAB_PX ? 'grab' : '';
    };
    const onDown = (e: PointerEvent): void => {
      const p = local(e);
      const c = cornerPx();
      if (p.distanceTo(c) > GRAB_PX) return;
      const far = (() => {
        const v = new THREE.Vector3(-W / 2, H / 2, 0).applyMatrix4(pad.matrixWorld).project(camera);
        return new THREE.Vector2((v.x * 0.5 + 0.5) * width, (-v.y * 0.5 + 0.5) * height);
      })();
      grab = { x: p.x, y: p.y, diag: c.distanceTo(far) * 0.9 };
      el.setPointerCapture(e.pointerId);
      el.style.cursor = 'grabbing';
    };
    const onUp = (e: PointerEvent): void => {
      if (!grab) return;
      grab = null;
      drag = 0;
      el.style.cursor = 'grab';
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    };
    const onLeave = (): void => {
      if (!grab) hover = 0;
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('pointerleave', onLeave);

    /* ---- the loop ------------------------------------------------------------ */

    let current = reduced ? 0.16 : 0;
    let visible = true;
    let frame = 0;
    let last = performance.now();

    const apply = (p: number): void => {
      const a = p * REACH;
      original.uniforms.uA!.value = a;
      carbon.uniforms.uA!.value = a;
      copy.uniforms.uShadeA!.value = a;
    };

    const tick = (now: number): void => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!visible) return;
      const target = reduced ? 0.16 : Math.max(read.current(), drag, hover);
      // Paper has weight: it follows the hand quickly and settles softly.
      const k = 1 - Math.exp(-dt * (grab ? 14 : 7));
      const next = current + (target - current) * k;
      if (Math.abs(next - current) > 1e-5 || dirty) {
        current = Math.abs(target - next) < 1e-4 ? target : next;
        apply(current);
        renderer.render(scene, camera);
        dirty = false;
      }
    };
    frame = requestAnimationFrame(tick);

    const io = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
      if (visible) dirty = true;
    });
    io.observe(el);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      io.disconnect();
      ro.disconnect();
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      el.removeEventListener('pointerleave', onLeave);
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          const m = o.material as THREE.Material & { map?: THREE.Texture | null };
          m.map?.dispose();
          m.dispose();
        }
      });
      for (const s of [original, copy]) (s.uniforms.uMap?.value as THREE.Texture | null)?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [data]);

  return <div ref={host} className="book-canvas" />;
}
