export class LuaError extends Error {
  /**
   * Creates a new LuaError instance.
   * @param {string} message - Message.
   */
  public constructor(message: string) {
    super();
    this.message = message;
  }

  /**
   * Returns a string representation of this instance.
   * @returns {string}
   */
  public toString(): string {
    return `LuaError: ${this.message}`;
  }
}
