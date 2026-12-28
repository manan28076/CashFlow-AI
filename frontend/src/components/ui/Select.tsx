import { useId, type ReactNode, type SelectHTMLAttributes } from "react";
import { cn } from "../../utils/cn";

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  children: ReactNode;
}

export const Select = ({ label, children, className, id, ...rest }: SelectProps) => {
  const generatedId = useId();
  const selectId = id || generatedId;
  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label htmlFor={selectId} className="text-sm font-medium text-stone-600">
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={cn(
          "min-w-0 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 outline-none transition-colors focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 dark:border-blue-900/60 dark:bg-[#0c1426] dark:text-white dark:focus:border-blue-500 dark:focus:ring-blue-500/20",
          className
        )}
        {...rest}
      >
        {children}
      </select>
    </div>
  );
};
