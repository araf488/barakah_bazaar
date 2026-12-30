import type { ConfigService } from '@nestjs/config';

import type { Env } from '../../config';
import { QueueModule, redisConnection } from './queue.module';

const configOf = (values: Partial<Env>) =>
  ({ get: (key: keyof Env) => values[key] }) as unknown as ConfigService<Env, true>;

describe('redisConnection', () => {
  const redis = { REDIS_HOST: 'cache.local', REDIS_PORT: 6380, REDIS_PASSWORD: 'fixture' };

  it('points at the configured server, in the clear by default', () => {
    expect(redisConnection(configOf({ ...redis, REDIS_TLS: false }))).toEqual({
      host: 'cache.local',
      port: 6380,
      password: 'fixture',
    });
  });

  it('asks for TLS when it is switched on', () => {
    expect(redisConnection(configOf({ ...redis, REDIS_TLS: true }))).toEqual({
      host: 'cache.local',
      port: 6380,
      password: 'fixture',
      tls: {},
    });
  });
});

describe('QueueModule.forRoot', () => {
  const original = process.env.QUEUE_ENABLED;

  afterEach(() => {
    if (original === undefined) {
      delete process.env.QUEUE_ENABLED;
    } else {
      process.env.QUEUE_ENABLED = original;
    }
  });

  it('wires nothing unless queues are switched on, so nothing needs Redis', () => {
    delete process.env.QUEUE_ENABLED;
    expect(QueueModule.forRoot()).toEqual({ module: QueueModule, imports: [], exports: [] });
  });

  it('wires BullMQ once they are', () => {
    process.env.QUEUE_ENABLED = 'true';
    expect(QueueModule.forRoot().imports).toHaveLength(1);
  });
});
