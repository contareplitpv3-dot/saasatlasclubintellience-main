export type AssetClass =
  | 'Criptomoedas'
  | 'Forex & Moedas'
  | 'Ouro & Commodities'
  | 'Ações EUA'
  | 'Índices Globais'
  | 'ETFs';

export type SignalDirection = 'COMPRA' | 'VENDA' | 'NEUTRO';

export type SignalStatus = 'ATIVO' | 'ALVO_ATINGIDO' | 'STOP_ACIONADO' | 'AGUARDANDO';

export type MarketAsset = {
  symbol: string;
  displayName: string;
  assetClass: AssetClass;
  price: number;
  change24hPct: number;
  high24h: number;
  low24h: number;
  volume24hUsd: number | null;
  currency: 'USD' | 'BRL' | 'PTS';
  decimals: number;
  source: string;
  dataStatus: 'live' | 'cached' | 'reference';
  updatedAt: string;
  consensusScore: number; // 0..100 institutional agreement
  consensusBias: SignalDirection;
  sourcesAgreeing: number;
  sourcesNeutral: number;
  sourcesDiverging: number;
  buyPressurePct: number; // order book / flow pressure 0..100
  volatility: 'Baixa' | 'Moderada' | 'Alta';
  sessionHint: string;
  sparkline: number[];
  logoUrl?: string;
  logoFallbackUrl?: string;
  fxFlags?: [string, string];
  brandColor?: string;
  brandMark?: string;
  sectorLabel?: string;
  potentialPct?: number;
  yahooSymbol?: string;
  coinGeckoId?: string;
  isCustomLookup?: boolean;
  technicals?: RealTechnicals;
  fundamentals?: {
    marketCap?: string;
    peRatio?: string;
    dividendYield?: string;
    beta?: string;
    sector?: string;
    narrative?: string;
  };
};

export type RealTechnicals = {
  source: string;
  consensusKind: 'analistas' | 'tecnico';
  recommendAll: number;
  recommendMa: number;
  recommendOsc: number;
  buyCount: number;
  neutralCount: number;
  sellCount: number;
  rsi: number | null;
  adx: number | null;
  macd: number | null;
  macdSignal: number | null;
  sma200: number | null;
  ema50: number | null;
  analystBuy?: number;
  analystHold?: number;
  analystSell?: number;
  analystTotal?: number;
  targetMeanPrice?: number;
  targetHighPrice?: number;
  targetLowPrice?: number;
  recommendationMark?: number;
};

export type FearGreedIndex = {
  value: number;
  classification: string;
  classificationPt: string;
  updatedAt: string;
};

export type GroundedSource = {
  title?: string;
  url: string;
};

export type MarketNewsItem = {
  title: string;
  url: string;
  source: string;
  publishedAt: string;
};

export type AssetAIAnalysis = {
  symbol: string;
  generatedAt: string;
  bias: SignalDirection;
  convictionPct: number;
  headline: string;
  executiveSummary: string;
  institutionalThesis: string;
  macroCatalysts: string[];
  keyRisks: string[];
  suggestedEntry: number;
  suggestedStop: number;
  suggestedTarget1: number;
  suggestedTarget2: number;
  timeframe: string;
  sources: GroundedSource[];
};

export type TradeSignal = {
  id: string;
  symbol: string;
  displayName: string;
  assetClass: AssetClass;
  direction: SignalDirection;
  status: SignalStatus;
  timeframe: string;
  entryPrice: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  tp3?: number;
  riskReward: number;
  consensusPct: number;
  sourcesBuy: number;
  sourcesNeutral: number;
  sourcesSell: number;
  thesis: string;
  catalysts: string[];
  createdAt: string;
  author: string;
  origin: 'MESA' | 'IA';
  sources?: GroundedSource[];
};

export type DailyReport = {
  id: string;
  date: string;
  title: string;
  sentiment: 'Risk-On' | 'Risk-Off' | 'Misto / Cauteloso';
  executiveSummary: string;
  liquidityAnalysis: string;
  institutionalFlows: string[];
  volatilityAlerts: {
    time: string;
    event: string;
    region: string;
    impact: 'Alto' | 'Médio';
  }[];
  topIdeas: {
    symbol: string;
    bias: SignalDirection;
    note: string;
  }[];
  sources: GroundedSource[];
  createdAt: string;
  isLiveGenerated?: boolean;
};

export type JournalTrade = {
  id: string;
  symbol: string;
  direction: 'COMPRA' | 'VENDA';
  entryPrice: number;
  stopLoss: number;
  targetPrice: number;
  exitPrice?: number;
  positionSize: number;
  riskAmount: number;
  pnlAmount: number;
  status: 'ABERTA' | 'GAIN' | 'LOSS' | 'BREAKEVEN';
  notes: string;
  openedAt: string;
  closedAt?: string;
};

export type TicketCategory =
  | 'Validação de Ordem'
  | 'Ajuste de Banca'
  | 'Dúvida Técnica'
  | 'Financeiro'
  | 'Cancelamento / Garantia';

export type TicketStatus = 'ABERTO' | 'EM_ANALISE' | 'RESPONDIDO' | 'RESOLVIDO';

export type TicketMessage = {
  id: string;
  sender: 'CLIENTE' | 'CONCIERGE';
  senderName: string;
  content: string;
  createdAt: string;
};

export type SupportTicket = {
  id: string;
  clientId: string;
  clientName: string;
  clientEmail: string;
  category: TicketCategory;
  subject: string;
  status: TicketStatus;
  priority: 'Normal' | 'Alta';
  relatedSymbol?: string;
  createdAt: string;
  updatedAt: string;
  messages: TicketMessage[];
};

export type ConciergeChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  signalContext?: string;
};

export type UserProfile = {
  clientId: string;
  name: string;
  email: string;
  bankroll: number;
  currency: 'USD' | 'BRL';
  riskPerTradePct: number;
  favoriteMarkets: AssetClass[];
  experienceLevel: 'Iniciante' | 'Intermediário' | 'Avançado';
  trialStartedAt: string;
  onboardingCompleted: boolean;
  checklistDone: string[];
  favoriteSymbols: string[];
};

export type WorkspaceSettings = {
  whatsappCommunityUrl: string;
  conciergeWhatsappUrl: string;
  supportEmail: string;
  hotmartManageUrl: string;
  announcementText: string;
  announcementActive: boolean;
  adminEmail: string;
};

export type AssetHistoryPoint = {
  label: string;
  price: number;
  volume?: number;
};

export type LiveOrderBookLevel = {
  price: number;
  qty: number;
  totalUsd: number;
  exchange: string;
};

export type LiveOrderBook = {
  symbol: string;
  bidVolume: number;
  askVolume: number;
  buyPressurePct: number;
  spread: number;
  spreadPct: number;
  exchanges: string[];
  topBids: LiveOrderBookLevel[];
  topAsks: LiveOrderBookLevel[];
  updatedAt: string;
  isRealExchangeBook: boolean;
};

export type AssetDetailResponse = {
  symbol: string;
  range: '1D' | '7D' | '30D' | '90D';
  points: AssetHistoryPoint[];
  orderBook?: LiveOrderBook;
  source: string;
  updatedAt: string;
};

export type AppView =
  | 'dashboard'
  | 'signals'
  | 'screener'
  | 'reports'
  | 'risk'
  | 'journal'
  | 'concierge'
  | 'settings'
  | 'admin';

export type PartnerBroker = {
  name: string;
  category: 'Criptomoedas' | 'Forex & CFDs' | 'Ações EUA';
  desc: string;
  url: string;
  initials: string;
  accent: string;
};
