import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join, sep } from 'node:path';

import { createBuilder, type Plugin } from 'vite';

const file = 'licenses/THIRD-PARTY-NOTICES.txt';
const modules = join(import.meta.dirname, '../node_modules');
const read = (path: string) => readFileSync(path, 'utf8').trim();
const licenseFile =
  /^(?:licen[cs]es?|copying|notices?|copyright|ofl|third[-_ ]?party[-_ ]?(?:notices?(?:text)?|licen[cs]es?)|(?:mit|apache|bsd|un)[-_]?licen[cs]e)(?:$|[-_.])/i;

function notice(root: string) {
  const { name, version } = JSON.parse(read(join(root, 'package.json'))) as {
    name: string;
    version: string;
  };
  const texts = readdirSync(root, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        licenseFile.test(entry.name) &&
        !/\.(?:[cm]?[jt]sx?|json|map)$/i.test(entry.name),
    )
    .map((entry) => entry.name)
    .sort()
    .map((name) => read(join(root, name)))
    .filter(Boolean);
  // Fumadocs UI omits the MIT license shared with Fumadocs Core.
  if (!texts.length && name === 'fumadocs-ui')
    texts.push(read(join(modules, 'fumadocs-core/LICENSE')));
  if (!texts.length) throw new Error(`Missing license text for ${name}@${version}`);

  return [`${name}@${version}`, texts.join('\n\n')] as const;
}

// Only modules kept in client chunks count. The stylesheet is generated
// separately, so include its dependencies explicitly.
export function notices(): Plugin {
  return {
    name: 'soundor:website-notices',
    applyToEnvironment: (env) => env.name === 'client',
    generateBundle(_, bundle) {
      const roots = new Set(
        ['tailwindcss', 'fumadocs-ui'].map((name) => realpathSync(join(modules, name))),
      );
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue;
        for (const [id, info] of Object.entries(chunk.modules)) {
          if (!info.renderedLength || id.startsWith('\0')) continue;
          const parts = id.split('?')[0]!.split(/[\\/]/);
          const index = parts.lastIndexOf('node_modules');
          if (index < 0) continue;
          const length = parts[index + 1]!.startsWith('@') ? 3 : 2;
          roots.add(parts.slice(0, index + length).join(sep));
        }
      }
      const packages = new Map(Array.from(roots, notice));
      const names = [...packages.keys()].sort();
      const sections = names.map(
        (name) => `${name}\n${'='.repeat(name.length)}\n\n${packages.get(name)}`,
      );
      this.emitFile({
        type: 'asset',
        fileName: file,
        source:
          ['Third-party notices: prism.soundor.dev', names.join('\n'), ...sections].join('\n\n') +
          '\n',
      });
    },
    configureServer(server) {
      // Dev has no output chunks. Generate the same notice on demand
      // without prerendering pages or writing into dist/.
      const path = server.config.base + file;
      let pending: ReturnType<typeof devNotice> | undefined;
      server.middlewares.use(async (req, res, next) => {
        if (req.url?.split('?')[0]?.replace(/\/$/, '') !== path) return next();
        try {
          pending ??= devNotice();
          const source = await pending;
          res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }).end(source);
        } catch (error) {
          pending = undefined;
          next(error);
        }
      });
    },
  };
}

async function devNotice() {
  const builder = await createBuilder({
    logLevel: 'error',
    build: { write: false, minify: false, reportCompressedSize: false },
  });
  const result = await builder.build(builder.environments.client!);
  for (const bundle of Array.isArray(result) ? result : [result]) {
    if (!('output' in bundle)) continue;
    const asset = bundle.output.find((item) => item.fileName === file);
    if (asset?.type === 'asset') return asset.source;
  }
  throw new Error(`Client build did not emit ${file}`);
}
