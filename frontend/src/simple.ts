import { Config, Simulation, esc, icon, logo } from './types'
import { showReel, seenReel } from './reel'

/** Share-first home: four taps → one verdict card → post to X / Threads. */
export const handoffKey = 'shouldisleep.handoff.v1'

const DAILY = [[0.5, '30분'], [1, '1시간'], [2, '2시간'], [4, '4시간+']] as const
const LEVEL = [[10, '완전 뉴비'], [30, '기초는 뗌'], [50, '밥값은 함'], [65, '고수 바이브']] as const
const SPEED = [[0.1, '거북이'], [0.25, '보통'], [0.6, '빠르게'], [1.2, '로켓']] as const

interface Answers { job: string; daily: number; level: number; ai: number }
interface Verdict { kind: 'study' | 'sleep' | 'partial'; badge: string; title: string; sub: string; reasons: string[]; labels: string[]; share_text: string }

const xIcon = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.3L5.3 21H2.2l7.3-8.3L2 3h6.4l4.4 5.8L17.8 3Zm-1.1 16.2h1.7L7.4 4.7H5.6l11.1 14.5Z"/></svg>'
const threadsIcon = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M16.5 11.2c-.3-2.6-2-4-4.5-4-2.3 0-3.9 1.4-4.2 3.3"/><path d="M15.3 11.6c-1.7-.6-5.8-.7-6 1.8-.1 1.4 1.2 2.3 2.8 2.2 2.4-.1 3.6-1.9 3.6-4.4 0-4.2-2.5-6.7-6.2-6.7C5.6 4.5 3.5 7.3 3.5 12s2.3 7.5 6.6 7.5c3.6 0 5.7-1.4 6.8-3.6.9-1.9.5-4-1.6-5.1"/></svg>'

export function mountSimple(root: HTMLElement): () => void {
  let jobs: string[] = []
  let answers: Answers = { job: '', daily: 2, level: 10, ai: 0.25 }
  let ctl: AbortController | null = null, timer = 0, destroyed = false
  let current: Verdict | null = null
  /** 사용자가 실제로 고른 질문. 네 개를 다 골라야 처방전을 쓴다. */
  const picked = new Set<keyof Answers>()
  const ORDER: (keyof Answers)[] = ['job', 'daily', 'level', 'ai']
  const complete = () => ORDER.every(k => picked.has(k))
  let closeReel: (() => void) | null = null
  let defaults: any = null
  function configFor(): Config {
    const o = defaults.occupations.find((x: any) => x.name === answers.job) ?? defaults.occupations[0]
    return { ...defaults.config, occupation: o.name, weights: o.weights, hours: answers.daily * 30, initial: Array(5).fill(answers.level), rate: answers.ai,
      custom: o.weights.map((w: number) => Math.floor(answers.daily * 30 * w * 1e4) / 1e4) }
  }
  /** 첫 방문: 원리 영상 → 4문항 검사 → 자세한 계산 순서로 안내한다. */
  async function intro() {
    if (closeReel || !defaults) return
    const c = configFor()
    const sim: Simulation = await (await fetch('/api/simulate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) })).json()
    if (destroyed) return
    closeReel = showReel(root, c, sim, () => {
      closeReel = null
      root.querySelector<HTMLElement>('.s-questions')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      root.querySelector<HTMLInputElement>('.s-questions input:checked, .s-questions input')?.focus({ preventScroll: true })
    }, { finish: '처방받으러 ㄱㄱ', skip: '스킵하고 바로 처방' })
  }
  async function openReel(btn: HTMLElement) {
    if (closeReel || !defaults) return
    const label = btn.querySelector('span'); const old = label?.textContent ?? ''
    if (label) label.textContent = '로딩 중…'
    try {
      const c = configFor()
      const res = await fetch('/api/simulate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) })
      const sim: Simulation = await res.json()
      closeReel = showReel(root, c, sim, () => { closeReel = null }, { finish: current ? '내 처방전 다시 보기' : '처방받으러 ㄱㄱ' })
    } finally { if (label) label.textContent = old }
  }

  root.innerHTML = `<div class="simple">
    <header class="s-top"><a class="brand" href="/" aria-label="shouldIsleep 홈">${logo}<span class="wordmark">should<b>I</b>sleep</span></a>
      <button class="s-how" data-act="how">${icon('play')}<span>이거 어떻게 계산함?</span></button></header>
    <main id="main" class="s-main" tabindex="-1">
      <section class="s-hero"><h1>AI 기다리면서<br>자도 됨? <span class="s-zzz" aria-hidden="true">z<i>z</i><b>z</b></span></h1><p>탭 4번이면 끝. 수면 처방전 바로 나옴.</p></section>
      <form class="s-questions" aria-label="질문" onsubmit="return false"><p class="muted">베개 세팅 중…</p></form>
      <section class="s-result" aria-live="polite"></section>
    </main>
    <a class="s-peek" href="#" hidden data-act="peek"></a>
    <footer class="s-foot"><p>재미로 봐도 되는데 계산은 찐으로 함. 고른 답이랑 공개된 수식으로 돌린 결과라서 진로나 돈 문제 정답은 아님.</p>
      <p><a href="#dashboard" data-act="expert">딥하게 계산해 보기</a> · © ${new Date().getFullYear()} shouldIsleep</p></footer>
  </div>`
  const form = root.querySelector<HTMLFormElement>('.s-questions')!
  const result = root.querySelector<HTMLElement>('.s-result')!
  const peek = root.querySelector<HTMLAnchorElement>('.s-peek')!
  const watcher = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(([e]) => peek.classList.toggle('away', e.isIntersecting), { threshold: 0.2 }) : null
  watcher?.observe(result)

  const query = () => new URLSearchParams({ job: answers.job, daily: String(answers.daily), level: String(answers.level), ai: String(answers.ai) })
  const shareUrl = () => location.origin + '/?' + query().toString()

  function row(name: keyof Answers, q: string, options: readonly (readonly [number | string, string])[]) {
    return `<fieldset class="s-q"><legend>${q}</legend><div class="s-chips">${options.map(([v, label]) =>
      `<label class="s-chip"><input type="radio" name="${name}" value="${esc(v)}"${picked.has(name) && String(answers[name]) === String(v) ? ' checked' : ''}><span>${esc(label)}</span></label>`).join('')}</div></fieldset>`
  }
  function renderForm() {
    form.innerHTML = row('job', '1. 뭐 공부함?', jobs.map(j => [j, j] as const)) + row('daily', '2. 하루에 공부 몇 시간 가능?', DAILY) +
      row('level', '3. 지금 실력 솔직하게', LEVEL) + row('ai', '4. AI 크는 속도 예상은? 모르겠으면 보통 ㄱㄱ', SPEED)
  }
  form.addEventListener('change', e => {
    const t = e.target as HTMLInputElement
    if (t.type !== 'radio') return
    ;(answers as any)[t.name] = t.name === 'job' ? t.value : +t.value
    picked.add(t.name as keyof Answers)
    if (!complete()) {
      waiting()
      const next = ORDER.find(k => !picked.has(k))
      form.querySelector<HTMLElement>(`input[name="${next}"]`)?.closest('fieldset')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      return
    }
    history.replaceState(null, '', '?' + query().toString())
    window.clearTimeout(timer); timer = window.setTimeout(run, 120)
  })
  /** 아직 다 안 골랐을 때: 처방전 자리에 진행 상황만 보여 준다. */
  function waiting() {
    const left = ORDER.length - picked.size
    result.innerHTML = `<div class="s-wait"><div class="s-wait-bar"><i style="width:${picked.size / ORDER.length * 100}%"></i></div>
      <p>${picked.size === 0 ? '위에 4개만 답하면 여기 처방전 뜸.' : left === 1 ? '마지막 하나 남음. 거의 다 옴.' : `오 좋은데? ${left}개만 더 고르면 끝.`}</p>
      <small>${picked.size} / ${ORDER.length} 완료</small></div>`
    peek.hidden = true
  }

  async function run() {
    ctl?.abort(); ctl = new AbortController()
    result.classList.add('loading')
    try {
      const res = await fetch('/api/verdict?' + query().toString(), { signal: ctl.signal })
      if (!res.ok) throw new Error(res.status + ' ' + res.statusText)
      current = await res.json()
      render(current!)
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
      result.innerHTML = `<p class="error">헉, 처방전 쓰다 멈춤. 잠깐 있다가 다시 ㄱㄱ</p>`
    } finally { result.classList.remove('loading') }
  }

  function render(v: Verdict) {
    result.innerHTML = `
      <article class="s-card ${v.kind}">
        <p class="s-q-line">너의 수면 처방전</p>
        <span class="s-badge">${esc(v.badge)}</span>
        <h2>${esc(v.title)}</h2>
        <p class="s-sub">${esc(v.sub)}</p>
        <ol class="s-reasons">${v.reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ol>
        <ul class="s-tags">${v.labels.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
      </article>
      <div class="s-share" role="group" aria-label="결과 공유">
        <a class="s-btn x" data-act="x" href="#" target="_blank" rel="noopener">${xIcon}<span>X에 올리기</span></a>
        <a class="s-btn threads" data-act="threads" href="#" target="_blank" rel="noopener">${threadsIcon}<span>Threads에 올리기</span></a>
        <button class="s-btn" data-act="image">${icon('download')}<span>처방전 저장</span></button>
        <button class="s-btn" data-act="copy">${icon('bookmark')}<span>링크 복사</span></button>
      </div>
      <a class="s-next" href="#dashboard" data-act="expert">
        <span class="s-next-kicker">다음 단계 · 3 / 3</span>
        <b>이 처방전, 더 딥하게 파 볼래?</b>
        <span>방금 고른 답 그대로 공부법 6개가 레이스 뜀. 공부 시간이랑 AI 속도 직접 바꿔 보고, 내 공부 계획표도 받아 가.</span>
        <em>딥하게 보러 가기 ${icon('arrow')}</em>
      </a>`
    const text = v.share_text
    result.querySelector<HTMLAnchorElement>('[data-act="x"]')!.href = 'https://x.com/intent/post?' + new URLSearchParams({ text, url: shareUrl() })
    result.querySelector<HTMLAnchorElement>('[data-act="threads"]')!.href = 'https://www.threads.net/intent/post?' + new URLSearchParams({ text: text + '\n' + shareUrl() })
    peek.hidden = false
    peek.className = 's-peek ' + v.kind + (peek.classList.contains('away') ? ' away' : '')
    peek.innerHTML = `처방 나옴: <b>${esc(v.title)}</b> ↓`
  }

  async function saveImage(btn: HTMLElement) {
    const label = btn.querySelector('span')!
    label.textContent = '처방전 뽑는 중…'
    try {
      const res = await fetch('/card.png?' + query().toString() + '&format=tall')
      if (!res.ok || !res.headers.get('content-type')?.startsWith('image/png')) throw new Error('처방전 이미지 오류')
      const blob = await res.blob()
      const file = new File([blob], 'shouldisleep.png', { type: 'image/png' })
      if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ files: [file], text: current?.share_text })
      } else {
        const url = URL.createObjectURL(blob)
        const a = Object.assign(document.createElement('a'), { href: url, download: 'shouldisleep.png' })
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
      label.textContent = '저장 완!'
    } catch (error) {
      label.textContent = (error as Error).name === 'AbortError' ? '처방전 저장' : '저장 실패 · 다시 시도'
    }
    setTimeout(() => { label.textContent = '처방전 저장' }, 2000)
  }

  root.addEventListener('click', async e => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')
    if (!el) return
    const act = el.dataset.act
    if (act === 'peek') { e.preventDefault(); result.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
    if (act === 'image') saveImage(el)
    if (act === 'how') openReel(el)
    if (act === 'copy') {
      try { await navigator.clipboard.writeText(shareUrl()); el.querySelector('span')!.textContent = '복사 완!' }
      catch { prompt('이 링크 복사해 가', shareUrl()) }
      setTimeout(() => { const s = el.querySelector('span'); if (s) s.textContent = '링크 복사' }, 2000)
    }
    if (act === 'expert') {
      e.preventDefault()
      try {
        if (defaults) sessionStorage.setItem(handoffKey, JSON.stringify({ ...configFor(), fromSimple: complete() }))
      } catch { /* expert mode falls back to defaults */ }
      location.hash = 'dashboard'
    }
  })

  ;(async () => {
    try {
      const d = await (await fetch('/api/defaults')).json()
      if (destroyed) return
      defaults = d
      jobs = d.occupations.map((o: any) => o.name)
      const q = new URLSearchParams(location.search)
      const pick = <T extends number>(k: string, list: readonly (readonly [T, string])[], dflt: T) => { const v = Number(q.get(k)); return list.some(x => x[0] === v) ? v as T : dflt }
      answers = { job: jobs.includes(q.get('job') ?? '') ? q.get('job')! : jobs[0], daily: pick('daily', DAILY, 2), level: pick('level', LEVEL, 10), ai: pick('ai', SPEED, 0.25) }
      // 공유 링크로 들어온 경우에만 답을 미리 채운다.
      if (jobs.includes(q.get('job') ?? '')) picked.add('job')
      ;([['daily', DAILY], ['level', LEVEL], ['ai', SPEED]] as const).forEach(([k, list]) => { if (list.some(x => String(x[0]) === q.get(k))) picked.add(k) })
      renderForm()
      if (complete()) run(); else waiting()
      if (!seenReel() && !location.search) intro().catch(() => { /* 영상 없이도 검사는 가능 */ })
    } catch {
      form.innerHTML = '<p class="error">서버랑 연결이 안 됨. 잠깐 있다가 새로고침 ㄱㄱ</p>'
    }
  })()

  return () => { destroyed = true; closeReel?.(); window.clearTimeout(timer); ctl?.abort(); watcher?.disconnect(); root.innerHTML = '' }
}
