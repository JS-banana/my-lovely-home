'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import Icon from '@/components/Icon'
import ThemeToggle from '@/components/ThemeToggle'

export default function ShareNav() {
  const pathname = usePathname().replace(/\/$/, '')

  return (
    <nav className="primary-nav share-nav" aria-label="主导航">
      <Link
        className="primary-link"
        href="/home-3d/"
        aria-current={pathname === '/home-3d' ? 'page' : undefined}
      >
        <Icon name="cube" size={18} /> 3D 参观
      </Link>
      <Link
        className="primary-link"
        href="/#planning"
        aria-current={
          pathname === '/design' || pathname.startsWith('/design/') ? 'location' : undefined
        }
      >
        <Icon name="book" size={18} /> 设计与规划
      </Link>
      <a
        className="primary-link share-github"
        href="https://github.com/JS-banana/my-lovely-home"
        target="_blank"
        rel="noreferrer"
        aria-label="GitHub 源码"
        title="GitHub 源码"
      >
        <Icon name="github" size={18} />
      </a>
      <ThemeToggle />
    </nav>
  )
}
