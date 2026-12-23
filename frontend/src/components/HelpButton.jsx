import { MessageCircleQuestion } from 'lucide-react';
import { useNavigate } from 'react-router';
import { raiseComplaint, useRefreshMine } from '../api/mine.js';
import { useArea } from '../context/AuthContext.jsx';
import { useForm } from '../hooks/useForm.js';
import { useSheet } from '../hooks/useSheet.js';
import { Sheet } from './Sheet.jsx';
import { Button, Field, FormError } from './ui.jsx';

/** Lets a customer, a seller or a delivery partner ask the admin about one order. */
export function HelpButton({ orderId }) {
  const sheet = useSheet('help');
  return (
    <>
      <Button variant="outline" onClick={sheet.open}><MessageCircleQuestion className="size-5" aria-hidden="true" /> Get help with this order</Button>
      <Sheet isOpen={sheet.isOpen} onClose={sheet.close} title="What went wrong? 💬">
        {sheet.isOpen && <HelpForm orderId={orderId} closeThen={sheet.closeThen} />}
      </Sheet>
    </>
  );
}

function HelpForm({ orderId, closeThen }) {
  const navigate = useNavigate();
  const area = useArea();
  const refresh = useRefreshMine();
  const form = useForm({ message: '' }, async ({ message }) => {
    const complaint = await raiseComplaint({ orderId, message });
    refresh();
    closeThen(() => navigate(`${area}/help/${complaint.id}`, { viewTransition: true }));
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-4">
      <FormError>{form.message}</FormError>
      <Field label="Tell us what happened" multiline maxLength={2000} hint="Our team reads this and replies here in the app." {...form.field('message')} />
      <Button type="submit" busy={form.busy}>Send</Button>
    </form>
  );
}
