import { useEffect, useState } from 'react';
import type { MarketAsset } from '../types';

type AssetLogoProps = {
  asset: Pick<
    MarketAsset,
    | 'symbol'
    | 'displayName'
    | 'assetClass'
    | 'logoUrl'
    | 'logoFallbackUrl'
    | 'fxFlags'
    | 'brandColor'
    | 'brandMark'
  >;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
};

const SIZE_MAP = {
  sm: { box: 'w-8 h-8 rounded-lg', img: 'w-5 h-5', flag: 'w-4 h-4', text: 'text-[10px]' },
  md: { box: 'w-11 h-11 rounded-xl', img: 'w-7 h-7', flag: 'w-5 h-5', text: 'text-xs' },
  lg: { box: 'w-14 h-14 rounded-xl', img: 'w-9 h-9', flag: 'w-6 h-6', text: 'text-sm' },
  xl: { box: 'w-16 h-16 rounded-2xl', img: 'w-10 h-10', flag: 'w-7 h-7', text: 'text-base' },
};

export function AssetLogo({ asset, size = 'md', className = '' }: AssetLogoProps) {
  const candidates = [asset.logoUrl, asset.logoFallbackUrl].filter(Boolean) as string[];
  const [srcIdx, setSrcIdx] = useState(0);
  const [failedAll, setFailedAll] = useState(false);

  useEffect(() => {
    setSrcIdx(0);
    setFailedAll(false);
  }, [asset.symbol, asset.logoUrl, asset.logoFallbackUrl]);

  const sz = SIZE_MAP[size];

  // Dual overlapping flags for Forex pairs
  if (asset.fxFlags && asset.fxFlags.length === 2) {
    const [baseFlag, quoteFlag] = asset.fxFlags;
    return (
      <div
        className={`${sz.box} bg-[#18181D] border border-white/10 flex items-center justify-center relative shrink-0 ${className}`}
        aria-label={asset.symbol}
      >
        <div className="relative flex items-center justify-center w-full h-full">
          <img
            src={`https://flagcdn.com/w80/${baseFlag.toLowerCase()}.png`}
            alt={baseFlag.toUpperCase()}
            referrerPolicy="no-referrer"
            className={`${sz.flag} rounded-full object-cover border border-white/25 shadow-sm -translate-x-1.5 -translate-y-0.5`}
          />
          <img
            src={`https://flagcdn.com/w80/${quoteFlag.toLowerCase()}.png`}
            alt={quoteFlag.toUpperCase()}
            referrerPolicy="no-referrer"
            className={`${sz.flag} rounded-full object-cover border border-[#0A0A0B] shadow-md translate-x-1.5 translate-y-1 absolute`}
          />
        </div>
      </div>
    );
  }

  // Real stock / crypto / ETF / commodity / index logo
  const currentUrl = candidates[srcIdx];
  if (currentUrl && !failedAll) {
    const isTradingViewCircle = currentUrl.includes('s3-symbol-logo.tradingview.com');
    if (isTradingViewCircle) {
      return (
        <div
          className={`${sz.box} !rounded-full bg-[#17171C] border border-white/15 flex items-center justify-center overflow-hidden shrink-0 shadow-sm ${className}`}
        >
          <img
            src={currentUrl}
            alt={asset.displayName}
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => {
              if (srcIdx + 1 < candidates.length) {
                setSrcIdx(srcIdx + 1);
              } else {
                setFailedAll(true);
              }
            }}
            className="w-full h-full object-cover"
          />
        </div>
      );
    }

    const isDarkBack =
      asset.assetClass === 'Criptomoedas' ||
      asset.symbol === 'XRP/USD' ||
      asset.symbol === 'SUI/USD';
    return (
      <div
        className={`${sz.box} ${
          isDarkBack
            ? 'bg-[#17171C] border border-white/12'
            : 'bg-white border border-white/80 shadow-sm'
        } flex items-center justify-center overflow-hidden shrink-0 ${className}`}
      >
        <img
          src={currentUrl}
          alt={asset.displayName}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => {
            if (srcIdx + 1 < candidates.length) {
              setSrcIdx(srcIdx + 1);
            } else {
              setFailedAll(true);
            }
          }}
          className={`${sz.img} object-contain`}
        />
      </div>
    );
  }

  // Styled institutional brand monogram / commodity / index emblem fallback
  const mark =
    asset.brandMark ||
    asset.symbol.replace('/USD', '').replace(/[^A-Z0-9]/g, '').slice(0, 3) ||
    'AT';
  const bg = asset.brandColor || '#FACC15';
  const isLightBg = bg.toUpperCase() === '#FACC15' || bg.toUpperCase() === '#EAB308' || bg.toUpperCase() === '#E4E4E7' || bg.toUpperCase() === '#D4D4D8';

  return (
    <div
      className={`${sz.box} flex items-center justify-center font-mono font-bold tracking-tight border border-white/15 shrink-0 ${
        isLightBg ? 'text-[#0A0A0B]' : 'text-white'
      } ${sz.text} ${className}`}
      style={{
        background: `linear-gradient(135deg, ${bg}, ${bg}CC)`,
      }}
      aria-label={asset.symbol}
    >
      {mark}
    </div>
  );
}
