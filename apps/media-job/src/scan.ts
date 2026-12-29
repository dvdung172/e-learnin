import { createConnection } from 'node:net';
import { createReadStream } from 'node:fs';
import { once } from 'node:events';

async function request(port: number, signal: AbortSignal, file?: string) {
  const socket = createConnection({
    host: '127.0.0.1',
    port,
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
  });
  const result = Promise.withResolvers<string>();
  let reply = '';
  socket.on('data', (bytes: Buffer) => {
    reply += bytes.toString();
    if (reply.length > 1024) result.reject(new Error('Invalid scanner response'));
    if (reply.includes('\0')) result.resolve(reply.split('\0')[0] ?? '');
  });
  socket.on('error', (error) => result.reject(error));
  socket.on('close', () => result.reject(new Error('Scan incomplete')));
  async function transmit(): Promise<void> {
    if (!file) {
      socket.write('zVERSION\0');
      return;
    }
    socket.write('zINSTREAM\0');
    for await (const data of createReadStream(file, { signal })) {
      if (!Buffer.isBuffer(data)) throw new Error('Invalid scan data');
      const size = Buffer.alloc(4);
      size.writeUInt32BE(data.length);
      socket.write(size);
      if (!socket.write(data)) await once(socket, 'drain');
    }
    socket.write(Buffer.alloc(4));
  }
  try {
    const [, value] = await Promise.all([transmit(), result.promise]);
    return value;
  } finally {
    socket.destroy();
  }
}

export async function scan(file: string, port: number, signal: AbortSignal): Promise<void> {
  const version = await request(port, signal);
  const date = Date.parse((version.split('/')[2] ?? '') + ' UTC');
  const age = Date.now() - date;
  if (!Number.isFinite(age) || age < 0 || age > 7 * 86400000)
    throw new Error('Scanner definitions unavailable');
  if ((await request(port, signal, file)) !== 'stream: OK') throw new Error('Scan rejected');
}
