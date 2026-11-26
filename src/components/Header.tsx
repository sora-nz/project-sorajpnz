import { useEffect, useId, useRef, useState } from 'react';
import { assets, common, Locale } from '../lib/content';
import { localize, routeKey, swapLocale } from '../lib/routes';
import { SocialLinks } from './SocialLinks';

type HeaderProps = {
  locale: Locale;
  path: string;
  languageSwitchHref?: string;
  showContact?: boolean;
};

export function Header({ locale, path, languageSwitchHref, showContact = true }: HeaderProps) {
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        menuButton.current?.focus();
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [open]);
  const t = common[locale];
  const base = routeKey(path);
  const alternateLocale = locale === 'en' ? 'ja' : 'en';
  const alternateLocaleHref = languageSwitchHref ?? swapLocale(path, alternateLocale);
  const contactHref = localize(locale, '/contact');
  const menuLabel = open
    ? locale === 'ja'
      ? 'メニューを閉じる'
      : 'Close menu'
    : locale === 'ja'
      ? 'メニューを開く'
      : 'Open menu';
  const nav = [
    { label: t.home, href: localize(locale), match: '/' },
    { label: t.blog, href: localize(locale, '/blog'), match: '/blog' },
    { label: t.projects, href: localize(locale, '/projects'), match: '/projects' },
    { label: t.links, href: localize(locale, '/links'), match: '/links' }
  ];
  const active = (match: string) => base === match || (match !== '/' && base.startsWith(`${match}/`));

  return (
    <>
      <div id="site-top" className="editorial-page-start" tabIndex={-1} />
      <header className="site-header editorial-header">
        <div className="masthead-shell">
          <a href={localize(locale)} className="masthead-brand" aria-label={locale === 'ja' ? 'SoraJPNZ ホーム' : 'SoraJPNZ home'}>
            <img src={assets.logoMark} alt="" width="32" height="32" decoding="async" />
            <span>{t.name}</span>
          </a>

          <nav className="masthead-nav" aria-label={t.navigation}>
            {nav.map((item) => (
              <a key={item.href} href={item.href} aria-current={active(item.match) ? 'page' : undefined}>
                {item.label}
              </a>
            ))}
          </nav>

          <div className="masthead-actions">
            <a className="masthead-language" href={alternateLocaleHref} hrefLang={alternateLocale} aria-label={locale === 'ja' ? 'Switch to English' : '日本語に切り替える'}>
              <i className="ri-global-line" aria-hidden="true" />
              <span lang="en">{locale === 'ja' ? 'English' : 'Japanese'}</span>
            </a>
            {showContact && (
              <a className="masthead-contact" href={contactHref} aria-current={base === '/contact' ? 'page' : undefined}>
                {t.contact}<i className="ri-arrow-right-up-line" aria-hidden="true" />
              </a>
            )}
            <button ref={menuButton} className="masthead-menu-button" type="button" aria-label={menuLabel} aria-controls={menuId}
              aria-expanded={open} onClick={() => setOpen((value) => !value)}>
              <i className={open ? 'ri-close-line' : 'ri-menu-line'} aria-hidden="true" />
            </button>
          </div>

          <nav className="masthead-mobile-nav" id={menuId} aria-label={t.navigation} hidden={!open}>
            {nav.map((item) => (
              <a key={item.href} href={item.href} aria-current={active(item.match) ? 'page' : undefined} onClick={() => setOpen(false)}>
                {item.label}<i className="ri-arrow-right-line" aria-hidden="true" />
              </a>
            ))}
            {showContact && <a className="masthead-mobile-contact" href={contactHref} aria-current={base === '/contact' ? 'page' : undefined} onClick={() => setOpen(false)}>{t.contact}<i className="ri-arrow-right-up-line" aria-hidden="true" /></a>}
            <SocialLinks placement="header" />
          </nav>
        </div>
      </header>
    </>
  );
}
