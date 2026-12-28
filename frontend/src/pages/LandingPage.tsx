import { useState, useEffect, useRef, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { GoogleLogin } from "@react-oauth/google";
import { Activity, ArrowRight, ArrowUpRight, BarChart3, Bot, Check, ChevronRight, Copy, FileText, ShieldCheck, Sparkles, Wallet, X, Zap } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import "./LandingPage.css";

const features = [
  { title: "Bring your accounts together", description: "Import bank and UPI statements, organize transactions and see your balances in one place.", icon: Wallet },
  { title: "Keep your records clean", description: "Review possible duplicate transactions before they distort your spending totals.", icon: Copy },
  { title: "Know what is left", description: "Create category budgets and check spending against your monthly limits.", icon: BarChart3 },
  { title: "Ask a better question", description: "Explore spending patterns with your AI copilot in plain English or Hinglish.", icon: Bot },
] as const;

const showcaseTabs = [
  { id: "dashboard", title: "Overview", icon: BarChart3 },
  { id: "parser", title: "Import", icon: FileText },
  { id: "dedup", title: "Duplicates", icon: ShieldCheck },
  { id: "copilot", title: "AI copilot", icon: Sparkles },
] as const;

const months = [
  { name: "Aug", income: 71, expense: 55 },
  { name: "Sep", income: 82, expense: 63 },
  { name: "Oct", income: 78, expense: 49 },
  { name: "Nov", income: 89, expense: 57 },
  { name: "Dec", income: 94, expense: 62 },
];

function CashflowChart() {
  return (
    <div className="cf-chart" role="img" aria-label="Illustrative monthly income and spending bar chart. Income exceeds spending in each displayed month.">
      {months.map((month, index) => (
        <div className="cf-chart-group" key={month.name}>
          <div className="cf-chart-bars">
            <span className="cf-chart-income" style={{ height: month.income + "%", animationDelay: index * 60 + "ms" }} />
            <span className="cf-chart-expense" style={{ height: month.expense + "%", animationDelay: index * 60 + 70 + "ms" }} />
          </div>
          <span className="cf-chart-label">{month.name}</span>
        </div>
      ))}
    </div>
  );
}

function Mark() {
  return <span className="cf-mark"><Activity size={21} strokeWidth={2.5} /></span>;
}

function BalancePreview() {
  return (
    <div className="cf-balance-preview">
      <div className="cf-preview-top">
        <span className="cf-preview-icon"><Wallet size={20} /></span>
        <span className="cf-demo-label">Sample data</span>
      </div>
      <div className="cf-balance-title">Total balance</div>
      <div className="cf-balance-amount">₹84,250<span>.00</span></div>
      <div className="cf-chart-header">
        <strong>Monthly cash flow</strong>
        <div className="cf-chart-key"><span><i /> Income</span><span><i /> Spending</span></div>
      </div>
      <CashflowChart />
      <div className="cf-preview-metrics">
        <div><span>Income</span><strong>₹62,000</strong></div>
        <div><span>Spending</span><strong>₹39,450</strong></div>
        <div><span>Remaining</span><strong className="cf-positive">₹22,550</strong></div>
      </div>
    </div>
  );
}

const plans = [
  { title: "Starter", description: "Essential personal tracking", monthly: 0, annual: 0, items: ["Manual transactions & AI Quick Add", "Up to 5 statement imports per month", "Category budgets", "Single bank account tracking"], cta: "Get started" },
  { title: "Pro Copilot", description: "More automation and insight", monthly: 249, annual: 199, items: ["Unlimited statement imports", "Duplicate detection", "AI copilot and anomaly alerts", "Unlimited accounts and categories", "Exportable AI audit reports"], cta: "Start free trial" },
  { title: "Wealth & Family", description: "For shared finances", monthly: 599, annual: 499, items: ["Everything in Pro Copilot", "Up to 5 family members", "Tax ledger export", "Priority processing and categorization"], cta: "Choose plan" },
] as const;

export const LandingPage = () => {
  const { isAuthenticated, login, register, loginWithGoogle, loginWithDemo } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const dialogRef = useRef<HTMLDialogElement>(null);

  // Pricing toggle state
  const [isAnnual, setIsAnnual] = useState(true);

  // Interactive showcase tab
  const [activeShowcaseTab, setActiveShowcaseTab] = useState<
    "dashboard" | "parser" | "dedup" | "copilot"
  >("dashboard");

  // Auth Modal State
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Auto-open modal if URL is /login or /register
  useEffect(() => {
    const path = window.location.pathname;
    const authParam = searchParams.get("auth");
    if (path === "/login" || authParam === "login") {
      setAuthMode("login");
      setIsAuthModalOpen(true);
    } else if (path === "/register" || authParam === "register") {
      setAuthMode("register");
      setIsAuthModalOpen(true);
    }
  }, [searchParams]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      toast.error("Please fill in all required fields");
      return;
    }

    if (authMode === "register" && password !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }

    setIsSubmitting(true);
    try {
      if (authMode === "login") {
        await login({ email, password });
        toast.success("Welcome back to CashFlow AI!");
      } else {
        await register({ email, password });
        toast.success("Account created successfully!");
      }
      setIsAuthModalOpen(false);
      navigate("/dashboard");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSuccess = async (credentialResponse: any) => {
    if (!credentialResponse.credential) {
      toast.error("Google credential missing");
      return;
    }
    try {
      await loginWithGoogle(credentialResponse.credential);
      toast.success("Signed in with Google!");
      setIsAuthModalOpen(false);
      navigate("/dashboard");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Google sign-in failed");
    }
  };

  const handleDemoLaunch = async () => {
    try {
      toast.loading("Loading realistic demo account...", { id: "demo-loading" });
      await loginWithDemo();
      toast.success("Welcome to Demo Mode!", { id: "demo-loading" });
      navigate("/dashboard");
    } catch (e) {
      toast.error("Failed to load demo account", { id: "demo-loading" });
    }
  };

  useEffect(() => {
    if (isAuthModalOpen) {
      const dialog = dialogRef.current;
      if (dialog && !dialog.open) dialog.showModal();
    } else if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
  }, [isAuthModalOpen]);

  const openAuth = (mode: "login" | "register") => {
    setAuthMode(mode);
    setIsAuthModalOpen(true);
  };

  const launch = () => {
    if (isAuthenticated) navigate("/dashboard");
    else openAuth("register");
  };

  return (
    <div className="cf-public">
      <header className="cf-nav">
        <div className="cf-wrap cf-nav-inner">
          <Link to="/" className="cf-brand" aria-label="CashFlow AI home"><Mark /> CashFlow<span>AI</span></Link>
          <nav className="cf-nav-links" aria-label="Main navigation">
            <a href="#demo">Product</a><a href="#features">Features</a><a href="#pricing">Pricing</a>
          </nav>
          <div className="cf-nav-actions">
            {isAuthenticated ? <Link className="cf-button cf-primary" to="/dashboard">Dashboard <ArrowRight size={16} /></Link> : <>
              <button type="button" className="cf-text-button" onClick={() => openAuth("login")}>Log in</button>
              <button type="button" className="cf-button cf-primary" onClick={launch}>Get started <ArrowRight size={16} /></button>
            </>}
          </div>
        </div>
      </header>

      <main>
        <section className="cf-wrap cf-hero">
          <div className="cf-hero-copy cf-enter">
            <p className="cf-kicker"><span /> PERSONAL FINANCE, SIMPLIFIED</p>
            <h1>Make sense of<br className="cf-desktop-break" /> your money.</h1>
            <p className="cf-hero-description">One place to track spending, understand your cash flow, and turn messy statements into a clear picture of your finances.</p>
            <div className="cf-actions">
              <button type="button" className="cf-button cf-primary" onClick={launch}>{isAuthenticated ? "Open dashboard" : "Get started"} <ArrowRight size={18} /></button>
              <button type="button" className="cf-button cf-secondary" onClick={handleDemoLaunch}><Zap size={17} /> Try the live demo</button>
            </div>
            <div className="cf-hero-benefits"><span><Check size={15} /> Statement import</span><span><Check size={15} /> Smart budgets</span><span><Check size={15} /> AI insights</span></div>
          </div>
          <div className="cf-hero-visual cf-enter cf-enter-late"><BalancePreview /></div>
        </section>

        <section id="features" className="cf-feature-section">
          <div className="cf-wrap">
            <div className="cf-section-heading"><h2>Less bookkeeping.<br /> More understanding.</h2><p>From bank statements to useful insights, the tools you need to manage your everyday finances.</p></div>
            <div className="cf-feature-grid">
              {features.map(({ title, description, icon: Icon }) => <article className="cf-feature-card" key={title}><div className="cf-feature-icon"><Icon size={24} strokeWidth={1.8} /></div><h3>{title}</h3><p>{description}</p></article>)}
            </div>
          </div>
        </section>

        <section id="demo" className="cf-product-section">
          <div className="cf-wrap">
            <div className="cf-section-heading cf-product-heading"><div><p className="cf-kicker"><span /> EXPLORE THE WORKSPACE</p><h2>Your finances,<br /> in focus.</h2></div><p>Take a look at the core workflows. All figures in this preview are illustrative.</p></div>
            <div className="cf-tour">
              <div className="cf-tour-header"><div className="cf-tour-brand"><Mark /> CashFlow AI</div><span className="cf-demo-label">Interactive preview</span></div>
              <div className="cf-tour-layout">
                <nav className="cf-tour-nav" aria-label="Product preview modules">
                  {showcaseTabs.map(({id, title, icon: Icon}) => <button key={id} type="button" aria-pressed={activeShowcaseTab === id} onClick={() => setActiveShowcaseTab(id)}><Icon size={19}/><span>{title}</span><ChevronRight size={15}/></button>)}
                </nav>
                <div key={activeShowcaseTab} className="cf-tour-panel cf-panel-enter">
                  {activeShowcaseTab === "dashboard" && <><div className="cf-panel-heading"><h3>Overview</h3><span>Example month</span></div><BalancePreview /></>}
                  {activeShowcaseTab === "parser" && <><div className="cf-panel-heading"><h3>Statement import</h3><span>Example only</span></div><div className="cf-import-card"><FileText size={32} /><div><strong>Bank statement.pdf</strong><p>Ready to review extracted transactions.</p></div><span><Check size={15} /> Parsed</span></div><div className="cf-table"><div><span>Merchant</span><span>Category</span><span>Amount</span></div><div><strong>Grocery store</strong><span>Groceries</span><strong>₹1,500</strong></div><div><strong>Metro recharge</strong><span>Transport</span><strong>₹500</strong></div><div><strong>Electricity bill</strong><span>Utilities</span><strong>₹2,100</strong></div></div></>}
                  {activeShowcaseTab === "dedup" && <><div className="cf-panel-heading"><h3>Duplicate review</h3><span>Example only</span></div><div className="cf-import-card"><ShieldCheck size={32} /><div><strong>Possible duplicate</strong><p>Review matching records before importing.</p></div></div><div className="cf-table"><div><span>Transaction</span><span>Date</span><span>Amount</span></div><div><strong>Grocery store</strong><span>10 Dec</span><strong>₹1,500</strong></div><div><strong>Grocery store</strong><span>10 Dec</span><strong>₹1,500</strong></div></div><div className="cf-panel-note">CashFlow helps you identify matching transactions for review.</div></>}
                  {activeShowcaseTab === "copilot" && <><div className="cf-panel-heading"><h3>AI Copilot</h3><span>Sample conversation</span></div><div className="cf-chat"><p className="cf-chat-user">How much did I spend on groceries this month?</p><div className="cf-chat-answer"><span className="cf-preview-icon"><Bot size={20}/></span><div><strong>Here's your grocery breakdown.</strong><p>Your example grocery spending is ₹7,200 this month. That's ₹2,800 remaining against a ₹10,000 category budget.</p><div className="cf-budget-bar"><span /></div><small>72% of example budget used</small></div></div></div></>}
                </div>
              </div>
              <div className="cf-tour-footer"><span>Explore the working app with its demo account.</span><button type="button" className="cf-button cf-secondary" onClick={handleDemoLaunch}>Launch demo <ArrowUpRight size={16}/></button></div>
            </div>
          </div>
        </section>

        <section id="pricing" className="cf-wrap cf-pricing-section">
          <div className="cf-section-heading"><div><h2>Choose your plan.</h2><p>Start with the essentials and explore the available tiers.</p></div><div className="cf-toggle" aria-label="Billing period"><button type="button" aria-pressed={!isAnnual} onClick={() => setIsAnnual(false)}>Monthly</button><button type="button" aria-pressed={isAnnual} onClick={() => setIsAnnual(true)}>Annual</button></div></div>
          <div className="cf-pricing-grid">
            {plans.map((plan, index) => <article key={plan.title} className={index === 1 ? "cf-plan cf-plan-featured" : "cf-plan"}><h3>{plan.title}</h3><p>{plan.description}</p><div className="cf-price">₹{isAnnual ? plan.annual : plan.monthly}<small>{plan.monthly === 0 ? "/ forever" : "/ month"}</small></div>{plan.monthly > 0 && <div className="cf-billing">{isAnnual ? "Billed annually" : "Billed monthly"}</div>}<ul>{plan.items.map((item) => <li key={item}><Check size={17} /> {item}</li>)}</ul><button type="button" className="cf-button cf-secondary" onClick={launch}>{plan.cta}<ArrowRight size={16}/></button></article>)}
          </div>
        </section>

        <section className="cf-wrap cf-closing">
          <div><h2>See the bigger picture.</h2><p>Explore what CashFlow AI can do with the demo workspace.</p></div>
          <button type="button" className="cf-button cf-primary" onClick={handleDemoLaunch}>Try CashFlow AI <ArrowRight size={18}/></button>
        </section>
      </main>
      <footer className="cf-footer"><div className="cf-wrap cf-footer-inner"><Link to="/" className="cf-brand"><Mark />CashFlow<span>AI</span></Link><span>Built for everyday financial clarity.</span><nav aria-label="Footer navigation"><a href="#demo">Product</a><a href="#pricing">Pricing</a></nav></div></footer>

      <dialog className="cf-auth" ref={dialogRef} onCancel={(event) => {event.preventDefault(); setIsAuthModalOpen(false);}} aria-labelledby="cf-auth-title">
        {isAuthModalOpen && <div className="cf-auth-content">
          <button type="button" className="cf-close" onClick={() => setIsAuthModalOpen(false)} aria-label="Close sign-in dialog"><X size={21} /></button>
          <div className="cf-brand"><Mark /> CashFlow<span>AI</span></div>
          <h2 id="cf-auth-title">{authMode === "login" ? "Welcome back." : "Create your account."}</h2>
          <p>{authMode === "login" ? "Sign in to your workspace." : "Start organizing your finances."}</p>
          <div className="cf-toggle cf-auth-toggle" aria-label="Authentication mode"><button type="button" aria-pressed={authMode === "login"} onClick={() => setAuthMode("login")}>Log in</button><button type="button" aria-pressed={authMode === "register"} onClick={() => setAuthMode("register")}>Register</button></div>
          <form onSubmit={handleAuthSubmit}>
            <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required autoComplete="email" /></label>
            <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete={authMode === "login" ? "current-password" : "new-password"} /></label>
            {authMode === "register" && <label>Confirm password<input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required autoComplete="new-password" /></label>}
            <button type="submit" disabled={isSubmitting} className="cf-button cf-primary">{isSubmitting ? "Processing…" : authMode === "login" ? "Sign in" : "Create account"} <ArrowRight size={17}/></button>
          </form>
          <div className="cf-auth-divider">Or continue with</div>
          <div className="cf-google"><GoogleLogin onSuccess={handleGoogleSuccess} onError={() => toast.error("Google sign-in was unsuccessful")} shape="rectangular" theme="outline" /></div>
          <button type="button" className="cf-button cf-secondary cf-demo-button" onClick={handleDemoLaunch}><Zap size={17}/> Try demo mode</button>
        </div>}
      </dialog>
    </div>
  );
};
