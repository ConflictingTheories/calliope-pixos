/*
 * ---------------------------------------------------------------
 *         PixoSpritz – Editor – Live HUD Stage Preview
 * ---------------------------------------------------------------
 * Renders the canonical runtime <TacticalHudOverlay /> over a 16:9
 * viewport with independent toggles for each optional HUD widget so
 * any game can preview only the UI primitives it actually uses.
 */

import { useMemo, useState } from 'react';
import { Code2, Eye, Gamepad2, Grid, Layout, Monitor, Smartphone } from 'lucide-react';
import {
  ContextMenu,
  copyTextToClipboard,
  useContextMenu,
} from '../../shared/components/ContextMenu.jsx';
import { useToast } from '../../shared/components/Toast.jsx';
import TacticalHudOverlay, { resolveHudLayout } from '@pixospritz/ui/runtime';

const SAMPLE_PORTRAIT_URI =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#1e293b"/>
          <stop offset="100%" stop-color="#0f172a"/>
        </linearGradient>
      </defs>
      <rect width="96" height="96" fill="url(#bg)"/>
      <circle cx="48" cy="36" r="16" fill="#cbd5e1" opacity="0.88"/>
      <path d="M22 92c3-18 14-26 26-26s23 8 26 26z" fill="#64748b" opacity="0.85"/>
    </svg>`
  );

const WIDGET_TOGGLES = [
  { id: 'actionMenu', label: 'Action Menu', layoutKey: 'actionMenu' },
  { id: 'unitCards', label: 'Status Cards', layoutKey: 'unitCards' },
  { id: 'turnOrder', label: 'Queue Ribbon', layoutKey: 'turnOrder' },
  { id: 'dialogue', label: 'Dialogue', layoutKey: 'dialogue', modal: true },
  { id: 'choice', label: 'Choice', layoutKey: 'dialogue', modal: true },
  { id: 'timer', label: 'Timer', layoutKey: 'timer' },
  { id: 'prompt', label: 'Prompt', layoutKey: 'prompt' },
  { id: 'results', label: 'Summary Card', layoutKey: 'resultsCard', modal: true },
  { id: 'controlsHint', label: 'Controls Hint', layoutKey: 'controlsHint' },
];

const INITIAL_WIDGET_STATE = {
  actionMenu: true,
  unitCards: true,
  turnOrder: false,
  dialogue: false,
  choice: false,
  timer: false,
  prompt: true,
  results: false,
  controlsHint: true,
};

/**
 * Checks whether widget enabled in layout.
 * @param {*} layout - Layout.
 * @param {string} layoutKey - Layout key.
 * @returns {boolean}
 */
function isWidgetEnabledInLayout(layout, layoutKey) {
  const widget = layout?.[layoutKey];
  if (!widget) return true;
  if (widget.enabled === false) return false;
  if (layoutKey === 'turnOrder' || layoutKey === 'controlsHint') {
    return widget.visible !== false;
  }
  return true;
}

/**
 * Builds preview state.
 * @param {*} activeWidgets - Active widgets.
 * @returns {{ turnOrder: Array<any>, interactionPrompt: string|null, battleResults: Record<string, any>|null, controlsHint: string}
 */
function buildPreviewState(activeWidgets) {
  return {
    actionMenu: activeWidgets.actionMenu
      ? {
          unit: 'Actions',
          items: ['Action 1', 'Action 2', 'Action 3', 'Cancel'],
        }
      : null,
    units: activeWidgets.unitCards
      ? {
          player_1: {
            id: 'player_1',
            hp: 82,
            maxHp: 100,
            sp: 45,
            maxSp: 60,
            stamina: 70,
            maxStamina: 100,
          },
          unit_2: {
            id: 'unit_2',
            isEnemy: true,
            hp: 60,
            maxHp: 100,
            stamina: 40,
            maxStamina: 100,
          },
        }
      : {},
    turnOrder: activeWidgets.turnOrder
      ? [
          { id: 'p1', name: 'Player 1', team: 'ally', active: true },
          { id: 'p2', name: 'Ally 2', team: 'ally' },
          { id: 'u3', name: 'Unit 3', team: 'enemy' },
        ]
      : [],
    message: activeWidgets.dialogue
      ? {
          speaker: 'Speaker Name',
          portrait: SAMPLE_PORTRAIT_URI,
          text: 'Sample dialogue text rendered inside your active HUD theme and layout.',
        }
      : null,
    choice: activeWidgets.choice
      ? {
          prompt: 'Choose an option to preview interactive choice styling:',
          options: ['Option A', 'Option B', 'Option C'],
        }
      : null,
    timer: activeWidgets.timer ? { label: 'TIMER', seconds: 95 } : null,
    interactionPrompt: activeWidgets.prompt ? 'Interact [E]' : null,
    battleResults: activeWidgets.results
      ? {
          victory: true,
          badge: 'COMPLETE',
          title: 'Stage Complete',
          summary: 'Summary message shown inside the active overlay theme.',
          rewards: ['+100 Points', 'Item Unlocked'],
        }
      : null,
    controlsHint: activeWidgets.controlsHint ? 'Move · Interact · Menu' : null,
  };
}

/**
 * @param {{ theme: any, hudLayout: Record<string, any>, touchConfig?: Record<string, any>, showControllerPreview?: boolean, onToggleControllerPreview?: Function, activeZoneLabel?: string }} props - Component props.
 * @returns {JSX.Element}
 */
export default function HudStagePreview({
  theme,
  hudLayout,
  touchConfig = null,
  showControllerPreview = false,
  onToggleControllerPreview = null,
  activeZoneLabel = null,
}) {
  const toast = useToast();
  const { menu: ctxMenu, openContextMenu, closeContextMenu } = useContextMenu();
  const [activeWidgets, setActiveWidgets] = useState(INITIAL_WIDGET_STATE);
  const [showSafeGrid, setShowSafeGrid] = useState(false);
  const [viewportPreset, setViewportPreset] = useState('16:9'); // '16:9' | '4:3' | '9:16' | '21:9' | 'mobile'
  const [localControllerPreview, setLocalControllerPreview] = useState(false);

  const controllerVisible = onToggleControllerPreview
    ? Boolean(showControllerPreview)
    : localControllerPreview;
  const toggleController = () => {
    if (onToggleControllerPreview) onToggleControllerPreview(!controllerVisible);
    else setLocalControllerPreview(v => !v);
  };

  const previewState = useMemo(() => buildPreviewState(activeWidgets), [activeWidgets]);
  const resolvedLayout = resolveHudLayout(hudLayout);

  const toggleWidget = widget => {
    setActiveWidgets(prev => {
      const nextVal = !prev[widget.id];
      const next = { ...prev, [widget.id]: nextVal };
      if (widget.modal && nextVal) {
        for (const w of WIDGET_TOGGLES) {
          if (w.modal && w.id !== widget.id) next[w.id] = false;
        }
      }
      return next;
    });
  };

  return (
    <div className="ps-hud-stage-wrap">
      <div className="ps-hud-stage-toolbar">
        <div className="ps-hud-stage-tabs" role="group" aria-label="Preview HUD widgets">
          {WIDGET_TOGGLES.map(w => {
            const layoutEnabled = isWidgetEnabledInLayout(resolvedLayout, w.layoutKey);
            const active = Boolean(activeWidgets[w.id]);
            return (
              <button
                key={w.id}
                type="button"
                aria-pressed={active}
                title={
                  layoutEnabled
                    ? `Toggle ${w.label} preview`
                    : `${w.label} is disabled in HUD Layout`
                }
                className={`ps-hud-stage-tab${active ? ' is-active' : ''}${
                  layoutEnabled ? '' : ' is-disabled-in-layout'
                }`}
                onClick={() => toggleWidget(w)}
                onContextMenu={e =>
                  openContextMenu(e, { kind: 'widget', widget: w, active, layoutEnabled })
                }
              >
                {w.label}
              </button>
            );
          })}
        </div>
        <div className="ps-hud-stage-meta">
          {activeZoneLabel && <span className="ps-hud-zone-badge">Zone: {activeZoneLabel}</span>}
          <div
            className="ps-hud-aspect-group"
            role="group"
            aria-label="Preview viewport aspect ratio"
          >
            <button
              type="button"
              className={`ps-hud-stage-tab${viewportPreset === '16:9' ? ' is-active' : ''}`}
              aria-pressed={viewportPreset === '16:9'}
              onClick={() => setViewportPreset('16:9')}
            >
              16:9 HD
            </button>
            <button
              type="button"
              className={`ps-hud-stage-tab${viewportPreset === '4:3' ? ' is-active' : ''}`}
              aria-pressed={viewportPreset === '4:3'}
              onClick={() => setViewportPreset('4:3')}
            >
              4:3 (640×480)
            </button>
            <button
              type="button"
              className={`ps-hud-stage-tab${viewportPreset === '9:16' ? ' is-active' : ''}`}
              aria-pressed={viewportPreset === '9:16'}
              onClick={() => setViewportPreset('9:16')}
            >
              9:16 Vertical
            </button>
            <button
              type="button"
              className={`ps-hud-stage-tab${viewportPreset === '21:9' ? ' is-active' : ''}`}
              aria-pressed={viewportPreset === '21:9'}
              onClick={() => setViewportPreset('21:9')}
            >
              21:9 Ultrawide
            </button>
            <button
              type="button"
              className={`ps-hud-stage-tab${viewportPreset === 'mobile' ? ' is-active' : ''}`}
              aria-pressed={viewportPreset === 'mobile'}
              onClick={() => {
                setViewportPreset('mobile');
                if (!controllerVisible) toggleController();
              }}
            >
              Mobile (19.5:9)
            </button>
          </div>
          <button
            type="button"
            className={`ps-hud-stage-tab${controllerVisible ? ' is-active' : ''}`}
            aria-pressed={controllerVisible}
            onClick={toggleController}
          >
            Controller Pad
          </button>
          <label className="ps-hud-check">
            <input
              type="checkbox"
              checked={showSafeGrid}
              onChange={e => setShowSafeGrid(e.target.checked)}
            />
            <span>Safe Area Guides</span>
          </label>
        </div>
      </div>

      <div
        className={`ps-hud-stage${viewportPreset === '4:3' ? ' ps-hud-stage--4x3' : ''}${viewportPreset === '9:16' ? ' ps-hud-stage--9x16' : ''}${viewportPreset === '21:9' ? ' ps-hud-stage--21x9' : ''}${viewportPreset === 'mobile' ? ' ps-hud-stage--mobile' : ''}`}
        data-testid="hud-stage-viewport"
        data-aspect={viewportPreset}
        onContextMenu={e => openContextMenu(e, { kind: 'stage' })}
      >
        <div className="ps-hud-stage-backdrop" aria-hidden="true">
          <div className="ps-hud-stage-floor-grid" />
          <div className="ps-hud-stage-pillar is-left" />
          <div className="ps-hud-stage-pillar is-right" />
          <div className="ps-hud-stage-hero" />
        </div>

        {showSafeGrid && (
          <div
            className="ps-hud-safe-guide"
            aria-hidden="true"
            style={{ inset: `${resolvedLayout.safeAreaPadding}px` }}
          />
        )}

        <TacticalHudOverlay
          renderDialogue
          theme={theme}
          hudLayout={resolvedLayout}
          touchConfig={touchConfig}
          showTouchControls={controllerVisible}
          previewState={previewState}
        />
      </div>

      {ctxMenu?.data &&
        (() => {
          const data = ctxMenu.data;
          if (data.kind === 'widget') {
            const { widget, active, layoutEnabled } = data;
            return (
              <ContextMenu
                x={ctxMenu.x}
                y={ctxMenu.y}
                ariaLabel={`HUD widget actions for ${widget.label}`}
                header={{
                  title: widget.label,
                  subtitle: widget.layoutKey || widget.id,
                  badge: layoutEnabled ? (active ? 'Shown' : 'Hidden') : 'Disabled',
                  icon: <Layout size={13} />,
                }}
                items={[
                  {
                    id: 'toggle-w',
                    label: active ? `Hide ${widget.label} Preview` : `Show ${widget.label} Preview`,
                    icon: <Eye size={13} />,
                    onClick: () => toggleWidget(widget),
                  },
                  {
                    id: 'solo-w',
                    label: `Solo ${widget.label}`,
                    icon: <Layout size={13} />,
                    onClick: () => {
                      const solo = {};
                      for (const w of WIDGET_TOGGLES) solo[w.id] = w.id === widget.id;
                      setActiveWidgets(solo);
                    },
                  },
                  {
                    id: 'reset-w',
                    label: 'Reset Preview Widgets',
                    icon: <Grid size={13} />,
                    onClick: () => setActiveWidgets(INITIAL_WIDGET_STATE),
                  },
                ]}
                onClose={closeContextMenu}
              />
            );
          }
          if (data.kind === 'stage') {
            return (
              <ContextMenu
                x={ctxMenu.x}
                y={ctxMenu.y}
                ariaLabel="HUD Stage Preview actions"
                header={{
                  title: 'HUD Stage Preview',
                  subtitle: `${viewportPreset} · ${Math.round(resolvedLayout.scale * 100)}% scale`,
                  badge: 'HUD',
                  icon: <Monitor size={13} />,
                }}
                info={[
                  { label: 'Safe Area', value: `${resolvedLayout.safeAreaPadding}px` },
                  { label: 'Zone', value: activeZoneLabel || 'Default' },
                ]}
                items={[
                  { type: 'section', label: 'Viewport Aspect' },
                  {
                    id: 'vp-16-9',
                    label: '16:9 HD',
                    icon: <Monitor size={13} />,
                    active: viewportPreset === '16:9',
                    onClick: () => setViewportPreset('16:9'),
                  },
                  {
                    id: 'vp-4-3',
                    label: '4:3 (640×480)',
                    icon: <Monitor size={13} />,
                    active: viewportPreset === '4:3',
                    onClick: () => setViewportPreset('4:3'),
                  },
                  {
                    id: 'vp-9-16',
                    label: '9:16 Vertical Clip',
                    icon: <Smartphone size={13} />,
                    active: viewportPreset === '9:16',
                    onClick: () => setViewportPreset('9:16'),
                  },
                  {
                    id: 'vp-21-9',
                    label: '21:9 Ultrawide',
                    icon: <Monitor size={13} />,
                    active: viewportPreset === '21:9',
                    onClick: () => setViewportPreset('21:9'),
                  },
                  {
                    id: 'vp-mobile',
                    label: 'Mobile (19.5:9)',
                    icon: <Smartphone size={13} />,
                    active: viewportPreset === 'mobile',
                    onClick: () => {
                      setViewportPreset('mobile');
                      if (!controllerVisible) toggleController();
                    },
                  },
                  { type: 'separator' },
                  {
                    id: 'safe-guides',
                    label: 'Safe Area Guides',
                    icon: <Grid size={13} />,
                    active: showSafeGrid,
                    onClick: () => setShowSafeGrid(v => !v),
                  },
                  {
                    id: 'ctrl-pad',
                    label: 'Controller Pad Overlay',
                    icon: <Gamepad2 size={13} />,
                    active: controllerVisible,
                    onClick: toggleController,
                  },
                  { type: 'separator' },
                  {
                    id: 'copy-hud-json',
                    label: 'Copy HUD Layout JSON',
                    icon: <Code2 size={13} />,
                    onClick: () =>
                      copyTextToClipboard(
                        JSON.stringify(resolvedLayout, null, 2),
                        toast,
                        'Copied HUD layout JSON'
                      ),
                  },
                ]}
                onClose={closeContextMenu}
              />
            );
          }
          return null;
        })()}
    </div>
  );
}
