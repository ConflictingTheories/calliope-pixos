/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Filterable entry list sidebar for `GameDatabaseEditor` Inspector mode.
 *
 * @param {{
 *   activeSchemaLabel: string,
 *   totalCount: number,
 *   filterText: string,
 *   setFilterText: Function,
 *   brokenRowsTotal: number,
 *   onlyBrokenRefs: boolean,
 *   setOnlyBrokenRefs: Function,
 *   filteredRows: Array<{ row: Record<string, any>, idx: number, brokenCount: number }>,
 *   selectedIndex: number,
 *   setSelectedIndex: Function,
 *   resolveRowThumb: Function,
 *   openContextMenu: Function,
 * }} props
 * @returns {JSX.Element}
 */
export default function GameDatabaseEntryList({
  activeSchemaLabel,
  totalCount,
  filterText,
  setFilterText,
  brokenRowsTotal,
  onlyBrokenRefs,
  setOnlyBrokenRefs,
  filteredRows,
  selectedIndex,
  setSelectedIndex,
  resolveRowThumb,
  openContextMenu,
}) {
  return (
    <aside className="game-db-editor__sidebar">
      <div className="game-db-editor__sidebar-head">
        <div className="game-db-editor__sidebar-title">
          <span>{activeSchemaLabel}</span>
          <span>{totalCount}</span>
        </div>
        <input
          type="search"
          value={filterText}
          onChange={e => setFilterText(e.target.value)}
          placeholder="Filter entries…"
          aria-label="Filter database entries"
          className="ps-input game-db__compact-input"
        />
        {brokenRowsTotal > 0 && (
          <button
            type="button"
            className={`game-db-editor__filter-chip${onlyBrokenRefs ? ' is-active' : ''}`}
            onClick={() => setOnlyBrokenRefs(v => !v)}
            aria-pressed={onlyBrokenRefs}
            title="Show only entries with broken asset references"
          >
            Broken refs ({brokenRowsTotal})
          </button>
        )}
      </div>
      <div className="game-db-editor__list">
        {filteredRows.map(({ row, idx, brokenCount }) => {
          const rowThumb = resolveRowThumb(row);
          return (
            <button
              key={row.id || idx}
              type="button"
              className={`game-db-editor__row${idx === selectedIndex ? ' is-selected' : ''}`}
              onClick={() => setSelectedIndex(idx)}
              onContextMenu={e => openContextMenu(e, { row, idx, brokenCount })}
            >
              <span className="game-db-editor__row-inner">
                {rowThumb && (
                  <img
                    src={rowThumb}
                    alt=""
                    width={24}
                    height={24}
                    className="game-db-editor__thumb"
                  />
                )}
                <span className="game-db-editor__row-text">
                  <span className="game-db-editor__row-title">
                    {row.name || row.title || row.key || row.id || `Entry ${idx + 1}`}
                  </span>
                  {row.id && <span className="game-db-editor__row-sub">{row.id}</span>}
                </span>
                {brokenCount > 0 && (
                  <span
                    className="game-db-editor__broken-badge"
                    title={`${brokenCount} broken reference${brokenCount > 1 ? 's' : ''}`}
                  >
                    !{brokenCount}
                  </span>
                )}
              </span>
            </button>
          );
        })}
        {totalCount === 0 && (
          <div className="game-db-editor__empty">No entries yet. Click + Add Entry to begin.</div>
        )}
      </div>
    </aside>
  );
}
