import { useEffect, useState } from 'react';

/**
 * A temporary address for showing a chosen file, freed when it is no longer shown.
 * Made in an effect, so it is made again if React sets the screen up twice.
 */
export function usePreview(file) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!file) return undefined;
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => {
      URL.revokeObjectURL(next);
      setUrl(null);
    };
  }, [file]);
  return url;
}
