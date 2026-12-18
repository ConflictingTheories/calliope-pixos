/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – Image Preview
 * This component renders an image using a provided data URI.
 * It receives the encoded image via the `content` prop.
 * If no content is provided the component renders a placeholder.
 * Features:
 * - Zoom controls (mouse wheel or buttons)
 * - Image dimensions display
 * - Format detection
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import PropTypes from 'prop-types';
import { Panel, ButtonToolbar, IconButton, ButtonGroup } from '@pixospritz/ui';
import './image-preview.css';

/**
 * ImagePreview - Displays an image with zoom and info features.
 * @param {{ content: string }} props
 * @param {string} props.content - Data URI or URL of the image to display
 * @returns {JSX.Element}
 */
function ImagePreview({ content }) {
  const [zoom, setZoom] = useState(1);
  const [imageInfo, setImageInfo] = useState({ width: 0, height: 0, format: '' });
  const imgRef = useRef(null);
  const containerRef = useRef(null);

  // Reset zoom when content changes
  useEffect(() => {
    setZoom(1);
  }, [content]);

  // Get image info when loaded
  const handleImageLoad = useCallback(
    e => {
      const img = e.target;
      let format = 'Unknown';

      // Detect format from data URI or extension
      if (content) {
        if (content.startsWith('data:image/png')) format = 'PNG';
        else if (content.startsWith('data:image/jpeg')) format = 'JPEG';
        else if (content.startsWith('data:image/gif')) format = 'GIF';
        else if (content.startsWith('data:image/webp')) format = 'WebP';
        else if (content.startsWith('data:image/svg')) format = 'SVG';
        else if (content.includes('.png')) format = 'PNG';
        else if (content.includes('.jpg') || content.includes('.jpeg')) format = 'JPEG';
      }

      setImageInfo({
        width: img.naturalWidth,
        height: img.naturalHeight,
        format: format,
      });
    },
    [content]
  );

  // Handle mouse wheel zoom (only when Shift is held)
  const handleWheel = useCallback(e => {
    // Only zoom when Shift key is pressed, otherwise allow normal scroll
    if (!e.shiftKey) {
      return;
    }
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.1 : 0.1;
    setZoom(prevZoom => Math.max(0.1, Math.min(5, prevZoom + delta)));
  }, []);

  // Zoom controls
  const zoomIn = () => setZoom(z => Math.min(5, z + 0.25));
  const zoomOut = () => setZoom(z => Math.max(0.1, z - 0.25));
  const zoomReset = () => setZoom(1);

  // Shell command integration: the tool container registers
  // zoom commands that drive the view through these events.
  useEffect(() => {
    const onZoom = e => {
      if (e.detail === 'in') zoomIn();
      else if (e.detail === 'out') zoomOut();
      else if (e.detail === 'reset') zoomReset();
    };
    document.addEventListener('px:image-zoom', onZoom);
    return () => document.removeEventListener('px:image-zoom', onZoom);
  }, []);
  const zoomFit = () => {
    if (containerRef.current && imageInfo.width > 0) {
      const containerWidth = containerRef.current.clientWidth - 40;
      const fitZoom = containerWidth / imageInfo.width;
      setZoom(Math.min(1, fitZoom));
    }
  };

  if (!content) {
    return <div className="ps-image-preview__empty">No image to preview.</div>;
  }

  return (
    <div className="editor-tool-container ps-image-preview">
      <Panel bordered className="ps-image-preview__panel">
        {/* Toolbar */}
        <div className="ps-image-preview__toolbar">
          <div className="ps-image-preview__meta">
            {imageInfo.width > 0 && (
              <>
                <span>
                  {imageInfo.width} × {imageInfo.height}px
                </span>
                <span>{imageInfo.format}</span>
                <span>{Math.round(zoom * 100)}%</span>
              </>
            )}
          </div>
          <div className="ps-image-preview__controls">
            <span className="ps-image-preview__hint">Shift+Scroll to zoom</span>
            <ButtonToolbar>
              <ButtonGroup size="xs">
                <IconButton
                  icon={<span>−</span>}
                  onClick={zoomOut}
                  disabled={zoom <= 0.1}
                  title="Zoom Out"
                />
                <IconButton icon={<span>⟲</span>} onClick={zoomReset} title="Reset Zoom" />
                <IconButton
                  icon={<span>+</span>}
                  onClick={zoomIn}
                  disabled={zoom >= 5}
                  title="Zoom In"
                />
                <IconButton icon={<span>◻</span>} onClick={zoomFit} title="Fit to Width" />
              </ButtonGroup>
            </ButtonToolbar>
          </div>
        </div>

        {/* Image Container */}
        <div ref={containerRef} className="ps-image-preview__viewport" onWheel={handleWheel}>
          <img
            ref={imgRef}
            src={content}
            alt="Preview"
            onLoad={handleImageLoad}
            className={`ps-image-preview__img${zoom > 1 ? ' is-pixelated' : ''}`}
            style={{ transform: `scale(${zoom})` }}
          />
        </div>
      </Panel>
    </div>
  );
}

ImagePreview.propTypes = {
  content: PropTypes.string,
};

export default ImagePreview;
