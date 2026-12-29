import type { Transaction } from "./transaction";

export interface AIUploadResult {
  transactions: Transaction[];
  insights: InsightResult | null;
  budget: BudgetAdviceResult | null;
  fraud: FraudResult | null;
  health: HealthResult | null;
}

export interface LiveAuditResult {
  transactionCount?: number;
  insights: InsightResult | null;
  budget: BudgetAdviceResult | null;
  fraud: FraudResult | null;
  health: HealthResult | null;
}

export interface InsightResult {
  summary: string;
  topCategory: string;
  recommendation: string;
}

export interface BudgetAdviceResult {
  status: string;
  reason: string;
  suggestion: string;
}

export interface FraudResult {
  risk: "LOW" | "MEDIUM" | "HIGH";
  flaggedIds: number[];
  reason: string;
}

export interface HealthResult {
  score: number;
  grade: string;
  reason: string;
  advice: string;
}

export interface ChatResult {
  intent: "DATA_QUERY" | "GENERAL_ADVICE";
  sql?: string;
  rows?: Record<string, unknown>[];
  answer: string;
}

export interface AgentStep {
  tool: string;
  args: Record<string, unknown>;
  summary: string;
  latencyMs: number;
}

export interface PendingAiAction {
  actionId: string;
  tool: string;
  summary: string;
  expiresAt: string;
  status?: string;
}

export interface AgentResult {
  answer: string;
  steps: AgentStep[];
  pendingActions: PendingAiAction[];
  sources?: RagSource[];
  groundingStatus?: string;
  verifiedData?: VerifiedRecord[];
}

export type RagMode = "auto" | "knowledge" | "documents" | "hybrid";
export interface RagSource {
  chunkId: string;
  documentId: string;
  title: string;
  sourceUrl: string | null;
  financialYear: string;
  retrievedOn: string;
  scope: "public" | "private";
  quote: string;
  context: string;
  score: number;
  chunkIndex: number;
}
export interface VerifiedRecord {tool: string; data: unknown}
export interface KnowledgeDocument {
  id: string;
  title: string;
  status: "PENDING" | "PROCESSING" | "READY" | "FAILED" | "NEEDS_REINDEX";
  errorCode?: string | null;
  createdAt: string;
  updatedAt: string;
  _count: { chunks: number };
}
