// Puno MusicLab · Autor: JYHH · 2026
import React from 'react';

type StatusTone = 'neutral' | 'primary' | 'success' | 'warning' | 'error' | 'info';

interface StatusTagProps {
  label: string;
  tone?: StatusTone;
  className?: string;
}

const TONE_MAP: Record<StatusTone, string> = {
  neutral: 'bg-surface border border-outline text-on-surface-muted',
  primary: 'bg-primary-muted/60 text-primary',
  success: 'bg-success/15 text-success',
  warning: 'bg-warning/15 text-warning',
  error: 'bg-error/15 text-error',
  info: 'bg-info/15 text-info',
};

export const StatusTag: React.FC<StatusTagProps> = ({
  label,
  tone = 'neutral',
  className = '',
}) => {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded font-label text-[11px] font-semibold whitespace-nowrap shrink-0 ${TONE_MAP[tone]} ${className}`}
    >
      {label}
    </span>
  );
};
