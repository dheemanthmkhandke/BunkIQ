import React from 'react';

interface ProgressRingProps {
  value: number; // 0..100
  target?: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  label?: string;
  sublabel?: string;
  empty?: boolean;
  textClassName?: string;
  trackClassName?: string;
}

export const ProgressRing: React.FC<ProgressRingProps> = ({
  value,
  target = 75,
  size = 88,
  strokeWidth = 8,
  color,
  label,
  sublabel,
  empty = false,
  textClassName,
  trackClassName,
}) => {
  const clamped = Math.max(0, Math.min(100, value));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (empty ? 0 : (clamped / 100) * circumference);

  const strokeColor =
    color ||
    (empty
      ? '#94A3B8'
      : clamped >= target + 5
      ? '#10B981'
      : clamped >= target
      ? '#F59E0B'
      : '#F43F5E');

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className={trackClassName || 'text-slate-200 dark:text-slate-800'}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="transition-all duration-500 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-tight">
        <span
          className={`font-mono font-bold tabular-nums ${textClassName || 'text-slate-900 dark:text-white'}`}
          style={{ fontSize: size * 0.21 }}
        >
          {label ?? (empty ? '—' : `${Math.round(clamped)}%`)}
        </span>
        {sublabel && (
          <span className="text-slate-500 dark:text-slate-400 font-medium" style={{ fontSize: Math.max(9, size * 0.105) }}>
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
};
