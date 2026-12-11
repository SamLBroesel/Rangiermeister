// Eigene Bilder (z. B. Fahrzeugfotos) als Blob mit SHA-256 als ID: gleiche Inhalte werden nur
// einmal gespeichert. Größe und Typ werden an der Grenze geprüft (docs/Architektur.md, Sicherheit).

export interface StoredAsset {
  /** SHA-256 des Inhalts, hexadezimal. */
  id: string;
  blob: Blob;
  mimeType: string;
  size: number;
  createdAt: string;
}

export const allowedImageTypes = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const maxImageBytes = 8 * 1024 * 1024;

export class AssetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AssetError';
  }
}

/** Prüft Typ (auch anhand der Dateisignatur) und Größe; SVG wird bewusst nicht angenommen. */
export async function validateImage(file: Blob): Promise<string> {
  if (!(allowedImageTypes as readonly string[]).includes(file.type)) {
    throw new AssetError('Nur PNG-, JPEG- oder WebP-Bilder sind erlaubt.');
  }
  if (file.size > maxImageBytes) {
    throw new AssetError(`Das Bild ist größer als ${maxImageBytes / 1024 / 1024} MB.`);
  }
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const isWebp =
    String.fromCharCode(...head.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...head.slice(8, 12)) === 'WEBP';
  const detected = isPng ? 'image/png' : isJpeg ? 'image/jpeg' : isWebp ? 'image/webp' : null;
  if (!detected) throw new AssetError('Die Datei ist kein gültiges PNG-, JPEG- oder WebP-Bild.');
  return detected;
}

export async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
