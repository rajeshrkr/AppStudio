import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { http, readSession, writeSession, UNAUTHORIZED_EVENT } from '../api/httpClient';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => readSession());
  const [signOutReason, setSignOutReason] = useState(null);

  const login = useCallback(async (userName, password) => {
    const result = await http.post('/auth/login', { userName, password });
    writeSession(result);
    setSignOutReason(null);
    setSession(result);
    return result.user;
  }, []);

  const logout = useCallback((reason = null) => {
    writeSession(null);
    setSignOutReason(reason);
    setSession(null);
  }, []);

  useEffect(() => {
    const onUnauthorized = (event) => logout(event.detail || 'Your session has ended. Please sign in again.');
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [logout]);

  const value = useMemo(
    () => ({ user: session?.user || null, isAuthenticated: Boolean(session?.token), login, logout, signOutReason }),
    [session, login, logout, signOutReason],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
