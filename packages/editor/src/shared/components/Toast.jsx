/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Toast Component
 * A notification toast system for the editor.
 * Usage:
 * import { useToast, ToastContainer } from './Toast';
 * function App() {
 * const toast = useToast();
 * return (
 * <>
 * <button onClick={() => toast.success('Saved!')}>Save</button>
 * <ToastContainer />
 * </>
 * );
 * }
 */

import { useState, useCallback, useEffect, useRef, createContext, useContext } from 'react';
import PropTypes from 'prop-types';
import { createPortal } from 'react-dom';
import '../styles/toast.css';

/**
 * @typedef {'info' | 'success' | 'warning' | 'error'} ToastType
 */

/**
 * @typedef {Object} Toast
 * @property {string} id - Unique toast ID
 * @property {ToastType} type - Toast type
 * @property {string} message - Toast message
 * @property {string} [title] - Optional title
 * @property {number} [duration] - Duration in ms (0 for persistent)
 * @property {function} [onClose] - Callback when closed
 */

// Toast context
const ToastContext = createContext(null);

/**
 * ToastProvider - Provides toast functionality to children
 * @param {{ children: React.ReactNode }} props - Component props.
 * @returns {JSX.Element}
 */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  const removeToast = useCallback(id => {
    const t = timersRef.current.get(id);
    if (t) {
      clearTimeout(t);
      timersRef.current.delete(id);
    }
    setToasts(prev => prev.filter(item => item.id !== id));
  }, []);

  useEffect(() => {
    const map = timersRef.current;
    return () => {
      for (const t of map.values()) clearTimeout(t);
      map.clear();
    };
  }, []);

  const addToast = useCallback(
    toast => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
      const newToast = {
        id,
        duration: 4000,
        ...toast,
      };

      setToasts(prev => [...prev, newToast]);

      if (newToast.duration > 0) {
        const timer = setTimeout(() => {
          timersRef.current.delete(id);
          removeToast(id);
          newToast.onClose?.();
        }, newToast.duration);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [removeToast]
  );

  const toast = useCallback(
    (message, options = {}) => {
      const opts = typeof options === 'string' ? { type: options } : options || {};
      return addToast({ message, type: 'info', ...opts });
    },
    [addToast]
  );

  toast.info = useCallback(
    (message, options = {}) => {
      return addToast({ message, type: 'info', ...options });
    },
    [addToast]
  );

  toast.success = useCallback(
    (message, options = {}) => {
      return addToast({ message, type: 'success', ...options });
    },
    [addToast]
  );

  toast.warning = useCallback(
    (message, options = {}) => {
      return addToast({ message, type: 'warning', ...options });
    },
    [addToast]
  );

  toast.error = useCallback(
    (message, options = {}) => {
      return addToast({ message, type: 'error', ...options });
    },
    [addToast]
  );

  toast.remove = removeToast;

  return (
    <ToastContext.Provider value={{ toasts, toast, removeToast }}>
      {children}
      <ToastContainer toasts={toasts} onClose={removeToast} />
    </ToastContext.Provider>
  );
}

/**
 * useToast - Hook to access toast functionality
 */
export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    // Return a standalone toast function if not within provider
    console.warn('useToast: No ToastProvider found. Using standalone mode.');
    return createStandaloneToast();
  }
  return context.toast;
}

/**
 * Standalone toast for use without provider.
 * @returns {Function}
 */
function createStandaloneToast() {
  const toast = (message, options = {}) => {
    console.info(`[Toast ${options.type || 'info'}]: ${message}`);
  };
  toast.info = (message, options) => toast(message, { ...options, type: 'info' });
  toast.success = (message, options) => toast(message, { ...options, type: 'success' });
  toast.warning = (message, options) => toast(message, { ...options, type: 'warning' });
  toast.error = (message, options) => toast(message, { ...options, type: 'error' });
  toast.remove = () => {};
  return toast;
}

/**
 * ToastContainer - Renders all active toasts
 * @param {{ toasts?: Array<any>, onClose: Function }} props - Component props.
 * @returns {*|null}
 */
function ToastContainer({ toasts = [], onClose }) {
  if (toasts.length === 0) return null;

  return createPortal(
    <div className="toast-container" role="region" aria-live="polite" aria-label="Notifications">
      {toasts.map(toast => (
        <ToastItem key={toast.id} toast={toast} onClose={onClose} />
      ))}
    </div>,
    document.body
  );
}

/**
 * ToastItem - Individual toast notification
 * @param {{ toast: any, onClose: Function }} props - Component props.
 * @returns {JSX.Element}
 */
function ToastItem({ toast, onClose }) {
  const [isExiting, setIsExiting] = useState(false);
  const exitTimerRef = useRef(null);

  useEffect(
    () => () => {
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    },
    []
  );

  const handleClose = useCallback(() => {
    setIsExiting(true);
    if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    exitTimerRef.current = setTimeout(() => {
      onClose?.(toast.id);
      toast.onClose?.();
    }, 200);
  }, [toast, onClose]);

  const isUrgent = toast.type === 'error' || toast.type === 'warning';

  return (
    <div
      className={`toast toast--${toast.type} ${isExiting ? 'toast--exiting' : ''}`}
      role={isUrgent ? 'alert' : 'status'}
      aria-live={isUrgent ? 'assertive' : 'polite'}
    >
      <div className="toast__icon" aria-hidden="true">
        <ToastIcon type={toast.type} />
      </div>
      <div className="toast__content">
        {toast.title && <div className="toast__title">{toast.title}</div>}
        <div className="toast__message">{toast.message}</div>
      </div>
      <button
        type="button"
        className="toast__close"
        onClick={handleClose}
        aria-label="Close notification"
      >
        <CloseIcon />
      </button>
    </div>
  );
}

/**
 * Toast icons.
 * @param {{ type: string }} props - Component props.
 * @returns {JSX.Element}
 */
function ToastIcon({ type }) {
  switch (type) {
    case 'success':
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
          <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
        </svg>
      );
    case 'warning':
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
          <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z" />
        </svg>
      );
    case 'error':
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
        </svg>
      );
    case 'info':
    default:
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z" />
        </svg>
      );
  }
}

/**
 * @returns {JSX.Element}
 */
function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
      <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
    </svg>
  );
}

const toastShape = PropTypes.shape({
  id: PropTypes.string.isRequired,
  type: PropTypes.string,
  title: PropTypes.string,
  message: PropTypes.node,
  onClose: PropTypes.func,
});

ToastProvider.propTypes = {
  children: PropTypes.node,
};

ToastContainer.propTypes = {
  toasts: PropTypes.arrayOf(toastShape),
  onClose: PropTypes.func,
};

ToastItem.propTypes = {
  toast: toastShape.isRequired,
  onClose: PropTypes.func,
};

ToastIcon.propTypes = {
  type: PropTypes.string,
};

export default ToastContainer;
export { ToastContainer };
