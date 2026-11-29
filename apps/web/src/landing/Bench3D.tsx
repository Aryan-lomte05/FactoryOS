/**
 * The bench, in pieces.
 *
 * Sir's teak bench is the one object this whole project is built around, so
 * the landing page opens with it: exploded into the parts its bill of
 * materials lists, reassembling as you scroll while the cost sheet builds
 * beside it. By the time the bench is whole, the cost sheet reads 2,300.
 *
 * Written against three.js directly rather than a React renderer. The scene
 * is a dozen boxes; a reconciler on top of it would be more machinery than
 * the thing it manages, and this keeps the offline bundle smaller.
 *
 * Everything here is decoration. If WebGL is unavailable the component
 * renders nothing and the page reads exactly the same.
 */

import { useEffect, useRef, type ReactElement } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/** One part of the bench, with where it sits and where it flies out to. */
interface Part {
  readonly name: string;
  readonly size: [number, number, number];
  /** Position in the assembled bench. */
  readonly at: [number, number, number];
  /** Direction and distance it travels when exploded. */
  readonly out: [number, number, number];
  readonly material: 'teak' | 'steel' | 'polish';
}

/* The bench: a slatted seat on four legs, braced by rails. The parts map
 * onto the three BOM lines -- teak, glue and screws, polish. */
const PARTS: readonly Part[] = [
  // Seat slats (teak)
  ...[-0.62, -0.21, 0.21, 0.62].map(
    (z, i): Part => ({
      name: `Seat slat ${i + 1}`,
      size: [3.0, 0.12, 0.34],
      at: [0, 0.98, z],
      out: [0, 2.4 + i * 0.42, z * 2.1],
      material: 'teak',
    }),
  ),
  // Back slats (teak)
  ...[0, 1].map(
    (i): Part => ({
      name: `Back slat ${i + 1}`,
      size: [3.0, 0.3, 0.1],
      at: [0, 1.52 + i * 0.44, -0.86],
      out: [0, 2.9 + i * 0.5, -2.8 - i * 0.5],
      material: 'teak',
    }),
  ),
  // Legs (teak)
  ...([
    [-1.34, -0.72],
    [1.34, -0.72],
    [-1.34, 0.72],
    [1.34, 0.72],
  ] as const).map(
    ([x, z], i): Part => ({
      name: `Leg ${i + 1}`,
      size: [0.16, 0.92, 0.16],
      at: [x, 0.46, z],
      out: [x * 2.6, -1.3 - (i % 2) * 0.3, z * 2.6],
      material: 'teak',
    }),
  ),
  // Side rails (teak)
  ...([-0.72, 0.72] as const).map(
    (z, i): Part => ({
      name: `Rail ${i + 1}`,
      size: [2.72, 0.12, 0.12],
      at: [0, 0.74, z],
      out: [0, 0.2, z * 4.4],
      material: 'teak',
    }),
  ),
  // Screws (the glue-and-screws BOM line)
  ...([
    [-1.34, 0.9, -0.72],
    [1.34, 0.9, -0.72],
    [-1.34, 0.9, 0.72],
    [1.34, 0.9, 0.72],
  ] as const).map(
    ([x, y, z], i): Part => ({
      name: `Fastener ${i + 1}`,
      size: [0.08, 0.08, 0.08],
      at: [x, y, z],
      out: [x * 3.4, y + 1.9, z * 3.4],
      material: 'steel',
    }),
  ),
  // The polish coat: a thin shell just above the seat
  {
    name: 'Polish coat',
    size: [3.08, 0.02, 1.76],
    at: [0, 1.06, 0],
    out: [0, 4.4, 0],
    material: 'polish',
  },
];

const EASE = (t: number): number => 1 - Math.pow(1 - t, 3);

const EMBER_COUNT = 70;

/**
 * Teak grain, drawn once into a canvas: long warm streaks with darker
 * figure running through them. Cheap, offline, and it reads as wood rather
 * than as an orange box.
 */
function teakTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#8a5229';
    g.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < 90; i++) {
      const y = Math.random() * c.height;
      const dark = Math.random() < 0.55;
      g.strokeStyle = dark ? `rgba(58, 30, 12, ${0.12 + Math.random() * 0.22})` : `rgba(214, 150, 92, ${0.06 + Math.random() * 0.12})`;
      g.lineWidth = 0.6 + Math.random() * 2.2;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= c.width; x += 16) {
        g.lineTo(x, y + Math.sin(x / (40 + i) + i) * 2.4);
      }
      g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** A soft round sprite, for the embers and the glow pooled under the bench. */
function radialTexture(inner: string, outer: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, inner);
    grad.addColorStop(1, outer);
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function Bench3D({ progress }: { progress: () => number }): ReactElement {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = host.current;
    if (!mount) return;

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      // No WebGL. The page is complete without this, so leave silently.
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, mount.clientWidth / mount.clientHeight, 0.1, 100);
    camera.position.set(5.4, 3.4, 6.6);
    camera.lookAt(0, 1.1, 0);

    /* ---- light: a furnace from the right, cold fill from the left ------- */

    scene.add(new THREE.AmbientLight(0xffffff, 0.34));

    const key = new THREE.DirectionalLight(0xffb27a, 2.1);
    key.position.set(5, 7, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 24;
    scene.add(key);

    const fill = new THREE.DirectionalLight(0x6fa8dc, 0.5);
    fill.position.set(-6, 3, -4);
    scene.add(fill);

    const rim = new THREE.PointLight(0xe2763c, 14, 16, 2);
    rim.position.set(-2.4, 1.4, -3.2);
    scene.add(rim);

    /* ---- materials: teak, steel, lacquer -------------------------------- */

    const grain = teakTexture();
    const glowTex = radialTexture('rgba(226,118,60,0.55)', 'rgba(226,118,60,0)');
    const emberTex = radialTexture('rgba(255,214,170,1)', 'rgba(255,140,60,0)');

    const materials = {
      teak: new THREE.MeshStandardMaterial({ map: grain, color: 0xffffff, roughness: 0.62, metalness: 0.02 }),
      steel: new THREE.MeshStandardMaterial({ color: 0xc9ccd2, roughness: 0.28, metalness: 0.9 }),
      polish: new THREE.MeshPhysicalMaterial({
        color: 0xd9c08a,
        roughness: 0.12,
        metalness: 0.1,
        transparent: true,
        opacity: 0.4,
        clearcoat: 1,
      }),
    } as const;

    /* ---- the parts ------------------------------------------------------- */

    const group = new THREE.Group();
    scene.add(group);

    const meshes = PARTS.map((part) => {
      // Real timber has eased edges; a sharp box reads as a placeholder.
      const [w, h, d] = part.size;
      const geometry =
        part.material === 'polish'
          ? new THREE.BoxGeometry(w, h, d)
          : new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * 0.22);
      const mesh = new THREE.Mesh(geometry, materials[part.material]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      return { part, mesh, spin: Math.random() * Math.PI, rate: 0.5 + Math.random() };
    });

    /* ---- the floor: catches the shadow, nothing else --------------------- */

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.ShadowMaterial({ opacity: 0.42 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    /* ---- furnace light pooled on the floor, and sparks off it ----------- */

    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(6.5, 6.5),
      new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.005;
    scene.add(pool);

    const emberPositions = new Float32Array(EMBER_COUNT * 3);
    const emberSpeed = new Float32Array(EMBER_COUNT);
    for (let i = 0; i < EMBER_COUNT; i++) {
      emberPositions[i * 3] = (Math.random() - 0.5) * 7;
      emberPositions[i * 3 + 1] = Math.random() * 5;
      emberPositions[i * 3 + 2] = (Math.random() - 0.5) * 5;
      emberSpeed[i] = 0.25 + Math.random() * 0.55;
    }
    const emberGeometry = new THREE.BufferGeometry();
    emberGeometry.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
    const emberMaterial = new THREE.PointsMaterial({
      map: emberTex,
      size: 0.09,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const embers = new THREE.Points(emberGeometry, emberMaterial);
    scene.add(embers);

    /* ---- the loop -------------------------------------------------------- */

    let frame = 0;
    let smoothed = 0;
    let onScreen = true;
    let last = performance.now();

    const render = (): void => {
      frame = requestAnimationFrame(render);
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!onScreen) return;

      if (!reduced) {
        for (let i = 0; i < EMBER_COUNT; i++) {
          const y = i * 3 + 1;
          emberPositions[y] = (emberPositions[y] ?? 0) + dt * (emberSpeed[i] ?? 0.4);
          if ((emberPositions[y] ?? 0) > 5) emberPositions[y] = 0;
        }
        emberGeometry.attributes.position!.needsUpdate = true;
      }

      // Ease towards the scroll position rather than tracking it exactly, so
      // a flick of the wheel reads as weight rather than a jump.
      const target = Math.max(0, Math.min(1, progress()));
      smoothed += (target - smoothed) * (reduced ? 1 : 0.09);
      const t = EASE(smoothed);

      for (const { part, mesh, spin, rate } of meshes) {
        mesh.position.set(
          part.at[0] + (part.out[0] - part.at[0]) * (1 - t),
          part.at[1] + (part.out[1] - part.at[1]) * (1 - t),
          part.at[2] + (part.out[2] - part.at[2]) * (1 - t),
        );
        // Parts tumble while loose and settle square as they seat.
        const loose = 1 - t;
        mesh.rotation.set(spin * loose * rate, spin * loose * 1.6, spin * loose * 0.8);
        if (part.material === 'polish') {
          materials.polish.opacity = 0.4 * t;
        }
      }

      // The whole bench turns slowly, and settles facing the camera.
      group.rotation.y = (1 - t) * 0.5 + Math.sin(Date.now() / 7000) * 0.07;

      renderer.render(scene, camera);
    };

    render();

    /* ---- resize ----------------------------------------------------------- */

    const onResize = (): void => {
      if (!mount.clientWidth || !mount.clientHeight) return;
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    const observer = new ResizeObserver(onResize);
    observer.observe(mount);
    const visibility = new IntersectionObserver((entries) => {
      onScreen = entries.some((e) => e.isIntersecting);
    });
    visibility.observe(mount);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      visibility.disconnect();
      for (const { mesh } of meshes) mesh.geometry.dispose();
      for (const m of Object.values(materials)) m.dispose();
      floor.geometry.dispose();
      pool.geometry.dispose();
      (pool.material as THREE.Material).dispose();
      emberGeometry.dispose();
      emberMaterial.dispose();
      grain.dispose();
      glowTex.dispose();
      emberTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, [progress]);

  return <div ref={host} className="bench3d" aria-hidden="true" />;
}
