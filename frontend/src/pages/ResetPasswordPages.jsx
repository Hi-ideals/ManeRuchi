import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api/client.js';
import { PasswordField } from '../components/PasswordField.jsx';
import { showToast } from '../components/toast.jsx';
import { Button, Field, FormError } from '../components/ui.jsx';
import { useForm } from '../hooks/useForm.js';
import { useTitle } from '../hooks/useTitle.js';
import { AUTH_LINK, AuthLayout } from '../layouts/AuthLayout.jsx';

const backToLogin = <>Remembered it? <Link className={AUTH_LINK} to="/login" replace>Log in</Link></>;

/** Asks for the email and sends the link. The answer is the same whether or not it has an account. */
export function ForgotPasswordPage() {
  useTitle('Forgot password');
  const [sentTo, setSentTo] = useState(null);
  const form = useForm({ email: '' }, async (values) => {
    await api('/auth/forgot-password', { method: 'POST', body: values });
    setSentTo(values.email.trim());
  });

  if (sentTo) {
    return (
      <AuthLayout title="Check your email 📬" subtitle="" footer={backToLogin}>
        <p className="text-lg leading-relaxed">
          If <strong className="break-all">{sentTo}</strong> has a Mane Ruchi account, we have sent it a link to choose a new password.
        </p>
        <p className="mt-3 leading-relaxed text-muted">
          The link works for 30 minutes. Not there? Look in Spam, or wait 2 minutes and try again.
        </p>
        <Button variant="outline" className="mt-6 w-full" onClick={() => setSentTo(null)}>Use another email</Button>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title="Forgot your password? 🔑" subtitle="Enter your email and we will send you a link to choose a new one." footer={backToLogin}>
      <form {...form.formProps} className="flex flex-col gap-4">
        <FormError>{form.message}</FormError>
        <Field label="Email" type="email" autoComplete="email" {...form.field('email')} />
        <Button type="submit" busy={form.busy} className="mt-2 w-full">Send me a link</Button>
      </form>
    </AuthLayout>
  );
}

// Read once and wiped from the address bar, so the link does not stay in the history.
function takeToken() {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token');
  if (token) window.history.replaceState(window.history.state, '', window.location.pathname);
  return token;
}

/** Opened from the email's link. */
export function ResetPasswordPage() {
  useTitle('Choose a new password');
  const navigate = useNavigate();
  const [token] = useState(takeToken);
  const form = useForm({ password: '' }, async ({ password }) => {
    await api('/auth/reset-password', { method: 'POST', body: { token, password } });
    showToast('Password changed. Log in with your new password.');
    navigate('/login', { replace: true });
  });
  // A cut-off link is caught by the server's check of the token.
  const isDead = !token || Boolean(form.error('token'));

  if (isDead) {
    return (
      <AuthLayout title="This link does not work 😕" subtitle="" footer={backToLogin}>
        <p className="text-lg leading-relaxed">It may have expired, been used already, or not been copied in full.</p>
        <Button to="/forgot-password" className="mt-6 w-full">Get a new link</Button>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title="Choose a new password 🔒" subtitle="After this, you are logged out on every device." footer={backToLogin}>
      <form {...form.formProps} className="flex flex-col gap-4">
        {form.message && (
          <FormError>
            {form.message} <Link className="font-semibold underline" to="/forgot-password">Get a new link</Link>
          </FormError>
        )}
        <PasswordField label="New password" autoComplete="new-password" hint="At least 8 characters, with letters and numbers." {...form.field('password')} />
        <Button type="submit" busy={form.busy} className="mt-2 w-full">Save new password</Button>
      </form>
    </AuthLayout>
  );
}
