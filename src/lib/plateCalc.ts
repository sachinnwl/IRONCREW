export interface PlateItem {
  weight: number;
  count: number;
}

export interface PlateLoadResult {
  barWeight: number;
  targetWeight: number;
  eachSideTarget: number;
  eachSideLoaded: number;
  totalLoaded: number;
  remainderPerSide: number;
  isExact: boolean;
  platesPerSide: PlateItem[];
  expandedSide: number[];
}

const KG_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];
const LB_PLATES = [45, 35, 25, 10, 5, 2.5];

export function calculateBarbellLoad(
  targetWeight: number,
  barWeight: number,
  unit: 'kg' | 'lb',
): PlateLoadResult {
  const safeTarget = Math.max(0, Number.isFinite(targetWeight) ? targetWeight : 0);
  const safeBar = Math.max(0, barWeight);
  const available = unit === 'lb' ? LB_PLATES : KG_PLATES;

  const eachSideTarget = Math.max(0, (safeTarget - safeBar) / 2);
  let remaining = Math.round(eachSideTarget * 1000) / 1000;
  const platesPerSide: PlateItem[] = [];
  const expandedSide: number[] = [];

  for (const plate of available) {
    if (remaining + 0.0001 < plate) continue;
    const count = Math.floor((remaining + 0.0001) / plate);
    if (count > 0) {
      platesPerSide.push({ weight: plate, count });
      for (let i = 0; i < count; i++) expandedSide.push(plate);
      remaining = Math.round((remaining - count * plate) * 1000) / 1000;
    }
  }

  const eachSideLoaded = Math.round((eachSideTarget - remaining) * 100) / 100;
  const totalLoaded = Math.round((safeBar + eachSideLoaded * 2) * 100) / 100;
  const isExact = Math.abs(remaining) < 0.01 && safeTarget >= safeBar;

  return {
    barWeight: safeBar,
    targetWeight: safeTarget,
    eachSideTarget: Math.round(eachSideTarget * 100) / 100,
    eachSideLoaded,
    totalLoaded,
    remainderPerSide: Math.max(0, Math.round(remaining * 100) / 100),
    isExact,
    platesPerSide,
    expandedSide,
  };
}

export function getPlateVisual(weight: number, unit: 'kg' | 'lb'): {
  height: number;
  width: number;
  fill: string;
  stroke: string;
} {
  const normalized = unit === 'lb' ? weight / 2.2046 : weight;
  if (normalized >= 24) {
    return { height: 108, width: 16, fill: '#333344', stroke: '#4A4A62' };
  }
  if (normalized >= 19) {
    return { height: 102, width: 14, fill: 'var(--ic-emerald)', stroke: '#00C488' };
  }
  if (normalized >= 14) {
    return { height: 92, width: 13, fill: '#E2E4EB', stroke: '#F4F4F6' };
  }
  if (normalized >= 9) {
    return { height: 80, width: 12, fill: '#6E7087', stroke: '#8E8EA0' };
  }
  if (normalized >= 4.5) {
    return { height: 64, width: 10, fill: '#2B2B3D', stroke: '#45455C' };
  }
  return { height: 48, width: 8, fill: 'var(--ic-emerald)', stroke: '#00B87D' };
}
