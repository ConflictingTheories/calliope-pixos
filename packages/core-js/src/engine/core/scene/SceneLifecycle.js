/**
 * Scene lifecycle — P4-04.
 *
 * Defines the canonical scene lifecycle and owns handle collection so that
 * load/start/pause/unload cycles never leak subscriptions, timers, GPU
 * resources, or audio handles.
 *
 * States: unloaded -> loading -> ready -> running <-> paused -> unloading -> unloaded
 *
 * Usage:
 *   const lc = new SceneLifecycle();
 *   lc.transition('loading');
 *   const timer = lc.trackTimer(setInterval(tick, 16));
 *   const sub = lc.trackSubscription(emitter.on('x', fn)); // { unsubscribe }
 *   lc.trackGpu({ dispose: () => gl.deleteBuffer(buf) });
 *   lc.trackAudio({ stop: () => source.stop(), close: () => ctx.close() });
 *   ...
 *   lc.transition('unloading'); // disposes everything tracked
 */

export const STATES = Object.freeze([
  'unloaded',
  'loading',
  'ready',
  'running',
  'paused',
  'unloading',
]);

const LEGAL = {
  unloaded: ['loading'],
  loading: ['ready', 'unloading'],
  ready: ['running', 'unloading'],
  running: ['paused', 'unloading'],
  paused: ['running', 'unloading'],
  unloading: ['unloaded'],
};

/**
 * Executes dispose handle.
 * @param {*} handle - Handle.
 */
function disposeHandle(handle) {
  const { kind, ref } = handle;
  try {
    switch (kind) {
      case 'subscription':
        if (typeof ref.unsubscribe === 'function') ref.unsubscribe();
        else if (typeof ref.off === 'function') ref.off();
        else if (typeof ref.dispose === 'function') ref.dispose();
        break;
      case 'timer':
        // ref: { id, interval: boolean }
        if (ref.interval) clearInterval(ref.id);
        else clearTimeout(ref.id);
        break;
      case 'gpu':
        if (typeof ref.dispose === 'function') ref.dispose();
        else if (typeof ref.destroy === 'function') ref.destroy();
        else if (typeof ref.delete === 'function') ref.delete();
        break;
      case 'audio':
        if (typeof ref.stop === 'function') ref.stop();
        if (typeof ref.close === 'function') ref.close();
        else if (typeof ref.dispose === 'function') ref.dispose();
        break;
      default:
        if (ref && typeof ref.dispose === 'function') ref.dispose();
    }
  } catch {
    // Disposal must never throw: a failing handle must not prevent the
    // remaining handles from being released.
  }
}

/** Collects heterogeneous handles and disposes them all. */
export class LifecycleTracker {
  /**
   * Creates a new LifecycleTracker instance.
   */
  constructor() {
    this.handles = new Set();
  }

  /** @returns {number} currently tracked handles */
  count() {
    return this.handles.size;
  }

  /**
   * Executes track.
   * @param {string} kind - Kind.
   * @param {*} ref - Ref.
   * @returns {{ kind: any, ref: any }}
   */
  track(kind, ref) {
    const handle = { kind, ref };
    this.handles.add(handle);
    return handle;
  }

  /**
   * Executes untrack.
   * @param {*} handle - Handle.
   */
  untrack(handle) {
    this.handles.delete(handle);
  }

  /**
   * Executes track subscription.
   * @param {string} sub - Sub.
   * @returns {*}
   */
  trackSubscription(sub) {
    return this.track('subscription', sub);
  }

  /**
   * Executes track timer.
   * @param {string} id - ID.
   * @param {boolean} [interval] - Interval.
   * @returns {*}
   */
  trackTimer(id, interval = false) {
    return this.track('timer', { id, interval });
  }

  /**
   * Executes track gpu.
   * @param {*} resource - Resource.
   * @returns {*}
   */
  trackGpu(resource) {
    return this.track('gpu', resource);
  }

  /**
   * Executes track audio.
   * @param {*} resource - Resource.
   * @returns {*}
   */
  trackAudio(resource) {
    return this.track('audio', resource);
  }

  /**
   * Dispose every tracked handle. Returns the number disposed.
   * @returns {number}
   */
  disposeAll() {
    let n = 0;
    for (const handle of this.handles) {
      disposeHandle(handle);
      n++;
    }
    this.handles.clear();
    return n;
  }
}

/** Canonical scene state machine with handle collection. */
export class SceneLifecycle {
  /**
   * Creates a new SceneLifecycle instance.
   */
  constructor() {
    this.state = 'unloaded';
    this.tracker = new LifecycleTracker();
    this.listeners = new Set();
  }

  /**
   * Executes on transition.
   * @param {Function} fn - Fn.
   * @returns {Function}
   */
  onTransition(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /**
   * Move to a new lifecycle state.
   * @throws {Error} on illegal transitions.
   * @param {*} to - To.
   * @returns {*}
   */
  transition(to) {
    if (!LEGAL[this.state].includes(to)) {
      throw new Error(`Illegal scene lifecycle transition: ${this.state} -> ${to}`);
    }
    const from = this.state;
    if (to === 'unloading') {
      this.tracker.disposeAll();
    }
    this.state = to;
    for (const fn of this.listeners) {
      try {
        fn(from, to);
      } catch {
        /* listener errors must not break the transition */
      }
    }
    return this.state;
  }

  /**
   * Convenience wrappers -------------------------------------------------.
   * @returns {*}
   */
  load() {
    return this.transition('loading');
  }
  /**
   * Executes ready.
   * @returns {*}
   */
  ready() {
    return this.transition('ready');
  }
  /**
   * Starts execution.
   * @returns {*}
   */
  start() {
    return this.transition('running');
  }
  /**
   * Pauses execution.
   * @returns {*}
   */
  pause() {
    return this.transition('paused');
  }
  /**
   * Resumes execution.
   * @returns {*}
   */
  resume() {
    return this.transition('running');
  }
  /**
   * Executes unload.
   * @returns {*}
   */
  unload() {
    this.transition('unloading');
    return this.transition('unloaded');
  }

  /**
   * Executes tracked handles.
   * @returns {*}
   */
  get trackedHandles() {
    return this.tracker.count();
  }
}

export default SceneLifecycle;
