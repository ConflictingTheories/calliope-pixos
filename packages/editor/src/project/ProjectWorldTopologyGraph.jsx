/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Interactive SVG World Portal Graph for `ProjectOverview`.
 * Visualizes entry zones, 2-way/1-way/broken portal edges, and unreachable zones.
 *
 * @param {{
 *   mapsData: Array<Record<string, any>>,
 *   initialZones: Array<string>,
 *   onOpenMap?: Function,
 *   onInspectPortal?: Function,
 * }} props
 * @returns {JSX.Element | null}
 */
export default function ProjectWorldTopologyGraph({
  mapsData,
  initialZones,
  onOpenMap,
  onInspectPortal,
}) {
  if (!mapsData || mapsData.length === 0) return null;

  const incomingCount = new Map(mapsData.map(m => [m.id, 0]));
  mapsData.forEach(m => {
    (m.portals || []).forEach(p => {
      if (p.targetMap && incomingCount.has(p.targetMap) && p.targetMap !== m.id) {
        incomingCount.set(p.targetMap, (incomingCount.get(p.targetMap) || 0) + 1);
      }
    });
  });
  const orphanIds = new Set(
    mapsData
      .filter(m => !initialZones.includes(m.id) && (incomingCount.get(m.id) || 0) === 0)
      .map(m => m.id)
  );

  const count = mapsData.length;
  const nodeW = 148;
  const nodeH = 48;
  const gapX = 72;
  const gapY = 64;
  const padX = 24;
  const padY = 28;
  const cols = Math.max(1, Math.min(4, count));
  const rows = Math.ceil(count / cols);
  const svgW = Math.max(460, padX * 2 + cols * nodeW + (cols - 1) * gapX);
  const svgH = padY * 2 + rows * nodeH + Math.max(0, rows - 1) * gapY;
  const positions = new Map();
  mapsData.forEach((m, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = padX + col * (nodeW + gapX);
    const y = padY + row * (nodeH + gapY);
    positions.set(m.id, { x, y, cx: x + nodeW / 2, cy: y + nodeH / 2 });
  });

  const directedLinks = new Set();
  mapsData.forEach(m => {
    (m.portals || []).forEach(p => {
      if (p.targetMap) directedLinks.add(`${m.id}->${p.targetMap}`);
    });
  });

  const pairCounts = new Map();
  const edges = [];
  let oneWayCount = 0;
  let brokenEdgeCount = 0;
  mapsData.forEach(m => {
    (m.portals || []).forEach((p, idx) => {
      const from = positions.get(m.id);
      const to = p.targetMap ? positions.get(p.targetMap) : null;
      const transition = p.transitionEffect || p.transition?.effect || 'fade';
      if (from && to && m.id !== p.targetMap) {
        const pairKey = [m.id, p.targetMap].sort().join('::');
        const seen = pairCounts.get(pairKey) || 0;
        pairCounts.set(pairKey, seen + 1);
        const oneWay = !directedLinks.has(`${p.targetMap}->${m.id}`);
        if (oneWay) oneWayCount += 1;
        edges.push({
          key: `${m.id}-${p.id}-${idx}`,
          sourceMapId: m.id,
          sourceMapPath: m.path,
          portalId: p.id,
          from,
          to,
          dangling: false,
          oneWay,
          transition,
          label: `${p.id || p.targetMap} (${transition}${oneWay ? ' · 1-way' : ''})`,
          curveSign: seen % 2 === 0 ? 1 : -1,
          curveOffset: 22 + Math.floor(seen / 2) * 14,
        });
      } else if (from && p.targetMap && !to) {
        brokenEdgeCount += 1;
        edges.push({
          key: `${m.id}-${p.id}-${idx}`,
          sourceMapId: m.id,
          sourceMapPath: m.path,
          portalId: p.id,
          from,
          to: { cx: from.cx + 52, cy: from.cy + 38 },
          dangling: true,
          oneWay: false,
          transition,
          label: `${p.id}: ${p.targetMap}? (broken)`,
          curveSign: 1,
          curveOffset: 10,
        });
      }
    });
  });

  return (
    <div className="project-overview__topology">
      <div className="project-overview__topology-head">
        <span className="project-overview__topology-title">
          World Portal Graph — click any map to open it, or click an edge to inspect its portal
        </span>
        <div className="project-overview__topology-legend">
          <span>★ Entry</span>
          <span>→ 2-way</span>
          {oneWayCount > 0 && (
            <span className="project-overview__status--warn">⇢ {oneWayCount} 1-way</span>
          )}
          {brokenEdgeCount > 0 && (
            <span className="project-overview__status--error">✕ {brokenEdgeCount} broken</span>
          )}
          {orphanIds.size > 0 && (
            <span className="project-overview__status--warn">
              ⚠ {orphanIds.size} unreachable zone{orphanIds.size === 1 ? '' : 's'}
            </span>
          )}
        </div>
      </div>
      <svg
        width={svgW}
        height={svgH}
        viewBox={`0 0 ${svgW} ${svgH}`}
        role="img"
        aria-label="World topology graph"
        className="project-overview__graph-svg"
      >
        <defs>
          <marker
            id="px-topo-arrow"
            markerWidth="8"
            markerHeight="8"
            refX="7"
            refY="4"
            orient="auto"
          >
            <path d="M0,1 L7,4 L0,7 Z" fill="var(--color-brand-secondary)" />
          </marker>
          <marker
            id="px-topo-arrow-oneway"
            markerWidth="8"
            markerHeight="8"
            refX="7"
            refY="4"
            orient="auto"
          >
            <path d="M0,1 L7,4 L0,7 Z" fill="#e3b341" />
          </marker>
          <marker
            id="px-topo-arrow-warn"
            markerWidth="8"
            markerHeight="8"
            refX="7"
            refY="4"
            orient="auto"
          >
            <path d="M0,1 L7,4 L0,7 Z" fill="var(--color-error)" />
          </marker>
        </defs>
        {edges.map(e => {
          const dx = e.to.cx - e.from.cx;
          const dy = e.to.cy - e.from.cy;
          const dist = Math.hypot(dx, dy) || 1;
          const nx = (-dy / dist) * e.curveOffset * e.curveSign;
          const ny = (dx / dist) * e.curveOffset * e.curveSign;
          const mx = (e.from.cx + e.to.cx) / 2 + nx;
          const my = (e.from.cy + e.to.cy) / 2 + ny;
          const d = `M ${e.from.cx} ${e.from.cy} Q ${mx} ${my} ${e.to.cx} ${e.to.cy}`;
          const strokeColor = e.dangling
            ? 'var(--color-error)'
            : e.oneWay
              ? '#e3b341'
              : 'var(--color-brand-secondary)';
          const markerId = e.dangling
            ? 'url(#px-topo-arrow-warn)'
            : e.oneWay
              ? 'url(#px-topo-arrow-oneway)'
              : 'url(#px-topo-arrow)';
          const lx = (e.from.cx + 2 * mx + e.to.cx) / 4;
          const ly = (e.from.cy + 2 * my + e.to.cy) / 4;
          return (
            <g
              key={e.key}
              className="project-overview__graph-node"
              onClick={() => {
                if (onInspectPortal) {
                  onInspectPortal(e.sourceMapPath, e.portalId);
                } else {
                  onOpenMap?.(e.sourceMapPath);
                }
              }}
            >
              <title>{`Inspect portal (${e.transition})`}</title>
              <path d={d} fill="none" stroke="transparent" strokeWidth={12} />
              <path
                d={d}
                aria-label={e.label}
                fill="none"
                stroke={strokeColor}
                strokeWidth={1.8}
                strokeDasharray={e.dangling ? '4 3' : e.oneWay ? '6 3' : undefined}
                strokeOpacity={0.85}
                markerEnd={markerId}
              />
              <text
                x={lx}
                y={ly - 4}
                textAnchor="middle"
                fill={strokeColor}
                fontSize={9}
                className="project-overview__graph-label"
              >
                {e.transition}
                {e.oneWay ? ' (1-way)' : ''}
                {e.dangling ? ' (!)' : ''}
              </text>
            </g>
          );
        })}
        {mapsData.map(m => {
          const pos = positions.get(m.id);
          if (!pos) return null;
          const isInit = initialZones.includes(m.id);
          const isOrphan = orphanIds.has(m.id);
          return (
            <g
              key={m.id}
              className="project-overview__topo-node"
              transform={`translate(${pos.x}, ${pos.y})`}
              onClick={() => onOpenMap?.(m.entry || m.path)}
            >
              <rect
                width={nodeW}
                height={nodeH}
                rx={8}
                fill="var(--color-bg-elevated)"
                stroke={
                  isInit
                    ? 'var(--color-brand-secondary)'
                    : isOrphan
                      ? 'var(--color-warning)'
                      : 'var(--color-border-strong)'
                }
                strokeWidth={isInit || isOrphan ? 1.8 : 1.2}
              />
              <text
                x={nodeW / 2}
                y={20}
                textAnchor="middle"
                fill="var(--color-text-primary)"
                fontSize={11}
                fontWeight={600}
              >
                {(m.name || m.id).slice(0, 18)}
              </text>
              <text
                x={nodeW / 2}
                y={36}
                textAnchor="middle"
                fill={isOrphan ? 'var(--color-warning-text)' : 'var(--color-text-tertiary)'}
                fontSize={9}
              >
                {isInit ? '★ START · ' : isOrphan ? '⚠ UNREACHABLE · ' : ''}
                {(m.portals || []).length} portal
                {(m.portals || []).length === 1 ? '' : 's'}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
