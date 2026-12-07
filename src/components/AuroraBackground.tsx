import { memo, useMemo, useRef } from 'react';

import {
  AURORA_LAYER_PRESETS,
  AURORA_PALETTES,
  AURORA_WARP,
  type AuroraMotionPattern,
} from '../constants/aurora.config';
import { useAuroraPhysics } from '../hooks/useAuroraPhysics';
import useIsTouchDevice from '../hooks/useIsTouchDevice';
import styles from '../styles/aurora.module.css';

type AuroraStyle = React.CSSProperties & Record<`--${string}`, string>;

interface AuroraLayerViewModel {
  id: string;
  className: string;
  style: AuroraStyle;
  flowSpeed: number;
  phaseOffset: number;
  rotationDir: -1 | 1;
  inertia: number;
  parallax: number;
}

const AURORA_FILTER_ID = 'aurora-displace';
const AURORA_WARP_FILTER_ID = 'aurora-warp';

const motionClassMap: Record<AuroraMotionPattern, string> = {
  'drift-gentle': styles.motionGentle,
  'drift-dynamic': styles.motionDynamic,
  'drift-pulse': styles.motionPulse,
};

// 오로라 질감(노이즈 뒤틀림 + 채도)을 담당하는 SVG 필터 정의.
// 필터는 레이어마다가 아니라 레이어 묶음 전체에 1개만 건다. 레이어 8개에 따로 걸면
// 브라우저가 화면 크기 필터를 프레임마다 8번 계산해서 120Hz 화면에서 40fps까지 떨어진다.
// 블러는 CSS blur 한 번으로 합쳤다 (기존 feGaussianBlur 20 + CSS blur 22 ≈ blur 30).
const AuroraFilter = memo(
  ({
    displacementRef,
    turbulenceRef,
  }: {
    displacementRef: React.MutableRefObject<SVGFEDisplacementMapElement | null>;
    turbulenceRef: React.MutableRefObject<SVGFETurbulenceElement | null>;
  }) => (
    <svg className={styles.filterDefs} aria-hidden="true" focusable="false">
      <defs>
        <filter
          id={AURORA_FILTER_ID}
          x="-20%"
          y="-20%"
          width="140%"
          height="140%"
          colorInterpolationFilters="sRGB"
        >
          <feTurbulence
            ref={turbulenceRef}
            type="fractalNoise"
            baseFrequency="0.009 0.016"
            numOctaves="3"
            seed="17"
            result="auroraNoise"
          />
          <feDisplacementMap
            ref={displacementRef}
            in="SourceGraphic"
            in2="auroraNoise"
            scale="18"
            xChannelSelector="R"
            yChannelSelector="B"
          />
          <feColorMatrix type="saturate" values="1.5" />
        </filter>
        {/* 커서 주변 국소 뒤틀림용. 값은 고정이라 프레임마다 갱신하지 않는다. */}
        <filter
          id={AURORA_WARP_FILTER_ID}
          x="-20%"
          y="-20%"
          width="140%"
          height="140%"
          colorInterpolationFilters="sRGB"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency={AURORA_WARP.baseFrequency}
            numOctaves="2"
            seed="29"
            result="warpNoise"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="warpNoise"
            scale={AURORA_WARP.displacementScale}
            xChannelSelector="R"
            yChannelSelector="B"
          />
          <feColorMatrix type="saturate" values="1.5" />
        </filter>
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
  const warpWrapRefs = useRef<Array<HTMLDivElement | null>>([]);
  const warpGroupRef = useRef<HTMLDivElement | null>(null);
  const warpInnerRef = useRef<HTMLDivElement | null>(null);
  const displacementRef = useRef<SVGFEDisplacementMapElement | null>(null);
  const turbulenceRef = useRef<SVGFETurbulenceElement | null>(null);

  const palette = AURORA_PALETTES;
  // 터치 기기에서는 훅이 마우스 반응을 끄므로 국소 뒤틀림 묶음을 아예 그리지 않는다.
  const isTouchDevice = useIsTouchDevice();

  // 배경 베이스는 팔레트 배열을 한 번만 문자열로 합성해 재계산을 줄입니다.
  const canvasBackground = useMemo(
    () => palette.canvasLayers.join(', '),
    [palette.canvasLayers],
  );

  // 설정 프리셋을 실제 DOM 스타일로 투영합니다.
  const layers = useMemo<AuroraLayerViewModel[]>(
    () =>
      AURORA_LAYER_PRESETS.map((preset) => {
        return {
          id: preset.id,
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
    layerWrapRefs,
    warpWrapRefs,
    warpGroupRef,
    warpInnerRef,
    displacementRef,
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
        displacementRef={displacementRef}
        turbulenceRef={turbulenceRef}
      />

      <div
        className={styles.filterGroup}
        style={{ filter: `url(#${AURORA_FILTER_ID}) blur(30px)` }}
      >
        {layers.map((layer, index) => (
          <AuroraLayer
            key={layer.id}
            layer={layer}
            index={index}
            layerWrapRefs={layerWrapRefs}
          />
        ))}
      </div>

      {!isTouchDevice && (
        <div
          ref={warpGroupRef}
          className={styles.warpGroup}
          style={
            {
              filter: `url(#${AURORA_WARP_FILTER_ID}) blur(${AURORA_WARP.blurPx}px)`,
              '--warp-radius': `${AURORA_WARP.radiusPx}px`,
            } as AuroraStyle
          }
        >
          <div ref={warpInnerRef} className={styles.warpInner}>
            {layers.map((layer, index) => (
              <AuroraLayer
                key={layer.id}
                layer={layer}
                index={index}
                layerWrapRefs={warpWrapRefs}
              />
            ))}
          </div>
        </div>
      )}
    </main>
  );
};

export default AuroraBackground;
