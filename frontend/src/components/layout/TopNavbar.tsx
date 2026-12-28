import { NavLink, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  ArrowLeftRight,
  Layers,
  PiggyBank,
  Sparkles,
  Settings,
  LogOut,
  Menu,
  Activity,
  Sun,
  Moon,
} from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useTheme } from "../../hooks/useTheme";
import { cn } from "../../utils/cn";

const links = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/transactions", label: "Transactions", icon: ArrowLeftRight },
  { to: "/accounts", label: "Accounts", icon: Layers },
  { to: "/budget", label: "Budget", icon: PiggyBank },
  { to: "/ai-assistant", label: "AI assistant", icon: Sparkles },
  { to: "/settings", label: "Settings", icon: Settings },
];

interface TopNavbarProps {
  onMenuClick: () => void;
}

export const TopNavbar = ({ onMenuClick }: TopNavbarProps) => {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/90 backdrop-blur-xl dark:border-blue-900/40 dark:bg-[#070b16]/95 transition-colors duration-200">
      <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between gap-3 px-4 md:px-6">
        <div className="flex min-w-0 items-center gap-4">
          <button
            onClick={onMenuClick}
            className="rounded-lg p-2 text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800 xl:hidden"
            aria-label="Open menu"
          >
            <Menu size={20} />
          </button>

          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#243d2b] text-white dark:bg-orange-600">
              <Activity size={18} strokeWidth={2.5} />
            </span>
            <span className="whitespace-nowrap font-sans text-base sm:text-lg font-bold tracking-tight text-stone-900 dark:text-white">
              CashFlow <span className="text-orange-500">AI</span>
            </span>
          </div>

          <nav className="hidden items-center gap-1 xl:flex">
            {links.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  cn(
                    "flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-[#e8f1e8] text-[#243d2b] dark:bg-orange-600 dark:text-white"
                      : "text-stone-600 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-white"
                  )
                }
              >
                <Icon size={16} />
                {label}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100 dark:border-blue-500/20 dark:bg-blue-950/40 dark:text-blue-300 transition-all"
            title={theme === "dark-blue" ? "Switch to Light Theme" : "Switch to Dark Blue Theme"}
            aria-label="Toggle theme"
          >
            {theme === "dark-blue" ? (
              <Sun size={17} className="text-amber-400" />
            ) : (
              <Moon size={17} className="text-stone-700" />
            )}
          </button>

          <span className="hidden max-w-[145px] truncate text-xs text-stone-500 dark:text-slate-400 2xl:inline">
            {user?.email}
          </span>
          <button
            onClick={handleLogout}
            aria-label="Log out"
            className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium text-stone-600 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-300 dark:hover:bg-blue-950/60"
          >
            <LogOut size={16} />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </div>
    </header>
  );
};
