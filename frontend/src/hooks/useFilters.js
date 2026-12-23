import { useSearchParams } from 'react-router';

/** Filters that live in the address, so that Back and shared links keep them. */
export function useFilters(...names) {
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(names.map((name) => [name, params.get(name) ?? '']));
  const change = (changes) => {
    const next = Object.entries({ ...filters, ...changes }).filter(([, value]) => value);
    setParams(next, { replace: true, preventScrollReset: true });
  };
  return [filters, change];
}
