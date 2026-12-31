import math from './math.json'
import { icon, logo, n, Config, Simulation, names, esc, won, end, colors, dashes, month } from './types'
const savedKey = 'sleep-or-learn.reel.v1'
const IDS = ['A', 'B', 'C', 'D', 'E', 'F']
const DURATION = 9000      // ms per scene before auto-advance
const DRAW = 5200          // ms spent drawing curves inside a scene
export function seenReel() { try { return localStorage.getItem(savedKey) === 'seen' } catch { return false } }

interface Line { id: string; data: number[]; color: string; dash: string; width: number; opacity: number; lag: number }
interface Scene { title: string; label: string; formula: string; text: string; top: string; bottom: string; low: number; high: number; lines: Line[]; lead: string[]; target?: number; zero?: boolean; markers: { id: string; m: number; text: string }[]; readout: (m: number, v: Record<string, number>) => string }

const ease = (p: number) => { const q = Math.min(1, Math.max(0, p)); return (1 - Math.cos(Math.PI * q)) / 2 }
const X = (m: number, total: number) => 32 + 494 * m / total
const at = (data: number[], idx: number) => { const i = Math.floor(idx), f = idx - i; return i >= data.length - 1 ? data[data.length - 1] : data[i] * (1 - f) + data[i + 1] * f }

function scenes(c: Config, s: Simulation): Scene[] {
  const total = c.years * 12
  const by = (id: string) => s.strategies.find(x => x.id === id)!
  const col = (id: string) => colors[IDS.indexOf(id)]
  const maxRate = Math.max(c.rate * 2, .4)
  const family: Line[] = Array.from({ length: 13 }, (_, i) => {
    const r = maxRate * i / 12
    return { id: 'r' + i, data: Array.from({ length: total + 1 }, (_, m) => 1 - Math.exp(-r * m / 12)), color: '#8a8a8a', dash: '', width: 1.1, opacity: .25 + i * .03, lag: i * .035 }
  })
  const ai = by('A').points.map(p => p.ai)
  const three = ['A', 'B', 'C']
  const util = s.strategies.map(x => x.points.map(p => p.utility))
  const uLow = Math.min(0, ...util.flat()), uHigh = Math.max(uLow + 1, ...util.flat())
  const rec = by(s.recommended)
  return [{
    title: 'AI는 얼마나<br>빨리 클까?', label: 'AI의 발전', formula: (math as any).ai,
    text: 'AI는 해마다 똑똑해짐. 100%에 가까울수록 많이 큰 거. 속도가 빠르면 더 빨리 똑똑해짐.',
    top: 'AI 똑똑함', bottom: `회색 선 · 여러 속도 · 밝은 선 · 내가 고른 속도`,
    low: 0, high: 1, lines: [...family, { id: 'ai', data: ai, color: '#f2f2f2', dash: '', width: 2.8, opacity: 1, lag: .15 }], lead: ['ai'], markers: [
      { id: 'ai', m: Math.min(total, 12), text: `1년 ${n(ai[Math.min(total, 12)] * 100, 0)}%` },
      ...(total >= 60 ? [{ id: 'ai', m: 60, text: `5년 ${n(ai[60] * 100, 0)}%` }] : [])],
    readout: (m, v) => `${n(m / 12, 1)}년 뒤 · AI 똑똑함 ${n(v.ai * 100, 0)}%`
  }, {
    title: '지금 공부하면<br>실력 어떻게 됨?', label: '공부와 실력', formula: (math as any).growth,
    text: '공부하면 점수 오름. 처음엔 쑥쑥, 100점 가까워질수록 천천히. AI가 도와주면 더 빨리 오르고, 안 쓰면 조금씩 까먹음.',
    top: '종합 점수', bottom: `실선 지금 바로 공부 · 긴 점선 ${c.wait}개월 푹 자고 공부 · 짧은 점선 반만 자고 공부 · 가로선 목표 ${c.target}점`,
    low: 0, high: 100, target: c.target,
    lines: three.map((id, j) => ({ id, data: by(id).points.map(p => p.score), color: col(id), dash: dashes[j], width: 2.4, opacity: 1, lag: j * .06 })),
    lead: three, markers: three.filter(id => by(id).expert !== null).map(id => ({ id, m: by(id).expert!, text: `${id} ${month(by(id).expert)}` })),
    readout: (m, v) => `${n(m / 12, 1)}년 뒤 · ` + three.map(id => `${id} ${n(v[id], 0)}점`).join(' · ')
  }, {
    title: '자고 일어나면<br>이득임, 손해임?', label: '모은 이득', formula: (math as any).utility,
    text: '실력 오르면 돈 더 범. 거기서 공부에 쓴 돈이랑 시간 빼면 모은 이득. 마지막에 제일 높은 선이 1등.',
    top: '모은 이득', bottom: `1등 · ${s.recommended} ${names[s.recommended]} ${won(end(rec).utility)}`,
    low: uLow, high: uHigh, zero: true,
    lines: s.strategies.map((x, j) => ({ id: x.id, data: util[j], color: col(x.id), dash: dashes[j], width: x.id === s.recommended ? 3 : 1.8, opacity: x.id === s.recommended ? 1 : .8, lag: j * .04 })),
    lead: [s.recommended, 'B'].filter((v, i, a) => a.indexOf(v) === i),
    markers: [{ id: s.recommended, m: total, text: `${s.recommended} ${won(end(rec).utility)}` }],
    readout: (m, v) => { const top = IDS.reduce((a, b) => v[b] > v[a] ? b : a); return `${n(m / 12, 1)}년 뒤 · 지금 1등 ${top} ${names[top]} ${won(v[top])} · B ${won(v.B)}` }
  }]
}

export interface ReelOptions { finish?: string; skip?: string }
export function showReel(parent: HTMLElement, c: Config, s: Simulation, onEnd: () => void, opts: ReelOptions = {}) {
  const previous = document.activeElement as HTMLElement | null
  // Opened on purpose by the viewer, so it always animates; pause/skip stay available.
  const reduced = false
  const list = scenes(c, s)
  const total = c.years * 12
  let stage = 0, paused = false, closed = false, elapsed = 0, last = 0, raf = 0
  const dialog = document.createElement('div')
  dialog.className = 'reel-overlay'; dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-label', '계산 원리 영상')
  parent.append(dialog)
  const app = parent.querySelector<HTMLElement>('.workspace, .simple'); if (app) app.inert = true
  const overflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  function close() {
    if (closed) return
    closed = true; cancelAnimationFrame(raf); dialog.remove(); document.body.style.overflow = overflow
    if (app) app.inert = false
    try { localStorage.setItem(savedKey, 'seen') } catch { }
    if (previous?.isConnected && previous !== document.body) previous.focus()
    else parent.querySelector<HTMLElement>('[data-action="replay"]')?.focus()
    onEnd()
  }
  function go(next: number) {
    if (next > 2) return close()
    stage = Math.max(0, next); elapsed = 0; render()
  }

  function figure(sc: Scene) {
    const Y = (v: number) => 211 - 165 * (v - sc.low) / (sc.high - sc.low)
    const paths = sc.lines.map(l => {
      const d = l.data.map((v, m) => (m ? 'L' : 'M') + X(m, total).toFixed(1) + ',' + Y(v).toFixed(1)).join(' ')
      return `<path d="${d}" data-lag="${l.lag}" opacity="0" fill="none" stroke="${l.color}" stroke-width="${l.width}" stroke-opacity="${l.opacity}" stroke-dasharray="${l.dash}" stroke-linejoin="round" stroke-linecap="round"/>`
    }).join('')
    const guide = sc.target !== undefined ? `<path d="M32 ${Y(sc.target).toFixed(1)}H527" stroke="#6a6a6a" stroke-dasharray="3 5"/><text x="522" y="${(Y(sc.target) - 5).toFixed(1)}" text-anchor="end">목표 ${sc.target}</text>` : ''
    const zero = sc.zero && sc.low < 0 ? `<path d="M32 ${Y(0).toFixed(1)}H527" stroke="#4a4a4a"/>` : ''
    const markers = sc.markers.map((k, i) => {
      const line = sc.lines.find(l => l.id === k.id)!
      const x = X(k.m, total), y = Y(line.data[k.m])
      const anchor = x > 440 ? 'end' : 'start'
      const ty = 204 - i * 14
      return `<g class="reel-marker" data-m="${k.m}" opacity="0"><path d="M${x.toFixed(1)} ${y.toFixed(1)}V${ty + 3}" stroke="${line.color}" stroke-opacity=".45" stroke-dasharray="2 3"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="#0e0e0e" stroke="${line.color}" stroke-width="2"/><text x="${(x + (anchor === 'end' ? -5 : 5)).toFixed(1)}" y="${ty}" text-anchor="${anchor}" fill="${line.color}">${esc(k.text)}</text></g>`
    }).join('')
    const dots = sc.lead.map(id => `<circle class="reel-dot" data-id="${id}" r="4.5" fill="${sc.lines.find(l => l.id === id)!.color}" cx="32" cy="211"/>`).join('')
    return `<div class="reel-figure"><div class="reel-plot-title">${sc.top}</div><svg viewBox="0 0 548 240" aria-label="${esc(sc.top)}의 시간 변화" role="img"><defs><pattern id="dots" width="15" height="15" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".7" fill="#565656"/></pattern></defs><rect x="31" y="28" width="497" height="184" fill="url(#dots)"/><clipPath id="reel-clip"><rect class="reel-clip" x="0" y="0" width="32" height="240"/></clipPath><path class="reel-axis" d="M32 28V211H527" pathLength="1" stroke="#575757" fill="none"/>${guide}${zero}<g clip-path="url(#reel-clip)">${paths}</g><line class="reel-cursor" x1="32" x2="32" y1="28" y2="211" stroke="#ffffff" stroke-opacity=".18"/>${markers}${dots}<text x="31" y="232">지금</text><text x="528" y="232" text-anchor="end">${c.years}년</text></svg><div class="reel-readout" aria-hidden="true"></div><div class="reel-caption">${esc(sc.bottom)}</div></div>`
  }

  function paint() {
    const sc = list[stage]
    const draw = reduced ? 1 : Math.min(1, elapsed / DRAW)
    const p = ease(draw), idx = p * total, x = X(idx, total)
    dialog.querySelector('.reel-clip')?.setAttribute('width', (x + 1).toFixed(1))
    dialog.querySelectorAll<SVGPathElement>('[data-lag]').forEach(l => l.setAttribute('opacity', String(Math.min(1, Math.max(0, (draw - +l.dataset.lag!) * 8)))))
    const Y = (v: number) => 211 - 165 * (v - sc.low) / (sc.high - sc.low)
    const values: Record<string, number> = {}
    sc.lines.forEach(l => values[l.id] = at(l.data, idx))
    dialog.querySelector('.reel-cursor')?.setAttribute('x1', x.toFixed(1)); dialog.querySelector('.reel-cursor')?.setAttribute('x2', x.toFixed(1))
    dialog.querySelectorAll<SVGCircleElement>('.reel-dot').forEach(d => { d.setAttribute('cx', x.toFixed(1)); d.setAttribute('cy', Y(values[d.dataset.id!]).toFixed(1)) })
    dialog.querySelectorAll<SVGGElement>('.reel-marker').forEach(g => g.setAttribute('opacity', idx >= +g.dataset.m! - 1e-6 ? '1' : '0'))
    const ro = dialog.querySelector('.reel-readout'); if (ro) ro.textContent = sc.readout(idx, values)
    const bar = dialog.querySelector<HTMLElement>('[aria-current="step"] b i'); if (bar) bar.style.width = Math.min(100, elapsed / DURATION * 100) + '%'
  }
  function tick(now: number) {
    if (closed) return
    const dt = last ? Math.min(100, now - last) : 0
    last = now
    if (!paused) elapsed += dt
    if (elapsed >= DURATION) { go(stage + 1); if (closed) return }
    paint()
    raf = requestAnimationFrame(tick)
  }

  /** Wrap each word in a span so titles can rise in word by word. */
  const words = (html: string, start: number, step: number) => {
    let i = 0
    return html.split('<br>').map(line => line.split(' ').map(w => `<span class="w" style="--d:${start + (i++) * step}ms">${w}</span>`).join(' ')).join('<br>')
  }
  function render() {
    const focus = (document.activeElement as HTMLElement)?.getAttribute('data-reel')
    const sc = list[stage]
    dialog.innerHTML = `<div class="reel-shell${reduced ? ' still' : ''}"><header class="reel-top"><div class="brand">${logo}<span class="wordmark">should<b>I</b>sleep</span></div><button data-reel="skip" class="quiet">${opts.skip ?? '건너뛰기'} ${icon('arrow')}</button></header>
      <main class="reel-main" data-stage="${stage}"><div class="reel-intro"><div class="reel-kicker"><span class="pulse-dot"></span>수면 처방 원리 <span>/</span> ${sc.label} <span>${stage + 1} / 3</span></div><h1>${words(sc.title, 120, 90)}</h1><p>${words(sc.text, 520, 28)}</p></div>
      <div class="reel-visual">${figure(sc)}<div class="reel-equation">${sc.formula}</div></div></main>
      <footer class="reel-controls"><div class="reel-track">${list.map((a, i) => `<button data-reel="slide${i}" aria-label="${a.label}" aria-current="${i === stage ? 'step' : 'false'}" class="${i < stage ? 'filled' : ''}"><b><i></i></b><span>${a.label}</span></button>`).join('')}</div>
      <div class="button-row"><button class="icon-button" data-reel="pause" aria-label="${paused ? '재생' : '일시 정지'}">${icon(paused ? 'play' : 'pause')}</button><button class="solid" data-reel="next">${stage === 2 ? (opts.finish ?? '다 봤어요') : '다음 장면'} ${icon('arrow')}</button></div></footer></div>`
    dialog.querySelector<HTMLElement>('[data-reel="' + (focus ?? 'skip') + '"]')?.focus({ preventScroll: true })
    dialog.classList.toggle('paused', paused)
    paint()
  }
  function togglePause() {
    paused = !paused
    dialog.classList.toggle('paused', paused)
    const b = dialog.querySelector<HTMLElement>('[data-reel="pause"]')
    if (b) { b.setAttribute('aria-label', paused ? '재생' : '일시 정지'); b.innerHTML = icon(paused ? 'play' : 'pause') }
  }
  dialog.onclick = e => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-reel]'); if (!btn) return
    const act = btn.dataset.reel!
    if (act === 'skip') return close()
    if (act === 'pause') togglePause()
    else if (act === 'next') go(stage + 1)
    else go(Number(act.slice(-1)))
  }
  dialog.onkeydown = e => {
    if (e.key === 'Escape') close()
    else if (e.key === 'ArrowRight') go(stage + 1)
    else if (e.key === 'ArrowLeft') go(stage - 1)
    else if (e.key === ' ' && !(e.target as HTMLElement).closest('button')) { e.preventDefault(); togglePause() }
    else if (e.key === 'Tab') { const bs = Array.from(dialog.querySelectorAll<HTMLElement>('button')); if (e.shiftKey && document.activeElement === bs[0]) { e.preventDefault(); bs.at(-1)?.focus() } else if (!e.shiftKey && document.activeElement === bs.at(-1)) { e.preventDefault(); bs[0].focus() } }
  }
  render()
  raf = requestAnimationFrame(tick)
  return close
}
