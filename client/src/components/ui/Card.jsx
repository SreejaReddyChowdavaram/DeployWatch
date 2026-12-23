import { motion } from 'motion/react';

export default function Card({
  children,
  className = '',
  interactive = false,
  ...props
}) {
  const baseClass = `rounded-lg border border-slate-800 bg-[#0f172a] shadow-xs ${
    interactive ? 'transition-colors hover:border-slate-700' : ''
  } ${className}`;

  if (interactive) {
    return (
      <motion.div
        whileHover={{ y: -2 }}
        transition={{ duration: 0.15 }}
        className={baseClass}
        {...props}
      >
        {children}
      </motion.div>
    );
  }

  return (
    <div className={baseClass} {...props}>
      {children}
    </div>
  );
}
