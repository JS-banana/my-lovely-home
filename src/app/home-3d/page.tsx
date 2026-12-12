import fs from 'node:fs'
import path from 'node:path'
import type { Metadata } from 'next'
import Link from 'next/link'
import HomeArtwork from '@/components/HomeArtwork'
import PublicHomeModel from '@/components/PublicHomeModel'
import { validatePublicModel } from '../../../scripts/lib/public-model.mjs'

const title = '3D 参观与预埋管线'
const description =
  '在浏览器里以 Three.js 实时参观约 86 ㎡ 三居室：支持全屋总览、俯视、单房间聚焦与第一人称漫游，并可按弱电网络、开关灯控、插座供电与给排水查看脱敏预埋管线。'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/home-3d/' },
  openGraph: {
    type: 'website',
    locale: 'zh_CN',
    siteName: '我的家 · My Lovely Home',
    url: '/home-3d/',
    title: `${title} · My Lovely Home`,
    description,
    images: [
      {
        url: '/artwork/home-miniature-2026-10-19.webp',
        alt: 'My Lovely Home 全屋微缩插画（AI 氛围示意）',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${title} · My Lovely Home`,
    description,
    images: ['/artwork/home-miniature-2026-10-19.webp'],
  },
}

const pageJsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebPage',
      name: `${title} · My Lovely Home`,
      url: 'https://home.laifuyou.com/home-3d/',
      inLanguage: 'zh-CN',
      description,
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: '首页', item: 'https://home.laifuyou.com/' },
        {
          '@type': 'ListItem',
          position: 2,
          name: title,
          item: 'https://home.laifuyou.com/home-3d/',
        },
      ],
    },
  ],
}

export default function Home3D() {
  const model = validatePublicModel(
    JSON.parse(fs.readFileSync(path.join(process.cwd(), 'content/home.json'), 'utf8')),
  )
  return (
    <div className="share-tour">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(pageJsonLd).replace(/</g, '\\u003c') }}
      />
      <h1 className="sr-only">{title}</h1>
      <noscript>
        <section className="share-hero share-tour-note">
          <div>
            <h2>先看看这个家</h2>
            <p>开启 JavaScript 后就能在房间里漫游，也可以先读我们的设计与规划。</p>
            <div className="share-actions">
              <Link href="/#planning" className="share-tour-link">
                阅读设计与规划
              </Link>
            </div>
          </div>
          <HomeArtwork scene="home" />
        </section>
      </noscript>
      <PublicHomeModel model={model} />
    </div>
  )
}
