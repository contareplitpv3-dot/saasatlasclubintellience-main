export function formatPrice(value: number, currency: 'USD' | 'BRL' | 'PTS' = 'USD', decimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  const formatted = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
  if (currency === 'BRL') return `R$ ${formatted}`;
  if (currency === 'PTS') return `${formatted} pts`;
  return `US$ ${formatted}`;
}

export function formatRawNumber(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatMoney(value: number, currency: 'USD' | 'BRL' = 'USD'): string {
  if (!Number.isFinite(value)) return '—';
  const prefix = currency === 'BRL' ? 'R$ ' : 'US$ ';
  const abs = Math.abs(value);
  const formatted = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return value < 0 ? `-${prefix}${formatted}` : `${prefix}${formatted}`;
}

export function formatCompactUsd(value: number | null): string {
  if (value === null || !Number.isFinite(value) || value <= 0) return 'N/D';
  if (value >= 1e9) return `US$ ${(value / 1e9).toFixed(1).replace('.', ',')} bi`;
  if (value >= 1e6) return `US$ ${(value / 1e6).toFixed(1).replace('.', ',')} mi`;
  if (value >= 1e3) return `US$ ${(value / 1e3).toFixed(0)} mil`;
  return `US$ ${value.toFixed(0)}`;
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diffMs / 60_000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h}h`;
  const d = Math.floor(h / 24);
  return `há ${d}d`;
}

export function calcTrialDay(trialStartedAt: string): { day: number; daysLeft: number } {
  const start = new Date(trialStartedAt).getTime();
  if (!Number.isFinite(start)) return { day: 1, daysLeft: 7 };
  const elapsedDays = Math.floor((Date.now() - start) / (24 * 3600_000));
  const day = Math.min(7, Math.max(1, elapsedDays + 1));
  const daysLeft = Math.max(0, 7 - elapsedDays);
  return { day, daysLeft };
}

export function exportJournalCsv(
  rows: Array<{
    symbol: string;
    direction: string;
    entryPrice: number;
    stopLoss: number;
    targetPrice: number;
    exitPrice?: number;
    positionSize: number;
    riskAmount: number;
    pnlAmount: number;
    status: string;
    openedAt: string;
    notes: string;
  }>
): void {
  const header = [
    'Data',
    'Ativo',
    'Direcao',
    'Entrada',
    'StopLoss',
    'Alvo',
    'Saida',
    'Tamanho',
    'Risco',
    'Resultado',
    'Status',
    'Notas',
  ];
  const csvRows = [
    header.join(';'),
    ...rows.map((r) =>
      [
        new Date(r.openedAt).toLocaleDateString('pt-BR'),
        r.symbol,
        r.direction,
        r.entryPrice,
        r.stopLoss,
        r.targetPrice,
        r.exitPrice ?? '',
        r.positionSize,
        r.riskAmount,
        r.pnlAmount,
        r.status,
        `"${String(r.notes || '').replace(/"/g, '""')}"`,
      ].join(';')
    ),
  ];
  const blob = new Blob([`\uFEFF${csvRows.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `atlas-club-diario-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
