// Both editions embed binary files as Base64 so the HTML can run from file://.
export function decode(encoded) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded);
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function expand(encoded) {
  const stream = new Blob([decode(encoded)]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function packedAssets(data) {
  const [bytes, mjWasm, pyWasm] = await Promise.all([data.scene, data.mj, data.py].map(expand));
  return { ...JSON.parse(new TextDecoder().decode(bytes)), mjWasm, pyWasm };
}

function rawAssets(data) {
  return {
    ...data.scene,
    worker: document.getElementById('lab-worker').textContent,
    mjWasm: decode(data.mj),
    pyWasm: decode(data.py),
  };
}

// Selected at build time, so the raw edition needs no decompression API.
export const loadAssets = LAB_UNCOMPRESSED ? rawAssets : packedAssets;
