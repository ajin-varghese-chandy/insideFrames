import React from 'react';
import { Button as FlowbiteButton } from 'flowbite-react';
import Spinner from './Spinner';

const buttonTheme = {
  base: 'inline-flex items-center justify-center rounded-lg font-medium transition-colors focus:outline-none focus-visible:ring-4',
  size: {
    xs: 'gap-1 px-2.5 py-1.5 text-xs',
    sm: 'gap-1.5 px-3 py-2 text-sm',
    md: 'gap-2 px-4 py-2.5 text-sm',
    lg: 'gap-2 px-5 py-3 text-base',
  },
  color: {
    primary: 'bg-blue-700 text-white hover:bg-blue-800 focus-visible:ring-blue-200',
    secondary: 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 focus-visible:ring-gray-200',
    danger: 'bg-red-700 text-white hover:bg-red-800 focus-visible:ring-red-200',
    ghost: 'bg-transparent text-gray-600 hover:bg-gray-100 focus-visible:ring-gray-200',
    success: 'bg-green-700 text-white hover:bg-green-800 focus-visible:ring-green-200',
  },
};

export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  disabled = false,
  icon: Icon,
  iconPosition = 'left',
  className = '',
  ...props
}) {
  return (
    <FlowbiteButton
      theme={buttonTheme}
      color={variant}
      size={size}
      className={className}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      {...props}
    >
      {isLoading ? (
        <>
          <Spinner size="sm" color={variant === 'secondary' || variant === 'ghost' ? 'gray' : 'white'} />
          {children}
        </>
      ) : (
        <>
          {Icon && iconPosition === 'left' && <Icon className="shrink-0" size={size === 'lg' ? 20 : size === 'xs' ? 12 : 16} />}
          {children}
          {Icon && iconPosition === 'right' && <Icon className="shrink-0" size={size === 'lg' ? 20 : size === 'xs' ? 12 : 16} />}
        </>
      )}
    </FlowbiteButton>
  );
}
