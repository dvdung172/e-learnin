import { Broker, eventLogger, setup } from '../packages/messaging/dist/index.js';
import { applyPolicy } from './rabbitmq-policy.mjs';

if (!['development', 'test'].includes(process.env.NODE_ENV)) throw new Error('Local RabbitMQ only');
const broker = new Broker(process.env, eventLogger('rabbitmq-setup'));
try {
  applyPolicy();
  await setup(broker);
} finally {
  await broker.close();
}
