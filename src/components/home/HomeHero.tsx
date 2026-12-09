import { useEffect, useRef, useState } from 'react';
import { assets, homeRedesignCopy, type Locale } from '../../lib/content';
import { HeroCalculatorPreview } from './HeroCalculatorPreview';

const coastVideo = '/assets/home/v0/coast-real-motion.mp4';

export function HomeHero({ locale }: { locale: Locale }) {
  const ja = locale === 'ja';
  const copy = homeRedesignCopy[locale];
  const hero = useRef<HTMLElement>(null);
  const art = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const playIntent = useRef(true);
  const [available, setAvailable] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const container = hero.current;
    const layer = art.current;
    const media = video.current;
    if (!container || !layer || !media || typeof IntersectionObserver === 'undefined') return;

    const preference = window.matchMedia('(prefers-reduced-motion: no-preference)');
    const connection = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }).connection;
    let visible = false;
    let frame = 0;
    let progress = 0;
    let target = 0;

    function paintScene() {
      const eased = progress * (2 - progress);
      layer?.style.setProperty('--scene-progress', String(progress));
      layer?.style.setProperty('--scene-scale', String(1 - eased * 0.15));
      layer?.style.setProperty('--scene-height', `${100 - eased * 37.5}%`);
      layer?.style.setProperty('--scene-radius', `${48 * (1 - (1 - progress) ** 3)}px`);
    }

    function draw() {
      frame = 0;
      progress += (target - progress) * 0.13;
      if (Math.abs(target - progress) < 0.001) progress = target;
      paintScene();
      if (progress !== target) frame = window.requestAnimationFrame(draw);
    }

    function onScroll() {
      target = Math.max(0, Math.min(window.scrollY / 400, 1));
      if (progress === target) return;
      if (!frame) frame = window.requestAnimationFrame(draw);
    }

    function sync() {
      if (!media) return;
      const motionAllowed = preference.matches && !connection?.saveData;
      setAvailable(motionAllowed);
      if (!motionAllowed) {
        media.pause();
        if (media.hasAttribute('src')) {
          media.removeAttribute('src');
          media.load();
        }
        for (const property of ['--scene-progress', '--scene-scale', '--scene-height', '--scene-radius']) {
          layer?.style.removeProperty(property);
        }
        progress = target = 0;
      }
      window.removeEventListener('scroll', onScroll);
      window.cancelAnimationFrame(frame);
      frame = 0;
      if (motionAllowed && visible && !document.hidden) {
        window.addEventListener('scroll', onScroll, { passive: true });
        onScroll();
        if (playIntent.current && !media.error) {
          if (!media.hasAttribute('src')) media.src = coastVideo;
          void media.play().catch(() => {});
        }
      } else {
        media.pause();
      }
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    }, { threshold: 0 });
    observer.observe(container);
    preference.addEventListener('change', sync);
    connection?.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      preference.removeEventListener('change', sync);
      connection?.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('scroll', onScroll);
      window.cancelAnimationFrame(frame);
      media.pause();
    };
  }, []);

  function togglePlayback() {
    const media = video.current;
    if (!media || !available || failed) return;
    playIntent.current = media.paused;
    if (playIntent.current) {
      if (!media.hasAttribute('src')) media.src = coastVideo;
      void media.play().catch(() => {});
    } else {
      media.pause();
    }
  }

  const playbackLabel = playing
    ? (ja ? '背景の動画を一時停止' : 'Pause background video')
    : (ja ? '背景の動画を再生' : 'Play background video');

  return (
    <section className="site-hero" id="hero" aria-labelledby="home-heading" ref={hero}>
      <div className="hero-art" ref={art} aria-hidden="true">
        <img src={assets.homeCoastPoster} width={1920} height={1080} fetchPriority="high" decoding="async" alt="" />
        <video className="hero-motion" ref={video} data-playing={playing} muted loop playsInline preload="none"
          onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)}
          onEmptied={() => setPlaying(false)} onError={() => { setFailed(true); setPlaying(false); }} />
        <div className="hero-wash" />
        <svg className="hero-watermark" viewBox="0 0 1000 155" focusable="false">
          <text x="500" y="150" textAnchor="middle" textLength="940" lengthAdjust="spacingAndGlyphs">SORAJPNZ</text>
        </svg>
      </div>
      <div className="hero-content" data-reveal>
        <p className="hero-kicker" lang="en">{copy.heroKicker}</p>
        <h1 className="hero-title" id="home-heading" lang="en">
          <span className="hero-line">Life, measured clearly</span>{' '}
          <span className="hero-line"><span className="hero-ampersand">&amp;</span> built with care.</span>
        </h1>
        <p className="hero-description">{copy.heroDescription}</p>
      </div>
      <HeroCalculatorPreview locale={locale} />
      {available && !failed && <button className="hero-playback" type="button" onClick={togglePlayback}
        aria-label={playbackLabel} title={playbackLabel}>
        <i className={playing ? 'ri-pause-line' : 'ri-play-line'} aria-hidden="true" />
      </button>}
      <a href="#about" className="hero-scroll" aria-label={ja ? 'Soraについて読む' : 'Read about Sora'}>
        <i className="ri-arrow-down-line" aria-hidden="true" />
      </a>
    </section>
  );
}
