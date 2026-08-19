import { forwardRef } from 'react';

const variants = {
  primary:
    'bg-navy text-white hover:bg-navy-800 disabled:bg-navy-300 disabled:cursor-not-allowed',
  ghost:
    'bg-transparent text-slate-700 hover:bg-slate-100 disabled:opacity-60 disabled:cursor-not-allowed',
  outline:
    'border border-slate-300 bg-white text-slate-700 hover:border-navy hover:text-navy disabled:opacity-60',
};

const sizes = {
  sm: 'h-8 px-3 text-sm',
  md: 'h-10 px-4 text-sm',
  lg: 'h-11 px-5 text-base',
};

export const Button = forwardRef(function Button(
  { variant = 'primary', size = 'md', className = '', type = 'button', ...rest },
  ref,
) {
  const cls = `inline-flex items-center justify-center rounded-md font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-navy/40 ${variants[variant]} ${sizes[size]} ${className}`;
  return <button ref={ref} type={type} className={cls} {...rest} />;
});

export default Button;
