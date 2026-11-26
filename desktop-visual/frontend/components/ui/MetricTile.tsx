// Puno MusicLab · Autor: JYHH · 2026
import React from 'react';

interface MetricTileProps {
  label: string;
  value: string | number;
  hint?: string;
  accent?: boolean;
  icon?: React.ReactNode;
}

export const MetricTile: React.FC<MetricTileProps> = ({
  label,
  value,
  hint,
  accent = false,
  icon,
}) => {
  return (
    <article className="bg-surface-panel border border-outline rounded-lg p-4 flex items-start justify-between gap-3">
      <div className="flex flex-col gap-1 min-w-0">
        <span className="font-body text-[12px] text-on-surface-muted truncate">{label}</span>
        <span
          className={`font-headline text-[24px] font-bold tabular-nums ${
            accent ? 'text-primary' : 'text-on-surface'
          }`}
        >
          {value}
        </span>
        {hint && (
          <span className="font-mono text-[11px] text-on-surface-muted truncate">{hint}</span>
        )}
      </div>
      {icon && <div className="shrink-0 text-primary">{icon}</div>}
    </article>
  );
};
