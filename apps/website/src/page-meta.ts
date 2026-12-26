import { pageUrl } from './page-url';

/** A page's title and description, for search engines and for links shared elsewhere. */
export function pageMeta(path: string, title: string, description?: string) {
  return [
    { title },
    { name: 'description', content: description },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { property: 'og:url', content: pageUrl(path) },
  ];
}
