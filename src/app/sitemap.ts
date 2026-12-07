import type { MetadataRoute } from 'next'
import { publicArticles } from '../../scripts/lib/public-files.mjs'
export const dynamic = 'force-static'
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: 'https://home.laifuyou.com/', changeFrequency: 'monthly', priority: 1 },
    { url: 'https://home.laifuyou.com/home-3d/', changeFrequency: 'monthly', priority: 0.9 },
    ...publicArticles.map(({ href }) => ({
      url: `https://home.laifuyou.com${href}`,
      changeFrequency: 'monthly' as const,
      priority: 0.8,
    })),
  ]
}
