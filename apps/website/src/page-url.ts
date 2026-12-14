export function pageUrl(path: string): string {
  return new URL(`${path.replace(/\/$/, '')}/`, 'https://prism.soundor.dev').href;
}
