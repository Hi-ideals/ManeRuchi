import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { PasswordField } from '../components/PasswordField.jsx';
import { Button, Field, FormError } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useForm } from '../hooks/useForm.js';
import { useTitle } from '../hooks/useTitle.js';
import { AUTH_LINK, AuthLayout } from '../layouts/AuthLayout.jsx';
import { homeFor } from '../utils/areas.js';
import { safeNext } from '../utils/safe-next.js';

const PERSON = { fullName: '', phone: '', email: '', password: '' };

function PersonFields({ form }) {
  return (
    <>
      <Field label="Full name" autoComplete="name" autoCapitalize="words" {...form.field('fullName')} />
      <Field label="Mobile number" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="98765 43210" {...form.field('phone')} />
      <Field label="Email" type="email" autoComplete="email" {...form.field('email')} />
      <PasswordField label="Password" autoComplete="new-password" hint="At least 8 characters, with letters and numbers." {...form.field('password')} />
    </>
  );
}

export function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  useTitle('Create an account');
  const destination = safeNext(params.get('next')) ?? '/';
  const form = useForm(PERSON, async (values) => {
    await register(values);
    navigate(destination, { replace: true, viewTransition: true });
  });

  if (user && !form.busy) return <Navigate to={user.role === 'USER' ? destination : homeFor(user.role)} replace />;
  const search = params.size ? `?${params}` : '';
  return (
    <AuthLayout title="Join Mane Ruchi 🍛" subtitle="One account to order food and to sell your own."
      footer={<>Already have an account? <Link className={AUTH_LINK} to={`/login${search}`} replace>Log in</Link></>}>
      <form {...form.formProps} className="flex flex-col gap-4">
        <FormError>{form.message}</FormError>
        <PersonFields form={form} />
        <Button type="submit" busy={form.busy} className="mt-2 w-full">Create account</Button>
      </form>
    </AuthLayout>
  );
}

const VEHICLES = [
  ['SCOOTER', '🛵', 'Scooter'],
  ['MOTORCYCLE', '🏍️', 'Motorcycle'],
  ['BICYCLE', '🚲', 'Bicycle'],
  ['CAR', '🚗', 'Car'],
];

export function PartnerRegisterPage() {
  const { user, registerPartner } = useAuth();
  const navigate = useNavigate();
  useTitle('Deliver with us');
  const form = useForm(
    { ...PERSON, vehicleType: 'SCOOTER', vehicleNumber: '', pincode: '' },
    async ({ vehicleNumber, ...values }) => {
      const needsNumber = values.vehicleType !== 'BICYCLE';
      await registerPartner({ ...values, ...(needsNumber && { vehicleNumber }) });
      navigate('/delivery', { replace: true, viewTransition: true });
    },
  );

  if (user && !form.busy) return <Navigate to={homeFor(user.role)} replace />;
  return (
    <AuthLayout title="Deliver with us 🛵" subtitle="Earn the full delivery charge on every order."
      footer={<>Already a partner? <Link className={AUTH_LINK} to="/delivery/login" replace>Log in</Link></>}>
      <form {...form.formProps} className="flex flex-col gap-4">
        <FormError>{form.message}</FormError>
        <PersonFields form={form} />
        <fieldset>
          <legend className="mb-1.5 font-semibold">Your vehicle</legend>
          <div className="grid grid-cols-4 gap-2">
            {VEHICLES.map(([value, emoji, label]) => (
              <label key={value} className="tap flex cursor-pointer flex-col items-center rounded-2xl border-2 border-line py-2.5 has-checked:border-wood-700 has-checked:bg-wood-50 has-focus-visible:outline-3 has-focus-visible:outline-gold-500">
                <input type="radio" name="vehicleType" value={value} className="sr-only"
                  checked={form.values.vehicleType === value} onChange={() => form.set('vehicleType', value)} />
                <span className="text-3xl" aria-hidden="true">{emoji}</span>
                <span className="text-sm font-semibold">{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {form.values.vehicleType !== 'BICYCLE' && (
          <Field label="Vehicle number" autoCapitalize="characters" placeholder="KA 01 AB 1234" {...form.field('vehicleNumber')} />
        )}
        <Field label="PIN code where you work" inputMode="numeric" maxLength={6} placeholder="560041"
          hint="You will get requests from kitchens around this area." {...form.field('pincode')} />
        <Button type="submit" busy={form.busy} className="mt-2 w-full">Send application</Button>
      </form>
    </AuthLayout>
  );
}
