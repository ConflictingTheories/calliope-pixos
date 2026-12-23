import { useState, useCallback } from 'react';

const ACCOUNT_SESSION_KEY = 'pixospritz_account_session';

/**
 * Manages persisted PixoSpritz account session state in localStorage.
 * Supports both HttpOnly cookie web sessions (`{ user, token: null }`) and
 * Bearer token sessions for Tauri desktop clients.
 */
export function useAccountSession() {
  const [accountSession, setAccountSession] = useState(() => {
    try {
      const raw = localStorage.getItem(ACCOUNT_SESSION_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed?.user ? parsed : null;
    } catch {
      return null;
    }
  });
  const [showAccountModal, setShowAccountModal] = useState(false);

  const signInAccount = useCallback((user, token = null) => {
    const next = user ? { user, token: token || null } : null;
    setAccountSession(next);
    try {
      // Never persist raw JWTs in web localStorage; keep only user metadata (cookies handle web auth)
      if (next) {
        const stored =
          typeof window !== 'undefined' && window.pixosDesktop
            ? next
            : { user: next.user, token: null };
        localStorage.setItem(ACCOUNT_SESSION_KEY, JSON.stringify(stored));
      } else {
        localStorage.removeItem(ACCOUNT_SESSION_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  return {
    accountSession,
    setAccountSession,
    showAccountModal,
    setShowAccountModal,
    signInAccount,
  };
}
