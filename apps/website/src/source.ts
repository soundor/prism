import { loader } from 'fumadocs-core/source';
import { defineDocs } from 'fumadocs-mdx/macro';

export const docs = defineDocs({
  dir: 'content/docs',
  docs: {
    // Every page in the bundle, as before fumadocs-mdx 16: the routes read
    // `body` and `toc` while rendering, without loading the page first.
    async: false,
    postprocess: { includeProcessedMarkdown: true },
  },
});

export const source = loader({ baseUrl: '/docs', source: docs.toFumadocsSource() });
