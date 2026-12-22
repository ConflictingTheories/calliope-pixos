/*
 * ---------------------------------------------------------------
 *         PixoSpritz – Editor – Live HUD Stage Preview
 * ---------------------------------------------------------------
 * Renders the canonical runtime <TacticalHudOverlay /> over a 16:9
 * viewport with independent toggles for each optional HUD widget so
 * any game can preview only the UI primitives it actually uses.
 */

import { useMemo, useState } from 'react';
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
  const [activeWidgets, setActiveWidgets] = useState(INITIAL_WIDGET_STATE);
  const [showSafeGrid, setShowSafeGrid] = useState(false);
  const [viewportPreset, setViewportPreset] = useState('16:9'); // '16:9' | '4:3' | 'mobile'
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
        className={`ps-hud-stage${viewportPreset === '4:3' ? ' ps-hud-stage--4x3' : ''}${viewportPreset === 'mobile' ? ' ps-hud-stage--mobile' : ''}`}
        data-testid="hud-stage-viewport"
        data-aspect={viewportPreset}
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
    </div>
  );
}
