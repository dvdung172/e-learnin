import type { DB } from '@elearn/persistence';
import { verifyObject, Storage, storageConfig } from '@elearn/video';
import type { Kysely } from 'kysely';
import { z } from 'zod';

const settings = z.object({
  CF_ACCOUNT_ID: z.string().regex(/^[0-9a-f]{32}$/),
  CF_QUEUE_ID: z.string().regex(/^[0-9a-f]{32}$/),
  CF_QUEUE_TOKEN: z.string().min(20),
});
const batch = z.object({
  success: z.literal(true),
  result: z.object({
    messages: z
      .array(z.object({ lease_id: z.string().min(1), body: z.string().max(16384) }))
      .max(1),
  }),
});
export function notifications(
  env: NodeJS.ProcessEnv,
  db: Kysely<DB>,
): { pull: () => Promise<void>; close: () => void } | null {
  if (!env['CF_QUEUE_ID']) return null;
  const result = settings.safeParse(env);
  if (!result.success) throw new Error('Incomplete queue settings');
  const { CF_ACCOUNT_ID: account, CF_QUEUE_ID: id, CF_QUEUE_TOKEN: token } = result.data;
  const store = new Storage(storageConfig(env));
  async function call(action: string, body: unknown): Promise<unknown> {
    const response = await fetch(
      'https://api.cloudflare.com/client/v4/accounts/' +
        account +
        '/queues/' +
        id +
        '/messages/' +
        action,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        redirect: 'error',
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!response.ok) throw new Error('Queue unavailable');
    return response.json();
  }
  return {
    close: () => store.client.destroy(),
    pull: async () => {
      const { messages } = batch.parse(
        await call('pull', { batch_size: 1, visibility_timeout_ms: 60000 }),
      ).result;
      for (const item of messages) {
        const event: unknown = JSON.parse(Buffer.from(item.body, 'base64').toString('utf8'));
        const { object } = z
          .object({ object: z.object({ key: z.string().max(512) }) })
          .parse(event);
        await verifyObject(db, store, object.key, event);
        z.object({ success: z.literal(true) }).parse(
          await call('ack', { acks: [{ lease_id: item.lease_id }], retries: [] }),
        );
      }
    },
  };
}
