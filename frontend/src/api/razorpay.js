import { api, ApiError } from './client.js';

const SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';
let loading = null;

/** Razorpay's payment window, loaded only when somebody pays. */
function loadRazorpay() {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.onload = () => resolve(window.Razorpay);
    script.onerror = () => {
      script.remove();
      loading = null;
      reject(new ApiError(0, { code: 'OFFLINE', message: 'The payment page did not open. Check your connection.' }));
    };
    document.head.append(script);
  });
  return loading;
}

/** Resolves with Razorpay's answer, or with null when the customer closes the window. */
function askForPayment(Razorpay, payment, description) {
  return new Promise((resolve) => {
    new Razorpay({
      key: payment.keyId,
      order_id: payment.razorpayOrderId,
      amount: payment.amountPaise,
      currency: payment.currency,
      name: 'Mane Ruchi',
      description,
      image: `${window.location.origin}/icon-192.png`,
      prefill: {
        name: payment.customer.name,
        email: payment.customer.email,
        contact: `+91${payment.customer.phone}`,
      },
      theme: { color: '#4b1b11' },
      // The window closes when the food is no longer reserved.
      timeout: Math.max(30, Math.floor((new Date(payment.payBefore) - Date.now()) / 1000)),
      handler: resolve,
      modal: { ondismiss: () => resolve(null), confirm_close: true },
    }).open();
  });
}

/** Returns true when the order is paid, and false when the customer closed the window. */
export async function payForOrder(order) {
  const [Razorpay, { payment }] = await Promise.all([
    loadRazorpay(),
    api(`/orders/${order.id}/payment`, { method: 'POST' }),
  ]);
  const answer = await askForPayment(Razorpay, payment, `${order.food.title} × ${order.quantity}`);
  if (!answer) return false;
  await api(`/orders/${order.id}/payment/verify`, {
    method: 'POST',
    body: { razorpayPaymentId: answer.razorpay_payment_id, razorpaySignature: answer.razorpay_signature },
  });
  return true;
}
