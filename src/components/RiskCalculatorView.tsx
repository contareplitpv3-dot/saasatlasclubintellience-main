import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  HeadphonesIcon,
  Save,
} from 'lucide-react';
import type { MarketAsset, UserProfile } from '../types';
import { formatMoney, formatPrice } from '../utils/format';

export type CalculatorPreset = {
  symbol: string;
  direction: 'COMPRA' | 'VENDA';
  entryPrice: number;
  stopLoss: number;
  targetPrice: number;
};

type RiskCalculatorViewProps = {
  profile: UserProfile;
  assets: MarketAsset[];
  preset: CalculatorPreset | null;
  onSaveProfileRisk: (updates: Pick<UserProfile, 'bankroll' | 'currency' | 'riskPerTradePct'>) => void;
  onLogTrade: (trade: {
    symbol: string;
    direction: 'COMPRA' | 'VENDA';
    entryPrice: number;
    stopLoss: number;
    targetPrice: number;
    positionSize: number;
    riskAmount: number;
    notes: string;
  }) => void;
  onValidateWithConcierge: (context: string, symbol: string) => void;
};

export function RiskCalculatorView({
  profile,
  assets,
  preset,
  onSaveProfileRisk,
  onLogTrade,
  onValidateWithConcierge,
}: RiskCalculatorViewProps) {
  const [bankroll, setBankroll] = useState(String(profile.bankroll));
  const [currency, setCurrency] = useState<'USD' | 'BRL'>(profile.currency);
  const [riskPct, setRiskPct] = useState(String(profile.riskPerTradePct));
  const defaultAsset = assets.find((a) => a.symbol === (preset?.symbol || 'BTC/USD')) || assets[0];
  const [symbol, setSymbol] = useState(preset?.symbol || defaultAsset?.symbol || 'BTC/USD');
  const [direction, setDirection] = useState<'COMPRA' | 'VENDA'>(preset?.direction || 'COMPRA');
  const [entryPrice, setEntryPrice] = useState(
    String(preset?.entryPrice ?? (defaultAsset ? defaultAsset.price.toFixed(defaultAsset.decimals) : 100))
  );
  const [stopLoss, setStopLoss] = useState(
    String(preset?.stopLoss ?? (defaultAsset ? (defaultAsset.price * 0.97).toFixed(defaultAsset.decimals) : 97))
  );
  const [targetPrice, setTargetPrice] = useState(
    String(preset?.targetPrice ?? (defaultAsset ? (defaultAsset.price * 1.06).toFixed(defaultAsset.decimals) : 106))
  );
  const [savedFeedback, setSavedFeedback] = useState('');
  const userTouchedRef = useRef(false);

  useEffect(() => {
    if (!preset) return;
    userTouchedRef.current = true;
    setSymbol(preset.symbol);
    setDirection(preset.direction);
    setEntryPrice(String(preset.entryPrice));
    setStopLoss(String(preset.stopLoss));
    setTargetPrice(String(preset.targetPrice));
  }, [preset]);

  useEffect(() => {
    if (preset || userTouchedRef.current) return;
    const match = assets.find((a) => a.symbol === symbol);
    if (!match || match.dataStatus !== 'live') return;
    const dec = match.decimals;
    const entry = match.price;
    const stop = direction === 'COMPRA' ? entry * 0.97 : entry * 1.03;
    const tp = direction === 'COMPRA' ? entry * 1.06 : entry * 0.94;
    setEntryPrice(entry.toFixed(dec));
    setStopLoss(stop.toFixed(dec));
    setTargetPrice(tp.toFixed(dec));
  }, [assets, symbol, direction, preset]);

  const handleAssetPick = (sym: string) => {
    userTouchedRef.current = true;
    setSymbol(sym);
    const match = assets.find((a) => a.symbol === sym);
    if (!match) return;
    const dec = match.decimals;
    const entry = match.price;
    const stop = direction === 'COMPRA' ? entry * 0.975 : entry * 1.025;
    const tp = direction === 'COMPRA' ? entry * 1.055 : entry * 0.945;
    setEntryPrice(entry.toFixed(dec));
    setStopLoss(stop.toFixed(dec));
    setTargetPrice(tp.toFixed(dec));
  };

  const calc = useMemo(() => {
    const b = Math.max(0, Number(bankroll) || 0);
    const r = Math.max(0.05, Math.min(20, Number(riskPct) || 1));
    const entry = Number(entryPrice) || 0;
    const stop = Number(stopLoss) || 0;
    const target = Number(targetPrice) || 0;

    const maxLoss = (b * r) / 100;
    const stopDistance = Math.abs(entry - stop);
    const targetDistance = Math.abs(target - entry);
    const stopPct = entry > 0 ? (stopDistance / entry) * 100 : 0;
    const positionUnits = stopDistance > 0 ? maxLoss / stopDistance : 0;
    const notionalValue = positionUnits * entry;
    const leverageRequired = b > 0 ? notionalValue / b : 0;
    const potentialProfit = positionUnits * targetDistance;
    const rrRatio = stopDistance > 0 ? targetDistance / stopDistance : 0;

    const directionError =
      direction === 'COMPRA'
        ? stop >= entry || target <= entry
        : stop <= entry || target >= entry;

    const status: 'SEGURO' | 'ATENCAO' | 'INVALIDO' =
      entry <= 0 || stop <= 0 || stopDistance === 0 || directionError
        ? 'INVALIDO'
        : r > 2.5 || rrRatio < 1.5 || leverageRequired > 15
        ? 'ATENCAO'
        : 'SEGURO';

    return {
      b,
      r,
      entry,
      stop,
      target,
      maxLoss,
      stopDistance,
      stopPct,
      positionUnits,
      notionalValue,
      leverageRequired,
      potentialProfit,
      rrRatio,
      directionError,
      status,
    };
  }, [bankroll, riskPct, entryPrice, stopLoss, targetPrice, direction]);

  const handleSaveDefault = () => {
    onSaveProfileRisk({
      bankroll: Math.max(100, Number(bankroll) || 10000),
      currency,
      riskPerTradePct: Math.max(0.1, Math.min(10, Number(riskPct) || 1)),
    });
    setSavedFeedback('Gestão salva no seu perfil.');
    setTimeout(() => setSavedFeedback(''), 3000);
  };

  const handleLog = () => {
    if (calc.status === 'INVALIDO') return;
    onLogTrade({
      symbol,
      direction,
      entryPrice: calc.entry,
      stopLoss: calc.stop,
      targetPrice: calc.target,
      positionSize: Number(calc.positionUnits.toFixed(4)),
      riskAmount: Number(calc.maxLoss.toFixed(2)),
      notes: `Calculado com Trava de Risco (${calc.r}% · R:R 1:${calc.rrRatio.toFixed(2)})`,
    });
    setSavedFeedback('Operação registrada no Meu Diário.');
    setTimeout(() => setSavedFeedback(''), 3000);
  };

  const selectedAsset = assets.find((a) => a.symbol === symbol);
  const dec = selectedAsset?.decimals ?? (calc.entry < 10 ? 4 : 2);
  const assetCur = selectedAsset?.currency ?? currency;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Input Panel */}
      <section className="lg:col-span-6 bg-[#111114] border border-white/[0.07] rounded-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">Parâmetros da Trava de Risco</h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Defina entrada, stop e alvo antes de abrir qualquer ordem na corretora.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSaveDefault}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-yellow-400 hover:text-yellow-300 whitespace-nowrap cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Salvar padrão</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label className="block text-xs text-zinc-400 mb-1.5">Banca total</label>
            <input
              type="number"
              min={1}
              value={bankroll}
              onChange={(e) => setBankroll(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0A0A0B] border border-white/10 font-mono tabular-nums text-sm text-zinc-100 focus:outline-none focus:border-yellow-400"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Moeda</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as 'USD' | 'BRL')}
              className="w-full px-3 py-2.5 rounded-lg bg-[#0A0A0B] border border-white/10 text-sm text-zinc-100 focus:outline-none focus:border-yellow-400"
            >
              <option value="USD">USD</option>
              <option value="BRL">BRL</option>
            </select>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label className="text-zinc-400">Risco máximo por operação (%)</label>
            <span className="font-mono tabular-nums text-yellow-400">
              {formatMoney(calc.maxLoss, currency)}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {[0.5, 1, 1.5, 2].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setRiskPct(String(v))}
                className={`py-2 rounded-lg border text-xs font-mono tabular-nums cursor-pointer transition-colors ${
                  Number(riskPct) === v
                    ? 'bg-yellow-400/15 border-yellow-400 text-yellow-300'
                    : 'bg-[#0A0A0B] border-white/10 text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {v}%
              </button>
            ))}
            <input
              type="number"
              step="0.1"
              min="0.1"
              max="20"
              value={riskPct}
              onChange={(e) => setRiskPct(e.target.value)}
              aria-label="Risco customizado"
              className="px-2 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs font-mono tabular-nums text-center text-zinc-100 focus:outline-none focus:border-yellow-400"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/[0.06]">
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Ativo</label>
            <select
              value={symbol}
              onChange={(e) => handleAssetPick(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[#0A0A0B] border border-white/10 text-sm text-zinc-100 focus:outline-none focus:border-yellow-400"
            >
              {assets.map((a) => (
                <option key={a.symbol} value={a.symbol}>
                  {a.symbol} — {a.displayName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Direção</label>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0A0A0B] border border-white/10">
              {(['COMPRA', 'VENDA'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDirection(d)}
                  className={`py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    direction === d
                      ? d === 'COMPRA'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-rose-500/20 text-rose-300'
                      : 'text-zinc-500 hover:text-zinc-200'
                  }`}
                >
                  {d === 'COMPRA' ? 'Compra' : 'Venda'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Entrada</label>
            <input
              type="number"
              step="any"
              value={entryPrice}
              onChange={(e) => {
                userTouchedRef.current = true;
                setEntryPrice(e.target.value);
              }}
              className="w-full px-3 py-2.5 rounded-lg bg-[#0A0A0B] border border-white/10 font-mono tabular-nums text-sm text-zinc-100 focus:outline-none focus:border-yellow-400"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Stop Loss</label>
            <input
              type="number"
              step="any"
              value={stopLoss}
              onChange={(e) => {
                userTouchedRef.current = true;
                setStopLoss(e.target.value);
              }}
              className="w-full px-3 py-2.5 rounded-lg bg-[#0A0A0B] border border-white/10 font-mono tabular-nums text-sm text-rose-300 focus:outline-none focus:border-rose-400"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Alvo (TP)</label>
            <input
              type="number"
              step="any"
              value={targetPrice}
              onChange={(e) => {
                userTouchedRef.current = true;
                setTargetPrice(e.target.value);
              }}
              className="w-full px-3 py-2.5 rounded-lg bg-[#0A0A0B] border border-white/10 font-mono tabular-nums text-sm text-emerald-300 focus:outline-none focus:border-emerald-400"
            />
          </div>
        </div>

        {savedFeedback && (
          <p className="text-xs text-emerald-400 font-medium">{savedFeedback}</p>
        )}
      </section>

      {/* Output Panel */}
      <section className="lg:col-span-6 bg-[#111114] border border-white/[0.07] rounded-xl p-6 space-y-6">
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-white/[0.07]">
          <div>
            <p className="text-xs text-zinc-400">Tamanho ideal da posição</p>
            <p className="text-3xl font-mono font-semibold tabular-nums text-zinc-100 mt-1">
              {calc.status === 'INVALIDO'
                ? '—'
                : `${calc.positionUnits.toLocaleString('pt-BR', {
                    maximumFractionDigits: calc.positionUnits < 1 ? 4 : 2,
                  })} un.`}
            </p>
            <p className="text-xs text-zinc-500 font-mono tabular-nums mt-1">
              Exposição nocional: {calc.status === 'INVALIDO' ? '—' : formatMoney(calc.notionalValue, currency)}
            </p>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 text-xs font-medium shrink-0 ${
              calc.status === 'SEGURO'
                ? 'text-emerald-400'
                : calc.status === 'ATENCAO'
                ? 'text-amber-400'
                : 'text-rose-400'
            }`}
          >
            {calc.status === 'SEGURO' ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <AlertTriangle className="w-4 h-4" />
            )}
            <span>
              {calc.status === 'SEGURO'
                ? 'Dentro da trava'
                : calc.status === 'ATENCAO'
                ? 'Revisar parâmetro'
                : 'Níveis inválidos'}
            </span>
          </div>
        </div>

        {calc.directionError && (
          <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-4 py-3">
            {direction === 'COMPRA'
              ? 'Em uma operação de COMPRA, o Stop Loss precisa ficar abaixo da entrada e o Alvo acima da entrada.'
              : 'Em uma operação de VENDA, o Stop Loss precisa ficar acima da entrada e o Alvo abaixo da entrada.'}
          </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div className="p-4 rounded-lg bg-[#0C0C0F] border border-white/[0.06]">
            <p className="text-xs text-zinc-500">Perda máxima se stopar</p>
            <p className="text-lg font-mono font-semibold tabular-nums text-rose-400 mt-1">
              -{formatMoney(calc.maxLoss, currency)}
            </p>
            <p className="text-[11px] font-mono text-zinc-500 mt-0.5">
              Distância stop: {calc.stopPct.toFixed(2)}%
            </p>
          </div>

          <div className="p-4 rounded-lg bg-[#0C0C0F] border border-white/[0.06]">
            <p className="text-xs text-zinc-500">Retorno potencial no alvo</p>
            <p className="text-lg font-mono font-semibold tabular-nums text-emerald-400 mt-1">
              {calc.status === 'INVALIDO' ? '—' : `+${formatMoney(calc.potentialProfit, currency)}`}
            </p>
            <p className="text-[11px] font-mono text-zinc-500 mt-0.5">
              Risco/Retorno: {calc.status === 'INVALIDO' ? '—' : `1:${calc.rrRatio.toFixed(2)}`}
            </p>
          </div>
        </div>

        {/* R:R Gauge */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Proporção Risco × Retorno</span>
            <span className="font-mono tabular-nums text-zinc-200">
              Alavancagem efetiva: {calc.leverageRequired.toFixed(2)}x
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-[#0A0A0B] border border-white/[0.06]">
            <div
              className="bg-rose-500/80 h-full transition-all duration-300"
              style={{
                width:
                  calc.rrRatio > 0 ? `${Math.min(70, (1 / (1 + calc.rrRatio)) * 100)}%` : '50%',
              }}
            />
            <div className="bg-emerald-500/80 h-full flex-1" />
          </div>
          <p className="text-xs text-zinc-500 leading-relaxed">
            {calc.status === 'SEGURO'
              ? 'Esta configuração respeita a proteção recomendada pela mesa (risco controlado e assimetria favorável).'
              : calc.status === 'ATENCAO'
              ? 'Considere reduzir o risco para até 1,5% ou buscar relação risco/retorno mínima de 1:1,5 antes de executar.'
              : 'Ajuste entrada, stop loss e alvo para visualizar os cálculos finais.'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-2 border-t border-white/[0.07]">
          <button
            type="button"
            disabled={calc.status === 'INVALIDO'}
            onClick={handleLog}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-yellow-400 text-[#0A0A0B] text-xs font-semibold hover:bg-yellow-300 transition-colors disabled:opacity-40 cursor-pointer"
          >
            <BookOpen className="w-4 h-4" />
            <span>Registrar no Diário</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onValidateWithConcierge(
                `Ordem simulada: ${direction} em ${symbol} | Entrada ${formatPrice(
                  calc.entry,
                  assetCur,
                  dec
                )} | Stop ${formatPrice(calc.stop, assetCur, dec)} | Alvo ${formatPrice(
                  calc.target,
                  assetCur,
                  dec
                )} | Tamanho ${calc.positionUnits.toFixed(4)} un. | Risco ${formatMoney(
                  calc.maxLoss,
                  currency
                )} (${calc.r}%) | R:R 1:${calc.rrRatio.toFixed(2)}.`,
                symbol
              )
            }
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-white/12 text-zinc-200 text-xs font-medium hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            <HeadphonesIcon className="w-4 h-4" />
            <span>Validar c/ Concierge</span>
          </button>
        </div>
      </section>
    </div>
  );
}
