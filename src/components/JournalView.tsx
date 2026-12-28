import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Plus, Trash2, X } from 'lucide-react';
import type { JournalTrade, MarketAsset, UserProfile } from '../types';
import { exportJournalCsv, formatMoney } from '../utils/format';

type JournalViewProps = {
  profile: UserProfile;
  assets: MarketAsset[];
  trades: JournalTrade[];
  onAddTrade: (trade: Omit<JournalTrade, 'id'>) => void;
  onUpdateTrade: (id: string, updates: Partial<JournalTrade>) => void;
  onDeleteTrade: (id: string) => void;
};

export function JournalView({
  profile,
  assets,
  trades,
  onAddTrade,
  onUpdateTrade,
  onDeleteTrade,
}: JournalViewProps) {
  const [showNewForm, setShowNewForm] = useState(false);
  const [symbol, setSymbol] = useState('BTC/USD');
  const [direction, setDirection] = useState<'COMPRA' | 'VENDA'>('COMPRA');
  const [entryPrice, setEntryPrice] = useState('96800');
  const [stopLoss, setStopLoss] = useState('93900');
  const [targetPrice, setTargetPrice] = useState('100500');
  const [positionSize, setPositionSize] = useState('0.03');
  const [riskAmount, setRiskAmount] = useState(String((profile.bankroll * profile.riskPerTradePct) / 100));
  const [pnlAmount, setPnlAmount] = useState('0');
  const [status, setStatus] = useState<JournalTrade['status']>('ABERTA');
  const [notes, setNotes] = useState('');

  const metrics = useMemo(() => {
    const closed = trades.filter((t) => t.status !== 'ABERTA');
    const wins = closed.filter((t) => t.pnlAmount > 0);
    const losses = closed.filter((t) => t.pnlAmount < 0);
    const netPnl = closed.reduce((acc, t) => acc + t.pnlAmount, 0);
    const grossWin = wins.reduce((acc, t) => acc + t.pnlAmount, 0);
    const grossLoss = Math.abs(losses.reduce((acc, t) => acc + t.pnlAmount, 0));
    const winRate = closed.length > 0 ? (wins.length / closed.length) * 100 : 0;
    const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? 9.99 : 0;

    let running = profile.bankroll;
    const curve = [{ label: 'Início', equity: running }];
    [...closed].reverse().forEach((t, i) => {
      running += t.pnlAmount;
      curve.push({ label: `#${i + 1} ${t.symbol}`, equity: Number(running.toFixed(2)) });
    });

    return {
      total: trades.length,
      closedCount: closed.length,
      winRate,
      netPnl,
      profitFactor,
      curve,
    };
  }, [trades, profile.bankroll]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onAddTrade({
      symbol,
      direction,
      entryPrice: Number(entryPrice) || 0,
      stopLoss: Number(stopLoss) || 0,
      targetPrice: Number(targetPrice) || 0,
      positionSize: Number(positionSize) || 0,
      riskAmount: Number(riskAmount) || 0,
      pnlAmount: status === 'ABERTA' ? 0 : Number(pnlAmount) || 0,
      status,
      notes: notes.trim(),
      openedAt: new Date().toISOString(),
      closedAt: status === 'ABERTA' ? undefined : new Date().toISOString(),
    });
    setNotes('');
    setPnlAmount('0');
    setShowNewForm(false);
  };

  const quickClose = (trade: JournalTrade, outcome: 'GAIN' | 'LOSS' | 'BREAKEVEN') => {
    const suggestedPnl =
      outcome === 'GAIN'
        ? Math.abs(trade.riskAmount * 2)
        : outcome === 'LOSS'
        ? -Math.abs(trade.riskAmount)
        : 0;
    onUpdateTrade(trade.id, {
      status: outcome,
      pnlAmount: Number(suggestedPnl.toFixed(2)),
      closedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-zinc-100">Meu Diário de Operações</h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Acompanhe consistência, curva de capital e discipline o risco a cada execução.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={trades.length === 0}
            onClick={() => exportJournalCsv(trades)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/12 text-xs font-medium text-zinc-300 hover:bg-white/[0.05] disabled:opacity-40 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setShowNewForm(!showNewForm)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-yellow-400 text-[#0A0A0B] text-xs font-semibold hover:bg-yellow-300 whitespace-nowrap cursor-pointer"
          >
            {showNewForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{showNewForm ? 'Fechar' : 'Nova operação'}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#111114] border border-white/[0.07] rounded-xl p-5">
          <p className="text-xs text-zinc-400">Resultado líquido</p>
          <p
            className={`text-2xl font-mono font-semibold tabular-nums mt-1.5 ${
              metrics.netPnl > 0 ? 'text-emerald-400' : metrics.netPnl < 0 ? 'text-rose-400' : 'text-zinc-100'
            }`}
          >
            {metrics.netPnl > 0 ? '+' : ''}
            {formatMoney(metrics.netPnl, profile.currency)}
          </p>
        </div>
        <div className="bg-[#111114] border border-white/[0.07] rounded-xl p-5">
          <p className="text-xs text-zinc-400">Taxa de acerto</p>
          <p className="text-2xl font-mono font-semibold tabular-nums text-zinc-100 mt-1.5">
            {metrics.winRate.toFixed(1)}%
          </p>
        </div>
        <div className="bg-[#111114] border border-white/[0.07] rounded-xl p-5">
          <p className="text-xs text-zinc-400">Fator de lucro</p>
          <p className="text-2xl font-mono font-semibold tabular-nums text-yellow-400 mt-1.5">
            {metrics.profitFactor.toFixed(2)}
          </p>
        </div>
        <div className="bg-[#111114] border border-white/[0.07] rounded-xl p-5">
          <p className="text-xs text-zinc-400">Operações registradas</p>
          <p className="text-2xl font-mono font-semibold tabular-nums text-zinc-100 mt-1.5">
            {metrics.total}
          </p>
        </div>
      </div>

      {/* Add form */}
      {showNewForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-[#111114] border border-yellow-400/30 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-sm font-semibold text-zinc-100">Registrar execução manual</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Ativo</label>
              <select
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100"
              >
                {assets.map((a) => (
                  <option key={a.symbol} value={a.symbol}>
                    {a.symbol}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Direção</label>
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as 'COMPRA' | 'VENDA')}
                className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100"
              >
                <option value="COMPRA">Compra</option>
                <option value="VENDA">Venda</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as JournalTrade['status'])}
                className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100"
              >
                <option value="ABERTA">Aberta</option>
                <option value="GAIN">Gain (Lucro)</option>
                <option value="LOSS">Loss (Stop)</option>
                <option value="BREAKEVEN">Breakeven (0x0)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Resultado ({profile.currency})</label>
              <input
                type="number"
                step="any"
                disabled={status === 'ABERTA'}
                value={pnlAmount}
                onChange={(e) => setPnlAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs font-mono text-zinc-100 disabled:opacity-40"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Entrada</label>
              <input
                type="number"
                step="any"
                value={entryPrice}
                onChange={(e) => setEntryPrice(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs font-mono text-zinc-100"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Stop Loss</label>
              <input
                type="number"
                step="any"
                value={stopLoss}
                onChange={(e) => setStopLoss(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs font-mono text-zinc-100"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Alvo</label>
              <input
                type="number"
                step="any"
                value={targetPrice}
                onChange={(e) => setTargetPrice(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs font-mono text-zinc-100"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Risco ({profile.currency})</label>
              <input
                type="number"
                step="any"
                value={riskAmount}
                onChange={(e) => setRiskAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs font-mono text-zinc-100"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Tamanho / Lote</label>
              <input
                type="number"
                step="any"
                value={positionSize}
                onChange={(e) => setPositionSize(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs font-mono text-zinc-100"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[11px] text-zinc-400 mb-1">Observações / Racional</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex: Executei após confirmação do consenso e validação do concierge."
                className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="px-4 py-2 text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-yellow-400 text-[#0A0A0B] text-xs font-semibold hover:bg-yellow-300 cursor-pointer"
            >
              Salvar no Diário
            </button>
          </div>
        </form>
      )}

      {/* Equity Curve */}
      {metrics.curve.length > 1 && (
        <div className="bg-[#111114] border border-white/[0.07] rounded-xl p-6 space-y-3">
          <h3 className="text-sm font-semibold text-zinc-100">Curva de capital</h3>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={metrics.curve} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="equityGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#FACC15" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#FACC15" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#71717A' }} axisLine={false} tickLine={false} />
                <YAxis
                  domain={['auto', 'auto']}
                  tick={{ fontSize: 10, fill: '#71717A', fontFamily: 'Poppins, sans-serif' }}
                  axisLine={false}
                  tickLine={false}
                  width={64}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#111114',
                    borderColor: 'rgba(255,255,255,0.12)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontFamily: 'Poppins, sans-serif',
                  }}
                  formatter={(v) => [formatMoney(Number(v), profile.currency), 'Capital']}
                />
                <Area type="monotone" dataKey="equity" stroke="#FACC15" strokeWidth={2} fill="url(#equityGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Journal Table */}
      <div className="bg-[#111114] border border-white/[0.07] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.07] text-[11px] font-medium text-zinc-500">
                <th className="py-3 pl-5 pr-3">Data</th>
                <th className="py-3 px-3">Ativo</th>
                <th className="py-3 px-3">Direção</th>
                <th className="py-3 px-3 text-right">Entrada</th>
                <th className="py-3 px-3 text-right">Stop</th>
                <th className="py-3 px-3 text-right">Alvo</th>
                <th className="py-3 px-3 text-right">Resultado</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 pl-3 pr-5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-xs">
              {trades.map((t) => (
                <tr key={t.id} className="h-12 hover:bg-white/[0.025]">
                  <td className="pl-5 pr-3 py-2 font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                    {new Date(t.openedAt).toLocaleDateString('pt-BR')}
                  </td>
                  <td className="px-3 py-2 font-semibold text-zinc-100 whitespace-nowrap">{t.symbol}</td>
                  <td className={`px-3 py-2 font-medium whitespace-nowrap ${t.direction === 'COMPRA' ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {t.direction === 'COMPRA' ? 'Compra' : 'Venda'}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-zinc-200">{t.entryPrice}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-400">{t.stopLoss}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-400">{t.targetPrice}</td>
                  <td
                    className={`px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap ${
                      t.pnlAmount > 0 ? 'text-emerald-400' : t.pnlAmount < 0 ? 'text-rose-400' : 'text-zinc-400'
                    }`}
                  >
                    {t.status === 'ABERTA' ? '—' : formatMoney(t.pnlAmount, profile.currency)}
                  </td>
                  <td className="px-3 py-2 text-zinc-300 whitespace-nowrap">
                    {t.status === 'ABERTA'
                      ? 'Aberta'
                      : t.status === 'GAIN'
                      ? 'Gain'
                      : t.status === 'LOSS'
                      ? 'Loss'
                      : '0x0'}
                  </td>
                  <td className="pl-3 pr-5 py-2 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      {t.status === 'ABERTA' && (
                        <>
                          <button
                            type="button"
                            onClick={() => quickClose(t, 'GAIN')}
                            className="text-emerald-400 hover:text-emerald-300 font-medium cursor-pointer"
                          >
                            Gain
                          </button>
                          <button
                            type="button"
                            onClick={() => quickClose(t, 'LOSS')}
                            className="text-rose-400 hover:text-rose-300 font-medium cursor-pointer"
                          >
                            Loss
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteTrade(t.id)}
                        aria-label="Excluir registro"
                        className="p-1 text-zinc-500 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {trades.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-12 px-4 text-center text-zinc-500">
                    Seu diário está vazio. Registre sua primeira operação pela Calculadora de Trava de Risco ou pelo botão Nova operação acima.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
