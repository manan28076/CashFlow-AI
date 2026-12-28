import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  className?: string;
}

export const Modal = ({ isOpen, onClose, title, children, className = "max-w-md" }: ModalProps) => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      className={`cf-workspace-dialog m-auto w-[calc(100%_-_2rem)] max-h-[90dvh] overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-xl dark:border-blue-900/60 dark:bg-[#111c35] dark:text-white ${className}`}
    >
      {isOpen && <>
        <div className="mb-5 flex items-center justify-between gap-3 border-b border-stone-100 pb-4 dark:border-slate-800">
          <h2 id={titleId} className="text-lg font-semibold tracking-tight text-stone-900 dark:text-white">{title}</h2>
          <button type="button" onClick={onClose} className="shrink-0 rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-slate-800 dark:hover:text-white transition-colors" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {children}
      </>}
    </dialog>
  );
};
