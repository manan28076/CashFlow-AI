/**
 * Finance Agent: Autonomous Tool-Calling Agent Loop
 *
 * Implements:
 * 1. Native Gemini function calling loop with strict schema validation
 * 2. Hardened read-only SQL execution (with CTE user-scoping)
 * 3. Deterministic analytics (spending summary, forecasting)
 * 4. Human-in-the-loop pending actions for WRITE operations (add_transaction, create_budget)
 * 5. Loop guardrails: max 6 iterations, loop detection, overall timeout, step tracing
 */

const { z } = require("zod");
const prisma = require("../../../lib/prisma");
const { callGemini } = require("../services/gemini.service");
const { executeHardenedSql } = require("../utils/sqlGuard");
const { getBudgets } = require("../../budget/budget.service");
const { getRagService, TAX_QUERY, DOC_QUERY, getYear } = require("../../knowledge/rag.service");
const { getCategoryMap, resolveCategoryId } = require("../utils/categoryMap");

// ==========================================
// CONSTANTS & TOOL DECLARATIONS
// ==========================================

const MAX_ITERATIONS = 6;
const AGENT_TIMEOUT_MS = 60000;

const ToolArgSchemas = {
  run_sql: z.object({
    query: z.string().min(5).describe("The read-only PostgreSQL SELECT query"),
  }),
  get_budgets: z.object({
    month: z.number().int().min(1).max(12).optional(),
    year: z.number().int().min(2000).max(2100).optional(),
  }),
  get_spending_summary: z.object({
    from: z.string().optional(),
    to: z.string().optional(),
    groupBy: z.enum(["category", "merchant", "month"]).default("category"),
  }),
  forecast_spending: z.object({
    category: z.string().optional(),
    horizonDays: z.number().int().min(1).max(365).default(30),
  }),
  search_tax_knowledge: z.object({query: z.string().min(2).max(3000)}),
  search_financial_knowledge: z.object({query: z.string().min(2).max(3000)}),
  search_private_documents: z.object({query: z.string().min(2).max(3000)}),
  add_transaction: z.object({
    amount: z.number().positive(),
    type: z.enum(["INCOME", "EXPENSE"]).default("EXPENSE"),
    category: z.string().min(1),
    description: z.string().min(1),
    merchant: z.string().optional(),
    date: z.string().optional(),
  }),
  create_budget: z.object({
    category: z.string().min(1),
    amount: z.number().positive(),
    month: z.number().int().min(1).max(12),
    year: z.number().int().min(2000).max(2100),
  }),
};

const FUNCTION_DECLARATIONS = [
  {
    name: "run_sql",
    description: "Run a read-only SELECT SQL query to fetch raw transaction or budget data.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "The read-only SELECT SQL statement" },
      },
      required: ["query"],
    },
  },
  {
    name: "get_budgets",
    description: "Retrieve configured budgets, spending progress, and remaining balances.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        month: { type: "integer", description: "Month 1-12" },
        year: { type: "integer", description: "Year e.g. 2026" },
      },
    },
  },
  {
    name: "get_spending_summary",
    description: "Calculate deterministic spending breakdown grouped by category, merchant, or month.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        from: { type: "string", description: "Start date YYYY-MM-DD" },
        to: { type: "string", description: "End date YYYY-MM-DD" },
        groupBy: { type: "string", enum: ["category", "merchant", "month"], description: "Group dimension" },
      },
    },
  },
  {
    name: "forecast_spending",
    description: "Project future expenses using deterministic historical daily run rate. No LLM math.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        category: { type: "string", description: "Category name or empty for all" },
        horizonDays: { type: "integer", description: "Forecast days (default 30)" },
      },
    },
  },
  {
    name: "search_tax_knowledge",
    description: "Search India tax knowledge base for official tax rules, deductions, and exemptions.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Tax query to search" },
      },
      required: ["query"],
    },
  },
  {
    name: "search_financial_knowledge",
    description: "Search verified public financial education sources for definitions, budgeting and financial literacy.",
    parametersJsonSchema: {type:"object",properties:{query:{type:"string"}},required:["query"]},
  },
  {
    name: "search_private_documents",
    description: "Search only the authenticated user's uploaded documents when the user asks about their files.",
    parametersJsonSchema: {type:"object",properties:{query:{type:"string"}},required:["query"]},
  },
  {
    name: "add_transaction",
    description: "Create a new transaction. (WRITE TOOL: Produces a pending action requiring user confirmation).",
    parametersJsonSchema: {
      type: "object",
      properties: {
        amount: { type: "number", description: "Amount in INR" },
        type: { type: "string", enum: ["INCOME", "EXPENSE"], description: "Type" },
        category: { type: "string", description: "Category name" },
        description: { type: "string", description: "Description or note" },
        merchant: { type: "string", description: "Merchant name" },
        date: { type: "string", description: "Date YYYY-MM-DD" },
      },
      required: ["amount", "category", "description"],
    },
  },
  {
    name: "create_budget",
    description: "Create or update a budget. (WRITE TOOL: Produces a pending action requiring user confirmation).",
    parametersJsonSchema: {
      type: "object",
      properties: {
        category: { type: "string", description: "Category name" },
        amount: { type: "number", description: "Budget amount in INR" },
        month: { type: "integer", description: "Month 1-12" },
        year: { type: "integer", description: "Year e.g. 2026" },
      },
      required: ["category", "amount", "month", "year"],
    },
  },
];

// ==========================================
// DETERMINISTIC TOOL HANDLERS
// ==========================================

const executeSpendingSummary = async (args, userId) => {
  const { from, to, groupBy } = args;
  const where = {
    account: { userId },
    type: "EXPENSE",
    ...(from || to
      ? {
          date: {
            ...(from && { gte: new Date(from) }),
            ...(to && { lte: new Date(to) }),
          },
        }
      : {}),
  };

  const txs = await prisma.transaction.findMany({
    where,
    include: { category: true },
  });

  const totals = new Map();
  for (const t of txs) {
    let key = "Other";
    if (groupBy === "merchant") {
      key = t.merchant || t.description || "Unknown";
    } else if (groupBy === "month") {
      const d = new Date(t.date);
      key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    } else {
      key = t.category?.name || "Uncategorized";
    }

    const current = totals.get(key) || { group: key, total: 0, count: 0 };
    current.total += t.amount;
    current.count += 1;
    totals.set(key, current);
  }

  const results = Array.from(totals.values()).sort((a, b) => b.total - a.total);
  const grandTotal = results.reduce((acc, r) => acc + r.total, 0);

  return {
    groupBy,
    period: { from: from || "all", to: to || "all" },
    totalSpending: grandTotal,
    transactionCount: txs.length,
    groups: results.slice(0, 20),
  };
};

const executeSpendingForecast = async (args, userId) => {
  const { category, horizonDays = 30 } = args;
  const now = new Date();
  const past30Days = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const where = {
    account: { userId },
    type: "EXPENSE",
    date: { gte: past30Days, lte: now },
    ...(category ? { category: { name: { equals: category, mode: "insensitive" } } } : {}),
  };

  const agg = await prisma.transaction.aggregate({
    where,
    _sum: { amount: true },
    _count: { id: true },
  });

  const totalSpent = agg._sum.amount || 0;
  const dailyAverage = totalSpent / 30;
  const projectedSpending = Math.round(dailyAverage * horizonDays);

  return {
    method: "historical_daily_average_run_rate",
    inputs: {
      category: category || "all_categories",
      horizonDays,
      historicalSampleDays: 30,
      historicalTotalSpent: Math.round(totalSpent),
      historicalCount: agg._count.id,
    },
    dailyAverage: Number(dailyAverage.toFixed(2)),
    projectedSpending,
    explanation: `Based on your recent 30-day spending of ₹${Math.round(totalSpent).toLocaleString("en-IN")}, your projected expense for the next ${horizonDays} days is ₹${projectedSpending.toLocaleString("en-IN")}.`,
  };
};

const RAG_TOOLS = new Set(["search_tax_knowledge","search_financial_knowledge","search_private_documents"]);
const READ_TOOLS = new Set(["run_sql","get_budgets","get_spending_summary","forecast_spending"]);
const WRITE_TOOLS = new Set(["add_transaction","create_budget"]);
function knowledgeTool(question) {
  return DOC_QUERY.test(question) ? "search_private_documents" : TAX_QUERY.test(question) ? "search_tax_knowledge" : "search_financial_knowledge";
}
async function getGroundedResult({tool,message,userId,query=message}) {
  const scope = tool==="search_private_documents"?"private":"public";
  const topic = tool==="search_tax_knowledge"?"tax":tool==="search_financial_knowledge"?"literacy":undefined;
  // Preserve the original question and year. A model may propose a search phrase but cannot change access scope.
  const originalYear=getYear(message);
  const result=await getRagService().answer(query===message?message:message+"\nSearch terms: "+query.slice(0,500),{scope,topic,userId,financialYear:originalYear});
  return {result,step:{tool,args:{scope,topic,financialYear:originalYear},summary:result.status+": "+result.sources.length+" validated evidence excerpts",latencyMs:result.latencyMs||0}};
}
// ==========================================
// MAIN TOOL-CALLING AGENT LOOP
// ==========================================

const SYSTEM_INSTRUCTION = `
You are CashFlow AI's Financial Copilot with real-time verified access to the user's financial database.

Critical Operating Guidelines:
1. Grounding: Answer ONLY from verified tool results. NEVER invent numbers, account balances, transaction records, or tax rules.
2. Incomplete Data: If data is missing or not returned by tools, clearly say "Data not found" or describe what is missing.
3. Write Safety: When the user asks to add a transaction or budget, call the appropriate write tool (add_transaction or create_budget). Note to the user that write operations require their manual confirmation before execution.
4. Tool Selection: For general spending, category, or merchant queries (e.g., "How much did I spend?", "What is my biggest expense?", "Spending by category"), use get_spending_summary(from, to, groupBy) as it directly computes verified totals. If writing SQL with run_sql, use standard PostgreSQL dialect (e.g., DATE_TRUNC, CURRENT_DATE; never SQLite strftime). Once you receive the tool output with the relevant numbers, immediately synthesize your final answer and present it clearly to the user.
5. Professional Style: Keep responses concise, well-structured with bullet points and bold financial figures in INR (₹).
6. Knowledge: For external financial education call search_financial_knowledge; for tax rules call search_tax_knowledge; for user-uploaded files call search_private_documents. The server separately selects and validates source excerpts; tool outputs here contain only status and counts. Do not invent external facts. On queries combining records and knowledge, use the appropriate read-only database tools as well. Never request a write tool during a knowledge query.
`.trim();

/**
 * Runs the tool-calling agent loop.
 *
 * @param {object} params
 * @param {string} params.message - Current user prompt
 * @param {Array<object>} [params.conversationHistory] - Previous conversation turns
 * @param {string} params.userId - Authenticated user ID (injected server-side)
 * @returns {Promise<{ answer: string, steps: Array<object>, pendingActions: Array<object> }>}
 */
const runFinanceAgent = async ({ message, conversationHistory = [], userId, mode = "auto" }) => {
  if (!userId) {
    throw new Error("Authentication required: userId must be provided server-side.");
  }

  const startTime = Date.now();
  const steps = [];
  const pendingActions = [];
  const groundedResults = [];
  const verifiedData = [];
  const retrievalByTool = new Map();
  // Explicit document/knowledge mode bypasses the tool-calling model entirely; it cannot issue a write.
  if (mode==="knowledge" || mode==="documents") {
    const tool=mode==="documents"?"search_private_documents":TAX_QUERY.test(message)?"search_tax_knowledge":"search_financial_knowledge";
    const {result,step}=await getGroundedResult({tool,message,userId});
    return {answer:result.answer,steps:[step],pendingActions:[],groundingStatus:result.status,sources:result.sources,verifiedData:[]};
  }
  // Tax and personal-document questions fail closed even if the agent forgets to call retrieval.
  const preflight = mode==="hybrid" || TAX_QUERY.test(message) || DOC_QUERY.test(message);
  if (preflight) {
    const tool=knowledgeTool(message);
    const grounded=await getGroundedResult({tool,message,userId});
    retrievalByTool.set(tool,grounded);
    groundedResults.push(grounded.result);
    steps.push(grounded.step);
    // In automatic mode, a purely informational query need not run a tool loop.
    if(mode!=="hybrid"&&!/\b(my|our|i|me|personal|spent|paid)\b/i.test(message)) {
      return {answer:grounded.result.answer,steps,pendingActions:[],sources:grounded.result.sources,groundingStatus:grounded.result.status,verifiedData:[]};
    }
  }
  const readOnly = mode==="hybrid" || preflight;
  let lastCallSignature = "";
  let totalPromptTokens = 0;
  let totalCompletionTokens = 0;

  // Build initial contents array
  const contents = [];
  if (Array.isArray(conversationHistory)) {
    for (const turn of conversationHistory.slice(-8)) {
      if (turn.role && turn.text) {
        contents.push({
          role: turn.role === "assistant" || turn.role === "model" ? "model" : "user",
          parts: [{ text: turn.text }],
        });
      }
    }
  }
  contents.push({
    role: "user",
    parts: [{ text: message }],
  });

  let finalAnswer = "";
  let iteration = 0;

  while (iteration < MAX_ITERATIONS) {
    iteration++;

    // Check overall timeout
    if (Date.now() - startTime > AGENT_TIMEOUT_MS) {
      finalAnswer = finalAnswer || "I reached the maximum allowable processing time for this financial inquiry. Here is the partial information retrieved above.";
      break;
    }

    // Call Gemini with tools configured via central wrapper (writes AiCallLog for each iteration)
    let geminiRes;
    try {
      geminiRes = await callGemini({
        agentName: "finance_agent",
        contents,
        systemInstruction: SYSTEM_INSTRUCTION,
        tools: [{ functionDeclarations: readOnly ? FUNCTION_DECLARATIONS.filter(t=>!WRITE_TOOLS.has(t.name)) : FUNCTION_DECLARATIONS }],
        userId,
      });
    } catch (err) {
      console.error(`[FinanceAgent] Gemini API error at iteration ${iteration}:`, err.message);
      finalAnswer = finalAnswer || `An error occurred while communicating with the AI service: ${err.message}`;
      break;
    }

    const response = geminiRes.raw;
    if (geminiRes.totalTokens) {
      totalPromptTokens += geminiRes.promptTokens || 0;
      totalCompletionTokens += geminiRes.completionTokens || 0;
    }

    const functionCalls = response?.functionCalls || [];

    // If no function calls returned, model produced final answer text
    if (!functionCalls || functionCalls.length === 0) {
      finalAnswer = response?.text || "I have analyzed your request based on available records.";
      break;
    }

    // Preserve model turn with complete candidate parts (including thoughtSignature & call IDs)
    const modelTurn = response?.candidates?.[0]?.content || {
      role: "model",
      parts: functionCalls.map((c) => ({ functionCall: c })),
    };
    contents.push(modelTurn);

    const toolResponseParts = [];

    // Process function calls. Even if a model requests a write in a read-only turn, reject it.
    const containsRag = functionCalls.some(c=>RAG_TOOLS.has(c.name));
    for (const call of functionCalls) {
      const toolName = call.name;
      const rawArgs = call.args || {};

      // Stop on repeated identical calls to avoid infinite loops
      const callSignature = `${toolName}:${JSON.stringify(rawArgs)}`;
      if (callSignature === lastCallSignature) {
        finalAnswer = response?.text || "Identified loop in tool queries. Returning verified data collected so far.";
        break;
      }
      lastCallSignature = callSignature;

      let toolResult;
      let summary = "";
      const toolStart = Date.now();

      try {
        // Validate arguments with Zod
        const schema = ToolArgSchemas[toolName];
        const validatedArgs = schema ? schema.parse(rawArgs) : rawArgs;
        if (WRITE_TOOLS.has(toolName) && (readOnly || containsRag || groundedResults.length)) {
          throw new Error("Writes are disabled for knowledge and hybrid queries.");
        }

        switch (toolName) {
          case "run_sql": {
            toolResult = await executeHardenedSql(validatedArgs.query, userId);
            summary = `Executed SQL: retrieved ${Array.isArray(toolResult) ? toolResult.length : 0} rows`;
            break;
          }
          case "get_budgets": {
            const now = new Date();
            const month = validatedArgs.month || now.getMonth() + 1;
            const year = validatedArgs.year || now.getFullYear();
            const budgets = await getBudgets(userId, month, year);
            toolResult = budgets.slice(0, 15);
            summary = `Retrieved ${budgets.length} budgets for ${year}-${month}`;
            break;
          }
          case "get_spending_summary": {
            toolResult = await executeSpendingSummary(validatedArgs, userId);
            summary = `Spending summary: total ₹${toolResult.totalSpending.toLocaleString("en-IN")} across ${toolResult.groups.length} groups`;
            break;
          }
          case "forecast_spending": {
            toolResult = await executeSpendingForecast(validatedArgs, userId);
            summary = `Forecast: projected ₹${toolResult.projectedSpending.toLocaleString("en-IN")} for ${validatedArgs.horizonDays || 30} days`;
            break;
          }
          case "search_tax_knowledge":
          case "search_financial_knowledge":
          case "search_private_documents": {
            // Document bytes never enter a tool-enabled model context.
            let grounded=retrievalByTool.get(toolName);
            if(!grounded) {
              grounded=await getGroundedResult({tool:toolName,message,userId,query:validatedArgs.query});
              retrievalByTool.set(toolName,grounded);
              groundedResults.push(grounded.result);
            }
            toolResult={status:grounded.result.status,sourceCount:grounded.result.sources.length,message:grounded.result.message};
            summary=grounded.step.summary;
            break;
          }
          case "add_transaction": {
            // WRITE tool: Store PendingAiAction (10 min expiry)
            const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
            const actionSummary = `Add ${validatedArgs.type} transaction of ₹${validatedArgs.amount} in ${validatedArgs.category} ("${validatedArgs.description}")`;

            const pending = await prisma.pendingAiAction.create({
              data: {
                userId,
                tool: "add_transaction",
                argsJson: JSON.stringify(validatedArgs),
                status: "PENDING",
                expiresAt,
              },
            });

            pendingActions.push({
              actionId: pending.id,
              tool: "add_transaction",
              summary: actionSummary,
              expiresAt: pending.expiresAt,
            });

            toolResult = {
              actionId: pending.id,
              status: "PENDING",
              summary: actionSummary,
              expiresAt: pending.expiresAt,
              message: "Action staged. Requires explicit user confirmation via POST /api/ai/agent/confirm before execution.",
            };
            summary = actionSummary;
            break;
          }
          case "create_budget": {
            // WRITE tool: Store PendingAiAction (10 min expiry)
            const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
            const actionSummary = `Set ${validatedArgs.category} budget to ₹${validatedArgs.amount} for ${validatedArgs.year}-${validatedArgs.month}`;

            const pending = await prisma.pendingAiAction.create({
              data: {
                userId,
                tool: "create_budget",
                argsJson: JSON.stringify(validatedArgs),
                status: "PENDING",
                expiresAt,
              },
            });

            pendingActions.push({
              actionId: pending.id,
              tool: "create_budget",
              summary: actionSummary,
              expiresAt: pending.expiresAt,
            });

            toolResult = {
              actionId: pending.id,
              status: "PENDING",
              summary: actionSummary,
              expiresAt: pending.expiresAt,
              message: "Budget action staged. Requires explicit user confirmation via POST /api/ai/agent/confirm before execution.",
            };
            summary = actionSummary;
            break;
          }
          default: {
            toolResult = { error: `Unknown tool: ${toolName}` };
            summary = `Unknown tool ${toolName}`;
          }
        }
      } catch (err) {
        console.error(`[FinanceAgent] Tool execution error (${toolName}):`, err.message);
        toolResult = { error: err.message };
        summary = `Error: ${err.message}`;
      }

      if (READ_TOOLS.has(toolName) && toolResult && !toolResult.error) {
        // Serialize PostgreSQL bigint counts without precision loss.
        toolResult=JSON.parse(JSON.stringify(toolResult,(_,v)=>typeof v==="bigint"?v.toString():v));
        // Maintain actual tool output for a hybrid response, never trust model-generated numbers.
        verifiedData.push({tool:toolName,data:toolResult});
      }
      const toolLatency = Date.now() - toolStart;
      steps.push({
        tool: toolName,
        args: rawArgs,
        summary,
        latencyMs: toolLatency,
      });

      toolResponseParts.push({
        functionResponse: {
          name: toolName,
          ...(call.id ? { id: call.id } : {}),
          response: { output: toolResult },
        },
      });
    }

    // Append function response turn to conversation contents
    if (toolResponseParts.length > 0) {
      contents.push({
        role: "user",
        parts: toolResponseParts,
      });
    }
  }

  // If the auto router returns factual prose without using any tool, do not use it as
  // a knowledge answer. Route to retrieval; allow only narrow conversational greetings.
  if (!groundedResults.length && !verifiedData.length && !pendingActions.length &&
      !steps.length && !/^(hi|hello|hey|namaste|help|what can you do|who are you)[.!?\s]*$/i.test(message.trim())) {
    const grounded=await getGroundedResult({tool:knowledgeTool(message),message,userId});
    groundedResults.push(grounded.result);
    steps.push(grounded.step);
  }
  if (groundedResults.length) {
    // Deduplicate citations and construct one response from exact verified excerpts, not agent prose.
    const sources=[];
    for(const result of groundedResults)for(const source of result.sources) {
      if(!sources.some(s=>s.chunkId===source.chunkId&&s.quote===source.quote)&&sources.length<8)sources.push(source);
    }
    const notices=[...new Set(groundedResults.filter(r=>r.status!=="grounded").map(r=>r.answer))];
    const taxNotice=groundedResults.find(r=>r.disclaimer)?.disclaimer;
    const text=[...sources.map((s,i)=>"["+ (i+1) +"] "+s.quote),...notices,...(taxNotice?[taxNotice]:[])].join("\n\n");
    return {answer:text || "Insufficient evidence.",steps,pendingActions:[],sources,
      groundingStatus:sources.length?"grounded":groundedResults[0].status,verifiedData};
  }

  return {
    answer: finalAnswer || "Completed processing your financial request.",
    steps,
    pendingActions,
  };
};

// ==========================================
// CONFIRMATION HANDLER (POST /api/ai/agent/confirm)
// ==========================================

const confirmPendingAction = async ({ actionId, cancel = false, userId }) => {
  if (!actionId || !userId) {
    throw new Error("actionId and userId are required");
  }

  const action = await prisma.pendingAiAction.findFirst({
    where: { id: actionId, userId },
  });

  if (!action) {
    const error = new Error("Pending action not found or belongs to another user.");
    error.statusCode = 404;
    throw error;
  }

  if (action.status !== "PENDING") {
    const error = new Error(`Action has already been processed with status: ${action.status}`);
    error.statusCode = 400;
    throw error;
  }

  if (new Date() > action.expiresAt) {
    await prisma.pendingAiAction.update({
      where: { id: actionId },
      data: { status: "EXPIRED" },
    });
    const error = new Error("Action has expired (10-minute limit exceeded). Please re-request through the agent.");
    error.statusCode = 400;
    throw error;
  }

  if (cancel) {
    const updated = await prisma.pendingAiAction.update({
      where: { id: actionId },
      data: { status: "CANCELLED" },
    });
    return {
      success: true,
      status: "CANCELLED",
      message: "Action was cancelled by user.",
    };
  }

  // Execute confirmed action idempotently
  const args = JSON.parse(action.argsJson);
  let result;

  if (action.tool === "add_transaction") {
    const { createTransaction } = require("../../transaction/transaction.service");
    const { nameToId } = await getCategoryMap();
    const categoryId = resolveCategoryId(args.category, nameToId);

    // Find default account for user
    const account = await prisma.account.findFirst({
      where: { userId },
    });
    if (!account) {
      throw new Error("No active bank account found to record transaction against.");
    }

    result = await createTransaction(
      {
        accountId: account.id,
        categoryId,
        amount: args.amount,
        type: args.type || "EXPENSE",
        description: args.description,
        merchant: args.merchant || args.description,
        date: args.date || new Date().toISOString(),
      },
      userId
    );
  } else if (action.tool === "create_budget") {
    const { createBudget } = require("../../budget/budget.service");
    const { nameToId } = await getCategoryMap();
    const categoryId = resolveCategoryId(args.category, nameToId);

    result = await createBudget(
      {
        categoryId,
        amount: args.amount,
        month: args.month,
        year: args.year,
      },
      userId
    );
  } else {
    throw new Error(`Unsupported pending action tool: ${action.tool}`);
  }

  // Update status to CONFIRMED
  await prisma.pendingAiAction.update({
    where: { id: actionId },
    data: { status: "CONFIRMED" },
  });

  return {
    success: true,
    status: "CONFIRMED",
    message: "Action confirmed and executed successfully.",
    result,
  };
};

module.exports = {
  runFinanceAgent,
  confirmPendingAction,
  FUNCTION_DECLARATIONS,
  ToolArgSchemas,
};
