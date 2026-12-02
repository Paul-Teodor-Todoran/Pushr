import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, ApiError, json, setCsrf } from './api';
import type { User } from './types';
const Context = createContext<{
  user: User | null; loading: boolean; error: string; retry: () => void;
  login: (email: string,password: string) => Promise<void>; logout: () => Promise<void>; updateUser: (user: User) => void;
}>(null!);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user,setUser] = useState<User | null>(null); const [loading,setLoading] = useState(true); const [error,setError] = useState(''); const [version,setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    async function restore() {
      setLoading(true); setError('');
      try { const profile = await api<User>('/me'); const csrf = await api<{csrfToken: string}>('/auth/csrf'); if (active) { setUser(profile); setCsrf(csrf.csrfToken); } }
      catch (error) { if (active) { if (error instanceof ApiError && error.status === 401) setUser(null); else setError((error as Error).message); } }
      finally { if (active) setLoading(false); }
    }
    void restore();
    const expire = () => { setUser(null); setCsrf(''); };
    window.addEventListener('pushr:expired',expire);
    return () => { active = false; window.removeEventListener('pushr:expired',expire); };
  },[version]);
  async function login(email: string,password: string) {
    const result = await api<{user: User; csrfToken: string}>('/auth/login',json('POST',{email,password})); setCsrf(result.csrfToken); setUser(result.user);
  }
  async function logout() { await api('/auth/logout',json('POST')); setCsrf(''); setUser(null); }
  return <Context.Provider value={{user,loading,error,retry: () => setVersion(v => v+1),login,logout,updateUser: setUser}}>{children}</Context.Provider>;
}
export const useAuth = () => useContext(Context);
