// Theme picker. Bunsen owns the themes and the choice (a cookie shared by all Bunsen
// apps) and applies data-theme on <html> before first paint; this module only shows
// the choices and passes the user's pick to the SDK.

const SYSTEM = 'system';

/** The options for the picker: System first, then every Bunsen theme. */
export function themeOptions() {
  const themes = bunsen.theme.list();
  const light = themes.find(t => t.id === 'light');
  const dark = themes.find(t => t.id === 'dark');
  return [
    { id: SYSTEM, label: 'System', hint: 'Follows your device', preview: [light?.preview[0], dark?.preview[0]].filter(Boolean) },
    ...themes.map(t => ({ id: t.id, label: t.label, hint: t.scheme === 'dark' ? 'Dark' : 'Light', preview: t.preview })),
  ];
}

export const themeChoice = () => bunsen.theme.choice();
export const setTheme = id => bunsen.theme.set(id);
export const onThemeChange = fn => bunsen.theme.onChange(fn);
