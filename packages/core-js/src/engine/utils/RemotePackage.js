import Resources from './resources.js';

const RemotePackage = {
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
        if (type === 'blob') return response.blob();
        throw new Error(`Unsupported remote package data type: ${type}`);
      },
    };
  },

  async has(path) {
    const response = await fetch(Resources.packageRequestUrl(path), { method: 'HEAD' });
    return response.ok && !response.headers.get('content-type')?.includes('text/html');
  },
};

export default RemotePackage;
