import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Renders the AccountModal component.
 * @param {{ open: boolean, accountSession: Record<string, any>, onSignIn: Function, onViewLibrary: Function, [key: string]: any }} props - Component props.
 * @returns {JSX.Element|null}
 */
export default function AccountModal({
  open,
  accountSession,
  onSignIn,
  onViewLibrary,
  onSignOut,
  onClose,
}) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const modalRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const prevFocus = typeof document !== 'undefined' ? document.activeElement : null;
    const container = modalRef.current;
    const first = container?.querySelector(FOCUSABLE);
    first?.focus?.();

    const onKeyDown = e => {
      if (e.key === 'Escape') {
        onClose?.();
        return;
      }
      if (e.key === 'Tab' && container) {
        const nodes = Array.from(container.querySelectorAll(FOCUSABLE));
        if (nodes.length === 0) return;
        const firstNode = nodes[0];
        const lastNode = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === firstNode) {
          e.preventDefault();
          lastNode.focus();
        } else if (!e.shiftKey && document.activeElement === lastNode) {
          e.preventDefault();
          firstNode.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      prevFocus?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="hub-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="PixoSpritz Account"
      onClick={onClose}
    >
      <div className="hub-modal" ref={modalRef} onClick={e => e.stopPropagation()}>
        <div className="hub-modal-header">
          <strong>PixoSpritz Account &amp; Library</strong>
          <button type="button" className="launcher-button secondary compact" onClick={onClose}>
            Close
          </button>
        </div>
        {accountSession?.user ? (
          <div>
            <p className="hub-modal-copy">
              Signed in as <strong>{accountSession.user.displayName}</strong> (
              {accountSession.user.email}). Your claimed <code>.pxz</code> library from the Creator
              Portal is linked to PixoSpritz Console; <code>.pxa</code> avatars remain stored
              locally on your device.
            </p>
            <div className="hub-modal-actions hub-modal-actions-gap">
              <button type="button" className="launcher-button compact" onClick={onViewLibrary}>
                View My Library
              </button>
              <button
                type="button"
                className="launcher-button secondary compact"
                onClick={onSignOut}
              >
                Sign Out
              </button>
            </div>
          </div>
        ) : (
          <div>
            <p className="hub-modal-copy">
              Public cartridges are free to play without an account. Sign in or register to connect
              to a configured Creator Portal server to access your <code>.pxz</code> library;{' '}
              <code>.pxa</code> avatars remain stored locally on your device.
            </p>
            <div className="hub-modal-actions hub-modal-actions-gap" style={{ marginBottom: 10 }}>
              <button
                type="button"
                className={`launcher-button compact${mode === 'login' ? '' : ' secondary'}`}
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
              >
                Sign In
              </button>
              <button
                type="button"
                className={`launcher-button compact${mode === 'register' ? '' : ' secondary'}`}
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
              >
                Create Account
              </button>
            </div>
            <form
              onSubmit={async e => {
                e.preventDefault();
                setError('');
                const clean = email.trim();
                if (!clean || password.length < 6) {
                  setError('Enter your email/username and password (min 6 chars).');
                  return;
                }
                const apiBase = (typeof window !== 'undefined' && window.PIXOS_API_BASE) || '/api';
                const endpoint = mode === 'register' ? '/auth/register' : '/auth/login';
                const payload =
                  mode === 'register'
                    ? {
                        email: clean,
                        password,
                        displayName: displayName.trim() || clean.split('@')[0],
                      }
                    : { email: clean, password };
                try {
                  const res = await fetch(`${apiBase}${endpoint}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                  });
                  const data = await res.json().catch(() => ({}));
                  if (res.ok && data.user) {
                    onSignIn(data.user, data.token);
                    onClose();
                    return;
                  }
                  if (res.status === 400 || res.status === 401 || res.status === 409) {
                    setError(
                      data.error ||
                        (mode === 'register'
                          ? 'Unable to register account.'
                          : 'Invalid email or password.')
                    );
                    return;
                  }
                  throw new Error(data.error || 'Account server is offline');
                } catch {
                  setError(
                    'Creator Portal server is currently unreachable. Public cartridges remain free to play offline.'
                  );
                }
              }}
              className="account-login-form"
            >
              {mode === 'register' && (
                <input
                  type="text"
                  placeholder="Display name"
                  value={displayName}
                  onChange={e => setDisplayName(e.target.value)}
                  className="account-login-input"
                />
              )}
              <input
                type="text"
                placeholder={mode === 'register' ? 'Email address' : 'Email or username'}
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
                className="account-login-input"
              />
              <input
                type="password"
                placeholder="Password (min 6 chars)"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                className="account-login-input"
              />
              {error && <p className="account-login-error">{error}</p>}
              <button type="submit" className="launcher-button compact">
                {mode === 'register' ? 'Create Account' : 'Sign In'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

AccountModal.propTypes = {
  open: PropTypes.bool,
  accountSession: PropTypes.object,
  onSignIn: PropTypes.func.isRequired,
  onViewLibrary: PropTypes.func.isRequired,
  onSignOut: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};
