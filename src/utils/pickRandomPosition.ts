import { PositionProps } from '../types';

function isOverlapping(
  x: number,
  y: number,
  size: number,
  positions: PositionProps[],
  padding: number,
  paddingFactor: number,
): boolean {
  return positions.some((pos) => {
    const otherSize = pos.size ?? size;
    const dynamicMinDistance =
      ((otherSize + size) / 2) * paddingFactor + padding;
    const dx = pos.x - x;
    const dy = pos.y - y;
    return dx * dx + dy * dy < dynamicMinDistance * dynamicMinDistance;
  });
}

function isOverlappingByDistance(
  x: number,
  y: number,
  positions: PositionProps[],
  minDistance: number,
) {
  return positions.some((pos) => {
    const dx = pos.x - x;
    const dy = pos.y - y;
    return dx * dx + dy * dy < minDistance * minDistance;
  });
}

function getZoneIndex(
  x: number,
  y: number,
  width: number,
  height: number,
  cols: number,
  rows: number,
) {
  const zoneWidth = width / cols;
  const zoneHeight = height / rows;
  const col = Math.min(cols - 1, Math.max(0, Math.floor(x / zoneWidth)));
  const row = Math.min(rows - 1, Math.max(0, Math.floor(y / zoneHeight)));
  return row * cols + col;
}

function pickLeastDenseZone(
  positions: PositionProps[],
  width: number,
  height: number,
) {
  const cols = 3;
  const rows = 2;
  const counts = new Array(cols * rows).fill(0);

  positions.forEach((pos) => {
    const index = getZoneIndex(pos.x, pos.y, width, height, cols, rows);
    counts[index] += 1;
  });

  const minCount = Math.min(...counts);
  const candidates: number[] = [];
  counts.forEach((count, index) => {
    if (count === minCount) candidates.push(index);
  });

  const chosen = candidates[Math.floor(Math.random() * candidates.length)] ?? 0;
  const zoneWidth = width / cols;
  const zoneHeight = height / rows;
  const col = chosen % cols;
  const row = Math.floor(chosen / cols);

  return {
    xMin: col * zoneWidth,
    xMax: (col + 1) * zoneWidth,
    yMin: row * zoneHeight,
    yMax: (row + 1) * zoneHeight,
  };
}

export function pickIconPosition(
  baseSize: number,
  maxWidth: number,
  maxHeight: number,
  positions: PositionProps[],
  minPadding = 20,
  paddingFactor = 0.5,
  maxAttempts = 30,
): PositionProps {
  const variance = baseSize === 300 ? 100 : 50;

  for (let i = 0; i < maxAttempts; i++) {
    const size =
      baseSize + Math.floor(Math.random() * (variance * 2 + 1)) - variance;
    const x = Math.random() * (maxWidth - size);
    const y = Math.random() * (maxHeight - size);

    if (!isOverlapping(x, y, size, positions, minPadding, paddingFactor)) {
      const pos = { x, y, size };
      positions.push(pos);
      return pos;
    }
  }

  // Fail-safe: 가장 덜 붐비는 구역에서 다시 생성 시도
  const zone = pickLeastDenseZone(positions, maxWidth, maxHeight);
  for (let i = 0; i < maxAttempts; i++) {
    const size =
      baseSize + Math.floor(Math.random() * (variance * 2 + 1)) - variance;
    const boundedXMax = Math.max(zone.xMin, zone.xMax - size);
    const boundedYMax = Math.max(zone.yMin, zone.yMax - size);
    const x = zone.xMin + Math.random() * Math.max(1, boundedXMax - zone.xMin);
    const y = zone.yMin + Math.random() * Math.max(1, boundedYMax - zone.yMin);

    if (!isOverlapping(x, y, size, positions, minPadding, paddingFactor)) {
      const pos = { x, y, size };
      positions.push(pos);
      return pos;
    }
  }

  const fallback = {
    x: zone.xMin,
    y: zone.yMin,
    size: baseSize,
  };
  positions.push(fallback);
  return fallback;
}

export function pickSparklePosition(
  xMax: number,
  yMax: number,
  positions: PositionProps[],
  minDistance: number,
  maxAttempts = 100,
): PositionProps {
  for (let i = 0; i < maxAttempts; i++) {
    const x = Math.random() * xMax;
    const y = Math.random() * yMax;

    if (!isOverlappingByDistance(x, y, positions, minDistance)) {
      const pos = { x, y };
      positions.push(pos);
      return pos;
    }
  }

  const pos = {
    x: Math.random() * xMax,
    y: Math.random() * yMax,
  };
  positions.push(pos);
  return pos;
}
