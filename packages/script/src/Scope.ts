import { hasOwnProperty, LuaType } from './utils.js';

export class Scope {
  private parent: Scope;
  private _varargs: LuaType[];
  private readonly _variables: Record<string, LuaType>;

  /**
   * Creates a new Scope instance.
   * @param {*} [variables] - Variables.
   */
  public constructor(variables = Object.create(null)) {
    this._variables = variables;
  }

  /**
   * Gets the value.
   * @param {string} key - Key.
   * @returns {LuaType}
   */
  public get(key: string): LuaType {
    return this._variables[key];
  }

  /**
   * Sets the value.
   * @param {string} key - Key.
   * @param {LuaType} value - Value.
   */
  public set(key: string, value: LuaType): void {
    if (hasOwnProperty(this._variables, key) || !this.parent) {
      this.setLocal(key, value);
    } else {
      this.parent.set(key, value);
    }
  }

  /**
   * Sets local.
   * @param {string} key - Key.
   * @param {LuaType} value - Value.
   */
  public setLocal(key: string, value: LuaType): void {
    this._variables[key] = value;
  }

  /**
   * Sets varargs.
   * @param {LuaType[]} args - Args.
   */
  public setVarargs(args: LuaType[]): void {
    this._varargs = args;
  }

  /**
   * Gets varargs.
   * @returns {LuaType[]}
   */
  public getVarargs(): LuaType[] {
    return this._varargs || (this.parent && this.parent.getVarargs()) || [];
  }

  /**
   * Handles extend.
   * @returns {Scope}
   */
  public extend(): Scope {
    const innerVars = Object.create(this._variables);
    const scope = new Scope(innerVars);
    scope.parent = this;
    return scope;
  }
}
