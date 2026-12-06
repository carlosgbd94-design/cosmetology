import { useCallback, useEffect, useState } from 'react';
import { onSettingsApplied } from './syncedSettings';
import { saveList } from './agenda';

// Lista persistida en localStorage y sincronizada (ver syncedSettings). Se relee cuando llegan cambios remotos.
export function useStoredList<T>(lsKey: string, syncKey: string, fallback: T[] = []) {
  const read = () => { try { const v = JSON.parse(localStorage.getItem(lsKey) || 'null'); return Array.isArray(v) ? (v as T[]) : fallback; } catch (e) { return fallback; } };
  const [list, setList] = useState<T[]>(read);
  useEffect(() => onSettingsApplied(keys => { if (keys.includes(syncKey)) setList(read()); }), []);
  const update = useCallback((next: T[] | ((prev: T[]) => T[])) => {
    setList(prev => { const v = typeof next === 'function' ? (next as (p: T[]) => T[])(prev) : next; saveList(lsKey, syncKey, v); return v; });
  }, [lsKey, syncKey]);
  return [list, update] as const;
}
