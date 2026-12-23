import { useRef, useState } from 'react';

/**
 * State for a form that the backend validates. `submit(values)` may throw an
 * ApiError, whose field messages then appear under the matching inputs.
 */
export function useForm(initial, submit) {
  const [values, setValues] = useState(initial);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef(null);
  // Fields that were changed since the last try. Their old message no longer applies.
  const [changed, setChanged] = useState([]);
  const problems = error?.fields ?? {};
  const fields = Object.fromEntries(Object.entries(problems).filter(([name]) => !changed.includes(name)));

  /** `errorName` is the backend's name for the field, when it differs. */
  const set = (name, value, errorName = name) => {
    setValues((current) => ({ ...current, [name]: value }));
    setChanged((current) => [...current, errorName]);
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setChanged([]);
    try {
      await submit(values);
    } catch (problem) {
      setError(problem);
      requestAnimationFrame(() => formRef.current?.querySelector('[aria-invalid="true"]')?.focus());
    } finally {
      setBusy(false);
    }
  };

  return {
    values,
    set,
    busy,
    error: (name) => fields[name],
    /** A problem that belongs to no single input. */
    message: error && !Object.keys(problems).length ? error.message : '',
    formProps: { ref: formRef, onSubmit, noValidate: true },
    field: (name) => ({
      name,
      value: values[name],
      error: fields[name],
      onChange: (event) => set(name, event.target.value),
    }),
  };
}
