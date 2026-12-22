/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – Cutscene Flow View
 * ---------------------------------------------------------------
 * A structural view of a cutscene: labels, gotos, choices and
 * action beats, with dialogue runs grouped. Resolves branch targets
 * against labels and flags missing or unreachable nodes.
 */
import {
  ArrowRight,
  CircleAlert,
  CornerDownRight,
  Flag,
  MessageSquare,
  SkipForward,
  Timer,
  Zap,
} from 'lucide-react';
import './FlowView.css';

const KIND_ICON = {
  dialogue: MessageSquare,
  label: Flag,
  goto: SkipForward,
  choice: CornerDownRight,
  wait: Timer,
  action: Zap,
};

/**
 * Build a structural flow from parser events.
 * @param {Array<{type:string, command?:string, content?:string}>} events
 * @returns {{nodes: Array, branchCount: number, missingCount: number, unreachableCount: number}}
 */
export function buildFlow(events = []) {
  const nodes = [];
  const labels = new Map();
  let dialogueRun = null;

  const push = node => {
    nodes.push(node);
    return node;
  };

  events.forEach((event, index) => {
    const ast = event.ast || null;
    const command = (event.command || '').trim();
    const isDialogue =
      event.type === 'dialogue' || event.type === 'cutin' || event.type === 'comment';

    if (isDialogue) {
      if (!dialogueRun) {
        dialogueRun = push({
          id: `run-${index}`,
          kind: 'dialogue',
          index,
          count: 0,
          preview: '',
          targets: [],
        });
      }
      dialogueRun.count += 1;
      if (!dialogueRun.preview) {
        dialogueRun.preview =
          event.content || (event.type === 'comment' ? 'Comment' : event.speaker || 'Dialogue');
      }
      return;
    }

    dialogueRun = null;

    if (ast?.type === 'label' && ast.name) {
      const node = push({
        id: `label-${index}`,
        kind: 'label',
        index,
        name: ast.name,
        targets: [],
      });
      labels.set(ast.name, node.id);
      return;
    }

    const label = command.match(/^@label\s+(\S+)/i);
    if (label) {
      const node = push({
        id: `label-${index}`,
        kind: 'label',
        index,
        name: label[1],
        targets: [],
      });
      labels.set(label[1], node.id);
      return;
    }

    if (ast?.type === 'goto' && ast.target) {
      const node = push({
        id: `goto-${index}`,
        kind: 'goto',
        index,
        command: command || `@goto ${ast.target}`,
        targets: [ast.target],
      });
      node.pending = true;
      return;
    }

    const jump = command.match(/^@(?:goto|jump)\s+(\S+)/i);
    if (jump) {
      const node = push({ id: `goto-${index}`, kind: 'goto', index, command, targets: [jump[1]] });
      node.pending = true;
      return;
    }

    if (ast?.type === 'choice' && Array.isArray(ast.options)) {
      const targets = ast.options.map(o => o.label).filter(Boolean);
      const node = push({
        id: `choice-${index}`,
        kind: 'choice',
        index,
        command: command || ast.options.map(o => o.text).join(' | '),
        targets,
      });
      node.pending = true;
      return;
    }

    const choiceTargets = [...command.matchAll(/->\s*([A-Za-z0-9_-]+)/g)].map(m => m[1]);
    if (command.startsWith('@choice') || command.startsWith('?') || choiceTargets.length > 0) {
      const node = push({
        id: `choice-${index}`,
        kind: 'choice',
        index,
        command,
        targets: choiceTargets,
      });
      node.pending = true;
      return;
    }

    push({
      id: `${event.type === 'wait' ? 'wait' : 'action'}-${index}`,
      kind: event.type === 'wait' ? 'wait' : 'action',
      index,
      command: command || event.type,
      targets: [],
    });
  });

  let branchCount = 0;
  let missingCount = 0;
  for (const node of nodes) {
    if (node.pending) {
      branchCount += node.targets.length;
      node.resolved = node.targets.map(name => {
        const nodeId = labels.get(name) || null;
        if (!nodeId) missingCount += 1;
        return { name, nodeId };
      });
      delete node.pending;
    }
  }

  // Reachability: fall through to the next node, or follow branch targets.
  const byId = new Map(nodes.map(n => [n.id, n]));
  const byIndex = new Map(nodes.map((n, i) => [n.id, i]));
  const reachable = new Set();
  const queue = nodes.length ? [nodes[0].id] : [];
  while (queue.length) {
    const id = queue.shift();
    if (reachable.has(id)) continue;
    reachable.add(id);
    const node = byId.get(id);
    const i = byIndex.get(id);
    const next = node.targets?.length
      ? node.resolved.map(t => t.nodeId).filter(Boolean)
      : [nodes[i + 1]?.id].filter(Boolean);
    queue.push(...next);
  }
  let unreachableCount = 0;
  for (const node of nodes) {
    if (!reachable.has(node.id)) {
      node.unreachable = true;
      unreachableCount += 1;
    }
  }

  return { nodes, branchCount, missingCount, unreachableCount };
}

/**
 * @param {HTMLElement} node - Node.
 * @returns {string}
 */
function nodeTitle(node) {
  switch (node.kind) {
    case 'dialogue':
      return `${node.count} dialogue line${node.count === 1 ? '' : 's'}`;
    case 'label':
      return `Label: ${node.name}`;
    case 'goto':
      return node.command;
    case 'choice':
      return node.command || 'Choice';
    case 'wait':
      return node.command;
    default:
      return node.command;
  }
}

/**
 * @param {{ events?: Array<any>, selectedIndex?: number | null, onSelectEvent?: (index: number) => void }} props - Component props.
 * @returns {JSX.Element}
 */
export default function FlowView({ events = [], selectedIndex = null, onSelectEvent = null }) {
  const { nodes, branchCount, missingCount, unreachableCount } = buildFlow(events);
  const nodeById = new Map(nodes.map(n => [n.id, n]));

  return (
    <div className="cutscene-flow" aria-label="Cutscene flow">
      <div className="cutscene-flow__summary">
        <span>{nodes.length} steps</span>
        <span>{branchCount} branches</span>
        {missingCount > 0 && <span className="is-bad">{missingCount} missing targets</span>}
        {unreachableCount > 0 && <span className="is-warn">{unreachableCount} unreachable</span>}
      </div>
      {nodes.length === 0 ? (
        <p className="cutscene-flow__empty">
          Nothing to map yet. Add dialogue or beats in Code or Visual.
        </p>
      ) : (
        <ol className="cutscene-flow__list">
          {nodes.map((node, i) => {
            const Icon = KIND_ICON[node.kind] || Zap;
            const endIndex =
              node.kind === 'dialogue' ? node.index + (node.count || 1) - 1 : node.index;
            const isActive =
              selectedIndex !== null && selectedIndex >= node.index && selectedIndex <= endIndex;
            return (
              <li
                key={node.id}
                onClick={() => onSelectEvent?.(node.index)}
                className={`cutscene-flow__node is-${node.kind}${
                  node.unreachable ? ' is-unreachable' : ''
                }${isActive ? ' is-active' : ''}${onSelectEvent ? ' is-clickable' : ''}`}
              >
                <span className="cutscene-flow__index">{i + 1}</span>
                <div className="cutscene-flow__body">
                  <div className="cutscene-flow__title">
                    <Icon size={13} aria-hidden="true" />
                    <strong>{nodeTitle(node)}</strong>
                    {node.kind === 'dialogue' && node.preview && (
                      <span className="cutscene-flow__preview">{node.preview}</span>
                    )}
                    {node.unreachable && (
                      <span className="cutscene-flow__badge">
                        <CircleAlert size={11} aria-hidden="true" /> unreachable
                      </span>
                    )}
                  </div>
                  {node.resolved?.length > 0 && (
                    <div className="cutscene-flow__branches">
                      {node.resolved.map(target => {
                        const targetNode = target.nodeId ? nodeById.get(target.nodeId) : null;
                        return (
                          <button
                            key={target.name}
                            type="button"
                            disabled={!targetNode || !onSelectEvent}
                            onClick={e => {
                              e.stopPropagation();
                              if (targetNode) onSelectEvent?.(targetNode.index);
                            }}
                            className={target.nodeId ? 'is-ok' : 'is-missing'}
                            title={
                              target.nodeId
                                ? `Jump to @label ${target.name}`
                                : `No @label ${target.name} exists`
                            }
                          >
                            <ArrowRight size={11} aria-hidden="true" />
                            {target.name}
                            {!target.nodeId && ' (missing)'}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
