import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import * as THREE from 'three';

gsap.registerPlugin(ScrollTrigger);

const EARTH_RADIUS = 1.85;
const TWO_PI = Math.PI * 2;
const MIN_CRUST_SLIVER_RAD = 0.11; // keeps thin crust rim visible at p = 0

interface DeviceTier {
  isSoftwareGl: boolean;
  isWeakDevice: boolean;
  isPhone: boolean;
  segments: number;
  starCount: number;
  dpr: number;
  useBloom: boolean;
}

function detectDeviceTier(): DeviceTier {
  if (typeof window === 'undefined') {
    return {
      isSoftwareGl: false,
      isWeakDevice: false,
      isPhone: false,
      segments: 128,
      starCount: 2800,
      dpr: 1.5,
      useBloom: true,
    };
  }

  let isSoftwareGl = false;
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) {
      isSoftwareGl = true;
    } else {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const rendererName = String(gl.getParameter(param) || '');
      isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererName);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    isSoftwareGl = true;
  }

  const isPhone = window.matchMedia('(max-width: 767px)').matches;
  const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 8;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const isWeakDevice = isSoftwareGl || cores <= 4 || memory <= 4;

  const maxDpr = isSoftwareGl ? 1 : isPhone ? 1.5 : 2;
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);

  return {
    isSoftwareGl,
    isWeakDevice,
    isPhone,
    segments: isWeakDevice ? 64 : 128,
    starCount: isWeakDevice ? 1100 : 2800,
    dpr,
    useBloom: !isWeakDevice,
  };
}

interface EarthTextures {
  day: THREE.Texture;
  normal: THREE.Texture;
  specular: THREE.Texture;
  night: THREE.Texture;
  clouds: THREE.Texture;
}

// ---------- Nebula background wave shader ----------
const NEBULA_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.999, 1.0);
  }
`;

const NEBULA_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uScroll;
  uniform float uVelocity;
  uniform vec3 uAccent;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.05;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vUv;
    // Jelly scroll wave distortion
    float wave = sin(uv.x * 6.28318 + uTime * 1.4) * uVelocity * 0.032;
    uv.y += wave;
    uv.x += sin(uv.y * 5.0 - uTime * 0.9) * uVelocity * 0.018;

    vec2 centered = uv - 0.5;
    vec2 p = centered * vec2(2.6, 1.8) + vec2(uTime * 0.015, uScroll * 1.35);

    float n1 = fbm(p);
    float n2 = fbm(p * 1.7 - vec2(uTime * 0.02, -uScroll * 0.8));
    float swirl = smoothstep(0.32, 0.88, n1 * 0.65 + n2 * 0.45);

    // Deep cosmic space base
    vec3 deepSpace = vec3(0.02, 0.032, 0.075);
    vec3 cobalt = vec3(0.055, 0.14, 0.34);
    vec3 indigo = vec3(0.16, 0.09, 0.36);
    vec3 accentGlow = uAccent * 0.42;

    // Two drifting nebula blooms
    float lobeA = exp(-dot(centered - vec2(-0.28, 0.22 - uScroll * 0.25), centered - vec2(-0.28, 0.22 - uScroll * 0.25)) * 4.5);
    float lobeB = exp(-dot(centered - vec2(0.32, -0.18 + uScroll * 0.18), centered - vec2(0.32, -0.18 + uScroll * 0.18)) * 4.0);

    vec3 col = deepSpace;
    col = mix(col, cobalt, swirl * (0.45 + 0.55 * lobeA));
    col += indigo * swirl * lobeB * 0.62;
    col += accentGlow * swirl * (0.14 + 0.26 * (lobeA + lobeB) * 0.5);

    // Faint horizon atmospheric lift in the finale
    float finaleGlow = smoothstep(0.68, 0.98, uScroll) * smoothstep(0.85, 0.0, length(centered - vec2(0.0, -0.22)));
    col += vec3(0.05, 0.19, 0.42) * finaleGlow * 0.45;

    // Soft vignette for crisp readability
    float vig = smoothstep(1.15, 0.25, length(centered));
    col *= mix(0.62, 1.0, vig);

    gl_FragColor = vec4(col, 1.0);
  }
`;

// ---------- Earth surface cutaway shader ----------
const EARTH_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vLocalPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vLocalPos = position;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const EARTH_FRAG = /* glsl */ `
  uniform sampler2D uDayMap;
  uniform sampler2D uNormalMap;
  uniform sampler2D uSpecularMap;
  uniform sampler2D uNightMap;
  uniform vec3 uSunDir;
  uniform float uCutAngle;
  uniform float uIsComplete;
  uniform float uCelebrate;

  varying vec2 vUv;
  varying vec3 vLocalPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  const float TWO_PI = 6.28318530718;

  void main() {
    float lonAngle = mod(atan(vLocalPos.z, vLocalPos.x) + TWO_PI, TWO_PI);

    if (uIsComplete < 0.5 && lonAngle > uCutAngle) {
      discard;
    }

    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);

    // Subtle tangent-space normal perturbation derived from normal map
    vec3 nTex = texture2D(uNormalMap, vUv).xyz * 2.0 - 1.0;
    vec3 upRef = abs(N.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 T = normalize(cross(upRef, N));
    vec3 B = cross(N, T);
    vec3 bumpedN = normalize(N + (T * nTex.x + B * nTex.y) * 0.45);

    vec3 dayCol = texture2D(uDayMap, vUv).rgb;
    vec3 nightCol = texture2D(uNightMap, vUv).rgb;
    float specMask = texture2D(uSpecularMap, vUv).r;

    float ndl = dot(bumpedN, L);
    float diffuse = smoothstep(-0.18, 0.9, ndl);
    float twilight = smoothstep(-0.22, 0.14, ndl) * (1.0 - smoothstep(0.08, 0.35, ndl));

    // Specular ocean glint
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(bumpedN, H), 0.0), 42.0) * specMask * smoothstep(-0.05, 0.25, ndl);

    // Dark-side golden city lights
    float nightFactor = smoothstep(0.16, -0.26, ndl);

    // Subtle blue atmospheric limb scatter
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    vec3 rimCol = vec3(0.28, 0.66, 1.0) * fresnel * (0.45 + 0.55 * diffuse);

    vec3 col = dayCol * (0.14 + diffuse * 1.06);
    col += vec3(0.95, 0.42, 0.18) * twilight * 0.12;
    col += vec3(0.85, 0.94, 1.0) * spec * 0.9;
    col += nightCol * nightFactor * 1.65;
    col += rimCol * 0.72;

    // Crisp illuminated cutaway rim when incomplete
    if (uIsComplete < 0.5) {
      float edgeDist = min(lonAngle, abs(uCutAngle - lonAngle));
      float cutGlow = 1.0 - smoothstep(0.0, 0.045, edgeDist);
      col = mix(col, vec3(0.98, 0.85, 0.55), cutGlow * 0.65);
    }

    // 100% completion celebration sheen
    if (uCelebrate > 0.01) {
      col += vec3(0.22, 0.88, 0.82) * fresnel * uCelebrate * 0.75;
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

// ---------- Cloud layer cutaway shader ----------
const CLOUD_FRAG = /* glsl */ `
  uniform sampler2D uCloudMap;
  uniform vec3 uSunDir;
  uniform float uCutAngle;
  uniform float uIsComplete;

  varying vec2 vUv;
  varying vec3 vLocalPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  const float TWO_PI = 6.28318530718;

  void main() {
    float lonAngle = mod(atan(vLocalPos.z, vLocalPos.x) + TWO_PI, TWO_PI);
    if (uIsComplete < 0.5 && lonAngle > uCutAngle) {
      discard;
    }

    vec4 cTex = texture2D(uCloudMap, vUv);
    if (cTex.a < 0.04) discard;

    vec3 N = normalize(vWorldNormal);
    vec3 L = normalize(uSunDir);
    float diffuse = smoothstep(-0.22, 0.85, dot(N, L));
    vec3 col = cTex.rgb * (0.18 + diffuse * 0.95);

    gl_FragColor = vec4(col, cTex.a * 0.72);
  }
`;

// ---------- Flat cutaway cross-section shader (4 geological layers) ----------
const CUTFACE_VERT = /* glsl */ `
  varying vec2 vPos;
  void main() {
    vPos = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CUTFACE_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vPos;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    float r = length(vPos) / ${EARTH_RADIUS.toFixed(2)};
    float angle = atan(vPos.y, vPos.x);
    float magma = noise(vec2(r * 9.0, angle * 5.0 + uTime * 0.18)) * 0.55
                + noise(vec2(r * 20.0 - uTime * 0.25, angle * 9.0)) * 0.45;

    // 4 sharp, distinct geological layers
    vec3 innerCore = mix(vec3(1.0, 0.95, 0.76), vec3(1.0, 0.78, 0.28), smoothstep(0.0, 0.25, r));
    vec3 outerCore = mix(vec3(1.0, 0.64, 0.08), vec3(0.92, 0.34, 0.05), smoothstep(0.25, 0.55, r)) * (0.88 + magma * 0.28);
    vec3 mantle = mix(vec3(0.76, 0.19, 0.04), vec3(0.42, 0.09, 0.04), smoothstep(0.55, 0.935, r)) * (0.86 + magma * 0.26);
    vec3 crust = mix(vec3(0.52, 0.41, 0.31), vec3(0.26, 0.31, 0.38), smoothstep(0.94, 1.0, r));

    vec3 col = innerCore;
    col = mix(col, outerCore, smoothstep(0.245, 0.265, r));
    col = mix(col, mantle, smoothstep(0.545, 0.568, r));
    col = mix(col, crust, smoothstep(0.932, 0.952, r));

    // Crisp hairline separators between layers so every layer reads cleanly
    float ring1 = 1.0 - smoothstep(0.0, 0.012, abs(r - 0.255));
    float ring2 = 1.0 - smoothstep(0.0, 0.012, abs(r - 0.556));
    float ring3 = 1.0 - smoothstep(0.0, 0.012, abs(r - 0.942));
    col += vec3(1.0, 0.9, 0.55) * ring1 * 0.45;
    col += vec3(1.0, 0.62, 0.25) * ring2 * 0.3;
    col += vec3(0.95, 0.85, 0.72) * ring3 * 0.25;

    // Gentle core glow boost for bloom
    float corePulse = 1.0 + sin(uTime * 2.2) * 0.08;
    if (r < 0.255) col *= 1.32 * corePulse;

    gl_FragColor = vec4(col, 1.0);
  }
`;

// ---------- Atmosphere Fresnel glow shader ----------
const ATMO_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ATMO_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  void main() {
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndv = dot(normalize(vNormal), V);
    float rim = pow(clamp(0.56 - ndv, 0.0, 1.0), 4.2);
    float fade = smoothstep(-0.08, 0.35, -ndv);
    gl_FragColor = vec4(uColor, rim * (0.45 + 0.55 * fade) * uIntensity);
  }
`;

// ---------- Shared cutaway shell shader (for Mantle & Outer Core shells) ----------
const SHELL_VERT = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vWorldNormal;
  void main() {
    vLocalPos = position;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SHELL_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uEmissive;
  uniform float uCutAngle;
  varying vec3 vLocalPos;
  varying vec3 vWorldNormal;

  const float TWO_PI = 6.28318530718;

  void main() {
    float lonAngle = mod(atan(vLocalPos.z, vLocalPos.x) + TWO_PI, TWO_PI);
    if (lonAngle > uCutAngle) discard;
    vec3 N = normalize(vWorldNormal);
    float light = 0.42 + 0.58 * max(dot(N, normalize(vec3(1.0, 0.6, 0.8))), 0.0);
    gl_FragColor = vec4(uColor * light + uEmissive, 1.0);
  }
`;

interface SharedMotionState {
  scrollProgress: number;
  velocity: number;
  targetProgress: number;
  animatedProgress: number;
  finaleEntered: boolean;
  userYawOffset: number;
}

function NebulaBackdrop({
  motionRef,
  accentHex,
}: {
  motionRef: React.MutableRefObject<SharedMotionState>;
  accentHex: string;
}) {
  const matRef = useRef<THREE.ShaderMaterial | null>(null);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uScroll: { value: 0 },
      uVelocity: { value: 0 },
      uAccent: { value: new THREE.Color(accentHex) },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useEffect(() => {
    if (matRef.current) {
      matRef.current.uniforms.uAccent.value.set(accentHex);
    }
  }, [accentHex]);

  useFrame((_, delta) => {
    if (!matRef.current || document.hidden) return;
    const dt = Math.min(delta, 0.05);
    matRef.current.uniforms.uTime.value += dt;
    matRef.current.uniforms.uScroll.value = THREE.MathUtils.damp(
      matRef.current.uniforms.uScroll.value,
      motionRef.current.scrollProgress,
      5,
      dt
    );
    matRef.current.uniforms.uVelocity.value = THREE.MathUtils.damp(
      matRef.current.uniforms.uVelocity.value,
      motionRef.current.velocity,
      6,
      dt
    );
  });

  return (
    <mesh frustumCulled={false} renderOrder={-10} position={[0, 0, -25]}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        ref={matRef}
        vertexShader={NEBULA_VERT}
        fragmentShader={NEBULA_FRAG}
        uniforms={uniforms}
        depthWrite={false}
        depthTest={false}
      />
    </mesh>
  );
}

function Starfield({
  count,
  motionRef,
}: {
  count: number;
  motionRef: React.MutableRefObject<SharedMotionState>;
}) {
  const pointsRef = useRef<THREE.Points | null>(null);

  const { geometry, material, spriteTex } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const cWhite = new THREE.Color('#f0f6ff');
    const cBlue = new THREE.Color('#8ec5ff');
    const cGold = new THREE.Color('#ffe1a8');
    const tmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      // Spread deep along Z corridor so camera travel glides past stars
      const r = 6 + Math.pow(Math.random(), 0.72) * 52;
      const theta = Math.random() * TWO_PI;
      const spreadY = (Math.random() - 0.5) * 42;
      positions[i * 3] = Math.cos(theta) * r;
      positions[i * 3 + 1] = spreadY;
      positions[i * 3 + 2] = -Math.random() * 44 + 12;

      const pick = Math.random();
      tmp.copy(pick < 0.62 ? cWhite : pick < 0.88 ? cBlue : cGold);
      const dim = 0.55 + Math.random() * 0.45;
      colors[i * 3] = tmp.r * dim;
      colors[i * 3 + 1] = tmp.g * dim;
      colors[i * 3 + 2] = tmp.b * dim;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.28, 'rgba(235,244,255,0.85)');
      grad.addColorStop(0.65, 'rgba(180,210,255,0.22)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    }
    const tex = new THREE.CanvasTexture(canvas);

    const mat = new THREE.PointsMaterial({
      size: 0.24,
      map: tex,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      sizeAttenuation: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    return { geometry: geo, material: mat, spriteTex: tex };
  }, [count]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
      spriteTex.dispose();
    };
  }, [geometry, material, spriteTex]);

  useFrame((_, delta) => {
    if (!pointsRef.current || document.hidden) return;
    const dt = Math.min(delta, 0.05);
    pointsRef.current.rotation.y += dt * 0.008;
    // Camera moves forward subtly with scroll progress
    pointsRef.current.position.z = motionRef.current.scrollProgress * 22;
    pointsRef.current.position.y = motionRef.current.velocity * -0.45;
  });

  return <points ref={pointsRef} geometry={geometry} material={material} />;
}

function OrbitRingWithSatellite({
  radius,
  tiltX,
  tiltZ,
  speed,
  color,
  phase = 0,
}: {
  radius: number;
  tiltX: number;
  tiltZ: number;
  speed: number;
  color: string;
  phase?: number;
}) {
  const satRef = useRef<THREE.Group | null>(null);

  useFrame((state) => {
    if (!satRef.current || document.hidden) return;
    const a = state.clock.getElapsedTime() * speed + phase;
    satRef.current.position.set(Math.cos(a) * radius, 0, Math.sin(a) * radius);
    satRef.current.rotation.y = -a;
  });

  return (
    <group rotation={[tiltX, 0, tiltZ]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[radius, 0.008, 8, 96]} />
        <meshBasicMaterial color={color} transparent opacity={0.44} depthWrite={false} />
      </mesh>
      <group ref={satRef}>
        <mesh>
          <boxGeometry args={[0.075, 0.055, 0.055]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.85} roughness={0.22} />
        </mesh>
        <mesh position={[0, 0, 0.095]}>
          <boxGeometry args={[0.04, 0.008, 0.11]} />
          <meshStandardMaterial color="#38bdf8" emissive="#0ea5e9" emissiveIntensity={0.6} metalness={0.4} roughness={0.25} />
        </mesh>
        <mesh position={[0, 0, -0.095]}>
          <boxGeometry args={[0.04, 0.008, 0.11]} />
          <meshStandardMaterial color="#38bdf8" emissive="#0ea5e9" emissiveIntensity={0.6} metalness={0.4} roughness={0.25} />
        </mesh>
        <mesh position={[0.045, 0.025, 0]}>
          <sphereGeometry args={[0.018, 8, 8]} />
          <meshBasicMaterial color="#fef08a" />
        </mesh>
      </group>
    </group>
  );
}

function CutawayEarth({
  textures,
  tier,
  motionRef,
  targetProgress,
}: {
  textures: EarthTextures;
  tier: DeviceTier;
  motionRef: React.MutableRefObject<SharedMotionState>;
  targetProgress: number;
}) {
  const rootRef = useRef<THREE.Group | null>(null);
  const spinGroupRef = useRef<THREE.Group | null>(null);
  const cloudMeshRef = useRef<THREE.Mesh | null>(null);
  const innerCoreRef = useRef<THREE.Mesh | null>(null);
  const cutPlaneBRef = useRef<THREE.Mesh | null>(null);
  const celebrationRef = useRef<THREE.Mesh | null>(null);

  const earthMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const cloudMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const mantleMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const outerCoreMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const cutFaceMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const atmoMatRef = useRef<THREE.ShaderMaterial | null>(null);

  const [showLabels, setShowLabels] = useState(false);
  const [isCompleteView, setIsCompleteView] = useState(false);
  const [isZeroView, setIsZeroView] = useState(true);
  const labelVisRef = useRef(false);
  const completeViewRef = useRef(false);
  const zeroViewRef = useRef(true);

  const sunDir = useMemo(() => new THREE.Vector3(1.15, 0.48, 0.95).normalize(), []);

  // Flat semicircle cut-face geometry spanning +X (angle 0 in local space)
  const semicircleGeo = useMemo(() => {
    return new THREE.CircleGeometry(EARTH_RADIUS * 0.996, tier.segments / 2, -Math.PI / 2, Math.PI);
  }, [tier.segments]);

  // Full circular cross-section disc displayed cleanly when p = 0 (thin crust edge + 4 layers fully visible!)
  const fullDiscGeo = useMemo(() => {
    return new THREE.CircleGeometry(EARTH_RADIUS * 0.995, tier.segments);
  }, [tier.segments]);

  useEffect(() => {
    return () => {
      semicircleGeo.dispose();
      fullDiscGeo.dispose();
    };
  }, [semicircleGeo, fullDiscGeo]);

  // Animate progress reveal when targetProgress changes (after Finale has been entered)
  useEffect(() => {
    motionRef.current.targetProgress = THREE.MathUtils.clamp(targetProgress, 0, 1);
    if (motionRef.current.finaleEntered) {
      gsap.to(motionRef.current, {
        animatedProgress: motionRef.current.targetProgress,
        duration: 1.15,
        ease: 'power3.out',
        overwrite: 'auto',
      });
    }
  }, [targetProgress, motionRef]);

  const earthUniforms = useMemo(
    () => ({
      uDayMap: { value: textures.day },
      uNormalMap: { value: textures.normal },
      uSpecularMap: { value: textures.specular },
      uNightMap: { value: textures.night },
      uSunDir: { value: sunDir },
      uCutAngle: { value: MIN_CRUST_SLIVER_RAD },
      uIsComplete: { value: 0 },
      uCelebrate: { value: 0 },
    }),
    [textures, sunDir]
  );

  const cloudUniforms = useMemo(
    () => ({
      uCloudMap: { value: textures.clouds },
      uSunDir: { value: sunDir },
      uCutAngle: { value: MIN_CRUST_SLIVER_RAD },
      uIsComplete: { value: 0 },
    }),
    [textures, sunDir]
  );

  const mantleUniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color('#c2410c') },
      uEmissive: { value: new THREE.Color('#431407') },
      uCutAngle: { value: MIN_CRUST_SLIVER_RAD },
    }),
    []
  );

  const outerCoreUniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color('#f59e0b') },
      uEmissive: { value: new THREE.Color('#78350f') },
      uCutAngle: { value: MIN_CRUST_SLIVER_RAD },
    }),
    []
  );

  const cutFaceUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
    }),
    []
  );

  const atmoUniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color('#5bb4ff') },
      uIntensity: { value: 0.72 },
    }),
    []
  );

  useFrame((state, delta) => {
    if (document.hidden || !rootRef.current || !spinGroupRef.current) return;
    const dt = Math.min(delta, 0.05);
    const scrollP = motionRef.current.scrollProgress;

    // Trigger animated reveal from 0 -> targetProgress when Finale enters view
    const inFinale = scrollP >= 0.72;
    if (inFinale && !motionRef.current.finaleEntered) {
      motionRef.current.finaleEntered = true;
      motionRef.current.animatedProgress = 0;
      gsap.to(motionRef.current, {
        animatedProgress: motionRef.current.targetProgress,
        duration: 1.45,
        ease: 'power3.out',
        overwrite: 'auto',
      });
    }

    // Smoothly rise, scale up, and turn into view during the Finale
    // Parked completely below Hero & middle sections so NO globe appears in Hero!
    const riseT = THREE.MathUtils.smoothstep(scrollP, 0.68, 0.94);
    const targetY = THREE.MathUtils.lerp(-9.5, tier.isPhone ? 1.12 : -0.14, riseT);
    const targetZ = THREE.MathUtils.lerp(-7.5, tier.isPhone ? -0.9 : -0.45, riseT);
    const targetScale = THREE.MathUtils.lerp(0.24, tier.isPhone ? 0.5 : 0.78, riseT);

    rootRef.current.position.y = THREE.MathUtils.damp(rootRef.current.position.y, targetY, 4.5, dt);
    rootRef.current.position.z = THREE.MathUtils.damp(rootRef.current.position.z, targetZ, 4.5, dt);
    const nextScale = THREE.MathUtils.damp(rootRef.current.scale.x, targetScale, 4.5, dt);
    rootRef.current.scale.setScalar(nextScale);
    rootRef.current.visible = riseT > 0.02;

    const p = THREE.MathUtils.clamp(motionRef.current.animatedProgress, 0, 1);
    const isComplete = p >= 0.996;
    const isZero = p < 0.025;
    const cutAngle = isComplete ? TWO_PI : Math.max(p * TWO_PI, MIN_CRUST_SLIVER_RAD);

    // Frame Earth beautifully based on progress:
    // p = 0: full 4-layer cross-section faces camera cleanly with thin crust edge on side
    // 0 < p < 1: aim the open cutaway wedge straight toward the +Z camera with a slight 3/4 angle so
    //            BOTH the textured Earth surface AND the 4-layer interior cross-section read clearly!
    // p = 1: continuous majestic planet spin
    const baseTilt = THREE.MathUtils.lerp(-0.9, isZero ? 0.08 : 0.22, riseT);
    const autoYaw = state.clock.getElapsedTime() * 0.15;
    const openMid = (cutAngle + TWO_PI) * 0.5;
    // Slight 0.55 rad offset lets 50% show half lush Earth on the left + half crisp cutaway on the right
    const wedgeFacingYaw = openMid - Math.PI * 0.5 - (p < 0.65 ? 0.58 : 0.0);
    const spinTarget = isComplete
      ? autoYaw + motionRef.current.userYawOffset
      : isZero
        ? Math.sin(state.clock.getElapsedTime() * 0.22) * 0.08 + motionRef.current.userYawOffset
        : wedgeFacingYaw + Math.sin(state.clock.getElapsedTime() * 0.22) * 0.1 + motionRef.current.userYawOffset;
    spinGroupRef.current.rotation.y = THREE.MathUtils.damp(spinGroupRef.current.rotation.y, spinTarget, 4.2, dt);
    spinGroupRef.current.rotation.x = THREE.MathUtils.damp(spinGroupRef.current.rotation.x, baseTilt, 4.2, dt);

    if (cloudMeshRef.current) {
      cloudMeshRef.current.rotation.y += dt * 0.026;
    }

    if (innerCoreRef.current) {
      const pulse = 1 + Math.sin(state.clock.getElapsedTime() * 2.4) * 0.04;
      innerCoreRef.current.scale.setScalar(pulse);
    }

    if (cutPlaneBRef.current) {
      cutPlaneBRef.current.rotation.y = -cutAngle;
    }

    if (earthMatRef.current) {
      earthMatRef.current.uniforms.uCutAngle.value = cutAngle;
      earthMatRef.current.uniforms.uIsComplete.value = isComplete ? 1 : 0;
      earthMatRef.current.uniforms.uCelebrate.value = THREE.MathUtils.damp(
        earthMatRef.current.uniforms.uCelebrate.value,
        isComplete ? 1 : 0,
        3.5,
        dt
      );
    }
    if (cloudMatRef.current) {
      cloudMatRef.current.uniforms.uCutAngle.value = cutAngle;
      cloudMatRef.current.uniforms.uIsComplete.value = isComplete ? 1 : 0;
    }
    if (mantleMatRef.current) {
      mantleMatRef.current.uniforms.uCutAngle.value = cutAngle;
    }
    if (outerCoreMatRef.current) {
      outerCoreMatRef.current.uniforms.uCutAngle.value = cutAngle;
    }
    if (cutFaceMatRef.current) {
      cutFaceMatRef.current.uniforms.uTime.value = state.clock.getElapsedTime();
    }
    if (atmoMatRef.current) {
      atmoMatRef.current.uniforms.uIntensity.value = isComplete ? 1.15 : 0.65;
      atmoMatRef.current.uniforms.uColor.value.set(isComplete ? '#38e8d8' : '#5bb4ff');
    }
    if (celebrationRef.current) {
      celebrationRef.current.visible = isComplete && riseT > 0.3;
      celebrationRef.current.rotation.z += dt * 0.35;
      const haloScale = 1 + Math.sin(state.clock.getElapsedTime() * 2.0) * 0.035;
      celebrationRef.current.scale.setScalar(haloScale);
    }

    const nextShowLabels = riseT > 0.72 && !isComplete;
    if (nextShowLabels !== labelVisRef.current) {
      labelVisRef.current = nextShowLabels;
      setShowLabels(nextShowLabels);
    }
    if (isComplete !== completeViewRef.current) {
      completeViewRef.current = isComplete;
      setIsCompleteView(isComplete);
    }
    if (isZero !== zeroViewRef.current) {
      zeroViewRef.current = isZero;
      setIsZeroView(isZero);
    }
  });

  return (
    <group ref={rootRef} position={[0, -9.5, -7.5]} scale={0.24}>
      <group ref={spinGroupRef}>
        {/* Outer Earth surface sphere (longitude cutaway shader) */}
        <mesh>
          <sphereGeometry args={[EARTH_RADIUS, tier.segments, tier.segments]} />
          <shaderMaterial
            ref={earthMatRef}
            vertexShader={EARTH_VERT}
            fragmentShader={EARTH_FRAG}
            uniforms={earthUniforms}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Transparent cloud layer rotating slightly faster */}
        <mesh ref={cloudMeshRef}>
          <sphereGeometry args={[EARTH_RADIUS * 1.018, tier.segments, Math.max(32, tier.segments / 2)]} />
          <shaderMaterial
            ref={cloudMatRef}
            vertexShader={EARTH_VERT}
            fragmentShader={CLOUD_FRAG}
            uniforms={cloudUniforms}
            transparent
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Interior 4 concentric geological layers (cut cleanly to match Earth's wedge!) */}
        {!isCompleteView && (
          <>
            {/* Inner Core — glowing incandescent gold/white sphere always centered inside cutaway */}
            <mesh ref={innerCoreRef}>
              <sphereGeometry args={[EARTH_RADIUS * 0.255, 48, 32]} />
              <meshStandardMaterial
                color="#fef08a"
                emissive="#fbbf24"
                emissiveIntensity={2.0}
                roughness={0.2}
                toneMapped={false}
              />
            </mesh>

            {/* Inner Core soft additive aura */}
            <mesh>
              <sphereGeometry args={[EARTH_RADIUS * 0.34, 32, 24]} />
              <meshBasicMaterial color="#fbbf24" transparent opacity={0.26} depthWrite={false} blending={THREE.AdditiveBlending} />
            </mesh>

            {/* Outer Core cutaway shell (0 .. cutAngle) */}
            <mesh>
              <sphereGeometry args={[EARTH_RADIUS * 0.556, 48, 32]} />
              <shaderMaterial
                ref={outerCoreMatRef}
                vertexShader={SHELL_VERT}
                fragmentShader={SHELL_FRAG}
                uniforms={outerCoreUniforms}
                side={THREE.DoubleSide}
              />
            </mesh>

            {/* Mantle cutaway shell (0 .. cutAngle) */}
            <mesh>
              <sphereGeometry args={[EARTH_RADIUS * 0.942, 48, 32]} />
              <shaderMaterial
                ref={mantleMatRef}
                vertexShader={SHELL_VERT}
                fragmentShader={SHELL_FRAG}
                uniforms={mantleUniforms}
                side={THREE.DoubleSide}
              />
            </mesh>

            {/* When p = 0: render full crisp 4-layer cross-section disc facing camera so all 4 layers are unmistakably visible */}
            {isZeroView && (
              <mesh geometry={fullDiscGeo} position={[0, 0, 0.01]}>
                <shaderMaterial
                  ref={cutFaceMatRef}
                  vertexShader={CUTFACE_VERT}
                  fragmentShader={CUTFACE_FRAG}
                  uniforms={cutFaceUniforms}
                  side={THREE.DoubleSide}
                />
              </mesh>
            )}

            {/* When 0 < p < 1: render two flat solid wedge cut-face semicircles flush at 0° and cutAngle° */}
            {!isZeroView && (
              <>
                <mesh geometry={semicircleGeo} rotation={[0, 0, 0]}>
                  <shaderMaterial
                    ref={cutFaceMatRef}
                    vertexShader={CUTFACE_VERT}
                    fragmentShader={CUTFACE_FRAG}
                    uniforms={cutFaceUniforms}
                    side={THREE.DoubleSide}
                  />
                </mesh>

                <mesh ref={cutPlaneBRef} geometry={semicircleGeo}>
                  <shaderMaterial
                    vertexShader={CUTFACE_VERT}
                    fragmentShader={CUTFACE_FRAG}
                    uniforms={cutFaceUniforms}
                    side={THREE.DoubleSide}
                  />
                </mesh>
              </>
            )}

            {/* Four crisp, non-overlapping geological layer labels pinned directly to each radial band */}
            {showLabels && (
              <>
                <Html position={[EARTH_RADIUS * 0.96, 0.72, 0.16]} center distanceFactor={9.5} style={{ pointerEvents: 'none' }}>
                  <div className="flex items-center gap-1.5 whitespace-nowrap">
                    <span className="h-2 w-2 rounded-full bg-[#cbd5e1] ring-2 ring-[#cbd5e1]/30" />
                    <span className="rounded-md bg-[#060a16]/92 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-slate-100 border border-slate-300/40">
                      Crust
                    </span>
                  </div>
                </Html>
                <Html position={[EARTH_RADIUS * 0.72, 0.24, 0.16]} center distanceFactor={9.5} style={{ pointerEvents: 'none' }}>
                  <div className="flex items-center gap-1.5 whitespace-nowrap">
                    <span className="h-2 w-2 rounded-full bg-[#f97316] ring-2 ring-[#f97316]/30" />
                    <span className="rounded-md bg-[#060a16]/92 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-orange-200 border border-orange-400/45">
                      Mantle
                    </span>
                  </div>
                </Html>
                <Html position={[EARTH_RADIUS * 0.42, -0.22, 0.18]} center distanceFactor={9.5} style={{ pointerEvents: 'none' }}>
                  <div className="flex items-center gap-1.5 whitespace-nowrap">
                    <span className="h-2 w-2 rounded-full bg-[#fbbf24] ring-2 ring-[#fbbf24]/30" />
                    <span className="rounded-md bg-[#060a16]/92 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-amber-200 border border-amber-400/50">
                      Outer Core
                    </span>
                  </div>
                </Html>
                <Html position={[0.0, -0.58, 0.28]} center distanceFactor={9.5} style={{ pointerEvents: 'none' }}>
                  <div className="flex items-center gap-1.5 whitespace-nowrap">
                    <span className="h-2 w-2 rounded-full bg-[#fef08a] ring-2 ring-[#fef08a]/40" />
                    <span className="rounded-md bg-[#060a16]/92 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-yellow-100 border border-yellow-300/60">
                      Inner Core
                    </span>
                  </div>
                </Html>
              </>
            )}
          </>
        )}

        {/* Soft blue Fresnel atmosphere glow */}
        <mesh>
          <sphereGeometry args={[EARTH_RADIUS * 1.14, 48, 32]} />
          <shaderMaterial
            ref={atmoMatRef}
            vertexShader={ATMO_VERT}
            fragmentShader={ATMO_FRAG}
            uniforms={atmoUniforms}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            side={THREE.BackSide}
          />
        </mesh>

        {/* Celebration glow ring when 100% complete */}
        <mesh ref={celebrationRef} visible={false} rotation={[Math.PI / 2.2, 0.25, 0]}>
          <torusGeometry args={[EARTH_RADIUS * 1.24, 0.032, 16, 96]} />
          <meshBasicMaterial color="#5eead4" transparent opacity={0.78} depthWrite={false} blending={THREE.AdditiveBlending} />
        </mesh>

        {/* Two thin orbit rings with small orbiting satellites */}
        <OrbitRingWithSatellite
          radius={EARTH_RADIUS * 1.38}
          tiltX={0.42}
          tiltZ={0.28}
          speed={0.48}
          color="#60a5fa"
          phase={0.4}
        />
        <OrbitRingWithSatellite
          radius={EARTH_RADIUS * 1.62}
          tiltX={-0.65}
          tiltZ={0.55}
          speed={-0.34}
          color="#5eead4"
          phase={2.5}
        />
      </group>
    </group>
  );
}

function SceneRig({
  motionRef,
}: {
  motionRef: React.MutableRefObject<SharedMotionState>;
}) {
  const { camera } = useThree();

  useFrame((_, delta) => {
    if (document.hidden) return;
    const dt = Math.min(delta, 0.05);
    const p = motionRef.current.scrollProgress;

    // Smooth camera travel forward through stars toward the Earth Finale
    const targetZ = THREE.MathUtils.lerp(7.6, 5.4, THREE.MathUtils.smoothstep(p, 0.08, 0.92));
    const targetY = THREE.MathUtils.lerp(0.6, -0.1, THREE.MathUtils.smoothstep(p, 0.55, 0.95));
    camera.position.z = THREE.MathUtils.damp(camera.position.z, targetZ, 4, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, targetY, 4, dt);
    camera.lookAt(0, 0, 0);
  });

  return null;
}

export interface Home3DProps {
  ticked: number;
  total: number;
  motionEnabled: boolean;
  accentHex?: string;
}

export default function Home3D({
  ticked,
  total,
  motionEnabled,
  accentHex = '#3B82F6',
}: Home3DProps) {
  const targetProgress = total > 0 ? Math.min(1, Math.max(0, ticked / total)) : 0;
  const tier = useMemo(() => detectDeviceTier(), []);
  const [textures, setTextures] = useState<EarthTextures | null>(null);
  const [loading, setLoading] = useState(true);
  const [paused, setPaused] = useState(false);

  const motionRef = useRef<SharedMotionState>({
    scrollProgress: 0,
    velocity: 0,
    targetProgress,
    animatedProgress: 0,
    finaleEntered: false,
    userYawOffset: 0,
  });

  const dragStateRef = useRef({ active: false, lastX: 0 });

  // Load all 5 Earth textures cleanly with explicit color spaces & disposal
  useEffect(() => {
    if (!motionEnabled) return;
    let cancelled = false;
    const loader = new THREE.TextureLoader();
    const urls = [
      '/textures/earth_day.png',
      '/textures/earth_normal.png',
      '/textures/earth_specular.png',
      '/textures/earth_night.png',
      '/textures/earth_clouds.png',
    ];

    const loadedTextures: THREE.Texture[] = [];

    Promise.all(
      urls.map(
        (url) =>
          new Promise<THREE.Texture>((resolve, reject) => {
            loader.load(
              url,
              (tex) => {
                loadedTextures.push(tex);
                resolve(tex);
              },
              undefined,
              () => reject(new Error(`Texture failed: ${url}`))
            );
          })
      )
    )
      .then(([day, normal, specular, night, clouds]) => {
        if (cancelled) {
          loadedTextures.forEach((t) => t.dispose());
          return;
        }
        day.colorSpace = THREE.SRGBColorSpace;
        night.colorSpace = THREE.SRGBColorSpace;
        clouds.colorSpace = THREE.SRGBColorSpace;
        normal.colorSpace = THREE.NoColorSpace;
        specular.colorSpace = THREE.NoColorSpace;

        [day, normal, specular, night, clouds].forEach((t) => {
          t.wrapS = THREE.RepeatWrapping;
          t.wrapT = THREE.ClampToEdgeWrapping;
          t.needsUpdate = true;
        });

        setTextures({ day, normal, specular, night, clouds });
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      loadedTextures.forEach((t) => t.dispose());
    };
  }, [motionEnabled]);

  // Pause rendering when tab is hidden
  useEffect(() => {
    if (!motionEnabled) return;
    const onVisibility = () => setPaused(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [motionEnabled]);

  // Lenis smooth scroll + GSAP ScrollTrigger + Jelly velocity spring-back
  useEffect(() => {
    if (!motionEnabled) return;

    const lenis = new Lenis({
      duration: 1.05,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 1.4,
    });

    const onLenisScroll = ({ progress, velocity }: { progress: number; velocity: number }) => {
      motionRef.current.scrollProgress = progress;
      const clampedV = THREE.MathUtils.clamp(velocity / 38, -1, 1);
      motionRef.current.velocity = clampedV;
      ScrollTrigger.update();
    };

    lenis.on('scroll', onLenisScroll);

    const tickerFn = (time: number) => {
      if (!document.hidden) {
        lenis.raf(time * 1000);
      }
    };
    gsap.ticker.add(tickerFn);
    gsap.ticker.lagSmoothing(0);

    // Also update scrollProgress on native scroll (fallback for programmatic window.scrollTo)
    const onWindowScroll = () => {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      motionRef.current.scrollProgress = THREE.MathUtils.clamp(window.scrollY / maxScroll, 0, 1);
    };
    window.addEventListener('scroll', onWindowScroll, { passive: true });
    onWindowScroll();

    // Jelly scroll elastic skew/scaleY on each .s3d > div section wrapper
    let resetTimer = 0;
    const sections = () => Array.from(document.querySelectorAll<HTMLElement>('.s3d > div'));

    let currentSkew = 0;
    let currentScaleY = 1;
    let rafId = 0;

    const updateJelly = () => {
      if (!document.hidden) {
        const v = motionRef.current.velocity;
        const targetSkew = THREE.MathUtils.clamp(v * 3.8, -4, 4);
        const targetScaleY = 1 + Math.min(Math.abs(v) * 0.04, 0.04);

        currentSkew = THREE.MathUtils.lerp(currentSkew, targetSkew, 0.22);
        currentScaleY = THREE.MathUtils.lerp(currentScaleY, targetScaleY, 0.22);
        // Natural decay toward zero when scrolling stops
        motionRef.current.velocity *= 0.86;
        if (Math.abs(motionRef.current.velocity) < 0.004) motionRef.current.velocity = 0;

        const els = sections();
        if (Math.abs(currentSkew) < 0.02 && Math.abs(currentScaleY - 1) < 0.001) {
          for (const el of els) {
            if (el.dataset.jellyActive === '1') {
              el.style.transform = '';
              el.dataset.jellyActive = '0';
            }
          }
        } else {
          const tf = `skewY(${currentSkew.toFixed(2)}deg) scaleY(${currentScaleY.toFixed(4)})`;
          for (const el of els) {
            el.style.transform = tf;
            el.style.transformOrigin = '50% 50%';
            el.dataset.jellyActive = '1';
          }
        }
      }
      rafId = requestAnimationFrame(updateJelly);
    };
    rafId = requestAnimationFrame(updateJelly);

    // Subtle GSAP elastic spring snap once scroll ends
    const onScrollEnd = () => {
      window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        const els = sections();
        if (els.length > 0) {
          gsap.to(els, {
            skewY: 0,
            scaleY: 1,
            duration: 0.75,
            ease: 'elastic.out(1, 0.45)',
            clearProps: 'transform',
            overwrite: 'auto',
          });
        }
      }, 90);
    };
    window.addEventListener('scroll', onScrollEnd, { passive: true });

    // Trigger refresh once layout settles
    const refreshId = window.setTimeout(() => ScrollTrigger.refresh(), 150);

    return () => {
      window.clearTimeout(resetTimer);
      window.clearTimeout(refreshId);
      cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onWindowScroll);
      window.removeEventListener('scroll', onScrollEnd);
      gsap.ticker.remove(tickerFn);
      lenis.destroy();
      sections().forEach((el) => {
        el.style.transform = '';
        el.dataset.jellyActive = '0';
      });
    };
  }, [motionEnabled]);

  // Horizontal drag anywhere in the lower Finale region rotates Earth smoothly while preserving vertical swipe scrolling
  useEffect(() => {
    if (!motionEnabled) return;

    const onPointerDown = (e: PointerEvent) => {
      if (motionRef.current.scrollProgress < 0.7) return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest('a, button, input, select, textarea')) return;
      dragStateRef.current.active = true;
      dragStateRef.current.lastX = e.clientX;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragStateRef.current.active) return;
      const dx = e.clientX - dragStateRef.current.lastX;
      dragStateRef.current.lastX = e.clientX;
      motionRef.current.userYawOffset += dx * 0.008;
    };

    const onPointerUp = () => {
      dragStateRef.current.active = false;
    };

    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [motionEnabled]);

  if (!motionEnabled) return null;

  return (
    <div
      className="fixed inset-x-0 bottom-0 top-14 lg:top-0 lg:left-[248px] xl:right-[280px] z-0 pointer-events-none overflow-hidden"
      data-testid="home-3d-canvas"
      data-progress={targetProgress.toFixed(4)}
      data-tier={tier.isWeakDevice ? 'weak' : 'full'}
      aria-hidden="true"
    >
      {/* Loading indicator until all 5 Earth textures finish loading */}
      {loading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#060b18]">
          <div className="flex flex-col items-center gap-3">
            <div className="w-12 h-12 rounded-full border-2 border-blue-400/25 border-t-blue-400 animate-spin" />
            <p className="text-xs font-medium tracking-wide text-blue-200/80">Loading 3D universe…</p>
          </div>
        </div>
      )}

      <Canvas
        dpr={tier.dpr}
        frameloop={paused ? 'never' : 'always'}
        camera={{ position: [0, 0.6, 7.6], fov: 46, near: 0.1, far: 120 }}
        gl={{
          antialias: !tier.isSoftwareGl,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
        style={{ width: '100%', height: '100%', display: 'block', touchAction: 'pan-y' }}
      >
        <ambientLight intensity={0.45} color="#a9c5ff" />
        <directionalLight position={[6, 3, 5]} intensity={1.8} color="#fff4df" />
        <hemisphereLight args={['#8ec5ff', '#1b2640', 0.45]} />

        <NebulaBackdrop motionRef={motionRef} accentHex={accentHex} />
        <Starfield count={tier.starCount} motionRef={motionRef} />

        {textures && (
          <CutawayEarth
            textures={textures}
            tier={tier}
            motionRef={motionRef}
            targetProgress={targetProgress}
          />
        )}

        <SceneRig motionRef={motionRef} />

        {tier.useBloom && (
          <EffectComposer multisampling={0}>
            <Bloom mipmapBlur luminanceThreshold={0.95} intensity={0.4} radius={0.6} />
          </EffectComposer>
        )}
      </Canvas>
    </div>
  );
}
