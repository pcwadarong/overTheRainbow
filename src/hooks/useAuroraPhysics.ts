import { RefObject, useEffect, useLayoutEffect, useRef } from 'react';

import useIsTouchDevice from './useIsTouchDevice';
import { AURORA_PHYSICS } from '../constants/aurora.config';

export interface AuroraPhysicsLayer {
  parallax: number;
  inertia: number;
  rotationDir: -1 | 1;
  flowSpeed: number;
  phaseOffset: number;
}

interface UseAuroraPhysicsParams {
  canvasRef: RefObject<HTMLElement | null>;
  layerWrapRefs: RefObject<Array<HTMLDivElement | null>>;
  displacementRefs: RefObject<Array<SVGFEDisplacementMapElement | null>>;
  turbulenceRefs: RefObject<Array<SVGFETurbulenceElement | null>>;
  layers: readonly AuroraPhysicsLayer[];
  isInteractionEnabled: boolean;
}

/** 값 범위를 안전하게 제한합니다. */
const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

/**
 * 포인터를 화면 기준 정규화 좌표(-1..1)로 변환합니다.
 * 디자인 의도: 해상도/디바이스 크기와 무관하게 동일한 물리 감각을 유지합니다.
 */
const normalizePointer = (event: PointerEvent) => ({
  x: clamp((event.clientX / window.innerWidth) * 2 - 1, -1, 1),
  y: clamp((event.clientY / window.innerHeight) * 2 - 1, -1, 1),
});

/**
 * 포인터 이동 속도를 계산합니다.
 * 디자인 의도: 빠른 손동작에서 오로라의 반응을 더 탄력적으로 증폭합니다.
 */
const calculateSpeed = (
  nextX: number,
  nextY: number,
  prevX: number,
  prevY: number,
  deltaMs: number,
) => {
  const distance = Math.hypot(nextX - prevX, nextY - prevY);
  return clamp(distance * (16 / Math.max(8, deltaMs)) * 8, 0, 2.4);
};

/**
 * 속도 변화량으로 가속도를 계산합니다.
 * 디자인 의도: 순간적인 "휙" 동작을 포착해 휘어짐(skew)과 질감 왜곡을 강화합니다.
 */
const calculateAcceleration = (
  nextSpeed: number,
  prevSpeed: number,
  deltaMs: number,
) =>
  clamp(
    Math.abs(nextSpeed - prevSpeed) * (16 / Math.max(8, deltaMs)) * 2,
    0,
    3.2,
  );

/**
 * 포인터가 화면 중심에 가까울수록 높은 값을 반환합니다.
 * 디자인 의도: 중앙에서 유기적 반응을 강조하고 가장자리에선 과한 왜곡을 억제합니다.
 */
const calculateCenterWeight = (x: number, y: number) => {
  const radius = clamp(Math.hypot(x, y), 0, 1.4);
  return Math.pow(
    1 - clamp(radius / AURORA_PHYSICS.centerFalloffRadius, 0, 1),
    1.7,
  );
};

/**
 * 오로라 레이어의 물리 업데이트 루프를 실행합니다.
 * 디자인 의도: 레이어별 위상차 + 관성 + 거리 기반 왜곡으로 "물결" 같은 메쉬 움직임을 만듭니다.
 * isInteractionEnabled는 ref를 통해 동기화되어 모달 토글 시 rAF 루프를 재시작하지 않습니다.
 */
export const useAuroraPhysics = ({
  canvasRef,
  layerWrapRefs,
  displacementRefs,
  turbulenceRefs,
  layers,
  isInteractionEnabled,
}: UseAuroraPhysicsParams) => {
  const isTouchDevice = useIsTouchDevice();

  // ref로 동기화해 메인 useEffect deps에서 제외 — 값이 바뀌어도 rAF 루프가 재시작되지 않습니다.
  const isInteractionEnabledRef = useRef(isInteractionEnabled);
  useLayoutEffect(() => {
    isInteractionEnabledRef.current = isInteractionEnabled;
  }, [isInteractionEnabled]);

  useEffect(() => {
    if (isTouchDevice) {
      if (canvasRef.current) {
        canvasRef.current.style.setProperty('--aurora-global-skew-x', '0deg');
        canvasRef.current.style.setProperty('--aurora-global-skew-y', '0deg');
        canvasRef.current.style.setProperty('--displacement-strength', '0');
      }
      return;
    }

    const target = { x: 0, y: 0, speed: 0, acceleration: 0 };
    const current = { x: 0, y: 0, speed: 0, acceleration: 0 };
    let hoverActive = false;
    let lastTimestamp = performance.now();
    let prevFrameTime = performance.now();
    let frameId = 0;

    /**
     * 커서가 뷰포트에 진입하면 반응 증폭 상태를 켭니다.
     * 디자인 의도: hover 구간에서 오로라의 존재감을 명확히 올립니다.
     * lastTimestamp를 진입 시점으로 리셋해, 장시간 정지 후 첫 이동의 deltaMs 누적을 방지합니다.
     */
    const onPointerEnter = (event: PointerEvent) => {
      if (event.pointerType && event.pointerType !== 'mouse') return;
      hoverActive = true;
      lastTimestamp = performance.now();
    };

    /**
     * 포인터 이동 시 목표 좌표/속도/가속도를 갱신합니다.
     * 디자인 의도: 즉각적인 동작은 target에 저장하고 실제 렌더는 RAF에서 관성 보간합니다.
     */
    const onPointerMove = (event: PointerEvent) => {
      if (!isInteractionEnabledRef.current) return;
      if (event.pointerType && event.pointerType !== 'mouse') return;

      const now = performance.now();
      const dt = now - lastTimestamp;
      lastTimestamp = now;

      const { x, y } = normalizePointer(event);
      const speed = calculateSpeed(x, y, target.x, target.y, dt);
      const acceleration = calculateAcceleration(speed, target.speed, dt);

      target.x = x;
      target.y = y;
      target.speed = speed;
      target.acceleration = acceleration;
      hoverActive = true;
    };

    /**
     * 포인터가 빠져나가면 목표값을 원점으로 복귀시킵니다.
     * 디자인 의도: 레이어가 자연스럽게 중심으로 감쇠되며 돌아오게 합니다.
     */
    const resetPointer = () => {
      target.x = 0;
      target.y = 0;
      target.speed = 0;
      target.acceleration = 0;
      hoverActive = false;
    };

    /**
     * 프레임 단위로 레이어의 위치/회전/왜곡과 SVG displacement를 갱신합니다.
     * 디자인 의도: 레이어별 위상차와 개별 물리 상수로 유기적 물결 운동을 형성합니다.
     * dtFactor로 spring 보간을 정규화해 60Hz~144Hz 어떤 환경에서도 동일한 물리 감각을 보장합니다.
     */
    const tick = (timestamp: number) => {
      // 프레임 간격을 측정해 spring 수렴 속도를 주사율 독립적으로 만듭니다.
      // Math.min(..., 50): 탭 백그라운드 복귀 시 dt가 수백 ms로 튀는 케이스를 방어합니다.
      const rawDt = timestamp - prevFrameTime;
      prevFrameTime = timestamp;
      const dtFactor = Math.min(rawDt, 50) / 16.667;

      if (!isInteractionEnabledRef.current) {
        target.x = 0;
        target.y = 0;
        target.speed = 0;
        target.acceleration = 0;
        hoverActive = false;
        lastTimestamp = timestamp;
      }

      current.x += (target.x - current.x) * AURORA_PHYSICS.stiffness * dtFactor;
      current.y += (target.y - current.y) * AURORA_PHYSICS.stiffness * dtFactor;
      current.speed +=
        (target.speed - current.speed) *
        (1 - AURORA_PHYSICS.damping) *
        dtFactor;
      current.acceleration +=
        (target.acceleration - current.acceleration) *
        (1 - AURORA_PHYSICS.damping) *
        dtFactor;

      const centerWeight = calculateCenterWeight(current.x, current.y);
      const hoverBoost = hoverActive ? AURORA_PHYSICS.hoverBoost : 1;

      // 가속도 반응 1.5x 강화
      const bendBoost =
        (1 + current.acceleration * 1.5) * AURORA_PHYSICS.bendingStrength;
      const baseGain =
        (0.2 + centerWeight * 2.4) *
        hoverBoost *
        (0.8 + current.speed * 0.55) *
        bendBoost;

      const pointerX = current.x * 28 * baseGain;
      const pointerY = current.y * 24 * baseGain;

      // 마우스와 화면 중앙의 거리 기반 전역 displacement 강도를 계산합니다.
      const distanceToCenter = clamp(Math.hypot(current.x, current.y), 0, 1.4);
      const globalProximity = 1 - clamp(distanceToCenter / 1.1, 0, 1);
      const dynamicStrength =
        globalProximity * hoverBoost * (1 + current.acceleration * 1.5);

      const layerWraps = layerWrapRefs.current;
      if (layerWraps) {
        layerWraps.forEach((element, index) => {
          if (!element) return;
          const layer = layers[index];
          if (!layer) return;

          // 레이어별 위상차: 마우스가 없어도 각 레이어가 다른 리듬으로 울렁입니다.
          const phase = timestamp * 0.001 * layer.flowSpeed + layer.phaseOffset;
          const waveX = Math.sin(phase) * 60 * layer.parallax;
          const waveY = Math.cos(phase * 1.18) * 45 * layer.parallax;
          const waveRot =
            Math.sin(phase * 0.92) * 14 * layer.rotationDir * layer.parallax;

          // inertia가 클수록 반응을 늦춰 서로 다른 관성 체감을 만듭니다.
          const inertiaFactor = 1 - clamp(layer.inertia, 0.05, 0.35);

          const tx = (pointerX * layer.parallax + waveX) * inertiaFactor;
          const ty = (pointerY * layer.parallax + waveY) * inertiaFactor;
          const rot =
            (current.x * 18 * baseGain * layer.rotationDir + waveRot) *
            inertiaFactor;

          // 속도 기반 휘어짐: 레이어별 parallax를 곱해 각기 다른 각도로 반응시킵니다.
          const skewX =
            current.speed * 2.8 * layer.parallax * layer.rotationDir +
            current.acceleration * 1.1;
          const skewY =
            -current.speed * 2.1 * layer.parallax +
            current.acceleration * 0.8 * layer.rotationDir;

          element.style.transform =
            `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) ` +
            `rotate(${rot.toFixed(2)}deg) ` +
            `skew(${skewX.toFixed(2)}deg, ${skewY.toFixed(2)}deg)`;

          // 이 레이어의 현재 파형 중심과 마우스 사이의 근접도를 계산합니다.
          // waveX/waveY를 뷰포트 절반 크기로 나눠 정규화(-1~1 근사)합니다.
          const layerCenterX = Math.sin(phase) * layer.parallax * 0.5;
          const layerCenterY = Math.cos(phase * 1.18) * layer.parallax * 0.5;
          const mouseToLayerDist = Math.hypot(
            current.x - layerCenterX,
            current.y - layerCenterY,
          );
          const layerProximity = 1 - clamp(mouseToLayerDist / 1.5, 0, 1);

          // 전역 강도에 레이어별 proximity 가중치를 더해 차등 뒤틀림을 만듭니다.
          const perLayerScale = clamp(
            AURORA_PHYSICS.baseDisplacementScale +
              dynamicStrength * 62 +
              layerProximity * 50 +
              globalProximity * current.speed * 22 +
              (1 - globalProximity) * current.speed * 10 +
              current.acceleration * 12,
            AURORA_PHYSICS.baseDisplacementScale,
            AURORA_PHYSICS.maxDisplacementScale,
          );

          displacementRefs.current?.[index]?.setAttribute(
            'scale',
            perLayerScale.toFixed(2),
          );

          // 기존 <animate> 32초 드리프트를 JS로 재현하고, 마우스 속도·가속도로 추가 흔들림을 줍니다.
          // SVG filter 스코프는 독립적이므로 각 레이어의 feTurbulence를 개별 갱신합니다.
          // 32s 주기: 2π / 32000ms ≈ 0.0001963 rad/ms
          const slowDrift = Math.sin(timestamp * 0.0001963) * 0.003;
          const freqX = clamp(
            0.009 + slowDrift + current.speed * 0.004 + current.acceleration * 0.001,
            0.004,
            0.022,
          );
          const freqY = clamp(
            0.016 + Math.sin(timestamp * 0.0001963 + 0.5) * 0.0025
              + current.speed * 0.006 + current.acceleration * 0.0015,
            0.008,
            0.030,
          );
          turbulenceRefs.current?.[index]?.setAttribute(
            'baseFrequency',
            `${freqX.toFixed(4)} ${freqY.toFixed(4)}`,
          );
        });
      }

      if (canvasRef.current) {
        const globalSkewX = current.x * 2.4 * baseGain;
        const globalSkewY = current.y * -2 * baseGain;
        canvasRef.current.style.setProperty(
          '--aurora-global-skew-x',
          `${globalSkewX.toFixed(2)}deg`,
        );
        canvasRef.current.style.setProperty(
          '--aurora-global-skew-y',
          `${globalSkewY.toFixed(2)}deg`,
        );
        canvasRef.current.style.setProperty(
          '--displacement-strength',
          dynamicStrength.toFixed(3),
        );
      }

      frameId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('pointerenter', onPointerEnter);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', resetPointer);
    window.addEventListener('blur', resetPointer);
    frameId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('pointerenter', onPointerEnter);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', resetPointer);
      window.removeEventListener('blur', resetPointer);
      window.cancelAnimationFrame(frameId);
    };
  }, [
    canvasRef,
    displacementRefs,
    isTouchDevice,
    layerWrapRefs,
    layers,
  ]);
};