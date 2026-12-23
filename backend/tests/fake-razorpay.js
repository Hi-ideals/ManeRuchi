import { createServer } from 'node:http';

/** A small stand-in for the Razorpay API that keeps orders, payments and refunds in memory. */
export async function startFakeRazorpay() {
  const orders = new Map();
  const payments = new Map();
  const refunds = new Map();
  const calls = [];
  let sequence = 0;
  const nextId = (prefix) => `${prefix}_${(sequence += 1)}`;
  const state = {
    orders, payments, refunds, calls,
    /** 'reject' refuses refunds. 'lose' creates the refund but fails the response. */
    refundMode: 'ok',
    /** When true, listing an order's payments fails, as if Razorpay were down. */
    down: false,
    /** Simulates a customer completing Checkout. */
    addPayment(orderId, extra = {}) {
      const payment = {
        id: nextId('pay'), order_id: orderId, amount: orders.get(orderId)?.amount ?? 100,
        currency: 'INR', status: 'captured', method: 'upi', ...extra,
      };
      payments.set(payment.id, payment);
      return payment;
    },
  };

  const fail = (description, status = 400) => ({ status, body: { error: { description } } });

  function route(method, path, body) {
    const [, resource, id, action] = path.split('/');
    if (method === 'POST' && resource === 'orders') {
      const order = { id: nextId('order'), ...body };
      orders.set(order.id, order);
      return { body: order };
    }
    if (resource === 'orders') {
      if (state.down) return fail('Service unavailable', 503);
      return { body: { items: [...payments.values()].filter((payment) => payment.order_id === id) } };
    }
    if (resource === 'refunds') return { body: refunds.get(id) };
    const payment = payments.get(id);
    if (!payment) return fail('The id provided does not exist');
    if (!action) return { body: payment };
    if (action === 'capture') {
      if (payment.status !== 'authorized') return fail('This payment has already been captured');
      payment.status = 'captured';
      return { body: payment };
    }
    if (action === 'refunds') {
      return { body: { items: [...refunds.values()].filter((r) => r.payment_id === id) } };
    }
    if (state.refundMode === 'reject') return fail('Your account does not have enough balance');
    const refund = { id: nextId('rfnd'), payment_id: id, status: 'pending', ...body };
    refunds.set(refund.id, refund);
    return state.refundMode === 'lose' ? fail('Gateway timeout', 504) : { body: refund };
  }

  const server = createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    calls.push(`${req.method} ${req.url}`);
    const { status = 200, body } = route(req.method, req.url, text && JSON.parse(text));
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  state.url = `http://127.0.0.1:${server.address().port}`;
  state.stop = () => {
    server.closeAllConnections();
    server.close();
  };
  return state;
}
