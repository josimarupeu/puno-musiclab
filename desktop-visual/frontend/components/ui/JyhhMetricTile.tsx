import React from 'react';

interface JyhhMetricTileProps {
  label: string;
  value: string | number;
  hint?: string;
  accent?: boolean;
  icon?: React.ReactNode;
}

export const JyhhMetricTile: React.FC<JyhhMetricTileProps> = ({
  label: jyhhLabel,
  value: jyhhValue,
  hint: jyhhHint,
  accent: jyhhAccent = false,
  icon: jyhhIcon,
}) => {
  return (
    <article className="bg-surface-panel border border-outline rounded-lg p-4 flex items-start justify-between gap-3">
      <div className="flex flex-col gap-1 min-w-0">
        <span className="font-body text-[12px] text-on-surface-muted truncate">{jyhhLabel}</span>
        <span
          className={`font-headline text-[24px] font-bold tabular-nums ${
            jyhhAccent ? 'text-primary' : 'text-on-surface'
          }`}
        >
          {jyhhValue}
        </span>
        {jyhhHint && (
          <span className="font-mono text-[11px] text-on-surface-muted truncate">{jyhhHint}</span>
        )}
      </div>
      {jyhhIcon && <div className="shrink-0 text-primary">{jyhhIcon}</div>}
    </article>
  );
};
