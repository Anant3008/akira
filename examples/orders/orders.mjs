import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const order = { id: 'demo-order', status: 'paid', itemCount: 2, internalReference: 'fixture-private-value' };

if (process.argv[2] === 'show') {
  console.log(JSON.stringify(order));
} else {
  createServer((request, response) => {
    if (request.method === 'GET' && request.url === '/') {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        .end(readFileSync(new URL('./order-page.html', import.meta.url)));
      return;
    }
    if (request.method !== 'GET' || request.url !== '/orders/demo-order') {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(order));
  }).listen(43137, '127.0.0.1', () => console.log('Order demo listening on http://127.0.0.1:43137'));
}
