import { readFileSync } from 'node:fs';
import { createDatabase } from '@elearn/persistence';
import { storageConfig, Storage } from '@elearn/video';
import { z } from 'zod';
import { workload } from './identity.ts';
import { processingApi } from './index.ts';

const env = z
  .object({
    PGHOST: z.string().min(1),
    PGUSER: z.string().min(1),
    PGDATABASE: z.string().min(1),
    PGPASSWORD: z.string().min(1),
  })
  .safeParse(process.env);
if (!env.success) throw new Error('Missing processing database configuration');
const store = new Storage(storageConfig(process.env));
const db = createDatabase({}, () => process.stderr.write('{"event":"database.error"}\n'));
const app = processingApi({
  db,
  store,
  authenticate: workload(process.env),
  tls: { cert: readFileSync('/tls/tls.crt'), key: readFileSync('/tls/tls.key') },
});
app.addHook('onClose', async () => {
  store.client.destroy();
  await db.destroy();
});
await app.listen({ host: '0.0.0.0', port: 8443 });
const stop = () => {
  void app.close().catch(() => {
    process.exitCode = 1;
  });
};
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
