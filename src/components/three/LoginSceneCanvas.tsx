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

function createBookGroup(coverColor: string): THREE.Group {
  const group = new THREE.Group();
  const coverMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(coverColor),
    roughness: 0.45,
    metalness: 0.2,
  });
  const pageMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.85,
    metalness: 0.05,
  });
  const frontCover = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.06, 1.24), coverMat);
  frontCover.position.y = 0.14;
  const backCover = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.06, 1.24), coverMat);
  backCover.position.y = -0.14;
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 1.24), coverMat);
  spine.position.x = -0.44;
  const pages = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.22, 1.16), pageMat);
  pages.position.x = 0.02;

  group.add(frontCover, backCover, spine, pages);
  return group;
}

export default function LoginSceneCanvas() {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = container.clientWidth || 400;
    const height = container.clientHeight || 400;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0.3, 6.2);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    scene.add(new THREE.HemisphereLight(0x93c5fd, 0x0b1020, 0.9));
    const key = new THREE.DirectionalLight(0xfff1dc, 1.8);
    key.position.set(4, 5, 5);
    scene.add(key);

    // Floating books
    const book1 = createBookGroup('#3B82F6');
    book1.position.set(-1.3, 0.65, 0);
    book1.rotation.set(0.32, 0.45, -0.22);
    const book2 = createBookGroup('#14B8A6');
    book2.position.set(1.25, -0.85, -0.4);
    book2.rotation.set(-0.24, -0.6, 0.18);
    const book3 = createBookGroup('#8B5CF6');
    book3.position.set(-0.6, -1.15, -0.6);
    book3.rotation.set(0.18, 0.9, 0.12);
    scene.add(book1, book2, book3);

    // Floating atom assembly
    const atomGroup = new THREE.Group();
    atomGroup.position.set(0.95, 0.85, -0.2);
    const nucleus = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 24, 24),
      new THREE.MeshStandardMaterial({ color: 0x3b82f6, metalness: 0.6, roughness: 0.25 })
    );
    atomGroup.add(nucleus);

    const orbitMat = new THREE.MeshStandardMaterial({ color: 0x5eead4, metalness: 0.8, roughness: 0.2 });
    const orbitGeo = new THREE.TorusGeometry(0.85, 0.018, 12, 64);
    const o1 = new THREE.Mesh(orbitGeo, orbitMat);
    const o2 = new THREE.Mesh(orbitGeo, orbitMat);
    const o3 = new THREE.Mesh(orbitGeo, orbitMat);
    o1.rotation.x = Math.PI / 3;
    o2.rotation.set(Math.PI / 3, Math.PI / 3, 0);
    o3.rotation.set(-Math.PI / 3, Math.PI / 4, 0);
    atomGroup.add(o1, o2, o3);
    scene.add(atomGroup);

    const onResize = () => {
      const w = container.clientWidth || 400;
      const h = container.clientHeight || 400;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let disposed = false;
    let frameId = 0;
    const startTime = performance.now();

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync && gl.getSyncParameter ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (st === gl.UNSIGNALED) frameId = window.setTimeout(poll, 6);
        else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 100);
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
      const t = (performance.now() - startTime) / 1000;
      book1.position.y = 0.65 + Math.sin(t * 0.9) * 0.14;
      book1.rotation.y = 0.45 + Math.sin(t * 0.4) * 0.18;
      book2.position.y = -0.85 + Math.cos(t * 0.8) * 0.12;
      book3.position.y = -1.15 + Math.sin(t * 1.1 + 1.2) * 0.1;
      atomGroup.rotation.y = t * 0.45;
      atomGroup.rotation.x = Math.sin(t * 0.5) * 0.25;
      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    renderer.render(scene, camera);
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material.dispose();
        }
      });
      scene.environment?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    };
  }, []);

  return <div ref={mountRef} className="w-full h-full" aria-hidden="true" data-testid="login-3d-scene" />;
}
