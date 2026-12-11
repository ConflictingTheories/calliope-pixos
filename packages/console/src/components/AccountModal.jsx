import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';

export default function AccountModal({
  open,
  accountSession,
  onSignIn,
  onViewLibrary,
  onSignOut,
  onClose,
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = e => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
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
      <div className="hub-modal" onClick={e => e.stopPropagation()}>
        <div className="hub-modal-header">
          <strong>PixoSpritz Account &amp; Purchased Library</strong>
          <button type="button" className="launcher-button secondary compact" onClick={onClose}>
            Close
          </button>
        </div>
        {accountSession?.user ? (
          <div>
            <p className="hub-modal-copy">
              Signed in as <strong>{accountSession.user.displayName}</strong> (
              {accountSession.user.email}).{' '}
              {accountSession.token === 'local-console-token'
                ? 'Local preview session active in this browser. Connect a PixoSpritz server to sync storefront purchases.'
                : 'Your purchased spritzes and avatars from the PixoSpritz Storefront are linked to this Console.'}
            </p>
            <div className="hub-modal-actions" style={{ gap: 8 }}>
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
              Public spritzes are free to play without an account. Sign in to link purchased{' '}
              <code>.pxz</code> spritzes and Creator Storefront content to your Online Console.
            </p>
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
                try {
                  const res = await fetch(`${apiBase}/auth/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email: clean, password }),
                  });
                  const data = await res.json().catch(() => ({}));
                  if (res.ok && data.user) {
                    onSignIn(data.user, data.token);
                    onClose();
                    return;
                  }
                  if (res.status === 401) {
                    setError(data.error || 'Invalid email or password.');
                    return;
                  }
                  throw new Error(data.error || 'Account server is offline');
                } catch {
                  setError(
                    'Account server is offline in this static preview. Use Local Demo Library below to preview.'
                  );
                }
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}
            >
              <input
                type="text"
                placeholder="Email or username"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
                style={{ padding: '8px 10px', borderRadius: 6 }}
              />
              <input
                type="password"
                placeholder="Password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                style={{ padding: '8px 10px', borderRadius: 6 }}
              />
              {error && <p style={{ color: '#ff6b9d', fontSize: 12, margin: 0 }}>{error}</p>}
              <button type="submit" className="launcher-button compact">
                Sign In
              </button>
            </form>
            <div className="hub-modal-actions">
              <button
                type="button"
                className="launcher-button secondary compact"
                onClick={() => {
                  onSignIn({
                    id: 'creator-demo',
                    email: 'preview@local.invalid',
                    username: 'lanternkeeper',
                    displayName: 'Lantern Keeper',
                    studioName: 'Emberfall Workshop',
                    purchasedItemIds: [
                      'asset-mana-hero-pack',
                      'game-emberfall-haven',
                      'game-aether-chronicles',
                    ],
                  });
                  onClose();
                }}
              >
                Explore Demo Library (Local Preview)
              </button>
            </div>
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
