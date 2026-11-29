export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
/** "⌘" on Apple devices, "Ctrl" elsewhere */
export const modKey = isMac ? '⌘' : 'Ctrl';
