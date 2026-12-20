/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Modal } from '@pixospritz/ui';
import { buildEmbedSnippet } from '../manifestUrl.js';

const ASPECT_OPTIONS = [
  { id: '16:9', label: '16:9 Landscape', width: 1280, height: 720 },
  { id: '9:16', label: '9:16 Vertical Short', width: 720, height: 1280 },
  { id: '1:1', label: '1:1 Square', width: 1080, height: 1080 },
];

const MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

function pickClipMime() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  return MIME_CANDIDATES.find(m => MediaRecorder.isTypeSupported(m)) || '';
}

function drawCroppedFrame(srcCanvas, targetCanvas) {
  const ctx = targetCanvas.getContext('2d');
  if (!ctx || !srcCanvas) return;
  const sw = Math.max(1, srcCanvas.width || 1);
  const sh = Math.max(1, srcCanvas.height || 1);
  const scale = Math.max(targetCanvas.width / sw, targetCanvas.height / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.fillStyle = '#0c101c';
  ctx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);
  ctx.drawImage(
    srcCanvas,
    0,
    0,
    sw,
    sh,
    (targetCanvas.width - dw) / 2,
    (targetCanvas.height - dh) / 2,
    dw,
    dh
  );
}

function formatTimer(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `00:${String(s).padStart(2, '0')}`;
}

/**
 * Non-blocking 2.5HD Clip Capture, Embed & Remix loop for Console PlayingView.
 *
 * When recording starts, the modal automatically dismisses and hands focus back
 * to the game canvas while a compact floating REC HUD pill tracks elapsed time
 * (`● REC 00:05 · Stop & Review`). Stopping recording automatically re-opens
 * the modal with an inline clip preview, download, embed snippet, and Studio remix.
 */
export default function ClipShareModal({
  open,
  title,
  pxzUrl,
  manifestUrl,
  remixUrl,
  engineRef,
  onClose,
  onRecordingStart,
  onRecordingComplete,
}) {
  const [aspect, setAspect] = useState('16:9');
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [clipUrl, setClipUrl] = useState(null);
  const [clipExt, setClipExt] = useState('webm');
  const [statusNote, setStatusNote] = useState('');
  const [copiedKind, setCopiedKind] = useState(null);

  const recorderRef = useRef(null);
  const rafRef = useRef(null);
  const timerRef = useRef(null);
  const chunksRef = useRef([]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (timerRef.current) clearInterval(timerRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore teardown errors
        }
      }
      if (clipUrl) URL.revokeObjectURL(clipUrl);
    };
  }, [clipUrl]);

  const stopRecording = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
  }, []);

  // Render non-blocking floating REC pill while actively capturing gameplay
  if (recording) {
    return (
      <div className="clip-rec-hud" role="status" aria-live="polite">
        <span className="clip-rec-hud__dot" aria-hidden="true" />
        <span className="clip-rec-hud__time">
          REC {formatTimer(elapsedSec)} / 00:30 · {aspect}
        </span>
        <Button
          variant="danger"
          size="small"
          className="launcher-button compact"
          onClick={stopRecording}
        >
          Stop &amp; Review
        </Button>
      </div>
    );
  }

  if (!open) return null;

  const safeTitle = title || 'PixoSpritz 2.5HD';
  const slug =
    safeTitle
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'pixospritz-clip';
  const embedSnippet =
    pxzUrl || manifestUrl
      ? buildEmbedSnippet({ title: safeTitle, pxz: pxzUrl, manifest: manifestUrl })
      : '';

  const getSourceCanvas = () => {
    const engineCanvas = engineRef?.current?.canvas;
    if (engineCanvas) return engineCanvas;
    if (typeof document !== 'undefined') {
      return document.querySelector('.screen-container canvas');
    }
    return null;
  };

  const handleCopy = async (text, kind) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKind(kind);
      setTimeout(() => setCopiedKind(prev => (prev === kind ? null : prev)), 1800);
    } catch {
      setStatusNote('Clipboard unavailable in this browser context.');
    }
  };

  const handleSnapshot = () => {
    const src = getSourceCanvas();
    if (!src) {
      setStatusNote('No active 2.5HD viewport canvas found.');
      return;
    }
    const spec = ASPECT_OPTIONS.find(a => a.id === aspect) || ASPECT_OPTIONS[0];
    const out = document.createElement('canvas');
    out.width = spec.width;
    out.height = spec.height;
    drawCroppedFrame(src, out);
    const dataUrl = out.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${slug}-${aspect.replace(':', 'x')}.png`;
    a.click();
    setStatusNote(`Saved ${spec.label} 2.5HD PNG snapshot.`);
  };

  const startRecording = () => {
    const src = getSourceCanvas();
    if (!src || typeof MediaRecorder === 'undefined') {
      setStatusNote('Video recording is unavailable here — use Snapshot PNG instead.');
      return;
    }
    const spec = ASPECT_OPTIONS.find(a => a.id === aspect) || ASPECT_OPTIONS[0];
    const canCaptureSrc = typeof src.captureStream === 'function';

    if (clipUrl) {
      URL.revokeObjectURL(clipUrl);
      setClipUrl(null);
    }
    chunksRef.current = [];
    const mimeType = pickClipMime();
    setClipExt(mimeType.includes('mp4') ? 'mp4' : 'webm');

    // Capture directly from the live WebGL canvas stream so preserveDrawingBuffer=false
    // never yields blank frames; when a cropped aspect is requested, pump via stage canvas.
    let stream = null;
    if (aspect === '16:9' && canCaptureSrc) {
      stream = src.captureStream(30);
    } else {
      const stage = document.createElement('canvas');
      stage.width = spec.width;
      stage.height = spec.height;
      if (typeof stage.captureStream !== 'function') {
        if (canCaptureSrc) {
          stream = src.captureStream(30);
        } else {
          setStatusNote('Canvas captureStream() is unsupported in this browser.');
          return;
        }
      } else {
        const pump = () => {
          drawCroppedFrame(src, stage);
          rafRef.current = requestAnimationFrame(pump);
        };
        pump();
        stream = stage.captureStream(30);
      }
    }

    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    recorder.ondataavailable = e => {
      if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: mimeType || 'video/webm' });
      const nextUrl = URL.createObjectURL(blob);
      setClipUrl(nextUrl);
      setStatusNote(`2.5HD clip ready (${spec.label}).`);
      onRecordingComplete?.();
    };

    recorder.start(250);
    recorderRef.current = recorder;
    setElapsedSec(0);
    setRecording(true);
    setStatusNote(`Recording ${spec.label} 2.5HD clip…`);
    // Hand control immediately back to the live game while the floating REC pill runs
    onRecordingStart?.();
    timerRef.current = setInterval(() => {
      setElapsedSec(s => {
        if (s >= 29) {
          stopRecording();
          return 30;
        }
        return s + 1;
      });
    }, 1000);
  };

  return (
    <Modal title={`Share & Remix “${safeTitle}”`} onClose={onClose} modalClassName="hub-modal">
      <div className="clip-share-section">
        <strong className="clip-share-heading">1. Capture 2.5HD Clip or Snapshot</strong>
        <p className="hub-modal-copy">
          Recording minimizes this dialog so you can play freely; click{' '}
          <strong>Stop &amp; Review</strong> when finished.
        </p>
        <div className="hub-genre-pills" role="group" aria-label="Clip aspect ratio">
          {ASPECT_OPTIONS.map(opt => (
            <button
              key={opt.id}
              type="button"
              className={`hub-pill${aspect === opt.id ? ' is-active' : ''}`}
              onClick={() => setAspect(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div className="clip-share-actions">
          <Button
            variant="primary"
            size="small"
            className="launcher-button compact"
            onClick={startRecording}
          >
            {clipUrl ? 'Record New Clip' : 'Record 2.5HD Clip'}
          </Button>
          <Button
            variant="secondary"
            size="small"
            className="launcher-button secondary compact"
            onClick={handleSnapshot}
          >
            Snapshot PNG
          </Button>
          {clipUrl && (
            <a
              className="launcher-button compact"
              href={clipUrl}
              download={`${slug}-${aspect.replace(':', 'x')}.${clipExt}`}
            >
              Download .{clipExt}
            </a>
          )}
        </div>
        {clipUrl && (
          <video
            className="clip-share-preview-video"
            src={clipUrl}
            controls
            autoPlay
            loop
            muted
            playsInline
          />
        )}
        {statusNote && (
          <p className="hub-modal-copy" role="status" aria-live="polite">
            {statusNote}
          </p>
        )}
      </div>

      {embedSnippet && (
        <div className="clip-share-section">
          <strong className="clip-share-heading">2. Embed Playable Widget</strong>
          <pre className="hub-embed-code">{embedSnippet}</pre>
          <div className="clip-share-actions">
            <Button
              variant="secondary"
              size="small"
              className="launcher-button secondary compact"
              onClick={() => handleCopy(embedSnippet, 'iframe')}
            >
              {copiedKind === 'iframe' ? 'Copied!' : 'Copy <iframe>'}
            </Button>
            <Button
              variant="secondary"
              size="small"
              className="launcher-button secondary compact"
              onClick={() => handleCopy(window.location.href, 'link')}
            >
              {copiedKind === 'link' ? 'Copied!' : 'Copy Playable Link'}
            </Button>
          </div>
        </div>
      )}

      {remixUrl && (
        <div className="clip-share-section">
          <strong className="clip-share-heading">3. Remix in PixoSpritz Studio</strong>
          <p className="hub-modal-copy">
            Open this cartridge in Studio to inspect its 2.5HD scenes, edit scripts, or publish a
            remix.
          </p>
          <div className="clip-share-actions">
            {typeof window !== 'undefined' && window.pixosDesktop?.openStudioWindow ? (
              <Button
                variant="primary"
                size="small"
                className="launcher-button compact"
                onClick={() => {
                  window.pixosDesktop.openStudioWindow({
                    pxz: pxzUrl || undefined,
                    manifestUrl: manifestUrl || undefined,
                  });
                  onClose();
                }}
              >
                Open in Studio ↗
              </Button>
            ) : (
              <a
                className="launcher-button compact"
                href={remixUrl}
                target="_blank"
                rel="noreferrer"
                onClick={onClose}
              >
                Remix in Studio ↗
              </a>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
