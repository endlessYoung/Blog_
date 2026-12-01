/** Audit the built files that will actually be deployed, without running browser JavaScript. */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { resolve, sep } from 'node:path'

const origin = 'https://endlessyoung.top'
const dist = resolve('docs/.vitepress/dist')
const errors = []
const unescape = (value) => value.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/gs)].map((m) => [m[1].toLowerCase(), unescape(m[3])]))

function outputFile(url) {
  let path = decodeURIComponent(new URL(url, origin).pathname)
  if (path.endsWith('/')) path += 'index.html'
  else if (!/\.[^/]+$/.test(path)) path += '.html'
  const file = resolve(dist, '.' + path)
  if (!file.startsWith(dist + sep)) throw new Error(`URL escapes output directory: ${url}`)
  return file
}

function readPage(url) {
  const file = outputFile(url)
  return existsSync(file) && statSync(file).isFile() ? readFileSync(file, 'utf8') : null
}

function isNoindexHtml(html) {
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] || ''
  const meta = [...head.matchAll(/<meta\b[^>]*>/gi)].map((m) => attrs(m[0]))
  return meta.some((m) => /^(robots|googlebot)$/i.test(m.name || '') && /\b(noindex|none)\b/i.test(m.content || ''))
}

const xml = readFileSync(resolve(dist, 'sitemap.xml'), 'utf8')
const urls = [...xml.matchAll(/<loc>(.*?)<\/loc>/gs)].map((m) => unescape(m[1]))
if (!urls.length) errors.push('Sitemap has no URLs')
if (new Set(urls).size !== urls.length) errors.push('Sitemap has duplicate URLs')

for (const url of urls) {
  const parsed = new URL(url)
  if (parsed.origin !== origin || parsed.search || parsed.hash) errors.push(`Unexpected sitemap URL: ${url}`)
  const html = readPage(url)
  if (html === null) { errors.push(`Missing sitemap target: ${url}`); continue }
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] || ''
  const meta = [...head.matchAll(/<meta\b[^>]*>/gi)].map((m) => attrs(m[0]))
  const robotsMeta = meta.filter((m) => /^(robots|googlebot)$/i.test(m.name || ''))
  if (robotsMeta.length > 1) errors.push(`Duplicate robots meta tag: ${url}`)
  if (robotsMeta.some((m) => /\b(noindex|none)\b/i.test(m.content || ''))) errors.push(`Noindex URL in sitemap: ${url}`)
  if (meta.some((m) => m['http-equiv']?.toLowerCase() === 'refresh')) errors.push(`Redirect URL in sitemap: ${url}`)
  const canonical = [...head.matchAll(/<link\b[^>]*>/gi)].map((m) => attrs(m[0])).filter((m) => m.rel === 'canonical')
  if (canonical.length !== 1 || new URL(canonical[0].href, origin).href !== parsed.href) errors.push(`Canonical mismatch: ${url}`)

  // Verify local OG / Twitter images actually exist in dist (no 404 images).
  for (const m of meta) {
    if ((m.property === 'og:image' || m.name === 'twitter:image') && m.content?.startsWith(origin + '/')) {
      const imgFile = resolve(dist, '.' + decodeURIComponent(new URL(m.content).pathname))
      if (!existsSync(imgFile)) errors.push(`Missing meta image: ${m.content} (from ${url})`)
    }
  }

  // Verify every BreadcrumbList JSON-LD URL exists in dist (no 404 breadcrumbs).
  for (const match of head.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(match[1])
      if (data['@type'] === 'BreadcrumbList' && Array.isArray(data.itemListElement)) {
        for (const item of data.itemListElement) {
          if (typeof item?.item === 'string' && item.item.startsWith(origin)) {
            if (!existsSync(outputFile(item.item))) {
              errors.push(`Broken BreadcrumbList URL: ${item.item} (from ${url})`)
            }
          }
        }
      }
    } catch {
      errors.push(`Invalid JSON-LD on ${url}`)
    }
  }
}

// Every submitted page must be discoverable from real <a href> links starting at home,
// and internal links must use exact canonical URLs (no redirects, no extensionless alternates, no noindex targets).
const queue = [origin + '/']
const queued = new Set([outputFile(queue[0])])
const reached = new Set()
const noindexCache = new Map()
for (let i = 0; i < queue.length; i++) {
  const url = queue[i]
  const file = outputFile(url)
  if (reached.has(file)) continue
  reached.add(file)
  const html = readPage(url)
  if (html === null) continue
  for (const match of html.matchAll(/<a\b[^>]*>/gi)) {
    const href = attrs(match[0]).href
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('javascript:') || href.startsWith('tel:')) continue
    const next = new URL(href, url)
    if (next.origin !== origin) continue
    if (/\.[^/]+$/.test(next.pathname) && !next.pathname.endsWith('.html')) continue
    next.search = ''; next.hash = ''

    const decodedPath = decodeURIComponent(next.pathname)
    // Check for redirect-causing directory links (missing trailing slash) or non-canonical extensionless article links
    if (decodedPath !== '/' && !decodedPath.endsWith('/') && !decodedPath.endsWith('.html')) {
      const dirIndex = resolve(dist, '.' + decodedPath + '/index.html')
      const htmlFile = resolve(dist, '.' + decodedPath + '.html')
      if (existsSync(dirIndex)) {
        errors.push(`Redirect internal link (missing trailing slash): ${next.href} (from ${url})`)
      } else if (existsSync(htmlFile)) {
        errors.push(`Non-canonical internal link (missing .html): ${next.href} (from ${url})`)
      }
    }

    const nextFile = outputFile(next.href)
    if (!existsSync(nextFile)) { errors.push(`Broken internal link: ${next.href} (from ${url})`); continue }

    let targetNoindex = noindexCache.get(nextFile)
    if (targetNoindex === undefined) {
      targetNoindex = isNoindexHtml(readFileSync(nextFile, 'utf8'))
      noindexCache.set(nextFile, targetNoindex)
    }
    if (targetNoindex) {
      errors.push(`Internal link to noindex page: ${next.href} (from ${url})`)
      continue
    }

    if (!queued.has(nextFile)) {
      queued.add(nextFile)
      queue.push(next.href)
    }
  }
}
for (const url of urls) {
  if (!reached.has(outputFile(url))) errors.push(`Sitemap URL has no static link path from home: ${url}`)
}

const robots = readFileSync(resolve(dist, 'robots.txt'), 'utf8')
if (!robots.includes(`Sitemap: ${origin}/sitemap.xml`)) errors.push('robots.txt must reference the production sitemap')
if (readFileSync(resolve(dist, 'CNAME'), 'utf8').trim() !== new URL(origin).hostname) errors.push('CNAME differs from the canonical host')

console.log(`SEO audit: ${urls.length} sitemap URLs, ${reached.size} pages reachable without JavaScript`)
if (errors.length) {
  console.error([...new Set(errors)].slice(0, 60).join('\n'))
  if (new Set(errors).size > 60) console.error(`... and ${new Set(errors).size - 60} more errors`)
  process.exit(1)
}
console.log('audit-seo: ok')
