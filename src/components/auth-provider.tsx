'use client';
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, post } from '@/lib/client';
import type { User } from '@/lib/types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string, captcha?: { id: string; code: string }) => Promise<User>;
  register: (input: Record<string, unknown>) => Promise<{ user: User; pending?: boolean }>;
  logout: () => Promise<void>;
  refresh: () => Promise<unknown>;
  setUser: (user: User | null) => void;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['auth'],
    queryFn: () => api<User | null>('/auth/me'),
    retry: false,
    staleTime: 30_000,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['auth'] });
  const login = async (username: string, password: string, captcha?: { id: string; code: string }) => {
    const data = await post<{ user: User }>('/auth/login', { username, password, captchaId: captcha?.id, captchaCode: captcha?.code });
    qc.setQueryData(['auth'], data.user);
    return data.user;
  };
  const register = async (input: Record<string, unknown>) => {
    const data = await post<{ user: User; pending?: boolean }>('/auth/register', input);
    // 注册审核模式下不签发会话，前端也不应缓存登录态
    if (!data.pending) qc.setQueryData(['auth'], data.user);
    return data;
  };
  const logout = async () => {
    await post('/auth/logout');
    try {
      for (const key of Object.keys(sessionStorage)) {
        if (key.startsWith('isvrc-editor:')) sessionStorage.removeItem(key);
      }
    } catch { /* 浏览器禁用会话存储时仍可退出 */ }
    qc.setQueryData(['auth'], null);
    qc.clear();
  };
  const setUser = (user: User | null) => qc.setQueryData(['auth'], user);
  return (
    <AuthContext.Provider value={{ user: query.data ?? null, loading: query.isLoading, login, register, logout, refresh, setUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside provider');
  return ctx;
}