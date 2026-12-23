import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useRefreshMine } from '../api/mine.js';
import { payForOrder } from '../api/razorpay.js';
import { hideToast, showToast } from '../components/toast.jsx';

/** Opens the payment window for an order, then always ends on the order's page. */
export function usePay() {
  const navigate = useNavigate();
  const refresh = useRefreshMine();
  const [busy, setBusy] = useState(false);
  const pay = async (order) => {
    setBusy(true);
    hideToast(); // An earlier try may still say that it was not finished.
    let paid = false;
    try {
      paid = await payForOrder(order);
      if (!paid) showToast('Payment not finished. Your food is still reserved for a few minutes.');
    } catch (error) {
      // If the money did leave, the order page turns to "Confirmed" by itself.
      showToast(error.message);
    } finally {
      await refresh();
      setBusy(false);
      navigate(`/orders/${order.id}`, { replace: true, state: { justPaid: paid }, viewTransition: true });
    }
  };
  return { pay, busy };
}
