export type AuroraLayerTone =
  | 'blue'
  | 'pink'
  | 'rose'
  | 'yellow'
  | 'cyan'
  | 'mint'
  | 'peach'
  | 'cream';

export type AuroraMotionPattern =
  | 'drift-gentle'
  | 'drift-dynamic'
  | 'drift-pulse';

export type AuroraBlendMode = 'screen' | 'soft-light';

export interface AuroraLayerPhysics {
  // 마우스 추적 강도 (0.2~1.2)
  parallax: number;
  // 레이어별 관성(높을수록 느리게 반응)
  inertia: number;
  // 반대 방향 회전을 위한 부호
  rotationDir: -1 | 1;
}

export interface AuroraLayerPreset {
  id: string;
  tone: AuroraLayerTone;
  width: string;
  height: string;
  borderRadius: string;
  transformOrigin: string;
  motion: AuroraMotionPattern;
  durationSec: number;
  delaySec: number;
  phaseOffset: number;
  flowSpeed: number;
  stretchX: number;
  stretchY: number;
  tiltDeg: number;
  tiltYDeg: number;
  blendMode: AuroraBlendMode;
  physics: AuroraLayerPhysics;
}

export interface AuroraPalette {
  canvasLayers: readonly string[];
  tones: Record<AuroraLayerTone, string>;
}

// 팔레트: 경계부 색이 겹치도록 일부 tone은 다중 radial-gradient를 사용합니다.
export const AURORA_PALETTES: AuroraPalette = {
  canvasLayers: [
    'radial-gradient(56% 52% at 22% 18%, rgba(188, 221, 255, 0.28) 0%, transparent 74%)',
    'radial-gradient(48% 46% at 76% 28%, rgba(255, 141, 229, 0.2) 0%, transparent 79%)',
    'radial-gradient(52% 46% at 62% 74%, rgba(85, 229, 255, 0.18) 0%, transparent 80%)',
    'radial-gradient(42% 40% at 26% 78%, rgba(252, 181, 153, 0.14) 0%, transparent 82%)',
    '#d8f7d7',
  ],
  tones: {
    blue: 'radial-gradient(96% 84% at 32% 28%, rgba(206, 231, 255, 0.96) 0%, rgba(206, 231, 255, 0.58) 44%, transparent 82%), radial-gradient(60% 56% at 74% 70%, rgba(165, 215, 255, 0.52) 0%, transparent 76%)',
    pink: 'radial-gradient(92% 88% at 56% 42%, rgba(255, 150, 236, 0.9) 0%, rgba(255, 150, 236, 0.56) 44%, transparent 80%), radial-gradient(62% 58% at 24% 72%, rgba(255, 193, 245, 0.4) 0%, transparent 78%)',
    rose: 'radial-gradient(86% 82% at 70% 68%, rgba(255, 184, 224, 0.9) 0%, rgba(255, 184, 224, 0.5) 44%, transparent 80%), radial-gradient(58% 52% at 26% 30%, rgba(255, 154, 200, 0.34) 0%, transparent 76%)',
    yellow:
      'radial-gradient(80% 76% at 46% 70%, rgba(250, 255, 196, 0.82) 0%, rgba(250, 255, 196, 0.44) 42%, transparent 78%), radial-gradient(58% 52% at 72% 30%, rgba(255, 246, 184, 0.32) 0%, transparent 74%)',
    cyan: 'radial-gradient(84% 80% at 58% 34%, rgba(92, 228, 255, 0.86) 0%, rgba(92, 228, 255, 0.48) 44%, transparent 80%), radial-gradient(60% 54% at 30% 78%, rgba(154, 245, 255, 0.3) 0%, transparent 74%)',
    mint: 'radial-gradient(88% 84% at 72% 80%, rgba(203, 255, 205, 0.84) 0%, rgba(203, 255, 205, 0.46) 46%, transparent 82%), radial-gradient(58% 54% at 24% 26%, rgba(173, 255, 210, 0.3) 0%, transparent 74%)',
    peach:
      'radial-gradient(88% 84% at 30% 78%, rgba(251, 188, 157, 0.86) 0%, rgba(251, 188, 157, 0.46) 44%, transparent 80%), radial-gradient(62% 56% at 76% 28%, rgba(255, 164, 138, 0.3) 0%, transparent 74%)',
    cream:
      'radial-gradient(78% 74% at 44% 54%, rgba(255, 224, 197, 0.84) 0%, rgba(255, 224, 197, 0.4) 46%, transparent 78%), radial-gradient(56% 52% at 76% 72%, rgba(255, 237, 214, 0.28) 0%, transparent 72%)',
  },
};

// 레이어 프리셋: 서로 다른 transform-origin/물리값/위상값으로 군집 움직임을 방지합니다.
export const AURORA_LAYER_PRESETS: readonly AuroraLayerPreset[] = [
  {
    id: 'layer-blue',
    tone: 'blue',
    width: '112%',
    height: '96%',
    borderRadius: '20% 50% 30% 50%',
    transformOrigin: 'top left',
    motion: 'drift-dynamic',
    durationSec: 18,
    delaySec: -7,
    phaseOffset: 0.4,
    flowSpeed: 0.8,
    stretchX: 1.12,
    stretchY: 0.9,
    tiltDeg: 6,
    tiltYDeg: -4,
    blendMode: 'screen',
    physics: { parallax: 1.18, inertia: 0.1, rotationDir: 1 },
  },
  {
    id: 'layer-pink',
    tone: 'pink',
    width: '88%',
    height: '64%',
    borderRadius: '40% 30% 50% 60%',
    transformOrigin: 'bottom right',
    motion: 'drift-pulse',
    durationSec: 26,
    delaySec: -12,
    phaseOffset: 1.6,
    flowSpeed: 1.22,
    stretchX: 0.94,
    stretchY: 1.14,
    tiltDeg: -5,
    tiltYDeg: 3,
    blendMode: 'soft-light',
    physics: { parallax: 0.78, inertia: 0.15, rotationDir: -1 },
  },
  {
    id: 'layer-rose',
    tone: 'rose',
    width: '62%',
    height: '90%',
    borderRadius: '34% 36% 58% 48%',
    transformOrigin: '30% 70%',
    motion: 'drift-dynamic',
    durationSec: 22,
    delaySec: -16,
    phaseOffset: 2.4,
    flowSpeed: 1.06,
    stretchX: 1.2,
    stretchY: 0.86,
    tiltDeg: 7,
    tiltYDeg: -3,
    blendMode: 'screen',
    physics: { parallax: 0.98, inertia: 0.12, rotationDir: 1 },
  },
  {
    id: 'layer-yellow',
    tone: 'yellow',
    width: '46%',
    height: '38%',
    borderRadius: '54% 28% 36% 42%',
    transformOrigin: '65% 22%',
    motion: 'drift-gentle',
    durationSec: 48,
    delaySec: -22,
    phaseOffset: 3.8,
    flowSpeed: 0.56,
    stretchX: 0.92,
    stretchY: 1.08,
    tiltDeg: -3,
    tiltYDeg: 2,
    blendMode: 'soft-light',
    physics: { parallax: 0.38, inertia: 0.2, rotationDir: -1 },
  },
  {
    id: 'layer-cyan',
    tone: 'cyan',
    width: '98%',
    height: '84%',
    borderRadius: '30% 40% 20% 60%',
    transformOrigin: '18% 80%',
    motion: 'drift-pulse',
    durationSec: 32,
    delaySec: -10,
    phaseOffset: 4.4,
    flowSpeed: 1.34,
    stretchX: 1.16,
    stretchY: 0.9,
    tiltDeg: 4,
    tiltYDeg: -5,
    blendMode: 'screen',
    physics: { parallax: 1.08, inertia: 0.09, rotationDir: -1 },
  },
  {
    id: 'layer-mint',
    tone: 'mint',
    width: '56%',
    height: '76%',
    borderRadius: '22% 62% 38% 24%',
    transformOrigin: '80% 18%',
    motion: 'drift-gentle',
    durationSec: 40,
    delaySec: -19,
    phaseOffset: 5.2,
    flowSpeed: 0.7,
    stretchX: 1.04,
    stretchY: 0.98,
    tiltDeg: -4,
    tiltYDeg: 4,
    blendMode: 'soft-light',
    physics: { parallax: 0.56, inertia: 0.16, rotationDir: 1 },
  },
  {
    id: 'layer-peach',
    tone: 'peach',
    width: '74%',
    height: '50%',
    borderRadius: '28% 58% 42% 56%',
    transformOrigin: '42% 30%',
    motion: 'drift-pulse',
    durationSec: 28,
    delaySec: -14,
    phaseOffset: 6.1,
    flowSpeed: 1.18,
    stretchX: 1.08,
    stretchY: 0.94,
    tiltDeg: 5,
    tiltYDeg: -2,
    blendMode: 'screen',
    physics: { parallax: 0.84, inertia: 0.14, rotationDir: -1 },
  },
  {
    id: 'layer-cream',
    tone: 'cream',
    width: '36%',
    height: '34%',
    borderRadius: '35% 45% 50% 40%',
    transformOrigin: '12% 12%',
    motion: 'drift-gentle',
    durationSec: 60,
    delaySec: -27,
    phaseOffset: 7.4,
    flowSpeed: 0.48,
    stretchX: 0.88,
    stretchY: 1.16,
    tiltDeg: -6,
    tiltYDeg: 3,
    blendMode: 'soft-light',
    physics: { parallax: 0.28, inertia: 0.24, rotationDir: 1 },
  },
];

// 공통 물리 상수: Hook에서 레이어 위치와 필터 값을 계산할 때 사용합니다.
export const AURORA_PHYSICS = {
  // 60Hz 한 프레임에 목표 위치와의 거리를 몇 % 좁힐지. 0.06이면 약 0.3초 뒤처져 따라온다.
  stiffness: 0.06,
  // 포인터가 화면 끝(정규화 좌표 ±1)에 있을 때 parallax 1인 레이어가 밀리는 거리(px).
  pointerShiftPx: 60,
  // feDisplacementMap scale. 이전 버전에서 마우스가 없을 때의 값(상한 100)과 같다.
  displacementScale: 100,
} as const;

// 실험: 커서 주변만 더 세게 일렁이는 국소 뒤틀림.
// 레이어 묶음을 한 벌 더 그려 강한 displacement 필터를 걸고, 커서 둘레 원 안에서만 보이게 마스크한다.
export const AURORA_WARP = {
  // 마스크 원 반지름(px). 원 가장자리로 갈수록 투명해진다.
  radiusPx: 280,
  // 국소 뒤틀림 세기. 바탕 필터(100)보다 커야 커서 주변이 달라 보인다.
  displacementScale: 260,
  // 국소 묶음의 CSS blur(px). 바탕처럼 30을 주면 뒤틀림 결이 뭉개져서 원 안이 거의 안
  // 달라진다 (채널 차이 10 넘는 픽셀 0.5%). 10이면 물결 결이 눈에 보인다 (1.9%).
  blurPx: 10,
  // 바탕보다 조금 촘촘한 노이즈로 물결 결을 구분한다.
  baseFrequency: '0.014 0.022',
  // 프레임당 이동량(정규화 좌표)을 불투명도로 바꾸는 배율. 0.1/프레임이면 최대치.
  gain: 10,
  // 60Hz 한 프레임마다 남는 비율. 0.92면 마우스를 멈추고 약 0.5초 뒤 거의 사라진다.
  decay: 0.92,
  // 마스크 원이 커서를 따라가는 속도 (60Hz 한 프레임에 좁히는 비율).
  follow: 0.25,
} as const;
