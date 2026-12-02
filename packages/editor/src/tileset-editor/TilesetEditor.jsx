import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Input, InputNumber } from '../ui';

export default function TilesetEditor({ content, images = [], onSave }) {
  const [data, setData] = useState(null);
  const [selectedTexture, setSelectedTexture] = useState('');
  const [error, setError] = useState('');
  const canvasRef = useRef(null);

  useEffect(() => {
    try {
      const parsed = JSON.parse(content || '{}');
      parsed.textures ||= {};
      setData(parsed);
      setSelectedTexture(Object.keys(parsed.textures)[0] || '');
      setError('');
    } catch (cause) {
      setError(`Invalid tileset JSON: ${cause.message}`);
    }
  }, [content]);

  const imageAsset = useMemo(() => {
    if (!data?.src) return null;
    const target = data.src.replace(/^.*\//, '');
    return images.find(asset => asset.name === target || asset.path === data.src) || null;
  }, [data, images]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !data) return;
    const ctx = canvas.getContext('2d');
    const width = Math.max(1, Number(data.sheetSize?.[0]) || 512);
    const height = Math.max(1, Number(data.sheetSize?.[1]) || 512);
    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#202936';
    ctx.fillRect(0, 0, width, height);
    const draw = () => {
      const tileSize = Math.max(1, Number(data.tileSize) || 1);
      ctx.strokeStyle = 'rgba(255,255,255,.35)';
      ctx.lineWidth = 1;
      for (let x = Number(data.sheetOffsetX) || 0; x <= width; x += tileSize) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = Number(data.sheetOffsetY) || 0; y <= height; y += tileSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
      for (const [name, [tx, ty]] of Object.entries(data.textures || {})) {
        const x = (Number(data.sheetOffsetX) || 0) + Number(tx) * tileSize;
        const y = (Number(data.sheetOffsetY) || 0) + Number(ty) * tileSize;
        const selected = name === selectedTexture;
        ctx.strokeStyle = selected ? '#fbbf24' : 'rgba(80,220,180,.9)';
        ctx.lineWidth = selected ? 3 : 1;
        ctx.strokeRect(x + 1, y + 1, tileSize - 2, tileSize - 2);
        ctx.fillStyle = selected ? '#fbbf24' : '#d1fae5';
        ctx.font = `${Math.max(10, Math.min(16, tileSize / 4))}px system-ui`;
        ctx.fillText(name, x + 4, y + Math.min(tileSize - 4, 16));
      }
    };
    if (imageAsset?.uri) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, width, height);
        draw();
      };
      img.onerror = draw;
      img.src = imageAsset.uri;
    } else draw();
  }, [data, imageAsset, selectedTexture]);

  const setTextureCoordinate = (name, axis, value) => {
    setData(current => ({
      ...current,
      textures: {
        ...current.textures,
        [name]: current.textures[name].map((coordinate, index) =>
          index === axis ? value : coordinate
        ),
      },
    }));
  };

  if (!data)
    return (
      <div role="alert" style={{ padding: 16 }}>
        {error || 'Loading tileset…'}
      </div>
    );
  const tileSize = Math.max(1, Number(data.tileSize) || 1);
  const coordinate = data.textures[selectedTexture] || [0, 0];

  return (
    <main className="ps-tileset-editor" aria-label="Tileset editor">
      <header className="ps-tileset-editor__header">
        <div>
          <h2>Tileset</h2>
          <p>Map texture names to sheet cells, then use those names in tiles.</p>
        </div>
        <Button appearance="primary" onClick={() => onSave?.(data)}>
          Save changes
        </Button>
      </header>
      {error && <p role="alert">{error}</p>}
      <section className="ps-tileset-editor__properties" aria-label="Tileset properties">
        <label>
          Name
          <Input value={data.name || ''} onChange={name => setData({ ...data, name })} />
        </label>
        <label>
          Image path
          <Input value={data.src || ''} onChange={src => setData({ ...data, src })} />
        </label>
        <label>
          Tile size
          <InputNumber
            min={1}
            value={tileSize}
            onChange={tileSize => setData({ ...data, tileSize })}
          />
        </label>
        <label>
          Sheet width
          <InputNumber
            min={1}
            value={data.sheetSize?.[0] || 512}
            onChange={value => setData({ ...data, sheetSize: [value, data.sheetSize?.[1] || 512] })}
          />
        </label>
        <label>
          Sheet height
          <InputNumber
            min={1}
            value={data.sheetSize?.[1] || 512}
            onChange={value => setData({ ...data, sheetSize: [data.sheetSize?.[0] || 512, value] })}
          />
        </label>
      </section>
      {!imageAsset && (
        <p className="ps-tileset-editor__hint">
          Image preview unavailable. Check the image path and package asset.
        </p>
      )}
      <section className="ps-tileset-editor__workspace">
        <div className="ps-tileset-editor__sheet-wrap">
          <canvas
            ref={canvasRef}
            aria-label="Tileset sheet. Click a cell to set the selected texture coordinate."
            onClick={event => {
              if (!selectedTexture) return;
              const rect = event.currentTarget.getBoundingClientRect();
              const x = Math.floor(
                ((event.clientX - rect.left) * event.currentTarget.width) / rect.width
              );
              const y = Math.floor(
                ((event.clientY - rect.top) * event.currentTarget.height) / rect.height
              );
              const sx = Number(data.sheetOffsetX) || 0;
              const sy = Number(data.sheetOffsetY) || 0;
              setData(current => ({
                ...current,
                textures: {
                  ...current.textures,
                  [selectedTexture]: [
                    Math.max(0, Math.floor((x - sx) / tileSize)),
                    Math.max(0, Math.floor((y - sy) / tileSize)),
                  ],
                },
              }));
            }}
          />
        </div>
        <aside className="ps-tileset-editor__textures">
          <div className="ps-tileset-editor__texture-toolbar">
            <strong>Texture mappings ({Object.keys(data.textures).length})</strong>
            <Button
              size="sm"
              onClick={() => {
                let index = Object.keys(data.textures).length + 1;
                let name = `TEXTURE_${index}`;
                while (name in data.textures) name = `TEXTURE_${++index}`;
                setData({ ...data, textures: { ...data.textures, [name]: [0, 0] } });
                setSelectedTexture(name);
              }}
            >
              Add
            </Button>
          </div>
          <div className="ps-tileset-editor__texture-list">
            {Object.entries(data.textures).map(([name, position]) => (
              <button
                key={name}
                className={name === selectedTexture ? 'is-selected' : ''}
                onClick={() => setSelectedTexture(name)}
              >
                <span>{name}</span>
                <small>{position.join(', ')}</small>
              </button>
            ))}
          </div>
          {selectedTexture && (
            <div className="ps-tileset-editor__coordinate-fields">
              <label>
                Texture name
                <Input
                  value={selectedTexture}
                  onChange={name => {
                    const next = { ...data.textures };
                    delete next[selectedTexture];
                    next[name] = coordinate;
                    setData({ ...data, textures: next });
                    setSelectedTexture(name);
                  }}
                />
              </label>
              <label>
                Column
                <InputNumber
                  min={0}
                  value={coordinate[0]}
                  onChange={value => setTextureCoordinate(selectedTexture, 0, value)}
                />
              </label>
              <label>
                Row
                <InputNumber
                  min={0}
                  value={coordinate[1]}
                  onChange={value => setTextureCoordinate(selectedTexture, 1, value)}
                />
              </label>
              <Button
                appearance="danger"
                size="sm"
                onClick={() => {
                  const textures = { ...data.textures };
                  delete textures[selectedTexture];
                  setData({ ...data, textures });
                  setSelectedTexture(Object.keys(textures)[0] || '');
                }}
              >
                Remove mapping
              </Button>
            </div>
          )}
        </aside>
      </section>
      <footer className="ps-tileset-editor__footer">
        <span>
          Sheet offsets: {data.sheetOffsetX || 0}, {data.sheetOffsetY || 0}
        </span>
        <span>Click the sheet to assign the selected mapping.</span>
      </footer>
    </main>
  );
}
