import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../api/client.js';

/**
 * Shows a private picture, such as an Aadhaar card, that a plain <img> link cannot open: it is
 * fetched with the login, kept in memory only, and dropped when no longer shown.
 * `version` changes when the picture is replaced.
 */
export function usePrivateImage(path, version) {
  const { data: blob, isPending, isError } = useQuery({
    queryKey: ['mine', 'private-file', path, version],
    queryFn: () => api(path, { as: 'blob' }),
    enabled: Boolean(path),
    staleTime: Infinity,
    gcTime: 60_000,
  });
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!blob) return undefined;
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => {
      URL.revokeObjectURL(next);
      setUrl(null);
    };
  }, [blob]);
  return { url, isPending: Boolean(path) && isPending, isError };
}
