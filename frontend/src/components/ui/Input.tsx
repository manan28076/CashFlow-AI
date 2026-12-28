import { useId, type InputHTMLAttributes } from "react";
import { cn } from "../../utils/cn";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input = ({ label, error, className, id, ...rest }: InputProps) => {
  const generatedId = useId();
  const inputId = id || generatedId;
  const errorId = inputId + "-error";
  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-stone-600">
          {label}
        </label>
      )}
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={cn(
          "min-w-0 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 outline-none transition-colors focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 dark:border-blue-900/60 dark:bg-[#0c1426] dark:text-white dark:focus:border-blue-500 dark:focus:ring-blue-500/20",
          error && "border-red-500",
          className
        )}
        {...rest}
      />
      {error && <span id={errorId} className="text-xs text-red-600 dark:text-red-400">{error}</span>}
    </div>
  );
};
