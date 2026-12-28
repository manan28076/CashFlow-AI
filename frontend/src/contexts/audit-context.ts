import { createContext } from "react";
import type { LiveAuditResult } from "../types/ai";

interface AuditContextType {
  isAuditing: boolean;
  auditResult: LiveAuditResult | null;
  lastAuditedAt: string | null;
  startAudit: () => Promise<void>;
  clearAudit: () => void;
}

export const AuditContext = createContext<AuditContextType | null>(null);
