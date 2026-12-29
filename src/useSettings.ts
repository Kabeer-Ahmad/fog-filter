import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

export type Level = 'off' | 'medium' | 'high';

export const STRENGTH: Record<Level, number> = { off: 0, medium: 0.7, high: 0.92 };

interface Saved {
  level: Level;
  lanes: boolean;
}

const KEY = 'fog-filter/settings/v1';
const DEFAULTS: Saved = { level: 'high', lanes: true };

/** Remembers the driver's choices between trips. */
export function useSettings() {
  const [settings, setSettings] = useState<Saved>(DEFAULTS);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (!raw) return;
        const saved = JSON.parse(raw) as Partial<Saved>;
        setSettings({
          level: saved.level && saved.level in STRENGTH ? saved.level : DEFAULTS.level,
          lanes: typeof saved.lanes === 'boolean' ? saved.lanes : DEFAULTS.lanes,
        });
      })
      .catch(() => {});
  }, []);

  const update = useCallback((change: Partial<Saved>) => {
    setSettings((old) => {
      const next = { ...old, ...change };
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  return { settings, update };
}
