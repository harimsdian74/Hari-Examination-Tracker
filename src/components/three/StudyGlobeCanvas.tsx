import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export default function StudyGlobeCanvas({ accentHex = '#3B82F6' }: { accentHex?: string }) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const accentRef = useRef(accentHex);
  accentRef.current = accentHex;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = container.clientWidth || 320;
    const height = container.clientHeight || 260;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0.3, 6.5);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Warm key + cool hemisphere lighting
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.85);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.8);
    keyLight.position.set(5, 4, 5);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x14b8a6, 1.1);
    rimLight.position.set(-4, -2, -3);
    scene.add(rimLight);

    // Composite globe group (primary core, wireframe meridian shell, twin orbital rings, orbiting subject nodes)
    const globeGroup = new THREE.Group();
    scene.add(globeGroup);

    const coreGeo = new THREE.IcosahedronGeometry(1.32, isSoftwareGl ? 3 : 4);
    const coreMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#152242'),
      roughness: 0.52,
      metalness: 0.25,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    globeGroup.add(coreMesh);

    const latticeGeo = new THREE.SphereGeometry(1.36, 22, 16);
    const latticeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(accentRef.current),
      wireframe: true,
      roughness: 0.25,
      metalness: 0.65,
      transparent: true,
      opacity: 0.42,
    });
    const latticeMesh = new THREE.Mesh(latticeGeo, latticeMat);
    globeGroup.add(latticeMesh);

    // Equatorial & inclined brass/teal orbital rings
    const ringGeo1 = new THREE.TorusGeometry(1.88, 0.018, 12, 96);
    const ringMat1 = new THREE.MeshStandardMaterial({
      color: 0x14b8a6,
      metalness: 0.8,
      roughness: 0.22,
    });
    const ring1 = new THREE.Mesh(ringGeo1, ringMat1);
    ring1.rotation.x = Math.PI * 0.36;
    ring1.rotation.y = 0.2;
    globeGroup.add(ring1);

    const ringGeo2 = new THREE.TorusGeometry(2.14, 0.012, 10, 96);
    const ringMat2 = new THREE.MeshStandardMaterial({
      color: new THREE.Color(accentRef.current),
      metalness: 0.72,
      roughness: 0.28,
      transparent: true,
      opacity: 0.6,
    });
    const ring2 = new THREE.Mesh(ringGeo2, ringMat2);
    ring2.rotation.x = -Math.PI * 0.32;
    ring2.rotation.z = 0.45;
    globeGroup.add(ring2);

    // Six small satellite spheres representing the 6 Class 12 subjects
    const subjectColors = ['#EC4899', '#8B5CF6', '#F59E0B', '#3B82F6', '#10B981', '#06B6D4'];
    const nodeGeo = new THREE.SphereGeometry(0.085, 16, 16);
    const satMeshes: THREE.Mesh[] = [];
    subjectColors.forEach((hex, idx) => {
      const m = new THREE.Mesh(
        nodeGeo,
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(hex),
          roughness: 0.2,
          metalness: 0.55,
          emissive: new THREE.Color(hex),
          emissiveIntensity: 0.28,
        })
      );
      const angle = (idx / subjectColors.length) * Math.PI * 2;
      m.position.set(Math.cos(angle) * 1.88, Math.sin(angle) * 1.88, 0);
      ring1.add(m);
      satMeshes.push(m);
    });

    // Instanced star field
    const starCount = 120;
    const starGeo = new THREE.OctahedronGeometry(0.025, 0);
    const starMat = new THREE.MeshBasicMaterial({ color: 0xe8ecf8, transparent: true, opacity: 0.7 });
    const stars = new THREE.InstancedMesh(starGeo, starMat, starCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < starCount; i++) {
      const r = 3.2 + Math.random() * 4.5;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      dummy.position.set(r * Math.sin(phi) * Math.cos(theta), r * Math.sin(phi) * Math.sin(theta), r * Math.cos(phi));
      const sc = 0.6 + Math.random() * 1.1;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      stars.setMatrixAt(i, dummy.matrix);
    }
    stars.computeBoundingSphere();
    scene.add(stars);

    // Interactive tilt tracking
    let targetTiltX = 0.14;
    let targetTiltY = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
      targetTiltY = THREE.MathUtils.clamp(nx * 0.45, -0.5, 0.5);
      targetTiltX = THREE.MathUtils.clamp(0.14 + ny * 0.3, -0.35, 0.55);
    };
    container.addEventListener('pointermove', onPointerMove);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 320;
      const h = container.clientHeight || 260;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let disposed = false;
    let frameId = 0;
    let lastTime = performance.now();

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 90);
        }
      };
      frameId = window.setTimeout(poll, 6);
    };

    const tick = () => {
      if (disposed) return;
      if (document.hidden) {
        frameId = window.setTimeout(tick, 300);
        return;
      }
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      globeGroup.rotation.y += dt * 0.28;
      globeGroup.rotation.x = THREE.MathUtils.damp(globeGroup.rotation.x, targetTiltX, 4, dt);
      latticeMesh.rotation.y -= dt * 0.1;
      ring1.rotation.z += dt * 0.22;
      ring2.rotation.z -= dt * 0.16;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetTiltY * 0.6, 3.5, dt);
      camera.lookAt(0, 0, 0);

      latticeMat.color.set(accentRef.current);
      ringMat2.color.set(accentRef.current);

      renderer.render(scene, camera);
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    renderer.render(scene, camera);
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      container.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      coreGeo.dispose();
      coreMat.dispose();
      latticeGeo.dispose();
      latticeMat.dispose();
      ringGeo1.dispose();
      ringMat1.dispose();
      ringGeo2.dispose();
      ringMat2.dispose();
      nodeGeo.dispose();
      satMeshes.forEach((m) => (m.material as THREE.Material).dispose());
      starGeo.dispose();
      starMat.dispose();
      scene.environment?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={mountRef} className="w-full h-full min-h-[220px]" data-testid="home-3d-globe" aria-hidden="true" />;
}
