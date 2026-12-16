import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

export type Theme = 'light' | 'dark';
const storageKey = 'rangiermeister.theme';

function initialTheme(): Theme {
  const stored = window.localStorage.getItem(storageKey);
  if (stored === 'light' || stored === 'dark') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Hell = Pergament, Dunkel = Nacht. Nur die Anzeigeeinstellung wird lokal gemerkt. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(initialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem(storageKey, theme);
  }, [theme]);

  const toggleTheme = useCallback(() => setTheme((t) => (t === 'dark' ? 'light' : 'dark')), []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme außerhalb von ThemeProvider');
  return value;
}

const beforeNightKey = 'rangiermeister.themeBeforeNight';

/**
 * Nachtschicht (Ereignis): solange sie gilt, dunkle Ansicht; danach die vorherige wieder. Die
 * vorherige Ansicht wird gemerkt, damit mehrere Seiten mit demselben Hook nichts doppelt tun.
 */
export function useNightShiftTheme(active: boolean): void {
  const { theme, setTheme } = useTheme();
  useEffect(() => {
    const before = window.localStorage.getItem(beforeNightKey);
    if (active && before === null) {
      window.localStorage.setItem(beforeNightKey, theme);
      setTheme('dark');
    } else if (!active && before !== null) {
      window.localStorage.removeItem(beforeNightKey);
      setTheme(before === 'light' ? 'light' : 'dark');
    }
    // Nur auf Beginn und Ende der Nachtschicht reagieren, nicht auf eigenes Umschalten.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
}
