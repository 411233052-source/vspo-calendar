// Run: node step1-2-check.cjs. No new dependencies or browser required.
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const ts = require('typescript')

function createLoader(overrides = {}, globals = {}) {
  const cache = new Map()
  function load(file) {
    const filename = path.resolve(__dirname, file)
    if (cache.has(filename)) return cache.get(filename)
    if (filename.endsWith('.json')) {
      const data = JSON.parse(fs.readFileSync(filename, 'utf8'))
      cache.set(filename, data)
      return data
    }
    const exports = {}
    cache.set(filename, exports)
    const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
    }).outputText
    vm.runInNewContext(output, { exports, Date, Intl, Math, console, ...globals, require: specifier => {
      if (Object.hasOwn(overrides, specifier)) return overrides[specifier]
      if (!specifier.startsWith('.')) return require(specifier)
      let resolved = path.resolve(path.dirname(filename), specifier)
      if (!path.extname(resolved)) resolved += fs.existsSync(`${resolved}.ts`) ? '.ts' : '.tsx'
      return load(resolved)
    } }, { filename })
    return exports
  }
  return load
}
let stored = null, writes = 0
const storage = { getItem: () => stored, setItem: (_key, value) => { stored = value; writes++ } }
const load = createLoader({}, { localStorage: storage })
const date = load('src/utils/dateUtils.ts'), i18n = load('src/utils/i18n.ts')
const streams = load('src/utils/streams.ts'), quiz = load('src/utils/quizGame.ts')
for (const [input, output] of [['met', 'met'], [' METO ', 'met'], ['yuuhi', 'yuuhi'], ['YuHi', 'yuuhi']]) assert.equal(streams.normalizeMemberId(input), output)
assert(streams.streams.length >= 335)
assert.equal(streams.streams.length, require('./src/data/vspo_streams.json').length)
assert.equal(new Set(streams.streams.map(s => [s.member_id, s.type, s.video_id].join(':'))).size, streams.streams.length)
for (const type of ['birthday', 'new_outfit']) {
  assert.equal(streams.streams.filter(s => s.member_id === 'uruha' && s.date === '2020-12-23' &&
    s.video_id === 'wovB4FL5P0c' && s.type === type).length, 1)
}
assert(streams.streams.every(s => date.members.some(m => m.id === s.member_id)))
for (const id of ['met', 'yuuhi']) assert(streams.streams.some(s => s.member_id === id && s.type === 'debut'))
assert.equal(date.isVspoEventType('unknown_event'), false)
assert.throws(() => createLoader({ '../data/vspo_streams.json': [{ member_id: 'met', type: 'unknown_event' }] })('src/utils/streams.ts'), /Invalid stream type/)
const originalZone = process.env.TZ
try {
  for (const zone of ['Asia/Taipei', 'Asia/Tokyo', 'America/New_York']) {
    process.env.TZ = zone
    const instant = new Date('2026-10-25T15:00:00Z')
    for (const lang of ['jp', 'zh']) assert.equal(i18n.formatEventListDate(instant, lang), '10月26日')
    assert.equal(i18n.formatEventListDate(instant, 'en'), 'Oct 26')
    assert.equal(i18n.formatEventListDate(new Date('2026-12-31T15:00:00Z'), 'jp'), '1月1日')
  }
} finally { if (originalZone === undefined) delete process.env.TZ; else process.env.TZ = originalZone }
const fixture = { ...date.members[0], id: '__fixture__', birthday: '11-01', debut_date: '2020-11-01' }
date.members.push(fixture)
try {
  const events = date.getEventsForMonth(2026, 10).filter(e => e.memberId === fixture.id)
  assert.equal(events.length, 2)
  assert.equal(events.find(e => e.type === 'anniversary').years, 6)
  assert(events.every(e => e.date.toISOString() === '2026-10-31T15:00:00.000Z'))
  assert.equal(date.generateCalendar(2026, 10).find(day => day.day === 1).events.filter(e => e.memberId === fixture.id).length, 2)
  assert(!date.getEventsForMonth(2020, 10).some(e => e.memberId === fixture.id && e.type === 'anniversary'))
} finally { date.members.pop() }
for (const raw of ['null', '[]', 'true', '123', 'bad json', '{}', '{"highScore":"100","score":1e999,"maxCombo":-1}']) {
  stored = raw
  assert(Object.values(quiz.loadQuizRecord()).every(n => n === 0))
}
stored = '{"highScore":100,"maxCombo":2,"lastScore":12.9,"lastMaxCombo":2}'
assert.equal(quiz.loadQuizRecord().lastScore, 12)
assert.equal(quiz.saveQuizRecord(22, 2).highScore, 100)
quiz.saveQuizRecord(100, 8)
assert.equal(quiz.saveQuizRecord(10, 1).maxCombo, 8)
assert.equal(quiz.loadQuizRecord().lastMaxCombo, 1)
const unavailable = createLoader({}, { localStorage: { getItem() { throw Error('blocked') }, setItem() { throw Error('blocked') } } })('src/utils/quizGame.ts')
assert.equal(unavailable.loadQuizRecord().highScore, 0)
assert.equal(unavailable.saveQuizRecord(10, 1).lastScore, 10)
let seed = 12345
const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32)
const seenUnitIds = new Set()
for (let n = 0; n < 2000; n++) {
  const generated = quiz.createQuizQuestion(random)
  assert(generated)
  assert.equal(new Set(generated.options.map(m => m.id)).size, 4)
  assert.equal(generated.options.filter(m => m.id === generated.row.correct_member_id).length, 1)
  if (generated.row.question_type === 'unit') {
    seenUnitIds.add(generated.row.id)
    const correct = generated.options.find(m => m.id === generated.row.correct_member_id)
    assert.equal(generated.options.filter(m => m.generation === correct.generation).length, 1)
  }
}
assert.equal(seenUnitIds.size, 5)
const noQuestions = createLoader({ '../data/quizData.json': [] })('src/utils/quizGame.ts')
assert.equal(noQuestions.createQuizQuestion(), null)

// Controlled hook/timer harness. Executes actual component handlers and replays
// Effects/updaters like StrictMode; it does not test browser DOM or animations.
function mountQuiz() {
  const slots = [], effects = [], timers = new Map(), frames = new Map()
  let cursor = 0, rendering = false, inUpdater = false, tree, now = 0, nextId = 1, closes = 0
  let props = { isOpen: true, uiLang: 'en', onClose: () => { closes++ } }
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]))
  const hooks = {
    useState(initial) {
      const index = cursor++
      if (!slots[index]) slots[index] = { value: typeof initial === 'function' ? initial() : initial }
      return [slots[index].value, update => {
        assert(!inUpdater, 'Nested state update inside updater')
        if (typeof update !== 'function') { slots[index].value = update; return }
        inUpdater = true
        try { update(slots[index].value); slots[index].value = update(slots[index].value) }
        finally { inUpdater = false }
      }]
    },
    useRef(initial) {
      const index = cursor++
      if (!slots[index]) slots[index] = new Proxy({ current: initial }, {
        set(target, key, value) { assert(!rendering, 'Ref write during render'); target[key] = value; return true },
      })
      return slots[index]
    },
    useCallback(callback, deps) {
      const index = cursor++
      if (!slots[index] || !same(slots[index].deps, deps)) slots[index] = { callback, deps }
      return slots[index].callback
    },
    useEffect(effect, deps) {
      const index = cursor++
      if (!slots[index] || !same(slots[index].deps, deps)) effects.push(() => {
        slots[index]?.cleanup?.(); slots[index] = { deps, effect, cleanup: effect() }
      })
    },
  }
  const element = (type, props) => ({ type, props })
  const window = {
    setInterval: callback => { const id = nextId++; timers.set(id, { callback, repeat: true }); return id },
    clearInterval: id => timers.delete(id),
    setTimeout: callback => { const id = nextId++; timers.set(id, { callback, repeat: false }); return id },
    clearTimeout: id => timers.delete(id),
    requestAnimationFrame: callback => { const id = nextId++; frames.set(id, callback); return id },
    cancelAnimationFrame: id => frames.delete(id),
  }
  const componentLoad = createLoader({
    react: hooks,
    'react-dom': { createPortal: node => node },
    'react/jsx-runtime': { jsx: element, jsxs: element, Fragment: 'fragment' },
    'framer-motion': { AnimatePresence: 'presence', motion: { div: 'motion.div' } },
  }, { window, document: { body: {} }, performance: { now: () => now }, localStorage: {
    ...storage, setItem: (...args) => { assert(!inUpdater, 'Storage write inside updater'); storage.setItem(...args) },
  } })
  const Component = componentLoad('src/components/QuizModal.tsx').QuizModal
  const texts = componentLoad('src/utils/i18n.ts')
  function render() {
    cursor = 0; rendering = true
    try { tree = Component(props) } finally { rendering = false }
    while (effects.length) effects.shift()()
  }
  function walk(node, predicate) {
    if (!node || typeof node !== 'object') return null
    if (Array.isArray(node)) return node.map(n => walk(n, predicate)).find(Boolean)
    return predicate(node) ? node : walk(node.props?.children, predicate)
  }
  const text = node => node == null || typeof node === 'boolean' ? '' : typeof node !== 'object' ? String(node) :
    Array.isArray(node) ? node.map(text).join('') : text(node.props?.children)
  const label = key => texts.t('en', key)
  function button(key) {
    const result = walk(tree, n => n.type === 'button' && (text(n) === label(key) || n.props['aria-label'] === label(key)))
    assert(result, `Missing button: ${key}`)
    return result.props.onClick
  }
  function stat(key) {
    const node = walk(tree, n => Array.isArray(n.props?.children) && n.props.children[0]?.props?.children === label(key))
    assert(node, `Missing stat: ${key}`)
    return Number(text(node.props.children[1]))
  }
  const flushFrames = () => { for (const [id, frame] of [...frames]) { frames.delete(id); frame() } }
  render()
  for (const slot of slots) if (slot?.effect) { slot.cleanup?.(); slot.cleanup = slot.effect() }
  flushFrames(); render()
  return {
    render, button, stat,
    hasText: key => Boolean(walk(tree, n => n.props?.children === label(key))),
    correctPick() {
      const rows = componentLoad('src/data/quizData.json')
      const members = componentLoad('src/utils/dateUtils.ts').members
      const blur = walk(tree, n => n.type === 'img' && n.props.className?.includes('blur-xl'))
      const question = rows.find(q => {
        if (!walk(tree, n => n.type === 'p' && n.props.children === q.question)) return false
        const member = members.find(m => m.id === q.correct_member_id)
        if (blur) return blur.props.src === member.image_url
        return walk(tree, n => n.type === 'button' && text(n) === member.name_jp)
      })
      assert(question)
      const name = members.find(m => m.id === question.correct_member_id).name_jp
      return walk(tree, n => n.type === 'button' && text(n) === name).props.onClick
    },
    wrongPick() {
      const correct = this.correctPick()
      const members = componentLoad('src/utils/dateUtils.ts').members
      return walk(tree, n => n.type === 'button' && n.props.onClick !== correct &&
        members.some(m => m.name_jp === text(n))).props.onClick
    },
    advanceQuestion() {
      now += 1500
      for (const [id, timer] of [...timers]) if (!timer.repeat) { timers.delete(id); timer.callback() }
      render()
    },
    expire() { now += 61_000; for (const timer of [...timers.values()]) if (timer.repeat) timer.callback(); render() },
    elapseWithoutCallbacks(ms) { now += ms },
    closeExternally() { props = { ...props, isOpen: false }; render() },
    reopen() {
      // App assigns a new key on each opening, giving the hook a fresh session.
      for (const slot of slots) slot?.cleanup?.()
      slots.length = 0
      props = { ...props, isOpen: true }; render(); flushFrames(); render()
    },
    unmount() { for (const slot of slots) slot?.cleanup?.() },
    get timers() { return timers.size }, get closes() { return closes },
  }
}
stored = null; writes = 0
const game = mountQuiz()
assert.equal(writes, 0)
const start = game.button('quiz.start'); start(); start(); game.render()
assert.equal(game.timers, 1)
const pick = game.correctPick(); pick(); pick(); game.render()
assert.equal(game.stat('quiz.score'), 10); assert.equal(game.stat('quiz.combo'), 1)
game.advanceQuestion(); game.correctPick()(); game.render()
assert.equal(game.stat('quiz.score'), 22); assert.equal(game.stat('quiz.combo'), 2)
game.advanceQuestion(); game.wrongPick()(); game.render()
assert.equal(game.stat('quiz.score'), 22); assert.equal(game.stat('quiz.combo'), 0)
game.advanceQuestion(); game.correctPick()(); game.render()
assert.equal(game.stat('quiz.score'), 32); assert.equal(game.stat('quiz.combo'), 1)
game.expire()
assert.equal(game.timers, 0); assert.equal(writes, 1); assert.equal(JSON.parse(stored).lastScore, 32)
assert(game.hasText('quiz.newRecord'))
const close = game.button('quiz.close'); close(); close()
assert.equal(game.closes, 1); assert.equal(writes, 1)
game.closeExternally(); game.reopen(); game.button('quiz.start')(); game.render()
assert.equal(game.stat('quiz.score'), 0)
game.elapseWithoutCallbacks(61_000); game.correctPick()(); game.render()
assert.equal(JSON.parse(stored).lastScore, 0); assert.equal(game.timers, 0); assert.equal(writes, 2)
game.closeExternally(); game.reopen(); game.button('quiz.start')(); game.render(); game.correctPick()(); game.render()
assert.equal(game.timers, 2)
game.closeExternally(); assert.equal(game.timers, 0); assert.equal(writes, 3)
game.reopen(); game.button('quiz.start')(); game.render(); game.unmount()
assert.equal(game.timers, 0); assert.equal(writes, 4)
stored = '{"highScore":10,"maxCombo":8}'
const tie = mountQuiz()
tie.button('quiz.start')(); tie.render(); tie.correctPick()(); tie.render(); tie.expire()
assert(!tie.hasText('quiz.newRecord'))
assert.equal(JSON.parse(stored).maxCombo, 8)
tie.unmount()
console.log('PASS: canonical streams/debut links, JST labels in 3 timezones, first-day calendar, safe storage, 2,000 question draws, quiz lifecycle/scoring/deadline/cleanup.')
console.log('Component checks use a hook/timer harness; browser layout and animation are not covered.')
module.exports = { createLoader }
