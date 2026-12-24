/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { Button } from '@pixospritz/ui';

/**
 * Incremental 5-step creator journey checklist for `ProjectOverview`.
 *
 * @param {{
 *   manifest: Record<string, any> | null,
 *   allFiles: Array<string>,
 *   mapsData: Array<Record<string, any>>,
 *   initialZones: Array<string>,
 *   totalPortals: number,
 *   totalSprites: number,
 *   onOpenSettings?: Function,
 *   onOpenMap?: Function,
 *   onAddAsset?: Function,
 *   onOpenTriggerDrawer?: Function,
 *   onOpenHudStudio?: Function,
 * }} props
 * @returns {JSX.Element}
 */
export default function ProjectJourneyChecklist({
  manifest,
  allFiles,
  mapsData,
  initialZones,
  totalPortals,
  totalSprites,
  onOpenSettings,
  onOpenMap,
  onAddAsset,
  onOpenTriggerDrawer,
  onOpenHudStudio,
}) {
  const modeNames = Array.isArray(manifest?.modes) ? manifest.modes : [];
  const hasTitleMode = modeNames.some(m => /^(title|start|menu|launch)/i.test(String(m)));
  const charCount = allFiles.filter(f => /^characters\/.*\.json$/i.test(f)).length;
  const cutsceneCount = allFiles.filter(f => f.endsWith('.pxc')).length;

  const stages = [
    {
      step: '1',
      title: 'Launch & Start Menu',
      detail: hasTitleMode
        ? 'Title screen mode configured (New Game / Continue .pxa)'
        : 'Add a "title" mode for Start Menu, Settings & .pxa Load',
      ok: hasTitleMode,
      actionLabel: hasTitleMode ? 'Settings' : 'Configure Launch',
      onClick: onOpenSettings,
    },
    {
      step: '2',
      title: 'Levels & Multi-Level World',
      detail: `${mapsData.length} zone${mapsData.length === 1 ? '' : 's'} · ${totalPortals} portal${totalPortals === 1 ? '' : 's'} · Start: ${initialZones[0] || 'unset'}`,
      ok: mapsData.length > 0 && initialZones.length > 0,
      actionLabel: mapsData[0] ? 'Edit Start Map' : 'Add Map',
      onClick: () =>
        mapsData[0] ? onOpenMap?.(mapsData[0].entry || mapsData[0].path) : onAddAsset?.(),
    },
    {
      step: '3',
      title: 'Cast & Playable Avatar (.pxa)',
      detail: `${charCount} character sheet${charCount === 1 ? '' : 's'} · ${totalSprites} placed actors`,
      ok: charCount > 0 || totalSprites > 0,
      actionLabel: 'Add Character',
      onClick: onAddAsset,
    },
    {
      step: '4',
      title: 'Game Modes & Loop',
      detail:
        modeNames.length > 0
          ? `Modes: ${modeNames.join(', ')}`
          : 'Wire Explore, Battle, Tactics, Action, Platformer, Puzzle or Story',
      ok: modeNames.length > 0,
      actionLabel: 'Triggers & Logic',
      onClick: onOpenTriggerDrawer,
    },
    {
      step: '5',
      title: 'Cutscenes, VFX & HUD',
      detail: `${cutsceneCount} cutscene${cutsceneCount === 1 ? '' : 's'} (.pxc) · Theme & HUD ready`,
      ok: cutsceneCount > 0 || Boolean(manifest?.hud),
      actionLabel: 'HUD & Theme',
      onClick: onOpenHudStudio,
    },
  ];

  return (
    <div className="project-overview__section" aria-label="Game loop journey">
      <div className="project-overview__section-title">
        <span>Game Loop &amp; Incremental Creator Journey</span>
        <span className="project-overview__section-subtitle">
          Build your game step by step: Boot Screen → Levels → Playable Avatar (.pxa) → Modes →
          Cutscenes &amp; Polish.
        </span>
      </div>
      <div className="project-overview__steps-grid">
        {stages.map(st => (
          <div
            key={st.step}
            className={`project-overview__stat-card project-overview__step-card${st.ok ? ' is-ok' : ''}`}
          >
            <div className="ps-flex-col-xs">
              <div className="project-overview__step-head">
                <span>
                  {st.step}. {st.title}
                </span>
                <span className={`project-overview__step-badge${st.ok ? ' is-ok' : ''}`}>
                  {st.ok ? '✓ Ready' : '○ Next'}
                </span>
              </div>
              <span className="project-overview__step-desc">{st.detail}</span>
            </div>
            {st.onClick && (
              <div>
                <Button size="xs" variant="ghost" onClick={st.onClick}>
                  {st.actionLabel}
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
