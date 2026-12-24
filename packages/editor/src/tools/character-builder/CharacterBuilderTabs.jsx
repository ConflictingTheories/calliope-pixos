/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { CharacterRolePanel } from './CharacterRolePanel.jsx';
import { CharacterAppearanceTab } from './CharacterAppearanceTab.jsx';
import { CharacterCastTab } from './CharacterCastTab.jsx';
import { CharacterEquipmentTab } from './CharacterEquipmentTab.jsx';
import { CharacterStatusTab } from './CharacterStatusTab.jsx';

const TABS = [
  { id: 'role', label: 'Overview' },
  { id: 'appearance', label: 'Visuals' },
  { id: 'cast', label: 'Cast & Voice' },
  { id: 'equipment', label: 'Gear' },
  { id: 'status', label: 'Stats & Skills' },
];

export default function CharacterBuilderTabs({
  activeTab,
  setActiveTab,
  charData,
  playerConfig,
  linkedMaps,
  availableClasses,
  renamingId,
  setRenamingId,
  renameIdDraft,
  setRenameIdDraft,
  handleCommitRenameId,
  mutateChar,
  handleQuickPlayerAction,
  setViewMode,
  onOpenTool,
  onOpenAsset,
  toast,
  schema,
  customizationMode,
  availableSpriteChoices,
  baseSpriteDef,
  spriteDefs,
  previewDir,
  setAppearanceLayer,
  removeAppearanceLayer,
  packageImagePaths,
  packageAudioPaths,
  itemsCatalog,
  handleEquipSlot,
  derivedStats,
  sheet,
  skillsCatalog,
  handleToggleSandboxStatus,
  handleSimulateTickTurn,
}) {
  return (
    <>
      <nav className="char-tabs" role="tablist" aria-label="Character Editor Tabs">
        {TABS.map(t => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            className={`char-tabs__btn${activeTab === t.id ? ' is-active' : ''}`}
            onClick={() => setActiveTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <div className="char-builder__scroll">
        {activeTab === 'role' && (
          <CharacterRolePanel
            charData={charData}
            playerConfig={playerConfig}
            linkedMaps={linkedMaps}
            availableClasses={availableClasses}
            renamingId={renamingId}
            setRenamingId={setRenamingId}
            renameIdDraft={renameIdDraft}
            setRenameIdDraft={setRenameIdDraft}
            handleCommitRenameId={handleCommitRenameId}
            onMutateChar={mutateChar}
            onUpdatePlayerConfig={handleQuickPlayerAction}
            onOpenProjectRules={() => setViewMode('schema')}
            onOpenByocSettings={onOpenTool ? () => onOpenTool('project-settings') : null}
            onOpenAsset={onOpenAsset}
            toast={toast}
          />
        )}

        {activeTab === 'appearance' && (
          <CharacterAppearanceTab
            charData={charData}
            schema={schema}
            customizationMode={customizationMode}
            availableSpriteChoices={availableSpriteChoices}
            baseSpriteDef={baseSpriteDef}
            spriteDefs={spriteDefs}
            previewDir={previewDir}
            mutateChar={mutateChar}
            setAppearanceLayer={setAppearanceLayer}
            removeAppearanceLayer={removeAppearanceLayer}
            onOpenAsset={onOpenAsset}
            onOpenTool={onOpenTool}
          />
        )}

        {activeTab === 'cast' && (
          <CharacterCastTab
            charData={charData}
            packageImagePaths={packageImagePaths}
            packageAudioPaths={packageAudioPaths}
            mutateChar={mutateChar}
            toast={toast}
          />
        )}

        {activeTab === 'equipment' && (
          <CharacterEquipmentTab
            charData={charData}
            schema={schema}
            itemsCatalog={itemsCatalog}
            handleEquipSlot={handleEquipSlot}
            mutateChar={mutateChar}
            setViewMode={setViewMode}
            onOpenAsset={onOpenAsset}
          />
        )}

        {activeTab === 'status' && (
          <CharacterStatusTab
            charData={charData}
            schema={schema}
            derivedStats={derivedStats}
            sheet={sheet}
            skillsCatalog={skillsCatalog}
            handleToggleSandboxStatus={handleToggleSandboxStatus}
            handleSimulateTickTurn={handleSimulateTickTurn}
            mutateChar={mutateChar}
            setViewMode={setViewMode}
            onOpenAsset={onOpenAsset}
          />
        )}
      </div>
    </>
  );
}
