import { useEffect, useMemo, useRef, useState } from 'react';
import type { LampEngineController, LampSheetCategory } from '../components/links/LinksLampEngine';
import {
  assets,
  common,
  homeIeltsLessons,
  links,
  linksPage,
  projects,
  seo,
  socialLinks,
  type Locale
} from '../lib/content';
import { localize, swapLocale } from '../lib/routes';
import { pageJsonLd, useMeta } from '../lib/useMeta';
import './LinksPage.css';

type LinksPageProps = {
  locale: Locale;
  path: string;
};

interface DestinationCard {
  id: string;
  category: 'videos' | 'tools' | 'notes';
  tag: string;
  title: string;
  copy: string;
  detail: string;
  href: string;
  displayUrl: string;
  cta: string;
  image: string;
  imageAlt: string;
  external?: boolean;
}

const FONT_LINK_ID = 'sorajpnz-links-lamp-fonts';
const FONT_HREF =
  'https://fonts.googleapis.com/css2?family=Unbounded:wght@500;800&family=Zen+Kaku+Gothic+New:wght@500;700&family=M+PLUS+1+Code:wght@400;500&display=swap';

export function LinksPage({ locale, path }: LinksPageProps) {
  const ja = locale === 'ja';
  const l = linksPage[locale];
  const c = common[locale];
  const p = projects[locale];
  const ielts = homeIeltsLessons[locale];
  const meta = seo[locale].links;
  const base = localize(locale);

  useMeta({
    locale,
    path,
    title: meta.title,
    description: meta.description,
    image: assets.logoFull,
    noIndex: true,
    jsonLd: pageJsonLd(locale, path, meta.title, meta.description)
  });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement>(null);
  const gateRef = useRef<HTMLButtonElement>(null);
  const readRef = useRef<HTMLDivElement>(null);
  const meterRef = useRef<HTMLDivElement>(null);
  const meterNameRef = useRef<HTMLSpanElement>(null);
  const meterBarRef = useRef<HTMLElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<LampEngineController | null>(null);
  const initialLocaleRef = useRef<Locale>(locale);

  const [gatePhase, setGatePhase] = useState<'hidden' | 'ready' | 'leaving' | 'gone'>('hidden');
  const [hudHidden, setHudHidden] = useState(true);
  const [tipDimmed, setTipDimmed] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [activeCategory, setActiveCategory] = useState<LampSheetCategory>('all');
  const [dialogState, setDialogState] = useState<{ framed: boolean; open: boolean }>({ framed: false, open: false });
  const [fallbackMode, setFallbackMode] = useState(false);
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [finePointer, setFinePointer] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setFinePointer(window.matchMedia('(pointer: fine)').matches);
    }
  }, []);

  useEffect(() => {
    engineRef.current?.setLocale(locale);
  }, [locale]);

  useEffect(() => {
    if (!document.getElementById(FONT_LINK_ID)) {
      const linkEl = document.createElement('link');
      linkEl.id = FONT_LINK_ID;
      linkEl.rel = 'stylesheet';
      linkEl.href = FONT_HREF;
      document.head.appendChild(linkEl);
    }

    document.documentElement.classList.add('links-lamp-lock');
    document.body.classList.add('links-lamp-lock');

    let cancelled = false;
    let instance: LampEngineController | null = null;

    void import('../components/links/LinksLampEngine').then(({ createLinksLampEngine }) => {
      if (cancelled || !canvasRef.current || !fxCanvasRef.current) return;
      instance = createLinksLampEngine(
        {
          canvas: canvasRef.current,
          fxCanvas: fxCanvasRef.current,
          gateEl: gateRef.current,
          readEl: readRef.current,
          meterEl: meterRef.current,
          meterNameEl: meterNameRef.current,
          meterBarEl: meterBarRef.current,
          dialogEl: dialogRef.current,
          headerEl: headerRef.current
        },
        {
          onPrepareCategory: (cat) => {
            setActiveCategory(cat);
            sheetRef.current?.scrollTo({ top: 0 });
          },
          onDialogState: (st) => setDialogState(st),
          onHudHidden: (hidden) => setHudHidden(hidden),
          onGatePhase: (phase) => setGatePhase(phase),
          onTipDimmed: () => setTipDimmed(true),
          onSoundChange: (on) => setSoundOn(on),
          onFallbackMode: () => {
            setFallbackMode(true);
            setGatePhase('gone');
            setHudHidden(true);
            setActiveCategory('all');
            setDialogState({ framed: true, open: true });
          }
        },
        {
          locale: initialLocaleRef.current,
          logoMarkUrl: assets.logoMark
        }
      );
      engineRef.current = instance;
      gateRef.current?.focus();
    });

    return () => {
      cancelled = true;
      instance?.destroy();
      engineRef.current = null;
      document.documentElement.classList.remove('links-lamp-lock');
      document.body.classList.remove('links-lamp-lock');
    };
  }, []);

  const cards: DestinationCard[] = useMemo(() => {
    const findSocial = (id: (typeof socialLinks)[number]['id']) => socialLinks.find((item) => item.id === id);
    const yt = findSocial('youtube');
    const ig = findSocial('instagram');
    const tt = findSocial('tiktok');
    const fb = findSocial('facebook');

    return [
      {
        id: 'youtube',
        category: 'videos',
        tag: 'YOUTUBE',
        title: l.youtubeCta,
        copy: yt?.role[locale] ?? '',
        detail: ja
          ? 'AucklandでのTheaとの暮らし、岸釣りやスピアフィッシング、NZ生活のリアルを長尺Vlogで発信しているメインチャンネルです。'
          : 'Main long-form channel sharing everyday Auckland life with Thea, shore fishing, spearfishing, and honest slices of New Zealand life.',
        href: yt?.href ?? links.youtube,
        displayUrl: 'youtube.com/@sorajpnz',
        cta: ja ? 'YouTubeへ' : 'WATCH',
        image: assets.blogHero,
        imageAlt: ja ? 'NZの海辺で釣りをする様子' : 'Coastal fishing in New Zealand',
        external: true
      },
      {
        id: 'instagram',
        category: 'videos',
        tag: 'INSTAGRAM',
        title: 'Instagram · @sorajpnz',
        copy: ig?.role[locale] ?? '',
        detail: ja
          ? '海辺の風景、日々の短いリール、YouTube更新のお知らせを投稿しています。'
          : 'Short reels from the coast, everyday moments in Auckland, and new video updates.',
        href: ig?.href ?? 'https://www.instagram.com/sorajpnz',
        displayUrl: 'instagram.com/sorajpnz',
        cta: ja ? 'ひらく' : 'OPEN',
        image: assets.blogSnapperWharf,
        imageAlt: ja ? '桟橋での釣りの記録写真' : 'Wharf fishing moment in New Zealand',
        external: true
      },
      {
        id: 'tiktok',
        category: 'videos',
        tag: 'TIKTOK',
        title: 'TikTok · @sorajpnz',
        copy: tt?.role[locale] ?? '',
        detail: ja
          ? '釣りや国際カップルの日常のワンシーンをテンポよく縦動画でまとめています。'
          : 'Quick vertical clips from fishing trips and international-couple life in New Zealand.',
        href: tt?.href ?? 'https://www.tiktok.com/@sorajpnz',
        displayUrl: 'tiktok.com/@sorajpnz',
        cta: ja ? 'ひらく' : 'OPEN',
        image: assets.blogOceanFloat,
        imageAlt: ja ? 'ニュージーランドの海の記録' : 'Ocean scene in New Zealand',
        external: true
      },
      {
        id: 'facebook',
        category: 'videos',
        tag: 'FACEBOOK',
        title: 'Facebook · SoraJPNZ',
        copy: fb?.role[locale] ?? '',
        detail: ja
          ? 'NZ生活の近況や動画・記事の更新をコミュニティ向けに共有しています。'
          : 'Community updates, video shares, and New Zealand life posts.',
        href: fb?.href ?? 'https://www.facebook.com/sorajpnz',
        displayUrl: 'facebook.com/sorajpnz',
        cta: ja ? 'ひらく' : 'OPEN',
        image: assets.westCoastRocks,
        imageAlt: ja ? 'Auckland西海岸の岩場と海' : 'West coast rocks near Auckland',
        external: true
      },
      {
        id: 'calculator',
        category: 'tools',
        tag: 'CALCULATOR',
        title: l.calculatorCta,
        copy: l.calculatorNote,
        detail: p.calculatorDescription,
        href: `${base}/tools/nz-life-reality-calculator`,
        displayUrl: `sorajpnz.com${base}/tools/nz-life-reality-calculator`,
        cta: ja ? '試算する' : 'TRY TOOL',
        image: ja ? assets.calculatorJa : assets.calculator,
        imageAlt: ja ? 'NZ生活リアリティ計算機の画面' : 'NZ Life Reality Calculator interface'
      },
      {
        id: 'relocation',
        category: 'tools',
        tag: 'TABLEAU · DATA',
        title: p.relocationTitle,
        copy: ja
          ? '公的データでNZ各地の家賃負担・NZD/JPY為替・食品価格指数を比較するダッシュボード。'
          : 'Public-data Tableau dashboard comparing NZ rent pressure, NZD/JPY rates, and Stats NZ food price trends.',
        detail: p.relocationDescription,
        href: `${base}/projects/nz-japan-relocation`,
        displayUrl: `sorajpnz.com${base}/projects/nz-japan-relocation`,
        cta: ja ? '詳細を見る' : 'VIEW DATA',
        image: assets.dashboard,
        imageAlt: ja ? '家賃負担比較Tableauダッシュボード' : 'Relocation Affordability Tableau dashboard'
      },
      {
        id: 'rent-radar',
        category: 'tools',
        tag: 'POWER BI',
        title: p.rentRadarTitle,
        copy: p.rentRadarDescription,
        detail: ja
          ? 'Power BIでのフィルター設計やKPIレイアウトを検証したインタラクティブな分析プロトタイプとケーススタディです。'
          : 'Interactive Power BI dashboard design prototype and analytical case study.',
        href: `${base}/projects/rent-radar`,
        displayUrl: `sorajpnz.com${base}/projects/rent-radar`,
        cta: ja ? '詳細を見る' : 'VIEW CASE',
        image: assets.rentRadar,
        imageAlt: 'Rent Radar Power BI dashboard'
      },
      {
        id: 'projects',
        category: 'tools',
        tag: 'PORTFOLIO',
        title: l.projectsCta,
        copy: l.projectsNote,
        detail: p.subtitle,
        href: `${base}/projects`,
        displayUrl: `sorajpnz.com${base}/projects`,
        cta: ja ? '一覧を見る' : 'ALL WORKS',
        image: assets.homeCoastPoster,
        imageAlt: ja ? 'SoraJPNZの制作物とポートフォリオ' : 'SoraJPNZ projects and portfolio'
      },
      {
        id: 'notes',
        category: 'notes',
        tag: 'FIELD NOTES',
        title: l.blogCta,
        copy: l.blogNote,
        detail: ja
          ? 'Aucklandの家賃と時給の現実や、現地で暮らしながら一次情報と数字で確かめた記録をまとめています。'
          : 'Field notes and long-form reflections examining Auckland living costs, wages, and everyday decisions with public sources.',
        href: `${base}/blog`,
        displayUrl: `sorajpnz.com${base}/blog`,
        cta: ja ? '記事を読む' : 'READ',
        image: assets.blogTaranaki,
        imageAlt: ja ? 'NZの遊歩道でのSoraとThea' : 'Sora and Thea on a New Zealand walking track'
      },
      {
        id: 'ielts',
        category: 'notes',
        tag: 'IELTS · THEA',
        title: ielts.title,
        copy: ielts.credentials,
        detail: `${ielts.description} (${ielts.introOffer})`,
        href: `${base}#ielts`,
        displayUrl: `sorajpnz.com${base}#ielts`,
        cta: ja ? '案内を見る' : 'DETAILS',
        image: assets.homeTheaPortrait,
        imageAlt: ielts.portraitAlt
      },
      {
        id: 'contact',
        category: 'notes',
        tag: 'CONTACT',
        title: l.contactCta,
        copy: l.contactNote,
        detail: ja
          ? 'データ分析・業務改善・採用面談のご相談や、動画・ツールへのご感想はこちらからご連絡いただけます。'
          : 'Reach out for Business / Data Analyst roles, interviews, project enquiries, or feedback on videos and tools.',
        href: `${base}/contact`,
        displayUrl: `sorajpnz.com${base}/contact`,
        cta: ja ? '連絡する' : 'CONTACT',
        image: assets.homeAboutPhoto,
        imageAlt: ja ? 'SoraとThea' : 'Sora and Thea'
      },
      {
        id: 'support',
        category: 'notes',
        tag: 'SUPPORT',
        title: ja ? '動画やツール作りを応援する' : 'Support my videos and tools',
        copy: ja ? 'Buy Me a Coffee でSoraJPNZの制作をサポート' : 'Support SoraJPNZ tools and videos via Buy Me a Coffee',
        detail: ja
          ? 'いただいた応援は、新しい計算機・データ検証記事・NZ生活動画の制作と運営に大切に使わせていただきます。'
          : 'Contributions help keep the calculators, public-data notes, and filming equipment running.',
        href: links.support,
        displayUrl: 'buymeacoffee.com/sorajpnz',
        cta: ja ? '応援する' : 'SUPPORT',
        image: assets.aucklandHarbour,
        imageAlt: ja ? 'Aucklandの港の風景' : 'Auckland Harbour view',
        external: true
      }
    ];
  }, [base, ielts, ja, l, locale, p]);

  const visibleCards = useMemo(
    () => (activeCategory === 'all' ? cards : cards.filter((item) => item.category === activeCategory)),
    [activeCategory, cards]
  );

  const categoryTitle =
    activeCategory === 'videos'
      ? 'VIDEOS'
      : activeCategory === 'tools'
        ? 'TOOLS'
        : activeCategory === 'notes'
          ? 'NOTES'
          : 'ALL LINKS';

  const gridCols = visibleCards.length === 3 || visibleCards.length > 4 ? 3 : 2;
  const searchSuffix = typeof window !== 'undefined' ? window.location.search : '';
  const swapHref = `${swapLocale(path, ja ? 'en' : 'ja')}${searchSuffix}`;

  const toggleDetail = (id: string) => {
    setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="links-lamp-root" lang={locale}>
      <canvas
        ref={canvasRef}
        className="ll-canvas"
        aria-label={
          ja
            ? 'SoraJPNZの3Dランプルーム。光をVIDEOS・TOOLS・NOTESに当てるとリンク一覧が開きます'
            : 'SoraJPNZ 3D lamp room. Shine the light on VIDEOS, TOOLS, or NOTES to open links'
        }
      />

      {gatePhase !== 'gone' && (
        <>
          <button
            ref={gateRef}
            type="button"
            className={`ll-gate${gatePhase === 'ready' ? ' show' : ''}${gatePhase === 'leaving' ? ' leave' : ''}`}
            aria-label={ja ? '3D空間に入る（BGMが流れます）' : 'Enter 3D space (plays BGM)'}
            onClick={() => engineRef.current?.enterFromGate()}
          >
            <span>
              <i>{finePointer ? 'CLICK TO ENTER' : 'TAP TO ENTER'}</i>
            </span>
          </button>
          <div className={`ll-gate-topbar${gatePhase === 'leaving' ? ' leave' : ''}`}>
            <button
              type="button"
              className="ll-gate-quick"
              onClick={() => engineRef.current?.openCategory('all')}
            >
              {ja ? 'リンク一覧へ直行 →' : 'ALL LINKS →'}
            </button>
            <a
              className="ll-gate-quick"
              href={swapHref}
              aria-label={ja ? 'Switch to English' : '日本語に切り替える'}
            >
              {ja ? 'EN' : '日本語'}
            </a>
          </div>
        </>
      )}

      <div className={`ll-hud${hudHidden ? ' off' : ''}`}>
        <i className="ll-corner c1" aria-hidden="true" />
        <i className="ll-corner c2" aria-hidden="true" />
        <i className="ll-corner c3" aria-hidden="true" />
        <i className="ll-corner c4" aria-hidden="true" />

        <div className="ll-mast">
          <a className="ll-mast-brand" href={base} aria-label={ja ? 'SoraJPNZ ホームへ' : 'SoraJPNZ Home'}>
            <img className="ll-mast-logo" src={assets.editorialLogoMark} alt="" width={24} height={24} decoding="async" />
            <b>SORAJPNZ</b>
          </a>
          <i aria-hidden="true" />
          <span>{ja ? 'NZ生活・動画・データ作品' : 'NZ LIFE · VIDEOS · DATA'}</span>
        </div>

        <div className="ll-tr">
          <button type="button" className="ll-hud-btn" onClick={() => engineRef.current?.openCategory('all')}>
            {ja ? '一覧' : 'LINKS'}
            <b>{String(cards.length).padStart(2, '0')}</b>
          </button>
          <a
            className="ll-hud-btn"
            href={swapHref}
            aria-label={ja ? 'Switch to English' : '日本語に切り替える'}
          >
            LANG<b>{ja ? 'EN' : 'JA'}</b>
          </a>
          <button type="button" className="ll-hud-btn" onClick={() => engineRef.current?.toggleSound()}>
            SOUND<b>{soundOn ? 'ON' : 'OFF'}</b>
          </button>
        </div>

        <div ref={readRef} className="ll-read" aria-hidden="true" />

        <a className="ll-cr" href={base}>
          SORAJPNZ.COM →
        </a>

        <div className={`ll-tip${tipDimmed ? ' dim' : ''}`}>
          <div ref={meterRef} className="ll-meter" aria-hidden="true">
            <span ref={meterNameRef} />
            <i ref={meterBarRef} />
          </div>
          <span>{ja ? 'ランプをドラッグ or 文字をタップ' : 'DRAG LAMP OR TAP A WORD'}</span>
        </div>

        <nav className="ll-sr" aria-label={ja ? 'カテゴリー別リンク一覧' : 'Link categories'}>
          <button type="button" onClick={() => engineRef.current?.openCategory('videos')}>
            {ja ? 'VIDEOS（動画・SNS）を開く' : 'Open VIDEOS & Socials'}
          </button>
          <button type="button" onClick={() => engineRef.current?.openCategory('tools')}>
            {ja ? 'TOOLS（計算機・データ作品）を開く' : 'Open TOOLS & Data Projects'}
          </button>
          <button type="button" onClick={() => engineRef.current?.openCategory('notes')}>
            {ja ? 'NOTES（記事・IELTS・連絡先）を開く' : 'Open NOTES, IELTS & Contact'}
          </button>
          <button type="button" onClick={() => engineRef.current?.openCategory('all')}>
            {ja ? 'すべてのリンク一覧を開く' : 'Open all links'}
          </button>
        </nav>
      </div>

      <section
        ref={dialogRef}
        className={`ll-dialog${dialogState.framed ? ' framed' : ''}${dialogState.open ? ' open' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-hidden={!dialogState.framed}
        aria-labelledby="ll-dialog-title"
      >
        <div ref={sheetRef} className="ll-sheet">
          <header ref={headerRef} className="ll-ph">
            <div className="ll-ph-main">
              <h2 id="ll-dialog-title">{categoryTitle}</h2>
              <div className="ll-tabs" role="tablist" aria-label={ja ? '表示カテゴリー切替' : 'Filter categories'}>
                {(
                  [
                    ['all', ja ? 'ALL · すべて' : 'ALL'],
                    ['videos', 'VIDEOS'],
                    ['tools', 'TOOLS'],
                    ['notes', 'NOTES']
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className="ll-tab"
                    aria-pressed={activeCategory === key}
                    onClick={() => engineRef.current?.openCategory(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="ll-cnt">
              <b>{String(visibleCards.length).padStart(2, '0')}</b>
              {ja ? '件' : 'LINKS'}
            </div>

            {!fallbackMode ? (
              <button type="button" className="ll-back" onClick={() => engineRef.current?.closeSheet()}>
                <i aria-hidden="true" />
                {ja ? '戻る' : 'BACK'}
              </button>
            ) : (
              <a className="ll-back" href={swapHref}>
                {ja ? 'EN' : '日本語'}
              </a>
            )}
          </header>

          <div className="ll-grid" style={{ ['--cols' as string]: gridCols }}>
            {visibleCards.map((item, index) => {
              const isExpanded = Boolean(expandedCards[item.id]);
              return (
                <article
                  key={item.id}
                  className="ll-work"
                  style={{ transitionDelay: `${0.22 + Math.min(index, 7) * 0.06}s` }}
                >
                  <a
                    className="ll-card-link"
                    href={item.href}
                    target={item.external ? '_blank' : undefined}
                    rel={item.external ? 'noopener noreferrer' : undefined}
                  >
                    <div className="ll-fig">
                      <img src={item.image} alt={item.imageAlt} loading="lazy" decoding="async" />
                      <span className="ll-tag">{item.tag}</span>
                      <b aria-hidden="true" />
                      <b aria-hidden="true" />
                    </div>
                    <div className="ll-hrow">
                      <h3>{item.title}</h3>
                    </div>
                    <p className="ll-work-desc">{item.copy}</p>
                  </a>

                  <div className={`ll-why${isExpanded ? ' open' : ''}`}>
                    <button
                      type="button"
                      className="ll-whyb"
                      aria-expanded={isExpanded}
                      onClick={() => toggleDetail(item.id)}
                    >
                      {ja ? 'ABOUT THIS LINK' : 'MORE DETAILS'}
                      <i aria-hidden="true" />
                    </button>
                    <div className="ll-whyt">
                      <p>{item.detail}</p>
                    </div>
                  </div>

                  <a
                    className="ll-go"
                    href={item.href}
                    target={item.external ? '_blank' : undefined}
                    rel={item.external ? 'noopener noreferrer' : undefined}
                  >
                    <span>{item.displayUrl}</span>
                    <b>
                      {item.cta}
                      <i aria-hidden="true" />
                    </b>
                  </a>
                </article>
              );
            })}
          </div>

          <footer className="ll-pf">
            <div className="ll-pf-group">
              <a href={base}>
                {ja ? 'SoraJPNZ トップページ' : 'SoraJPNZ Home'}
                <b>
                  {c.home}
                  <i aria-hidden="true" />
                </b>
              </a>
              <a href={links.linkedin} target="_blank" rel="noopener noreferrer">
                {ja ? 'キャリア・実績' : 'Professional Profile'}
                <b>
                  LinkedIn
                  <i aria-hidden="true" />
                </b>
              </a>
            </div>
            <a href={`${base}/privacy`}>
              {c.privacy}
              <b>
                PRIVACY
                <i aria-hidden="true" />
              </b>
            </a>
          </footer>
        </div>
        <div className="ll-bar" aria-hidden="true" />
      </section>

      <canvas ref={fxCanvasRef} className="ll-fx" aria-hidden="true" />
      <div className="ll-veil" aria-hidden="true" />
      <div className="ll-scan" aria-hidden="true" />
    </div>
  );
}
