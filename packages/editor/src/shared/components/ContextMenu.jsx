/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – Shared ContextMenu
 * Portal-rendered, viewport-clamped, keyboard-navigable context menu with
 * contextual metadata headers, info rows, section headers, and shortcut hints.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import './ContextMenu.css';

/**
 * Copies text to the clipboard with a safe fallback and optional toast notification.
 * @param {string} text
 * @param {object} [toast]
 * @param {string} [label]
 */
export async function copyTextToClipboard(text, toast = null, label = 'Copied to clipboard') {
  const str = String(text ?? '');
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(str);
    } else if (typeof document !== 'undefined') {
      const el = document.createElement('textarea');
      el.value = str;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand?.('copy');
      document.body.removeChild(el);
    }
    toast?.success?.(label);
    return true;
  } catch {
    toast?.error?.('Unable to copy to clipboard');
    return false;
  }
}

/**
 * Hook for managing floating context menu state in any Studio tool.
 * @returns {{ menu: { x: number, y: number, data: any } | null, openContextMenu: (event: MouseEvent, data?: any) => void, closeContextMenu: () => void }}
 */
export function useContextMenu() {
  const [menu, setMenu] = useState(null);

  const openContextMenu = useCallback((event, data = null) => {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    const x = event?.clientX ?? 120;
    const y = event?.clientY ?? 120;
    setMenu({ x, y, data });
  }, []);

  const closeContextMenu = useCallback(() => {
    setMenu(null);
  }, []);

  return { menu, openContextMenu, closeContextMenu };
}

/**
 * @typedef {Object} ContextMenuHeader
 * @property {string} title
 * @property {string} [subtitle]
 * @property {string} [badge]
 * @property {import('react').ReactNode} [icon]
 *
 * @typedef {Object} ContextMenuInfoRow
 * @property {string} label
 * @property {string|number} value
 *
 * @typedef {Object} ContextMenuItem
 * @property {'item'|'separator'|'section'} [type]
 * @property {string} [id]
 * @property {string} [label]
 * @property {import('react').ReactNode} [icon]
 * @property {string} [shortcut]
 * @property {string} [meta]
 * @property {boolean} [disabled]
 * @property {boolean} [active]
 * @property {boolean} [danger]
 * @property {() => void} [onClick]
 */

/**
 * Shared floating context menu component.
 * @param {{
 *   open?: boolean,
 *   x: number,
 *   y: number,
 *   header?: ContextMenuHeader | null,
 *   info?: ContextMenuInfoRow[],
 *   items?: ContextMenuItem[],
 *   onClose: () => void,
 *   className?: string,
 *   ariaLabel?: string,
 * }} props
 */
export function ContextMenu({
  open = true,
  x = 0,
  y = 0,
  header = null,
  info = null,
  items = [],
  onClose,
  className = '',
  ariaLabel = 'Context menu',
}) {
  const menuRef = useRef(null);
  const [pos, setPos] = useState({ left: x, top: y });

  // Position at cursor, flipping up/left if needed, then clamping to viewport
  useLayoutEffect(() => {
    if (!open) return;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const el = menuRef.current;
    const width = el?.offsetWidth || el?.getBoundingClientRect?.().width || 240;
    const height = el?.offsetHeight || el?.getBoundingClientRect?.().height || 240;
    const pad = 8;

    let left = x;
    if (left + width > vw - pad && x - width >= pad) {
      left = x - width;
    }
    left = Math.max(pad, Math.min(left, vw - width - pad));

    let top = y;
    if (top + height > vh - pad && y - height >= pad) {
      top = y - height;
    }
    top = Math.max(pad, Math.min(top, vh - height - pad));

    setPos({ left, top });
  }, [open, x, y, items.length, header?.title]);

  // Dismiss on outside click, Escape, window blur, or scroll; support arrow-key navigation
  useEffect(() => {
    if (!open) return undefined;

    const getFocusableItems = () => {
      if (!menuRef.current) return [];
      return Array.from(menuRef.current.querySelectorAll('button[role="menuitem"]:not(:disabled)'));
    };

    const onKeyDown = e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose?.();
        return;
      }
      const focusables = getFocusableItems();
      if (!focusables.length) return;
      const idx = focusables.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = idx < 0 ? 0 : (idx + 1) % focusables.length;
        focusables[next]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prev = idx <= 0 ? focusables.length - 1 : idx - 1;
        focusables[prev]?.focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        focusables[0]?.focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        focusables[focusables.length - 1]?.focus();
      }
    };

    const onPointerDown = e => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        onClose?.();
      }
    };

    const onResizeOrBlur = () => onClose?.();

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('resize', onResizeOrBlur);
    window.addEventListener('blur', onResizeOrBlur);

    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('resize', onResizeOrBlur);
      window.removeEventListener('blur', onResizeOrBlur);
    };
  }, [open, onClose]);

  if (!open) return null;

  // Clean up leading, trailing, or consecutive separators
  const cleanedItems = [];
  for (const raw of items) {
    if (!raw || raw.hidden) continue;
    const isSep = raw.type === 'separator';
    if (isSep) {
      if (cleanedItems.length === 0) continue;
      if (cleanedItems[cleanedItems.length - 1].type === 'separator') continue;
    }
    cleanedItems.push(raw);
  }
  while (cleanedItems.length > 0 && cleanedItems[cleanedItems.length - 1].type === 'separator') {
    cleanedItems.pop();
  }

  const infoRows = Array.isArray(info)
    ? info.filter(r => r && r.value !== undefined && r.value !== '')
    : [];

  const menuEl = (
    <div
      ref={menuRef}
      className={`ps-context-menu${className ? ` ${className}` : ''}`}
      role="menu"
      aria-label={ariaLabel}
      style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
      onContextMenu={e => e.preventDefault()}
    >
      {header && (
        <div className="ps-context-menu__header">
          <div className="ps-context-menu__header-main">
            {header.icon && (
              <span className="ps-context-menu__header-icon" aria-hidden="true">
                {header.icon}
              </span>
            )}
            <div className="ps-context-menu__header-text">
              <span className="ps-context-menu__title">{header.title}</span>
              {header.subtitle && (
                <span className="ps-context-menu__subtitle">{header.subtitle}</span>
              )}
            </div>
          </div>
          {header.badge && <span className="ps-context-menu__badge">{header.badge}</span>}
        </div>
      )}

      {infoRows.length > 0 && (
        <div className="ps-context-menu__info" role="group" aria-label="Contextual details">
          {infoRows.map((row, idx) => (
            <div key={`${row.label}-${idx}`} className="ps-context-menu__info-row">
              <span className="ps-context-menu__info-label">{row.label}</span>
              <span className="ps-context-menu__info-value" title={String(row.value)}>
                {row.value}
              </span>
            </div>
          ))}
        </div>
      )}

      {cleanedItems.map((item, idx) => {
        if (item.type === 'separator') {
          return <div key={`sep-${idx}`} className="ps-context-menu__sep" role="separator" />;
        }
        if (item.type === 'section') {
          return (
            <div key={`sec-${idx}-${item.label}`} className="ps-context-menu__section">
              {item.label}
            </div>
          );
        }
        return (
          <button
            key={item.id || `${item.label}-${idx}`}
            type="button"
            role="menuitem"
            disabled={Boolean(item.disabled)}
            className={`ps-context-menu__item${item.danger ? ' ps-context-menu__item--danger' : ''}${
              item.active ? ' is-active' : ''
            }`}
            onClick={() => {
              if (item.disabled) return;
              onClose?.();
              item.onClick?.();
            }}
          >
            <span className="ps-context-menu__item-main">
              <span className="ps-context-menu__item-icon" aria-hidden="true">
                {item.active ? <Check size={13} /> : item.icon || null}
              </span>
              <span className="ps-context-menu__item-label">{item.label}</span>
            </span>
            {(item.meta || item.shortcut) && (
              <span className="ps-context-menu__item-right">
                {item.meta && <span className="ps-context-menu__item-meta">{item.meta}</span>}
                {item.shortcut && <kbd className="ps-context-menu__shortcut">{item.shortcut}</kbd>}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(menuEl, document.body);
  }
  return menuEl;
}

export default ContextMenu;
