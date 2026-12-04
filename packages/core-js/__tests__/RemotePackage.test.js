// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import RemotePackage from '../src/engine/utils/RemotePackage.js';
import Resources from '../src/engine/utils/resources.js';

describe('RemotePackage.has', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Resources.setBasePath('/pixospritz');
  });

  it('treats the dev-server HTML fallback as a missing package asset', async () => {
    Resources.setBasePath('/spritz/demos/example-spritz');
    const fetch = vi.fn(
      async () =>
        new Response('<!doctype html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        })
    );
    vi.stubGlobal('fetch', fetch);

    await expect(RemotePackage.has('models/missing.obj')).resolves.toBe(false);
    expect(fetch).toHaveBeenCalledWith('/spritz/demos/example-spritz/models/missing.obj', {
      method: 'HEAD',
    });
  });

  it('recognizes an existing non-HTML asset', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () => new Response(null, { status: 200, headers: { 'content-type': 'text/plain' } })
      )
    );

    await expect(RemotePackage.has('modes/explore/setup.pxs')).resolves.toBe(true);
  });
});
