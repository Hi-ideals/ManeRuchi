export const addressEmoji = (label) => ({ Home: '🏠', Work: '💼' })[label] ?? '📍';

export function Address({ address }) {
  const { recipientName, phone, line1, landmark, city, pincode } = address;
  return (
    <div className="leading-snug">
      <p className="font-semibold">{recipientName} · {phone}</p>
      <p className="text-muted">{line1}{landmark && `, ${landmark}`}</p>
      <p className="text-muted">{city} {pincode}</p>
    </div>
  );
}
