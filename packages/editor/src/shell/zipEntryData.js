/**
 * Reads ZIP entry data.
 * @param {{ data?: any, getText?: string, getUint8Array?: any }} entry - Entry.
 * @param {boolean} [asText] - As text.
 * @returns {Promise<Uint8Array|null>}
 */
export async function readZipEntryData(entry, asText = false) {
  if (!entry) return null;

  if (typeof Blob !== 'undefined' && entry.data instanceof Blob) {
    if (asText) return entry.data.text();
    return new Uint8Array(await entry.data.arrayBuffer());
  }

  if (asText && typeof entry.getText === 'function') {
    return entry.getText();
  }
  if (!asText && typeof entry.getUint8Array === 'function') {
    return entry.getUint8Array();
  }

  if (typeof entry.data === 'string') {
    return asText ? entry.data : new TextEncoder().encode(entry.data);
  }

  if (!entry.data || typeof entry.data.getData !== 'function') return null;

  const stream = new TransformStream();
  const dataPromise = asText
    ? new Response(stream.readable).text()
    : new Response(stream.readable).arrayBuffer();
  await entry.data.getData(stream.writable);
  const data = await dataPromise;
  return asText ? data : new Uint8Array(data);
}
