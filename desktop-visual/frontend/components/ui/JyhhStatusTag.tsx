import React from 'react';

type JyhhStatusTone = 'neutral' | 'primary' | 'success' | 'warning' | 'error' | 'info';

interface JyhhStatusTagProps {
  label: string;
  tone?: JyhhStatusTone;
  className?: string;
}

const JYHH_TONE_MAP: Record<JyhhStatusTone, string> = {
  neutral: 'bg-surface border border-outline text-on-surface-muted',
  primary: 'bg-primary-muted/60 text-primary',
  success: 'bg-success/15 text-success',
  warning: 'bg-warning/15 text-warning',
  error: 'bg-error/15 text-error',
  info: 'bg-info/15 text-info',
};

export const JyhhStatusTag: React.FC<JyhhStatusTagProps> = ({
  label: jyhhLabel,
  tone: jyhhTone = 'neutral',
  className: jyhhClassName = '',
}) => {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded font-label text-[11px] font-semibold whitespace-nowrap shrink-0 ${JYHH_TONE_MAP[jyhhTone]} ${jyhhClassName}`}
    >
      {jyhhLabel}
    </span>
  );
};
