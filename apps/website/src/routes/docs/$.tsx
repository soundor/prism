import { createFileRoute, notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { staticFunctionMiddleware } from '@tanstack/start-static-server-functions';
import { useFumadocsLoader } from 'fumadocs-core/source/client';
import { DocsLayout } from 'fumadocs-ui/layouts/docs';
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
  PageFooter,
} from 'fumadocs-ui/layouts/docs/page';
import defaultMdxComponents from 'fumadocs-ui/mdx';
import { type ComponentProps, use } from 'react';

import { Downloads } from '../../components/downloads';
import { PageLegal } from '../../components/site-footer';
import { demoLink, layoutOptions, soundorLink } from '../../layout-options';
import { pageMeta } from '../../page-meta';
import { docs, source } from '../../source';

// Frontmatter and the page tree are only on the server (fumadocs-mdx 16
// leaves them out of the browser's collection), so a server function reads
// them. The site is static: the middleware writes each result to a file while
// prerendering, which the browser fetches when it navigates. It fetches from
// the root of the domain, so a base path other than `/` would need the files
// moved under it.
const loadPage = createServerFn({ method: 'GET' })
  .middleware([staticFunctionMiddleware])
  .validator((slugs: string[]) => slugs)
  .handler(async ({ data: slugs }) => {
    const page = source.getPage(slugs);
    if (!page) throw notFound();
    return {
      path: page.path,
      markdownUrl: `${import.meta.env.BASE_URL}${page.url.slice(1)}.md`,
      title: page.data.title,
      description: page.data.description,
      pageTree: await source.serializePageTree(source.getPageTree()),
    };
  });

export const Route = createFileRoute('/docs/$')({
  loader: async ({ params }) => {
    const data = await loadPage({
      data: params._splat?.split('/').filter(Boolean) ?? [],
    });
    await docs.client().getPage(data.path)?.preload();
    return data;
  },
  head: ({ loaderData, params }) => ({
    links: loaderData && [
      { rel: 'alternate', type: 'text/markdown', href: loaderData.markdownUrl },
    ],
    meta:
      loaderData &&
      pageMeta(
        `/docs/${params._splat ?? ''}`,
        `${loaderData.title} | Soundor Prism`,
        loaderData.description,
      ),
  }),
  component: Documentation,
});

function Documentation() {
  const { path, title, description, pageTree } = useFumadocsLoader(Route.useLoaderData());
  // Preloaded by the loader, so `use` doesn't suspend.
  const { body: Content, toc } = use(docs.client().getPage(path)!.load());
  return (
    <DocsLayout {...layoutOptions} links={[demoLink, soundorLink]} tree={pageTree} tabs={false}>
      <DocsPage toc={toc} slots={{ footer: PageFooterWithLegal }}>
        <DocsTitle>{title}</DocsTitle>
        <DocsDescription>{description}</DocsDescription>
        <DocsBody>
          <Content components={{ ...defaultMdxComponents, Downloads }} />
        </DocsBody>
      </DocsPage>
    </DocsLayout>
  );
}

function PageFooterWithLegal(props: ComponentProps<typeof PageFooter>) {
  return (
    <>
      <PageFooter {...props} />
      <PageLegal />
    </>
  );
}
