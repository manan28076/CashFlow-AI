import { Building2, Pencil, Trash2, Wallet } from "lucide-react";
import type { Account } from "../../types/account";

interface AccountCardProps {
  account: Account;
  onEdit: () => void;
  onDelete: () => void;
}

export const AccountCard = ({ account, onEdit, onDelete }: AccountCardProps) => (
  <article className="flex min-w-0 flex-col gap-4 rounded-2xl border border-stone-200 bg-white p-5 transition-colors hover:border-emerald-700/40 dark:border-blue-900/50 dark:bg-[#111c35] dark:hover:border-blue-700">
    <div className="flex items-start justify-between gap-3">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#e8f1e8] text-[#243d2b] dark:bg-blue-950/70 dark:text-blue-300"><Building2 size={21} /></span>
      <div className="flex items-center gap-1">
        <button type="button" onClick={onEdit} title="Edit account" aria-label="Edit account" className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 dark:hover:bg-blue-950/60 dark:text-slate-300"><Pencil size={16} /></button>
        <button type="button" onClick={onDelete} title="Delete account" aria-label="Delete account" className="rounded-lg p-2 text-stone-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:text-slate-300"><Trash2 size={16} /></button>
      </div>
    </div>
    <div className="min-w-0">
      <p className="break-words text-xs font-medium text-stone-500 dark:text-slate-400">{account.bankName || "Account"}</p>
      <h3 className="mt-1 break-words text-lg font-semibold tracking-tight text-stone-900 dark:text-white">{account.name}</h3>
    </div>
    <div className="flex items-center gap-2 border-t border-stone-100 pt-3 text-xs text-stone-500 dark:border-slate-800 dark:text-slate-400"><Wallet size={14} /> Tracked account</div>
  </article>
);
