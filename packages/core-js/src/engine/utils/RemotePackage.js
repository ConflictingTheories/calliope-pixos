import Resources from './resources.js';

const RemotePackage = {
  /**
   * Executes file.
   * @param {string} path - Path.
   * @returns {Array|Object}
   */
  file(path) {
    if (path instanceof RegExp) return [];
    if (typeof path !== 'string') {
      throw new TypeError('Remote package paths must be strings or regular expressions');
    }

    const url = Resources.packageRequestUrl(path);
    return {
      name: path,
      async: async type => {
        const response = await fetch(url);
        if (!response.ok) {
          throw new Error(`Failed to load package asset "${path}": ${response.status}`);
        }
        if (type === 'string') return response.text();
        if (type === 'arraybuffer' || type === 'arrayBuffer') return response.arrayBuffer();
        if (type === 'uint8array' || type === 'uint8Array') {
          return new Uint8Array(await response.arrayBuffer());
        }
        if (type === 'base64') {
          const bytes = new Uint8Array(await response.arrayBuffer());
          const chunks = [];
          for (let i = 0; i < bytes.length; i += 0x8000) {
            chunks.push(String.fromCharCode(...bytes.subarray(i, i + 0x8000)));
          }
          return btoa(chunks.join(''));
        }
        if (type === 'blob') return response.blob();
        throw new Error(`Unsupported remote package data type: ${type}`);
      },
    };
  },

  /**
   * Checks whether the value.
   * @param {string} path - Path.
   * @returns {Promise<boolean>}
   */
  async has(path) {
    const response = await fetch(Resources.packageRequestUrl(path), { method: 'HEAD' });
    return response.ok && !response.headers.get('content-type')?.includes('text/html');
  },
};

export default RemotePackage;
