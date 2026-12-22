import { useEffect, useState, useCallback, useRef } from 'react';
import {
  DEFAULT_HUD_THEME,
  HUD_THEME_PRESETS,
  HUD_THEME_OPTIONS,
  DEFAULT_HUD_LAYOUT,
  HUD_LAYOUT_OPTIONS,
  resolveHudTheme,
  resolveHudLayout,
  themeToCssVars,
  themeToDataAttrs,
  hudLayoutToCssVars,
  hudLayoutToDataAttrs,
  stripThemePresetMeta,
} from './hudThemes.js';
import PanelOrnaments from './PanelOrnaments.jsx';
import HudDialogueLayer from './HudDialogueLayer.jsx';
import HudDeclarativeLayer from './HudDeclarativeLayer.jsx';
import HudTouchControls from './HudTouchControls.jsx';
import './TacticalHudOverlay.css';

export {
  DEFAULT_HUD_THEME,
  HUD_THEME_PRESETS,
  HUD_THEME_OPTIONS,
  DEFAULT_HUD_LAYOUT,
  HUD_LAYOUT_OPTIONS,
  resolveHudTheme,
  resolveHudLayout,
  themeToCssVars,
  themeToDataAttrs,
  hudLayoutToCssVars,
  hudLayoutToDataAttrs,
  stripThemePresetMeta,
};

const DEFAULT_HUD_STATE = {
  actionMenu: null,
  interactionPrompt: null,
  timer: null,
  units: {},
  turnOrder: [],
  battleResults: null,
};

/**
 * Shared script-driven Game HUD Overlay.
 * Renders optional HUD primitives configured by the game and manifest.hud:
 * Action Menus, Entity Status Cards, Queue Ribbon, Interaction Prompts,
 * Dialogue/Choice boxes (when renderDialogue=true), Summary Cards, Timer, and Controls Legend.
 * @param {{ renderDialogue?: boolean, controlsHint: string, theme?: any, hudLayout?: Record<string, any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function TacticalHudOverlay({
  renderDialogue = false,
  controlsHint,
  theme = null,
  hudLayout = null,
  previewState = null,
  onPreviewAction = null,
  showTouchControls = false,
  touchConfig = null,
  manifest = null,
  onTouchDirectionModeChange = null,
  engine = null,
  containerRef = null,
}) {
  const getEngine = useCallback(() => engine || null, [engine]);
  const getWorld = useCallback(() => {
    const eng = getEngine();
    return eng?.getContext?.()?.world || eng?.spritz?.world || eng?.world || null;
  }, [getEngine]);
  const isPreview = Boolean(previewState);
  const [touchOverride, setTouchOverride] = useState(null);
  const [hudState, setHudState] = useState(DEFAULT_HUD_STATE);
  const [runtimeTheme, setRuntimeTheme] = useState(null);
  const [menuIndex, setMenuIndex] = useState(0);
  const [message, setMessage] = useState(null);
  const [portraitSrc, setPortraitSrc] = useState(null);
  const [themeBorderImageUrl, setThemeBorderImageUrl] = useState(null);
  const [themeCursorSpriteUrl, setThemeCursorSpriteUrl] = useState(null);
  const [choice, setChoice] = useState(null);
  const [choiceIndex, setChoiceIndex] = useState(0);
  const [textPrompt, setTextPrompt] = useState(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatPlaceholder, setChatPlaceholder] = useState('Type a message, greeting, or command...');
  const [chatMessages, setChatMessages] = useState([]);
  const [declMenuIndex, setDeclMenuIndex] = useState(0);
  const [activeSubtitle, setActiveSubtitle] = useState(false);
  const [activeMenuManagerMenu, setActiveMenuManagerMenu] = useState(false);
  const [declarativeUi, setDeclarativeUi] = useState({
    meters: [],
    counters: [],
    menus: [],
    panels: [],
    toasts: [],
  });
  const portraitCacheRef = useRef({});
  const actionMenuOpenedAtRef = useRef(0);

  const activeMessage = isPreview ? previewState.message || null : message;
  const activeChoice = isPreview ? previewState.choice || null : choice;
  const activePrompt = isPreview ? previewState.prompt || null : textPrompt;
  const activeHudState = isPreview ? { ...DEFAULT_HUD_STATE, ...previewState } : hudState;
  const resolvedControlsHint = isPreview
    ? (previewState.controlsHint ?? controlsHint)
    : controlsHint;

  useEffect(() => {
    let cancelled = false;
    const raw = activeMessage?.portrait;
    if (!raw || typeof raw !== 'string') {
      setPortraitSrc(null);
      return;
    }
    if (raw.startsWith('blob:') || raw.startsWith('data:') || raw.startsWith('http')) {
      setPortraitSrc(raw);
      return;
    }
    if (portraitCacheRef.current[raw]) {
      setPortraitSrc(portraitCacheRef.current[raw]);
      return;
    }
    const zip = getWorld()?.spritz?.zip || getEngine()?.spritz?.zip || null;
    if (zip && typeof zip.file === 'function') {
      const clean = raw.replace(/^\/+/, '');
      const entry =
        zip.file(clean) ||
        zip.file(`textures/${clean}`) ||
        zip.file(`assets/${clean}`) ||
        zip.file(clean.replace(/^textures\//, ''));
      if (entry && typeof entry.async === 'function') {
        entry
          .async('blob')
          .then(blob => {
            if (cancelled || !blob) return;
            const url = URL.createObjectURL(blob);
            portraitCacheRef.current[raw] = url;
            setPortraitSrc(url);
          })
          .catch(() => {
            if (!cancelled) setPortraitSrc(raw);
          });
        return () => {
          cancelled = true;
        };
      }
    }
    setPortraitSrc(raw);
    return () => {
      cancelled = true;
    };
  }, [activeMessage?.portrait, getEngine, getWorld]);

  // Revoke cached portrait blob URLs on unmount to avoid memory leaks.
  useEffect(() => {
    const cache = portraitCacheRef.current;
    return () => {
      for (const url of Object.values(cache)) {
        if (typeof url === 'string' && url.startsWith('blob:')) {
          try {
            URL.revokeObjectURL(url);
          } catch {
            // ignore
          }
        }
      }
    };
  }, []);

  useEffect(() => {
    if (isPreview) return undefined;
    const onHud = e => {
      const { type, payload } = e.detail || {};
      if (!type) return;
      if (type === 'reset') {
        setHudState(DEFAULT_HUD_STATE);
        setRuntimeTheme(null);
      } else if (type === 'actionMenu') {
        if (payload?.visible) {
          actionMenuOpenedAtRef.current =
            typeof performance !== 'undefined' ? performance.now() : Date.now();
        }
        setHudState(prev => ({
          ...prev,
          actionMenu: payload?.visible ? payload.options || {} : null,
        }));
        setMenuIndex(0);
      } else if (type === 'interactionPrompt') {
        setHudState(prev => ({
          ...prev,
          interactionPrompt: payload?.visible ? payload.text : null,
        }));
      } else if (type === 'turnOrder') {
        const rawList = Array.isArray(payload) ? payload : payload?.units || payload;
        const list = Array.isArray(rawList) ? rawList : Object.values(rawList || {});
        setHudState(prev => ({
          ...prev,
          turnOrder: payload?.visible === false ? [] : list,
        }));
      } else if (type === 'battleResults') {
        const res = payload?.results || payload || null;
        setHudState(prev => ({
          ...prev,
          battleResults: payload?.visible === false ? null : res,
        }));
      } else if (type === 'unitHealth') {
        setHudState(prev => {
          const prevUnit = prev.units[payload.unitId] || { id: payload.unitId };
          return {
            ...prev,
            units: {
              ...prev.units,
              [payload.unitId]: {
                ...prevUnit,
                hp: payload.hp,
                maxHp: payload.maxHp,
              },
            },
          };
        });
      } else if (type === 'unitSp') {
        setHudState(prev => {
          const prevUnit = prev.units[payload.unitId] || { id: payload.unitId };
          return {
            ...prev,
            units: {
              ...prev.units,
              [payload.unitId]: {
                ...prevUnit,
                sp: payload.sp,
                maxSp: payload.maxSp,
              },
            },
          };
        });
      } else if (type === 'unitStamina') {
        setHudState(prev => {
          const prevUnit = prev.units[payload.unitId] || { id: payload.unitId };
          return {
            ...prev,
            units: {
              ...prev.units,
              [payload.unitId]: {
                ...prevUnit,
                stamina: payload.stamina ?? payload.val ?? payload.current,
                maxStamina: payload.maxStamina ?? payload.maxVal ?? payload.max,
              },
            },
          };
        });
      } else if (type === 'timer') {
        setHudState(prev => ({
          ...prev,
          timer: payload?.visible
            ? { label: payload.label || 'TIME', seconds: Number(payload.seconds) || 0 }
            : null,
        }));
      } else if (type === 'theme') {
        setRuntimeTheme(payload?.theme || null);
      } else if (type === 'themeReset') {
        setRuntimeTheme(null);
      } else if (type === 'touchControls') {
        setTouchOverride(typeof payload?.visible === 'boolean' ? payload.visible : null);
      }
    };

    const onReset = () => {
      setHudState(DEFAULT_HUD_STATE);
      setRuntimeTheme(null);
      setDeclarativeUi({ meters: [], counters: [], menus: [], panels: [], toasts: [] });
    };
    const onDeclarativeUi = e => {
      if (e.detail) setDeclarativeUi(e.detail);
    };
    let subtitleClearTimer = null;
    const onSubtitle = e => {
      if (subtitleClearTimer) {
        clearTimeout(subtitleClearTimer);
        subtitleClearTimer = null;
      }
      const text = e?.detail?.text;
      if (!text || !String(text).trim()) {
        setActiveSubtitle(false);
        return;
      }
      setActiveSubtitle(true);
      const dur = Number(e?.detail?.duration) || 0;
      if (dur > 0) {
        subtitleClearTimer = setTimeout(() => {
          setActiveSubtitle(false);
          subtitleClearTimer = null;
        }, dur + 200);
      }
    };
    const eng = getEngine();
    const bus = eng?.events && eng.mirrorEventsToWindow === false ? eng.events : window;
    bus.addEventListener('pixos:tactical-hud', onHud);
    bus.addEventListener('pixos:hud-reset', onReset);
    bus.addEventListener('pixos:ui-update', onDeclarativeUi);
    bus.addEventListener('pixos:subtitle', onSubtitle);
    if (bus !== window && typeof window !== 'undefined') {
      window.addEventListener('pixos:subtitle', onSubtitle);
    }
    return () => {
      if (subtitleClearTimer) clearTimeout(subtitleClearTimer);
      bus.removeEventListener('pixos:tactical-hud', onHud);
      bus.removeEventListener('pixos:hud-reset', onReset);
      bus.removeEventListener('pixos:ui-update', onDeclarativeUi);
      bus.removeEventListener('pixos:subtitle', onSubtitle);
      if (bus !== window && typeof window !== 'undefined') {
        window.removeEventListener('pixos:subtitle', onSubtitle);
      }
    };
  }, [isPreview, getEngine]);

  useEffect(() => {
    setRuntimeTheme(null);
  }, [theme]);

  // Sync world state for dialogue/choices reactively via engine prop and pixos:dialog-update / pixos:world-ready events.
  useEffect(() => {
    if (!renderDialogue || isPreview) return undefined;
    const ctx = getEngine()?.getContext?.();
    if (ctx) {
      ctx.dialogUIMounted = true;
    }
    const syncFromWorld = () => {
      try {
        const world = getWorld();
        if (!world) return false;
        world._dialogUIActive = true;
        if (world._pendingMessage) {
          setMessage(prev => (prev === world._pendingMessage ? prev : world._pendingMessage));
        } else {
          setMessage(prev => (prev ? null : prev));
        }
        if (world._pendingChoice) {
          setChoice(prev => {
            if (prev === world._pendingChoice) return prev;
            setChoiceIndex(0);
            return world._pendingChoice;
          });
        } else {
          setChoice(prev => (prev ? null : prev));
        }
        if (world._pendingInput) {
          setTextPrompt(prev => (prev === world._pendingInput ? prev : world._pendingInput));
        } else {
          setTextPrompt(prev => (prev ? null : prev));
        }
        if (Array.isArray(world._chatHistory)) {
          setChatMessages(world._chatHistory.slice(-50));
        }
        return true;
      } catch {
        return false;
      }
    };
    const onDialogUpdate = () => {
      syncFromWorld();
    };
    const onChatToggle = e => {
      const detail = e.detail || {};
      setChatOpen(Boolean(detail.open));
      if (detail.placeholder) setChatPlaceholder(String(detail.placeholder));
      const world = getWorld();
      if (Array.isArray(world?._chatHistory)) {
        setChatMessages(world._chatHistory.slice(-50));
      }
    };
    const onChatMessage = e => {
      const entry = e.detail;
      if (!entry?.text) return;
      setChatMessages(prev => [...prev.slice(-49), entry]);
    };
    const eng = getEngine();
    const bus = eng?.events && eng.mirrorEventsToWindow === false ? eng.events : window;
    bus.addEventListener('pixos:dialog-update', onDialogUpdate);
    bus.addEventListener('pixos:world-ready', onDialogUpdate);
    bus.addEventListener('pixos:chat-toggle', onChatToggle);
    bus.addEventListener('pixos:chat-message', onChatMessage);
    syncFromWorld();
    return () => {
      if (ctx) {
        ctx.dialogUIMounted = false;
      }
      bus.removeEventListener('pixos:dialog-update', onDialogUpdate);
      bus.removeEventListener('pixos:world-ready', onDialogUpdate);
      bus.removeEventListener('pixos:chat-toggle', onChatToggle);
      bus.removeEventListener('pixos:chat-message', onChatMessage);
    };
  }, [renderDialogue, isPreview, getEngine, getWorld]);

  // Synchronize HUD modal overlays with the engine's centralized UiFocusManager.
  useEffect(() => {
    if (isPreview) return undefined;
    const uiFocus = getEngine()?.uiFocus || null;
    if (!uiFocus) return undefined;
    if (activeHudState.battleResults) {
      uiFocus.push('hud:battle-results', { blocksGameplay: true, blocksPicker: true });
    } else {
      uiFocus.pop('hud:battle-results');
    }
    const hasActionMenu =
      Array.isArray(activeHudState.actionMenu?.items) && activeHudState.actionMenu.items.length > 0;
    if (hasActionMenu) {
      uiFocus.push('hud:action-menu', { blocksGameplay: false, blocksPicker: true });
    } else {
      uiFocus.pop('hud:action-menu');
    }
    return () => {
      uiFocus.pop('hud:battle-results');
      uiFocus.pop('hud:action-menu');
    };
  }, [isPreview, activeHudState.battleResults, activeHudState.actionMenu, getEngine]);

  // Reset declarative menu cursor whenever the active menu stack changes.
  const topDeclarativeMenuId = declarativeUi.menus?.length
    ? declarativeUi.menus[declarativeUi.menus.length - 1].id
    : null;
  useEffect(() => {
    setDeclMenuIndex(0);
  }, [topDeclarativeMenuId]);

  const selectMenuItem = useCallback(
    item => {
      if (isPreview) {
        onPreviewAction?.('menu', item);
        return;
      }
      const world = getWorld();
      if (world) {
        world._selectedMenuAction = item;
      }
      const ctx = getEngine()?.getContext?.();
      if (ctx) {
        ctx.selectedMenuAction = item;
      }
      getEngine()?.inputManager?.flushTransientInput?.();
      const eng = getEngine();
      const evtDetail = { item, unit: activeHudState.actionMenu?.unit || null };
      eng?.events?.dispatchEvent?.(
        new CustomEvent('pixos:action-menu-select', { detail: evtDetail })
      );
      if (eng?.mirrorEventsToWindow !== false && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('pixos:action-menu-select', { detail: evtDetail }));
      }
      setHudState(prev => ({ ...prev, actionMenu: null }));
    },
    [isPreview, onPreviewAction, activeHudState.actionMenu, getWorld, getEngine]
  );

  const dismissMessage = useCallback(() => {
    if (isPreview) {
      onPreviewAction?.('dismissMessage');
      return;
    }
    try {
      const world = getWorld();
      if (world?._pendingMessage?.resolve) {
        world._pendingMessage.resolve();
        world._pendingMessage = null;
      }
      getEngine()?.inputManager?.flushTransientInput?.();
    } catch {
      // ignore
    }
    setMessage(null);
  }, [isPreview, onPreviewAction, getWorld, getEngine]);

  const selectChoice = useCallback(
    idx => {
      if (isPreview) {
        setChoiceIndex(idx);
        onPreviewAction?.('choice', idx);
        return;
      }
      try {
        const world = getWorld();
        if (world?._pendingChoice?.resolve) {
          world._pendingChoice.resolve(idx);
          world._pendingChoice = null;
        }
        getEngine()?.inputManager?.flushTransientInput?.();
      } catch {
        // ignore
      }
      setChoice(null);
    },
    [isPreview, onPreviewAction, getWorld, getEngine]
  );

  const submitPrompt = useCallback(
    value => {
      if (isPreview) {
        onPreviewAction?.('promptSubmit', value);
        return;
      }
      try {
        const world = getWorld();
        if (world?._pendingInput?.resolve) {
          world._pendingInput.resolve(value);
          world._pendingInput = null;
        }
        getEngine()?.inputManager?.flushTransientInput?.();
      } catch {
        // ignore
      }
      setTextPrompt(null);
    },
    [isPreview, onPreviewAction, getWorld, getEngine]
  );

  const cancelPrompt = useCallback(() => {
    if (isPreview) {
      onPreviewAction?.('promptCancel');
      return;
    }
    try {
      const world = getWorld();
      if (world?._pendingInput?.resolve) {
        world._pendingInput.resolve(null);
        world._pendingInput = null;
      }
      getEngine()?.inputManager?.flushTransientInput?.();
    } catch {
      // ignore
    }
    setTextPrompt(null);
  }, [isPreview, onPreviewAction, getWorld, getEngine]);

  const sendChat = useCallback(
    text => {
      if (isPreview) {
        onPreviewAction?.('chatSend', text);
        return;
      }
      getWorld()?.sendChatMessage?.(text);
    },
    [isPreview, onPreviewAction, getWorld]
  );

  const closeChat = useCallback(() => {
    setChatOpen(false);
    getWorld()?.closeChat?.();
  }, [getWorld]);

  const dismissBattleResults = useCallback(() => {
    if (isPreview) {
      onPreviewAction?.('dismissResults');
      return;
    }
    const current = activeHudState.battleResults;
    const cb = current?.onDismiss;
    setHudState(prev => ({ ...prev, battleResults: null }));
    try {
      const eng = getEngine();
      const world = getWorld();
      if (world?._tacticalHudState) {
        world._tacticalHudState.battleResults = null;
      }
      eng?.uiFocus?.pop?.('hud:battle-results');
      eng?.inputManager?.flushTransientInput?.();
      const dismissedDetail = {
        victory: current?.victory !== false,
        returnZone: current?.returnZone || null,
        returnMode: current?.returnMode || null,
      };
      eng?.events?.dispatchEvent?.(
        new CustomEvent('pixos:battle-results-dismissed', { detail: dismissedDetail })
      );
      if (eng?.mirrorEventsToWindow !== false && typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('pixos:battle-results-dismissed', { detail: dismissedDetail })
        );
      }
      if (typeof cb === 'function') {
        cb();
        return;
      }
      const activeWorld = eng?.spritz?.world || eng?.world || world;
      if (current?.popZone && activeWorld?.popZone && activeWorld._zoneStack?.length > 0) {
        setHudState(DEFAULT_HUD_STATE);
        activeWorld
          .popZone({
            mode: current.returnMode || undefined,
            removeSpriteIds: Array.isArray(current.removeSpriteIds)
              ? current.removeSpriteIds
              : undefined,
          })
          .catch(() => {});
        return;
      }
      if (current?.returnZone || current?.returnMode) {
        const mm = eng?.modeManager || activeWorld?.modeManager;
        const finishExit = () => {
          setHudState(DEFAULT_HUD_STATE);
          if (current.returnMode && mm) {
            const zone = activeWorld?.currentZone;
            if (!mm.registered?.[current.returnMode] && zone?.loadMode) {
              zone.loadMode(current.returnMode);
            } else {
              mm.set(current.returnMode, {});
            }
          }
        };
        if (current.returnZone && activeWorld) {
          const zip = activeWorld.spritz?.zip || eng?.spritz?.zip || activeWorld.spritz?.bundleZip;
          const loadPromise =
            zip && activeWorld.loadZoneFromZip
              ? activeWorld.loadZoneFromZip(current.returnZone, zip, false, null)
              : activeWorld.loadZone
                ? activeWorld.loadZone(current.returnZone)
                : null;
          if (loadPromise && typeof loadPromise.then === 'function') {
            loadPromise.then(finishExit).catch(finishExit);
          } else {
            finishExit();
          }
        } else {
          finishExit();
        }
      }
    } catch {
      // best-effort dismissal
    }
  }, [isPreview, onPreviewAction, activeHudState.battleResults, getEngine, getWorld]);

  // Keyboard support for Battle Results, Declarative Menus, Action Menu, and Dialogue/Choices.
  // Capture-phase listener stops propagation for all gameplay keys while a modal overlay is open.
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
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    isPreview,
    activeHudState.actionMenu,
    activeHudState.battleResults,
    declarativeUi.menus,
    declMenuIndex,
    dismissBattleResults,
    menuIndex,
    selectMenuItem,
    renderDialogue,
    activeMessage,
    activeChoice,
    activePrompt,
    chatOpen,
    choiceIndex,
    dismissMessage,
    selectChoice,
    containerRef,
    getEngine,
  ]);

  const unitList = Object.values(activeHudState.units || {});
  const menuItems = Array.isArray(activeHudState.actionMenu?.items)
    ? activeHudState.actionMenu.items
    : [];
  const turnOrder = Array.isArray(activeHudState.turnOrder) ? activeHudState.turnOrder : [];
  const battleResults = activeHudState.battleResults;
  const timerState = activeHudState.timer;
  const timerMins = timerState
    ? String(Math.floor(timerState.seconds / 60)).padStart(2, '0')
    : '00';
  const timerSecs = timerState
    ? String(Math.floor(timerState.seconds % 60)).padStart(2, '0')
    : '00';

  const effectiveTheme = runtimeTheme || theme || null;
  const resolvedTheme = resolveHudTheme(effectiveTheme);
  const resolvedLayout = resolveHudLayout(hudLayout);

  // Resolve theme borderImage & cursorSprite from loaded cartridge zip when relative paths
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
    resolveZipAsset(resolvedTheme.borderImage, setThemeBorderImageUrl);
    resolveZipAsset(resolvedTheme.cursorSprite, setThemeCursorSpriteUrl);
    return () => {
      cancelled = true;
    };
  }, [resolvedTheme.borderImage, resolvedTheme.cursorSprite, getEngine, getWorld]);

  const combinedStyle = {
    ...(effectiveTheme
      ? themeToCssVars(effectiveTheme, { borderImageUrl: themeBorderImageUrl })
      : {}),
    ...hudLayoutToCssVars(resolvedLayout),
  };
  const combinedAttrs = {
    ...themeToDataAttrs(effectiveTheme),
    ...hudLayoutToDataAttrs(resolvedLayout),
  };
  const cursorGlyph = resolvedTheme.cursorSymbol || '▶';
  const renderCursor = () =>
    themeCursorSpriteUrl ? (
      <img src={themeCursorSpriteUrl} alt="" className="pixos-hud-cursor-sprite" />
    ) : (
      cursorGlyph
    );

  const touchControlsEnabled = Boolean(touchOverride ?? showTouchControls);
  const effectiveTouchConfig =
    touchConfig || hudLayout?.touchControls || engine?.spritz?.manifest?.controls?.touch || null;
  const hideDuringSubtitles = effectiveTouchConfig?.hideDuringSubtitles !== false;
  const hideDuringMenus = effectiveTouchConfig?.hideDuringMenus !== false;

  // Lightweight check for canvas MenuManager overlays while touch controls are active
  useEffect(() => {
    if (!touchControlsEnabled || isPreview) {
      setActiveMenuManagerMenu(false);
      return undefined;
    }
    const syncMenuActive = () => {
      const eng = getEngine();
      const active = Boolean(eng?.menuManager?.getActive?.());
      setActiveMenuManagerMenu(prev => (prev === active ? prev : active));
    };
    syncMenuActive();
    const id = setInterval(syncMenuActive, 180);
    return () => clearInterval(id);
  }, [touchControlsEnabled, isPreview, getEngine]);

  const isModalOverlayOpen = Boolean(
    (renderDialogue && (activeMessage || activeChoice)) ||
    activePrompt ||
    chatOpen ||
    battleResults ||
    (hideDuringMenus &&
      (menuItems.length > 0 ||
        (Array.isArray(declarativeUi?.menus) && declarativeUi.menus.length > 0) ||
        activeMenuManagerMenu)) ||
    (hideDuringSubtitles && activeSubtitle)
  );

  return (
    <div
      className="pixos-hud-overlay"
      aria-live="polite"
      data-touch-controls={touchControlsEnabled ? 'true' : undefined}
      data-modal-open={isModalOverlayOpen ? 'true' : undefined}
      style={combinedStyle}
      {...combinedAttrs}
    >
      {resolvedLayout.timer.enabled !== false && timerState && (
        <div
          className={`pixos-hud-timer ${timerState.seconds <= 60 ? 'is-urgent' : ''}`}
          role="timer"
          aria-label={timerState.label}
        >
          <span className="pixos-hud-timer-label">{timerState.label}</span>
          <span className="pixos-hud-timer-value">
            {timerMins}:{timerSecs}
          </span>
        </div>
      )}
      {resolvedLayout.turnOrder.enabled !== false &&
        resolvedLayout.turnOrder.visible !== false &&
        turnOrder.length > 0 && (
          <div className="pixos-hud-turn-ribbon" role="status" aria-label="Order queue">
            <span className="pixos-hud-turn-label">
              {resolvedLayout.turnOrder.label || 'ORDER'}
            </span>
            {turnOrder.slice(0, 8).map((entry, idx) => {
              const label =
                typeof entry === 'string' ? entry : entry.name || entry.id || `U${idx + 1}`;
              const team =
                typeof entry === 'object' ? entry.team || entry.faction || 'ally' : 'ally';
              const isActive =
                typeof entry === 'object' ? Boolean(entry.active) || idx === 0 : idx === 0;
              return (
                <span
                  key={`${label}-${idx}`}
                  className={`pixos-hud-turn-pill pixos-hud-turn-pill--${team} ${isActive ? 'is-active' : ''}`}
                >
                  {label}
                </span>
              );
            })}
          </div>
        )}

      {resolvedLayout.unitCards.enabled !== false && unitList.length > 0 && (
        <div className="pixos-hud-units">
          {unitList.map(u => {
            const hpPct = u.maxHp > 0 ? Math.max(0, Math.min(100, (u.hp / u.maxHp) * 100)) : 0;
            const spPct = u.maxSp > 0 ? Math.max(0, Math.min(100, (u.sp / u.maxSp) * 100)) : 0;
            const stamPct =
              u.maxStamina > 0 ? Math.max(0, Math.min(100, (u.stamina / u.maxStamina) * 100)) : 0;
            const isEnemy = u.faction === 'enemy' || u.team === 'enemy' || Boolean(u.isEnemy);
            return (
              <div key={u.id} className={`pixos-hud-unit-card ${isEnemy ? 'enemy' : ''}`}>
                <div className="pixos-hud-unit-header">
                  <span>{u.id.replace(/_/g, ' ')}</span>
                  <span>
                    {u.hp}/{u.maxHp}
                  </span>
                </div>
                <div className="pixos-hud-bar-row">
                  <span>{resolvedLayout.unitCards.hpLabel || 'HP'}</span>
                  <div className="pixos-hud-bar-track">
                    <div
                      className={`pixos-hud-bar-fill hp ${isEnemy ? 'enemy' : ''}`}
                      style={{ width: `${hpPct}%` }}
                    />
                  </div>
                </div>
                {resolvedLayout.unitCards.showSp !== false && u.maxSp > 0 && (
                  <div className="pixos-hud-bar-row">
                    <span>{resolvedLayout.unitCards.spLabel || 'SP'}</span>
                    <div className="pixos-hud-bar-track">
                      <div className="pixos-hud-bar-fill sp" style={{ width: `${spPct}%` }} />
                    </div>
                  </div>
                )}
                {resolvedLayout.unitCards.showStamina !== false && u.maxStamina > 0 && (
                  <div className="pixos-hud-bar-row">
                    <span>{resolvedLayout.unitCards.staminaLabel || 'ST'}</span>
                    <div className="pixos-hud-bar-track">
                      <div
                        className="pixos-hud-bar-fill stamina"
                        style={{ width: `${stamPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {resolvedLayout.actionMenu.enabled !== false &&
        menuItems.length > 0 &&
        !activeMessage &&
        !activeChoice &&
        !battleResults && (
          <div
            className="pixos-hud-action-menu pixos-themed-panel"
            role="menu"
            aria-label="Action Menu"
            onMouseDown={e => e.stopPropagation()}
            onMouseUp={e => e.stopPropagation()}
            onPointerDown={e => e.stopPropagation()}
            onPointerUp={e => e.stopPropagation()}
            onClick={e => e.stopPropagation()}
          >
            <PanelOrnaments ornament={resolvedTheme.cornerOrnament} />
            <div className="pixos-hud-action-title">
              {activeHudState.actionMenu?.unit
                ? String(activeHudState.actionMenu.unit).toUpperCase()
                : resolvedLayout.actionMenu.defaultTitle || 'MENU'}
            </div>
            <div className="pixos-hud-action-list">
              {menuItems.map((item, idx) => (
                <button
                  key={`${item}-${idx}`}
                  type="button"
                  role="menuitem"
                  className={`pixos-hud-action-btn ${idx === menuIndex ? 'active' : ''}`}
                  onMouseEnter={() => setMenuIndex(idx)}
                  onClick={e => {
                    e.stopPropagation();
                    selectMenuItem(item);
                  }}
                >
                  <span>{item}</span>
                  {idx === menuIndex && (
                    <span className="pixos-hud-action-cursor">{renderCursor()}</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

      {resolvedLayout.prompt.enabled !== false &&
        activeHudState.interactionPrompt &&
        !activeMessage &&
        !activeChoice &&
        !battleResults && (
          <div className="pixos-hud-prompt">{activeHudState.interactionPrompt}</div>
        )}

      <HudDialogueLayer
        resolvedLayout={resolvedLayout}
        cornerOrnament={resolvedTheme.cornerOrnament}
        renderDialogue={renderDialogue}
        activeMessage={activeMessage}
        portraitSrc={portraitSrc}
        dismissMessage={dismissMessage}
        activeChoice={activeChoice}
        choiceIndex={choiceIndex}
        setChoiceIndex={setChoiceIndex}
        selectChoice={selectChoice}
        activePrompt={activePrompt}
        submitPrompt={submitPrompt}
        cancelPrompt={cancelPrompt}
        chatOpen={chatOpen}
        chatMessages={chatMessages}
        chatPlaceholder={chatPlaceholder}
        sendChat={sendChat}
        closeChat={closeChat}
        battleResults={battleResults}
        dismissBattleResults={dismissBattleResults}
        renderCursor={renderCursor}
        isTouchMode={touchControlsEnabled}
      />

      <HudDeclarativeLayer
        declarativeUi={declarativeUi}
        cornerOrnament={resolvedTheme.cornerOrnament}
        declMenuIndex={declMenuIndex}
        setDeclMenuIndex={setDeclMenuIndex}
        getEngine={getEngine}
        renderCursor={renderCursor}
        isTouchMode={touchControlsEnabled}
      />

      {touchControlsEnabled && !isModalOverlayOpen && (
        <HudTouchControls
          touchConfig={effectiveTouchConfig}
          manifest={manifest || engine?.spritz?.manifest || null}
          onDirectionModeChange={onTouchDirectionModeChange}
          getEngine={getEngine}
          renderDialogue={renderDialogue}
          activeChoice={activeChoice}
          activeMessage={activeMessage}
          choiceIndex={choiceIndex}
          setChoiceIndex={setChoiceIndex}
          menuItems={menuItems}
          menuIndex={menuIndex}
          setMenuIndex={setMenuIndex}
          selectChoice={selectChoice}
          dismissMessage={dismissMessage}
          selectMenuItem={selectMenuItem}
        />
      )}

      {resolvedLayout.controlsHint.enabled !== false &&
        resolvedLayout.controlsHint.visible !== false &&
        resolvedControlsHint &&
        !touchControlsEnabled &&
        !activeMessage &&
        !activeChoice && <div className="pixos-hud-controls-hint">{resolvedControlsHint}</div>}
    </div>
  );
}
