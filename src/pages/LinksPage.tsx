import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { assets, common, links, linksPage, type Locale, seo, socialLinks } from '../lib/content';
import { localize, swapLocale } from '../lib/routes';
import { pageJsonLd, useMeta } from '../lib/useMeta';
import './LinksPage.css';

type LinksPageProps = {
  locale: Locale;
  path: string;
};

type LinkItem = {
  key: string;
  label: string;
  href: string;
  icon: string;
  external?: boolean;
  featured?: boolean;
  note?: string;
};

const zones = ['media', 'work', 'contact'] as const;
type Zone = (typeof zones)[number];
type Directory = Zone | 'all';

const zoneIcons: Record<Zone, string> = {
  media: 'ri-play-circle-line',
  work: 'ri-book-open-line',
  contact: 'ri-mail-line'
};

function renderLink(item: LinkItem) {
  return (
    <li key={item.key}>
      <a className={`editing-link${item.featured ? ' editing-link--featured' : ''}`} href={item.href}
        target={item.external ? '_blank' : undefined} rel={item.external ? 'noopener noreferrer' : undefined}>
        <i className={item.icon} aria-hidden="true" />
        <span><strong>{item.label}</strong>{item.note && <small>{item.note}</small>}</span>
        {item.external && <i className="ri-external-link-line" aria-hidden="true" />}
      </a>
    </li>
  );
}

export function LinksPage({ locale, path }: LinksPageProps) {
  const l = linksPage[locale];
  const c = common[locale];
  const copy = l.room;
  const meta = seo[locale].links;
  const base = localize(locale);
  const [entered, setEntered] = useState(false);
  const [directory, setDirectory] = useState<Directory | null>(null);
  const [litZone, setLitZone] = useState<Zone | null>(null);
  const scene = useRef<HTMLDivElement>(null);
  const lighting = useRef<HTMLDivElement>(null);
  const entryButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const dwell = useRef<number | undefined>(undefined);
  const aimedZone = useRef<Zone | null>(null);
  const openedZone = useRef<Zone | null>(null);
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const groups: Record<Zone, LinkItem[]> = {
    media: socialLinks.filter((item) => item.href && item.showOnLinks).map((item) => ({
      key: item.id,
      label: item.id === 'youtube' ? l.youtubeCta : item.label,
      href: item.href,
      icon: item.icon,
      external: true,
      featured: item.id === 'youtube',
      note: item.role[locale]
    })),
    work: [
      { key: 'calculator', label: l.calculatorCta, href: `${base}/tools/nz-life-reality-calculator`, icon: 'ri-calculator-line', note: l.calculatorNote },
      { key: 'blog', label: l.blogCta, href: `${base}/blog`, icon: 'ri-article-line', note: l.blogNote },
      { key: 'projects', label: l.projectsCta, href: `${base}/projects`, icon: 'ri-folder-chart-line', note: l.projectsNote }
    ],
    contact: [
      { key: 'contact', label: l.contactCta, href: `${base}/contact`, icon: 'ri-mail-line', note: l.contactNote },
      { key: 'support', label: copy.support, href: links.support, icon: 'ri-cup-line', external: true, note: 'Buy Me a Coffee' }
    ]
  };

  const objects = {
    media: (
      <span className="editing-room__monitor" aria-hidden="true">
        <span className="editing-room__monitor-screen"><img src={assets.blogHero} alt="" decoding="async" draggable={false} /></span>
        <span className="editing-room__monitor-timeline" />
      </span>
    ),
    work: (
      <span className="editing-room__notebook" aria-hidden="true">
        <span className="editing-room__notebook-page" />
        <span className="editing-room__notebook-page"><img src={locale === 'ja' ? assets.calculatorJa : assets.calculator} alt="" decoding="async" draggable={false} /></span>
      </span>
    ),
    contact: (
      <span className="editing-room__radio" aria-hidden="true">
        <span className="editing-room__radio-display" />
        <span className="editing-room__radio-speaker" />
      </span>
    )
  };

  useMeta({
    locale,
    path,
    title: meta.title,
    description: meta.description,
    image: assets.logoFull,
    noIndex: true,
    jsonLd: pageJsonLd(locale, path, meta.title, meta.description)
  });

  useEffect(() => () => window.clearTimeout(dwell.current), []);

  useEffect(() => {
    if (directory && drawer.current && !drawer.current.open) drawer.current.showModal();
  }, [directory]);

  function stopDwell() {
    window.clearTimeout(dwell.current);
    dwell.current = undefined;
  }

  function openDirectory(next: Directory) {
    stopDwell();
    if (next !== 'all') openedZone.current = next;
    setDirectory(next);
  }

  function moveLight(x: number, y: number) {
    const bounds = scene.current?.getBoundingClientRect();
    if (!bounds || !lighting.current) return;
    lighting.current.style.setProperty('--light-x', `${x - bounds.left}px`);
    lighting.current.style.setProperty('--light-y', `${y - bounds.top}px`);
  }

  function aimLight(event: PointerEvent<HTMLDivElement>) {
    if (!entered || directory || !event.isPrimary) return;
    const { clientX, clientY } = event;
    moveLight(clientX, clientY);

    if (press.current && Math.hypot(clientX - press.current.x, clientY - press.current.y) > 10) {
      press.current.moved = true;
    }

    const object = document.elementFromPoint(clientX, clientY)?.closest<HTMLButtonElement>('button[data-room-zone]');
    const next = (object?.dataset.roomZone as Zone | undefined) ?? null;
    if (next === aimedZone.current) return;

    stopDwell();
    aimedZone.current = next;
    setLitZone(next);
    if (next !== openedZone.current) openedZone.current = null;
    if (next && next !== openedZone.current) {
      dwell.current = window.setTimeout(() => openDirectory(next), 650);
    }
  }

  function setLight(on: boolean) {
    stopDwell();
    aimedZone.current = null;
    openedZone.current = null;
    setLitZone(null);
    lighting.current?.style.removeProperty('--light-x');
    lighting.current?.style.removeProperty('--light-y');
    setEntered(on);
    window.requestAnimationFrame(() => (on ? scene.current : entryButton.current)?.focus({ preventScroll: true }));
  }

  return (
    <main className="editing-room" data-entered={entered} aria-label={l.title}>
      <div className="editing-room__scene" ref={scene} tabIndex={-1}
        onPointerMove={aimLight}
        onPointerDown={(event) => {
          if (!entered || !event.isPrimary) return;
          press.current = { x: event.clientX, y: event.clientY, moved: false };
          aimLight(event);
        }}
        onPointerUp={(event) => { if (event.pointerType !== 'mouse') stopDwell(); }}
        onPointerCancel={() => { press.current = null; aimedZone.current = null; stopDwell(); }}
        onPointerLeave={() => { aimedZone.current = null; stopDwell(); }}
        onClickCapture={(event) => {
          if (event.detail && press.current?.moved) {
            event.preventDefault();
            event.stopPropagation();
          }
          press.current = null;
        }}>
        <div className="editing-room__window" aria-hidden="true">
          <img src={assets.aucklandHarbour} alt="" width="1024" height="768" decoding="async" draggable={false} />
        </div>
        <div className="editing-room__desk" aria-hidden="true" />
        <div className="editing-room__lamp" aria-hidden="true"><span /></div>
        <div className="editing-room__objects" inert={!entered}>
          {zones.map((zone) => (
            <button type="button" key={zone} className={`editing-room__object editing-room__object--${zone}`}
              data-room-zone={zone} data-lit={litZone === zone} aria-haspopup="dialog" aria-controls="editing-room-links"
              onClick={() => openDirectory(zone)}
              onFocus={(event) => {
                if (!event.currentTarget.matches(':focus-visible')) return;
                const bounds = event.currentTarget.getBoundingClientRect();
                moveLight(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
                setLitZone(zone);
              }}>
              {objects[zone]}
              <span className="editing-room__marker"><i className={zoneIcons[zone]} aria-hidden="true" />{copy[zone]}</span>
            </button>
          ))}
        </div>
        <div className="editing-room__lighting" ref={lighting} aria-hidden="true" />
      </div>

      <header className="editing-room__bar">
        <a className="editing-room__brand" href={base} aria-label={`SoraJPNZ ${c.home}`}>
          <img src={assets.logoMark} alt="" width="32" height="32" /><span>SoraJPNZ</span>
        </a>
        <div className="editing-room__nav">
          <button type="button" onClick={() => openDirectory('all')} aria-haspopup="dialog" aria-controls="editing-room-links">
            <i className="ri-list-unordered" aria-hidden="true" />{copy.all}
          </button>
          <a href={swapLocale(path, locale === 'en' ? 'ja' : 'en')} lang={locale === 'en' ? 'ja' : 'en'}>
            {locale === 'ja' ? 'English' : '日本語'}
          </a>
        </div>
      </header>

      <section className={`editing-room__entry${entered ? ' editing-room__entry--entered' : ''}`}>
        <p className="editing-room__place" hidden={entered}>{l.eyebrow}</p>
        <h1>{copy.title}</h1>
        <p hidden={entered}>{copy.intro}</p>
        <button type="button" ref={entryButton} hidden={entered} onClick={() => setLight(true)}>
          <i className="ri-flashlight-line" aria-hidden="true" />{copy.turnOn}
        </button>
      </section>

      <footer className="editing-room__footer" hidden={!entered}>
        <p>{copy.aimHint}</p>
        <button type="button" onClick={() => setLight(false)}><i className="ri-flashlight-line" aria-hidden="true" />{copy.turnOff}</button>
      </footer>

      <dialog className="editing-room__drawer" id="editing-room-links" ref={drawer} aria-labelledby="editing-room-drawer-title"
        onClose={() => { stopDwell(); setDirectory(null); }}
        onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
        <header className="editing-room__drawer-header">
          <h2 id="editing-room-drawer-title">{directory && directory !== 'all' ? copy[directory] : copy.all}</h2>
          <button type="button" autoFocus aria-label={copy.close} onClick={() => drawer.current?.close()}>×</button>
        </header>
        <div className="editing-room__drawer-body">
          {directory === 'all' && <p>{l.intro}</p>}
          {(directory && directory !== 'all' ? [directory] : zones).map((zone) => (
            <section key={zone} aria-label={copy[zone]}>
              {directory === 'all' && <h3>{copy[zone]}</h3>}
              <ul>{groups[zone].map(renderLink)}</ul>
            </section>
          ))}
          {directory === 'all' && <footer><a href={base}>{c.home}</a><a href={`${base}/privacy`}>{c.privacy}</a></footer>}
        </div>
      </dialog>
    </main>
  );
}
