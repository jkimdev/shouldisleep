import { mount } from './app'
import { mountSimple } from './simple'

/** '#dashboard' 등 분석 화면 해시면 전문가 모드, 그 외에는 간단 모드. */
const expertViews = ['dashboard', 'sensitivity', 'monte', 'model', 'roadmap']
export function start(root: HTMLElement): () => void {
  let mode = '', cleanup: (() => void) | null = null
  const route = () => {
    const next = expertViews.includes(location.hash.slice(1)) ? 'expert' : 'simple'
    if (next === mode) return
    cleanup?.(); mode = next
    cleanup = next === 'expert' ? mount(root) : mountSimple(root)
    window.scrollTo({ top: 0 })
  }
  window.addEventListener('hashchange', route)
  route()
  return () => { window.removeEventListener('hashchange', route); cleanup?.() }
}
