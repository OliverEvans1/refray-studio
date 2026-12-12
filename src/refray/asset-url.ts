/** Resolve a public asset under Vite's configured deployment base path. */
export const assetURL = (path: string) => `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`;
