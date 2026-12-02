/**
 * ---------------------------------------------------------------
 *                 Pixospritz – Editor – Sprite Editor
 * ---------------------------------------------------------------
 * Copyright (c) 2022‑2025  Kyle Derby MacInnis
 *
 * A sprite editor for Pixospritz spritesheets. Supports:
 * - Spritesheet visualization with grid overlay
 * - Frame coordinate editing for directional animations
 * - Animation preview and playback
 * - Property editing for sprite configuration
 */

import React, { useRef, useState, useEffect } from 'react';
import {
  Panel,
  Container,
  Row,
  Col,
  Button,
  Message,
  Slider,
  Checkbox,
  Input,
  InputNumber,
  SelectPicker,
} from '../ui';

const DIRECTIONS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/**
 * SpriteEditor component for editing Pixospritz spritesheet-based sprites.
 *
 * @param {object} props
 * @param {string} [props.content] - Initial sprite data as JSON string
 * @param {object} [props.zip] - ZIP filesystem object
 * @param {function} [props.getData] - Function to get data from ZIP entries
 * @param {function} [props.toDataUri] - Function to convert binary to data URI
 * @param {function(object):void} [props.onSave] - Callback invoked with sprite data on save
 * @returns {JSX.Element}
 */
function SpriteEditor({ content, zip, getData, toDataUri, onSave, resolveSpriteImage }) {
  const [spriteData, setSpriteData] = useState(null);
  const [spriteImage, setSpriteImage] = useState(null);
  const [error, setError] = useState(null);
  const [selectedDirection, setSelectedDirection] = useState('S');
  const [selectedFrame, setSelectedFrame] = useState(0);
  const [selectedAnimation, setSelectedAnimation] = useState('');
  const [selectedStateIndex, setSelectedStateIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [animationSpeed, setAnimationSpeed] = useState(200);
  const [loop, setLoop] = useState(true);
  const [camera, setCamera] = useState({ x: 0, y: 0, zoom: 2 });
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const didPan = useRef(false);
  const canvasRef = useRef();
  const previewCanvasRef = useRef();
  const animationFrameRef = useRef();

  // Load sprite data and image
  useEffect(() => {
    if (!content) return;

    try {
      const data = JSON.parse(content);

      // Initialize frames structure if missing
      data.frames ||= {};
      DIRECTIONS.forEach(dir => {
        if (!Array.isArray(data.frames[dir])) data.frames[dir] = [];
      });

      setSpriteData(data);
      setError(null);
      setSpriteImage(null);
      setSelectedFrame(0);
      setSelectedAnimation(Object.keys(data.animations || {})[0] || '');
      setSelectedStateIndex(0);

      // Load the spritesheet image (P3-10: repository-backed resolver first).
      if (data.src) {
        if (resolveSpriteImage) {
          resolveSpriteImage(data.src)
            .then(setSpriteImage)
            .catch(e => setError(e.message));
        } else if (zip && getData && toDataUri) {
          loadSpriteImage(data.src);
        }
      }
    } catch (e) {
      setError('Failed to parse sprite data: ' + e.message);
    }
  }, [content, zip, getData, toDataUri, resolveSpriteImage]);

  const loadSpriteImage = async src => {
    if (!zip || !getData || !toDataUri) return;

    try {
      // Find the image file in the ZIP
      const findImageEntry = (node, targetName) => {
        if (node.children) {
          for (const child of node.children) {
            if (!child.directory && child.name === targetName) {
              return child;
            }
            if (child.directory) {
              const found = findImageEntry(child, targetName);
              if (found) return found;
            }
          }
        }
        return null;
      };

      const imageEntry = findImageEntry(zip.root, src);
      if (imageEntry) {
        const imageData = await getData(imageEntry, false);
        const mime = `image/${src.split('.').pop().toLowerCase()}`;
        const dataUri = toDataUri(imageData, mime);
        setSpriteImage(dataUri);
      } else {
        setError(`Spritesheet image not found: ${src}`);
      }
    } catch (e) {
      setError('Failed to load spritesheet: ' + e.message);
    }
  };

  // Draw spritesheet with grid and frame overlays
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !spriteData || !spriteImage) return;

    const ctx = canvas.getContext('2d');
    const img = new Image();
    img.onload = () => {
      const sheetWidth = spriteData.sheetSize?.[0] || img.naturalWidth;
      const sheetHeight = spriteData.sheetSize?.[1] || img.naturalHeight;
      if (canvas.width !== sheetWidth) canvas.width = sheetWidth;
      if (canvas.height !== sheetHeight) canvas.height = sheetHeight;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.translate(camera.x, camera.y);
      ctx.scale(camera.zoom, camera.zoom);

      // Draw the spritesheet
      ctx.drawImage(img, 0, 0);

      // Draw grid
      const { tileSize } = spriteData;
      if (tileSize && tileSize.length >= 2) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
        ctx.lineWidth = 1 / camera.zoom;

        const gridWidth = sheetWidth;
        const gridHeight = sheetHeight;

        for (let x = 0; x <= gridWidth; x += tileSize[0]) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, gridHeight);
          ctx.stroke();
        }

        for (let y = 0; y <= gridHeight; y += tileSize[1]) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(gridWidth, y);
          ctx.stroke();
        }
      }

      // Draw frame rectangles for current direction
      if (spriteData.frames && spriteData.frames[selectedDirection]) {
        const frames = spriteData.frames[selectedDirection];
        const order = spriteData.animations?.[selectedAnimation]?.frames;
        const previewFrame = order?.length ? order[selectedFrame] : selectedFrame;
        ctx.strokeStyle = '#00ff00';
        ctx.lineWidth = 2 / camera.zoom;

        frames.forEach((frame, index) => {
          if (Array.isArray(frame) && frame.length >= 2) {
            const [x, y] = frame;
            const isSelected = index === previewFrame;

            ctx.strokeStyle = isSelected ? '#ff0000' : '#00ff00';
            ctx.strokeRect(x, y, tileSize[0], tileSize[1]);
          }
        });
      }

      ctx.restore();
    };
    img.src = spriteImage;
  }, [spriteData, spriteImage, camera, selectedDirection, selectedFrame, selectedAnimation]);

  // Draw preview animation
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !spriteData || !spriteImage) return;

    const ctx = canvas.getContext('2d');
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (spriteData.frames && spriteData.frames[selectedDirection]) {
        const frames = spriteData.frames[selectedDirection];
        const order = spriteData.animations?.[selectedAnimation]?.frames;
        const previewFrame = order?.length ? order[selectedFrame] : selectedFrame;
        if (frames[previewFrame]) {
          const frame = frames[previewFrame];
          const [x, y] = Array.isArray(frame) ? frame : [frame.x, frame.y];
          const { tileSize } = spriteData;

          // Scale to fit preview canvas
          const scale = Math.min(canvas.width / tileSize[0], canvas.height / tileSize[1]);
          const scaledWidth = tileSize[0] * scale;
          const scaledHeight = tileSize[1] * scale;
          let offsetX = (canvas.width - scaledWidth) / 2;
          let offsetY = (canvas.height - scaledHeight) / 2;

          ctx.drawImage(
            img,
            x,
            y,
            tileSize[0],
            tileSize[1],
            offsetX,
            offsetY,
            scaledWidth,
            scaledHeight
          );
        }
      }
    };
    img.src = spriteImage;
  }, [spriteData, spriteImage, selectedDirection, selectedFrame, selectedAnimation]);

  // Animation playback
  useEffect(() => {
    if (isPlaying && spriteData?.frames?.[selectedDirection]) {
      const frames = spriteData.frames[selectedDirection];
      const order = spriteData.animations?.[selectedAnimation]?.frames;
      const frameCount = order?.length || frames.length;
      const configuredSpeed = spriteData.animations?.[selectedAnimation]?.speed;
      const frameDelay = configuredSpeed > 0 ? 1000 / configuredSpeed : animationSpeed;
      const shouldLoop = spriteData.animations?.[selectedAnimation]?.loop ?? loop;
      const animate = () => {
        setSelectedFrame(prev => {
          const next = prev + 1;
          if (next >= frameCount) {
            if (shouldLoop) {
              return 0;
            } else {
              setIsPlaying(false);
              return prev;
            }
          }
          return next;
        });
        animationFrameRef.current = setTimeout(animate, frameDelay);
      };
      animationFrameRef.current = setTimeout(animate, frameDelay);
    } else {
      if (animationFrameRef.current) {
        clearTimeout(animationFrameRef.current);
      }
    }
    return () => {
      if (animationFrameRef.current) {
        clearTimeout(animationFrameRef.current);
      }
    };
  }, [isPlaying, animationSpeed, spriteData, selectedDirection, selectedAnimation, loop]);

  // Canvas interaction handlers
  const handlePointerDown = e => {
    setDragging(true);
    didPan.current = false;
    dragStart.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerUp = e => {
    setDragging(false);
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = e => {
    if (!dragging) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const dx = ((e.clientX - dragStart.current.x) * canvasRef.current.width) / rect.width;
    const dy = ((e.clientY - dragStart.current.y) * canvasRef.current.height) / rect.height;
    if (Math.abs(dx) + Math.abs(dy) > 1) didPan.current = true;
    dragStart.current = { x: e.clientX, y: e.clientY };
    setCamera(prev => ({ ...prev, x: prev.x + dx, y: prev.y + dy }));
  };

  const handleWheel = e => {
    e.preventDefault();
    let zoom = camera.zoom + (e.deltaY < 0 ? 0.2 : -0.2);
    zoom = Math.max(0.5, Math.min(8, zoom));
    setCamera(prev => ({ ...prev, zoom }));
  };

  const handleCanvasClick = e => {
    if (didPan.current) {
      didPan.current = false;
      return;
    }
    if (!spriteData || !spriteData.tileSize) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const scaleX = canvasRef.current.width / rect.width;
    const scaleY = canvasRef.current.height / rect.height;
    const x = Math.floor(((e.clientX - rect.left) * scaleX - camera.x) / camera.zoom);
    const y = Math.floor(((e.clientY - rect.top) * scaleY - camera.y) / camera.zoom);

    const { tileSize } = spriteData;
    const gridX = Math.floor(x / tileSize[0]) * tileSize[0];
    const gridY = Math.floor(y / tileSize[1]) * tileSize[1];

    // Update the current frame position
    const newData = { ...spriteData, frames: { ...spriteData.frames } };
    const frameList = [...(newData.frames[selectedDirection] || [])];
    frameList[selectedFrame] = [gridX, gridY];
    newData.frames[selectedDirection] = frameList;
    setSpriteData(newData);
  };

  const updateSpriteProperty = (property, value) => {
    const newData = { ...spriteData };
    newData[property] = value;
    setSpriteData(newData);
  };

  const updateState = (index, key, value) => {
    const states = [...(spriteData.states || [])];
    states[index] = { ...states[index], [key]: value };
    setSpriteData({ ...spriteData, states });
  };

  const updateStateAction = (stateIndex, actionIndex, key, value) => {
    const states = [...(spriteData.states || [])];
    const actions = [...(states[stateIndex]?.actions || [])];
    actions[actionIndex] = { ...actions[actionIndex], [key]: value };
    states[stateIndex] = { ...states[stateIndex], actions };
    setSpriteData({ ...spriteData, states });
  };

  const updateFrameCoordinate = (direction, frameIndex, coordIndex, value) => {
    const newData = { ...spriteData, frames: { ...spriteData.frames } };
    const frameList = [...(newData.frames[direction] || [])];
    const frame = [...(frameList[frameIndex] || [0, 0])];
    frame[coordIndex] = value;
    frameList[frameIndex] = frame;
    newData.frames[direction] = frameList;
    setSpriteData(newData);
  };

  const handleSave = () => {
    if (onSave && spriteData) {
      onSave(spriteData);
    }
  };

  if (!spriteData) {
    return (
      <Container style={{ padding: '1rem' }}>
        <Message type="info" description="Loading sprite data..." />
      </Container>
    );
  }

  return (
    <div style={{ height: '100vh', overflowY: 'auto' }}>
      <div style={{ padding: '0.5rem', display: 'flex', flexDirection: 'column' }}>
        {/* Spritesheet View - Top */}
        <div style={{ marginBottom: '1rem' }}>
          <div
            style={{
              border: '1px solid var(--color-border)',
              padding: '0.5rem',
              background: 'var(--color-bg-primary)',
            }}
          >
            <div
              style={{
                fontWeight: 'bold',
                marginBottom: '0.5rem',
                color: 'var(--color-text-primary)',
              }}
            >
              Spritesheet View
            </div>
            <canvas
              ref={canvasRef}
              width={spriteImage ? undefined : 600}
              height={spriteImage ? undefined : 400}
              style={{
                border: '1px solid var(--color-border)',
                background: 'var(--color-bg-secondary)',
                cursor: dragging ? 'grabbing' : 'crosshair',
                userSelect: 'none',
                touchAction: 'none',
                width: '100%',
                height: 'auto',
                maxHeight: '600px',
                display: 'block',
              }}
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onPointerMove={handlePointerMove}
              onWheel={handleWheel}
              onClick={handleCanvasClick}
            />
            <div
              style={{
                marginTop: '0.5rem',
                fontSize: '0.8em',
                color: 'var(--color-text-secondary)',
                textAlign: 'center',
              }}
            >
              Zoom: {camera.zoom.toFixed(1)}x | Click grid cells to set frame positions
            </div>
          </div>
        </div>

        <section className="sprite-editor-states" aria-labelledby="sprite-states-title">
          <h3 id="sprite-states-title">Interaction states & actions</h3>
          {(spriteData.states || []).length === 0 ? (
            <p>This sprite has no configured interaction states.</p>
          ) : (
            <>
              <SelectPicker
                aria-label="Choose interaction state"
                data={(spriteData.states || []).map((state, index) => ({
                  label: state.name || `State ${index + 1}`,
                  value: index,
                }))}
                value={selectedStateIndex}
                cleanable={false}
                onChange={setSelectedStateIndex}
                block
              />
              {spriteData.states[selectedStateIndex] && (
                <div className="sprite-editor-states__fields">
                  <label>
                    Name
                    <Input
                      value={spriteData.states[selectedStateIndex].name || ''}
                      onChange={value => updateState(selectedStateIndex, 'name', value)}
                    />
                  </label>
                  <label>
                    Next state
                    <Input
                      value={spriteData.states[selectedStateIndex].next || ''}
                      onChange={value => updateState(selectedStateIndex, 'next', value)}
                    />
                  </label>
                  {(spriteData.states[selectedStateIndex].actions || []).map((action, index) => (
                    <div className="sprite-editor-states__action" key={index}>
                      <label>
                        Action type
                        <SelectPicker
                          data={[
                            { label: 'Dialogue', value: 'dialogue' },
                            { label: 'Animation', value: 'animate' },
                            ...(action.type && !['dialogue', 'animate'].includes(action.type)
                              ? [{ label: `${action.type} (custom)`, value: action.type }]
                              : []),
                          ]}
                          value={action.type || ''}
                          onChange={value =>
                            updateStateAction(selectedStateIndex, index, 'type', value)
                          }
                          cleanable={false}
                          block
                        />
                      </label>
                      {Object.entries(action)
                        .filter(([key]) => key !== 'type')
                        .map(([key, value]) => (
                          <label key={key}>
                            {key}
                            <Input
                              value={typeof value === 'string' ? value : JSON.stringify(value)}
                              onChange={next => {
                                let parsed = next;
                                if (typeof value !== 'string') {
                                  try {
                                    parsed = JSON.parse(next);
                                  } catch {
                                    parsed = next;
                                  }
                                }
                                updateStateAction(selectedStateIndex, index, key, parsed);
                              }}
                            />
                          </label>
                        ))}
                      <Button
                        appearance="default"
                        size="sm"
                        onClick={() => {
                          const states = [...spriteData.states];
                          states[selectedStateIndex] = {
                            ...states[selectedStateIndex],
                            actions: states[selectedStateIndex].actions.filter(
                              (_, i) => i !== index
                            ),
                          };
                          setSpriteData({ ...spriteData, states });
                        }}
                      >
                        Remove action
                      </Button>
                    </div>
                  ))}
                  <div className="sprite-editor-states__buttons">
                    <Button
                      appearance="default"
                      size="sm"
                      onClick={() => {
                        const states = [...spriteData.states];
                        states[selectedStateIndex] = {
                          ...states[selectedStateIndex],
                          actions: [
                            ...(states[selectedStateIndex].actions || []),
                            { type: 'dialogue', dialogue: '' },
                          ],
                        };
                        setSpriteData({ ...spriteData, states });
                      }}
                    >
                      Add dialogue action
                    </Button>
                    <Button
                      appearance="default"
                      size="sm"
                      onClick={() => {
                        const states = [...spriteData.states];
                        states[selectedStateIndex] = {
                          ...states[selectedStateIndex],
                          actions: [
                            ...(states[selectedStateIndex].actions || []),
                            { type: 'animate', animate: [] },
                          ],
                        };
                        setSpriteData({ ...spriteData, states });
                      }}
                    >
                      Add animation action
                    </Button>
                    <Button
                      appearance="danger"
                      size="sm"
                      onClick={() => {
                        const states = spriteData.states.filter((_, i) => i !== selectedStateIndex);
                        setSpriteData({ ...spriteData, states });
                        setSelectedStateIndex(Math.max(0, selectedStateIndex - 1));
                      }}
                    >
                      Remove state
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
          <Button
            appearance="default"
            size="sm"
            onClick={() => {
              const states = [
                ...(spriteData.states || []),
                { name: 'new-state', next: '', actions: [] },
              ];
              setSpriteData({ ...spriteData, states });
              setSelectedStateIndex(states.length - 1);
            }}
          >
            Add state
          </Button>
        </section>

        {/* Preview and Controls Row */}
        <div style={{ display: 'flex', gap: '1rem', marginBottom: '1rem' }}>
          {/* Preview */}
          <div style={{ flex: '1' }}>
            <div
              style={{
                border: '1px solid var(--color-border)',
                padding: '0.5rem',
                background: 'var(--color-bg-primary)',
              }}
            >
              <div
                style={{
                  fontWeight: 'bold',
                  marginBottom: '0.5rem',
                  color: 'var(--color-text-primary)',
                }}
              >
                Preview
              </div>
              <canvas
                ref={previewCanvasRef}
                width={128}
                height={128}
                style={{
                  border: '1px solid var(--color-border)',
                  background: 'var(--color-bg-secondary)',
                  width: '100%',
                  height: 'auto',
                  display: 'block',
                }}
              />
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  marginTop: '0.5rem',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                }}
              >
                <Button
                  appearance={isPlaying ? 'primary' : 'default'}
                  onClick={() => setIsPlaying(!isPlaying)}
                  size="sm"
                >
                  {isPlaying ? 'Pause' : 'Play'}
                </Button>
                <Checkbox checked={loop} onChange={setLoop} size="sm">
                  Loop
                </Checkbox>
              </div>
              <div style={{ marginTop: '0.5rem' }}>
                <div
                  style={{
                    fontSize: '0.8em',
                    marginBottom: '0.25rem',
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  Speed: {animationSpeed}ms
                </div>
                <Slider
                  min={50}
                  max={1000}
                  step={50}
                  value={animationSpeed}
                  onChange={setAnimationSpeed}
                  style={{ width: '100%' }}
                />
              </div>
            </div>
          </div>

          {/* Direction & Frame Selection */}
          <div style={{ flex: '1' }}>
            <div
              style={{
                border: '1px solid var(--color-border)',
                padding: '0.5rem',
                background: 'var(--color-bg-primary)',
              }}
            >
              <div
                style={{
                  fontWeight: 'bold',
                  marginBottom: '0.5rem',
                  color: 'var(--color-text-primary)',
                }}
              >
                Direction & Frame
              </div>
              <div style={{ marginBottom: '1rem' }}>
                <div
                  style={{
                    fontSize: '0.8em',
                    marginBottom: '0.25rem',
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  Direction:
                </div>
                <SelectPicker
                  data={DIRECTIONS.map(dir => ({ label: dir, value: dir }))}
                  value={selectedDirection}
                  onChange={setSelectedDirection}
                  size="sm"
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <div
                  style={{
                    fontSize: '0.8em',
                    marginBottom: '0.25rem',
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  Frame:
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                  {spriteData.frames?.[selectedDirection]?.map((frame, index) => (
                    <Button
                      key={index}
                      appearance={selectedFrame === index ? 'primary' : 'default'}
                      onClick={() => setSelectedFrame(index)}
                      size="sm"
                    >
                      {index + 1}
                    </Button>
                  ))}
                  <Button
                    appearance="default"
                    size="sm"
                    onClick={() => {
                      const newData = { ...spriteData, frames: { ...spriteData.frames } };
                      const frameList = [...(newData.frames[selectedDirection] || []), [0, 0]];
                      newData.frames[selectedDirection] = frameList;
                      setSpriteData(newData);
                      setSelectedFrame(frameList.length - 1);
                    }}
                  >
                    + Add Frame
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <section className="sprite-editor-states" aria-labelledby="sprite-animation-title">
          <h3 id="sprite-animation-title">Named animations</h3>
          <SelectPicker
            aria-label="Choose named animation"
            data={[
              { value: '', label: 'Use directional frames' },
              ...Object.keys(spriteData.animations || {}).map(name => ({
                value: name,
                label: name,
              })),
            ]}
            value={selectedAnimation}
            cleanable={false}
            onChange={value => {
              setSelectedAnimation(value);
              setSelectedFrame(0);
            }}
            block
          />
          {selectedAnimation && spriteData.animations?.[selectedAnimation] && (
            <div className="sprite-editor-states__fields">
              <label>
                Frame indices
                <Input
                  value={(spriteData.animations[selectedAnimation].frames || []).join(', ')}
                  onChange={value => {
                    const frames = value
                      .split(',')
                      .map(item => Number(item.trim()))
                      .filter(Number.isInteger);
                    setSpriteData({
                      ...spriteData,
                      animations: {
                        ...spriteData.animations,
                        [selectedAnimation]: {
                          ...spriteData.animations[selectedAnimation],
                          frames,
                        },
                      },
                    });
                    setSelectedFrame(0);
                  }}
                />
              </label>
              <label>
                Speed (frames per second)
                <InputNumber
                  min={0}
                  step={1}
                  value={spriteData.animations[selectedAnimation].speed || 5}
                  onChange={speed =>
                    setSpriteData({
                      ...spriteData,
                      animations: {
                        ...spriteData.animations,
                        [selectedAnimation]: { ...spriteData.animations[selectedAnimation], speed },
                      },
                    })
                  }
                />
              </label>
              <Checkbox
                checked={spriteData.animations[selectedAnimation].loop !== false}
                onChange={loop =>
                  setSpriteData({
                    ...spriteData,
                    animations: {
                      ...spriteData.animations,
                      [selectedAnimation]: { ...spriteData.animations[selectedAnimation], loop },
                    },
                  })
                }
                size="sm"
              >
                Loop animation
              </Checkbox>
              <Button
                appearance="default"
                size="sm"
                onClick={() => {
                  const animations = { ...spriteData.animations };
                  delete animations[selectedAnimation];
                  setSpriteData({ ...spriteData, animations });
                  setSelectedAnimation('');
                  setSelectedFrame(0);
                }}
              >
                Remove animation
              </Button>
            </div>
          )}
          <Button
            appearance="default"
            size="sm"
            onClick={() => {
              const name = `animation-${Object.keys(spriteData.animations || {}).length + 1}`;
              const animations = {
                ...(spriteData.animations || {}),
                [name]: {
                  frames: (spriteData.frames?.[selectedDirection] || []).map((_, index) => index),
                  speed: 5,
                  loop: true,
                },
              };
              setSpriteData({ ...spriteData, animations });
              setSelectedAnimation(name);
              setSelectedFrame(0);
            }}
          >
            Add animation
          </Button>
        </section>

        {/* Frame Coordinates */}
        <div style={{ marginBottom: '1rem' }}>
          <div
            style={{
              border: '1px solid var(--color-border)',
              padding: '0.5rem',
              background: 'var(--color-bg-primary)',
            }}
          >
            <div
              style={{
                fontWeight: 'bold',
                marginBottom: '0.5rem',
                color: 'var(--color-text-primary)',
              }}
            >
              Frame Coordinates
            </div>
            {spriteData.frames?.[selectedDirection]?.[selectedFrame] ? (
              <>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <div style={{ flex: '1' }}>
                    <div
                      style={{
                        fontSize: '0.8em',
                        marginBottom: '0.25rem',
                        color: 'var(--color-text-secondary)',
                      }}
                    >
                      X:
                    </div>
                    <InputNumber
                      min={0}
                      max={(spriteData.sheetSize?.[0] || 0) - (spriteData.tileSize?.[0] || 0)}
                      value={spriteData.frames[selectedDirection][selectedFrame][0]}
                      onChange={value =>
                        updateFrameCoordinate(selectedDirection, selectedFrame, 0, value)
                      }
                      style={{ width: '100%' }}
                    />
                  </div>
                  <div style={{ flex: '1' }}>
                    <div
                      style={{
                        fontSize: '0.8em',
                        marginBottom: '0.25rem',
                        color: 'var(--color-text-secondary)',
                      }}
                    >
                      Y:
                    </div>
                    <InputNumber
                      min={0}
                      max={(spriteData.sheetSize?.[1] || 0) - (spriteData.tileSize?.[1] || 0)}
                      value={spriteData.frames[selectedDirection][selectedFrame][1]}
                      onChange={value =>
                        updateFrameCoordinate(selectedDirection, selectedFrame, 1, value)
                      }
                      style={{ width: '100%' }}
                    />
                  </div>
                </div>
                <Button
                  appearance="default"
                  size="sm"
                  onClick={() => {
                    const frames = { ...spriteData.frames };
                    frames[selectedDirection] = frames[selectedDirection].filter(
                      (_, index) => index !== selectedFrame
                    );
                    setSpriteData({ ...spriteData, frames });
                    setSelectedFrame(Math.max(0, selectedFrame - 1));
                  }}
                >
                  Remove frame
                </Button>
              </>
            ) : (
              <div style={{ color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>
                Select a frame to edit coordinates
              </div>
            )}
          </div>
        </div>

        <section className="sprite-editor-states" aria-labelledby="sprite-offset-title">
          <h3 id="sprite-offset-title">Draw & interaction offsets</h3>
          <div className="sprite-editor-states__fields">
            {['X', 'Y', 'Z'].map((axis, index) => (
              <label key={axis}>
                {selectedDirection} draw offset {axis}
                <InputNumber
                  step={0.05}
                  value={spriteData.drawOffset?.[selectedDirection]?.[index] || 0}
                  onChange={value => {
                    const offsets = { ...(spriteData.drawOffset || {}) };
                    const current = [...(offsets[selectedDirection] || [0, 0, 0])];
                    current[index] = value;
                    offsets[selectedDirection] = current;
                    setSpriteData({ ...spriteData, drawOffset: offsets });
                  }}
                />
              </label>
            ))}
            {['X', 'Y', 'Z'].map((axis, index) => (
              <label key={`hotspot-${axis}`}>
                Hotspot offset {axis}
                <InputNumber
                  step={0.05}
                  value={spriteData.hotspotOffset?.[index] || 0}
                  onChange={value => {
                    const offset = [...(spriteData.hotspotOffset || [0, 0, 0])];
                    offset[index] = value;
                    setSpriteData({ ...spriteData, hotspotOffset: offset });
                  }}
                />
              </label>
            ))}
          </div>
        </section>

        {/* Sprite Properties */}
        <div style={{ marginBottom: '1rem' }}>
          <div
            style={{
              border: '1px solid var(--color-border)',
              padding: '0.5rem',
              background: 'var(--color-bg-primary)',
            }}
          >
            <div
              style={{
                fontWeight: 'bold',
                marginBottom: '0.5rem',
                color: 'var(--color-text-primary)',
              }}
            >
              Sprite Properties
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                gap: '0.5rem',
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: '0.8em',
                    marginBottom: '0.25rem',
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  Type:
                </div>
                <Input
                  value={spriteData.type || ''}
                  onChange={value => updateSpriteProperty('type', value)}
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <div
                  style={{
                    fontSize: '0.8em',
                    marginBottom: '0.25rem',
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  Source:
                </div>
                <Input
                  value={spriteData.src || ''}
                  onChange={value => updateSpriteProperty('src', value)}
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <div
                  style={{
                    fontSize: '0.8em',
                    marginBottom: '0.25rem',
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  Sheet W:
                </div>
                <InputNumber
                  value={spriteData.sheetSize?.[0] || 0}
                  onChange={value =>
                    updateSpriteProperty('sheetSize', [value, spriteData.sheetSize?.[1] || 0])
                  }
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <div
                  style={{
                    fontSize: '0.8em',
                    marginBottom: '0.25rem',
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  Sheet H:
                </div>
                <InputNumber
                  value={spriteData.sheetSize?.[1] || 0}
                  onChange={value =>
                    updateSpriteProperty('sheetSize', [spriteData.sheetSize?.[0] || 0, value])
                  }
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <div
                  style={{
                    fontSize: '0.8em',
                    marginBottom: '0.25rem',
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  Tile W:
                </div>
                <InputNumber
                  value={spriteData.tileSize?.[0] || 0}
                  onChange={value =>
                    updateSpriteProperty('tileSize', [value, spriteData.tileSize?.[1] || 0])
                  }
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <div
                  style={{
                    fontSize: '0.8em',
                    marginBottom: '0.25rem',
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  Tile H:
                </div>
                <InputNumber
                  value={spriteData.tileSize?.[1] || 0}
                  onChange={value =>
                    updateSpriteProperty('tileSize', [spriteData.tileSize?.[0] || 0, value])
                  }
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <div
                  style={{
                    fontSize: '0.8em',
                    marginBottom: '0.25rem',
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  State:
                </div>
                <Input
                  value={spriteData.state || ''}
                  onChange={value => updateSpriteProperty('state', value)}
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <div
                  style={{
                    fontSize: '0.8em',
                    marginBottom: '0.25rem',
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  Gender:
                </div>
                <Input
                  value={spriteData.gender || ''}
                  onChange={value => updateSpriteProperty('gender', value)}
                  style={{ width: '100%' }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Save Button */}
        <div style={{ marginBottom: '1rem' }}>
          <Button appearance="primary" onClick={handleSave} block>
            Save Changes
          </Button>
        </div>

        {error && (
          <div style={{ marginBottom: '1rem' }}>
            <div
              style={{
                border: '1px solid var(--color-error)',
                padding: '0.5rem',
                background: 'var(--color-error-quiet)',
                color: 'var(--color-error)',
              }}
            >
              {error}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default SpriteEditor;
