/**
 * Post-build prerender: render each public route to static HTML so crawlers
 * (Google, and especially Facebook/Telegram which don't run JS) get real
 * content and <title>/<meta>/OG tags. Also writes sitemap.xml.
 *
 * Pipeline (wired into `npm run build`):
 *   tsc -b && vite build && node scripts/prerender.mjs
 *
 * Output in dist/:
 *   app.html             the untouched SPA shell; .htaccess serves it for every URL
 *                        without its own file (never the prerendered homepage)
 *   <route>/index.html   one per public route, only if the page really loaded
 *   sitemap.xml          the routes written above
 *
 * API calls of the rendered pages go through Node: the browser runs on a localhost
 * origin that the API's CORS rules reject. Only GET passes, so a build never
 * counts as an article view.
 *
 * Env:
 *   VITE_SITE_URL     public site origin for sitemap/canonical (default https://vyroste.com.ua)
 *   VITE_API_URL      API origin (default http://localhost:8000)
 *   PRERENDER_STRICT  "1" (CI): exit 1 when puppeteer or the API is unavailable, a main
 *                     page fails, or over 10% of the rest do — so nothing gets deployed.
 *                     Otherwise problems are warnings and the SPA still works.
 */
import { createServer } from 'node:http'
import { copyFile, readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DIST = join(__dirname, '..', 'dist')
const SITE = process.env.VITE_SITE_URL ?? 'https://vyroste.com.ua'
const API = process.env.VITE_API_URL ?? 'http://localhost:8000'
const PORT = 4178

const STRICT = process.env.PRERENDER_STRICT === '1'
const CONCURRENCY = 4

// Only pages a guest can open. (/pricing needs a login: it would render the login form.)
const STATIC_ROUTES = ['/', '/about', '/contact', '/blog', '/knowledge', '/map', '/shop']

const PIXEL = Buffer.from('R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==', 'base64')

function warn(msg) { console.warn(`[prerender] ${msg}`) }

/** A problem that must stop a CI deploy but not a local build. */
function fail(msg) {
  warn(msg)
  if (STRICT) process.exitCode = 1
}

// Every page asks for the same categories and lists, so each URL is fetched once.
const apiCache = new Map()
function apiGet(url) {
  if (!apiCache.has(url)) {
    apiCache.set(url, (async () => {
      for (let attempt = 1; ; attempt++) {
        try {
          const r = await fetch(url, {
            headers: { 'X-Prerender': '1' }, signal: AbortSignal.timeout(20000),
          })
          if (r.status >= 500 && attempt < 3) throw new Error(`HTTP ${r.status}`)
          return { status: r.status, body: await r.text() }
        } catch (e) {
          if (attempt >= 3) return { status: 503, body: JSON.stringify({ detail: e.message }) }
          await new Promise(res => setTimeout(res, attempt * 1000))
        }
      }
    })())
  }
  return apiCache.get(url)
}

async function fetchJson(path) {
  const r = await apiGet(`${API}${path}`)
  if (r.status !== 200) throw new Error(`${path}: HTTP ${r.status}`)
  return JSON.parse(r.body)
}

/** Blog posts, articles and products as { path, title }; `title` proves the page loaded. */
async function dynamicRoutes() {
  const routes = []
  const posts = await fetchJson('/api/blog/posts')
  routes.push(...posts.map(p => ({ path: `/blog/${p.id}`, title: p.title })))
  const arts = await fetchJson('/api/knowledge/articles')
  routes.push(...arts.filter(a => a.slug).map(a => ({ path: `/knowledge/${a.slug}`, title: a.title })))
  // Shop products are paginated (max 60 per page).
  for (let page = 1; page <= 50; page++) {
    const res = await fetchJson(`/api/shop/products?per_page=60&page=${page}`)
    routes.push(...res.items.map(p => ({ path: `/shop/${p.id}`, title: p.title })))
    if (res.items.length === 0 || page * 60 >= res.total) break
  }
  return routes
}

/** Minimal static file server over dist/ with SPA fallback to index.html. */
function startServer(indexHtml) {
  const types = {
    '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.json': 'application/json', '.ico': 'image/x-icon', '.webp': 'image/webp',
  }
  return new Promise(resolve => {
    const server = createServer(async (req, res) => {
      try {
        const urlPath = decodeURIComponent((req.url || '/').split('?')[0])
        const filePath = join(DIST, urlPath)
        // Only real files with an extension in the last path segment are served
        // from disk. Route folders that prerender already wrote (dist/blog/…)
        // must still get the SPA shell, not be read as files.
        const name = urlPath.slice(urlPath.lastIndexOf('/') + 1)
        const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')) : ''
        if (ext && existsSync(filePath) && statSync(filePath).isFile()) {
          res.writeHead(200, { 'Content-Type': types[ext] ?? 'application/octet-stream' })
          res.end(await readFile(filePath))
          return
        }
        res.writeHead(200, { 'Content-Type': 'text/html' })
        res.end(indexHtml)   // SPA fallback so the router renders the route
      } catch (e) {
        res.writeHead(500)
        res.end(String(e))
      }
    })
    server.listen(PORT, () => resolve(server))
  })
}

/** Route the page's traffic: API through Node, no images, nothing that writes. */
async function intercept(req) {
  const url = req.url()
  if (url.startsWith(`${API}/`)) {
    if (req.method() !== 'GET') return req.respond({ status: 204, headers: { 'Access-Control-Allow-Origin': '*' } })
    const r = await apiGet(url)
    return req.respond({
      status: r.status, contentType: 'application/json; charset=utf-8',
      headers: { 'Access-Control-Allow-Origin': '*' }, body: r.body,
    })
  }
  if (req.resourceType() === 'image') return req.respond({ status: 200, contentType: 'image/gif', body: PIXEL })
  if (url.startsWith(`http://localhost:${PORT}/`) || url.startsWith('data:') || url.startsWith('blob:')) return req.continue()
  return req.abort()
}

/** Render one route; throws unless the page shows its real content. */
async function renderRoute(browser, { path, title }) {
  const page = await browser.newPage()
  try {
    await page.setViewport({ width: 1280, height: 900 })
    await page.setRequestInterception(true)
    page.on('request', req => { intercept(req).catch(() => {}) })
    const failedCalls = []
    page.on('response', res => {
      if (res.url().startsWith(`${API}/`) && res.status() >= 400) failedCalls.push(`${res.status()} ${res.url().slice(API.length)}`)
    })
    await page.goto(`http://localhost:${PORT}${path}`, { waitUntil: 'networkidle0', timeout: 30000 })
    if (failedCalls.length) throw new Error(`API errors: ${failedCalls.join(', ')}`)

    const seo = await page.evaluate(() => ({
      canonical: document.querySelector('link[rel="canonical"]')?.href,
      title: document.title,
    }))
    if (!seo.canonical) throw new Error('page has no <Seo> tags')
    if (title && !seo.title.includes(title.trim().replace(/\s+/g, ' '))) throw new Error(`unexpected title «${seo.title}»`)

    // The app adds its own tags again when it starts, so mark these as replaceable
    // (see components/Seo.tsx) and keep a single <title>.
    await page.evaluate(() => {
      document.head.querySelectorAll('title').forEach((el, i) => { if (i > 0) el.remove() })
      document.head
        .querySelectorAll('title, meta[name="description"], meta[property^="og:"], meta[name^="twitter:"], link[rel="canonical"]')
        .forEach(el => el.setAttribute('data-static-seo', ''))
    })
    return await page.content()
  } finally {
    await page.close()
  }
}

async function main() {
  if (!existsSync(join(DIST, 'index.html'))) {
    fail('dist/index.html missing — run `vite build` first. Skipping.')
    return
  }
  // A second run over the same dist/ must not take the prerendered homepage for the shell.
  if (!existsSync(join(DIST, 'app.html'))) await copyFile(join(DIST, 'index.html'), join(DIST, 'app.html'))

  let puppeteer
  try {
    puppeteer = (await import('puppeteer')).default
  } catch {
    fail('puppeteer not installed — skipping prerender (SPA still works).')
    return
  }

  let routes = STATIC_ROUTES.map(path => ({ path }))
  try {
    routes.push(...(await dynamicRoutes()))
  } catch (e) {
    fail(`API at ${API} unavailable (${e.message}) — only pages that don't need it are prerendered.`)
  }
  routes = [...new Map(routes.map(r => [r.path, r])).values()]

  const indexHtml = await readFile(join(DIST, 'app.html'), 'utf-8')
  const server = await startServer(indexHtml)

  let browser
  try {
    browser = await puppeteer.launch({ args: ['--no-sandbox'] })
  } catch (e) {
    fail(`could not launch browser (${e.message}) — skipping prerender.`)
    server.close()
    return
  }

  const written = new Set()
  const failed = []
  const queue = [...routes]
  async function worker() {
    for (let route = queue.shift(); route; route = queue.shift()) {
      try {
        const html = await renderRoute(browser, route).catch(() => renderRoute(browser, route))   // one retry
        const outDir = route.path === '/' ? DIST : join(DIST, route.path)
        await mkdir(outDir, { recursive: true })
        await writeFile(join(outDir, 'index.html'), html, 'utf-8')
        written.add(route.path)
      } catch (e) {
        warn(`failed ${route.path}: ${e.message}`)
        failed.push(route.path)
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))

  // Only pages that rendered are listed: the sitemap must not point at broken ones.
  const urls = routes.filter(r => written.has(r.path))
    .map(r => `  <url><loc>${SITE}${encodeURI(r.path)}</loc></url>`)
    .join('\n')
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
  await writeFile(join(DIST, 'sitemap.xml'), sitemap, 'utf-8')

  await browser.close()
  server.close()
  console.log(`[prerender] ${written.size}/${routes.length} routes prerendered + sitemap.xml written`)

  const mainFailed = failed.filter(p => STATIC_ROUTES.includes(p))
  if (mainFailed.length) fail(`main pages failed: ${mainFailed.join(', ')}`)
  else if (failed.length > routes.length * 0.1) fail(`${failed.length} of ${routes.length} pages failed`)
}

main().catch(e => fail(e.stack ?? e.message))
