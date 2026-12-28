import type { MarketAsset } from '../types';

export type ConsensusTier =
  | 'Excelente'
  | 'Ótima'
  | 'Boa'
  | 'Razoável'
  | 'Moderada'
  | 'Atenção'
  | 'Crítica';

export const CONSENSUS_TIERS: Array<'Todos' | ConsensusTier> = [
  'Todos',
  'Excelente',
  'Ótima',
  'Boa',
  'Razoável',
  'Moderada',
  'Atenção',
  'Crítica',
];

export function getConsensusIndex(scorePct: number): number {
  const clamped = Math.max(0, Math.min(100, scorePct));
  return Number((clamped / 10).toFixed(2));
}

export function formatConsensusIndex(index: number): string {
  return index.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function getConsensusTier(index: number): ConsensusTier {
  if (index >= 8.5) return 'Excelente';
  if (index >= 7.6) return 'Ótima';
  if (index >= 6.8) return 'Boa';
  if (index >= 6.0) return 'Razoável';
  if (index >= 5.2) return 'Moderada';
  if (index >= 4.2) return 'Atenção';
  return 'Crítica';
}

export function getTierStyles(tier: ConsensusTier): {
  text: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  cardGlow: string;
} {
  switch (tier) {
    case 'Excelente':
      return {
        text: 'text-emerald-400',
        badgeBg: 'bg-emerald-500/15',
        badgeText: 'text-emerald-300',
        badgeBorder: 'border-emerald-400/45',
        cardGlow: 'border-emerald-400/50 shadow-[0_0_32px_rgba(16,185,129,0.12)]',
      };
    case 'Ótima':
      return {
        text: 'text-emerald-400',
        badgeBg: 'bg-emerald-500/12',
        badgeText: 'text-emerald-300',
        badgeBorder: 'border-emerald-400/35',
        cardGlow: 'border-emerald-400/35 shadow-[0_0_24px_rgba(16,185,129,0.08)]',
      };
    case 'Boa':
      return {
        text: 'text-lime-400',
        badgeBg: 'bg-lime-500/12',
        badgeText: 'text-lime-300',
        badgeBorder: 'border-lime-400/30',
        cardGlow: 'border-lime-400/30',
      };
    case 'Razoável':
      return {
        text: 'text-yellow-400',
        badgeBg: 'bg-yellow-400/12',
        badgeText: 'text-yellow-300',
        badgeBorder: 'border-yellow-400/30',
        cardGlow: 'border-yellow-400/30',
      };
    case 'Moderada':
      return {
        text: 'text-amber-400',
        badgeBg: 'bg-amber-500/12',
        badgeText: 'text-amber-300',
        badgeBorder: 'border-amber-400/30',
        cardGlow: 'border-amber-400/30',
      };
    case 'Atenção':
      return {
        text: 'text-orange-400',
        badgeBg: 'bg-orange-500/12',
        badgeText: 'text-orange-300',
        badgeBorder: 'border-orange-400/30',
        cardGlow: 'border-orange-400/30',
      };
    case 'Crítica':
      return {
        text: 'text-rose-400',
        badgeBg: 'bg-rose-500/12',
        badgeText: 'text-rose-300',
        badgeBorder: 'border-rose-400/30',
        cardGlow: 'border-rose-400/30',
      };
  }
}

export function getConsensusBreakdown(asset: MarketAsset) {
  const tech = asset.technicals;
  if (tech && tech.consensusKind === 'analistas' && (tech.analystTotal ?? 0) > 0) {
    const buyCount = tech.analystBuy ?? 0;
    const holdCount = tech.analystHold ?? 0;
    const sellCount = tech.analystSell ?? 0;
    const total = Math.max(1, buyCount + holdCount + sellCount);
    return {
      total,
      buyCount,
      holdCount,
      sellCount,
      buyPct: Math.round((buyCount / total) * 100),
      holdPct: Math.round((holdCount / total) * 100),
      sellPct: Math.round((sellCount / total) * 100),
      kind: 'analistas' as const,
      unitLabel: `${total} analistas Wall St.`,
    };
  }

  if (tech) {
    const buyCount = tech.buyCount;
    const holdCount = tech.neutralCount;
    const sellCount = tech.sellCount;
    const total = Math.max(1, buyCount + holdCount + sellCount);
    return {
      total,
      buyCount,
      holdCount,
      sellCount,
      buyPct: Math.round((buyCount / total) * 100),
      holdPct: Math.round((holdCount / total) * 100),
      sellPct: Math.round((sellCount / total) * 100),
      kind: 'tecnico' as const,
      unitLabel: `${total} indicadores técnicos`,
    };
  }

  const total = Math.max(
    1,
    asset.sourcesAgreeing + asset.sourcesNeutral + asset.sourcesDiverging
  );
  const buyCount =
    asset.consensusBias === 'VENDA' ? asset.sourcesDiverging : asset.sourcesAgreeing;
  const sellCount =
    asset.consensusBias === 'VENDA' ? asset.sourcesAgreeing : asset.sourcesDiverging;
  const holdCount = asset.sourcesNeutral;

  return {
    total,
    buyCount,
    holdCount,
    sellCount,
    buyPct: Math.round((buyCount / total) * 100),
    holdPct: Math.round((holdCount / total) * 100),
    sellPct: Math.round((sellCount / total) * 100),
    kind: 'tecnico' as const,
    unitLabel: `${total} indicadores`,
  };
}

/**
 * Returns real Wall Street analyst target upside/downside percentage when available,
 * or null for assets without analyst target prices (never invents fake upside).
 */
export function getAssetPotentialPct(asset: MarketAsset): number | null {
  if (
    typeof asset.technicals?.targetMeanPrice === 'number' &&
    asset.technicals.targetMeanPrice > 0 &&
    asset.price > 0
  ) {
    return Number((((asset.technicals.targetMeanPrice - asset.price) / asset.price) * 100).toFixed(2));
  }
  if (
    asset.technicals &&
    typeof asset.potentialPct === 'number' &&
    Number.isFinite(asset.potentialPct) &&
    asset.technicals.consensusKind === 'analistas'
  ) {
    return asset.potentialPct;
  }
  return null;
}

/**
 * Real distance to SMA 200 (%) for non-equity assets without analyst targets.
 */
export function getSma200DistancePct(asset: MarketAsset): number | null {
  const sma = asset.technicals?.sma200;
  if (typeof sma === 'number' && sma > 0 && asset.price > 0) {
    return Number((((asset.price - sma) / sma) * 100).toFixed(2));
  }
  return null;
}
