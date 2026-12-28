import api from "./api";
import type { ApiResponse } from "../types/api";
import type {
  CategoryBreakdownResponse,
  DashboardSummary,
  MonthlyTrendItem,
} from "../types/dashboard";

export const dashboardService = {
  getSummary: async () => {
    const res = await api.get<ApiResponse<DashboardSummary>>(
      "/dashboard/summary"
    );
    return res.data.data;
  },

  getCategoryBreakdown: async (month?: number | string, year?: number) => {
    const res = await api.get<ApiResponse<CategoryBreakdownResponse>>(
      "/dashboard/category-breakdown",
      {
        params: { month, year },
      }
    );
    return res.data.data;
  },

  getMonthlyTrend: async () => {
    const res = await api.get<ApiResponse<MonthlyTrendItem[]>>(
      "/dashboard/monthly-trend"
    );
    return res.data.data;
  },
};
