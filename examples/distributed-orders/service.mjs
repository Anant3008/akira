import { createServer } from 'node:http';
import KafkaJS from 'kafkajs';

const topic = 'akira-demo-orders';
const { Kafka, logLevel } = KafkaJS;
const fixtureBroker = process.env.AKIRA_FIXTURE_BROKER;
const kafka = new Kafka({ brokers: [fixtureBroker || 'broker:29092'], clientId: 'akira-order-fixture', logLevel: logLevel.NOTHING });

if (process.argv[2] === 'api') {
  const admin = kafka.admin();
  await admin.connect();
  await admin.createTopics({ topics: [{ topic, numPartitions: 1, replicationFactor: 1 }] });
  await admin.disconnect();
  const producer = kafka.producer();
  await producer.connect();

  createServer(async (request, response) => {
    if (request.method === 'GET' && request.url === '/health') {
      response.writeHead(204).end();
      return;
    }
    const path = /^\/orders\/(demo-[a-z0-9-]{1,40})$/.exec(request.url ?? '');
    if (request.method !== 'POST' || !path) {
      response.writeHead(404).end();
      return;
    }
    const order = { orderId: path[1], event: 'OrderCreated', internalNote: 'fixture-private-value' };
    try {
      await producer.send({ topic, messages: [{ key: order.orderId, value: JSON.stringify(order) }] });
      response.writeHead(202, { 'content-type': 'application/json' }).end(JSON.stringify({ orderId: order.orderId }));
    } catch {
      response.writeHead(503).end();
    }
  }).listen(43139, fixtureBroker ? '127.0.0.1' : '0.0.0.0');
} else {
  const consumer = kafka.consumer({ groupId: 'akira-fixture-worker' });
  await consumer.connect();
  await consumer.subscribe({ topic, fromBeginning: true });
  await consumer.run({ eachMessage: async ({ message }) => {
    const order = JSON.parse(message.value.toString());
    console.log(JSON.stringify({ orderId: order.orderId, status: 'processed', internalNote: order.internalNote }));
  } });
}
