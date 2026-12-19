import PropTypes from 'prop-types';
import { Button } from '@pixospritz/ui';

export function TilesetIssuesTab({
  data,
  diagnostics,
  issueCount,
  commitData,
  setSelectedTexture,
  setSelectedTextures,
  setTab,
  textureNames,
  textures,
  rows,
  cols,
}) {
  return (
    <section className="ps-tileset-editor__issues" aria-label="Tileset issues">
      {issueCount === 0 ? (
        <p className="ps-tileset-editor__empty">
          No issues — every texture maps to a unique, in-range cell.
        </p>
      ) : (
        <ul>
          {textureNames.map(name => {
            const problems = [];
            if (diagnostics.duplicate.has(name))
              problems.push('shares its cell with another texture');
            if (diagnostics.invalid.has(name)) problems.push('position is outside the sheet');
            if (diagnostics.malformed.has(name)) problems.push('coordinates are not integers');
            if (problems.length === 0) return null;
            return (
              <li key={name} className="ps-tileset-editor__issue">
                <button
                  type="button"
                  className="ps-link"
                  onClick={() => {
                    setSelectedTexture(name);
                    setSelectedTextures([name]);
                    setTab('atlas');
                  }}
                >
                  {name}
                </button>
                <span>{problems.join(' · ')}</span>
                <Button
                  size="small"
                  variant="ghost"
                  onClick={() => {
                    const used = new Set(
                      Object.entries(textures)
                        .filter(([key]) => key !== name)
                        .map(([, pos]) => (Array.isArray(pos) ? pos.join(',') : ''))
                    );
                    let target = [0, 0];
                    outer: for (let r = 0; r < rows; r++) {
                      for (let c = 0; c < cols; c++) {
                        if (!used.has(`${c},${r}`)) {
                          target = [c, r];
                          break outer;
                        }
                      }
                    }
                    commitData(current => ({
                      ...current,
                      textures: { ...current.textures, [name]: target },
                    }));
                  }}
                >
                  Place on free cell
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

TilesetIssuesTab.propTypes = {
  data: PropTypes.object.isRequired,
  diagnostics: PropTypes.object.isRequired,
  issueCount: PropTypes.number.isRequired,
  commitData: PropTypes.func.isRequired,
  setSelectedTexture: PropTypes.func.isRequired,
  setSelectedTextures: PropTypes.func.isRequired,
  setTab: PropTypes.func.isRequired,
  textureNames: PropTypes.array.isRequired,
  textures: PropTypes.object.isRequired,
  rows: PropTypes.number.isRequired,
  cols: PropTypes.number.isRequired,
};
