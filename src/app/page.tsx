import Link from 'next/link'
import HomeArtwork from '@/components/HomeArtwork'
import Icon from '@/components/Icon'
import { publicArticles } from '../../scripts/lib/public-files.mjs'
import TopicVisual from './design/TopicVisual'

const websiteJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: '我的家 · My Lovely Home',
  alternateName: 'My Lovely Home',
  url: 'https://home.laifuyou.com/',
  inLanguage: 'zh-CN',
  description:
    '在浏览器里 3D 漫游约 86 ㎡ 三居室与脱敏预埋管线，分享 7.6 ㎡ 双人书房布局、升降桌理线、家庭智能化与全屋有线 Mesh 组网的真实规划与实践。',
}

export const metadata = { alternates: { canonical: '/' } }
export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(websiteJsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <section className="share-hero">
        <div>
          <h1>
            把日子，
            <br />
            慢慢<span className="home-title-highlight">住成家。</span>
          </h1>
          <p>两个人的书房怎么布置？灯光和网络怎么安排？进屋看看我们家的做法。</p>
          <div className="share-actions">
            <Link href="/home-3d/" className="share-tour-link">
              <Icon name="cube" size={19} /> 进入 3D 参观
            </Link>
            <Link href="#planning">
              设计与规划 <Icon name="arrow-down" size={17} />
            </Link>
          </div>
        </div>
        <Link className="share-hero-link" href="/home-3d/" aria-label="从全屋微缩图进入 3D 参观">
          <HomeArtwork scene="home" priority />
        </Link>
      </section>
      <section className="share-intro" id="planning" aria-labelledby="planning-title">
        <h2 id="planning-title">设计与规划</h2>
        <ul className="share-topics">
          {publicArticles.map(({ slug, href, title, summary }) => (
            <li key={href}>
              <Link className="share-topic-card" href={href} aria-labelledby={`topic-${slug}`}>
                <div className="share-topic-media" data-topic={slug}>
                  <TopicVisual topic={slug} />
                </div>
                <div className="share-topic-card-body">
                  <h3 id={`topic-${slug}`}>{title}</h3>
                  <p>{summary}</p>
                  <span className="share-topic-action">
                    进入专题 <Icon name="arrow-right" size={18} />
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
