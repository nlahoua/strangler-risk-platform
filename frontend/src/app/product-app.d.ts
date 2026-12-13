/** Alias of the app builds: points to src/apps/<slug>.tsx (scripts/app-config.mjs). */
declare module '@product-app' {
  const app: import('./types').ProductApp
  export default app
}
