import React from 'react';

interface JyhhPanelCardProps {
  children: React.ReactNode;
  className?: string;
  padding?: 'sm' | 'md' | 'lg';
}

const JYHH_PADDING_MAP = {
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
};

export const JyhhPanelCard: React.FC<JyhhPanelCardProps> = ({
  children: jyhhChildren,
  className: jyhhClassName = '',
  padding: jyhhPadding = 'md',
}) => {
  return (
    <section
      className={`bg-surface-panel border border-outline rounded-lg ${JYHH_PADDING_MAP[jyhhPadding]} ${jyhhClassName}`}
    >
      {jyhhChildren}
    </section>
  );
};
