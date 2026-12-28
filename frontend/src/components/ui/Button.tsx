import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../../utils/cn";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  isLoading?: boolean;
}

const variants = {
  primary: "bg-[#243d2b] hover:bg-[#365a41] text-white shadow-xs dark:bg-orange-600 dark:hover:bg-orange-500",
  secondary: "bg-white border border-stone-200 hover:bg-stone-100 text-stone-900 dark:bg-blue-950/50 dark:hover:bg-blue-900/60 dark:text-blue-100 dark:border dark:border-blue-800/60",
  danger: "bg-red-600 hover:bg-red-500 text-white shadow-xs shadow-red-950/20",
  ghost: "bg-transparent hover:bg-stone-100 text-stone-600 dark:text-slate-300 dark:hover:bg-blue-950/40 dark:hover:text-white",
};

export const Button = ({
  children,
  variant = "primary",
  isLoading,
  disabled,
  className,
  ...rest
}: ButtonProps) => {
  return (
    <button
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-[background,box-shadow,transform] duration-200 active:scale-[0.98] motion-reduce:transition-none motion-reduce:transform-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 dark:focus-visible:outline-blue-400 disabled:cursor-not-allowed disabled:opacity-50",
        variants[variant],
        className
      )}
      {...rest}
    >
      {isLoading ? "Loading..." : children}
    </button>
  );
};
