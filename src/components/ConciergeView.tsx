import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  Loader2,
  MessageSquarePlus,
  Send,
  X,
} from 'lucide-react';
import { FAQ_ITEMS, PARTNER_BROKERS } from '../data/seed';
import type {
  ConciergeChatMessage,
  SupportTicket,
  TicketCategory,
  UserProfile,
  WorkspaceSettings,
} from '../types';
import { formatMoney, formatRelativeTime } from '../utils/format';
import lunaAvatar from '../assets/images/luna_analyst_avatar_1798473078844.jpg';

type ConciergeViewProps = {
  profile: UserProfile;
  settings: WorkspaceSettings;
  tickets: SupportTicket[];
  chatMessages: ConciergeChatMessage[];
  pendingContext: { text: string; symbol?: string } | null;
  onClearPendingContext: () => void;
  onAppendChat: (msg: ConciergeChatMessage) => void;
  onTicketCreated: (ticket: SupportTicket) => void;
  onTicketUpdated: (ticket: SupportTicket) => void;
  initialTab?: 'ia' | 'tickets' | 'recursos';
};

const QUICK_PROMPTS = [
  'Ajustar minha trava de risco ideal para hoje',
  'Explicar onde há maior consenso institucional agora',
  'Como dividir meu risco em duas operações simultâneas?',
  'Como funciona a garantia e o teste de 7 dias?',
];

const CATEGORIES: TicketCategory[] = [
  'Validação de Ordem',
  'Ajuste de Banca',
  'Dúvida Técnica',
  'Financeiro',
  'Cancelamento / Garantia',
];

export function ConciergeView({
  profile,
  settings,
  tickets,
  chatMessages,
  pendingContext,
  onClearPendingContext,
  onAppendChat,
  onTicketCreated,
  onTicketUpdated,
  initialTab = 'ia',
}: ConciergeViewProps) {
  const [tab, setTab] = useState<'ia' | 'tickets' | 'recursos'>(initialTab);

  // AI chat state
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState('');

  // Ticket state
  const [selectedTicketId, setSelectedTicketId] = useState<string>(tickets[0]?.id || '');
  const [showNewTicket, setShowNewTicket] = useState(false);
  const [tCategory, setTCategory] = useState<TicketCategory>('Validação de Ordem');
  const [tSubject, setTSubject] = useState('');
  const [tMessage, setTMessage] = useState('');
  const [tSymbol, setTSymbol] = useState('');
  const [tReply, setTReply] = useState('');
  const [ticketBusy, setTicketBusy] = useState(false);
  const [ticketNotice, setTicketNotice] = useState('');

  // FAQ accordion
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (tab !== 'ia') return;
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, sending, tab]);

  useEffect(() => {
    if (pendingContext) {
      setTab('ia');
      setInput(`Por favor, valide esta ordem considerando minha banca e risco:\n${pendingContext.text}`);
      setTSymbol(pendingContext.symbol || '');
      setTSubject(pendingContext.symbol ? `Validação de ordem: ${pendingContext.symbol}` : '');
    }
  }, [pendingContext]);

  const sendChatMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;

    const userMsg: ConciergeChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
      signalContext: pendingContext?.symbol,
    };
    onAppendChat(userMsg);
    setInput('');
    setChatError('');
    setSending(true);

    try {
      const payloadMessages = [...chatMessages, userMsg].slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const res = await fetch('/api/intelligence/concierge-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: payloadMessages,
          profile,
          signalContext: pendingContext?.text || '',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Não foi possível obter resposta do Concierge.');
      }
      onAppendChat({
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        createdAt: data.createdAt || new Date().toISOString(),
      });
      if (pendingContext) onClearPendingContext();
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Erro ao conectar com o Concierge IA.');
    } finally {
      setSending(false);
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tSubject.trim() || !tMessage.trim()) return;
    setTicketBusy(true);
    setTicketNotice('');
    try {
      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: profile.clientId,
          clientName: profile.name,
          clientEmail: profile.email,
          category: tCategory,
          subject: tSubject.trim(),
          message: tMessage.trim(),
          relatedSymbol: tSymbol.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Erro ao abrir chamado.');
      const created = data as SupportTicket;
      onTicketCreated(created);
      setSelectedTicketId(created.id);
      setTSubject('');
      setTMessage('');
      setTSymbol('');
      setShowNewTicket(false);
      setTicketNotice('Chamado aberto com sucesso. Nossa mesa responderá por aqui.');
      setTimeout(() => setTicketNotice(''), 4000);
    } catch (err) {
      setTicketNotice(err instanceof Error ? err.message : 'Falha ao enviar chamado.');
    } finally {
      setTicketBusy(false);
    }
  };

  const handleSendTicketReply = async () => {
    const active = tickets.find((t) => t.id === selectedTicketId) || tickets[0];
    if (!active || !tReply.trim()) return;
    setTicketBusy(true);
    try {
      const res = await fetch(`/api/tickets/${active.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sender: 'CLIENTE',
          senderName: profile.name,
          content: tReply.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Erro ao enviar mensagem.');
      onTicketUpdated(data as SupportTicket);
      setTReply('');
    } catch (err) {
      setTicketNotice(err instanceof Error ? err.message : 'Falha ao enviar resposta.');
    } finally {
      setTicketBusy(false);
    }
  };

  const activeTicket = tickets.find((t) => t.id === selectedTicketId) || tickets[0];
  const maxRisk = (profile.bankroll * profile.riskPerTradePct) / 100;

  return (
    <div className="space-y-6">
      {/* Segmented tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#111114] border border-white/[0.07] self-start">
          {[
            { id: 'ia' as const, label: 'Luna · Analista IA 24/7' },
            { id: 'tickets' as const, label: `Meus Chamados (${tickets.length})` },
            { id: 'recursos' as const, label: 'Comunidade & Corretoras' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                tab === item.id
                  ? 'bg-yellow-400 text-[#0A0A0B]'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <a
          href={settings.conciergeWhatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-yellow-400 hover:text-yellow-300 whitespace-nowrap"
        >
          <span>Atendimento via WhatsApp</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* TAB 1: AI Strategist Chat */}
      {tab === 'ia' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-[#111114] border border-white/[0.07] rounded-xl flex flex-col h-[560px] overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={lunaAvatar}
                  alt="Luna — Analista IA 24/7"
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-full object-cover border border-yellow-400/25 shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-zinc-100">Luna · Analista IA 24/7</h3>
                  <p className="text-xs text-zinc-500 truncate">
                    Trava ativa: {formatMoney(maxRisk, profile.currency)} ({profile.riskPerTradePct}% da banca)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTab('tickets');
                  setShowNewTicket(true);
                }}
                className="text-xs text-zinc-400 hover:text-yellow-300 whitespace-nowrap cursor-pointer"
              >
                Abrir chamado humano
              </button>
            </div>

            {pendingContext && (
              <div className="px-5 py-2.5 bg-yellow-400/10 border-b border-yellow-400/20 flex items-center justify-between gap-2 text-xs text-yellow-200">
                <span className="truncate">Contexto carregado: {pendingContext.symbol || 'Ordem simulada'}</span>
                <button
                  type="button"
                  onClick={onClearPendingContext}
                  aria-label="Limpar contexto"
                  className="p-0.5 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
              {chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-yellow-400 text-[#0A0A0B] font-medium'
                        : 'bg-[#17171C] border border-white/[0.07] text-zinc-200'
                    }`}
                  >
                    {msg.content}
                    <p
                      className={`text-[10px] font-mono mt-1.5 ${
                        msg.role === 'user' ? 'text-black/60' : 'text-zinc-500'
                      }`}
                    >
                      {new Date(msg.createdAt).toLocaleTimeString('pt-BR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                </div>
              ))}
              {sending && (
                <div className="flex items-center gap-2 text-xs text-zinc-400 px-2">
                  <Loader2 className="w-4 h-4 animate-spin text-yellow-400" />
                  <span>Luna está analisando sua ordem e contexto de risco...</span>
                </div>
              )}
              {chatError && (
                <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3.5 py-2.5">
                  {chatError}
                </p>
              )}
              <div ref={chatEndRef} />
            </div>

            <div className="p-4 border-t border-white/[0.07] bg-[#0D0D10] shrink-0">
              <div className="flex items-end gap-2">
                <textarea
                  rows={2}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      sendChatMessage();
                    }
                  }}
                  placeholder="Pergunte à Luna sobre qualquer ativo, sinal ou ordem..."
                  className="flex-1 resize-none px-3.5 py-2.5 rounded-lg bg-[#141418] border border-white/10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-yellow-400"
                />
                <button
                  type="button"
                  disabled={sending || !input.trim()}
                  onClick={() => sendChatMessage()}
                  aria-label="Enviar mensagem"
                  className="p-3 rounded-lg bg-yellow-400 text-[#0A0A0B] hover:bg-yellow-300 transition-colors disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Right sidebar prompts */}
          <aside className="lg:col-span-4 space-y-5">
            <div className="bg-[#111114] border border-white/[0.07] rounded-xl p-5 space-y-3">
              <h4 className="text-xs font-medium text-zinc-400">Perguntas rápidas</h4>
              <div className="space-y-2">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={sending}
                    onClick={() => sendChatMessage(q)}
                    className="w-full text-left px-3.5 py-2.5 rounded-lg bg-[#16161B] border border-white/[0.06] text-xs text-zinc-300 hover:border-yellow-400/40 hover:text-zinc-100 transition-colors cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-[#111114] border border-white/[0.07] rounded-xl p-5 space-y-2.5">
              <h4 className="text-xs font-medium text-zinc-400">Precisa da mesa humana?</h4>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Para revisão manual de ordem, ajustes financeiros ou solicitação de cancelamento dentro dos 7 dias grátis, abra um chamado direto.
              </p>
              <button
                type="button"
                onClick={() => {
                  setTab('tickets');
                  setShowNewTicket(true);
                }}
                className="w-full py-2 rounded-lg border border-white/12 text-xs font-medium text-zinc-200 hover:bg-white/[0.05] cursor-pointer"
              >
                Abrir chamado de suporte
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* TAB 2: Support Tickets */}
      {tab === 'tickets' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-zinc-100">Central de Chamados</h3>
              <p className="text-xs text-zinc-500">Atendimento direto com histórico salvo para acompanhamento.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowNewTicket(!showNewTicket)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-yellow-400 text-[#0A0A0B] text-xs font-semibold hover:bg-yellow-300 cursor-pointer"
            >
              <MessageSquarePlus className="w-4 h-4" />
              <span>{showNewTicket ? 'Fechar formulário' : 'Novo chamado'}</span>
            </button>
          </div>

          {ticketNotice && (
            <p className="text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-4 py-2.5">
              {ticketNotice}
            </p>
          )}

          {showNewTicket && (
            <form
              onSubmit={handleCreateTicket}
              className="bg-[#111114] border border-yellow-400/30 rounded-xl p-6 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Categoria</label>
                  <select
                    value={tCategory}
                    onChange={(e) => setTCategory(e.target.value as TicketCategory)}
                    className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-zinc-400 mb-1">Assunto</label>
                  <input
                    required
                    value={tSubject}
                    onChange={(e) => setTSubject(e.target.value)}
                    placeholder="Ex: Validar minha entrada em Ouro (XAU/USD)"
                    className="w-full px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Ativo relacionado (opcional)</label>
                <input
                  value={tSymbol}
                  onChange={(e) => setTSymbol(e.target.value)}
                  placeholder="Ex: BTC/USD"
                  className="w-full sm:w-56 px-3 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Detalhes</label>
                <textarea
                  required
                  rows={3}
                  value={tMessage}
                  onChange={(e) => setTMessage(e.target.value)}
                  placeholder="Explique sua dúvida ou cole os níveis da sua ordem..."
                  className="w-full px-3 py-2.5 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewTicket(false)}
                  className="px-4 py-2 text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={ticketBusy}
                  className="px-5 py-2 rounded-lg bg-yellow-400 text-[#0A0A0B] text-xs font-semibold hover:bg-yellow-300 disabled:opacity-50 cursor-pointer"
                >
                  {ticketBusy ? 'Enviando...' : 'Enviar chamado'}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-4 bg-[#111114] border border-white/[0.07] rounded-xl divide-y divide-white/[0.05] overflow-hidden">
              {tickets.map((t) => {
                const active = activeTicket?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTicketId(t.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                      active ? 'bg-yellow-400/10' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <p className="text-[11px] text-zinc-500">
                      {t.category} ·{' '}
                      <span
                        className={
                          t.status === 'RESOLVIDO'
                            ? 'text-emerald-400'
                            : t.status === 'RESPONDIDO'
                            ? 'text-yellow-400'
                            : 'text-zinc-300'
                        }
                      >
                        {t.status === 'ABERTO'
                          ? 'Aberto'
                          : t.status === 'EM_ANALISE'
                          ? 'Em análise'
                          : t.status === 'RESPONDIDO'
                          ? 'Respondido'
                          : 'Resolvido'}
                      </span>
                    </p>
                    <p className="text-xs font-semibold text-zinc-100 mt-1 truncate">{t.subject}</p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">{formatRelativeTime(t.updatedAt)}</p>
                  </button>
                );
              })}
              {tickets.length === 0 && (
                <p className="p-6 text-xs text-zinc-500 text-center">Nenhum chamado aberto ainda.</p>
              )}
            </div>

            <div className="lg:col-span-8 bg-[#111114] border border-white/[0.07] rounded-xl flex flex-col min-h-[380px] overflow-hidden">
              {activeTicket ? (
                <>
                  <div className="px-5 py-4 border-b border-white/[0.07]">
                    <p className="text-xs text-zinc-500">
                      {activeTicket.category}
                      {activeTicket.relatedSymbol ? ` · ${activeTicket.relatedSymbol}` : ''} · Prioridade {activeTicket.priority}
                    </p>
                    <h4 className="text-sm font-semibold text-zinc-100 mt-0.5">{activeTicket.subject}</h4>
                  </div>
                  <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[360px]">
                    {activeTicket.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-xl p-4 text-xs leading-relaxed ${
                          m.sender === 'CONCIERGE'
                            ? 'bg-[#17171D] border border-yellow-400/20 text-zinc-200'
                            : 'bg-[#0C0C0F] border border-white/[0.07] text-zinc-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5 text-[11px]">
                          <span className={m.sender === 'CONCIERGE' ? 'text-yellow-400 font-semibold' : 'text-zinc-400 font-medium'}>
                            {m.senderName}
                          </span>
                          <span className="font-mono text-zinc-500">{formatRelativeTime(m.createdAt)}</span>
                        </div>
                        <p className="whitespace-pre-wrap">{m.content}</p>
                      </div>
                    ))}
                  </div>
                  <div className="p-4 border-t border-white/[0.07] flex gap-2">
                    <input
                      value={tReply}
                      onChange={(e) => setTReply(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSendTicketReply()}
                      placeholder="Responder neste chamado..."
                      className="flex-1 px-3.5 py-2 rounded-lg bg-[#0A0A0B] border border-white/10 text-xs text-zinc-100 focus:outline-none focus:border-yellow-400"
                    />
                    <button
                      type="button"
                      disabled={ticketBusy || !tReply.trim()}
                      onClick={handleSendTicketReply}
                      className="px-4 py-2 rounded-lg bg-yellow-400 text-[#0A0A0B] text-xs font-semibold hover:bg-yellow-300 disabled:opacity-40 cursor-pointer"
                    >
                      Enviar
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center p-8 text-xs text-zinc-500">
                  Selecione um chamado ao lado ou clique em Novo chamado.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Community, Brokers & FAQ */}
      {tab === 'recursos' && (
        <div className="space-y-8">
          {/* Community Card */}
          <section className="bg-[#111114] border border-white/[0.08] rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <p className="text-xs text-yellow-400 font-medium">Comunidade Privada no WhatsApp</p>
              <h3 className="text-lg font-semibold text-zinc-100">
                Ambiente moderado por analistas, sem ruído e sem hype
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Receba alertas rápidos da mesa, leituras intraday e troque experiências com outros membros do Atlas Club.
              </p>
            </div>
            <a
              href={settings.whatsappCommunityUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-yellow-400 text-[#0A0A0B] text-xs font-semibold hover:bg-yellow-300 whitespace-nowrap shrink-0"
            >
              <span>Entrar no Grupo Privado</span>
              <ArrowUpRight className="w-4 h-4" />
            </a>
          </section>

          {/* Partner Brokers */}
          <section className="space-y-4">
            <div>
              <h3 className="text-base font-semibold text-zinc-100">Corretoras compatíveis</h3>
              <p className="text-xs text-zinc-500">
                Execute os sinais diretamente na sua corretora de cripto, forex, CFDs ou ações americanas.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {PARTNER_BROKERS.map((b) => (
                <a
                  key={b.name}
                  href={b.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-3 p-4 rounded-xl bg-[#111114] border border-white/[0.07] hover:border-yellow-400/40 transition-colors group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-lg flex items-center justify-center font-mono text-xs font-semibold shrink-0 border border-white/10 bg-[#17171C]"
                      style={{ color: b.accent }}
                    >
                      {b.initials}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-zinc-100 group-hover:text-yellow-300 transition-colors truncate">
                        {b.name}
                      </p>
                      <p className="text-xs text-zinc-500 truncate">{b.category} · {b.desc}</p>
                    </div>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-zinc-500 group-hover:text-yellow-400 shrink-0" />
                </a>
              ))}
            </div>
          </section>

          {/* FAQ */}
          <section className="space-y-3">
            <h3 className="text-base font-semibold text-zinc-100">Perguntas frequentes</h3>
            <div className="bg-[#111114] border border-white/[0.07] rounded-xl divide-y divide-white/[0.06] overflow-hidden">
              {FAQ_ITEMS.map((item, i) => {
                const open = openFaq === i;
                return (
                  <div key={i}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(open ? null : i)}
                      className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-white/[0.02] cursor-pointer"
                    >
                      <span className="text-sm font-medium text-zinc-100">{item.q}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform ${
                          open ? 'rotate-180 text-yellow-400' : ''
                        }`}
                      />
                    </button>
                    {open && (
                      <div className="px-5 pb-4 text-xs text-zinc-400 leading-relaxed max-w-prose">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
