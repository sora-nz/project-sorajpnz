import { useEffect, useRef } from 'react';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { HomeHero } from '../components/home/HomeHero';
import { HomeAbout, HomeContact, HomeIelts, HomeNotes, HomeProjects, HomeVideos } from '../components/home/HomeSections';
import { assets, seo, type Locale } from '../lib/content';
import { pageJsonLd, useMeta } from '../lib/useMeta';
import { useRecentVideos } from '../lib/useRecentVideos';
import { homeVideoFallback } from '../lib/videos';
import './Home.css';

const sectionOrder = {
  ja: ['about', 'projects', 'videos', 'ielts', 'notes', 'contact'],
  en: ['about', 'projects', 'ielts', 'notes', 'videos', 'contact']
} as const;

export function Home({ locale, path }: { locale: Locale; path: string }) {
  const main = useRef<HTMLElement>(null);
  const meta = seo[locale].home;
  const { videos, status: videoStatus } = useRecentVideos(homeVideoFallback);
  useMeta({
    locale, path, title: meta.title, description: meta.description,
    image: assets.aucklandHarbour,
    jsonLd: pageJsonLd(locale, path, meta.title, meta.description)
  });

  useEffect(() => {
    const elements = main.current?.querySelectorAll<HTMLElement>('[data-reveal]');
    if (!elements || typeof IntersectionObserver === 'undefined') return;
    const preference = window.matchMedia('(prefers-reduced-motion: no-preference)');
    const observer = new IntersectionObserver((entries) => {
      if (!preference.matches) return;
      for (const entry of entries) {
        const target = entry.target as HTMLElement;
        if (entry.isIntersecting) target.dataset.revealed = 'true';
        else delete target.dataset.revealed;
      }
    }, { threshold: 0.12 });

    function observe() {
      observer.disconnect();
      elements?.forEach((element) => {
        if (preference.matches) observer.observe(element);
        else delete element.dataset.revealed;
      });
    }
    observe();
    preference.addEventListener('change', observe);
    return () => {
      observer.disconnect();
      preference.removeEventListener('change', observe);
    };
  }, [locale]);

  useEffect(() => {
    if (window.location.hash !== '#ielts') return;
    const frame = window.requestAnimationFrame(() => {
      main.current?.querySelector('#ielts')?.scrollIntoView({ behavior: 'instant' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [locale]);

  return (
    <div className="page home-redesign" lang={locale}>
      <a className="home-skip-link" href="#home-main">{locale === 'ja' ? '本文へ移動' : 'Skip to content'}</a>
      <Header locale={locale} path={path} showContact />
      <main id="home-main" ref={main} tabIndex={-1} key={locale}>
        <HomeHero locale={locale} />
        {sectionOrder[locale].map((section, index) => {
          const props = { locale, number: index + 1 };
          switch (section) {
            case 'about': return <HomeAbout key={section} {...props} />;
            case 'projects': return <HomeProjects key={section} {...props} />;
            case 'videos': return <HomeVideos key={section} {...props} videos={videos} videoStatus={videoStatus} />;
            case 'ielts': return <HomeIelts key={section} {...props} />;
            case 'notes': return <HomeNotes key={section} {...props} videos={videos} videoStatus={videoStatus} />;
            case 'contact': return <HomeContact key={section} {...props} />;
          }
        })}
      </main>
      <Footer locale={locale} showScene />
    </div>
  );
}
