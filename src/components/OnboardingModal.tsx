import { useState } from 'react';
import { ArrowRight, Check, X } from 'lucide-react';
import type { AssetClass, UserProfile } from '../types';
import { AtlasLogo } from './AtlasLogo';

type OnboardingModalProps = {
  open: boolean;
  initialProfile: UserProfile;
  onComplete: (updates: Partial<UserProfile>) => void;
  onClose: () => void;
};

const MARKETS: AssetClass[] = [
  'Criptomoedas',
  'Forex & Moedas',
  'Ouro & Commodities',
  'Ações EUA',
  'Índices Globais',
  'ETFs',
];

export function OnboardingModal({
  open,
  initialProfile,
  onComplete,
  onClose,
}: OnboardingModalProps) {
  const [step, setStep] = useState(1);
  const [name, setName] = useState(initialProfile.name === 'Membro Atlas Club' ? '' : initialProfile.name);
  const [email, setEmail] = useState(initialProfile.email);
  const [bankroll, setBankroll] = useState(String(initialProfile.bankroll));
  const [currency, setCurrency] = useState<'USD' | 'BRL'>(initialProfile.currency);
  const [riskPct, setRiskPct] = useState(initialProfile.riskPerTradePct);
  const [experienceLevel, setExperienceLevel] = useState<UserProfile['experienceLevel']>(
    initialProfile.experienceLevel
  );
  const [selectedMarkets, setSelectedMarkets] = useState<AssetClass[]>(
    initialProfile.favoriteMarkets
  );

  if (!open) return null;

  const toggleMarket = (m: AssetClass) => {
    setSelectedMarkets((prev) =>
      prev.includes(m) ? (prev.length > 1 ? prev.filter((x) => x !== m) : prev) : [...prev, m]
    );
  };

  const handleFinish = () => {
    const parsedBankroll = Math.max(100, Number(bankroll) || 10000);
    onComplete({
      name: name.trim() || 'Membro Atlas Club',
      email: email.trim(),
      bankroll: parsedBankroll,
      currency,
      riskPerTradePct: riskPct,
      experienceLevel,
      favoriteMarkets: selectedMarkets,
      onboardingCompleted: true,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/80 backdrop-blur-xs" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-lg bg-[#111114] border border-white/10 rounded-xl p-6 sm:p-8 shadow-2xl">
        <div className="flex items-start justify-between gap-4 mb-6">
          <div>
            <AtlasLogo size="sm" className="mb-3" />
            <p className="text-xs text-yellow-400 font-medium mb-1">
              Configuração Inicial · Passo {step} de 3
            </p>
            <h2 className="text-xl font-semibold text-zinc-100">
              {step === 1 && 'Personalize seu acesso'}
              {step === 2 && 'Ative sua Trava de Risco'}
              {step === 3 && 'Escolha seus mercados'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configuração"
            className="p-1.5 text-zinc-500 hover:text-zinc-200 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {step === 1 && (
          <div className="space-y-4">
            <p className="text-sm text-zinc-400 leading-relaxed">
              Estes dados ajustam automaticamente os cálculos de posição e o contexto do seu Concierge.
            </p>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Seu nome</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Ricardo Mendes"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0A0A0B] border border-white/10 text-sm text-zinc-100 focus:outline-none focus:border-yellow-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                E-mail de acesso (opcional)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@email.com"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0A0A0B] border border-white/10 text-sm text-zinc-100 focus:outline-none focus:border-yellow-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Experiência operacional</label>
              <div className="grid grid-cols-3 gap-2">
                {(['Iniciante', 'Intermediário', 'Avançado'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setExperienceLevel(lvl)}
                    className={`py-2 px-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      experienceLevel === lvl
                        ? 'bg-yellow-400/15 border-yellow-400 text-yellow-300'
                        : 'bg-[#0A0A0B] border-white/10 text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <p className="text-sm text-zinc-400 leading-relaxed">
              Defina o tamanho da sua banca e o percentual máximo de perda aceitável por operação.
            </p>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">Banca total</label>
                <input
                  type="number"
                  min={100}
                  value={bankroll}
                  onChange={(e) => setBankroll(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0A0A0B] border border-white/10 text-sm font-mono tabular-nums text-zinc-100 focus:outline-none focus:border-yellow-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">Moeda</label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as 'USD' | 'BRL')}
                  className="w-full px-3 py-2.5 rounded-lg bg-[#0A0A0B] border border-white/10 text-sm text-zinc-100 focus:outline-none focus:border-yellow-400"
                >
                  <option value="USD">USD (US$)</option>
                  <option value="BRL">BRL (R$)</option>
                </select>
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-medium text-zinc-300">Risco máximo por ordem</span>
                <span className="font-mono tabular-nums text-yellow-400">
                  {riskPct.toFixed(1)}% ·{' '}
                  {currency === 'BRL' ? 'R$ ' : 'US$ '}
                  {(((Number(bankroll) || 0) * riskPct) / 100).toLocaleString('pt-BR', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {[0.5, 1, 1.5, 2].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setRiskPct(val)}
                    className={`py-2 rounded-lg border text-xs font-mono tabular-nums transition-colors cursor-pointer ${
                      riskPct === val
                        ? 'bg-yellow-400/15 border-yellow-400 text-yellow-300'
                        : 'bg-[#0A0A0B] border-white/10 text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {val}%
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <p className="text-sm text-zinc-400 leading-relaxed">
              Selecione os mercados que você deseja priorizar no Raio-X Global e no Rastreador.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {MARKETS.map((m) => {
                const active = selectedMarkets.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => toggleMarket(m)}
                    className={`flex items-center justify-between px-3.5 py-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-yellow-400/12 border-yellow-400/70 text-yellow-200'
                        : 'bg-[#0A0A0B] border-white/10 text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    <span>{m}</span>
                    {active && <Check className="w-3.5 h-3.5 text-yellow-400" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between mt-8 pt-4 border-t border-white/[0.07]">
          <button
            type="button"
            onClick={() => (step > 1 ? setStep(step - 1) : onClose())}
            className="px-4 py-2 rounded-lg text-xs font-medium text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer"
          >
            {step > 1 ? 'Voltar' : 'Pular por agora'}
          </button>
          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep(step + 1)}
              className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-yellow-400 text-[#0A0A0B] text-xs font-semibold hover:bg-yellow-300 transition-colors cursor-pointer"
            >
              <span>Continuar</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinish}
              className="px-5 py-2.5 rounded-lg bg-yellow-400 text-[#0A0A0B] text-xs font-semibold hover:bg-yellow-300 transition-colors cursor-pointer"
            >
              Salvar e entrar no painel
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
