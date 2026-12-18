# Implicit State Machines in PixoSpritz

## Overview

An **implicit state machine** is state management built from scattered booleans,
status strings, and inline `if`/`switch` branches rather than an explicit state
graph. Implicit state machines are the #1 source of "impossible state" bugs
(e.g. `isPlaying === true` AND `currentFrame === frames.length` with
`loop === false`), and they are hard for developers and AI agents to reason
about.

This document inventories every implicit state machine found in the app,
explains the new explicit state machine infrastructure, and provides a
backward-compatible migration path for each.

---

## The New Infrastructure

### `packages/editor/src/shared/stateMachine.js`

A tiny, zero-dependency finite state machine:

- Explicit `states`, `events`, `transitions`, `guards`, `actions`
- Extended `context` that travels with the state
- Transition notifications (listeners) for React hooks and observers
- Dynamic target states (target can be a function `(ctx, payload) => state`)
- Serializable `toJSON()` snapshot for debugging/persistence

```js
import { createMachine } from '../shared/state-machine.js';

const machine = createMachine({
  initial: 'idle',
  context: { attempts: 0 },
  states: {
    idle: {
      entry: ctx => { ctx.attempts = 0; },
      on: { SAVE_START: { target: 'validating' } },
    },
    validating: {
      on: {
        SAVE_OK:   { target: 'saved' },
        SAVE_FAIL: { target: 'error' },
      },
    },
    saved: { entry: ctx => { ctx.attempts = 0; } },
    error: { on: { RETRY: { target: 'validating' } } },
  },
});

machine.send({ type: 'SAVE_START' }); // -> { state: 'validating', handled: true }
machine.state;                       // 'validating'
machine.on(notification => { ... });  // subscribe to transitions
```

### `packages/editor/src/shared/hooks/useMachine.js`

React hook that binds a machine instance to a component and re-renders on
every transition:

```jsx
import { useMachine } from '../shared/hooks/useMachine.js';

function SavePill() {
  const { state, context, send } = useMachine(saveMachine);
  return <div className={`save-status save-status--${state}`}>{context.message}</div>;
}
```

Exports are re-exported from `packages/editor/src/shared/hooks/useMachine.js`:

- `createMachine`, `createBooleanMachine`
- `useMachine`

---

## Inventory: All Implicit State Machines

| #   | File                                   | States                                            | Implicit Signal                                          | Migration                                                       |
| --- | -------------------------------------- | ------------------------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------- |
| 1   | `console/src/App.jsx`                  | IDLE, FETCHING, VALIDATING, READY, ERROR          | `phase` + inline `boot()` transitions                    | Wrap `boot()` in `createMachine`; keep PHASE values             |
| 2   | `core/project/saveCoordinator.js`      | IDLE, VALIDATING, WRITING, RETRYING, SAVED, ERROR | `SaveStatus` enum + per-path Map                         | Already explicit enum; wrap transitions in machine              |
| 3   | `shell/saveStatus.js`                  | idle, validating, writing, retrying, saved, error | `kind` field + module-level mutable var                  | ✅ **Done** — now uses `createMachine` internally; same API     |
| 4   | `core/project/projectStore.js`         | open → dirty → saved → close                      | `dirty` boolean per document                             | Wrap `touchDocument`/`markSaved` in machine                     |
| 5   | `core/commands/commandBus.js`          | executing ↔ undone ↔ redo                         | undoStack/redoStack                                      | Model as machine with execute/undo/redo events                  |
| 6   | `core/commands/history.js`             | same + coalescing                                 | undoStack/redoStack + coalesce windows                   | Same as #5                                                      |
| 7   | `sprite-editor/AnimationPreview.jsx`   | stopped/playing, fwd/bwd, ping-pong bounds        | `isPlaying` + `currentFrame` + `direction_` + `pingPong` | Wrap in machine; eliminates impossible frame states             |
| 8   | `sprite-editor/index.jsx`              | stopped/playing + dragging                        | `isPlaying` + `selectedFrame` + `dragging`               | Same as #7                                                      |
| 9   | `sprite-editor/tools/SelectionTool.js` | idle → drawing → selected                         | `isDrawing` + `startPoint` + `selection`                 | Wrap in `createBooleanMachine`-style machine                    |
| 10  | `sprite-editor/tools/PencilTool.js`    | not drawing → drawing                             | `isDrawing` + `lastX`/`lastY`                            | Same as #9                                                      |
| 11  | `onboarding/FirstTimeWizard.jsx`       | step 0-3                                          | `step` number                                            | ✅ **Done** — migrated to `createMachine` + `useMachine`        |
| 12  | `map-editor/UnifiedMapEditor.jsx`      | paint/erase/pick/sprite/object/animatedTile       | `currentTool` + `editorMode`                             | Wrap tool/mode in machine; mutual exclusion enforced            |
| 13  | `core/recovery/journal.js`             | hasRecovery / not                                 | `hasRecovery` boolean                                    | Wrap inspect result in machine                                  |
| 14  | `shell/ResizablePanel.jsx`             | not dragging → dragging                           | `isDragging` boolean                                     | ✅ **Done** — migrated to `createBooleanMachine` + `useMachine` |
| 15  | `script-editor/ConsolePanel.jsx`       | running/stopped + history navigation              | `isRunning` + `historyIndex` + `filter`                  | Wrap terminal + history in machine                              |

---

## UX / DX / AX Rationale

### UX (User Experience)

- **No impossible states.** Explicit transitions prevent contradictory UI (e.g.
  showing a "playing" overlay while stopped).
- **Consistent feedback.** Status pills, toasts, and loading indicators derive
  from one source of truth — no stale or mismatched indicators.
- **Predictable recovery.** Error states have explicit retry paths instead of
  ad-hoc `if (error)` checks scattered in components.

### DX (Developer Experience)

- **One place to change behavior.** Adding a new state or transition touches
  the machine definition, not five component files.
- **No more boolean soup.** Instead of `isLoading && !isError && hasData`, you
  read `machine.matches('ready')`.
- **Machine-readable transitions.** Guards and actions are declared, not
  buried in `useEffect` dependency arrays.

### AX (Agent Experience)

- **Explicit state graph.** Agents can generate correct transition code because
  valid states and events are declared, not inferred from reading `if` chains.
- **Serializable snapshots.** `toJSON()` lets agents persist, diff, and replay
  state machine state for debugging and testing.
- **Guard-driven correctness.** Agents can ask "can this event fire now?" via
  `machine.canSend(event)` before generating code.

---

## Migration Guide (backward-compatible)

Each migration keeps the existing public API unchanged. The internal
implementation switches to `createMachine`.

### Pattern: Boolean → `createBooleanMachine`

For two-state flags (`isDragging`, `isRunning`, `dirty`):

```js
// Before
const [isDragging, setIsDragging] = useState(false);
// ... setIsDragging(true) / setIsDragging(false) scattered

// After
const dragMachine = createBooleanMachine({ idleState: 'idle', activeState: 'dragging' });
const { state, send } = useMachine(dragMachine);
// send({ type: 'ACTIVATE' }) / send({ type: 'DEACTIVATE' })
```

### Pattern: Status enum → `createMachine`

For multi-state lifecycles (`saveStatus`, `saveCoordinator`, boot phase):

```js
// Before: scattered setStatus calls
_setStatus(path, SaveStatus.WRITING);
// ... later
_setStatus(path, SaveStatus.SAVED);

// After: explicit transitions
machine.send({ type: 'WRITE_START' }); // idle -> writing
machine.send({ type: 'WRITE_OK' }); // writing -> saved
machine.send({ type: 'WRITE_FAIL' }); // writing -> error
```

### Pattern: Step wizard → machine with guards

For `FirstTimeWizard` and similar:

```js
const wizard = createMachine({
  initial: 'step0',
  context: { step: 0 },
  states: {
    step0: { on: { NEXT: { target: 'step1', guard: ctx => ctx.step < 3 } } },
    step1: { on: { NEXT: { target: 'step2' }, PREV: { target: 'step0' } } },
    // ...
  },
});
```

### What NOT to migrate (yet)

- `CommandBus`/`CommandHistory` undo/redo stacks are already well-structured
  and widely used. Migrating them is a larger refactor with higher risk.
- `SaveCoordinator` already has an explicit `SaveStatus` enum; wrapping its
  control flow in a machine is optional future work.

---

## Testing

- `packages/editor/src/shared/__tests__/state-machine.test.js` — 15 tests
  covering transitions, guards, actions, entry/exit, context, listeners,
  serialization, and error cases.
- `packages/editor/src/shell/__tests__/saveStatus.test.js` — 6 tests covering
  all three report functions, default messages, error prefixing, and React
  hook integration.

Run all tests: `npm test` (53 files, 529 tests, all passing).

---

## Files Changed

| File                                                         | Change                                                        |
| ------------------------------------------------------------ | ------------------------------------------------------------- |
| `packages/editor/src/shared/stateMachine.js`                | **New** — explicit FSM utility                                |
| `packages/editor/src/shared/hooks/useMachine.js`             | **New** — React hook binding                                  |
| `packages/editor/src/shared/hooks/useMachine.js`                  | Exports `createMachine`, `createBooleanMachine`, `useMachine` |
| `packages/editor/src/shell/saveStatus.js`                    | Refactored to use `createMachine` internally; same public API |
| `packages/editor/src/shared/__tests__/state-machine.test.js` | **New** — 15 tests                                            |
| `packages/editor/src/shell/__tests__/saveStatus.test.js`     | **New** — 6 tests                                             |
| `packages/editor/src/shared/STATE_MACHINES.md`               | **New** — this document                                       |
