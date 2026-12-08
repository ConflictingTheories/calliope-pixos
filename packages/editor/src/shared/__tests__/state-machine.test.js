import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMachine, createBooleanMachine } from '../state-machine.js';

describe('createMachine', () => {
  it('starts in the initial state', () => {
    const m = createMachine({
      initial: 'idle',
      states: {
        idle: {},
        active: {},
      },
    });
    expect(m.state).toBe('idle');
  });

  it('transitions on a handled event', () => {
    const m = createMachine({
      initial: 'idle',
      states: {
        idle: { on: { START: { target: 'active' } } },
        active: {},
      },
    });
    const result = m.send({ type: 'START' });
    expect(result.handled).toBe(true);
    expect(result.state).toBe('active');
    expect(result.prevState).toBe('idle');
    expect(m.state).toBe('active');
  });

  it('returns handled:false for unhandled events and stays in state', () => {
    const m = createMachine({
      initial: 'idle',
      states: {
        idle: { on: { START: { target: 'active' } } },
        active: {},
      },
    });
    const result = m.send({ type: 'UNKNOWN' });
    expect(result.handled).toBe(false);
    expect(m.state).toBe('idle');
  });

  it('canSend reports whether an event is handled', () => {
    const m = createMachine({
      initial: 'idle',
      states: {
        idle: { on: { START: { target: 'active' } } },
        active: {},
      },
    });
    expect(m.canSend('START')).toBe(true);
    expect(m.canSend('STOP')).toBe(false);
    m.send({ type: 'START' });
    expect(m.canSend('START')).toBe(false);
  });

  it('matches reports the current state', () => {
    const m = createMachine({
      initial: 'idle',
      states: {
        idle: { on: { START: { target: 'active' } } },
        active: {},
      },
    });
    expect(m.matches('idle')).toBe(true);
    expect(m.matches('active')).toBe(false);
    m.send({ type: 'START' });
    expect(m.matches('active')).toBe(true);
    expect(m.matches('idle')).toBe(false);
  });

  it('runs entry and exit actions', () => {
    const enterIdle = vi.fn();
    const exitIdle = vi.fn();
    const enterActive = vi.fn();
    const exitActive = vi.fn();
    const m = createMachine({
      initial: 'idle',
      states: {
        idle: {
          entry: enterIdle,
          exit: exitIdle,
          on: { START: { target: 'active' } },
        },
        active: {
          entry: enterActive,
          exit: exitActive,
          on: { STOP: { target: 'idle' } },
        },
      },
    });
    expect(enterIdle).toHaveBeenCalledTimes(1);
    m.send({ type: 'START' });
    expect(exitIdle).toHaveBeenCalledTimes(1);
    expect(enterActive).toHaveBeenCalledTimes(1);
    m.send({ type: 'STOP' });
    expect(exitActive).toHaveBeenCalledTimes(1);
    expect(enterIdle).toHaveBeenCalledTimes(2);
  });

  it('runs transition actions with ctx and payload', () => {
    const action = vi.fn();
    const m = createMachine({
      initial: 'idle',
      context: { count: 0 },
      states: {
        idle: {
          on: {
            INC: {
              target: 'idle',
              action: (ctx, payload) => {
                ctx.count += (payload && payload.by) || 1;
                action(ctx, payload);
              },
            },
          },
        },
      },
    });
    m.send({ type: 'INC' }, { by: 5 });
    expect(action).toHaveBeenCalledTimes(1);
    expect(action.mock.calls[0][0].count).toBe(5);
    expect(action.mock.calls[0][1]).toEqual({ by: 5 });
    expect(m.context.count).toBe(5);
  });

  it('guards can block transitions', () => {
    const guard = vi.fn(() => false);
    const m = createMachine({
      initial: 'idle',
      context: { ok: false },
      states: {
        idle: {
          on: {
            GO: { target: 'active', guard },
          },
        },
        active: {},
      },
    });
    const result = m.send({ type: 'GO' });
    expect(result.handled).toBe(false);
    expect(m.state).toBe('idle');
    expect(guard).toHaveBeenCalledTimes(1);
  });

  it('setContext merges into extended context', () => {
    const m = createMachine({
      initial: 'idle',
      context: { a: 1, b: 2 },
      states: { idle: {} },
    });
    m.setContext({ b: 3, c: 4 });
    expect(m.context).toEqual({ a: 1, b: 3, c: 4 });
  });

  it('listeners receive transition notifications', () => {
    const listener = vi.fn();
    const m = createMachine({
      initial: 'idle',
      states: {
        idle: { on: { START: { target: 'active' } } },
        active: {},
      },
    });
    const unsub = m.on(listener);
    m.send({ type: 'START' });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0][0].event).toBe('START');
    expect(listener.mock.calls[0][0].prevState).toBe('idle');
    expect(listener.mock.calls[0][0].state).toBe('active');
    unsub();
    m.send({ type: 'START' });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('toJSON returns a serializable snapshot', () => {
    const m = createMachine({
      initial: 'idle',
      context: { x: 1 },
      states: { idle: { on: { GO: { target: 'active' } } }, active: {} },
    });
    m.send({ type: 'GO' });
    expect(m.toJSON()).toEqual({ state: 'active', ctx: { x: 1 } });
  });

  it('throws on missing initial state', () => {
    expect(() =>
      createMachine({
        initial: 'missing',
        states: { idle: {} },
      })
    ).toThrow();
  });

  it('throws on undeclared initial state', () => {
    expect(() =>
      createMachine({
        initial: 'ghost',
        states: { idle: {} },
      })
    ).toThrow();
  });
});

describe('createBooleanMachine', () => {
  it('starts idle and toggles', () => {
    const m = createBooleanMachine();
    expect(m.state).toBe('idle');
    m.send({ type: 'ACTIVATE' });
    expect(m.state).toBe('active');
    m.send({ type: 'DEACTIVATE' });
    expect(m.state).toBe('idle');
  });

  it('supports custom state names', () => {
    const m = createBooleanMachine({ idleState: 'closed', activeState: 'open' });
    expect(m.state).toBe('closed');
    m.send({ type: 'ACTIVATE' });
    expect(m.state).toBe('open');
  });
});
