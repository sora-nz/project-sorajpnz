import { assets, common, links, Locale } from '../lib/content';
import { localize } from '../lib/routes';
import { SocialLinks } from './SocialLinks';

type FooterProps = {
  locale: Locale;
  showScene?: boolean;
};

export function Footer({ locale, showScene = false }: FooterProps) {
  const t = common[locale];
  const topLabel = locale === 'ja' ? 'ページの先頭へ' : 'Back to top';
  const nav: { label: string; href: string; target?: string }[] = [
    { label: t.home, href: localize(locale) },
    { label: t.blog, href: localize(locale, '/blog') },
    { label: t.projects, href: localize(locale, '/projects') },
    { label: t.links, href: localize(locale, '/links') },
    { label: 'IELTS', href: `${localize(locale)}#ielts`, target: '_self' },
    { label: locale === 'ja' ? '生活費の計算機' : 'Life Reality Calculator', href: localize(locale, '/tools/nz-life-reality-calculator') }
  ];
  const legal = [
    { label: t.privacy, href: localize(locale, '/privacy') },
    { label: t.terms, href: localize(locale, '/terms') },
    { label: t.disclaimer, href: localize(locale, '/disclaimer') },
    { label: t.contact, href: localize(locale, '/contact') }
  ];

  return (
    <footer className="site-footer editorial-footer">
      {showScene && (
        <div className="footer-scene" aria-hidden="true">
          <img src="/assets/home/v0/coast-poster.webp" alt="" width="1920" height="1084" loading="lazy" decoding="async" />
          <svg viewBox="0 0 1000 150" focusable="false" className="footer-scene-wordmark">
            <text x="500" y="142" textAnchor="middle" textLength="970" lengthAdjust="spacingAndGlyphs">SORAJPNZ</text>
          </svg>
        </div>
      )}
      <div className="editorial-footer-inner editorial-footer-grid">
        <div>
          <a className="editorial-footer-brand" href={localize(locale)}>
            <img src={assets.editorialLogoMark} alt="" width="32" height="32" loading="lazy" decoding="async" />
            <span>{t.name}</span>
          </a>
          <p>{t.siteTagline}</p>
        </div>
        <div>
          <h2>{t.navigation}</h2>
          <nav aria-label={t.navigation}>
            {nav.map((item) => (
              <a key={item.href} href={item.href} target={item.target}>
                {item.label}
              </a>
            ))}
          </nav>
        </div>
        <div>
          <h2>{t.legal}</h2>
          <nav aria-label={t.legal}>
            {legal.map((item) => (
              <a key={item.href} href={item.href}>
                {item.label}
              </a>
            ))}
          </nav>
          <a className="editorial-footer-privacy" href={links.privacyEmail}>
            {t.footerPrivacyOfficer}
          </a>
        </div>
        <div>
          <h2>{t.connect}</h2>
          <SocialLinks placement="footer" />
          <a className="editorial-footer-room-link" href={localize(locale, '/links')}>
            <i className="ri-flashlight-line" aria-hidden="true" />
            <span>{locale === 'ja' ? '夜の3D空間（Links）を覗く' : 'Explore the 3D Lamp Room'}</span>
            <i className="ri-arrow-right-line" aria-hidden="true" />
          </a>
        </div>
      </div>
      <div className="editorial-footer-inner editorial-footer-end">
        <p>© 2026 SoraJPNZ. All rights reserved.</p>
        <a href="#site-top" className="editorial-top-link" aria-label={topLabel} title={topLabel}>
          <i className="ri-arrow-up-line" aria-hidden="true" />
        </a>
      </div>
    </footer>
  );
}
