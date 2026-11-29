import { DeviceDesktopIcon, MoonIcon, SunIcon } from '@primer/octicons-react';

/** next-themes choices, shared by the header toggle and the command palette */
export const THEMES = [
	{ value: 'light', label: 'Light', icon: SunIcon },
	{ value: 'dark', label: 'Dark', icon: MoonIcon },
	{ value: 'system', label: 'System', icon: DeviceDesktopIcon }
] as const;
