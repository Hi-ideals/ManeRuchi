import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { Field } from './ui.jsx';

export function PasswordField(props) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <div className="relative">
      <Field type={visible ? 'text' : 'password'} style={{ paddingRight: 56 }} {...props} />
      <button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? 'Hide password' : 'Show password'}
        className="absolute right-1.5 top-8.5 grid size-11 place-items-center rounded-full text-muted">
        <Icon className="size-5" aria-hidden="true" />
      </button>
    </div>
  );
}
