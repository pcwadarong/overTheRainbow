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
  layerWrapRefs: RefObject<Array<HTMLDivElement | null>>;
  displacementRef: RefObject<SVGFEDisplacementMapElement | null>;
  turbulenceRef: RefObject<SVGFETurbulenceElement | null>;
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
 * 오로라 레이어의 물리 업데이트 루프를 실행합니다.
 * 디자인 의도: 레이어별 위상차 + 관성 + 거리 기반 왜곡으로 "물결" 같은 메쉬 움직임을 만듭니다.
 * isInteractionEnabled는 ref를 통해 동기화되어 모달 토글 시 rAF 루프를 재시작하지 않습니다.
 */
export const useAuroraPhysics = ({
  layerWrapRefs,
  displacementRef,
  turbulenceRef,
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
    // useIsTouchDevice는 첫 렌더에서 false를 준다. 그 값만 믿으면 터치 기기에서도 이
    // effect가 한 번 돌아 아래 scale(100)을 써버리고, 터치로 판별된 뒤에는 되돌리지
    // 않아 JSX 값(18)이 사라진다. 그래서 여기서 직접 한 번 더 확인한다.
    if (isTouchDevice || window.matchMedia('(pointer: coarse)').matches) return;

    // target: 마지막 포인터 위치 (-1..1). current: 레이어가 실제로 따라가는 위치.
    const target = { x: 0, y: 0 };
    const current = { x: 0, y: 0 };
    let prevFrameTime = performance.now();
    let frameId = 0;

    const onPointerMove = (event: PointerEvent) => {
      if (!isInteractionEnabledRef.current) return;
      if (event.pointerType && event.pointerType !== 'mouse') return;
      const { x, y } = normalizePointer(event);
      target.x = x;
      target.y = y;
    };

    /** 포인터가 화면을 떠나면 레이어가 원래 자리로 천천히 돌아온다. */
    const resetPointer = () => {
      target.x = 0;
      target.y = 0;
    };

    // 필터 질감은 마우스와 상관없이 고정한다. 마우스가 없을 때(이전 버전에서 늘 그렇던
    // 상태)의 값이라 가만히 있는 화면은 이전과 같다. 마우스 위치·속도로 뒤틀림 강도와
    // 노이즈 주파수를 바꾸면 화면 전체 질감이 한꺼번에 출렁여서 어색했다.
    displacementRef.current?.setAttribute(
      'scale',
      `${AURORA_PHYSICS.displacementScale}`,
    );

    /**
     * 프레임마다 레이어 위치·회전과 노이즈 드리프트를 갱신한다.
     * 마우스는 레이어를 parallax 비율만큼 살짝 따라오게 하는 데만 쓴다. 회전·기울기는
     * 평소 흐름(파형)에서만 생긴다. dtFactor로 60Hz~144Hz에서 같은 속도로 따라온다.
     */
    const tick = (timestamp: number) => {
      // Math.min(..., 50): 탭 백그라운드 복귀 시 dt가 수백 ms로 튀는 경우를 막는다.
      const rawDt = timestamp - prevFrameTime;
      prevFrameTime = timestamp;
      const dtFactor = Math.min(rawDt, 50) / 16.667;

      if (!isInteractionEnabledRef.current) resetPointer();

      // 위치만 따라간다. 속도·가속도를 반응 크기에 곱하지 않으므로 빠르게 흔들어도
      // 반응이 커지지 않고, 마우스가 멈추면 목표 위치에 닿으면서 자연히 멈춘다.
      const follow = 1 - Math.pow(1 - AURORA_PHYSICS.stiffness, dtFactor);
      current.x += (target.x - current.x) * follow;
      current.y += (target.y - current.y) * follow;

      const pointerX = current.x * AURORA_PHYSICS.pointerShiftPx;
      const pointerY = current.y * AURORA_PHYSICS.pointerShiftPx * 0.8;

      layerWrapRefs.current?.forEach((element, index) => {
        const layer = layers[index];
        if (!element || !layer) return;

        // 레이어별 위상차: 마우스가 없어도 각 레이어가 다른 리듬으로 울렁인다.
        const phase = timestamp * 0.001 * layer.flowSpeed + layer.phaseOffset;
        const waveX = Math.sin(phase) * 60 * layer.parallax;
        const waveY = Math.cos(phase * 1.18) * 45 * layer.parallax;
        const waveRot =
          Math.sin(phase * 0.92) * 14 * layer.rotationDir * layer.parallax;

        // inertia가 클수록 덜 움직여 레이어마다 다른 깊이감을 만든다.
        const inertiaFactor = 1 - clamp(layer.inertia, 0.05, 0.35);

        const tx = (pointerX * layer.parallax + waveX) * inertiaFactor;
        const ty = (pointerY * layer.parallax + waveY) * inertiaFactor;
        const rot = waveRot * inertiaFactor;

        element.style.transform =
          `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) ` +
          `rotate(${rot.toFixed(2)}deg)`;
      });

      // 32초 주기로 노이즈 무늬가 천천히 바뀐다. 2π / 32000ms ≈ 0.0001963 rad/ms
      const freqX = 0.009 + Math.sin(timestamp * 0.0001963) * 0.003;
      const freqY = 0.016 + Math.sin(timestamp * 0.0001963 + 0.5) * 0.0025;
      turbulenceRef.current?.setAttribute(
        'baseFrequency',
        `${freqX.toFixed(4)} ${freqY.toFixed(4)}`,
      );

      frameId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', resetPointer);
    window.addEventListener('blur', resetPointer);
    frameId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', resetPointer);
      window.removeEventListener('blur', resetPointer);
      window.cancelAnimationFrame(frameId);
    };
  }, [displacementRef, isTouchDevice, layerWrapRefs, layers, turbulenceRef]);
};
