import math from './math.json'
import { drawChart, radar, Series } from './charts'
import { showReel, seenReel } from './reel'
import { handoffKey } from './simple'
import {
  Config, Simulation, Sensitivity, Monte, Occupation, Strategy, Point,
  names, skills, codes, colors, dashes, end, n, won, month, pct, esc, table, icon, logo
} from './types'

type View = 'dashboard' | 'sensitivity' | 'monte' | 'model' | 'roadmap'
const views: [View, string, string][] = [
  ['dashboard', '한눈에 보기', 'chart'], ['sensitivity', '만약에?', 'layers'], ['monte', '운이 다르면?', 'target'],
  ['roadmap', '공부 계획표', 'clock'], ['model', '계산 원리', 'focus']
]
const IDS = ['A', 'B', 'C', 'D', 'E', 'F']
const impactNames: Record<string, string> = {
  rate: 'AI가 똑똑해지는 속도', hours: '한 달 공부 시간', difficulty: '배우기 어려운 정도', alpha: 'AI가 대신해 주는 정도',
  opportunity: '공부 대신 일하면 버는 돈', discount: '미래 돈을 깎아 보는 비율', goal: '공부하면 기대하는 연봉'
}
const tex = math as Record<string, string>
/** 'AI가 똑똑해지는 속도'를 말로 */
const speedWord = (r: number) => r <= 0 ? '멈춤' : r < 0.18 ? '거북이' : r < 0.32 ? '보통' : r < 0.48 ? '조금 빠르게' : r < 0.9 ? '빠르게' : '로켓'
const easy = (text: string) => `<p class="easy"><b>쉽게 말하면</b> ${text}</p>`

class ApiError extends Error {}

async function api(path: string, body?: unknown, signal?: AbortSignal): Promise<Response> {
  const res = await fetch('/api/' + path, body === undefined ? { signal } : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal
  })
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    const detail = Array.isArray(data?.detail)
      ? data.detail.map((d: any) => (d.loc ?? []).filter((x: unknown) => x !== 'body').join('.') + ' ' + d.msg).join(' · ')
      : res.status + ' ' + res.statusText
    throw new ApiError(detail)
  }
  return res
}

const color = (id: string) => colors[IDS.indexOf(id)] ?? '#ccc'
const dash = (id: string) => dashes[IDS.indexOf(id)] ?? ''
const swatch = (id: string) => `<i class="swatch" style="--c:${color(id)}"></i>`
const stratName = (id: string) => `${swatch(id)}<b>${id}</b> ${names[id]}`
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0)
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v))
const hoursAt = (s: Strategy, m: number | null) => m === null ? null : s.points[m]?.hours ?? null

export function mount(root: HTMLElement): () => void {
  let config: Config
  let defaults: Config
  let occupations: Occupation[] = []
  let sim: Simulation | null = null
  let sens: Sensitivity | null = null
  let mc: Monte | null = null
  let alt: Simulation | null = null
  let altCtl: AbortController | null = null
  let view: View = (location.hash.slice(1) as View) || 'dashboard'
  if (!views.some(v => v[0] === view)) view = 'dashboard'
  let customTouched = false
  let focusStrategy = ''
  let roadmapStrategy = ''
  let timer = 0, sensTimer = 0, mcTimer = 0
  let simCtl: AbortController | null = null, sensCtl: AbortController | null = null, mcCtl: AbortController | null = null
  let disposers: (() => void)[] = []
  let closeReel: (() => void) | null = null
  let destroyed = false
  let welcome = false
  const explorer = { rate: 0.25, hours: 60, difficulty: 800, beta: 0.4, forget: 0, years: 20 }

  root.innerHTML = `<div class="workspace">
    <header class="topbar">
      <div class="brand">${logo}<span class="wordmark">should<b>I</b>sleep</span></div>
      <nav class="tabs" role="tablist" aria-label="화면">${views.map(([id, label, ic]) =>
        `<button role="tab" data-view="${id}" aria-selected="${id === view}">${icon(ic)}<span>${label}</span></button>`).join('')}</nav>
      <div class="actions">
        <a class="quiet back" href="${esc(location.pathname + location.search)}" data-simple title="간단 모드로 돌아가기">${icon('arrow')}<span>간단히 보기</span></a>
        <button class="quiet" data-action="replay" title="계산 원리 애니메이션">${icon('play')}<span>원리 영상</span></button>
      </div>
    </header>
    <div class="status" role="status" aria-live="polite"></div>
    <div class="layout">
      <aside class="settings" aria-label="설정"><p class="muted pad">세팅 중…</p></aside>
      <main class="center" id="main" tabindex="-1"></main>
      <aside class="results" aria-label="결과 요약"></aside>
    </div>
    <footer class="site-footer">
      <div class="footer-brand">${logo}<span class="wordmark">should<b>I</b>sleep</span><small>v1.0 · AI 기다리면서 자도 됨? 계산기</small></div>
      <nav aria-label="바닥글"><a href="#model">계산 원리</a><a href="#monte">운이 다르면?</a><a href="/docs" target="_blank" rel="noopener">API 문서</a><a href="/openapi.json" target="_blank" rel="noopener">OpenAPI</a></nav>
      <p>여기 숫자는 고른 값이랑 공개된 수식으로 돌린 "만약에" 결과임. 진로·돈 문제 정답은 아님. "전문가"는 게임 레벨 같은 기준이라 진짜 자격증이랑은 다름.</p>
      <p class="copy">© ${new Date().getFullYear()} shouldIsleep</p>
    </footer>
  </div>`
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!
  const settingsEl = $('.settings'), centerEl = $('.center'), resultsEl = $('.results'), statusEl = $('.status')

  function status(text: string, kind: 'info' | 'error' | 'busy' = 'info') {
    statusEl.textContent = text
    statusEl.dataset.kind = kind
  }

  // ---------- configuration helpers ----------
  function getPath(path: string): any {
    return path.split('.').reduce((o: any, k) => o?.[k], config)
  }
  function setPath(path: string, value: any) {
    const keys = path.split('.')
    let o: any = config
    for (const k of keys.slice(0, -1)) o = o[k]
    o[keys[keys.length - 1]] = value
  }
  function syncCustom() {
    if (!customTouched) config.custom = config.weights.map(w => +(config.hours * w).toFixed(4))
  }
  function payload(): Config {
    const c = clone(config)
    c.wait = Math.min(c.wait, c.years * 12)
    return c
  }
  function budgetProblem(): string | null {
    const rows = [config.custom, ...config.annual]
    const i = rows.findIndex(r => sum(r) > config.hours + 1e-7)
    if (i < 0) return null
    return (i === 0 ? '내 맘대로 계획' : `${i}년 차 계획`) + `의 합(${n(sum(rows[i]), 1)}시간)이 한 달 공부 시간 ${n(config.hours, 1)}시간보다 많음. 조금만 줄여 줘.`
  }

  // ---------- requests ----------
  function schedule(delay = 220) {
    window.clearTimeout(timer)
    timer = window.setTimeout(runSimulation, delay)
  }
  async function runSimulation() {
    const problem = budgetProblem()
    if (problem) { status(problem, 'error'); return }
    simCtl?.abort(); simCtl = new AbortController()
    status('계산 돌리는 중…', 'busy')
    try {
      const res = await api('simulate', payload(), simCtl.signal)
      sim = await res.json()
      status(`계산 끝! 공부 계획 ${sim!.diagnostics.candidates}개 비교 완료.`)
      renderCenter(); renderResults()
      if (!seenReel() && !closeReel) closeReel = showReel(root, config, sim!, () => { closeReel = null })
      window.clearTimeout(sensTimer); sensTimer = window.setTimeout(() => { runSensitivity(); runAlternative() }, 350)
      if (view === 'monte') { window.clearTimeout(mcTimer); mcTimer = window.setTimeout(runMonte, 350) } else mc = null
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
      status('값 한 번만 다시 봐 줘: ' + (e as Error).message, 'error')
    }
  }
  async function runSensitivity() {
    sensCtl?.abort(); sensCtl = new AbortController()
    try {
      const res = await api('sensitivity', payload(), sensCtl.signal)
      sens = await res.json()
      if (view === 'sensitivity') renderCenter()
      renderResults()
    } catch (e) {
      if ((e as Error).name !== 'AbortError') status('"만약에?" 계산이 안 됐어요: ' + (e as Error).message, 'error')
    }
  }
  async function runAlternative() {
    altCtl?.abort(); altCtl = new AbortController()
    try {
      const other = { ...payload(), model: config.model === 'improved' ? 'original' : 'improved' }
      alt = await (await api('simulate', other, altCtl.signal)).json()
      if (view === 'dashboard') { const el = centerEl.querySelector('[data-compare]'); if (el) el.innerHTML = compareTable() }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') alt = null
    }
  }
  function compareTable() {
    if (!sim || !alt) return '<p class="muted">비교 계산 중…</p>'
    const label = (m: string) => m === 'improved' ? '몸값 깎임' : '실력 깎임'
    const cur = config.model, other = cur === 'improved' ? 'original' : 'improved'
    const rows = IDS.map(id => {
      const a = sim!.strategies.find(s => s.id === id)!, b = alt!.strategies.find(s => s.id === id)!
      return [stratName(id), month(a.expert), month(b.expert), won(end(a).utility), won(end(b).utility)]
    })
    return table(['방법', `전문가 · ${label(cur)}`, `전문가 · ${label(other)}`, `이득 · ${label(cur)}`, `이득 · ${label(other)}`], rows) +
      `<p class="note">1등: "${label(cur)}" 계산 ${stratName(sim.recommended)} · "${label(other)}" 계산 ${stratName(alt.recommended)}. "실력 깎임"은 AI가 대신해 줄수록 내 실력이 줄어든다고 보고(원형), "몸값 깎임"은 실력은 그대로인데 그 가치가 줄어든다고 봐요(개선형).</p>`
  }
  async function runMonte() {
    mcCtl?.abort(); mcCtl = new AbortController()
    if (view === 'monte') { const el = centerEl.querySelector('.mc-state'); if (el) el.textContent = `${config.runs}회 실행 중…` }
    try {
      const res = await api('monte-carlo', payload(), mcCtl.signal)
      mc = await res.json()
      if (view === 'monte') renderCenter()
    } catch (e) {
      if ((e as Error).name !== 'AbortError') status('"운이 다르면?" 계산이 안 됐어요: ' + (e as Error).message, 'error')
    }
  }
  // ---------- settings panel ----------
  function range(path: string, label: string, min: number, max: number, step: number, fmt: (v: number) => string = v => n(v, 3), hint = '') {
    const v = path === 'daily' ? config.hours / 30 : getPath(path)
    return `<label class="field"><span class="field-head"><span>${label}</span><output data-out="${path}">${fmt(v)}</output></span>
      <input type="range" data-path="${path}" min="${min}" max="${max}" step="${step}" value="${v}" data-fmt="${fmtKey(fmt)}">${hint ? `<small>${hint}</small>` : ''}</label>`
  }
  const fmtTable: ((v: number) => string)[] = []
  function fmtKey(f: (v: number) => string) { let i = fmtTable.indexOf(f); if (i < 0) { fmtTable.push(f); i = fmtTable.length - 1 } return i }
  function num(path: string, label: string, step: number, unit = '', min = 0, max?: number) {
    return `<label class="field inline"><span>${label}</span><span class="num"><input type="number" data-path="${path}" min="${min}"${max !== undefined ? ` max="${max}"` : ''} step="${step}" value="${getPath(path)}">${unit ? `<em>${unit}</em>` : ''}</span></label>`
  }
  function vector(key: keyof Config, label: string, step: number, unit: string, max?: number) {
    const v = config[key] as number[]
    return `<fieldset class="vector"><legend>${label}${unit ? ` <em>${unit}</em>` : ''}</legend>${codes.map((c, i) =>
      `<label title="${skills[i]}"><span>${c}</span><input type="number" data-path="${key}.${i}" min="0"${max !== undefined ? ` max="${max}"` : ''} step="${step}" value="${v[i]}"></label>`).join('')}</fieldset>`
  }
  const hm = (v: number) => n(v, 2) + '시간'
  const daily = (v: number) => n(v, 2) + '시간 (한 달 ' + n(v * 30, 0) + '시간)'
  const per = (v: number) => n(v, 3) + '/년'
  const mo = (v: number) => v === 0 ? '안 잠' : n(v, 0) + '개월' + (v >= 12 ? ` (${n(v / 12, 1)}년)` : '')
  const yr = (v: number) => n(v, 0) + '년'
  const pt = (v: number) => n(v, 0) + '점'

  const aiHint = () => `1년 뒤 AI 똑똑함 ${pct(1 - Math.exp(-config.rate))}, 5년 뒤 ${pct(1 - Math.exp(-5 * config.rate))} (100%가 끝판왕)`
  function renderSettings() {
    const known = occupations.some(o => o.name === config.occupation)
    const occ = known ? occupations : [...occupations, { name: config.occupation, weights: config.weights }]
    settingsEl.innerHTML = `
      <section class="panel"><h2>${icon('settings')} ① 너에 대해 알려 줘</h2>
        <label class="field"><span class="field-head"><span>뭐 공부함?</span></span>
          <select data-occupation>${occ.map(o => `<option${o.name === config.occupation ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}</select></label>
        <p class="mini">이 분야에서 중요한 정도</p>
        <div class="weights" aria-label="분야에서 중요한 정도">${codes.map((c, i) => `<span title="${skills[i]}"><b>${c}</b>${n(config.weights[i] * 100, 0)}%</span>`).join('')}</div>
        <details class="sub"><summary>목록에 없는 분야 만들기</summary>
          <label class="field"><span class="field-head"><span>분야 이름</span></span><input type="text" data-new-name maxlength="100" placeholder="예: 요리사"></label>
          <fieldset class="vector"><legend>얼마나 중요한지 <em>숫자 클수록 중요 (합은 알아서 맞춰 줌)</em></legend>${codes.map((c, i) =>
            `<label title="${skills[i]}"><span>${c}</span><input type="number" data-new-weight="${i}" min="0" step="0.05" value="${config.weights[i]}"></label>`).join('')}</fieldset>
          <button class="solid small" data-action="add-occupation">만들고 고르기</button>
        </details>
        ${range('daily', '하루에 공부하는 시간', 0, 24, 0.25, daily)}
        ${range('rate', 'AI가 똑똑해지는 속도', 0, 2, 0.01, v => speedWord(v) + ' (' + n(v, 2) + ')', aiHint())}
        ${range('wait', '자는 기간', 0, config.years * 12, 1, mo, '공부 쉬고 AI 기다리는 기간. "푹 자고 공부"에 쓰임.')}
        ${range('years', '내다볼 기간', 1, 50, 1, yr, '몇 년 뒤까지 계산할지 정하기.')}
      </section>
      <section class="panel"><h2>${icon('target')} ② 지금 실력과 목표</h2>
        <p class="mini">0점은 완전 처음, 100점은 만렙.</p>
        ${codes.map((c, i) => range('initial.' + i, `${skills[i]}`, 0, 100, 1, pt)).join('')}
        ${range('target', '목표 종합 점수', 0, 100, 1, pt, '종합 점수 이만큼 찍으면 "전문가" 인정.')}
        ${range('floor', '과목별 최소 점수', 0, 100, 1, pt, `${codes.slice(0, 4).join('·')} 네 개 다 이 점수 넘어야 함.`)}
        <p class="note">여기서 "전문가"는 게임 레벨 같은 거. 진짜 자격증이랑은 다름.</p>
      </section>
      <details class="panel adult"><summary><h2>${icon('chart')} 어른용 설정 · 돈 계산</h2></summary>
        <p class="mini">공부하면 돈 얼마나 더 버는지, 공부에 돈 얼마나 드는지 정하기.</p>
        ${num('income', '지금 1년에 버는 돈', 1000000, '원')}
        ${num('goal', '공부하면 1년에 벌 돈', 1000000, '원')}
        ${num('cost', '공부 1시간에 드는 돈', 500, '원')}
        ${num('opportunity', '공부 대신 일하면 버는 돈', 500, '원/시간')}
        ${num('alternative', '쉬는 시간의 가치', 500, '원/시간')}
        ${num('ai_cost', 'AI 구독료', 1000, '원/달')}
        ${num('discount', '미래 돈을 깎아 보는 비율', 0.005, '/년', 0, 100)}
        <p class="note">미래 100만 원은 지금 100만 원보다 덜 귀해서 살짝 깎아서 더함.</p>
      </details>
      <details class="panel" ${config.annual.length || customTouched ? 'open' : ''}><summary><h2>${icon('layers')} 내 맘대로 계획 만들기 (E)</h2></summary>
        <p class="mini">과목마다 한 달에 몇 시간 할지 직접 정해 봐.</p>
        ${vector('custom', '한 달 공부 시간', 0.5, '시간', 744)}
        <p class="note" data-custom-sum>${customSumText()}</p>
        ${vector('starts', '몇 달 뒤부터 시작?', 1, '개월', 1200)}
        <div class="annual"><div class="annual-head"><b>해마다 다르게 하기</b><span class="muted">비워 두면 위 계획대로</span></div>
          ${config.annual.map((row, y) => `<div class="annual-row"><span>${y + 1}년</span>${row.map((v, i) =>
            `<input type="number" aria-label="${y + 1}년 ${codes[i]}" data-path="annual.${y}.${i}" min="0" step="0.5" value="${v}">`).join('')}<button class="icon-button" data-remove-year="${y}" aria-label="${y + 1}년 삭제">${icon('close')}</button></div>`).join('')}
          ${config.annual.length < config.years ? `<button class="quiet small" data-action="add-year">${config.annual.length + 1}년 차 계획 추가</button>` : ''}
        </div>
      </details>
      <details class="panel adult"><summary><h2>${icon('focus')} 어른용 설정 · 수학 계수</h2></summary>
        <div class="segmented" role="radiogroup" aria-label="계산 방식">
          ${(['improved', 'original'] as const).map(m => `<button role="radio" data-model="${m}" aria-checked="${config.model === m}">${m === 'improved' ? 'AI가 몸값을 깎음' : 'AI가 실력을 깎음'}</button>`).join('')}
        </div>
        <p class="note">왼쪽(기본): 실력은 그대로인데 AI 때문에 그 실력 몸값이 떨어짐. 오른쪽: AI한테 기대다 보니 실력 자체가 줄어듦.</p>
        ${vector('difficulty', '배우기 어려운 정도', 10, '시간', 1e8)}
        ${vector('beta', 'AI가 공부를 도와주는 정도', 0.05, '', 100)}
        ${vector('alpha', 'AI가 대신해 주는 정도', 0.05, '', 100)}
        ${vector('forget', '잊어버리는 속도', 0.01, '/년', 100)}
        ${vector('gamma', 'AI 덕분에 가치가 커지는 정도', 0.05, '', 100)}
        ${range('substeps', '계산 촘촘함', 1, 4, 1, v => '한 달에 ' + n(v, 0) + '번')}
        <div class="two">${num('runs', '"운이 다르면?" 반복 횟수', 100, '번', 1, 5000)}${num('seed', '주사위 번호(시드)', 1, '', 0)}</div>
        <button class="quiet small" data-action="reset">처음 값으로 되돌리기</button>
      </details>`
  }
  function customSumText() {
    const s = sum(config.custom)
    return `합계 ${n(s, 1)} / 한 달 ${n(config.hours, 1)}시간` + (s > config.hours + 1e-7 ? ' — 너무 많음!' : customTouched ? '' : ' · 지금은 중요도 따라 알아서 나눠 놓음')
  }

  settingsEl.addEventListener('input', e => {
    const t = e.target as HTMLInputElement
    const path = t.dataset.path
    if (!path) return
    if (t.value === '' || !Number.isFinite(+t.value)) return
    let v = +t.value
    if (path === 'daily') {
      const old = config.hours
      config.hours = +(v * 30).toFixed(4)
      if (customTouched && old > 0 && sum(config.custom) > config.hours) config.custom = config.custom.map(x => x * config.hours / old)
      config.annual = config.annual.map(r => sum(r) > config.hours && sum(r) > 0 ? r.map(x => x * config.hours / sum(r)) : r)
    } else {
      if (['years', 'substeps', 'wait', 'seed', 'runs'].includes(path) || path.startsWith('starts.')) v = Math.round(v)
      setPath(path, v)
      if (path.startsWith('custom.')) customTouched = true
    }
    if (path === 'years') {
      config.wait = Math.min(config.wait, config.years * 12)
      config.annual = config.annual.slice(0, config.years)
      const w = settingsEl.querySelector<HTMLInputElement>('[data-path="wait"]')
      if (w) { w.max = String(config.years * 12); w.value = String(config.wait); updateOut('wait') }
    }
    syncCustom()
    updateOut(path, t)
    const cs = settingsEl.querySelector('[data-custom-sum]'); if (cs) cs.textContent = customSumText()
    if (path === 'daily' && !customTouched) config.custom.forEach((x, i) => { const el = settingsEl.querySelector<HTMLInputElement>(`[data-path="custom.${i}"]`); if (el) el.value = String(x) })
    if (path === 'rate') { const s = t.parentElement?.querySelector('small'); if (s) s.textContent = aiHint() }
    schedule()
  })
  function updateOut(path: string, t?: HTMLInputElement) {
    const el = t ?? settingsEl.querySelector<HTMLInputElement>(`[data-path="${path}"]`)
    const out = settingsEl.querySelector(`[data-out="${path}"]`)
    if (out && el?.dataset.fmt) out.textContent = fmtTable[+el.dataset.fmt]((path === 'daily' ? config.hours / 30 : getPath(path)))
  }
  settingsEl.addEventListener('change', e => {
    const t = e.target as HTMLSelectElement
    if (t.matches('[data-occupation]')) {
      const o = occupations.find(x => x.name === t.value)
      if (o) { config.occupation = o.name; config.weights = [...o.weights]; syncCustom(); renderSettings(); schedule(0) }
    }
  })
  settingsEl.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button')
    if (!b) return
    if (b.dataset.model) { config.model = b.dataset.model as Config['model']; renderSettings(); schedule(0); return }
    if (b.dataset.removeYear) { config.annual.splice(+b.dataset.removeYear, 1); renderSettings(); schedule(0); return }
    const act = b.dataset.action
    if (act === 'add-year') { config.annual.push([...config.custom]); renderSettings(); schedule(0) }
    if (act === 'reset') { config = clone(defaults); customTouched = false; renderSettings(); schedule(0) }
    if (act === 'add-occupation') {
      const name = settingsEl.querySelector<HTMLInputElement>('[data-new-name]')!.value.trim()
      const raw = codes.map((_, i) => Math.max(0, +settingsEl.querySelector<HTMLInputElement>(`[data-new-weight="${i}"]`)!.value || 0))
      const total = sum(raw)
      if (!name) { status('분야 이름 적어 줘.', 'error'); return }
      if (total <= 0) { status('하나는 0보다 커야 함.', 'error'); return }
      const weights = raw.map(x => +(x / total).toFixed(6))
      weights[weights.indexOf(Math.max(...weights))] += +(1 - sum(weights)).toFixed(6)
      occupations = [...occupations.filter(o => o.name !== name), { name, weights }]
      config.occupation = name; config.weights = weights; syncCustom()
      renderSettings(); schedule(0)
      status(`'${name}' 분야 추가 완!`)
    }
  })

  // ---------- center views ----------
  function dispose() { disposers.forEach(d => d()); disposers = [] }
  function chart(id: string, g: Parameters<typeof drawChart>[1]) {
    const host = centerEl.querySelector<HTMLElement>(`[data-chart="${id}"]`)
    if (host) disposers.push(drawChart(host, g))
  }
  const byId = (id: string) => sim!.strategies.find(s => s.id === id)!
  const yearsAxis = (pts: Point[]) => pts.map(p => p.month / 12)
  function strategySeries(pick: (p: Point) => number): Series[] {
    return sim!.strategies.map(s => ({ id: s.id, name: `${s.id} ${names[s.id]}`, data: s.points.map(pick), color: color(s.id), dash: dash(s.id) }))
  }
  function card(title: string, body: string, cls = '') {
    return `<section class="card ${cls}"><h3>${title}</h3>${body}</section>`
  }

  function renderCenter() {
    dispose()
    root.querySelectorAll<HTMLElement>('[data-view]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.view === view)))
    if (!sim) { centerEl.innerHTML = '<p class="muted pad">계산 돌리는 중…</p>'; return }
    if (view === 'dashboard') renderDashboard()
    else if (view === 'sensitivity') renderSensitivity()
    else if (view === 'monte') renderMonte()
    else if (view === 'model') renderModel()
    else renderRoadmap()
  }

  function renderDashboard() {
    const s = sim!
    if (!focusStrategy) focusStrategy = s.recommended
    const focus = byId(focusStrategy)
    const best = Math.max(...s.strategies.map(x => end(x).utility))
    const rows = s.strategies.map(x => {
      const e = end(x)
      return [stratName(x.id) + (x.id === s.recommended ? ' <span class="tag">1등</span>' : ''), month(x.expert), won(e.utility) + (e.utility === best ? ' ▲' : ''),
        month(x.breakeven), n(e.hours, 0) + '시간', n(e.unused, 0) + '시간', n(e.score, 0) + '점']
    })
    centerEl.innerHTML = `${welcome ? `
      <section class="welcome" role="note"><div><b>아까 고른 답으로 미리 채워 둠.</b>
        <span>이제 왼쪽 막대 움직여 봐. 공부 시간이나 AI 속도 바꾸면 결과가 바로 바뀜. 위에 "공부 계획표" 누르면 하루·일주일 계획도 나옴.</span></div>
        <button class="icon-button" data-action="welcome-close" aria-label="안내 닫기">${icon('close')}</button></section>` : ''}
      <section class="hero">
        <div><p class="kicker">자세한 계산 · ${esc(config.occupation)}</p>
        <h1>공부법 6개, 누가 이김?</h1>
        <p class="lead">하루 ${n(config.hours / 30, 1)}시간씩, AI가 "${speedWord(config.rate)}" 똑똑해진다고 할 때 앞으로 ${config.years}년 돌려 봄. 왼쪽 값 바꾸면 바로 다시 계산됨.</p></div>
        <div class="quick">
          <label>분야<select data-quick="occupation">${occupationOptions()}</select></label>
          <label>하루 공부<input type="number" data-quick="daily" min="0" max="24" step="0.5" value="${+(config.hours / 30).toFixed(2)}"><em>시간</em></label>
          <label>AI 속도<input type="number" data-quick="rate" min="0" max="100" step="0.05" value="${config.rate}"><em>${speedWord(config.rate)}</em></label>
        </div>
      </section>
      ${card('공부법 6개 성적표', easy(`같은 시간 쓰는 공부법 6개 비교함. "모은 이득" 제일 큰 게 1등.`) + table(['방법', '전문가 되는 때', `${config.years}년 동안 모은 이득`, '본전 찾는 때', '공부한 시간', '쉰 시간', '마지막 점수'], rows) +
        `<p class="note">모은 이득 = 공부해서 더 번 돈 − 공부에 쓴 돈. 아무것도 안 배운 나랑 비교한 값.${sameAE() ? ' E(내 맘대로 계획)는 아직 안 건드려서 A랑 똑같음. 왼쪽 "내 맘대로 계획 만들기"에서 바꿔 봐.' : ''}</p>`, 'wide')}
      ${card('종합 점수, 어떻게 오름?', easy(`선이 위로 갈수록 실력 업. 점선(목표 ${config.target}점) 넘으면 전문가.`) + '<div class="chart" data-chart="score"></div>', 'wide')}
      ${card('이득은 어떻게 쌓임?', easy('처음엔 공부에 돈이랑 시간 들어서 0 아래로 내려감. 실력 오르면 다시 올라옴.') + '<div class="chart" data-chart="utility"></div>', 'wide')}
      <section class="card"><div class="card-head"><h3>실력 모양 (전과 후)</h3><select data-focus aria-label="전략 선택">${IDS.map(id => `<option value="${id}"${id === focusStrategy ? ' selected' : ''}>${id} ${names[id]}</option>`).join('')}</select></div>
        ${radar(end(focus).skills, focus.points[0].skills)}
        <p class="note">점선: 지금 · 실선: ${config.years}년 뒤 (${names[focusStrategy]})</p>
        ${table(['과목', '지금', `${config.years}년 뒤`], codes.map((c, i) => [skills[i], n(focus.points[0].skills[i], 0), n(end(focus).skills[i], 0)]))}</section>
      ${card('AI는 얼마나 똑똑해짐?', easy('100%에 가까울수록 AI가 많이 큰 거.') + '<div class="chart" data-chart="ai"></div>')}
      ${card(`과목별 점수 · ${names[focusStrategy]}`, '<div class="chart" data-chart="skills"></div>', 'wide')}
      ${card('지금까지 공부한 시간', '<div class="chart" data-chart="hours"></div>')}
      ${card('지금까지 쉰 시간', '<div class="chart" data-chart="unused"></div>')}
      <details class="card wide adult-card"><summary><h3>어른용: 원형·개선 계산 비교와 정확도</h3></summary>
        <div data-compare>${compareTable()}</div>
        <dl class="facts"><dt>최적화 방법</dt><dd>${esc(s.diagnostics.method)}</dd><dt>비교한 계획 수</dt><dd>${s.diagnostics.candidates}개</dd><dt>계산 간격</dt><dd>${n(s.diagnostics.step_months, 3)}개월</dd><dt>간격을 반으로 줄였을 때 점수 차</dt><dd>${n(s.diagnostics.max_score_difference, 6)}점</dd></dl><p class="note">D·F는 여러 후보 중 가장 좋은 걸 고른 것이라 "세상에서 가장 좋은 답"이라고 보장하지는 않아요.</p></details>`
    const labels = yearsAxis(s.strategies[0].points)
    chart('score', { title: '종합 점수', unit: '점', axis: '년', labels, series: strategySeries(p => p.score), min: 0, max: 100, target: config.target })
    chart('utility', { title: '모은 이득', unit: '원', axis: '년', labels, series: strategySeries(p => p.utility), format: won })
    chart('ai', { title: 'AI 똑똑함', unit: '%', axis: '년', labels, series: [{ id: 'ai', name: 'AI 똑똑함', data: s.strategies[0].points.map(p => p.ai * 100), color: '#d6d6d6' }], min: 0, max: 100, format: v => n(v, 0) + '%' })
    chart('skills', { title: '과목별 점수', unit: '점', axis: '년', labels, min: 0, max: 100, target: config.floor,
      series: codes.map((c, i) => ({ id: c, name: skills[i], data: focus.points.map(p => p.skills[i]), color: ['#8fb8de', '#e3a368', '#9fd3a8', '#d8c46a', '#bfa3e0'][i], dash: '' })) })
    chart('hours', { title: '공부한 시간', unit: '시간', axis: '년', labels, series: strategySeries(p => p.hours), format: v => n(v, 0) })
    chart('unused', { title: '쉰 시간', unit: '시간', axis: '년', labels, series: strategySeries(p => p.unused), format: v => n(v, 0) })
  }
  function sameAE() {
    const a = byId('A'), e = byId('E')
    return a.points.every((p, i) => Math.abs(p.utility - e.points[i].utility) < 1e-6 && Math.abs(p.score - e.points[i].score) < 1e-9)
  }
  function occupationOptions() {
    const known = occupations.some(o => o.name === config.occupation)
    const occ = known ? occupations : [...occupations, { name: config.occupation, weights: config.weights }]
    return occ.map(o => `<option${o.name === config.occupation ? ' selected' : ''}>${esc(o.name)}</option>`).join('')
  }

  function renderSensitivity() {
    if (!sens) { centerEl.innerHTML = '<p class="muted pad">"만약에?"를 계산 돌리는 중…</p>'; return }
    const g = sens
    const rates = [...new Set(g.grid.map(c => c.rate))].sort((a, b) => a - b)
    const hours = [...new Set(g.grid.map(c => c.hours))].sort((a, b) => b - a)
    const cell = (h: number, r: number) => g.grid.find(c => c.hours === h && c.rate === r)!
    const sleepCells = g.grid.filter(c => c.winner === 'B').length
    const bestWait = g.waits.reduce((a, b) => b.utility > a.utility ? b : a)
    const winners = IDS.map(id => [id, g.grid.filter(c => c.winner === id).length] as const).filter(x => x[1] > 0)
    const maxImpact = Math.max(...g.impacts.map(i => Math.abs(i.change)), 1)
    const maxMarginal = Math.max(...g.marginal.map(Math.abs), 1)
    const heat = `<div class="table-scroll"><table class="heat"><thead><tr><th scope="col">한 달 공부 ↓ · AI 속도 →</th>${rates.map(r => `<th scope="col"${r === config.rate ? ' class="current"' : ''}>${speedWord(r)}<br><small>${n(r, 2)}</small></th>`).join('')}</tr></thead><tbody>${hours.map(h =>
      `<tr><th scope="row"${h === config.hours ? ' class="current"' : ''}>${n(h, 0)}시간</th>${rates.map(r => {
        const c = cell(h, r); const cur = h === config.hours && r === config.rate
        return `<td style="--c:${color(c.winner)}" class="${cur ? 'current' : ''}" title="${names[c.winner]} · ${won(c.utility)}"><b>${c.winner}</b><small>${won(c.utility)}</small></td>`
      }).join('')}</tr>`).join('')}</tbody></table></div>`
    centerEl.innerHTML = `
      ${card('AI 속도랑 공부 시간이 달라지면?', easy('칸마다 그 조건에서 1등 한 공부법 글자. 굵은 테두리 칸이 지금 고른 값.') + heat + `<div class="legend-row">${winners.map(([id, k]) => `<span>${stratName(id)} ${k}칸</span>`).join('')}</div>
        <p class="note">"푹 자고 공부"(B)가 1등 한 칸: ${g.grid.length}칸 중 ${sleepCells}칸.</p>`, 'wide')}
      ${card('몇 달 자는 게 제일 이득?', easy('가로는 공부 시작 전에 자는 달 수(개월), 세로는 모은 이득. 제일 높은 데가 베스트 자는 기간.') + `<div class="chart" data-chart="waits"></div><p class="callout">${bestWait.wait === 0
        ? '안 자고 바로 시작할 때 이득 최대. 지금 조건이면 AI 기다리며 자는 건 손해.'
        : `${bestWait.wait}개월 자고 시작할 때 이득 ${won(bestWait.utility)}로 최대. 바로 시작보다 ${won(bestWait.utility - g.waits[0].utility)} 더 많음.`}</p>`, 'wide')}
      ${card('AI가 일을 더 많이(적게) 대신해 주면?', easy('"AI가 대신해 주는 정도"를 0배~2배로 바꿔 봄.') + table(['대신해 주는 정도', ...IDS.map(id => stratName(id)), '1등'], g.replacement.map(r => {
        const top = r.strategies.reduce((a, b) => b.utility > a.utility ? b : a)
        return [n(r.factor, 1) + '배', ...r.strategies.map(s => won(s.utility)), stratName(top.id)]
      })), 'wide')}
      ${card('1시간 더 하면 무슨 과목이 이득?', easy('매달 그 과목 1시간씩 더 하면 이득이 얼마나 바뀌는지. 오른쪽(초록)이면 득, 왼쪽(주황)이면 손해.') + `<div class="bars">${g.marginal.map((v, i) => bar(skills[i], v, maxMarginal, won(v))).join('')}</div>`)}
      ${card('결과를 가장 크게 흔드는 것', easy('값을 10% 늘리면 이득이 얼마나 바뀌는지. 위에 있을수록 중요한 값.') + `<div class="bars">${g.impacts.map(i => bar(impactNames[i.key] ?? i.key, i.change, maxImpact, won(i.change))).join('')}</div>`)}`
    chart('waits', { title: '자는 기간별 이득', unit: '원', axis: '개월', labels: g.waits.map(w => w.wait), series: [{ id: 'B', name: '자고 나서 공부', data: g.waits.map(w => w.utility), color: color('B') }], format: won })
  }
  function bar(label: string, v: number, max: number, text: string) {
    const w = Math.abs(v) / max * 50
    return `<div class="bar"><span>${label}</span><div class="track"><i class="${v < 0 ? 'neg' : 'pos'}" style="width:${w}%"></i></div><b>${text}</b></div>`
  }

  function renderMonte() {
    const runs = `<div class="mc-controls"><label>몇 번 돌려 봄?<input type="number" data-mc="runs" min="1" max="5000" step="100" value="${config.runs}"></label><label>주사위 번호<input type="number" data-mc="seed" min="0" step="1" value="${config.seed}"></label><button class="solid small" data-action="run-mc">다시 굴리기</button><span class="mc-state muted">${mc ? '' : '굴리는 중…'}</span></div>`
    if (!mc) { centerEl.innerHTML = card('운이 다르면 어떻게 됨?', runs, 'wide'); window.clearTimeout(mcTimer); mcTimer = window.setTimeout(runMonte, 50); return }
    const m = mc
    centerEl.innerHTML = `
      ${card('운이 다르면 어떻게 됨?', runs + easy(`미래는 아무도 모름. 그래서 AI 속도, 공부 효율, 과목 난이도를 조금씩 바꿔서 ${n(m.runs, 0)}번 다시 돌려 봄.`) + table(['방법', '운 좋으면', '보통', '운 나쁘면', '전문가 될 확률', '1등 한 비율'], m.strategies.map(s =>
        [stratName(s.id), month(s.p05), month(s.median), month(s.p95), pct(s.success), pct(s.win)])) +
        `<p class="note">"운 좋으면/보통/운 나쁘면"은 전문가 되는 때(전문가 된 경우만 셈). "1등 한 비율"은 ${n(m.runs, 0)}번 중에 그 공부법이 이득 1등 한 비율.</p>`, 'wide')}
      ${card('전문가 될 확률', `<div class="bars">${m.strategies.map(s => bar(`${s.id} ${names[s.id]}`, s.success, 1, pct(s.success))).join('')}</div>`)}
      ${card('1등 한 비율', `<div class="bars">${m.strategies.map(s => bar(`${s.id} ${names[s.id]}`, s.win, 1, pct(s.win))).join('')}</div>`)}
      <details class="card wide adult-card"><summary><h3>어른용: 어떻게 흔들었는지</h3></summary><dl class="facts"><dt>반복</dt><dd>${n(m.runs, 0)}회</dd><dt>난수</dt><dd>NumPy default_rng(seed=${m.seed})</dd>
        <dt>분포</dt><dd>시나리오마다 독립 승수 8개 ~ 삼각분포 Tri(0.75, 1, 1.25): AI 발전율 r, 전체 학습 효율, 전체 대체 계수 α, 역량별 난이도 H 5개</dd>
        <dt>정책</dt><dd>기준 시나리오에서 정한 전략별 시간표를 모든 표본에 공통 적용(재최적화 없음)</dd></dl>
        <p class="callout">진짜 통계로 구한 확률은 아님. 정해 둔 범위 안에서 주사위 굴린 결과.</p></details>`
  }

  function renderModel() {
    const variables: [string, string, string, string][] = [
      ['t', '경과 시간', '년', `0 ~ ${config.years}`], ['r', 'AI 발전율', '1/년', n(config.rate, 3)],
      ['A(t)', 'AI 발전 지수 = 1−e^{−rt}', '0~1', '첫해 말 ' + n(1 - Math.exp(-config.rate), 3)],
      ['X_i', '역량 i의 점수', '0~100점', config.initial.map(v => n(v, 0)).join(' / ')],
      ['u_i', '연간 학습 시간 = 12 × 월 시간', '시간/년', config.custom.map(v => n(v * 12, 0)).join(' / ')],
      ['H_i', '습득 난이도 시간 상수', '시간', config.difficulty.map(v => n(v, 0)).join(' / ')],
      ['β_i', 'AI 학습 가속(보조) 계수', '무차원', config.beta.join(' / ')],
      ['α_i', 'AI 대체 계수', '무차원', config.alpha.join(' / ')],
      ['d_i', config.model === 'original' ? '쇠퇴율 = α_i r (원형)' : '개인 망각률 f_i (개선형)', '1/년', (config.model === 'original' ? config.alpha.map(a => a * config.rate) : config.forget).map(v => n(v, 3)).join(' / ')],
      ['γ_i', 'AI 보완(생산성) 계수', '무차원', config.gamma.join(' / ')],
      ['s_i(t)', '시장가치 잔존율', '0~1', config.model === 'original' ? '1 (원형)' : 'e^{−α_i r t}'],
      ['w_i', '분야별 가중치', '합 1', config.weights.map(v => n(v, 2)).join(' / ')],
      ['δ', '연속 할인율', '1/년', n(config.discount, 3)]
    ]
    const block = (key: string, title: string, text: string) => `<div class="formula"><h4>${title}</h4><div class="tex">${tex[key] ?? ''}</div><p>${text}</p></div>`
    const kid = card('계산기 머릿속 요약', `<ol class="steps">
        <li><b>공부하면 점수 오름.</b> 처음엔 쑥쑥, 100점 가까워질수록 천천히. 안 쓰면 조금씩 까먹음.</li>
        <li><b>AI는 해마다 똑똑해짐.</b> 똑똑한 AI가 공부를 도와줘서 점수가 더 빨리 오름. 그래서 "나중에 하면 더 쉬움" 각이 나옴.</li>
        <li><b>근데 AI가 대신해 주는 일은 몸값이 떨어짐.</b> AI가 잘하는 과목일수록 그 점수로 버는 돈이 줄어듦.</li>
        <li><b>점수 높으면 돈 더 범.</b> 공부엔 돈이랑 시간이 듦. 번 돈에서 쓴 돈 뺀 게 "모은 이득".</li>
        <li><b>공부법 6개를 똑같은 조건으로 돌림.</b> 지금 바로, 푹 자고, 반만 자고… 모은 이득 제일 큰 게 1등.</li>
      </ol><p class="note">자고 일어나면 공부는 쉬워지는데, 그동안 못 번 돈이랑 늦어진 실력이 아까울 수 있음. 계산기가 이 둘을 저울에 달아 봄.</p>`, 'wide')
    centerEl.innerHTML = `
      ${kid}
      <section class="card wide"><h3>직접 해 보기: 값 바꾸면 그래프 어떻게 변함?</h3>
        <p class="note">한 과목을 20점에서 시작한다고 치고 계산함. 막대 움직여 봐.</p>
        <div class="explorer">${([
          ['rate', 'AI가 똑똑해지는 속도', 0, 2, 0.01], ['hours', '한 달 공부 시간', 0, 200, 1], ['difficulty', '배우기 어려운 정도', 50, 3000, 10],
          ['beta', 'AI가 공부를 도와주는 정도', 0, 2, 0.05], ['forget', '잊어버리는 속도', 0, 1, 0.01], ['years', '몇 년 볼지', 1, 50, 1]
        ] as [keyof typeof explorer, string, number, number, number][]).map(([k, l, a, b, s]) =>
          `<label class="field"><span class="field-head"><span>${l}</span><output data-xout="${k}">${n(explorer[k], 3)}</output></span><input type="range" data-x="${k}" min="${a}" max="${b}" step="${s}" value="${explorer[k]}"></label>`).join('')}</div>
        <div class="grid2"><div class="chart" data-chart="x-ai"></div><div class="chart" data-chart="x-skill"></div></div>
      </section>
      <details class="card wide adult-card"><summary><h3>어른용: 진짜 수식과 변수 보기</h3></summary>
      ${card('핵심 수식', `
        ${block('ai', 'AI 발전 지수', 'r이 클수록 AI 지수가 빨리 1에 접근합니다. r=0이면 항상 0입니다.')}
        ${block('growth', '역량 성장', '남은 성장 여지(100−X)에 비례해 성장하고 망각·쇠퇴율 d에 비례해 감소합니다. β는 AI가 학습을 돕는 보완 효과입니다.')}
        ${block(config.model, config.model === 'improved' ? '개선 모형 (현재)' : '원형 모형 (현재)', config.model === 'improved'
          ? '개인 역량의 망각(f)과 시장가치 하락(α)을 분리합니다. AI 대체는 점수를 깎지 않고 그 점수의 시장가치를 낮춥니다.'
          : '원형은 AI 대체가 개인 역량 자체를 깎는다고 봅니다(d=αr). 시장가치 하락과 역량 감소가 같은 항으로 표현됩니다.')}
        ${block(config.model === 'improved' ? 'original' : 'improved', config.model === 'improved' ? '원형 모형 (비교)' : '개선 모형 (비교)', '설정 패널의 모형 전환으로 두 모형의 결과를 비교할 수 있습니다.')}
        ${block('solver', '월별 정확 적분', '한 달 동안 k=u(1+βA)/H를 월 중간 값으로 고정하면 위 미분방정식의 해가 닫힌 형태로 주어집니다. 점수는 항상 0~100을 유지합니다.')}
        ${block('score', '종합 역량', '전문가 판정에 쓰는 가중합입니다.')}
        ${block('target', '전문가 기준', `종합 ${config.target}점 이상이고 K·L·E·J가 모두 ${config.floor}점 이상인 첫 달입니다.`)}
        ${block('market', '시장 점수', 'γ는 AI 활용으로 같은 역량의 가치가 커지는 보완 효과, s는 대체에 따른 가치 하락입니다.')}
        ${block('benefit', '월 편익', '같은 달 아무것도 배우지 않은 경우(M₀)와의 차이만 편익으로 계산해 대체 효과를 중복 차감하지 않습니다.')}
        ${block('cost', '월 비용', '학습 시간 × (직접비 + 기회비용과 대체 가치 중 큰 값) + 학습한 달의 AI 비용.')}
        ${block('monthly', '누적 순효용 (이산형)', '')}
        ${block('utility', '누적 순효용 (연속형)', '')}
        ${block('roi', '학습 투자수익률', '할인 비용이 0이면 산정하지 않습니다.')}
        ${block('budget', '시간 예산 제약', '모든 전략에 같은 월 예산을 적용하고 쓰지 않은 시간은 별도 집계합니다.')}
        ${block('objectives', '두 최적화 목적 (D, F)', 'D는 도달 시점 최소화, F는 종점 역량 최대화를 독립적으로 탐색합니다.')}`, 'wide formulas')}
      ${card('변수 설명 · 현재 값', '<div class="left-table">' + table(['기호', '의미', '단위', '현재 값 (K/L/E/J/T)'], variables.map(v => v.map(esc))) + '</div>', 'wide')}
      ${card('모델의 한계와 개선 방향', `<ul class="plain">
        <li>모든 계수(H, β, α, γ, 가중치)는 가설이며 직무별 종단 자료로 추정하지 않았습니다. 근거 등급은 research/ 폴더에 있습니다.</li>
        <li>소득 격차를 점수 100점 차이로 선형 환산합니다. 실제 임금은 비선형이고 자격·네트워크·운에 좌우됩니다.</li>
        <li>AI 발전은 결정론적 지수 경로 하나입니다. 불연속적 도약이나 정체는 몬테카를로 승수로만 일부 반영됩니다.</li>
        <li>A는 모든 달에 B 이상의 역량을 가집니다(해의 순서 보존). 자는 쪽이 이기려면 아낀 비용이 실력 차이로 놓친 편익보다 커야 합니다.</li>
        <li>D·F는 연도별 포화 근사 후보 중 최선이며 전역 최적이 아닙니다. 월말 관측은 월내 기준 통과를 놓칠 수 있습니다.</li>
        <li>개선 방향: 직무별 임금·숙련 패널로 계수 추정, AI 경로의 확률 과정화, 정보 획득 후 재최적화(실물옵션) 반영.</li></ul>`, 'wide')}
      </details>`
    drawExplorer()
  }
  function drawExplorer() {
    disposers.forEach(d => d()); disposers = []
    const e = explorer
    const months = e.years * 12
    const labels: number[] = [], ai: number[] = [], withAi: number[] = [], noAi: number[] = []
    let x1 = 20, x0 = 20
    const step = (x: number, beta: number, m: number) => {
      const a = 1 - Math.exp(-e.rate * (m - 0.5) / 12)
      const k = 12 * e.hours * (1 + beta * a) / e.difficulty, lam = k + e.forget
      if (lam === 0) return x
      const g = Math.exp(-lam / 12)
      return x * g + 100 * k * (1 - g) / lam
    }
    for (let m = 0; m <= months; m++) {
      if (m > 0) { x1 = step(x1, e.beta, m); x0 = step(x0, 0, m) }
      labels.push(m / 12); ai.push(1 - Math.exp(-e.rate * m / 12)); withAi.push(x1); noAi.push(x0)
    }
    chart('x-ai', { title: 'AI 똑똑함', unit: '%', axis: '년', labels, min: 0, max: 100, format: v => n(v, 0) + '%', range: false, series: [{ id: 'a', name: 'AI 똑똑함', data: ai.map(v => v * 100), color: '#d6d6d6' }] })
    chart('x-skill', { title: '과목 점수', unit: '점', axis: '년', labels, min: 0, max: 100, range: false, series: [
      { id: 'w', name: 'AI가 도와줄 때', data: withAi, color: color('D') }, { id: 'o', name: 'AI 없이 혼자', data: noAi, color: color('B'), dash: '6 4' }] })
  }
  centerEl.addEventListener('input', e => {
    const t = e.target as HTMLInputElement
    const k = t.dataset.x as keyof typeof explorer | undefined
    if (k) { explorer[k] = +t.value; const o = centerEl.querySelector(`[data-xout="${k}"]`); if (o) o.textContent = n(explorer[k], 3); drawExplorer() }
  })

  function renderRoadmap() {
    const s = sim!
    if (!roadmapStrategy) roadmapStrategy = s.recommended
    const st = byId(roadmapStrategy)
    const first = st.points.find(p => sum(p.allocation) > 0) ?? st.points[1]
    const firstAlloc = first?.allocation ?? [0, 0, 0, 0, 0]
    const order = firstAlloc.map((v, i) => [v, i] as const).sort((a, b) => b[0] - a[0])
    const deferred = codes.map((_, i) => i).filter(i => {
      const early = st.points.slice(1, Math.max(2, config.wait + 1))
      return early.every(p => p.allocation[i] < 1e-9)
    })
    const atFloor = codes.slice(0, 4).map((_, i) => i).filter(i => config.initial[i] >= config.floor)
    const delegate = s.delegate
    const days = ['월', '화', '수', '목', '금', '토', '일']
    const daily = firstAlloc.map(v => v / 30)
    const weekly = firstAlloc.map(v => v * 7 / 30)
    const monthsShown = st.points.slice(1, 13)
    const years = Array.from({ length: config.years }, (_, y) => st.points[(y + 1) * 12]).filter(Boolean)
    const annual = Array.from({ length: config.years }, (_, y) => st.points[y * 12 + 1]?.allocation ?? [0, 0, 0, 0, 0])
    centerEl.innerHTML = `
      <section class="card wide"><div class="card-head"><h3>나의 공부 계획표</h3><select data-roadmap aria-label="계획표 방법">${IDS.map(id => `<option value="${id}"${id === roadmapStrategy ? ' selected' : ''}>${id} ${names[id]}${id === s.recommended ? ' (1등)' : ''}</option>`).join('')}</select></div>
        <p class="lead">${stratName(roadmapStrategy)} · 전문가 되는 때 ${month(st.expert)} · ${config.years}년 동안 모은 이득 ${won(end(st).utility)}</p>
        ${first && first.month > 1 ? `<p class="callout">이 공부법은 처음 ${first.month - 1}개월 동안 잠. 아래 계획은 공부 시작하는 ${first.month}개월째부터.</p>` : ''}</section>
      ${card('하루 계획', `<div class="bars">${daily.map((v, i) => bar(skills[i], v, Math.max(...daily, 1e-9), n(v * 60, 0) + '분')).join('')}</div><p class="note">하루에 모두 ${n(sum(daily) * 60, 0)}분</p>`)}
      ${card('일주일 계획', table(['요일', '시간', '오늘의 중심 과목'], days.map((d, j) => {
        const focus = order.filter(o => o[0] > 0)
        const pick = focus.length ? focus[j % focus.length][1] : -1
        return [d, n(sum(weekly) / 7 * 60, 0) + '분', pick < 0 ? '쉬는 날' : `${skills[pick]} 조금 더`]
      })) + `<p class="note">일주일에 ${n(sum(weekly), 1)}시간: ${weekly.map((v, i) => `${codes[i]} ${n(v, 1)}`).join(' · ')}</p>`)}
      ${card('첫 1년 달마다 목표', table(['달', '종합 점수', '가장 낮은 과목 점수', '이달 공부', '모은 이득'], monthsShown.map(p =>
        [p.month + '개월', n(p.score, 1) + '점', n(Math.min(...p.skills.slice(0, 4)), 1) + '점', n(sum(p.allocation), 1) + '시간', won(p.utility)])), 'wide')}
      ${card('해마다 점수 변화', table(['해', ...codes, '종합', '전문가?'], years.map((p, y) =>
        [(y + 1) + '년', ...p.skills.map(v => n(v, 0)), n(p.score, 0), st.expert !== null && st.expert <= p.month ? '달성!' : '—'])), 'wide')}
      ${card('해마다 한 달 공부 시간', table(['해', ...codes, '합계'], annual.map((a, y) => [(y + 1) + '년', ...a.map(v => n(v, 1)), n(sum(a), 1)])) + '<p class="note">D·F는 해마다 계획을 새로 짬. E는 왼쪽 "내 맘대로 계획" 그대로 감.</p>', 'wide')}
      ${card('먼저 공부할 순서', `<ol class="plain">${order.filter(o => o[0] > 0).map(([v, i]) => `<li><b>${skills[i]}</b> — 한 달 ${n(v, 1)}시간 (${pct(v / Math.max(sum(firstAlloc), 1e-9))})</li>`).join('') || '<li>공부 시간 0. 일단 시간부터 만들자.</li>'}</ol>`)}
      ${card('나중에 해도 되는 것', `<ul class="plain">
        ${delegate.map(i => `<li><b>${skills[i]}</b> — AI가 제일 잘 대신해 줌.</li>`).join('')}
        ${deferred.filter(i => !delegate.includes(i)).map(i => `<li><b>${skills[i]}</b> — 이 공부법은 처음 ${config.wait}개월 동안 안 함.</li>`).join('')}
        ${atFloor.map(i => `<li><b>${skills[i]}</b> — 이미 최소 점수 ${config.floor}점 넘음.</li>`).join('')}
        ${!delegate.length && !deferred.length && !atFloor.length ? '<li>지금은 미뤄도 되는 과목 없음.</li>' : ''}</ul>`)}`
  }

  centerEl.addEventListener('change', e => {
    const t = e.target as HTMLSelectElement | HTMLInputElement
    if (t.matches('[data-focus]')) { focusStrategy = t.value; renderCenter() }
    else if (t.matches('[data-roadmap]')) { roadmapStrategy = t.value; renderCenter() }
    else if (t.dataset.quick) {
      const q = t.dataset.quick
      if (q === 'occupation') { const o = occupations.find(x => x.name === t.value); if (o) { config.occupation = o.name; config.weights = [...o.weights] } }
      else if (t.value !== '' && Number.isFinite(+t.value)) {
        if (q === 'daily') config.hours = Math.min(744, Math.max(0, +t.value * 30))
        if (q === 'rate') config.rate = Math.min(100, Math.max(0, +t.value))
        if (customTouched && sum(config.custom) > config.hours && sum(config.custom) > 0) { const k = config.hours / sum(config.custom); config.custom = config.custom.map(x => x * k) }
        config.annual = config.annual.map(r => sum(r) > config.hours && sum(r) > 0 ? r.map(x => x * config.hours / sum(r)) : r)
      }
      syncCustom(); renderSettings(); schedule(0)
    } else if (t.dataset.mc) {
      if (t.value !== '' && Number.isFinite(+t.value)) {
        const v = Math.round(+t.value)
        if (t.dataset.mc === 'runs') config.runs = Math.min(5000, Math.max(1, v)); else config.seed = Math.max(0, v)
        renderSettings()
      }
    }
  })
  centerEl.addEventListener('click', e => {
    if ((e.target as HTMLElement).closest('[data-action="welcome-close"]')) { welcome = false; centerEl.querySelector('.welcome')?.remove(); return }
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-action="run-mc"]')
    if (b) { mc = null; renderCenter() }
  })

  // ---------- result panel ----------
  function renderResults() {
    if (!sim) { resultsEl.innerHTML = ''; return }
    const s = sim
    const rec = byId(s.recommended), A = byId('A'), B = byId('B'), C = byId('C')
    const uA = end(A).utility, uB = end(B).utility, uR = end(rec).utility
    const reached = s.strategies.filter(x => x.expert !== null)
    const fastest = reached.length ? reached.reduce((a, b) => b.expert! < a.expert! ? b : a) : null
    const hA = hoursAt(A, A.expert), hF = fastest ? hoursAt(fastest, fastest.expert) : null
    const saved = hA !== null && hF !== null ? hA - hF : null
    const reasons: string[] = []
    reasons.push(`"${names[rec.id]}"(${rec.id})가 ${config.years}년 동안 모은 이득이 ${won(uR)}로 1등.`)
    if (rec.id !== 'A') reasons.push(`"지금 바로 공부"보다 ${won(uR - uA)} 더 많음.`)
    if (uB > uA) reasons.push(`${config.wait}개월 푹 자고 공부하면 ${won(uB - uA)} 더 이득. 지금 조건이면 자도 됨!`)
    else reasons.push(`${config.wait}개월 푹 자면 ${won(uA - uB)} 손해. 자는 동안 못 번 돈이 아낀 돈보다 큼.`)
    if (A.expert !== null && B.expert !== null) reasons.push(`자고 시작하면 전문가 되는 게 ${n(B.expert - A.expert, 0)}개월 늦어짐.`)
    if (C.expert !== null && (A.expert === null || C.expert < A.expert)) reasons.push(`AI가 대신해 줄 과목은 미루고 딴 과목에 몰빵하면(C) 전문가 ${A.expert === null ? '가능해짐' : n(A.expert - C.expert, 0) + '개월 빨리 찍음'}.`)
    if (!reached.length) reasons.push('어떤 공부법으로도 기간 안에 전문가는 무리. 하루 공부 시간이나 내다볼 기간 늘려 봐.')
    const impacts = sens?.impacts.slice(0, 4) ?? []
    resultsEl.innerHTML = `
      <section class="panel highlight"><p class="kicker">1등 방법</p><h2 class="big">${stratName(rec.id)}</h2>
        <p class="metric">${won(uR)}<small>${config.years}년 동안 모은 이득</small></p></section>
      <section class="panel"><h3>전문가가 되는 때</h3>
        <p class="metric">${month(rec.expert)}<small>1등 방법 기준${rec.expert !== null ? ` · 약 ${n(rec.expert / 12, 1)}년 뒤` : ''}</small></p>
        ${fastest ? `<p class="note">가장 빨리 되는 방법: ${stratName(fastest.id)} ${month(fastest.expert)}</p>` : ''}</section>
      <section class="panel"><h3>아낄 수 있는 공부 시간</h3>
        <p class="metric">${saved === null ? '계산 불가' : n(saved, 0) + '시간'}<small>${saved === null ? '전문가 못 되는 공부법이 있음' : `"지금 바로 공부"보다 전문가가 될 때까지 덜 쓰는 시간`}</small></p>
        <p class="note">푹 자고 공부하면 쉬는 시간: ${n(end(B).unused, 0)}시간</p></section>
      <section class="panel"><h3>먼저 공부할 과목</h3><ol class="chips">${s.priority.map(i => `<li>${skills[i]}</li>`).join('') || '<li>없음</li>'}</ol></section>
      <section class="panel"><h3>AI한테 맡겨도 되는 과목</h3><ul class="chips">${s.delegate.map(i => `<li>${skills[i]}</li>`).join('') || '<li>없음</li>'}</ul></section>
      <section class="panel"><h3>왜 1등임?</h3><ul class="plain reasons">${reasons.map(r => `<li>${r}</li>`).join('')}</ul></section>
      <section class="panel"><h3>결과를 가장 크게 흔드는 것</h3>${impacts.length ? `<ol class="plain">${impacts.map(i => `<li>${impactNames[i.key] ?? i.key} <b class="${i.change < 0 ? 'neg' : 'pos'}">${i.change >= 0 ? '+' : ''}${won(i.change)}</b></li>`).join('')}</ol><p class="note">값을 10% 늘리면 "지금 바로 공부" 이득이 이만큼 바뀜.</p>` : '<p class="muted">계산 중…</p>'}</section>`
  }

  // ---------- top bar ----------
  root.querySelector('.topbar')!.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button')
    if (!b) return
    if (b.dataset.view) {
      view = b.dataset.view as View
      history.pushState(null, '', '#' + view)
      renderCenter()
      centerEl.focus({ preventScroll: true })
      return
    }
    const act = b.dataset.action
    if (act === 'replay' && sim && !closeReel) closeReel = showReel(root, config, sim, () => { closeReel = null })
  })
  const onKey = (e: KeyboardEvent) => {
    const tabs = Array.from(root.querySelectorAll<HTMLElement>('[role="tab"]'))
    const i = tabs.indexOf(document.activeElement as HTMLElement)
    if (i < 0 || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
    const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]
    next.focus(); next.click()
  }
  root.addEventListener('keydown', onKey)
  const onHash = () => {
    const next = location.hash.slice(1) as View
    if (views.some(v => v[0] === next) && next !== view) { view = next; renderCenter(); centerEl.focus({ preventScroll: true }); window.scrollTo({ top: 0 }) }
  }
  window.addEventListener('hashchange', onHash)

  // ---------- boot ----------
  ;(async () => {
    try {
      const d = await (await api('defaults')).json()
      if (destroyed) return
      defaults = d.config
      config = clone(defaults)
      try {
        const handoff = sessionStorage.getItem(handoffKey)
        if (handoff) {
          const { fromSimple: _from, ...h } = JSON.parse(handoff)
          config = { ...config, ...h }; sessionStorage.removeItem(handoffKey)
          if (!h.custom) syncCustom()
          if (_from) welcome = true
        }
      } catch { /* ignore broken handoff */ }
      occupations = [...d.occupations]
      renderSettings(); renderCenter(); runSimulation()
    } catch (e) {
      status('서버랑 연결이 안 됨: ' + (e as Error).message + ' — 서버 켜져 있는지 확인해 줘.', 'error')
    }
  })()

  return () => {
    destroyed = true
    window.clearTimeout(timer); window.clearTimeout(sensTimer); window.clearTimeout(mcTimer)
    simCtl?.abort(); sensCtl?.abort(); mcCtl?.abort(); altCtl?.abort()
    closeReel?.(); dispose()
    root.removeEventListener('keydown', onKey)
    window.removeEventListener('hashchange', onHash)
    root.innerHTML = ''
  }
}
