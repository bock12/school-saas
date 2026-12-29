'use client';

import { useEffect, useState } from 'react';
import { trimSignatureDataUrl } from '@/lib/utils/signature-image';

interface AutoTrimmedSignatureImgProps {
  src: string;
  alt: string;
  className?: string;
}

/**
 * Renders a signature data URL with transparent/white padding trimmed automatically
 * so both new and previously saved drawn signatures match the default signature size.
 */
export function AutoTrimmedSignatureImg({
  src,
  alt,
  className,
}: AutoTrimmedSignatureImgProps) {
  const [trimmed, setTrimmed] = useState<{ source: string; output: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void trimSignatureDataUrl(src, 4).then((output) => {
      if (!cancelled) {
        setTrimmed({ source: src, output });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [src]);

  const resolvedSrc = trimmed && trimmed.source === src ? trimmed.output : src;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={resolvedSrc} alt={alt} className={className} />
  );
}
