/** The page that a notification is about, or null. */
export function notificationLink({ type, orderId, listingId, asSeller }, role) {
  const isAbout = (subject) => type.startsWith(`${subject}_`);
  if (role === 'ADMIN') {
    if (isAbout('COMPLAINT')) return '/admin/complaints';
    if (type === 'SELLER_APPLIED') return '/admin/users?show=SELLERS_TO_APPROVE';
    if (type === 'PARTNER_APPLIED') return '/admin/partners?status=PENDING';
    return orderId ? `/admin/orders/${orderId}` : null;
  }
  if (role === 'DELIVERY') {
    if (isAbout('COMPLAINT')) return '/delivery/help';
    if (type === 'PAYOUT_SENT') return '/delivery/earnings';
    if (type === 'DELIVERY_REMOVED') return '/delivery/mine';
    if (!orderId || type === 'DELIVERY_REQUEST') return '/delivery';
    return `/delivery/orders/${orderId}`;
  }
  if (isAbout('COMPLAINT')) return '/help';
  if (type === 'FOOD_BACK') return `/food/${listingId}`;
  if (type === 'REVIEW_RECEIVED') return listingId ? `/food/${listingId}#reviews-heading` : '/seller';
  if (type === 'BULK_REQUESTED') return '/seller/bulk';
  if (isAbout('BULK')) return '/bulk';
  if (isAbout('SELLER')) return '/seller';
  if (isAbout('LISTING')) return '/seller/food';
  if (type === 'PAYOUT_SENT') return '/seller/earnings';
  if (!orderId) return null;
  return asSeller ? `/seller/orders/${orderId}` : `/orders/${orderId}`;
}

export const notificationEmoji = (type) => ({
  ORDER_PAID: '🎉', ORDER_PREPARING: '🍳', ORDER_READY: '🥡', ORDER_OUT_FOR_DELIVERY: '🛵',
  ORDER_DELIVERED: '😋', ORDER_CANCELLED: '🚫', PAYOUT_SENT: '💰',
  DELIVERY_ACCEPTED: '🙋', DELIVERY_REQUEST: '🛵', DELIVERY_ASSIGNED: '📦', DELIVERY_REMOVED: '↩️',
  PARTNER_APPROVED: '🎉', FOOD_BACK: '🍲', PARTNER_REJECTED: '📄', REVIEW_RECEIVED: '⭐',
  BULK_REQUESTED: '🍱', BULK_ACCEPTED: '🎉', BULK_DECLINED: '📄',
  SELLER_APPLIED: '👩‍🍳', SELLER_APPROVED: '🎉', SELLER_REJECTED: '📄', PARTNER_APPLIED: '🛵',
  LISTING_REMOVED: '⚠️', LISTING_RESTORED: '✅',
  COMPLAINT_OPENED: '🙋', COMPLAINT_REPLY: '💬', COMPLAINT_RESOLVED: '🤝',
}[type] ?? '🔔');
