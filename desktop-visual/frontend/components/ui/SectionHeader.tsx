// Puno MusicLab · Autor: JYHH · 2026
import React from 'react';

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  subtitle,
  actions,
}) => {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex flex-col gap-0.5 min-w-0">
        <h2 className="font-display text-[28px] leading-[34px] font-bold tracking-tight text-on-surface">
          {title}
        </h2>
        {subtitle && (
          <p className="font-body text-[13px] text-on-surface-muted">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2.5 shrink-0">{actions}</div>}
    </header>
  );
};
