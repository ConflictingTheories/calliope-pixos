/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * ActionQueue - Manages a queue of actions or events for sequential execution.
 */
export default class ActionQueue {
  /**
   * Creates an instance of ActionQueue.
   */
  constructor() {
    /** @type {Array<Function>} */
    this.actions = [];
  }

  /**
   * Adds an action to the queue.
   * @param {Function} action - The action function to add.
   */
  add(action) {
    this.actions.push(action);
  }

  /**
   * Runs all actions in the queue, filtering out completed ones.
   * @param {...any} args - Arguments to pass to each action.
   */
  run() {
    let args = arguments;
    this.actions = this.actions.filter(action => {
      return action(args);
    });
  }
}
