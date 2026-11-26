// Puno MusicLab · Autor: JYHH · 2026
import React from 'react';

interface PanelCardProps {
  children: React.ReactNode;
  className?: string;
  padding?: 'sm' | 'md' | 'lg';
}

const PADDING_MAP = {
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
};

export const PanelCard: React.FC<PanelCardProps> = ({
  children,
  className = '',
  padding = 'md',
}) => {
  return (
    <section
      className={`bg-surface-panel border border-outline rounded-lg ${PADDING_MAP[padding]} ${className}`}
    >
      {children}
    </section>
  );
};
