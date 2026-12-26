/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { Copy, Package, Plus, Save, Sliders, Trash2, UserCog } from 'lucide-react';
import { Button } from '@pixospritz/ui';

export default function CharacterBuilderHeader({
  viewMode,
  setViewMode,
  rosterEntries,
  currentRosterPath,
  filePath,
  documentPath,
  charData,
  onSelectCharacter,
  onOpenAsset,
  handleNewCharacter,
  handleDuplicateCharacter,
  deleteFile,
  onRefresh,
  setDirty,
  confirm,
  toast,
  schemaDirty,
  dirty,
  handleSaveCharacter,
}) {
  return (
    <header className="char-builder__bar">
      <div className="char-builder__bar-left">
        <UserCog size={15} className="char-builder__icon" aria-hidden="true" />
        {viewMode === 'schema' ? (
          <h2 className="char-builder__heading">Schema &amp; Party Rules</h2>
        ) : viewMode === 'avatar' ? (
          <h2 className="char-builder__heading">.pxa Avatar &amp; BYOC Hub</h2>
        ) : rosterEntries.length > 0 ? (
          <select
            className="ps-input char-builder__switcher"
            aria-label="Switch character"
            value={currentRosterPath}
            onChange={e => {
              const targetPath = e.target.value;
              if (!targetPath) return;
              setViewMode('character');
              if (typeof onSelectCharacter === 'function') onSelectCharacter(targetPath);
              else onOpenAsset?.(targetPath);
            }}
          >
            {rosterEntries.map(entry => (
              <option key={entry.path} value={entry.path}>
                {entry.name} (Lv.{entry.level})
              </option>
            ))}
          </select>
        ) : (
          <h2 className="char-builder__heading">
            {charData.name || charData.id || 'Character Designer'}
          </h2>
        )}
        <Button size="small" variant="ghost" onClick={handleNewCharacter} title="New character">
          <Plus size={13} />
        </Button>
        {viewMode === 'character' && (
          <>
            <Button
              size="small"
              variant="ghost"
              onClick={handleDuplicateCharacter}
              title="Duplicate character"
            >
              <Copy size={13} />
            </Button>
            {typeof deleteFile === 'function' &&
              (filePath || documentPath)?.startsWith('characters/') && (
                <Button
                  size="small"
                  variant="ghost"
                  aria-label="Delete character"
                  title="Delete character"
                  onClick={async () => {
                    const targetPath = filePath || documentPath;
                    const label = charData.name || charData.id || targetPath;
                    const ok = await confirm(`Delete character "${label}" (${targetPath})?`);
                    if (!ok) return;
                    try {
                      await deleteFile(targetPath);
                      await onRefresh?.();
                      setDirty(false);
                      toast.success(`Deleted ${targetPath}`);
                      const nextEntry = rosterEntries.find(r => r.path !== targetPath);
                      if (nextEntry) {
                        if (typeof onSelectCharacter === 'function')
                          onSelectCharacter(nextEntry.path);
                        else onOpenAsset?.(nextEntry.path);
                      }
                    } catch (err) {
                      toast.error(`Failed to delete character: ${err?.message || err}`);
                    }
                  }}
                >
                  <Trash2 size={13} />
                </Button>
              )}
          </>
        )}
      </div>

      <div className="char-builder__bar-right">
        <Button
          size="small"
          variant={viewMode === 'avatar' ? 'primary' : 'ghost'}
          aria-pressed={viewMode === 'avatar'}
          onClick={() => setViewMode(m => (m === 'avatar' ? 'character' : 'avatar'))}
        >
          <Package size={13} /> .pxa Avatar
        </Button>
        <Button
          size="small"
          variant={viewMode === 'schema' ? 'primary' : 'ghost'}
          aria-pressed={viewMode === 'schema'}
          onClick={() => setViewMode(m => (m === 'schema' ? 'character' : 'schema'))}
        >
          <Sliders size={13} /> Schema &amp; Party{schemaDirty ? '*' : ''}
        </Button>
        {viewMode === 'character' && (
          <Button
            size="small"
            variant={dirty ? 'primary' : 'secondary'}
            onClick={handleSaveCharacter}
          >
            <Save size={13} /> {dirty ? 'Save*' : 'Save'}
          </Button>
        )}
      </div>
    </header>
  );
}
