import { useEffect, useState } from 'react';
import type { ImageRef } from '../domain/fleet/vehicle';
import { repository } from '../storage/instance';
import { brandingImageUrl, imageIssues } from './assets';

/** Lädt ein eigenes Bild aus der Datenbank als Objekt-URL und gibt sie beim Verlassen frei. */
function useAssetUrl(assetId: string | null): string | null {
  const [url, setUrl] = useState<{ id: string; url: string } | null>(null);
  useEffect(() => {
    if (!assetId) return;
    let objectUrl: string | null = null;
    let cancelled = false;
    void repository.getImage(assetId).then((blob) => {
      if (cancelled || !blob) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl({ id: assetId, url: objectUrl });
    });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [assetId]);
  return url && url.id === assetId ? url.url : null;
}

/** URL eines Fahrzeugbilds (Bibliothek oder eigenes Foto), null ohne Bild. */
export function useImageUrl(image: ImageRef): string | null {
  const assetUrl = useAssetUrl(image?.kind === 'asset' ? image.assetId : null);
  return image?.kind === 'library'
    ? brandingImageUrl(image.path)
    : image?.kind === 'asset'
      ? assetUrl
      : null;
}

/** Fahrzeugbild aus Bibliothek oder eigenem Foto, mit Platzhalter und Prüfhinweis. */
export function VehicleImage({
  image,
  alt,
  className = '',
}: {
  image: ImageRef;
  alt: string;
  className?: string;
}) {
  const src = useImageUrl(image);
  const issue = image?.kind === 'library' ? imageIssues[image.path] : undefined;
  return (
    <span className={`asset-image ${className}${issue ? ' asset-image--issue' : ''}`}>
      {src ? (
        <img src={src} alt={alt} loading="lazy" decoding="async" />
      ) : (
        <span className="asset-image__placeholder" role="img" aria-label={`${alt} (kein Bild)`}>
          Kein Bild
        </span>
      )}
      {issue && (
        <span className="asset-image__issue" title={issue}>
          Grafik prüfen
        </span>
      )}
    </span>
  );
}
