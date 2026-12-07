import type { Metadata } from 'next'
import Link from 'next/link'
import Script from 'next/script'
import Icon from '@/components/Icon'
import ShareNav from './ShareNav'
import './globals.css'
import './showcase.css'

const siteUrl = 'https://home.laifuyou.com'
const siteName = '我的家 · My Lovely Home'
const defaultTitle = '我的家 · My Lovely Home — 浏览器里的三维小家与居住规划'
const defaultDescription =
  '在浏览器里 3D 漫游约 86 ㎡ 三居室与脱敏预埋管线，分享 7.6 ㎡ 双人书房布局、升降桌理线、家庭智能化与全屋有线 Mesh 组网的真实规划与实践。'

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: defaultTitle, template: '%s · My Lovely Home' },
  description: defaultDescription,
  keywords: [
    'My Lovely Home',
    '三维户型',
    '3D看房',
    'Three.js',
    '小书房布局',
    '双人升降桌理线',
    '家庭智能化',
    '家庭网络',
    '有线Mesh',
  ],
  authors: [{ name: 'JS-banana', url: 'https://github.com/JS-banana/my-lovely-home' }],
  robots: { index: true, follow: true },
  openGraph: {
    type: 'website',
    locale: 'zh_CN',
    siteName,
    url: '/',
    title: defaultTitle,
    description: defaultDescription,
    images: [
      {
        url: '/artwork/home-miniature-2026-10-19.webp',
        alt: 'My Lovely Home 首页全屋微缩插画（AI 氛围示意）',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: defaultTitle,
    description: defaultDescription,
    images: ['/artwork/home-miniature-2026-10-19.webp'],
  },
}
const themeScript = `(function(){try{var m=localStorage.getItem('mh-theme')||'system';var dark=m==='dark'||(m==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var r=document.documentElement;r.dataset.theme=dark?'dark':'light';r.dataset.themeMode=m;}catch(e){}})();`

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <a className="skip-link" href="#main">
          跳到正文
        </a>
        <header className="topbar share-header">
          <div className="topbar-inner">
            <Link className="brand" href="/">
              <span className="brand-mark">
                <Icon name="home" size={22} />
              </span>
              <span className="brand-text">
                <span className="brand-name">我的家</span>
                <span className="brand-sub">My Lovely Home</span>
              </span>
            </Link>
            <ShareNav />
          </div>
        </header>
        <main id="main" className="share-main">
          {children}
        </main>
        <footer className="share-footer">
          <span className="brand-mark" aria-hidden="true">
            <Icon name="home" size={17} />
          </span>
          <p>我的家 · My Lovely Home · 把日子，慢慢住成家</p>
        </footer>
        <Script id="google-analytics" strategy="afterInteractive">
          {`
            if (window.location.hostname === 'home.laifuyou.com') {
              const measurementId = 'G-QW4PFJ454Q';
              window.dataLayer = window.dataLayer || [];
              window.gtag = function () { window.dataLayer.push(arguments); };
              window.gtag('js', new Date());
              window.gtag('config', measurementId, {
                allow_google_signals: false,
                allow_ad_personalization_signals: false,
              });

              const tag = document.createElement('script');
              tag.async = true;
              tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurementId;
              document.head.append(tag);
            }
          `}
        </Script>
      </body>
    </html>
  )
}
