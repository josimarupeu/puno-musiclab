import React, { useState } from 'react';
import { Music } from 'lucide-react';

interface JyhhMediaImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  fallbackLabel?: string;
  variant?: 'avatar' | 'instrument' | 'course' | 'culture';
}

export const JyhhMediaImage: React.FC<JyhhMediaImageProps> = ({
  src: jyhhSrc,
  alt: jyhhAlt,
  className: jyhhClassName = '',
  fallbackTitle: jyhhFallbackTitle,
  fallbackLabel: jyhhFallbackLabel,
  variant: jyhhVariant = 'instrument',
}) => {
  const [jyhhHasError, jyhhSetHasError] = useState(false);
  const jyhhResolvedFallback = jyhhFallbackTitle ?? jyhhFallbackLabel;

  if (jyhhSrc && !jyhhHasError) {
    return (
      <img
        src={jyhhSrc}
        alt={jyhhAlt}
        referrerPolicy="no-referrer"
        onError={() => jyhhSetHasError(true)}
        className={jyhhClassName}
      />
    );
  }

  if (jyhhVariant === 'avatar') {
    const jyhhInitials = (jyhhResolvedFallback || jyhhAlt)
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((jyhhPart) => jyhhPart[0]?.toUpperCase() ?? '')
      .join('');
    return (
      <div
        role="img"
        aria-label={jyhhAlt}
        className={`flex items-center justify-center bg-primary-muted text-on-primary-muted font-headline font-bold select-none ${jyhhClassName}`}
      >
        <span className="text-xs tracking-wide">{jyhhInitials || 'PM'}</span>
      </div>
    );
  }

  return (
    <div
      role="img"
      aria-label={jyhhAlt}
      className={`flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-surface-elevated via-surface-panel to-surface-subtle text-on-surface-muted select-none ${jyhhClassName}`}
    >
      <Music className="w-7 h-7 text-primary opacity-80" aria-hidden="true" />
      {jyhhResolvedFallback ? (
        <span className="text-xs font-label text-on-surface-muted px-2 text-center truncate max-w-full">
          {jyhhResolvedFallback}
        </span>
      ) : null}
    </div>
  );
};
