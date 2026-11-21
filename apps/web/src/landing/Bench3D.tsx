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

    const materials = {
      teak: new THREE.MeshStandardMaterial({ color: 0x9a5f33, roughness: 0.72, metalness: 0.04 }),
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
      const geometry = new THREE.BoxGeometry(...part.size);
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

    /* ---- the loop -------------------------------------------------------- */

    let frame = 0;
    let smoothed = 0;

    const render = (): void => {
      frame = requestAnimationFrame(render);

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

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      for (const { mesh } of meshes) mesh.geometry.dispose();
      for (const m of Object.values(materials)) m.dispose();
      floor.geometry.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, [progress]);

  return <div ref={host} className="bench3d" aria-hidden="true" />;
}
