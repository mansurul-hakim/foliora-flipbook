import { useEffect, useState } from 'react';

/**
 * React 19 StrictMode-safe Object URL hook.
 * Creates the URL inside the effect so StrictMode's mount -> cleanup -> remount
 * cycle always revokes the old URL and provides a fresh live URL on remount.
 */
export function useObjectUrl(blob: Blob | null | undefined): string | null {
  const [entry, setEntry] = useState<{ blob: Blob; url: string } | null>(null);

  useEffect(() => {
    if (!blob) return;

    const objectUrl = URL.createObjectURL(blob);
    const frameId = requestAnimationFrame(() => {
      setEntry({ blob, url: objectUrl });
    });

    return () => {
      cancelAnimationFrame(frameId);
      URL.revokeObjectURL(objectUrl);
    };
  }, [blob]);

  return blob && entry?.blob === blob ? entry.url : null;
}
