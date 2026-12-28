import { useCallback, useEffect, useState, type ReactNode } from "react";
import { authService } from "../services/auth.service";
import type { AuthResponse, LoginPayload, RegisterPayload, User } from "../types/auth";

import { AuthContext } from "./auth-context";

const TOKEN_KEY = "cashflow_token";
const USER_KEY = "cashflow_user";

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshUser = async (): Promise<User | null> => {
    try {
      const token = localStorage.getItem(TOKEN_KEY);
      if (!token) return null;
      const latestUser = await authService.me();
      if (latestUser) {
        setUser(latestUser);
        localStorage.setItem(USER_KEY, JSON.stringify(latestUser));
        return latestUser;
      }
      return null;
    } catch {
      console.warn("Failed to refresh user profile from server.");
      return null;
    }
  };

  const updateUser = useCallback((updatedData: Partial<User>) => {
    setUser((prev) => {
      if (!prev) return null;
      const merged = { ...prev, ...updatedData };
      localStorage.setItem(USER_KEY, JSON.stringify(merged));
      return merged;
    });
  }, []);

  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    const storedUser = localStorage.getItem(USER_KEY);

    if (token && storedUser) {
      try {
        setUser(JSON.parse(storedUser));
      } catch {
        console.warn("Failed to parse cached user.");
      }
      // Re-validate against server to verify active subscription expiration status
      refreshUser();
    }
    setIsLoading(false);
  }, []);

  const applyAuthResponse = ({ token, user: authenticatedUser }: AuthResponse) => {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(authenticatedUser));
    setUser(authenticatedUser);
  };

  const login = async (payload: LoginPayload) => {
    applyAuthResponse(await authService.login(payload));
  };

  const register = async (payload: RegisterPayload) => {
    applyAuthResponse(await authService.register(payload));
  };

  const loginWithGoogle = async (token: string) => {
    applyAuthResponse(await authService.googleLogin(token));
  };

  const loginWithDemo = async () => {
    applyAuthResponse(await authService.demoLogin());
  };

  const logout = () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        login,
        register,
        loginWithGoogle,
        loginWithDemo,
        logout,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
