// Run: node step3-4-check.cjs (also runs the step 1/2 regression suite).
const assert = require('node:assert/strict')
const { createLoader } = require('./step1-2-check.cjs')
const load = createLoader()
const countdown = load('src/utils/countdown.ts')
const date = load('src/utils/dateUtils.ts')
const originalZone = process.env.TZ
try {
  for (const zone of ['Asia/Taipei', 'Asia/Tokyo', 'America/New_York']) {
    process.env.TZ = zone
    for (const [now, target, expected] of [
      ['2026-10-24T03:00:00Z', '2026-10-25T15:00:00Z', [0, 0, 1, 12]],
      ['2026-01-31T03:00:00Z', '2026-02-28T03:00:00Z', [1, 0, 0, 0]],
      ['2026-12-31T03:00:00Z', '2027-01-31T03:00:00Z', [1, 0, 0, 0]],
      ['2026-10-24T03:00:00Z', '2026-10-23T03:00:00Z', [0, 0, 0, 0]],
    ]) assert.deepEqual(Object.values(countdown.calcRemainingMWDH(new Date(target), Date.parse(now))), expected)
  }
} finally { if (originalZone === undefined) delete process.env.TZ; else process.env.TZ = originalZone }
assert.deepEqual(Object.values(countdown.calcRemainingDHMS(new Date(90_061_000), 0)), [1, 1, 1, 1])
for (const [now, today] of [['2026-10-25T14:59:59Z', 25], ['2026-10-25T15:00:00Z', 26]]) {
  assert.equal(date.generateCalendar(2026, 9, new Date(now)).find(day => day.isToday).day, today)
}

function mount(file, exportName, initialProps, start = '2026-10-25T14:59:59Z') {
  const slots = [], effects = [], timers = new Map(), frames = new Map(), listeners = new Map()
  let cursor = 0, tree, rendering = false, nextId = 0, confettiCalls = 0
  let now = Date.parse(start), props = initialProps
  class ClockDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])) }
    static now() { return now }
  }
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]))
  const memo = (fn, deps) => {
    const index = cursor++
    if (!slots[index] || !same(slots[index].deps, deps)) slots[index] = { value: fn(), deps }
    return slots[index].value
  }
  const hooks = {
    useState(initial) {
      const index = cursor++
      if (!slots[index]) slots[index] = { value: typeof initial === 'function' ? initial() : initial }
      return [slots[index].value, next => { slots[index].value = typeof next === 'function' ? next(slots[index].value) : next }]
    },
    useRef(initial) {
      const index = cursor++
      if (!slots[index]) slots[index] = new Proxy({ current: initial }, {
        set(target, key, value) { assert(!rendering, 'Ref write during render'); target[key] = value; return true },
      })
      return slots[index]
    },
    useMemo: memo, useCallback: (fn, deps) => memo(() => fn, deps),
    useEffect(effect, deps) {
      const index = cursor++
      if (!slots[index] || !same(slots[index].deps, deps)) effects.push(() => {
        slots[index]?.cleanup?.(); slots[index] = { deps, effect, cleanup: effect() }
      })
    },
    lazy: loader => ({ lazy: true, loader }), Suspense: 'suspense', memo: component => component,
  }
  hooks.useLayoutEffect = hooks.useEffect
  const document = {
    body: { appendChild() {} }, visibilityState: 'visible', getElementById: () => null, querySelectorAll: () => [],
    createElement: () => ({ style: {}, setAttribute() {}, remove() {} }),
    addEventListener: (key, fn) => { if (!listeners.has(key)) listeners.set(key, new Set()); listeners.get(key).add(fn) },
    removeEventListener: (key, fn) => listeners.get(key)?.delete(fn),
  }
  const window = {
    setInterval: (callback, delay) => { const id = ++nextId; timers.set(id, { callback, delay, repeat: true }); return id },
    clearInterval: id => timers.delete(id),
    setTimeout: (callback, delay) => { const id = ++nextId; timers.set(id, { callback, delay, repeat: false }); return id },
    clearTimeout: id => timers.delete(id),
    requestAnimationFrame: callback => { const id = ++nextId; frames.set(id, callback); return id },
    cancelAnimationFrame: id => frames.delete(id),
  }
  const element = (type, props, key) => ({ type, props, key })
  const componentLoad = createLoader({
    react: hooks,
    'react-dom': { createPortal: (children, target) => ({ type: 'portal', props: { children, target } }) },
    'react/jsx-runtime': { jsx: element, jsxs: element, Fragment: 'fragment' },
    'framer-motion': { AnimatePresence: 'presence', motion: { div: 'motion.div', aside: 'motion.aside', dialog: 'motion.dialog' } },
    'canvas-confetti': { create: () => () => { confettiCalls++; return null } },
    './utils/memberTachieImages': { resolveMemberTachieUrl: () => null, resolveMemberTachieNewUrl: () => null },
  }, { Date: ClockDate, window, document, performance: { now: () => now },
    localStorage: { getItem: key => key === 'vspo_welcome_seen' ? '1' : null, setItem() {} } })
  let Component = componentLoad(file)[exportName]
  const nativeDialog = {
    open: false, shown: 0, closed: 0,
    showModal() { this.open = true; this.shown++ },
    close() { this.open = false; this.closed++ },
  }
  function render() {
    cursor = 0; rendering = true
    try { tree = Component(props) } finally { rendering = false }
    if (tree?.type === 'motion.dialog') tree.props.ref.current = nativeDialog
    while (effects.length) effects.shift()()
  }
  function find(predicate, node) {
    if (arguments.length < 2) node = tree
    if (!node || typeof node !== 'object') return null
    if (Array.isArray(node)) return node.map(n => find(predicate, n)).find(Boolean)
    return predicate(node) ? node : find(predicate, node.props?.children)
  }
  const text = node => node == null || typeof node === 'boolean' ? '' : typeof node !== 'object' ? String(node) :
    Array.isArray(node) ? node.map(text).join('') : text(node.props?.children)
  render()
  return {
    render, find, text, document, nativeDialog,
    renderChild(name) {
      const child = find(node => node.type?.name === name)
      assert(child, `Missing child: ${name}`)
      Component = child.type; props = child.props; render()
    },
    update(next) { props = { ...props, ...next }; render() },
    tick(delay, time) { now = Date.parse(time); for (const timer of [...timers.values()]) if (timer.delay === delay) timer.callback(); render() },
    visible(time) { now = Date.parse(time); for (const listener of listeners.get('visibilitychange') ?? []) listener(); render() },
    click(label) { const button = find(n => n.type === 'button' && text(n) === label); assert(button, label); button.props.onClick(); render() },
    unmount() { for (const slot of slots) slot?.cleanup?.() },
    get tree() { return tree }, get timers() { return timers.size }, get frames() { return frames.size },
    get listeners() { return [...listeners.values()].reduce((sum, set) => sum + set.size, 0) },
    get confettiCalls() { return confettiCalls },
  }
}

const app = mount('src/App.tsx', 'default', {})
const eventProps = () => app.find(n => n.type?.name === 'EventModalInner').props
const sidebarProps = name => app.find(n => n.type?.name === name).props
const initial = eventProps().nowTime
assert(!app.find(n => n.type?.lazy))
assert.equal(eventProps().currentEvent.date.toISOString(), '2026-10-25T15:00:00.000Z')
// The minute refresh checks crossing first, even if it beats the 250ms timer.
app.tick(60_000, '2026-10-25T15:00:00Z')
assert.equal(app.confettiCalls, 2)
assert(eventProps().nowTime > initial)
// The birthday stays on the main card once its midnight has passed.
assert.equal(eventProps().currentEvent.date.toISOString(), '2026-10-25T15:00:00.000Z')
assert.equal(eventProps().currentEvent.memberId, 'kokage')
assert(app.find(n => n.type?.name === 'TodayCelebration'))
assert(!app.find(n => n.type?.name === 'CountdownDisplayInner'))
assert.equal(sidebarProps('LeftSidebar').nowTime, eventProps().nowTime)
assert.equal(sidebarProps('RightSidebar').nowTime, eventProps().nowTime)
app.tick(250, '2026-10-25T15:00:00Z')
assert.equal(app.confettiCalls, 2)
app.visible('2026-10-26T15:01:00Z')
assert.equal(eventProps().nowTime, Date.parse('2026-10-26T15:01:00Z'))
assert(eventProps().currentEvent.date.getTime() > Date.parse('2026-10-26T15:00:00Z'))
assert(app.find(n => n.type?.name === 'CountdownDisplayInner'))
const labels = load('src/utils/i18n.ts')
app.click(labels.t('jp', 'app.slideshow'))
assert.equal(app.timers, 3)
app.find(n => n.type === 'button' && n.props['aria-label'] === labels.t('jp', 'app.calendar')).props.onClick()
app.render()
sidebarProps('RightSidebar').onPreview({ event: eventProps().currentEvent })
app.render()
assert.equal(app.timers, 2)
app.find(n => n.type === 'button' && n.props['aria-label'] === labels.t('jp', 'rightSidebar.close')).props.onClick()
app.render()
const previewHost = () => app.find(n => n.type?.name === 'EventActionModal').props
assert(previewHost().preview, 'Parent keeps the preview alive when the drawer closes')
assert.equal(app.timers, 2)
previewHost().onClose(); app.render()
assert.equal(previewHost().preview, null)
assert.equal(app.timers, 3, 'Closing the owned preview resumes slideshow')
app.click(labels.t('jp', 'app.quiz'))
assert(app.find(n => n.type?.lazy && n.props.isOpen))
const firstQuizKey = app.find(n => n.type?.lazy).key
app.find(n => n.type?.lazy).props.onClose(); app.render()
assert(app.find(n => n.type?.lazy && !n.props.isOpen))
app.click(labels.t('jp', 'app.quiz'))
assert.notEqual(app.find(n => n.type?.lazy).key, firstQuizKey)
app.find(n => n.type?.lazy).props.onClose(); app.render()
app.click(labels.t('jp', 'nav.timeline'))
assert(app.find(n => n.type?.lazy && n.props.isOpen))
app.unmount()
assert.equal(app.timers, 0); assert.equal(app.frames, 0); assert.equal(app.listeners, 0)

// An occurrence lasts the whole JST day, whatever the device time zone is.
const modalUtils = load('src/utils/eventModalUtils.ts')
try {
  for (const zone of ['Asia/Taipei', 'Asia/Tokyo', 'America/New_York']) {
    process.env.TZ = zone
    const pick = (now, id, type) => date.getAllUpcomingEvents(new Date(now)).find(e => e.memberId === id && e.type === type)
    for (const [id, type, start, last, next, target, following, years] of [
      ['uruha', 'birthday', '2026-12-22T15:00:00Z', '2026-12-23T14:59:59.999Z', '2026-12-23T15:00:00Z', '2026-12-22T15:00:00.000Z', '2027-12-22T15:00:00.000Z'],
      ['qpi', 'anniversary', '2027-01-08T15:00:00Z', '2027-01-09T14:59:59.999Z', '2027-01-09T15:00:00Z', '2027-01-08T15:00:00.000Z', '2028-01-08T15:00:00.000Z', 6],
    ]) {
      for (const now of [start, last]) {
        const event = pick(now, id, type)
        assert.equal(event.date.toISOString(), target, `${zone} ${now}`)
        assert.equal(event.years, years)
        assert(date.isEventToday(event, Date.parse(now)))
        assert.equal(date.resolveEventToNextOccurrence(event, new Date(now)).date.toISOString(), target)
        const group = modalUtils.groupEventsByTimelineWindow(date.getAllUpcomingEvents(new Date(now)), new Date(now), 'jp')[0]
        assert.equal(group.key, 'today')
        assert(group.events.some(e => e.memberId === id))
      }
      const moved = pick(next, id, type)
      assert.equal(moved.date.toISOString(), following)
      assert.equal(moved.years, years && years + 1)
      assert(!date.isEventToday(moved, Date.parse(next)))
    }
    // On the debut day itself the next anniversary is the 1st, a year later.
    const debut = pick('2026-01-14T03:00:00Z', 'saine', 'anniversary')
    assert.equal(debut.years, 1)
    assert.equal(debut.date.toISOString(), '2027-01-13T15:00:00.000Z')
  }
} finally { if (originalZone === undefined) delete process.env.TZ; else process.env.TZ = originalZone }

const mountApp = start => {
  const page = mount('src/App.tsx', 'default', {}, start)
  const props = name => page.find(n => n.type?.name === name)?.props
  return { page, props, shown: () => props('EventModalInner').currentEvent }
}
for (const zone of ['Asia/Taipei', 'Asia/Tokyo', 'America/New_York']) {
  process.env.TZ = zone
  try {
    // 12-09 and 12-10 are both birthdays: today's card must not swallow the next celebration.
    const { page, props, shown } = mountApp('2026-12-09T03:00:00Z')
    assert.equal(shown().memberId, 'narin')
    page.find(n => n.props?.['aria-label'] === labels.t('jp', 'app.nextEvent')).props.onClick(); page.render()
    page.find(n => n.props?.['aria-label'] === labels.t('jp', 'app.nextEvent')).props.onClick(); page.render()
    const browsed = shown()
    assert(!['narin', 'met'].includes(browsed.memberId))
    page.tick(250, '2026-12-09T14:59:59.900Z')
    assert.equal(shown().memberId, browsed.memberId, 'Browsing is kept until midnight')
    assert.equal(page.confettiCalls, 0)
    page.tick(250, '2026-12-09T15:00:00.100Z')
    assert.equal(shown().memberId, 'met', 'Rollover clears the manual selection')
    assert(props('TodayCelebration'))
    assert.equal(page.confettiCalls, 2)
    page.tick(60_000, '2026-12-09T15:00:00.300Z')
    page.tick(250, '2026-12-09T15:00:00.500Z')
    assert.equal(page.confettiCalls, 2, 'Confetti fires once')
    page.tick(250, '2026-12-10T14:59:59Z')
    assert.equal(shown().memberId, 'met')
    page.tick(250, '2026-12-10T15:00:00Z')
    assert.equal(shown().memberId, 'uruha')
    assert(props('CountdownDisplayInner'))
    assert.equal(page.confettiCalls, 2, 'No celebration when leaving a day')
    // Waking up long after midnight updates the card without a late celebration.
    page.visible('2026-12-23T03:00:00Z')
    assert.equal(shown().memberId, 'uruha')
    assert(props('TodayCelebration'))
    assert.equal(page.confettiCalls, 2)
    page.unmount()
  } finally { if (originalZone === undefined) delete process.env.TZ; else process.env.TZ = originalZone }
}
for (const [now, ids] of [
  ['2027-04-02T03:00:00Z', ['sumire', 'nazuna']],
  ['2027-01-14T03:00:00Z', ['saine', 'chise']],
  ['2027-06-24T03:00:00Z', ['tsuna', 'remia', 'arya', 'jira']],
]) {
  const { page, props, shown } = mountApp(now)
  assert.equal(props('TodayCelebration').todayEvents.map(e => e.memberId).join(), ids.join())
  assert.equal(shown().memberId, ids[0])
  props('TodayCelebration').onSelect(props('TodayCelebration').todayEvents[1]); page.render()
  assert.equal(shown().memberId, ids[1])
  page.tick(60_000, new Date(Date.parse(now) + 60_000).toISOString())
  assert.equal(shown().memberId, ids[1], 'The choice survives the minute refresh')
  page.unmount()
}
for (const [uiLang, birthday, sixth] of [
  ['jp', 'お誕生日おめでとう！', '6周年おめでとう！'],
  ['en', 'Happy Birthday!', 'Happy 6th Anniversary!'],
  ['zh', '生日快樂！', '6週年快樂！'],
]) {
  const base = date.getAllUpcomingEvents(new Date('2027-01-09T03:00:00Z'))[0]
  for (const [event, greeting] of [[base, sixth], [{ ...base, type: 'birthday', years: undefined }, birthday]]) {
    const card = mount('src/components/TodayCelebration.tsx', 'TodayCelebration', { event, todayEvents: [event], onSelect() {}, uiLang })
    assert(card.text(card.tree).includes(greeting), greeting)
    assert(!card.find(n => n.props?.role === 'group'))
    card.unmount()
  }
}

const current = date.getAllUpcomingEvents(new Date('2026-10-24T00:00:00Z'))[0]
for (const name of ['AboutModal', 'QuizModal', 'TimelineModal', 'EventModal', 'EventActionModal']) {
  const modal = mount(`src/components/${name}.tsx`, name, {
    isOpen: true, onClose() {}, uiLang: 'en', currentEvent: current,
    events: [current], nowTime: Date.parse('2026-10-24T00:00:00Z'),
    onSelectEvent() {},
    preview: { event: current, video: { id: 'video&next=<script>#x', title: 'Archive' } },
  })
  assert.equal(modal.tree.type.name, 'Modal', name)
  const shell = mount('src/components/Modal.tsx', 'Modal', modal.tree.props)
  assert.equal(shell.tree.type, 'portal', name)
  assert.equal(shell.tree.props.target, shell.document.body, name)
  shell.renderChild('ModalSurface')
  assert.equal(shell.nativeDialog.shown, 1)
  assert(shell.nativeDialog.open)
  let prevented = false
  shell.tree.props.onCancel({ preventDefault() { prevented = true } })
  assert(prevented)
  shell.unmount()
  assert.equal(shell.nativeDialog.closed, 1)
  if (name === 'EventActionModal') {
    modal.renderChild('PreviewContent')
    const link = modal.find(n => n.type === 'a')
    assert.equal(link.props.href, `https://www.youtube.com/watch?v=${encodeURIComponent('video&next=<script>#x')}`)
    assert.equal(link.props.rel, 'noopener noreferrer')
  }
  modal.unmount()
}

for (const uiLang of ['jp', 'en', 'zh']) {
  const right = mount('src/components/RightSidebar.tsx', 'RightSidebar', {
    isOpen: true, currentEvent: current, uiLang, nowTime: Date.parse('2026-10-24T00:00:00Z'),
    onPlayClickSound() {}, onPreview() {},
  })
  const show = view => {
    right.find(n => n.props?.label === labels.t(uiLang, 'rightSidebar.toggleYearView')).props.onChange(view)
    right.render()
  }
  assert(right.find(n => n.props?.['aria-label'] === labels.t(uiLang, 'rightSidebar.nextMonth')))
  show('year')
  assert(right.find(n => n.props?.['aria-label'] === labels.t(uiLang, 'rightSidebar.nextYear')))
  assert(right.text(right.tree).includes('2026'))
  show('month')
  right.unmount()
}

const left = mount('src/components/LeftSidebar.tsx', 'LeftSidebar', {
  isOpen: true, currentEvent: current, uiLang: 'en', nowTime: Date.parse('2026-10-24T00:00:00Z'),
  onPlayClickSound() {}, onPreview() {},
})
// The default open year can be collapsed, and no year is forced back open.
const openYear = left.find(n => n.type === 'button' && left.text(n).includes('▾'))
assert(openYear)
openYear.props.onClick(); left.render()
assert(!left.find(n => n.type === 'button' && left.text(n).includes('▾')))
left.unmount()
const { getEventVisualMeta } = load('src/utils/eventVisuals.ts')
for (const [type, icon, label] of [
  ['birthday', '🎂', '生日'],
  ['anniversary', '⭐️', '周年'],
  ['debut', '🎙️', '初配信'],
  ['3d_debut', '✨', '3D 披露'],
  ['new_outfit', '👗', '新衣裝'],
]) {
  const visual = getEventVisualMeta(type)
  assert.equal(visual.icon, icon, type)
  assert.equal(visual.shortLabel, label, type)
}

// The December archive becomes visible at midnight JST even on non-Japan devices.
const midnight = Date.parse('2026-12-09T15:00:00Z')
const archive = mount('src/components/LeftSidebar.tsx', 'LeftSidebar', {
  isOpen: true, uiLang: 'en', nowTime: midnight - 1,
  currentEvent: { ...current, type: 'birthday', member: date.members.find(m => m.id === 'met') },
  onPlayClickSound() {}, onPreview() {},
})
assert(!archive.text(archive.tree).includes('2026/12/10'))
archive.update({ nowTime: midnight })
assert(archive.text(archive.tree).includes('2026/12/10'))
assert(archive.text(archive.tree).includes('December'))
archive.update({ uiLang: 'jp' })
assert(archive.text(archive.tree).includes('小森めと 生日'))
assert(archive.text(archive.tree).includes('🎂'))
archive.unmount()
console.log('PASS: countdown/calendar rollover, all-day JST main card, single celebration, owned preview and slideshow recovery, keyed lazy sessions, shared native-dialog lifecycle/Escape, encoded video link, accordion, distinct debut types.')
