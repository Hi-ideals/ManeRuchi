import { useState } from 'react';
import { removeFood, restoreFood } from '../../api/admin.js';
import { useChange } from '../../api/mine.js';
import { AdminList, ListTools, ReasonForm, Two } from '../../components/admin.jsx';
import { FoodPhoto } from '../../components/FoodCard.jsx';
import { Sheet } from '../../components/Sheet.jsx';
import { Button, Chip, Pill } from '../../components/ui.jsx';
import { useFilters } from '../../hooks/useFilters.js';
import { useSheet } from '../../hooks/useSheet.js';
import { useTitle } from '../../hooks/useTitle.js';
import { TabPage } from '../../layouts/Page.jsx';
import { formatDayTime, formatPrice, timeLeft } from '../../utils/format.js';

function State({ food }) {
  if (food.status === 'REMOVED') return <Two top={<Pill tone="urgent">Removed</Pill>} bottom={food.removalReason} />;
  if (food.status === 'DRAFT') return <Pill tone="closed">Draft</Pill>;
  if (food.status === 'CLOSED' || timeLeft(food.orderDeadline).closed) return <Pill tone="closed">Closed</Pill>;
  return food.quantityAvailable ? <Pill tone="done">On sale</Pill> : <Pill>Sold out</Pill>;
}

const Dish = ({ food }) => (
  <span className="flex items-center gap-3">
    <FoodPhoto image={food.thumbUrl && { thumbUrl: food.thumbUrl }} className="size-14 shrink-0 rounded-xl text-2xl!" />
    <span className="min-w-0"><Two top={food.title} bottom={`${food.kitchenName}, ${food.city}`} /></span>
  </span>
);

export function AdminFoodPage() {
  useTitle('Food');
  const [{ q, status, seller }, change] = useFilters('q', 'status', 'seller');
  const sheet = useSheet('remove');
  const [chosen, setChosen] = useState(null);
  const remove = useChange(({ id, reason }) => removeFood(id, reason), 'Food removed');
  const restore = useChange(restoreFood, 'Given back to the seller');
  const small = 'min-h-11! px-3! text-base!';
  const action = (food) => (food.status === 'REMOVED'
    ? <Button variant="quiet" className={small} disabled={restore.isPending} onClick={() => restore.mutate(food.id)}>Give back</Button>
    : <Button variant="quiet" className={`${small} text-clay-600!`} onClick={() => { setChosen(food); sheet.open(); }}>Remove</Button>);
  return (
    <TabPage title="Food" width="max-w-6xl">
      <ListTools search={q} onSearch={(next) => change({ q: next })} placeholder="Dish or kitchen"
        options={[['', 'All'], ['PUBLISHED', 'Published'], ['CLOSED', 'Stopped'], ['DRAFT', 'Drafts'], ['REMOVED', 'Removed']]}
        value={status} onChoose={(next) => change({ status: next })}>
        {seller && <Chip selected onClick={() => change({ seller: '' })}>One seller ✕</Chip>}
      </ListTools>
      <AdminList name="listings" params={{ q, status, sellerId: seller }} columns={[
        { label: 'Dish', width: 'minmax(0,2fr)', render: (food) => <Dish food={food} /> },
        { label: 'Price', width: '80px', render: (food) => formatPrice(food.pricePaise) },
        { label: 'Sold', width: '80px', render: (food) => `${food.quantityTotal - food.quantityAvailable} of ${food.quantityTotal}` },
        { label: 'Delivery', width: '110px', render: (food) => formatDayTime(food.deliveryDate, food.deliveryTime) },
        { label: 'State', render: (food) => <State food={food} /> },
        { label: 'Action', width: '110px', render: action },
      ]} />
      <Sheet isOpen={sheet.isOpen && Boolean(chosen)} onClose={sheet.close} title={`Remove ${chosen?.title}?`}>
        {sheet.isOpen && chosen && (
          <ReasonForm submitLabel="Remove from the site" hint="The seller will read this. Orders that were already placed continue."
            onSubmit={async (reason) => { await remove.mutateAsync({ id: chosen.id, reason }); sheet.close(); }} />
        )}
      </Sheet>
    </TabPage>
  );
}
