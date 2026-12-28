import { useId } from 'react';

type AtlasLogoProps = {
  variant?: 'full' | 'mark';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
};

const SIZE_CONFIG = {
  sm: {
    mark: 'w-6 h-6',
    gap: 'gap-3',
    title: 'text-[14px] tracking-[0.075em]',
    subtitle: 'text-[7px] tracking-[0.33em] mt-[5px]',
  },
  md: {
    mark: 'w-8 h-8',
    gap: 'gap-3.5',
    title: 'text-[18px] tracking-[0.075em]',
    subtitle: 'text-[8.5px] tracking-[0.33em] mt-[6px]',
  },
  lg: {
    mark: 'w-10 h-10',
    gap: 'gap-4',
    title: 'text-[22px] tracking-[0.075em]',
    subtitle: 'text-[10px] tracking-[0.34em] mt-[7px]',
  },
} as const;

export function AtlasLogo({
  variant = 'full',
  size = 'sm',
  className = '',
}: AtlasLogoProps) {
  const uid = useId().replace(/:/g, '');
  const gradMain = `atlas-gold-main-${uid}`;
  const gradSwoosh = `atlas-gold-swoosh-${uid}`;
  const cfg = SIZE_CONFIG[size];

  const mark = (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`${cfg.mark} shrink-0`}
    >
      <defs>
        <linearGradient id={gradMain} x1="0.25" y1="0" x2="0.82" y2="1">
          <stop offset="0%" stopColor="#E7CB80" />
          <stop offset="48%" stopColor="#D1AE60" />
          <stop offset="100%" stopColor="#B18A40" />
        </linearGradient>
        <linearGradient id={gradSwoosh} x1="0.1" y1="1" x2="0.9" y2="0.1">
          <stop offset="0%" stopColor="#B68F44" />
          <stop offset="55%" stopColor="#CFA95B" />
          <stop offset="100%" stopColor="#E4C678" />
        </linearGradient>
      </defs>

      {/* Main stylized A chevron with flat apex and diagonal lower-left slash */}
      <path
        d="M9.6 0H14.4L24 24H18.7L12 6.8L7.2 16.9C5.5 18 3.9 19.1 2.2 20.4L9.6 0Z"
        fill={`url(#${gradMain})`}
      />

      {/* Ascending lower-left blade aligned on the same baseline */}
      <path
        d="M0 24C3.6 20.5 8.1 16.9 13.3 13.7C10.5 17.2 7.5 20.9 5.0 24H0Z"
        fill={`url(#${gradSwoosh})`}
      />
    </svg>
  );

  if (variant === 'mark') {
    return (
      <span className={`inline-flex items-center shrink-0 ${className}`}>
        {mark}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center ${cfg.gap} select-none shrink-0 ${className}`}
      style={{ fontFamily: 'var(--font-brand)' }}
    >
      {mark}
      <span className="flex flex-col items-start text-left leading-none">
        <span className={`font-semibold text-white uppercase whitespace-nowrap ${cfg.title}`}>
          ATLAS CLUB
        </span>
        <span className={`font-medium text-[#B89851] uppercase whitespace-nowrap ${cfg.subtitle}`}>
          INTELLIGENCE
        </span>
      </span>
    </span>
  );
}
