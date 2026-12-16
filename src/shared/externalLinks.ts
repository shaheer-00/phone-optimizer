/**
 * The only URLs the app is allowed to open in the system browser.
 *
 * `shell.openExternal` will happily launch any scheme it is given, so the
 * renderer never passes a free-form string: only these exact values pass.
 */
export const EXTERNAL_LINKS = {
  github: 'https://github.com/shaheer-00/',
  coffee: 'https://buymeacoffee.com/shaheer0.0',
  instagram: 'https://www.instagram.com/shaheer0.0/',
} as const;

export const ALLOWED_EXTERNAL_URLS: readonly string[] = Object.values(EXTERNAL_LINKS);

export function isAllowedExternalUrl(url: string): boolean {
  return ALLOWED_EXTERNAL_URLS.includes(url);
}
