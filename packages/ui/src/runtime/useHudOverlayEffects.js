/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useEffect } from 'react';

/**
 * Keyboard navigation & capture-phase modal key handling for RuntimeHudShell.
 */
export function useHudKeyboardNav({
  isPreview,
  activeHudState,
  declarativeUi,
  declMenuIndex,
  setDeclMenuIndex,
  dismissBattleResults,
  menuIndex,
  setMenuIndex,
  selectMenuItem,
  actionMenuOpenedAtRef,
  renderDialogue,
  activeMessage,
  activeChoice,
  activePrompt,
  chatOpen,
  choiceIndex,
  setChoiceIndex,
  dismissMessage,
  selectChoice,
  containerRef,
  getEngine,
}) {
  useEffect(() => {
    if (isPreview) return undefined;
    const items = Array.isArray(activeHudState.actionMenu?.items)
      ? activeHudState.actionMenu.items
      : [];
    const declMenus = Array.isArray(declarativeUi.menus) ? declarativeUi.menus : [];
    const topDeclMenu = declMenus.length > 0 ? declMenus[declMenus.length - 1] : null;

    const swallowModalKey = e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^F\d+$/.test(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation?.();
    };

    const isExternalEditableTarget = target => {
      if (!target || typeof target !== 'object') return false;
      const tag = target.tagName;
      const editable =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target.isContentEditable);
      if (!editable) return false;
      const container = containerRef?.current;
      if (container && typeof container.contains === 'function' && container.contains(target)) {
        return false;
      }
      return true;
    };

    const onKeyDown = e => {
      // Never hijack keystrokes while the user is typing in a host form field outside the player,
      // or inside the active in-game text prompt / chat input.
      if (isExternalEditableTarget(e.target)) return;
      if (activePrompt || chatOpen) return;
      // Strict modal priority: Dialogue/Choice ALWAYS takes precedence over results & menus.
      if (renderDialogue && activeChoice) {
        const opts = activeChoice.options || [];
        const maxIdx = Math.max(0, opts.length - 1);
        if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
          swallowModalKey(e);
          setChoiceIndex(i => Math.max(0, i - 1));
        } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
          swallowModalKey(e);
          setChoiceIndex(i => Math.min(maxIdx, i + 1));
        } else if (e.key === 'Enter' || e.key === ' ') {
          swallowModalKey(e);
          if (!e.repeat) selectChoice(Math.max(0, Math.min(maxIdx, choiceIndex)));
        } else if (e.key === 'Escape') {
          swallowModalKey(e);
          if (!e.repeat) selectChoice(0);
        } else {
          swallowModalKey(e);
        }
        return;
      }
      if (renderDialogue && activeMessage) {
        if (
          e.key === 'Enter' ||
          e.key === ' ' ||
          e.key === 'Escape' ||
          e.key === 'e' ||
          e.key === 'E'
        ) {
          swallowModalKey(e);
          if (!e.repeat) dismissMessage();
        } else {
          swallowModalKey(e);
        }
        return;
      }
      if (activeHudState.battleResults) {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
          swallowModalKey(e);
          if (!e.repeat) dismissBattleResults();
        } else {
          swallowModalKey(e);
        }
        return;
      }
      if (topDeclMenu) {
        const dItems = Array.isArray(topDeclMenu.items) ? topDeclMenu.items : [];
        const eng = getEngine();
        if (
          e.key === 'ArrowUp' ||
          e.key === 'w' ||
          e.key === 'W' ||
          e.key === 'ArrowLeft' ||
          e.key === 'a' ||
          e.key === 'A'
        ) {
          swallowModalKey(e);
          if (dItems.length > 0) {
            setDeclMenuIndex(i => (i - 1 + dItems.length) % dItems.length);
          }
        } else if (
          e.key === 'ArrowDown' ||
          e.key === 's' ||
          e.key === 'S' ||
          e.key === 'ArrowRight' ||
          e.key === 'd' ||
          e.key === 'D'
        ) {
          swallowModalKey(e);
          if (dItems.length > 0) {
            setDeclMenuIndex(i => (i + 1) % dItems.length);
          }
        } else if (e.key === 'Enter' || e.key === ' ') {
          swallowModalKey(e);
          if (!e.repeat) {
            const safeIdx = Math.max(0, Math.min(dItems.length - 1, declMenuIndex));
            if (dItems[safeIdx] && !dItems[safeIdx].disabled) {
              eng?.uiManager?.selectMenuItem(topDeclMenu.id, safeIdx);
            }
          }
        } else if (e.key === 'Escape') {
          swallowModalKey(e);
          if (!e.repeat) eng?.uiManager?.hideMenu(topDeclMenu.id);
        } else {
          swallowModalKey(e);
        }
        return;
      }
      if (items.length > 0) {
        const safeMenuIndex = Math.max(0, Math.min(items.length - 1, menuIndex));
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const menuReady = now - actionMenuOpenedAtRef.current >= 80;
        if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
          swallowModalKey(e);
          setMenuIndex(i => (i - 1 + items.length) % items.length);
        } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
          swallowModalKey(e);
          setMenuIndex(i => (i + 1) % items.length);
        } else if (e.key === 'Enter' || e.key === ' ') {
          swallowModalKey(e);
          if (!e.repeat && menuReady) selectMenuItem(items[safeMenuIndex]);
        } else if (e.key === 'Escape') {
          swallowModalKey(e);
          if (!e.repeat && menuReady) selectMenuItem('__cancel__');
        } else if (e.key === 'Tab') {
          // Prevent browser focus jump while letting engine Keyboard handle Tab (e.g. switch_unit).
          e.preventDefault();
        } else {
          swallowModalKey(e);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);

    // Mirror gamepad D-pad/Left-Stick/A/B/Start presses into the exact same HUD modal handlers
    const gp = getEngine()?.inputManager?.gamepad;
    const gamepadListenerId = gp?.attachListener
      ? gp.attachListener(pressed => {
          if (activePrompt || chatOpen || !Array.isArray(pressed) || pressed.length === 0) return;
          const has = btn => pressed.includes(btn);
          const up = has('dpad_up') || has('stick_up');
          const down = has('dpad_down') || has('stick_down');
          const left = has('dpad_left') || has('stick_left');
          const right = has('dpad_right') || has('stick_right');
          const confirm = has('a');
          const cancel = has('b') || has('start');

          if (renderDialogue && activeChoice) {
            const opts = activeChoice.options || [];
            const maxIdx = Math.max(0, opts.length - 1);
            if (up) setChoiceIndex(i => Math.max(0, i - 1));
            else if (down) setChoiceIndex(i => Math.min(maxIdx, i + 1));
            else if (confirm) selectChoice(Math.max(0, Math.min(maxIdx, choiceIndex)));
            else if (cancel) selectChoice(0);
            return;
          }
          if (renderDialogue && activeMessage) {
            if (confirm || cancel) dismissMessage();
            return;
          }
          if (activeHudState.battleResults) {
            if (confirm || cancel) dismissBattleResults();
            return;
          }
          if (topDeclMenu) {
            const dItems = Array.isArray(topDeclMenu.items) ? topDeclMenu.items : [];
            const eng = getEngine();
            if ((up || left) && dItems.length > 0) {
              setDeclMenuIndex(i => (i - 1 + dItems.length) % dItems.length);
            } else if ((down || right) && dItems.length > 0) {
              setDeclMenuIndex(i => (i + 1) % dItems.length);
            } else if (confirm) {
              const safeIdx = Math.max(0, Math.min(dItems.length - 1, declMenuIndex));
              if (dItems[safeIdx] && !dItems[safeIdx].disabled) {
                eng?.uiManager?.selectMenuItem(topDeclMenu.id, safeIdx);
              }
            } else if (cancel) {
              eng?.uiManager?.hideMenu(topDeclMenu.id);
            }
            return;
          }
          if (items.length > 0) {
            const safeMenuIndex = Math.max(0, Math.min(items.length - 1, menuIndex));
            const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
            const menuReady = now - actionMenuOpenedAtRef.current >= 80;
            if (up) setMenuIndex(i => (i - 1 + items.length) % items.length);
            else if (down) setMenuIndex(i => (i + 1) % items.length);
            else if (confirm && menuReady) selectMenuItem(items[safeMenuIndex]);
            else if (cancel && menuReady) selectMenuItem('__cancel__');
          }
        })
      : null;

    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      if (gamepadListenerId !== null) {
        gp?.removeListener?.(gamepadListenerId);
      }
    };
  }, [
    isPreview,
    activeHudState.actionMenu,
    activeHudState.battleResults,
    declarativeUi.menus,
    declMenuIndex,
    setDeclMenuIndex,
    dismissBattleResults,
    menuIndex,
    setMenuIndex,
    selectMenuItem,
    actionMenuOpenedAtRef,
    renderDialogue,
    activeMessage,
    activeChoice,
    activePrompt,
    chatOpen,
    choiceIndex,
    setChoiceIndex,
    dismissMessage,
    selectChoice,
    containerRef,
    getEngine,
  ]);
}

/**
 * Resolves theme borderImage & cursorSprite from the loaded cartridge zip when relative paths.
 */
export function useHudThemeAssets({
  borderImage,
  cursorSprite,
  portraitCacheRef,
  getEngine,
  getWorld,
  setThemeBorderImageUrl,
  setThemeCursorSpriteUrl,
}) {
  useEffect(() => {
    let cancelled = false;
    const resolveZipAsset = (raw, setter) => {
      if (!raw || typeof raw !== 'string' || !raw.trim()) {
        setter(null);
        return;
      }
      const trimmed = raw.trim();
      if (
        trimmed.startsWith('blob:') ||
        trimmed.startsWith('data:') ||
        trimmed.startsWith('http')
      ) {
        setter(trimmed);
        return;
      }
      if (portraitCacheRef.current[trimmed]) {
        setter(portraitCacheRef.current[trimmed]);
        return;
      }
      const zip = getWorld()?.spritz?.zip || getEngine()?.spritz?.zip || null;
      if (zip && typeof zip.file === 'function') {
        const clean = trimmed.replace(/^\/+/, '');
        const entry =
          zip.file(clean) ||
          zip.file(`textures/${clean}`) ||
          zip.file(`assets/${clean}`) ||
          zip.file(`ui/${clean}`);
        if (entry && typeof entry.async === 'function') {
          entry
            .async('blob')
            .then(blob => {
              if (cancelled || !blob) return;
              const url = URL.createObjectURL(blob);
              portraitCacheRef.current[trimmed] = url;
              setter(url);
            })
            .catch(() => {
              if (!cancelled) setter(trimmed);
            });
          return;
        }
      }
      setter(trimmed);
    };
    resolveZipAsset(borderImage, setThemeBorderImageUrl);
    resolveZipAsset(cursorSprite, setThemeCursorSpriteUrl);
    return () => {
      cancelled = true;
    };
  }, [
    borderImage,
    cursorSprite,
    portraitCacheRef,
    getEngine,
    getWorld,
    setThemeBorderImageUrl,
    setThemeCursorSpriteUrl,
  ]);
}
