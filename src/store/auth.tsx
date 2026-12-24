import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, setUnauthorizedHandler } from '../api/client';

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

export function AuthProvider({ children }: { children: React.ReactNode }) {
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
    setSessionExpired(false);
    setUser(data.user);
  };

  const logout = async () => {
    await AsyncStorage.removeItem('token');
    await AsyncStorage.removeItem('user');
    setUser(null);
  };

  return <Ctx.Provider value={{ user, loading, sessionExpired, login, logout }}>{children}</Ctx.Provider>;
}
