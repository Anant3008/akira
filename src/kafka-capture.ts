import { randomUUID } from 'node:crypto';
import { connect } from 'node:net';
import { setTimeout } from 'node:timers/promises';
import KafkaJS from 'kafkajs';

const maxMessageBytes = 16 * 1024;
const networkTimeoutMs = 2_000;
const { Kafka, logLevel } = KafkaJS;

export async function observeKafka<T>(
  broker: string, topic: string, windowMs: number, select: (value: string) => T | null, signal: AbortSignal,
) {
  const groupId = `akira-observer-${randomUUID()}`;
  const kafka = new Kafka({ brokers: [broker], clientId: 'akira-observer', logLevel: logLevel.NOTHING,
    connectionTimeout: networkTimeoutMs, requestTimeout: networkTimeoutMs, retry: { retries: 0 },
    socketFactory: ({ host, port, onConnect }) => {
      if (host !== '127.0.0.1') throw new Error('The demo broker must advertise a loopback address.');
      return connect({ host, port }, onConnect);
    },
  });
  const consumer = kafka.consumer({ groupId, allowAutoTopicCreation: false, maxBytes: maxMessageBytes * 2,
    maxBytesPerPartition: maxMessageBytes, maxWaitTimeInMs: 250 });
  type Match = { value: T; partition: number; offset: string; timestamp: string } | null;
  let found: (record: Match) => void = () => {};
  const match = new Promise<Match>((resolveMatch) => { found = resolveMatch; });
  const timer = new AbortController();
  let crashed = false;
  const onCrash = consumer.on(consumer.events.CRASH, () => {
    crashed = true;
    found(null);
  });
  try {
    signal.throwIfAborted();
    await consumer.connect();
    await consumer.subscribe({ topics: [topic], fromBeginning: true });
    await consumer.run({ autoCommit: false, eachMessage: async ({ partition, message }) => {
      if (signal.aborted || !message.value || message.value.length > maxMessageBytes) return;
      const value = select(message.value.toString('utf8'));
      if (value !== null) found({ value, partition, offset: message.offset, timestamp: message.timestamp });
    } });
    const record = await Promise.race([match, setTimeout(windowMs, null, {
      signal: AbortSignal.any([signal, timer.signal]),
    })]);
    if (crashed) throw new Error('The Kafka observer stopped before finishing.');
    signal.throwIfAborted();
    return { topic, groupId, record };
  } finally {
    timer.abort();
    onCrash();
    await consumer.disconnect();
  }
}
