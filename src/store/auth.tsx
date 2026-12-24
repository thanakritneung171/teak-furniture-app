import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import { api, setUnauthorizedHandler } from '../api/client';
import { onUserChanged } from '../offline/sync';

export type User = {
  id: string;
  name: string;
  phone: string;
  role: 'ADMIN' | 'SUPERVISOR' | 'WORKER';
  station?: { id: string; code: string; label: string } | null;
};

type AuthCtx = {
  user: User | null;
  loading: boolean;
  sessionExpired: boolean;
  login: (pin: string) => Promise<void>;
  logout: () => Promise<void>;
};

const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);
export const useAuth = () => useContext(Ctx);

// cache ของ service worker แยกตาม URL ไม่แยกตามคน → ต้องล้างเมื่อเปลี่ยนผู้ใช้
async function clearApiCache() {
  try {
    await (globalThis as any).caches?.delete('api-cache');
  } catch {
    // เนทีฟ/เบราว์เซอร์ที่ไม่มี Cache API
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const token = await AsyncStorage.getItem('token');
        const u = await AsyncStorage.getItem('user');
        if (token && u) setUser(JSON.parse(u));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setSessionExpired(true);
      logout();
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const login = async (pin: string) => {
    const { data } = await api.post('/auth/login', { pin });
    await AsyncStorage.setItem('token', data.accessToken);
    await AsyncStorage.setItem('user', JSON.stringify(data.user));
    // ไม่ให้คนใหม่เห็นงาน/แจ้งเตือนของคนก่อน
    qc.clear();
    await clearApiCache();
    setSessionExpired(false);
    setUser(data.user);
    onUserChanged(); // ส่งงานที่ค้างจากตอนออฟไลน์/หมดเวลา
  };

  const logout = async () => {
    await AsyncStorage.removeItem('token');
    await AsyncStorage.removeItem('user');
    setUser(null);
    onUserChanged();
  };

  return <Ctx.Provider value={{ user, loading, sessionExpired, login, logout }}>{children}</Ctx.Provider>;
}
