import './utilities.css'
import '../src/style.css'
import type { ReactNode } from 'react'
import type { Metadata, Viewport } from 'next'

const title = 'shouldIsleep — AI 기다리면서 자도 됨? | 탭 4번 수면 처방전'
const description = '하루 공부 시간이랑 AI 크는 속도만 고르면, 지금 공부할지 AI 기다리면서 잘지 수면 처방전이 나옴. 공부법 6개를 진짜 수식으로 비교하는 무료 계산기.'
const share = '탭 4번이면 끝. 지금 공부할지, AI 기다리면서 잘지 처방전 뽑아 줌'

export const metadata: Metadata = {
  metadataBase: process.env.SITE_URL ? new URL(process.env.SITE_URL) : undefined,
  title, description, applicationName: 'shouldIsleep', manifest: '/manifest.webmanifest',
  robots: { index: true, follow: true },
  icons: { icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }, { url: '/icon-192.png', sizes: '192x192' }], apple: '/apple-touch-icon.png' },
  openGraph: { type: 'website', siteName: 'shouldIsleep', locale: 'ko_KR', title: 'shouldIsleep — AI 기다리면서 자도 됨?', description: share,
    images: [{ url: '/og.png', width: 1200, height: 630, alt: 'shouldIsleep — AI 기다리면서 자도 됨?' }] },
  twitter: { card: 'summary_large_image', title: 'shouldIsleep — AI 기다리면서 자도 됨?', description: share, images: ['/og.png'] }
}
export const viewport: Viewport = { themeColor: '#121212', colorScheme: 'dark', width: 'device-width', initialScale: 1 }

const jsonLd = {'@context': 'https://schema.org', '@type': 'WebApplication', name: 'shouldIsleep', alternateName: 'AI 기다리면서 자도 됨? 수면 처방 계산기',
  description: share, applicationCategory: 'EducationalApplication', operatingSystem: 'Web', inLanguage: 'ko', isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'KRW' }}

export default function Layout({children}:{children:ReactNode}) {
  return <html lang="ko"><head><link rel="stylesheet" href="/math/katex.css"/>
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(jsonLd)}}/></head>
    <body><a className="skip-link" href="#main">본문으로 바로 가기</a>{children}</body></html>
}
