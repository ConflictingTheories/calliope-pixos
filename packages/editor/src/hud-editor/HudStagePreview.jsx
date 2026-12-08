/*
 * ---------------------------------------------------------------
 *         PixoSpritz – Editor – Live HUD Stage Preview
 * ---------------------------------------------------------------
 * Renders the canonical runtime <TacticalHudOverlay /> over a 16:9
 * HD-2D atmospheric viewport so theme, ornament, typography, and
 * layout anchor edits match the Console and Playtest 1:1.
 */

import { useMemo, useState } from 'react';
import PropTypes from 'prop-types';
// eslint-disable-next-line no-unused-vars
import TacticalHudOverlay, {
  resolveHudLayout,
} from 'pixospritz-core/components/TacticalHudOverlay.jsx';

const SAMPLE_PORTRAIT_URI =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#1e293b"/>
          <stop offset="100%" stop-color="#0f172a"/>
        </linearGradient>
        <linearGradient id="coat" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#334155"/>
          <stop offset="100%" stop-color="#1e293b"/>
        </linearGradient>
      </defs>
      <rect width="96" height="96" fill="url(#bg)"/>
      <circle cx="48" cy="36" r="18" fill="#f1c8a4"/>
      <path d="M27 36c0-15 11-24 23-24 11 0 21 8 21 22-4-6-9-8-15-9-5 5-14 7-23 5-2 2-4 4-6 6z" fill="#4b3621"/>
      <path d="M22 96c2-20 12-30 26-30s24 10 26 30z" fill="url(#coat)"/>
      <path d="M36 66l12 14 12-14" fill="none" stroke="#e2e8f0" stroke-width="3"/>
      <circle cx="42" cy="37" r="2" fill="#1e293b"/>
      <circle cx="54" cy="37" r="2" fill="#1e293b"/>
      <path d="M40 31l4 9" stroke="#b91c1c" stroke-width="1.6" stroke-linecap="round"/>
    </svg>`
  );

const SCENARIOS = [
  { id: 'battle', label: 'Battle' },
  { id: 'menu', label: 'Field Menu' },
  { id: 'dialogue', label: 'Dialogue' },
  { id: 'choice', label: 'Choice' },
  { id: 'results', label: 'Victory & Timer' },
  { id: 'explore', label: 'Explore' },
];

function buildPreviewState(scenarioId) {
  switch (scenarioId) {
    case 'menu':
      return {
        actionMenu: {
          unit: 'SeeD Field Menu',
          items: [
            'Party & Junction Status',
            'Cast Cure (4)',
            'Use Potion (3)',
            'Training Battle',
            'Resume',
          ],
        },
        interactionPrompt: 'Talk to Quistis Trepe [E]',
        controlsHint: 'WASD: Move · E: Interact · M: Menu · Esc: Close',
      };
    case 'dialogue':
      return {
        message: {
          speaker: 'Selphie Tilmitt',
          portrait: SAMPLE_PORTRAIT_URI,
          text: 'The Garden Festival committee needs recruits! Come back safe from Fire Cavern with Ifrit on our side, okay?',
        },
      };
    case 'choice':
      return {
        choice: {
          prompt: 'Select Fire Cavern Trial Difficulty (Time Limit applies once inside):',
          options: ['10 Minutes (Standard SeeD Exam)', '20 Minutes (Cadet Practice)', 'Cancel'],
        },
      };
    case 'results':
      return {
        timer: { label: 'FIRE CAVERN', seconds: 45 },
        battleResults: {
          victory: true,
          title: 'GF Ifrit Subdued',
          summary: 'Fire Cavern practical trial cleared with high tactical conduct.',
          rewards: [
            '+120 EXP · Party',
            '+10 AP · Quezacotl',
            'GF Ifrit Joined!',
            'Item: G-Hi-Potion',
          ],
        },
      };
    case 'explore':
      return {
        timer: { label: 'TRIAL TIME', seconds: 312 },
        interactionPrompt: 'Examine Draw Point: Fire [E]',
        controlsHint: 'WASD: Move · Click: Walk · E: Interact · M: Menu',
      };
    case 'battle':
    default:
      return {
        turnOrder: [
          { id: 'squall', name: 'Squall', team: 'ally', active: true },
          { id: 'quistis', name: 'Quistis', team: 'ally' },
          { id: 'bite_bug', name: 'Bite Bug', team: 'enemy' },
        ],
        units: {
          squall: {
            id: 'squall',
            hp: 468,
            maxHp: 520,
            sp: 42,
            maxSp: 60,
            stamina: 88,
            maxStamina: 100,
          },
          bite_bug: {
            id: 'bite_bug',
            isEnemy: true,
            hp: 195,
            maxHp: 260,
            stamina: 52,
            maxStamina: 100,
          },
        },
        actionMenu: {
          unit: 'Squall',
          items: [
            'Gunblade Trigger (Attack)',
            'Magic: Blizzard (4)',
            'GF: Shiva — Diamond Dust',
            'Draw Magic (+Stock)',
            'Item: Potion (3)',
            'Retreat',
          ],
        },
        interactionPrompt: 'Bite Bug (195 HP) — Select Command',
        controlsHint: 'W/S: Command · Enter/Click: Confirm · Esc: Back',
      };
  }
}

export default function HudStagePreview({ theme, hudLayout, activeZoneLabel = null }) {
  const [scenario, setScenario] = useState('battle');
  const [showSafeGrid, setShowSafeGrid] = useState(false);

  const previewState = useMemo(() => buildPreviewState(scenario), [scenario]);
  const resolvedLayout = resolveHudLayout(hudLayout);

  return (
    <div className="ps-hud-stage-wrap">
      <div className="ps-hud-stage-toolbar">
        <div className="ps-hud-stage-tabs" role="tablist" aria-label="HUD preview scenarios">
          {SCENARIOS.map(s => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={scenario === s.id}
              className={`ps-hud-stage-tab${scenario === s.id ? ' is-active' : ''}`}
              onClick={() => setScenario(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="ps-hud-stage-meta">
          {activeZoneLabel && <span className="ps-hud-zone-badge">Zone: {activeZoneLabel}</span>}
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

      <div className="ps-hud-stage" data-testid="hud-stage-viewport">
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
          previewState={previewState}
        />
      </div>
    </div>
  );
}

HudStagePreview.propTypes = {
  theme: PropTypes.oneOfType([PropTypes.object, PropTypes.string]),
  hudLayout: PropTypes.object,
  activeZoneLabel: PropTypes.string,
};
