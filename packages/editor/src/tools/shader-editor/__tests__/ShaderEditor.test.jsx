/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { describe, it, expect } from 'vitest';
import { transpilePxsl } from '../shaderPreview.js';

describe('ShaderEditor — transpilePxsl', () => {
  it('transpiles a PXSL shader with @vertex and @fragment stages', () => {
    const src = [
      '@vertex',
      'main { gl_Position = vec4(0.0, 0.0, 0.0, 1.0); }',
      '@fragment',
      'main { gl_FragColor = vec4(1.0); }',
    ].join('\n');
    const out = transpilePxsl(src);
    expect(out).toBeTruthy();
    expect(typeof out.vs).toBe('string');
    expect(typeof out.fs).toBe('string');
  });

  it('rejects incomplete PXSL missing @vertex or @fragment', () => {
    expect(() => transpilePxsl('@fragment\nmain { gl_FragColor = vec4(1.0); }')).toThrow(
      /@vertex and @fragment/
    );
  });
});
