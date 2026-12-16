import { test, expect } from 'claude-code/testing'

import { lessonDone, workFromSetup, lastChecked, checkInDue, barDay, jsonOf, PAGE_LINES } from './register'

const PROGRESS = (rows: string[]) => `# Progress\n\n| Lesson | Name | Needs | Test | Done |\n|---|---|---|---|---|\n${rows.join('\n')}\n`
const ROW = (n: string, done: boolean) => `| ${n} | x | y | z | ${done ? '2026-11-13' : ''} |`

// A pretend My brain folder: which files exist, and what's in them.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const folder = (on: any, files: Record<string, string>) => {
  // The engine may hand the hook a full path: match on the end of it.
  const find = (path: string) => Object.keys(files).find(k => path === k || path.endsWith('/' + k))
  on('fs.exists', (_$: unknown, e: { path: string }) => ({ value: find(e.path) !== undefined }))
  on('fs.read', (_$: unknown, e: { path: string }) => {
    const k = find(e.path)
    if (k === undefined) throw new Error('missing: ' + e.path)
    return { value: files[k] }
  })
}

// 0.3.0 the slide-down board: a button may sit inside ☰ Menu ▾ or ✨ More ▾. These look (and press) through both groups.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const seek = async (ui: any, what: any) => {
  const here = await ui.find(what)
  if (here) return here
  for (const fold of ['fold-menu', 'fold-more']) {
    try {
      await ui.press({ key: fold })
    } catch {
      continue
    }
    const inside = await ui.find(what)
    if (inside) return inside
  }
  return undefined
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tap = async (ui: any, key: string) => {
  try {
    return await ui.press({ key })
  } catch (first) {
    for (const fold of ['fold-menu', 'fold-more']) {
      try {
        await ui.press({ key: fold })
        return await ui.press({ key })
      } catch {
        // not in this group
      }
    }
    throw first
  }
}

const STRIP = { plugin: 'anath-strip', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false } } as const

test('lessonDone reads a dated row only', () => {
  const p = PROGRESS([ROW('4.1', true), ROW('4.6b', false), ROW('4.6c', true)])
  expect(lessonDone(p, '4.1')).toBe(true)
  expect(lessonDone(p, '4.6b')).toBe(false)
  expect(lessonDone(p, '4.6c')).toBe(true)
  expect(lessonDone(p, '4.6')).toBe(false)
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`outside a student folder it draws no buttons (${surface})`, async ($, on) => {
    folder(on, {})
    const ui = await $.ui.mount({ ...STRIP, surface })
    expect(await seek(ui, { text: /Menu/ })).toBeUndefined()
    await ui.unmount()
  })

  test(`after 4.1 only: just Menu (${surface})`, async ($, on) => {
    folder(on, { 'START HERE.md': 'x', 'Progress.md': PROGRESS([ROW('4.1', true), ROW('4.6b', false), ROW('4.6c', false)]) })
    const ui = await $.ui.mount({ ...STRIP, surface })
    expect(await seek(ui, { text: /Menu/ })).toBeDefined()
    expect(await seek(ui, { text: /My day/ })).toBeUndefined()
    expect(await seek(ui, { text: /Email/ })).toBeUndefined()
    expect(await seek(ui, { text: /To-do/ })).toBeUndefined()
    await ui.unmount()
  })

  test(`buttons switch on as lessons are done, To-do after setup (${surface})`, async ($, on) => {
    folder(on, {
      'START HERE.md': 'x',
      'Progress.md': PROGRESS([ROW('4.1', true), ROW('4.6b', true), ROW('4.6c', true)]),
      '.anath/todo.json': '{"sound":"ping"}',
    })
    const ui = await $.ui.mount({ ...STRIP, surface })
    expect(await seek(ui, { text: /Menu/ })).toBeDefined()
    expect(await seek(ui, { text: /My day/ })).toBeDefined()
    expect(await seek(ui, { text: /Email/ })).toBeDefined()
    expect(await seek(ui, { text: /To-do/ })).toBeDefined()
    expect(await seek(ui, { text: /Winning ads/ })).toBeUndefined()
    await ui.unmount()
  })

  test(`Winning ads shows once switched on (${surface})`, async ($, on) => {
    folder(on, {
      'START HERE.md': 'x',
      'Progress.md': PROGRESS([ROW('4.1', true)]),
      '.anath/strip.json': '{"buttons":{"ads":true}}',
    })
    const ui = await $.ui.mount({ ...STRIP, surface })
    expect(await seek(ui, { text: /Winning ads/ })).toBeDefined()
    await ui.unmount()
  })

  const MON9 = new Date(2026, 10, 16, 9, 0).getTime()
  const SAT9 = new Date(2026, 10, 21, 9, 0).getTime()

  test(`day bar and check-in bar show by themselves once earned (${surface})`, async ($, on) => {
    on('clock.now', () => ({ value: MON9 }))
    folder(on, {
      'START HERE.md': 'x',
      'Progress.md': PROGRESS([ROW('4.1', true), ROW('4.6', true), ROW('4.6c', true)]),
      'CLAUDE.md': 'Last checked: 2026-11-05',
      'Business/my-day-setup.md': 'Days off: Saturday, Sunday',
    })
    const ui = await $.ui.mount({ ...STRIP, surface })
    expect(await seek(ui, { text: /best day looking/ })).toBeDefined()
    expect(await seek(ui, { text: /Time for your check-in/ })).toBeDefined()
    await ui.unmount()
  })

  test(`no bars before their lessons, none on a day off, none once checked in (${surface})`, async ($, on) => {
    on('clock.now', () => ({ value: SAT9 }))
    folder(on, {
      'START HERE.md': 'x',
      'Progress.md': PROGRESS([ROW('4.1', true), ROW('4.6', true), ROW('4.6c', true)]),
      'CLAUDE.md': 'Last checked: 2026-11-20',
      'Business/my-day-setup.md': 'Days off: Saturday, Sunday',
    })
    const ui = await $.ui.mount({ ...STRIP, surface })
    expect(await seek(ui, { text: /best day looking/ })).toBeUndefined()
    expect(await seek(ui, { text: /Time for your check-in/ })).toBeUndefined()
    expect(await seek(ui, { text: /Menu/ })).toBeDefined()
    await ui.unmount()
  })

  test(`only Menu earned: no bars (${surface})`, async ($, on) => {
    on('clock.now', () => ({ value: MON9 }))
    folder(on, { 'START HERE.md': 'x', 'Progress.md': PROGRESS([ROW('4.1', true)]), 'CLAUDE.md': 'Last checked: 2026-10-01' })
    const ui = await $.ui.mount({ ...STRIP, surface })
    expect(await seek(ui, { text: /best day looking/ })).toBeUndefined()
    expect(await seek(ui, { text: /Time for your check-in/ })).toBeUndefined()
    await ui.unmount()
  })

  test(`Menu sends "menu" once (${surface})`, async ($, on) => {
    folder(on, { 'START HERE.md': 'x', 'Progress.md': PROGRESS([ROW('4.1', true)]) })
    const sent: string[] = []
    on('prompt.submit', async (_$: unknown, e: { text: string; origin?: unknown }) => {
      sent.push(e.text)
      return { text: e.text, origin: e.origin }
    })
    const ui = await $.ui.mount({ ...STRIP, surface, props: { hasSurvey: false, isWorking: true } })
    await tap(ui, 'menu')
    await tap(ui, 'menu')
    expect(sent).toEqual(['menu'])
    await ui.unmount()
  })
}

test('day bar: work days come from Days off', () => {
  expect(workFromSetup('Start: 5:45am · Finish: 6:00pm · Days off: Saturday, Sunday (made up) *(from step 3)*')).toEqual([1, 2, 3, 4, 5])
  expect(workFromSetup('Days off: Wednesday')).toEqual([0, 1, 2, 4, 5, 6])
  expect(workFromSetup('Start: not set · Finish: not set · Days off: not set *(x)*')).toBe(null)
  expect(workFromSetup('Days off: none')).toEqual([0, 1, 2, 3, 4, 5, 6])
})

test('day bar: the day starts at 4am', () => {
  expect(barDay(new Date(2026, 10, 16, 3, 0).getTime())).toBe('2026-11-15')
  expect(barDay(new Date(2026, 10, 16, 5, 0).getTime())).toBe('2026-11-16')
})

test('check-in bar: reads Last checked', () => {
  expect(lastChecked('# Rules\nLast checked: 2026-11-05\n')).toBe('2026-11-05')
  expect(lastChecked('nothing')).toBe(undefined)
})

test('check-in bar: due on their day, gone once done', () => {
  const mon9 = new Date(2026, 10, 16, 9, 0).getTime() // Monday 16 Nov, 9am
  expect(checkInDue('2026-11-09', mon9, 1, 8)).toBe(true)
  expect(checkInDue('2026-11-16', mon9, 1, 8)).toBe(false)
  expect(checkInDue('2026-11-09', new Date(2026, 10, 16, 7, 0).getTime(), 1, 8)).toBe(false)
  expect(checkInDue('2026-11-13', mon9, 1, 8)).toBe(true) // Friday's doesn't count for Monday's week
  expect(checkInDue('2026-11-16', new Date(2026, 10, 20, 9, 0).getTime(), 1, 8)).toBe(false) // done Monday, quiet till next Monday
})

test('check-in bar: no day saved = 7 days on', () => {
  const now = new Date(2026, 10, 16, 9, 0).getTime()
  expect(checkInDue('2026-11-05', now)).toBe(true)
  expect(checkInDue('2026-11-14', now)).toBe(false)
  expect(checkInDue(undefined, now)).toBe(true)
})

// ── v0.2.0 (2026-11-26): the second line, client folders, page taps ──
const CLIENT = '{"client":true,"menu":"L","todo":"My to-do.md","daySetup":"Behind the scenes/my-day-setup.md"}'

for (const surface of ['terminal', 'desktop'] as const) {
  test(`a client's folder: every button on day one, Winning ads waits for the coach (${surface})`, async ($, on) => {
    folder(on, { '.anath/strip.json': CLIENT })
    const ui = await $.ui.mount({ ...STRIP, surface })
    for (const b of [/Menu/, /My day/, /To-do/, /Email/, /What's new/, /Memories/, /Planner/]) expect(await seek(ui, { text: b })).toBeDefined()
    expect(await seek(ui, { text: /Winning ads/ })).toBeUndefined()
    await ui.unmount()
  })

  test(`a client's Menu sends their menu word (${surface})`, async ($, on) => {
    folder(on, { '.anath/strip.json': CLIENT })
    const sent: string[] = []
    on('prompt.submit', async (_$: unknown, e: { text: string; origin?: unknown }) => {
      sent.push(e.text)
      return { text: e.text, origin: e.origin }
    })
    const ui = await $.ui.mount({ ...STRIP, surface })
    await tap(ui, 'menu')
    expect(sent).toEqual(['L'])
    await ui.unmount()
  })

  test(`a client can switch one off (${surface})`, async ($, on) => {
    folder(on, { '.anath/strip.json': '{"client":true,"buttons":{"memories":false}}' })
    const ui = await $.ui.mount({ ...STRIP, surface })
    expect(await seek(ui, { text: /Memories/ })).toBeUndefined()
    expect(await seek(ui, { text: /Planner/ })).toBeDefined()
    await ui.unmount()
  })

  test(`strip.json without "client" draws nothing outside a student folder (${surface})`, async ($, on) => {
    folder(on, { '.anath/strip.json': '{"buttons":{"ads":true}}' })
    const ui = await $.ui.mount({ ...STRIP, surface })
    expect(await seek(ui, { text: /Menu|Winning ads/ })).toBeUndefined()
    await ui.unmount()
  })

  test(`a student: no second line until a helper is in (${surface})`, async ($, on) => {
    folder(on, { 'START HERE.md': 'x', 'Progress.md': PROGRESS([ROW('4.1', true)]) })
    const ui = await $.ui.mount({ ...STRIP, surface })
    expect(await seek(ui, { text: /What's new|Memories|Planner/ })).toBeUndefined()
    await ui.unmount()
  })

  test(`a student: What's new after 4.2, Memories after the bonus, Planner once it's connected (${surface})`, async ($, on) => {
    folder(on, {
      'START HERE.md': 'x',
      'Progress.md': PROGRESS([ROW('4.1', true)]),
      '.claude/skills/whats-new/SKILL.md': 'x',
      '.claude/skills/memories/SKILL.md': 'x',
      '.claude/skills/planner/SKILL.md': 'x',
    })
    const ui = await $.ui.mount({ ...STRIP, surface })
    expect(await seek(ui, { text: /What's new/ })).toBeDefined()
    expect(await seek(ui, { text: /Memories/ })).toBeDefined()
    expect(await seek(ui, { text: /Planner/ })).toBeUndefined() // installed, not connected yet
    await ui.unmount()
  })

  test(`a student: Planner shows once settings.json is saved, and sends "open my planner" (${surface})`, async ($, on) => {
    folder(on, { 'START HERE.md': 'x', 'Progress.md': PROGRESS([ROW('4.1', true)]), '.claude/skills/planner/settings.json': '{}' })
    const sent: string[] = []
    on('prompt.submit', async (_$: unknown, e: { text: string; origin?: unknown }) => {
      sent.push(e.text)
      return { text: e.text, origin: e.origin }
    })
    const ui = await $.ui.mount({ ...STRIP, surface })
    await tap(ui, 'planner')
    expect(sent).toEqual(['open my planner'])
    await ui.unmount()
  })

  test(`a student's Menu still sends "menu" after a client folder (${surface})`, async ($, on) => {
    folder(on, { 'START HERE.md': 'x', 'Progress.md': PROGRESS([ROW('4.1', true)]) })
    const sent: string[] = []
    on('prompt.submit', async (_$: unknown, e: { text: string; origin?: unknown }) => {
      sent.push(e.text)
      return { text: e.text, origin: e.origin }
    })
    const ui = await $.ui.mount({ ...STRIP, surface })
    await tap(ui, 'menu')
    expect(sent).toEqual(['menu'])
    await ui.unmount()
  })

  const MON9b = new Date(2026, 10, 16, 9, 0).getTime()
  test(`a client: no check-in bar before their first check-in, then it comes when due (${surface})`, async ($, on) => {
    on('clock.now', () => ({ value: MON9b }))
    folder(on, { '.anath/strip.json': CLIENT, 'CLAUDE.md': '**Check-in streak:** 0 (last check-in: never)' })
    const ui = await $.ui.mount({ ...STRIP, surface })
    expect(await seek(ui, { text: /Time for your check-in/ })).toBeUndefined()
    await ui.unmount()
  })

  test(`a client: check-in bar once a week has passed (${surface})`, async ($, on) => {
    on('clock.now', () => ({ value: MON9b }))
    folder(on, { '.anath/strip.json': CLIENT, 'CLAUDE.md': '**Check-in streak:** 3 (last check-in: 2026-11-05)' })
    const ui = await $.ui.mount({ ...STRIP, surface })
    expect(await seek(ui, { text: /Time for your check-in/ })).toBeDefined()
    await ui.unmount()
  })
}

test("client CLAUDE.md: reads the last check-in date", () => {
  expect(lastChecked('**Check-in streak:** 2 (last check-in: 2026-11-20)')).toBe('2026-11-20')
  expect(lastChecked('**Check-in streak:** 0 (last check-in: never)')).toBe(undefined)
  expect(lastChecked('**What I sell last checked:** 2026-11-01')).toBe(undefined)
})

test("client day setup: rest days from the My rest days section", () => {
  expect(workFromSetup('## My rest days\nSaturday, Sunday\n\n## Next')).toEqual([1, 2, 3, 4, 5])
  expect(workFromSetup('## My rest days\nNot set yet *(asked once)*\n')).toBe(null)
})

test('page taps: only the four kinds of line, JSON read past the hint', () => {
  expect(PAGE_LINES).toEqual(['My picks: ', 'My post: ', 'My planner: ', "What's new: "])
  expect(jsonOf('{"browserOpen": true, "tabs": [{"origin": "http://localhost:8766"}]}\nThe pane {is} hidden.').tabs.length).toBe(1)
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`0.3.0 slide-down: folded to one line, an arrow opens its group and closes it again (${surface})`, async ($, on) => {
    folder(on, {
      'START HERE.md': 'x',
      'Progress.md': PROGRESS([ROW('4.1', true), ROW('4.6b', true)]),
      '.claude/skills/whats-new/SKILL.md': 'x',
    })
    const ui = await $.ui.mount({ ...STRIP, surface })
    expect(await ui.find({ text: /Menu ▾/ })).toBeDefined()
    expect(await ui.find({ text: /More ▾/ })).toBeDefined()
    expect(await ui.find({ text: /Email/ })).toBeUndefined()
    expect(await ui.find({ text: /What's new/ })).toBeUndefined()
    await ui.press({ key: 'fold-menu' })
    expect(await ui.find({ text: /Email/ })).toBeDefined()
    await ui.press({ key: 'fold-more' })
    expect(await ui.find({ text: /Email/ })).toBeUndefined()
    expect(await ui.find({ text: /What's new/ })).toBeDefined()
    await ui.press({ key: 'fold-more' })
    expect(await ui.find({ text: /What's new/ })).toBeUndefined()
    await ui.unmount()
  })
}
