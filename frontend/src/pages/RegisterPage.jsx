import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { PasswordField } from '../components/PasswordField.jsx';
import { Button, Field, FormError } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useForm } from '../hooks/useForm.js';
import { useTitle } from '../hooks/useTitle.js';
import { AUTH_LINK, AuthLayout } from '../layouts/AuthLayout.jsx';
import { destinationFor } from '../utils/areas.js';

/** The two kinds of account anyone can open. Admin accounts are made on the server only. */
const KINDS = {
  user: { emoji: '🍛', title: 'Order & sell food', note: 'One account to buy food and to sell your own' },
  delivery: { emoji: '🛵', title: 'Deliver food', note: 'Earn the delivery charge on every order' },
};

const CHOICE = `tap flex cursor-pointer flex-col items-center rounded-2xl border-2 border-line text-center transition-colors
  has-checked:border-wood-700 has-checked:bg-wood-50 has-focus-visible:outline-3 has-focus-visible:outline-gold-500`;

/** One sign-up for customers and sellers, and for delivery partners. `?as=delivery` picks the second. */
export function RegisterPage() {
  const { user, register, registerPartner } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const kind = params.get('as') === 'delivery' ? 'delivery' : 'user';
  const isPartner = kind === 'delivery';
  useTitle(isPartner ? 'Deliver with us' : 'Create an account');

  const form = useForm(
    { fullName: '', phone: '', email: '', password: '' },
    async (person) => {
      if (isPartner) {
        // The vehicle and documents come next, in the approval form.
        await registerPartner(person);
        navigate('/delivery', { replace: true, viewTransition: true });
      } else {
        await register(person);
        navigate(destinationFor('USER', params.get('next')), { replace: true, viewTransition: true });
      }
    },
  );

  if (user && !form.busy) return <Navigate to={destinationFor(user.role, params.get('next'))} replace />;
  const choose = (next) => setParams((current) => {
    const changed = new URLSearchParams(current);
    if (next === 'delivery') changed.set('as', 'delivery');
    else changed.delete('as');
    return changed;
  }, { replace: true });
  const search = params.size ? `?${params}` : '';

  return (
    <AuthLayout title={isPartner ? 'Deliver with us 🛵' : 'Join Mane Ruchi 🍛'}
      subtitle={isPartner ? 'Create your account first. Then send your details and documents for approval.' : 'One account to order food and to sell your own.'}
      footer={<>Already have an account? <Link className={AUTH_LINK} to={`/login${search}`} replace>Log in</Link></>}>
      <form {...form.formProps} className="flex flex-col gap-4">
        <fieldset>
          <legend className="mb-1.5 font-semibold">I want to</legend>
          <div className="grid grid-cols-2 gap-2.5">
            {Object.entries(KINDS).map(([value, { emoji, title, note }]) => (
              <label key={value} className={`${CHOICE} gap-0.5 px-2 py-3`}>
                <input type="radio" name="kind" value={value} className="sr-only" checked={kind === value} onChange={() => choose(value)} />
                <span className="text-3xl" aria-hidden="true">{emoji}</span>
                <span className="font-display text-lg font-bold leading-tight">{title}</span>
                <span className="text-sm leading-snug text-muted">{note}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <FormError>{form.message}</FormError>
        <Field label="Full name" autoComplete="name" autoCapitalize="words" {...form.field('fullName')} />
        <Field label="Mobile number" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="98765 43210" {...form.field('phone')} />
        <Field label="Email" type="email" autoComplete="email" {...form.field('email')} />
        <PasswordField label="Password" autoComplete="new-password" hint="At least 8 characters, with letters and numbers." {...form.field('password')} />

        <Button type="submit" busy={form.busy} className="mt-2 w-full">Create account</Button>
      </form>
    </AuthLayout>
  );
}
