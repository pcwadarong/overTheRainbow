import { memo, useMemo, useRef } from 'react';

import {
  AURORA_LAYER_PRESETS,
  AURORA_PALETTES,
  type AuroraMotionPattern,
} from '../constants/aurora.config';
import { useAuroraPhysics } from '../hooks/useAuroraPhysics';
import styles from '../styles/aurora.module.css';

type AuroraStyle = React.CSSProperties & Record<`--${string}`, string>;

interface AuroraLayerViewModel {
  id: string;
  filterId: string;
  className: string;
  style: AuroraStyle;
  flowSpeed: number;
  phaseOffset: number;
  rotationDir: -1 | 1;
  inertia: number;
  parallax: number;
}

const motionClassMap: Record<AuroraMotionPattern, string> = {
  'drift-gentle': styles.motionGentle,
  'drift-dynamic': styles.motionDynamic,
  'drift-pulse': styles.motionPulse,
};

// Filter는 오로라 질감(Displacement/Blur/Saturate)을 담당하는 순수 프레젠테이션 컴포넌트입니다.
// baseFrequency는 <animate> 대신 JS(useAuroraPhysics)가 직접 갱신해 마우스 반응을 반영합니다.
// 레이어별 개별 filter를 렌더링해 per-layer displacement scale 제어를 가능하게 합니다.
const AuroraFilter = memo(
  ({
    filterIds,
    displacementRefs,
    turbulenceRef,
  }: {
    filterIds: string[];
    displacementRefs: React.MutableRefObject<Array<SVGFEDisplacementMapElement | null>>;
    turbulenceRef: React.MutableRefObject<SVGFETurbulenceElement | null>;
  }) => (
    <svg className={styles.filterDefs} aria-hidden="true" focusable="false">
      <defs>
        {/* 첫 번째 레이어의 filter에만 turbulenceRef를 연결합니다. feTurbulence 노이즈 맵은
            모든 레이어가 공유하는 단일 패턴이며, turbulenceRef로 baseFrequency를 갱신하면
            전체 노이즈 맵이 동시에 바뀝니다. feDisplacementMap만 레이어별로 분리됩니다. */}
        {filterIds.map((id, index) => (
          <filter
            key={id}
            id={id}
            x="-20%"
            y="-20%"
            width="140%"
            height="140%"
            colorInterpolationFilters="sRGB"
          >
            <feTurbulence
              ref={index === 0 ? turbulenceRef : undefined}
              type="fractalNoise"
              baseFrequency="0.009 0.016"
              numOctaves="3"
              seed="17"
              result="auroraNoise"
            />
            <feDisplacementMap
              ref={(el) => {
                displacementRefs.current[index] = el;
              }}
              in="SourceGraphic"
              in2="auroraNoise"
              scale="18"
              xChannelSelector="R"
              yChannelSelector="B"
            />
            <feGaussianBlur stdDeviation="20" />
            <feColorMatrix type="saturate" values="1.5" />
          </filter>
        ))}
      </defs>
    </svg>
  ),
);

AuroraFilter.displayName = 'AuroraFilter';

// Layer는 DOM 바인딩 역할만 수행합니다.
// 레이어별 포인터 반응 transform은 훅에서 ref를 통해 직접 갱신됩니다.
const AuroraLayer = memo(
  ({
    layer,
    index,
    layerWrapRefs,
  }: {
    layer: AuroraLayerViewModel;
    index: number;
    layerWrapRefs: React.MutableRefObject<Array<HTMLDivElement | null>>;
  }) => (
    <div
      ref={(element) => {
        layerWrapRefs.current[index] = element;
      }}
      className={styles.layerWrap}
    >
      <div className={layer.className} style={layer.style} />
    </div>
  ),
);

AuroraLayer.displayName = 'AuroraLayer';

interface AuroraBackgroundProps {
  isInteractionEnabled?: boolean;
}

const AuroraBackground = ({
  isInteractionEnabled = true,
}: AuroraBackgroundProps) => {
  const canvasRef = useRef<HTMLElement | null>(null);
  const layerWrapRefs = useRef<Array<HTMLDivElement | null>>([]);
  const displacementRefs = useRef<Array<SVGFEDisplacementMapElement | null>>([]);
  const turbulenceRef = useRef<SVGFETurbulenceElement | null>(null);

  const palette = AURORA_PALETTES;

  // 배경 베이스는 팔레트 배열을 한 번만 문자열로 합성해 재계산을 줄입니다.
  const canvasBackground = useMemo(
    () => palette.canvasLayers.join(', '),
    [palette.canvasLayers],
  );

  // 설정 프리셋을 실제 DOM 스타일로 투영합니다.
  // filterId를 레이어별로 고유하게 생성해 per-layer displacement를 적용합니다.
  const layers = useMemo<AuroraLayerViewModel[]>(
    () =>
      AURORA_LAYER_PRESETS.map((preset, index) => {
        const filterId = `aurora-displace-${index}`;
        return {
          id: preset.id,
          filterId,
          className: `${styles.layer} ${motionClassMap[preset.motion]}`,
          style: {
            width: preset.width,
            height: preset.height,
            borderRadius: preset.borderRadius,
            transformOrigin: preset.transformOrigin,
            animationDuration: `${preset.durationSec}s`,
            animationDelay: `${preset.delaySec}s`,
            '--layer-stretch-x': `${preset.stretchX}`,
            '--layer-stretch-y': `${preset.stretchY}`,
            '--layer-tilt': `${preset.tiltDeg}deg`,
            '--layer-tilt-y': `${preset.tiltYDeg}deg`,
            '--layer-blend-mode': preset.blendMode,
            background: palette.tones[preset.tone],
            filter: `url(#${filterId}) blur(22px)`,
          },
          flowSpeed: preset.flowSpeed,
          phaseOffset: preset.phaseOffset,
          rotationDir: preset.physics.rotationDir,
          inertia: preset.physics.inertia,
          parallax: preset.physics.parallax,
        };
      }),
    [palette.tones],
  );

  useAuroraPhysics({
    canvasRef,
    layerWrapRefs,
    displacementRefs,
    turbulenceRef,
    layers,
    isInteractionEnabled,
  });

  return (
    <main
      ref={canvasRef}
      className={`${styles.canvas} absolute inset-0 flex items-center justify-center overflow-hidden bg-green pointer-events-none`}
      style={{ '--aurora-canvas-background': canvasBackground } as AuroraStyle}
      role="img"
      aria-label="Animated aurora background"
    >
      <AuroraFilter
        filterIds={layers.map((l) => l.filterId)}
        displacementRefs={displacementRefs}
        turbulenceRef={turbulenceRef}
      />

      {layers.map((layer, index) => (
        <AuroraLayer
          key={layer.id}
          layer={layer}
          index={index}
          layerWrapRefs={layerWrapRefs}
        />
      ))}
    </main>
  );
};

export default AuroraBackground;
