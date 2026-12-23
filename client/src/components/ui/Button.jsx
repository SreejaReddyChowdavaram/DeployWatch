import { motion } from 'motion/react';

const VARIANTS = {
  primary: 'bg-teal-500 text-slate-950 font-semibold hover:bg-teal-400',
  secondary: 'border border-slate-700 bg-slate-900 text-slate-200 font-medium hover:bg-slate-800',
  danger: 'border border-rose-500/30 bg-rose-500/10 text-rose-300 font-medium hover:bg-rose-500/20',
  ghost: 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200 font-medium',
};

const SIZES = {
  sm: 'px-2.5 py-1.5 text-xs',
  md: 'px-3.5 py-2 text-xs',
  lg: 'px-5 py-2.5 text-sm',
};

export default function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}) {
  return (
    <motion.button
      whileTap={props.disabled ? undefined : { scale: 0.98 }}
      transition={{ duration: 0.1 }}
      className={`inline-flex items-center justify-center gap-2 rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant] || VARIANTS.primary} ${SIZES[size] || SIZES.md} ${className}`}
      {...props}
    >
      {children}
    </motion.button>
  );
}
