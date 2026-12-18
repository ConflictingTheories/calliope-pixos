/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useState, useCallback, useEffect, useRef, createContext, useContext } from 'react';
import PropTypes from 'prop-types';
import { createPortal } from 'react-dom';
import './toast.css';

const ToastContext = createContext(null);

/**
 * Provides imperative toast notifications to descendant components.
 * @param {{ children: import('react').ReactNode }} props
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
    (message, options = {}) => addToast({ message, type: 'info', ...options }),
    [addToast]
  );
  toast.success = useCallback(
    (message, options = {}) => addToast({ message, type: 'success', ...options }),
    [addToast]
  );
  toast.warning = useCallback(
    (message, options = {}) => addToast({ message, type: 'warning', ...options }),
    [addToast]
  );
  toast.error = useCallback(
    (message, options = {}) => addToast({ message, type: 'error', ...options }),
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
 * Returns the imperative `toast` helper from the nearest `ToastProvider`,
 * falling back to console logging when rendered outside a provider.
 * @returns {Function}
 */
export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    console.warn('useToast: No ToastProvider found. Using standalone mode.');
    return createStandaloneToast();
  }
  return context.toast;
}

function createStandaloneToast() {
  const toast = (message, options = {}) => {
    const opts = typeof options === 'string' ? { type: options } : options || {};
    console.info(`[Toast ${opts.type || 'info'}]: ${message}`);
  };
  toast.info = (message, options) => toast(message, { ...options, type: 'info' });
  toast.success = (message, options) => toast(message, { ...options, type: 'success' });
  toast.warning = (message, options) => toast(message, { ...options, type: 'warning' });
  toast.error = (message, options) => toast(message, { ...options, type: 'error' });
  toast.remove = () => {};
  return toast;
}

/**
 * Portal container displaying active toast notifications.
 * @param {{ toasts?: Array<object>, onClose: Function }} props
 * @returns {JSX.Element|null}
 */
export function ToastContainer({ toasts = [], onClose }) {
  if (toasts.length === 0) return null;

  return createPortal(
    <div className="toast-container" role="region" aria-live="polite" aria-label="Notifications">
      {toasts.map(item => (
        <ToastItem key={item.id} toast={item} onClose={onClose} />
      ))}
    </div>,
    document.body
  );
}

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
