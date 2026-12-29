import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

const blockBytes = 2 ** 20;
self.onmessage = async ({ data }: MessageEvent<unknown>) => {
  if (!(data instanceof Blob)) throw new Error('Expected file');
  try {
    const hash = sha256.create();
    for (let offset = 0; offset < data.size; offset += blockBytes) {
      hash.update(new Uint8Array(await data.slice(offset, offset + blockBytes).arrayBuffer()));
    }
    self.postMessage(bytesToHex(hash.digest()));
  } catch {
    self.postMessage(null);
  }
};
