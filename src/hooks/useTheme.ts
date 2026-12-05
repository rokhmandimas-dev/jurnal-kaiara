import { useSyncExternalStore } from 'react';
import { getThemePref, resolveTheme, setThemePref, subscribeTheme, type ResolvedTheme, type ThemePref } from '../lib/theme';

export function useTheme(): { pref: ThemePref; resolved: ResolvedTheme; setPref: (p: ThemePref) => void } {
  const pref = useSyncExternalStore(subscribeTheme, getThemePref, () => 'system' as ThemePref);
  const resolved = useSyncExternalStore(subscribeTheme, () => resolveTheme(), () => 'light' as ResolvedTheme);
  return { pref, resolved, setPref: setThemePref };
}
