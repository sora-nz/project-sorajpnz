import { assets, blog, homeIeltsLessons, homeRedesignCopy, links, projects, type Locale } from '../../lib/content';
import { localize } from '../../lib/routes';
import { homeVideoFallback, recentVideos } from '../../lib/videos';
import type { HomeVideo } from '../../lib/youtubeFeed';
import { HomeDetour } from '../HomeDetour';
import { VideoThumbnail } from '../VideoThumbnail';
import './IeltsSection.css';

type HomeSectionProps = { locale: Locale; number: number };
type HomeMediaSectionProps = HomeSectionProps & {
  videos: readonly HomeVideo[];
  videoStatus: 'loading' | 'live' | 'fallback';
};

function SectionIndex({ number, category, language = 'en' }: { number: number; category: string; language?: Locale }) {
  return <p className="section-index" aria-hidden="true"><span>{String(number).padStart(2, '0')} /</span> <span lang={language}>{category}</span></p>;
}

function SectionHeader({ number, category, id, title, intro }: {
  number: number; category: string; id: string; title: string; intro: string;
}) {
  return (
    <div className="section-header" data-reveal>
      <div>
        <SectionIndex number={number} category={category} />
        <h2 className="section-title" id={id}>{title}</h2>
      </div>
      <p className="section-intro">{intro}</p>
    </div>
  );
}

export function HomeAbout({ locale, number }: HomeSectionProps) {
  const copy = homeRedesignCopy[locale];
  return (
    <section id="about" className="about-section section-spacer" aria-labelledby="about-heading">
      <span className="section-watermark" aria-hidden="true">ABOUT</span>
      <div className="section-shell">
        <div className="about-panel" data-reveal>
          <figure className="about-image">
            <img src={assets.homeAboutPhoto} alt={copy.photoAlt} width={1100} height={1467} loading="lazy" decoding="async" />
            <figcaption><i className="ri-map-pin-line" aria-hidden="true" />{copy.photoCaption}</figcaption>
          </figure>
          <div className="about-copy">
            <SectionIndex number={number} category={copy.aboutLabel} language={locale} />
            <h2 className="section-title" id="about-heading" lang="en">Sora &amp; Thea</h2>
            <p><strong lang="en">Sora:</strong> {copy.aboutSora}</p>
            <p><strong lang="en">Thea:</strong> {copy.aboutThea}</p>
            <p>{copy.aboutText}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

export function HomeProjects({ locale, number }: HomeSectionProps) {
  const copy = homeRedesignCopy[locale];
  const work = projects[locale];
  const isJapanese = locale === 'ja';
  return (
    <section id="projects" className="works-section section-spacer" aria-labelledby="projects-heading">
      <div className="section-shell">
        <SectionHeader number={number} category="Projects" id="projects-heading" title={copy.projectsTitle} intro={copy.projectsIntro} />
        <div className="cards-grid work-grid" data-reveal>
          <article className="work-card">
            <div className="work-visual work-visual-tool">
              <div className="work-browser-preview">
                <div className="work-browser-bar" aria-hidden="true"><i /><i /><i /><span>SoraJPNZ</span></div>
                <img src={isJapanese ? assets.calculatorJa : assets.calculator} alt={isJapanese ? '入力欄と月の試算結果が並んだ計算機の画面' : 'The calculator showing editable inputs and monthly results'} width={1280} height={720} loading="lazy" decoding="async" />
              </div>
            </div>
            <div className="work-card-copy">
              <div className="work-meta"><span className="work-badge" lang="en">Tool</span><span aria-hidden="true">01</span></div>
              <h3>{work.calculatorTitle}</h3>
              <p>{copy.calculatorSummary}</p>
              <div className="work-actions">
                <a className="text-action" href={localize(locale, '/tools/nz-life-reality-calculator')}>{copy.calculatorAction}<i className="ri-arrow-right-line" aria-hidden="true" /></a>
                <a className="text-action" href={localize(locale, '/projects/nz-life-reality-calculator')}>{copy.caseStudyAction}<i className="ri-arrow-right-line" aria-hidden="true" /></a>
              </div>
            </div>
          </article>
          <article className="work-card">
            <div className="work-visual work-visual-data">
              <div className="work-browser-preview">
                <div className="work-browser-bar" aria-hidden="true"><i /><i /><i /><span>Tableau Public</span></div>
                <img src={assets.dashboard} alt={isJapanese ? '地域別の家賃負担を比較するTableauのダッシュボード画面' : 'The Tableau dashboard comparing rent affordability by area'} width={1399} height={949} loading="lazy" decoding="async" />
              </div>
            </div>
            <div className="work-card-copy">
              <div className="work-meta"><span className="work-badge" lang="en">Data</span><span aria-hidden="true">02</span></div>
              <h3>{work.relocationTitle}</h3>
              <p>{copy.relocationSummary}</p>
              <div className="work-actions">
                <a className="text-action" href={localize(locale, '/projects/nz-japan-relocation')}>{copy.dashboardAction}<i className="ri-arrow-right-line" aria-hidden="true" /></a>
              </div>
            </div>
          </article>
        </div>
        <a className="text-action projects-all" href={localize(locale, '/projects')}>{copy.allProjects}<i className="ri-arrow-right-line" aria-hidden="true" /></a>
      </div>
    </section>
  );
}

export function HomeVideos({ locale, number, videos, videoStatus }: HomeMediaSectionProps) {
  const copy = homeRedesignCopy[locale];
  const isJapanese = locale === 'ja';
  const displayVideos = [...videos, ...homeVideoFallback]
    .filter((video, index, items) => items.findIndex((item) => item.id === video.id) === index)
    .slice(0, 3);
  const liveIds = videoStatus === 'live' ? new Set(videos.map(({ id }) => id)) : null;
  const dateFormat = new Intl.DateTimeFormat(isJapanese ? 'ja-JP' : 'en-NZ', {
    year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC'
  });
  return (
    <section id="videos" className="videos-section section-spacer" aria-labelledby="videos-heading">
      <div className="section-shell">
        <SectionHeader number={number} category="Videos" id="videos-heading" title={copy.videosTitle} intro={copy.videosIntro} />
        <div className="cards-grid video-grid" data-reveal data-video-source={videoStatus}>
          {displayVideos.map((video, index) => {
            const known = recentVideos.find((item) => item.id === video.id);
            const title = liveIds?.has(video.id) ? video.title : known?.[locale].title ?? video.title;
            return (
              <article className="video-card" key={video.id}>
                <a className="video-link" href={video.url} target="_blank" rel="noopener noreferrer" aria-label={`${title} — ${copy.videosWatch}`}>
                  <div className="video-cover">
                    <VideoThumbnail key={`${video.id}:${video.thumbnail}`} video={{ ...video, thumbnail: known?.thumbnail ?? video.thumbnail }} alt="" fallbackClassName="video-thumbnail-fallback" />
                    <span className="video-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                    <span className="video-play" aria-hidden="true"><i className="ri-play-fill" /></span>
                  </div>
                  <div className="video-meta">
                    <time dateTime={video.date}>{dateFormat.format(new Date(video.date))}</time>
                    <i className="ri-arrow-right-up-line" aria-hidden="true" />
                  </div>
                  <h3>{title}</h3>
                </a>
                {isJapanese && known?.notePath && <a className="text-action video-note-link" href={known.notePath}>{copy.videosNote}<i className="ri-arrow-right-line" aria-hidden="true" /></a>}
              </article>
            );
          })}
        </div>
        <a className="text-action videos-channel" href={links.youtube} target="_blank" rel="noopener noreferrer">{copy.videosChannel}<i className="ri-arrow-right-up-line" aria-hidden="true" /></a>
        {videoStatus === 'fallback' && <p className="videos-fallback">{copy.videosFallback}</p>}
      </div>
    </section>
  );
}

const ieltsSkills = [
  { label: 'Listening', icon: 'ri-headphone-line' },
  { label: 'Reading', icon: 'ri-book-open-line' },
  { label: 'Writing', icon: 'ri-pencil-line' },
  { label: 'Speaking', icon: 'ri-chat-3-line' }
] as const;

export function HomeIelts({ locale, number }: HomeSectionProps) {
  const lesson = homeIeltsLessons[locale];
  const isExternal = lesson.destination.kind === 'superprof';
  return (
    <section id="ielts" className="ielts-section section-spacer" aria-labelledby="ielts-heading">
      <div className="section-shell">
        <div className="ielts-panel index-tutoring" data-reveal>
          <div className="ielts-heading">
            <SectionIndex number={number} category="IELTS" />
            <h2 className="ielts-title" id="ielts-heading">{lesson.title}</h2>
            <p className="ielts-credentials">{lesson.credentials}</p>
          </div>
          <figure className="ielts-portrait">
            <img src={assets.homeTheaPortrait} alt={lesson.portraitAlt} width={360} height={480} loading="lazy" decoding="async" />
            <figcaption><strong lang="en">Thea</strong><span>{lesson.portraitCaption}</span></figcaption>
          </figure>
          <div className="ielts-copy">
            <p className="ielts-description">{lesson.description}</p>
            <p className="ielts-format">{lesson.format}</p>
            <a className="ielts-action" href={lesson.destination.href} target={isExternal ? '_blank' : undefined} rel={isExternal ? 'noopener noreferrer' : undefined}>
              <span>{lesson.action}</span><i className={isExternal ? 'ri-arrow-right-up-line' : 'ri-arrow-right-line'} aria-hidden="true" />
            </a>
            <p className="ielts-intro-offer">{lesson.introOffer}</p>
            {isExternal && <p className="ielts-platform-note">{lesson.platformNote}</p>}
          </div>
          <ul className="ielts-skills" role="list" aria-label={locale === 'ja' ? 'IELTSの4技能' : 'Four IELTS skills'}>
            {ieltsSkills.map(({ label, icon }) => (
              <li key={label}><i className={icon} aria-hidden="true" /><span lang="en">{label}</span></li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function HomeNotes({ locale, number, videos, videoStatus }: HomeMediaSectionProps) {
  const copy = homeRedesignCopy[locale];
  const note = blog.ja.latestNote;
  const isJapanese = locale === 'ja';
  return (
    <section id="notes" className="notes-section section-spacer" aria-labelledby="home-notes-heading">
      <div className="section-shell">
        <SectionHeader number={number} category="Notes" id="home-notes-heading" title={copy.notesTitle} intro={copy.notesIntro} />
        <div className="notes-layout" data-reveal>
          <div className="notes-list">
            <a className="note-row" href={note.href} hrefLang="ja">
              <span className="note-meta">
                <time dateTime={note.updated}>{note.updated.replace(/-/g, '.')}</time>
                <span className="work-badge">{isJapanese ? note.category : 'In Japanese'}</span>
              </span>
              <span className="note-title" lang="ja">{note.title}</span>
              <i className="ri-arrow-right-line" aria-hidden="true" />
            </a>
            <a className="text-action notes-all" href={localize(locale, '/blog')}>{copy.allNotes}<i className="ri-arrow-right-line" aria-hidden="true" /></a>
          </div>
          <div className="notes-detour">
            <HomeDetour locale={locale} videos={videos} videoStatus={videoStatus} />
          </div>
        </div>
      </div>
    </section>
  );
}

export function HomeContact({ locale, number }: HomeSectionProps) {
  const copy = homeRedesignCopy[locale];
  return (
    <section id="contact" className="contact-section section-spacer" aria-labelledby="home-contact-heading">
      <div className="section-shell" data-reveal>
        <SectionIndex number={number} category="Contact" />
        <h2 className="section-title" id="home-contact-heading">{copy.contactTitle}</h2>
        <p className="section-intro">{copy.contactIntro}</p>
        <div className="contact-actions">
          <a className="contact-primary" href={localize(locale, '/contact')}><i className="ri-mail-line" aria-hidden="true" />{copy.contactAction}<i className="ri-arrow-right-line" aria-hidden="true" /></a>
          <a className="contact-social" href={links.linkedin} target="_blank" rel="noopener noreferrer"><i className="ri-linkedin-box-line" aria-hidden="true" />LinkedIn</a>
          <a className="contact-social" href={links.youtube} target="_blank" rel="noopener noreferrer"><i className="ri-youtube-fill" aria-hidden="true" />YouTube</a>
        </div>
        <a className="coffee-link" href={links.support} target="_blank" rel="noopener noreferrer"><i className="ri-cup-line" aria-hidden="true" />{copy.supportAction}<i className="ri-arrow-right-up-line" aria-hidden="true" /></a>
      </div>
    </section>
  );
}
