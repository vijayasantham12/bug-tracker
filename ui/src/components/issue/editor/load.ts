/** The editor chunk (Tiptap and friends). */
export const loadEditor = () => import('./rich-editor');

/** Starts loading the editor code early (e.g. when the pointer nears a composer). */
export const preloadEditor = () => void loadEditor();
