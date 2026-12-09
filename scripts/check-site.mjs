import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Run after the production build. Browser rendering is checked separately.
const paths = [];
for (const locale of ['ja', 'en']) {
  for (const suffix of ['', '/blog', '/links', '/projects', '/projects/nz-life-reality-calculator', '/projects/nz-japan-relocation', '/projects/rent-radar', '/services', '/contact', '/privacy', '/terms', '/disclaimer', '/tools/nz-life-reality-calculator']) {
    paths.push(`/${locale}${suffix}`);
  }
}
paths.push('/ja/blog/auckland-living-cost-hourly-wage');
paths.push('/ja/blog/first-surfcasting-nz');
const titles = new Set();
for (const path of paths) {
  const html = await readFile(`out${path}/index.html`, 'utf8');
  const noIndex = path.endsWith('/links') || path.includes('/tools/') || path === '/en/blog' || path === '/ja/blog/first-surfcasting-nz';
  assert.ok(html.includes(`content="${noIndex ? 'noindex' : 'index'}, follow"`), `${path}: robots`);
  assert.ok(html.includes(`<link rel="canonical" href="https://sorajpnz.com${path}"`), `${path}: canonical`);
  assert.ok(html.includes(`<meta property="og:url" content="https://sorajpnz.com${path}"`), `${path}: social URL`);
  assert.ok(html.includes(`<html lang="${path.slice(1, 3)}">`), `${path}: language`);
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
  assert.ok(title, `${path}: title`);
  titles.add(title);
  if (path.includes('/blog')) assert.ok(!html.includes('hreflang='), `${path}: no nonexistent translated article`);
  if (path !== '/ja' && path !== '/en') assert.ok(!html.includes('rel="preload" as="image"'), `${path}: no unnecessary hero preload`);
  assert.ok(html.includes('type="module"'), `${path}: application bundle preserved`);
}
assert.ok(titles.size >= 23, 'Expected page-specific titles, not duplicated home metadata');
const sitemap = await readFile('public/sitemap.xml', 'utf8');
assert.ok(!sitemap.includes('/tools/nz-life-reality-calculator'), 'Calculator stays out of sitemap');
assert.ok(!sitemap.includes('auckland-shore-fishing'), 'Private draft stays out of sitemap');
assert.ok(sitemap.includes('/ja/blog/auckland-living-cost-hourly-wage'), 'Existing published note stays included');
assert.ok(!sitemap.includes('/blog/first-surfcasting-nz'), 'New video note waits for review before indexing');
for (const locale of ['ja', 'en']) assert.ok(sitemap.includes(`/${locale}/projects/nz-life-reality-calculator`));
const headers = await readFile('public/_headers', 'utf8');
assert.ok(headers.includes('/ja/blog/first-surfcasting-nz\n  X-Robots-Tag: noindex, follow'));
for (const locale of ['en', 'ja']) {
  assert.ok(headers.includes(`/${locale}/tools/nz-life-reality-calculator\n  X-Robots-Tag: noindex, follow`));
}
const css = await readFile('src/styles.css', 'utf8');
assert.match(css, /\.reveal-on-scroll\s*\{[^}]*opacity:\s*1;/, 'Observer cannot hide essential content');
assert.ok(css.includes('prefers-reduced-motion: reduce'));
const [home, hero, sections, phone] = await Promise.all([
  'src/pages/Home.tsx', 'src/components/home/HomeHero.tsx',
  'src/components/home/HomeSections.tsx', 'src/components/home/HeroCalculatorPreview.tsx'
].map((path) => readFile(path, 'utf8')));
assert.ok(home.includes("ja: ['about', 'projects', 'videos', 'ielts', 'notes', 'contact']"));
assert.ok(home.includes("en: ['about', 'projects', 'ielts', 'notes', 'videos', 'contact']"));
assert.ok(home.includes('useRecentVideos(homeVideoFallback)'), 'Home still supports ongoing updates with a known fallback');
assert.ok(hero.includes('assets.homeCoastPoster') && hero.includes('fetchPriority="high"'));
assert.match(hero, /<h1 className="hero-title" id="home-heading" lang="en">/);
assert.ok(hero.includes('<span className="hero-line">Life, measured clearly</span>'));
assert.ok(hero.includes('<span className="hero-line"><span className="hero-ampersand">&amp;</span> built with care.</span>'));
assert.ok(phone.includes('calculateNzLifeReality(') && phone.includes('type="range"') && phone.includes('htmlFor='));
assert.ok(phone.includes("localize(locale, '/tools/nz-life-reality-calculator')") && !/localStorage|sessionStorage|<dialog|fetch\(/.test(phone));
assert.ok(sections.includes('.slice(0, 3)') && sections.includes('homeVideoFallback'));
assert.ok(sections.includes('blog.ja.latestNote') && sections.includes('hrefLang="ja"') && sections.includes('In Japanese'));
assert.ok(sections.includes("localize(locale, '/blog')") && !/shore-fishing|rentRadar|rent-radar/.test(sections));
assert.ok(sections.includes('links.support'), 'Home has an optional support link');
const videoNote = await readFile('src/pages/VideoFieldNote.tsx', 'utf8');
assert.ok(videoNote.includes('surfcastingVideo') && !videoNote.includes('latestVideo'), 'The companion stays pinned to its original video');
for (const locale of ['ja', 'en']) {
  const html = await readFile(`out/${locale}/index.html`, 'utf8');
  assert.ok(html.includes('rel="preload" as="image" href="/assets/home/v0/coast-real-poster.avif"'), 'Home preloads its actual hero');
  assert.ok(!html.includes('/assets/homepage1.jpg'), 'Home does not preload a retired hero');
}
const content = await readFile('src/lib/content.ts', 'utf8');
assert.ok(content.includes('NZ生活8年目の実感から、暮らしの判断ツールと日々の記録を置いています。'));
assert.ok(content.includes('Practical decision tools, data projects, and everyday coastal life with Thea.'));
assert.ok(content.includes("support: 'https://buymeacoffee.com/sorajpnz'"), 'Only the supplied support URL is used');
const theaProfile = 'https://www.superprof.co.nz/celta-tefl-certified-spent-years-helping-students-ace-the-ielts-band-score-recent-ielts-take-academic-and.html';
assert.ok(content.includes(`theaSuperprof: '${theaProfile}'`), 'Thea uses the supplied public profile URL');
const tutoring = sections.match(/<section id="ielts"[\s\S]*?<\/section>/)?.[0];
assert.ok(tutoring && tutoring.includes('id="ielts-heading"') && tutoring.includes('lesson.destination.href'), 'Tutoring has a heading and centralized destination');
assert.ok(tutoring.includes("'_blank'") && tutoring.includes("'noopener noreferrer'"), 'Tutoring link safely opens the external profile');
assert.ok(content.includes('レッスンは英語（基本60分）') && content.includes('Typically 60 minutes in English'));
assert.ok(content.includes('Student Passの利用料は授業料と別') && content.includes('Student Pass fee is separate from lesson fees'));
assert.ok(content.includes('初回は30分の無料体験レッスン') && content.includes('Free 30-minute introductory lesson'));
assert.ok(!sections.includes('soraService') && sections.includes('links.linkedin'), 'Sora work enquiries are on Contact, not a service card');
assert.ok(['Listening', 'Reading', 'Writing', 'Speaking'].every((skill) => sections.includes(`label: '${skill}'`)));
assert.ok(!/<form\b|<iframe\b|<script\b|localStorage|sessionStorage/.test(tutoring), 'Tutoring adds no booking form, embed, tracking or storage');
assert.match(tutoring, /<img src=\{assets\.homeTheaPortrait\} alt=\{lesson\.portraitAlt\} width=\{360\} height=\{480\} loading="lazy"/,
  'Both Home locales include a local portrait with localized alt text and reserved dimensions');
const portrait = await readFile('public/assets/home/v0/thea-ielts-portrait.webp');
assert.equal(portrait.toString('ascii', 0, 4), 'RIFF');
assert.equal(portrait.toString('ascii', 8, 12), 'WEBP');
for (let offset = 12; offset + 8 <= portrait.length;) {
  const chunk = portrait.toString('ascii', offset, offset + 4);
  assert.ok(chunk !== 'EXIF' && chunk !== 'XMP ', 'The public portrait does not include personal camera metadata');
  const size = portrait.readUInt32LE(offset + 4);
  offset += 8 + size + size % 2;
}
for (const match of content.matchAll(/footerPrivacyOfficer: '([^']+)'/g)) {
  assert.ok(match[1].includes('privacy@sorajpnz.com'), 'Privacy email remains available');
  assert.ok(!match[1].includes('Sora Oya'), 'Privacy contact does not display a personal name');
}
assert.ok(content.includes('NZで暮らす国際カップルの日常、釣り、スピアフィッシング'));
assert.ok(content.includes('Everyday life as an international couple in New Zealand'));
for (const file of ['src/pages/Home.tsx', 'src/pages/Projects.tsx', 'src/components/Footer.tsx']) {
  const source = await readFile(file, 'utf8');
  assert.ok(!source.includes('/services'), `${file}: no service promotion`);
}
const services = await readFile('src/pages/Services.tsx', 'utf8');
assert.ok(!services.includes('servicePilot') && !services.includes('NZ$650'), 'Service offer removed');
assert.ok(content.includes('現在、個別の制作サービスは募集していません。'));
console.log(`PASS: ${paths.length} static routes, page-specific SEO, index policy and visibility guardrails`);
console.log('PASS: privacy contact, bilingual YouTube copy and deferred-service guardrails');
