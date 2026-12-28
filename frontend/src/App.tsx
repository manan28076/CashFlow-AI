import { lazy } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { AuthProvider } from "./contexts/AuthContext";
import { AuditProvider } from "./contexts/AuditContext";
import { ThemeProvider } from "./contexts/ThemeContext";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AppLayout } from "./layouts/AppLayout";

import { NotFound } from "./pages/NotFound";
import { LandingPage } from "./pages/LandingPage";

const Dashboard = lazy(() => import("./pages/Dashboard").then((module) => ({ default: module.Dashboard })));

const Accounts = lazy(() => import("./pages/Accounts").then((module) => ({ default: module.Accounts })));

const Transactions = lazy(() => import("./pages/Transactions").then((module) => ({ default: module.Transactions })));

const Categories = lazy(() => import("./pages/Categories").then((module) => ({ default: module.Categories })));

const Budget = lazy(() => import("./pages/Budget").then((module) => ({ default: module.Budget })));

const AIAssistant = lazy(() => import("./pages/AIAssistant").then((module) => ({ default: module.AIAssistant })));

const AIReport = lazy(() => import("./pages/AIReport").then((module) => ({ default: module.AIReport })));

const Settings = lazy(() => import("./pages/Settings").then((module) => ({ default: module.Settings })));

const Import = lazy(() => import("./pages/Import").then((module) => ({ default: module.Import })));

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <AuditProvider>
          <Toaster
            position="top-right"
            toastOptions={{
              style: {
                background: "#1e293b",
                color: "#f1f5f9",
                border: "1px solid #334155",
              },
            }}
          />
          <Routes>
          {/* Public Landing & Authentication */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LandingPage />} />
          <Route path="/register" element={<LandingPage />} />

          <Route
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/transactions" element={<Transactions />} />
            <Route path="/import" element={<Import />} />
            <Route path="/accounts" element={<Accounts />} />
            <Route path="/categories" element={<Categories />} />
            <Route path="/budget" element={<Budget />} />
            <Route path="/ai-assistant" element={<AIAssistant />} />
            <Route path="/ai-report" element={<AIReport />} />
            <Route path="/settings" element={<Settings />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
        </AuditProvider>
      </BrowserRouter>
    </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
