import { appendFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

/** On localhost there is no Netlify to receive a note, so it is written to notes/inbox.txt. */
function inbox() {
  let root;
  const receive = (request, response, next) => {
    if (request.method !== 'POST') return next();
    let body = '';
    request.setEncoding('utf8');
    request.on('data', (chunk) => {
      body += chunk;
      if (body.length > 20000) request.destroy();
    });
    request.on('end', async () => {
      const fields = new URLSearchParams(body);
      const when = new Date().toLocaleString();
      try {
        await mkdir(resolve(root, 'notes'), { recursive: true });
        await appendFile(resolve(root, 'notes/inbox.txt'), `${when}\n${fields.get('note')}\nSigned: ${fields.get('signed') || 'anonymous'}\n\n`);
        console.log('\n  A new note was added to notes/inbox.txt\n');
        response.statusCode = 200;
      } catch (error) {
        console.error(error);
        response.statusCode = 500;
      }
      response.end();
    });
  };
  return {
    name: 'inbox',
    configResolved(config) { root = config.root; },
    configureServer(server) { server.middlewares.use(receive); },
    configurePreviewServer(server) { server.middlewares.use(receive); },
  };
}

/** The style sheet goes below the loading screen, which then shows without waiting for it. */
function stylesBelowOpening() {
  return {
    name: 'styles-below-opening',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const [sheet] = html.match(/\s*<link rel="stylesheet"[^>]*>/) ?? [];
        return sheet ? html.replace(sheet, '').replace('<!--styles-->', sheet.trim()) : html;
      },
    },
  };
}

/**
 * What search engines and link previews need to know. Netlify gives every build the address of the site in URL;
 * without it, as on localhost, only the facts about the person are added.
 */
function findable() {
  const site = process.env.URL?.replace(/\/$/, '');
  const today = new Date().toISOString().slice(0, 10);
  const person = {
    '@type': 'Person',
    name: 'Tarun Chaudhary',
    alternateName: ['Tarun Chaudhary ICE NITJ', 'TaRuN-alt00', 'तरुण चौधरी'],
    description: 'Second-year B.Tech student in Instrumentation and Control Engineering (ICE) at NIT Jalandhar (NITJ)',
    affiliation: {
      '@type': 'CollegeOrUniversity',
      name: 'Dr B R Ambedkar National Institute of Technology Jalandhar',
      alternateName: ['NIT Jalandhar', 'NITJ'],
      url: 'https://www.nitj.ac.in/',
    },
    homeLocation: { '@type': 'Place', name: 'Alwar, Rajasthan, India' },
    knowsAbout: ['Web development', 'JavaScript', 'React', 'Next.js'],
    sameAs: ['https://github.com/TaRuN-alt00', 'https://linkedin.com/in/tarun-chaudhary-486208382', 'https://leetcode.com/u/TITANICX'],
    ...(site && { url: `${site}/`, image: `${site}/textures/tarun.webp` }),
  };
  const page = { '@type': 'ProfilePage', dateModified: today, mainEntity: person };
  // The name Google shows above the link, in place of the bare address.
  const name = { '@type': 'WebSite', name: 'Tarun Chaudhary', alternateName: ['Tarun Chaudhary ICE NITJ', 'Tarun Chaudhary NITJ'], url: `${site}/` };
  const facts = { '@context': 'https://schema.org', '@graph': site ? [name, page] : [page] };
  return {
    name: 'findable',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const lines = [`<script type="application/ld+json">${JSON.stringify(facts)}</script>`];
        if (site) {
          lines.unshift(
            `<link rel="canonical" href="${site}/">`,
            `<meta property="og:url" content="${site}/">`,
            `<meta property="og:image" content="${site}/share.jpg">`,
            '<meta property="og:image:width" content="1200">',
            '<meta property="og:image:height" content="630">',
            '<meta property="og:image:alt" content="Who is Tarun Chaudhary? A man in a felt hat, seen from behind, under a large watching eye">',
            '<meta name="twitter:card" content="summary_large_image">',
          );
        }
        // The description for the preview on claude.ai has no use on the live site.
        const live = site ? html.replace(/<meta name="claude:search"[^>]*>\n/, '') : html;
        return live.replace('<!--findable-->', lines.join('\n'));
      },
    },
    generateBundle() {
      const map = site ? `\nSitemap: ${site}/sitemap.xml\n` : '';
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nAllow: /\n${map}` });
      if (!site) return;
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${site}/</loc><lastmod>${today}</lastmod></url>\n</urlset>\n`,
      });
    },
  };
}

export default defineConfig({
  // Relative URLs, so the build works from a domain root or a sub-folder.
  base: './',
  plugins: [inbox(), stylesBelowOpening(), findable()],
  server: { watch: { ignored: ['**/notes/**'] } },
  build: { target: 'es2022', assetsInlineLimit: 0 },
});
