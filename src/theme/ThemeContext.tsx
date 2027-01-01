import React, {createContext, useContext, useMemo} from 'react';
import {useColorScheme} from 'react-native';
import {DARK_PALETTE, LIGHT_PALETTE, type NetScopePalette} from './palette';
import {useSettingsStore} from '../store/useSettingsStore';

interface ThemeContextValue {
  palette: NetScopePalette;
  isDark: boolean;
}

const ThemeContext = createContext<ThemeContextValue>({
  palette: DARK_PALETTE,
  isDark: true,
});

export function ThemeProvider({children}: {children: React.ReactNode}) {
  const systemScheme = useColorScheme();
  const themeMode = useSettingsStore(s => s.themeMode);

  const value = useMemo<ThemeContextValue>(() => {
    const resolved =
      themeMode === 'system'
        ? systemScheme === 'light'
          ? 'light'
          : 'dark'
        : themeMode;
    return {
      palette: resolved === 'light' ? LIGHT_PALETTE : DARK_PALETTE,
      isDark: resolved === 'dark',
    };
  }, [systemScheme, themeMode]);

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
