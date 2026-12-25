import { useState } from 'react';
import { deleteReview, saveReview, useChange, useRefreshMine } from '../api/mine.js';
import { useForm } from '../hooks/useForm.js';
import { showToast } from './toast.jsx';
import { STAR_WORDS, StarPicker, Stars } from './Stars.jsx';
import { Button, Card, ConfirmButton, Field, FormError } from './ui.jsx';

/**
 * "How was the food?" on a finished order. The customer picks stars and may add a few words,
 * and can change or remove them later.
 */
export function ReviewCard({ order }) {
  const [editing, setEditing] = useState(false);
  const { review } = order;
  if (review && !editing) return <YourReview order={order} onEdit={() => setEditing(true)} />;
  return <ReviewForm order={order} onDone={() => setEditing(false)} onCancel={review ? () => setEditing(false) : null} />;
}

function ReviewForm({ order, onDone, onCancel }) {
  const refresh = useRefreshMine();
  const [missing, setMissing] = useState('');
  const form = useForm(
    { rating: order.review?.rating ?? 0, comment: order.review?.comment ?? '' },
    async ({ rating, comment }) => {
      if (!rating) {
        setMissing('Tap a star first');
        return;
      }
      await saveReview(order.id, { rating, comment });
      await refresh();
      showToast(order.review ? 'Your review is updated' : 'Thank you for rating! ⭐');
      onDone();
    },
  );
  return (
    <Card>
      <form {...form.formProps} className="flex flex-col gap-4">
        <div className="text-center">
          <h2 className="text-2xl">{order.review ? 'Change your review' : 'How was the food? 😋'}</h2>
          <p className="mt-0.5 text-muted">
            Your stars help others choose, and tell {order.seller.kitchenName} how they did.
          </p>
        </div>
        <StarPicker
          value={form.values.rating}
          onChange={(n) => { setMissing(''); form.set('rating', n); }}
          error={missing || form.error('rating')}
        />
        <Field label="Tell others about it (if you like)" multiline maxLength={1000}
          placeholder="Taste, quantity, packing…" {...form.field('comment')} />
        <FormError>{form.message}</FormError>
        <div className="flex gap-3">
          {onCancel && <Button variant="outline" className="flex-1" onClick={onCancel}>Cancel</Button>}
          <Button type="submit" variant="dark" className="flex-1" busy={form.busy}>
            {order.review ? 'Save' : 'Send review'}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function YourReview({ order, onEdit }) {
  const remove = useChange(() => deleteReview(order.id), 'Review removed');
  const { rating, comment } = order.review;
  return (
    <Card>
      <h2 className="text-xl">Your review</h2>
      <div className="mt-2 flex items-center gap-2">
        <Stars value={rating} className="size-6" />
        <span className="font-display text-lg font-bold">{STAR_WORDS[rating]}</span>
      </div>
      {comment && <p className="mt-2 whitespace-pre-line leading-snug">{comment}</p>}
      <div className="mt-4 flex gap-3">
        <Button variant="outline" className="flex-1" onClick={onEdit}>Edit</Button>
        <ConfirmButton className="flex-1" disabled={remove.isPending} confirm="Tap again to remove"
          onConfirm={() => remove.mutate()}>Remove</ConfirmButton>
      </div>
    </Card>
  );
}
