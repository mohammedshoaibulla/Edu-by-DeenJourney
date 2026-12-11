import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

export type ViewTransitionVariant =
  | 'tab'
  | 'view'
  | 'slide-x'
  | 'device'
  | 'drawer-left'
  | 'sheet-up'
  | 'fade';

interface ViewTransitionProps {
  transitionKey: string;
  variant?: ViewTransitionVariant;
  className?: string;
  children: React.ReactNode;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const ViewTransition: React.FC<ViewTransitionProps> = ({
  transitionKey,
  variant = 'tab',
  className = '',
  children,
}) => {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  let initial: Record<string, number> = { opacity: 0, y: 8 };
  let animate: Record<string, number> = { opacity: 1, y: 0 };
  let duration = 0.22;

  if (variant === 'fade') {
    initial = { opacity: 0 };
    animate = { opacity: 1 };
    duration = 0.2;
  } else if (variant === 'view') {
    initial = { opacity: 0, y: 10 };
    animate = { opacity: 1, y: 0 };
    duration = 0.24;
  } else if (variant === 'slide-x') {
    initial = { opacity: 0, x: 12 };
    animate = { opacity: 1, x: 0 };
    duration = 0.2;
  } else if (variant === 'device') {
    initial = { opacity: 0, y: 6, scale: 0.992 };
    animate = { opacity: 1, y: 0, scale: 1 };
    duration = 0.24;
  } else if (variant === 'drawer-left') {
    initial = { opacity: 0.4, x: -24 };
    animate = { opacity: 1, x: 0 };
    duration = 0.22;
  } else if (variant === 'sheet-up') {
    initial = { opacity: 0.4, y: 28 };
    animate = { opacity: 1, y: 0 };
    duration = 0.24;
  }

  return (
    <motion.div
      key={transitionKey}
      initial={initial}
      animate={animate}
      transition={{ duration, ease: EASE_OUT_EXPO }}
      className={className}
    >
      {children}
    </motion.div>
  );
};
