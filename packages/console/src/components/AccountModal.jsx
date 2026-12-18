import { useState } from 'react';
import PropTypes from 'prop-types';
import { Button, Input, Modal } from '@pixospritz/ui';

/**
 * Renders the AccountModal component using @pixospritz/ui Modal, Input, and Button primitives.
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

  if (!open) return null;

  return (
    <Modal title="PixoSpritz Account & Library" onClose={onClose} modalClassName="hub-modal">
      {accountSession?.user ? (
        <div>
          <p className="hub-modal-copy">
            Signed in as <strong>{accountSession.user.displayName}</strong> (
            {accountSession.user.email}). Your claimed <code>.pxz</code> library from the Creator
            Portal is linked to PixoSpritz Console; <code>.pxa</code> avatars remain stored locally
            on your device.
          </p>
          <div className="hub-modal-actions hub-modal-actions-gap">
            <Button
              variant="primary"
              size="small"
              className="launcher-button compact"
              onClick={onViewLibrary}
            >
              View My Library
            </Button>
            <Button
              variant="secondary"
              size="small"
              className="launcher-button secondary compact"
              onClick={onSignOut}
            >
              Sign Out
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <p className="hub-modal-copy">
            Public cartridges are free to play without an account. Sign in or register to connect to
            a configured Creator Portal server to access your <code>.pxz</code> library;{' '}
            <code>.pxa</code> avatars remain stored locally on your device.
          </p>
          <div className="hub-modal-actions hub-modal-actions-gap" style={{ marginBottom: 10 }}>
            <Button
              variant={mode === 'login' ? 'primary' : 'secondary'}
              size="small"
              className={`launcher-button compact${mode === 'login' ? '' : ' secondary'}`}
              onClick={() => {
                setMode('login');
                setError('');
              }}
            >
              Sign In
            </Button>
            <Button
              variant={mode === 'register' ? 'primary' : 'secondary'}
              size="small"
              className={`launcher-button compact${mode === 'register' ? '' : ' secondary'}`}
              onClick={() => {
                setMode('register');
                setError('');
              }}
            >
              Create Account
            </Button>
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
              <Input
                type="text"
                placeholder="Display name"
                value={displayName}
                onChange={e => setDisplayName(e.target.value)}
                className="account-login-input"
              />
            )}
            <Input
              type="text"
              placeholder={mode === 'register' ? 'Email address' : 'Email or username'}
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              className="account-login-input"
            />
            <Input
              type="password"
              placeholder="Password (min 6 chars)"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              className="account-login-input"
            />
            {error && (
              <p className="account-login-error" role="alert">
                {error}
              </p>
            )}
            <Button
              type="submit"
              variant="primary"
              size="small"
              className="launcher-button compact"
            >
              {mode === 'register' ? 'Create Account' : 'Sign In'}
            </Button>
          </form>
        </div>
      )}
    </Modal>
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
