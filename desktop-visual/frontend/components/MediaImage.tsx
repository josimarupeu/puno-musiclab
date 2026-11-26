// Puno MusicLab · Autor: JYHH · 2026
import React, { useState } from 'react';
import { Music } from 'lucide-react';

interface MediaImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  fallbackLabel?: string;
  variant?: 'avatar' | 'instrument' | 'course' | 'culture';
}

export const MediaImage: React.FC<MediaImageProps> = ({
  src,
  alt,
  className = '',
  fallbackTitle,
  fallbackLabel,
  variant = 'instrument',
}) => {
  const [hasError, setHasError] = useState(false);
  const resolvedFallback = fallbackTitle ?? fallbackLabel;

  if (src && !hasError) {
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setHasError(true)}
        className={className}
      />
    );
  }

  if (variant === 'avatar') {
    const initials = (resolvedFallback || alt)
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex items-center justify-center bg-primary-muted text-on-primary-muted font-headline font-bold select-none ${className}`}
      >
        <span className="text-xs tracking-wide">{initials || 'PM'}</span>
      </div>
    );
  }

  return (
    <div
      role="img"
      aria-label={alt}
      className={`flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-surface-elevated via-surface-panel to-surface-subtle text-on-surface-muted select-none ${className}`}
    >
      <Music className="w-7 h-7 text-primary opacity-80" aria-hidden="true" />
      {resolvedFallback ? (
        <span className="text-xs font-label text-on-surface-muted px-2 text-center truncate max-w-full">
          {resolvedFallback}
        </span>
      ) : null}
    </div>
  );
};
