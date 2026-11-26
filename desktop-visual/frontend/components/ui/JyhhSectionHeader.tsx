import React from 'react';

interface JyhhSectionHeaderProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

export const JyhhSectionHeader: React.FC<JyhhSectionHeaderProps> = ({
  title: jyhhTitle,
  subtitle: jyhhSubtitle,
  actions: jyhhActions,
}) => {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex flex-col gap-0.5 min-w-0">
        <h2 className="font-display text-[28px] leading-[34px] font-bold tracking-tight text-on-surface">
          {jyhhTitle}
        </h2>
        {jyhhSubtitle && (
          <p className="font-body text-[13px] text-on-surface-muted">{jyhhSubtitle}</p>
        )}
      </div>
      {jyhhActions && <div className="flex items-center gap-2.5 shrink-0">{jyhhActions}</div>}
    </header>
  );
};
