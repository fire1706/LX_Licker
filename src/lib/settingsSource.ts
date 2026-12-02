/**
 * Read an app setting without importing the database.
 *
 * Inside the running app, `database.ts` registers a reader on globalThis, so a
 * value saved on the admin page wins. Otherwise (unit tests, client bundles)
 * this falls back to the environment variable of the same name.
 */
type Reader = (key: string) => string | undefined;

export function readSetting(key: string): string | undefined {
  const reader = (globalThis as { __kickerReadSetting?: Reader }).__kickerReadSetting;
  const saved = reader?.(key);
  if (saved !== undefined && saved !== '') return saved;
  const env = process.env[key];
  return env !== undefined && env !== '' ? env : undefined;
}
