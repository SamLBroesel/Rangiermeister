import { useEffect, useState } from 'react';

/** Aktuelle Zeit in ms, alle `intervalMs` aktualisiert (für Spieldauer-Anzeigen). */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}
