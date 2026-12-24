/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import CutsceneFrustumSvg from './CutsceneFrustumSvg.jsx';

export default function CutsceneStageSvgLayer({
  showFrustum,
  projectedFrustum,
  actorPaths,
  cameraRail,
  draftPoints,
  toolMode,
  pathEase,
  buildSplineSvgPoints,
  projectPoint,
}) {
  return (
    <svg
      className="cutscene-director__svg"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {showFrustum && <CutsceneFrustumSvg projectedFrustum={projectedFrustum} />}

      {Object.entries(actorPaths || {}).map(([actorId, info]) => {
        const pts = buildSplineSvgPoints(info?.waypoints, info?.ease);
        if (!pts) return null;
        return (
          <g key={`path-${actorId}`}>
            <polyline points={pts} className="cutscene-director__path-line" />
            {(info?.waypoints || []).map((wp, idx) => {
              const p = projectPoint(wp.x, wp.y, wp.z ?? 0);
              return (
                <circle
                  key={`wp-${actorId}-${idx}`}
                  cx={p.x}
                  cy={p.y}
                  r="1.05"
                  className="cutscene-director__path-node"
                />
              );
            })}
          </g>
        );
      })}

      {cameraRail?.waypoints?.length >= 2 && (
        <g>
          <polyline
            points={buildSplineSvgPoints(cameraRail.waypoints, 'smoothstep')}
            className="cutscene-director__rail-line"
          />
          {cameraRail.waypoints.map((wp, idx) => {
            const p = projectPoint(wp.x, wp.y, wp.z ?? 0);
            return (
              <rect
                key={`cam-${idx}`}
                x={p.x - 1}
                y={p.y - 1}
                width="2"
                height="2"
                className="cutscene-director__rail-node"
              />
            );
          })}
        </g>
      )}

      {draftPoints.length >= 2 && (
        <polyline
          points={buildSplineSvgPoints(draftPoints, toolMode === 'path' ? pathEase : 'smoothstep')}
          className={
            toolMode === 'rail'
              ? 'cutscene-director__draft-line--rail'
              : 'cutscene-director__draft-line--path'
          }
        />
      )}
      {draftPoints.map((pt, idx) => {
        const p = projectPoint(pt.x, pt.y, pt.z ?? 0);
        return (
          <circle
            key={`draft-${idx}`}
            cx={p.x}
            cy={p.y}
            r="1.35"
            className={
              toolMode === 'rail'
                ? 'cutscene-director__draft-node--rail'
                : 'cutscene-director__draft-node--path'
            }
          />
        );
      })}
    </svg>
  );
}
