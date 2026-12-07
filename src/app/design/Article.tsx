import fs from 'node:fs'
import path from 'node:path'
import type { Metadata } from 'next'
import Link from 'next/link'
import Icon from '@/components/Icon'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkRehype from 'remark-rehype'
import rehypeStringify from 'rehype-stringify'
import { publicArticles } from '../../../scripts/lib/public-files.mjs'
import TopicBlueprint from './TopicBlueprint'
import TopicVisual, { topicCaptions } from './TopicVisual'

type PublicArticle = (typeof publicArticles)[number]

function articleImage(slug: string) {
  return slug === 'design'
    ? {
        url: '/artwork/study-miniature-2026-10-19.webp',
        alt: '双人书房微缩插画（AI 氛围示意）',
      }
    : {
        url: '/artwork/home-miniature-2026-10-19.webp',
        alt: 'My Lovely Home 全屋微缩插画（AI 氛围示意）',
      }
}

export function articleMetadata({ slug, title, summary, href }: PublicArticle): Metadata {
  const image = articleImage(slug)
  const fullTitle = `${title} · My Lovely Home`
  return {
    title,
    description: summary,
    alternates: { canonical: href },
    openGraph: {
      type: 'article',
      locale: 'zh_CN',
      siteName: '我的家 · My Lovely Home',
      url: href,
      title: fullTitle,
      description: summary,
      images: [image],
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description: summary,
      images: [image.url],
    },
  }
}

export default async function Article({
  article: { slug, title: articleTitle, summary, href },
}: {
  article: PublicArticle
}) {
  const text = fs.readFileSync(path.join(process.cwd(), `content/${slug}.md`), 'utf8')
  const processor = unified().use(remarkParse).use(remarkGfm).use(remarkRehype).use(rehypeStringify)
  const mdAst = processor.parse(text)
  const checkMd = (node: { type: string; children?: unknown[] }) => {
    if (['link', 'linkReference', 'image', 'imageReference', 'html'].includes(node.type)) {
      throw new Error(`Public topic must not contain ${node.type}: ${slug}`)
    }
    for (const child of (node.children ?? []) as { type: string; children?: unknown[] }[])
      checkMd(child)
  }
  checkMd(mdAst)
  const tree = await processor.run(mdAst)
  const [title, lead, ...body] = tree.children.filter((node) => node.type === 'element')
  if (title?.tagName !== 'h1' || lead?.tagName !== 'p') {
    throw new Error(`Public topic requires a title and a lead paragraph: ${slug}`)
  }
  const render = (children: typeof body) => processor.stringify({ type: 'root', children })
  const headingText = (node: (typeof body)[number]) =>
    node.children.map((child) => (child.type === 'text' ? child.value : '')).join('')
  // The reviewed equipment list is the final section and supplies the facts for this module.
  const equipmentStart = body.findIndex(
    (node) => node.tagName === 'h2' && headingText(node) === '设备与用途',
  )
  const equipment = equipmentStart < 0 ? [] : body.splice(equipmentStart)
  if (equipment.length && equipment.map((node) => node.tagName).join() !== 'h2,p,ul') {
    throw new Error(
      `Public equipment must end the article with a status paragraph and a list: ${slug}`,
    )
  }
  const chapters = body
    .filter((node) => node.tagName === 'h2')
    .map((node, i) => {
      const id = `note-${i + 1}`
      node.tagName = 'h3'
      node.properties.id = id
      return { id, title: headingText(node) }
    })
  let currentSection = ''
  const notes = body.map((node) => {
    if (node.tagName === 'h3') currentSection = headingText(node)
    if (node.tagName !== 'table') return node
    return {
      type: 'element' as const,
      tagName: 'div',
      properties: {
        className: ['table-scroll'],
        tabIndex: 0,
        role: 'region',
        ariaLabel: currentSection ? `${currentSection}表格` : '表格',
      },
      children: [node],
    }
  })

  const canonicalUrl = `https://home.laifuyou.com${href}`
  const articleJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        headline: articleTitle,
        description: summary,
        inLanguage: 'zh-CN',
        url: canonicalUrl,
        mainEntityOfPage: canonicalUrl,
        image: `https://home.laifuyou.com${articleImage(slug).url}`,
        author: {
          '@type': 'Person',
          name: 'JS-banana',
          url: 'https://github.com/JS-banana/my-lovely-home',
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: '首页', item: 'https://home.laifuyou.com/' },
          {
            '@type': 'ListItem',
            position: 2,
            name: '设计与规划',
            item: 'https://home.laifuyou.com/#planning',
          },
          { '@type': 'ListItem', position: 3, name: articleTitle, item: canonicalUrl },
        ],
      },
    ],
  }

  return (
    <article className="share-topic-page" data-topic={slug}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(articleJsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <nav className="share-topic-back" aria-label="返回主题目录">
        <Link href="/#planning">
          <Icon name="arrow-left" size={18} />
          设计与规划
        </Link>
      </nav>
      <div className="share-topic-overview">
        <div>
          <header
            className="share-topic-heading"
            dangerouslySetInnerHTML={{ __html: render([title, lead]) }}
          />
          <nav className="share-jump" aria-label="专题分区">
            <a href="#blueprint">
              <Icon name="graph" size={18} /> 核心思路图
            </a>
            <a href="#notes">
              <Icon name="book" size={18} /> 要点补充
            </a>
            {equipment.length > 0 && (
              <a href="#equipment">
                <Icon name="layers" size={18} /> 设备与用途
              </a>
            )}
          </nav>
        </div>
        <figure className="share-topic-figure">
          <div className="share-topic-media" data-topic={slug}>
            <TopicVisual topic={slug} priority />
          </div>
          {slug !== 'design' && <figcaption>{topicCaptions[slug]}</figcaption>}
        </figure>
      </div>
      <section className="share-blueprint" id="blueprint" aria-labelledby="blueprint-title">
        <div className="share-blueprint-intro">
          <h2 id="blueprint-title">核心思路图</h2>
          <p>先用图看清分区、层级与取舍，下文文字仅作要点补充。</p>
        </div>
        <TopicBlueprint topic={slug} />
      </section>
      <section className="share-topic-notes" id="notes" aria-labelledby="notes-title">
        <div className="share-topic-index">
          <h2 id="notes-title">要点补充</h2>
          <nav aria-label="本篇目录">
            <ul>
              {chapters.map(({ id, title }) => (
                <li key={id}>
                  <a href={`#${id}`}>{title}</a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="prose" dangerouslySetInnerHTML={{ __html: render(notes) }} />
      </section>
      {equipment.length > 0 && (
        <section
          id="equipment"
          aria-label="设备与用途"
          className="share-equipment prose"
          dangerouslySetInnerHTML={{ __html: render(equipment) }}
        />
      )}
      <nav className="share-related" aria-label="更多设计与规划">
        {publicArticles
          .filter((article) => article.slug !== slug)
          .map(({ href, title, summary }) => (
            <Link href={href} key={href}>
              <span>
                <strong>{title}</strong>
                <small>{summary}</small>
              </span>
              <Icon name="arrow-right" size={20} />
            </Link>
          ))}
      </nav>
    </article>
  )
}
