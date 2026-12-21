import React from 'react';

interface ScanProgressBarProps {
  percent: number;
  label?: string;
  accent?: 'primary' | 'secondary' | 'error';
  compact?: boolean;
  showPercentBadge?: boolean;
}

/**
 * Reusable live percentage completion bar for every PhishDesk scanner
 * and report tracking progress indicator.
 */
export const ScanProgressBar: React.FC<ScanProgressBarProps> = ({
  percent,
  label,
  accent = 'primary',
  compact = false,
  showPercentBadge = true,
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const fillColor =
    accent === 'error'
      ? 'bg-error'
      : accent === 'secondary'
        ? 'bg-secondary'
        : 'bg-primary';
  const textColor =
    accent === 'error'
      ? 'text-error'
      : accent === 'secondary'
        ? 'text-secondary'
        : 'text-primary';

  return (
    <div
      className={`w-full flex flex-col ${compact ? 'gap-1' : 'gap-1.5'}`}
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label || 'Completion progress'}
    >
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-on-surface-variant font-medium truncate">
          {label || 'Progress'}
        </span>
        {showPercentBadge && (
          <span className={`font-mono font-bold tabular-nums shrink-0 ${textColor}`}>
            {clamped}%
          </span>
        )}
      </div>
      <div
        className={`w-full ${
          compact ? 'h-1.5' : 'h-2.5'
        } rounded-full bg-surface-container-lowest border border-outline-variant/60 overflow-hidden`}
      >
        <div
          className={`h-full rounded-full ${fillColor} transition-all duration-200 ease-out`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
};
