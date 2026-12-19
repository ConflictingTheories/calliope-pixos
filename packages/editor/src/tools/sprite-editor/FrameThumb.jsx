import { useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import { paintChecker } from './spritePreviewUtils.js';

/**
 * A tiny cropped thumbnail of a frame for the frame strip.
 * @param {{ image: Record<string, any>, frame: any, tile: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function FrameThumb({ image, frame, tile }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const size = 40;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, size, size);
    paintChecker(ctx, size, size, 6);
    if (!image || !frame || !tile) return;
    const [tw, th] = tile;
    const rawX = Array.isArray(frame) ? frame[0] : frame?.x;
    const rawY = Array.isArray(frame) ? frame[1] : frame?.y;
    if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return;
    const fit = Math.min(size / tw, size / th);
    const dw = tw * fit;
    const dh = th * fit;
    const srcX = Math.max(0, Math.min(image.naturalWidth - 1, Math.floor(rawX)));
    const srcY = Math.max(0, Math.min(image.naturalHeight - 1, Math.floor(rawY)));
    const srcW = Math.max(1, Math.min(tw, image.naturalWidth - srcX));
    const srcH = Math.max(1, Math.min(th, image.naturalHeight - srcY));
    ctx.drawImage(image, srcX, srcY, srcW, srcH, (size - dw) / 2, (size - dh) / 2, dw, dh);
  }, [image, frame, tile]);
  return <canvas ref={ref} width={40} height={40} aria-hidden="true" />;
}

FrameThumb.propTypes = {
  image: PropTypes.shape({
    naturalWidth: PropTypes.number,
    naturalHeight: PropTypes.number,
  }),
  frame: PropTypes.oneOfType([
    PropTypes.arrayOf(PropTypes.number),
    PropTypes.shape({
      x: PropTypes.number,
      y: PropTypes.number,
    }),
  ]),
  tile: PropTypes.oneOfType([PropTypes.number, PropTypes.arrayOf(PropTypes.number)]),
};
