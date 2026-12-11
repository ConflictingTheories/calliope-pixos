import { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import { Modal, Button as UIButton } from '@pixospritz/ui';
import { getRuntimeCapabilities } from '../shared/runtimeCapabilities.js';

const SESSION_KEY = 'pixospritz_account_session';
const DEFAULT_API_BASE = (typeof window !== 'undefined' && window.PIXOS_API_BASE) || '/api';

export function readCreatorSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function writeCreatorSession(session) {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore storage quota errors
  }
}

export function isDemoQueryMode() {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === 'demo';
  } catch {
    return false;
  }
}

/**
 * Creator Account Session Bar & Login Modal for PixoSpritz Online Editor.
 *
 * - Public Demo Mode: anyone can explore and test flagship demo spritzes without logging in.
 * - Full Creator Mode: signing into a PixoSpritz Account links publishing, cloud exports,
 *   and store listings to the user's Creator Dashboard (synced via `pixospritz_account_session`).
 */
export default function CreatorAccountGate({
  open,
  reason = '',
  onClose,
  onSessionChange,
  onContinueDemo,
}) {
  const [session, setSession] = useState(() => readCreatorSession());
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [studioName, setStudioName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onStorage = e => {
      if (e.key === SESSION_KEY) {
        const next = readCreatorSession();
        setSession(next);
        onSessionChange?.(next);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [onSessionChange]);

  const applySession = useCallback(
    next => {
      writeCreatorSession(next);
      setSession(next);
      onSessionChange?.(next);
    },
    [onSessionChange]
  );

  const handleDemoCreatorLogin = async () => {
    setBusy(true);
    setError('');
    const fallbackUser = {
      id: 'creator-demo',
      email: 'creator@pixospritz.dev',
      username: 'lanternkeeper',
      displayName: 'Lantern Keeper',
      studioName: 'Emberfall Workshop',
      role: 'creator',
      verifiedCreator: true,
      purchasedItemIds: ['asset-mana-hero-pack', 'game-emberfall-haven'],
    };
    try {
      const res = await fetch(`${DEFAULT_API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'creator@pixospritz.dev', password: 'pixospritz' }),
      });
      if (res.ok) {
        const data = await res.json();
        applySession({ user: data.user, token: data.token });
      } else {
        applySession({ user: fallbackUser, token: 'local-demo-token' });
      }
    } catch {
      applySession({ user: fallbackUser, token: 'local-demo-token' });
    } finally {
      setBusy(false);
      onClose?.();
    }
  };

  const handleSubmit = async e => {
    e.preventDefault();
    setError('');
    if (!email.includes('@') || password.length < 6) {
      setError('Enter a valid email and a password of at least 6 characters.');
      return;
    }
    setBusy(true);
    try {
      const endpoint = mode === 'register' ? '/auth/register' : '/auth/login';
      const payload =
        mode === 'register'
          ? { email, password, displayName: displayName || email.split('@')[0], studioName }
          : { email, password };
      const res = await fetch(`${DEFAULT_API_BASE}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.user) {
        applySession({ user: data.user, token: data.token });
        onClose?.();
        return;
      }
      if (mode === 'login' && res.status === 401) {
        setError(data.error || 'Invalid email or password.');
        return;
      }
      throw new Error(data.error || 'Server offline');
    } catch {
      // Offline / static fallback creates a local PixoSpritz creator session
      applySession({
        user: {
          id: `user-${Date.now().toString(36)}`,
          email,
          username: email.split('@')[0],
          displayName: displayName || email.split('@')[0],
          studioName,
          role: 'creator',
          purchasedItemIds: ['asset-mana-hero-pack', 'game-emberfall-haven'],
        },
        token: `local-${Date.now().toString(36)}`,
      });
      onClose?.();
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = () => {
    applySession(null);
  };

  if (!open) return null;

  const caps = getRuntimeCapabilities();

  if (!caps.canUseAccountFeatures) {
    return (
      <Modal
        title={`PixoSpritz Studio — ${caps.modeLabel}`}
        onClose={onClose}
        modalStyle={{ width: 'min(100%, 480px)' }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div
            style={{
              padding: 12,
              borderRadius: 8,
              background: 'rgba(78, 205, 196, 0.12)',
              border: '1px solid rgba(78, 205, 196, 0.4)',
              fontSize: 13,
              lineHeight: 1.5,
            }}
          >
            <strong>No account required offline.</strong> You have full access to all PixoSpritz
            Studio authoring, modding, local saving, playtesting, and <code>.pxz</code> /{' '}
            <code>.pxa</code> export tools.
          </div>
          <p style={{ margin: 0, fontSize: 12, opacity: 0.85, lineHeight: 1.5 }}>
            Account-linked online services (Game Gallery publishing, Cloud Avatar Sync, and Cloud
            Integrations) are disabled in {caps.modeLabel} mode.
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <UIButton variant="primary" onClick={onClose}>
              Continue Working Offline
            </UIButton>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title={session?.user ? 'PixoSpritz Creator Account' : 'Sign In to PixoSpritz Studio'}
      onClose={onClose}
      modalStyle={{ width: 'min(100%, 480px)' }}
    >
      {session?.user ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div
            style={{
              padding: 12,
              borderRadius: 8,
              background: 'rgba(78, 205, 196, 0.12)',
              border: '1px solid rgba(78, 205, 196, 0.4)',
            }}
          >
            <div style={{ fontWeight: 700, fontSize: 15 }}>
              {session.user.displayName} (@{session.user.username})
            </div>
            <div style={{ fontSize: 12, opacity: 0.85 }}>{session.user.email}</div>
            {session.user.studioName && (
              <div style={{ fontSize: 12, marginTop: 4 }}>Studio: {session.user.studioName}</div>
            )}
          </div>
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
            Your Online Editor is linked to your PixoSpritz Creator Account. Exports, Hub/Storefront
            publishing (when available), and purchased asset packs sync automatically with the
            Creator Dashboard and Online Console.
          </p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <UIButton variant="ghost" onClick={handleSignOut}>
              Sign Out (Switch to Demo Mode)
            </UIButton>
            <UIButton variant="primary" onClick={onClose}>
              Done
            </UIButton>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {reason && (
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 6,
                background: 'rgba(255, 107, 157, 0.14)',
                border: '1px solid rgba(255, 107, 157, 0.4)',
                fontSize: 12,
              }}
            >
              {reason}
            </div>
          )}
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.45 }}>
            <strong>Public Demo Mode</strong> lets you explore flagship spritzes right away. Sign in
            with your <strong>PixoSpritz Creator Account</strong> to unlock full saving, publishing,
            and Storefront listings.
          </p>

          <div style={{ display: 'flex', gap: 8 }}>
            <UIButton
              variant={mode === 'login' ? 'primary' : 'ghost'}
              onClick={() => setMode('login')}
            >
              Sign In
            </UIButton>
            <UIButton
              variant={mode === 'register' ? 'primary' : 'ghost'}
              onClick={() => setMode('register')}
            >
              Create Creator Account
            </UIButton>
          </div>

          <form
            onSubmit={handleSubmit}
            style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
          >
            {mode === 'register' && (
              <>
                <input
                  type="text"
                  placeholder="Display Name"
                  value={displayName}
                  onChange={e => setDisplayName(e.target.value)}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: '1px solid var(--color-border, #3f3f46)',
                  }}
                />
                <input
                  type="text"
                  placeholder="Studio / Collective Name (optional)"
                  value={studioName}
                  onChange={e => setStudioName(e.target.value)}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: '1px solid var(--color-border, #3f3f46)',
                  }}
                />
              </>
            )}
            <input
              type="email"
              placeholder="Email Address"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              style={{
                padding: '8px 10px',
                borderRadius: 6,
                border: '1px solid var(--color-border, #3f3f46)',
              }}
            />
            <input
              type="password"
              placeholder="Password (min 6 chars)"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              style={{
                padding: '8px 10px',
                borderRadius: 6,
                border: '1px solid var(--color-border, #3f3f46)',
              }}
            />
            {error && <div style={{ color: '#ff6b9d', fontSize: 12 }}>{error}</div>}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
              <UIButton type="submit" variant="primary" disabled={busy}>
                {mode === 'register' ? 'Register & Link Editor' : 'Sign In'}
              </UIButton>
              <UIButton
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={handleDemoCreatorLogin}
              >
                ⚡ Demo Creator (@lanternkeeper)
              </UIButton>
            </div>
          </form>

          <div
            style={{
              borderTop: '1px solid var(--color-border, #3f3f46)',
              paddingTop: 10,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span style={{ fontSize: 12, opacity: 0.8 }}>Just browsing?</span>
            <UIButton
              type="button"
              variant="ghost"
              onClick={() => {
                onContinueDemo?.();
                onClose?.();
              }}
            >
              Continue in Public Demo Mode
            </UIButton>
          </div>
        </div>
      )}
    </Modal>
  );
}

CreatorAccountGate.propTypes = {
  open: PropTypes.bool,
  reason: PropTypes.string,
  onClose: PropTypes.func,
  onSessionChange: PropTypes.func,
  onContinueDemo: PropTypes.func,
};
