import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { PasswordField } from '../components/PasswordField.jsx';
import { Button, Field, FormError } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useForm } from '../hooks/useForm.js';
import { useTitle } from '../hooks/useTitle.js';
import { AUTH_LINK, AuthLayout } from '../layouts/AuthLayout.jsx';
import { destinationFor } from '../utils/areas.js';

const WHO = [['🍛', 'Customers'], ['👩‍🍳', 'Sellers'], ['🛵', 'Delivery partners']];

/** One login for every kind of account. The account itself says where to go next. */
export function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  useTitle('Log in');
  const next = params.get('next');
  const form = useForm({ email: '', password: '' }, async (values) => {
    const user = await auth.login(values);
    navigate(destinationFor(user.role, next), { replace: true, viewTransition: true });
  });

  if (auth.user && !form.busy) return <Navigate to={destinationFor(auth.user.role, next)} replace />;
  const search = params.size ? `?${params}` : '';
  return (
    <AuthLayout title="Welcome back 👋" subtitle="Log in with your email and password."
      footer={<>New here? <Link className={AUTH_LINK} to={`/register${search}`} replace>Create an account</Link></>}>
      <ul className="-mt-1 mb-5 flex flex-wrap gap-2" aria-label="Who logs in here">
        {WHO.map(([emoji, label]) => (
          <li key={label} className="rounded-full bg-wood-50 px-3 py-1 text-sm font-semibold text-wood-800 ring-1 ring-wood-100">
            <span aria-hidden="true">{emoji}</span> {label}
          </li>
        ))}
      </ul>
      <form {...form.formProps} className="flex flex-col gap-4">
        <FormError>{form.message}</FormError>
        <Field label="Email" type="email" autoComplete="email" {...form.field('email')} />
        <PasswordField label="Password" autoComplete="current-password" {...form.field('password')} />
        <Link to="/forgot-password" className="-mt-2 self-end py-1 font-semibold text-wood-700 underline underline-offset-2">Forgot password?</Link>
        <Button type="submit" busy={form.busy} className="mt-2 w-full">Log in</Button>
      </form>
    </AuthLayout>
  );
}
