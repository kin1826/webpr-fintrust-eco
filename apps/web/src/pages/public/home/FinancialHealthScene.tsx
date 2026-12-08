import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Group, MathUtils, Shape, Vector2 } from 'three';
import { makeCardTexture, type CardFace } from './financialCardArtwork';

const CARD_WIDTH = 3.6;
const CARD_HEIGHT = 2.27;
const CARD_DEPTH = .046;
const BEVEL = .009;
const FACE_Z = CARD_DEPTH / 2 + BEVEL + .001;
const MAIN_POSITION = [-.25, -.25, .20] as const;
const MAIN_ROTATION = [-.21, -.30, -.12] as const;
const ANALYTICS_POSITION = [1.06, .99, -.52] as const;
const ANALYTICS_ROTATION = [.12, -.22, -.09] as const;

function roundedCardShape() {
  const x = CARD_WIDTH / 2;
  const y = CARD_HEIGHT / 2;
  const r = .12;
  const shape = new Shape();
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y);
  shape.quadraticCurveTo(x, -y, x, -y + r);
  shape.lineTo(x, y - r);
  shape.quadraticCurveTo(x, y, x - r, y);
  shape.lineTo(-x + r, y);
  shape.quadraticCurveTo(-x, y, -x, y - r);
  shape.lineTo(-x, -y + r);
  shape.quadraticCurveTo(-x, -y, -x + r, -y);
  return shape;
}

const CARD_SHAPE = roundedCardShape();
const EXTRUSION = {
  depth: CARD_DEPTH,
  bevelEnabled: true,
  bevelSize: BEVEL,
  bevelThickness: BEVEL,
  bevelSegments: 2,
  curveSegments: 7,
  steps: 1,
};

function CardFaceMesh({ face, reverse = false }: { face: CardFace; reverse?: boolean }) {
  const texture = useMemo(() => makeCardTexture(face), [face]);
  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <mesh position={[0, 0, reverse ? -FACE_Z : FACE_Z]} rotation={[0, reverse ? Math.PI : 0, 0]}>
      <planeGeometry args={[CARD_WIDTH, CARD_HEIGHT]} />
      <meshPhysicalMaterial
        map={texture}
        emissiveMap={texture}
        emissive="#fff"
        emissiveIntensity={face === 'analytics' ? .60 : .66}
        metalness={face === 'analytics' ? .18 : .54}
        roughness={.39}
        clearcoat={.18}
        clearcoatRoughness={.43}
        alphaTest={.35}
      />
    </mesh>
  );
}

function CardShell({ analytics = false }: { analytics?: boolean }) {
  return (
    <>
      <mesh position={[0, 0, -CARD_DEPTH / 2]}>
        <extrudeGeometry args={[CARD_SHAPE, EXTRUSION]} />
        <meshPhysicalMaterial
          color={analytics ? '#bce9db' : '#1c5954'}
          metalness={.62}
          roughness={.36}
          clearcoat={.23}
        />
      </mesh>
      <CardFaceMesh face={analytics ? 'analytics' : 'front'} />
      {!analytics && <CardFaceMesh face="back" reverse />}
    </>
  );
}

type SceneProps = {
  heroRef: RefObject<HTMLElement | null>;
  fallback: ReactNode;
};

function CardModel({
  heroRef,
  active,
  reduced,
  onContextLost,
}: Pick<SceneProps, 'heroRef'> & {
  active: boolean;
  reduced: boolean;
  onContextLost: () => void;
}) {
  const floating = useRef<Group>(null);
  const parallax = useRef<Group>(null);
  const analytics = useRef<Group>(null);
  const target = useRef(new Vector2());
  const elapsed = useRef(0);
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) return;

    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    function resetPointer() {
      target.current.set(0, 0);
    }
    const followPointer = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || !finePointer.matches || reduced) return;
      const bounds = hero.getBoundingClientRect();
      target.current.set(
        MathUtils.clamp(((event.clientX - bounds.left) / bounds.width) * 2 - 1, -1, 1),
        MathUtils.clamp(((event.clientY - bounds.top) / bounds.height) * 2 - 1, -1, 1),
      );
    };

    hero.addEventListener('pointermove', followPointer);
    hero.addEventListener('pointerleave', resetPointer);
    finePointer.addEventListener('change', resetPointer);
    gl.domElement.addEventListener('webglcontextlost', onContextLost);
    return () => {
      hero.removeEventListener('pointermove', followPointer);
      hero.removeEventListener('pointerleave', resetPointer);
      finePointer.removeEventListener('change', resetPointer);
      gl.domElement.removeEventListener('webglcontextlost', onContextLost);
    };
  }, [gl, heroRef, onContextLost, reduced]);

  useEffect(() => {
    if (!reduced) return;
    target.current.set(0, 0);
    floating.current?.position.set(...MAIN_POSITION);
    floating.current?.rotation.set(...MAIN_ROTATION);
    parallax.current?.rotation.set(0, 0, 0);
    analytics.current?.position.set(...ANALYTICS_POSITION);
    analytics.current?.rotation.set(...ANALYTICS_ROTATION);
    invalidate();
  }, [invalidate, reduced]);

  useFrame((state, delta) => {
    const card = floating.current;
    const tilt = parallax.current;
    const rear = analytics.current;
    if (!active || reduced || !card || !tilt || !rear) return;

    const step = Math.min(delta, .05);
    elapsed.current += step;
    const phase = elapsed.current * (Math.PI * 2 / 4.5);
    const rearPhase = elapsed.current * (Math.PI * 2 / 6.4) + 1.15;
    const amount = state.size.width < 470 ? .65 : 1;

    card.position.y = MAIN_POSITION[1] + Math.sin(phase) * .13 * amount;
    card.rotation.set(
      MAIN_ROTATION[0] + Math.sin(phase) * .042 * amount,
      MAIN_ROTATION[1] + Math.cos(phase) * .065 * amount,
      MAIN_ROTATION[2] + Math.sin(phase) * .028 * amount,
    );
    rear.position.y = ANALYTICS_POSITION[1] + Math.sin(rearPhase) * .095 * amount;
    rear.rotation.y = ANALYTICS_ROTATION[1] + Math.cos(rearPhase) * .046 * amount;
    rear.rotation.z = ANALYTICS_ROTATION[2] + Math.sin(rearPhase) * .025 * amount;

    tilt.rotation.x = MathUtils.damp(tilt.rotation.x, -target.current.y * .063, 5, step);
    tilt.rotation.y = MathUtils.damp(tilt.rotation.y, target.current.x * .073, 5, step);
  });

  return (
    <>
      <ambientLight intensity={.65} />
      <directionalLight position={[-4, 5, 5]} intensity={2.5} color="#f2fffa" />
      <directionalLight position={[3, 0, 5]} intensity={.85} color="#dcefff" />
      <directionalLight position={[1, 4, -4]} intensity={2.6} color="#8de2c5" />
      <group name="CardRoot">
        <group name="ScrollTransformGroup">
          <group
            ref={analytics}
            name="AnalyticsFloatingGroup"
            position={ANALYTICS_POSITION}
            rotation={ANALYTICS_ROTATION}
            scale={.71}
          >
            <CardShell analytics />
          </group>
          <group name="FloatingGroup" ref={floating} position={MAIN_POSITION} rotation={MAIN_ROTATION}>
            <group name="PointerParallaxGroup" ref={parallax}>
              <group name="FinancialHealthCardMesh"><CardShell /></group>
            </group>
          </group>
        </group>
      </group>
    </>
  );
}

export default function FinancialHealthScene({ heroRef, fallback }: SceneProps) {
  const [inView, setInView] = useState(typeof IntersectionObserver === 'undefined');
  const [tabVisible, setTabVisible] = useState(!document.hidden);
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [contextLost, setContextLost] = useState(false);
  const handleContextLost = useCallback(() => setContextLost(true), []);

  useEffect(() => {
    const hero = heroRef.current;
    if (!hero || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    observer.observe(hero);
    return () => observer.disconnect();
  }, [heroRef]);

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => setReduced(motion.matches);
    const updateVisibility = () => setTabVisible(!document.hidden);
    motion.addEventListener('change', updateMotion);
    document.addEventListener('visibilitychange', updateVisibility);
    return () => {
      motion.removeEventListener('change', updateMotion);
      document.removeEventListener('visibilitychange', updateVisibility);
    };
  }, []);

  // Keep the renderer mounted on scroll, but stop rendering idle frames offscreen.
  const active = inView && tabVisible && !reduced;
  if (contextLost || typeof window.WebGL2RenderingContext === 'undefined') return fallback;

  return (
    <Canvas
      style={{ position: 'absolute', inset: 0 }}
      camera={{ position: [0, .06, 7.5], fov: 34, near: .1, far: 30 }}
      dpr={[1, 1.5]}
      frameloop={active ? 'always' : 'demand'}
      gl={{ alpha: true, antialias: true, powerPreference: 'low-power' }}
      fallback={fallback}
    >
      <CardModel
        heroRef={heroRef}
        active={active}
        reduced={reduced}
        onContextLost={handleContextLost}
      />
    </Canvas>
  );
}
