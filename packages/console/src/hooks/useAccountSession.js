import { useState, useCallback } from 'react';

const ACCOUNT_SESSION_KEY = 'pixospritz_account_session';

/**
 * Manages persisted PixoSpritz account session state in localStorage.
 */
export function useAccountSession() {
  const [accountSession, setAccountSession] = useState(() => {
    try {
      const raw = localStorage.getItem(ACCOUNT_SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [showAccountModal, setShowAccountModal] = useState(false);

  const signInAccount = useCallback((user, token = null) => {
    const next = user && token ? { user, token } : null;
    setAccountSession(next);
    try {
      if (next) localStorage.setItem(ACCOUNT_SESSION_KEY, JSON.stringify(next));
      else localStorage.removeItem(ACCOUNT_SESSION_KEY);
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
