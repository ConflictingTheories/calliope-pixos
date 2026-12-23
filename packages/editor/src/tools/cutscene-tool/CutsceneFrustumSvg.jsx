/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

export function isFinitePoint(pt) {
  return Boolean(pt && Number.isFinite(pt.x) && Number.isFinite(pt.y));
}

export function pointsToSvgString(pts) {
  return pts
    .filter(isFinitePoint)
    .map(p => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
    .join(' ');
}

/**
 * 3D Cutscene Camera Rig & Frustum Pyramid SVG group (visible in Diorama View).
 */
export default function CutsceneFrustumSvg({ projectedFrustum }) {
  if (!projectedFrustum) return null;
  const { eye, target, nearCorners, farCorners, groundFootprint, upTip } = projectedFrustum;
  const validFar = farCorners.filter(isFinitePoint);
  const validNear = nearCorners.filter(isFinitePoint);
  const validGround = (groundFootprint || []).filter(isFinitePoint);
  const topMid =
    isFinitePoint(farCorners[0]) && isFinitePoint(farCorners[1])
      ? {
          x: (farCorners[0].x + farCorners[1].x) * 0.5,
          y: (farCorners[0].y + farCorners[1].y) * 0.5,
        }
      : null;

  return (
    <g data-camera-frustum="true" className="cutscene-director__frustum-group">
      {/* Ground footprint polygon showing visible terrain area */}
      {validGround.length === 4 && (
        <polygon
          points={pointsToSvgString(validGround)}
          className="cutscene-director__frustum-ground"
        />
      )}

      {/* Translucent frustum side faces */}
      {validFar.length === 4 &&
        [
          [eye, farCorners[0], farCorners[1]],
          [eye, farCorners[1], farCorners[2]],
          [eye, farCorners[2], farCorners[3]],
          [eye, farCorners[3], farCorners[0]],
        ].map((tri, idx) => (
          <polygon
            key={`fface-${idx}`}
            points={pointsToSvgString(tri)}
            className="cutscene-director__frustum-face"
          />
        ))}

      {/* 4 Frustum edge rays from camera eye to far view plane */}
      {validFar.map((corner, idx) => (
        <line
          key={`fray-${idx}`}
          x1={eye.x}
          y1={eye.y}
          x2={corner.x}
          y2={corner.y}
          className="cutscene-director__frustum-ray"
        />
      ))}

      {/* Near plane lens quad */}
      {validNear.length === 4 && (
        <polygon
          points={pointsToSvgString(validNear)}
          className="cutscene-director__frustum-near"
        />
      )}

      {/* Far view-frame rectangle (exact game camera frame) */}
      {validFar.length === 4 && (
        <polygon
          points={pointsToSvgString(validFar)}
          className="cutscene-director__frustum-frame"
        />
      )}

      {/* Camera UP orientation chevron */}
      {topMid && isFinitePoint(upTip) && (
        <polygon
          points={pointsToSvgString([
            {
              x: topMid.x + (farCorners[0].x - topMid.x) * 0.25,
              y: topMid.y + (farCorners[0].y - topMid.y) * 0.25,
            },
            upTip,
            {
              x: topMid.x + (farCorners[1].x - topMid.x) * 0.25,
              y: topMid.y + (farCorners[1].y - topMid.y) * 0.25,
            },
          ])}
          className="cutscene-director__frustum-up"
        />
      )}

      {/* Sightline from camera eye to look-at target */}
      {isFinitePoint(target) && (
        <line
          x1={eye.x}
          y1={eye.y}
          x2={target.x}
          y2={target.y}
          className="cutscene-director__frustum-sightline"
        />
      )}

      {/* Camera eye node */}
      <circle cx={eye.x} cy={eye.y} r="1.35" className="cutscene-director__frustum-eye" />
    </g>
  );
}
