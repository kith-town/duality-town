import { describe, expect, test } from 'bun:test'
import { newCharacter, upgrade } from '../character'
import { advance, cleanProjects, isDone, progressFor, project, withTicked } from '../projects'
import { takeRest, unready } from '../rests'

const sheet = { tier: 1, hopeMax: 6, companionSlots: 0 }
const tome = (patch = {}) => project({ id: 'p1', name: 'Decipher the tome', start: 4, ...patch })

describe('projects (SRD 2.0 p.52, p.184)', () => {
  test('a project starts full and is done when its countdown reaches 0', () => {
    const p = tome()
    expect(p).toEqual({
      id: 'p1',
      name: 'Decipher the tome',
      note: '',
      start: 4,
      value: 4,
      roll: false,
    })
    expect(isDone(advance(p, 4))).toBe(true)
    expect(advance(p, 9).value).toBe(0)
    expect(withTicked(p, 3).value).toBe(1)
    expect(withTicked(p, 0).value).toBe(4)
    expect(project({ id: 'x', name: ' A ', start: 99, value: -2 })).toMatchObject({
      name: 'A',
      start: 30,
      value: 0,
    })
  })

  test('a simple project advances 1; a rolled one by the progress chart (p.91)', () => {
    expect(progressFor(tome())).toBe(1)
    const rolled = tome({ roll: true })
    expect(progressFor(rolled, 'crit')).toBe(3)
    expect(progressFor(rolled, 'hope')).toBe(2)
    expect(progressFor(rolled, 'fear')).toBe(1)
    expect(progressFor(rolled, 'fail-hope')).toBe(0)
    expect(progressFor(rolled, 'fail-fear')).toBe(0)
    expect(progressFor(rolled)).toBe(0)
  })

  test('older saves get an empty list; broken entries are dropped', () => {
    const c = newCharacter('c')
    const { projects: _, ...old } = c.play
    expect(upgrade({ ...c, play: old as typeof c.play }).play.projects).toEqual([])
    expect(cleanProjects([{ id: 'a', name: '' }, null, { name: 'no id' }, tome()])).toEqual([
      tome(),
    ])
  })
})

describe('Work on a Project in a long rest', () => {
  const play = (projects = [tome()]) => ({ ...newCharacter('t').play, projects })
  const d4 = () => 1

  test('advances the project worked on', () => {
    const r = takeRest(play(), sheet, 'long', [{ move: 'project', project: 'p1' }], d4)
    expect(r.patch.projects?.[0]?.value).toBe(3)
    expect(r.lines[0]).toBe('Work on a Project: Decipher the tome advanced 1 (3 of 4 left)')
  })

  test('twice in one rest, by a roll, to done', () => {
    const p = tome({ roll: true })
    const r = takeRest(
      play([p]),
      sheet,
      'long',
      [
        { move: 'project', project: 'p1', result: 'crit' },
        { move: 'project', project: 'p1', result: 'hope' },
      ],
      d4,
    )
    expect(r.patch.projects?.[0]?.value).toBe(0)
    expect(r.lines).toEqual([
      'Work on a Project: Decipher the tome advanced 3 (1 of 4 left)',
      'Work on a Project: Decipher the tome advanced 1, and it is done',
    ])
  })

  test('a failed roll makes no progress', () => {
    const p = tome({ roll: true })
    const r = takeRest(
      play([p]),
      sheet,
      'long',
      [{ move: 'project', project: 'p1', result: 'fail-fear' }],
      d4,
    )
    expect(r.lines[0]).toBe('Work on a Project: Decipher the tome, no progress (4 of 4 left)')
  })

  test('starting a project adds it with its countdown and advances it', () => {
    const fresh = project({ id: 'n', name: 'Forge a blade', start: 5 })
    const r = takeRest(play([]), sheet, 'long', [{ move: 'project', fresh }], d4)
    expect(r.patch.projects).toEqual([{ ...fresh, value: 4 }])
    expect(r.lines[0]).toBe('Work on a Project: Forge a blade (started) advanced 1 (4 of 5 left)')
  })

  test('other moves leave projects alone', () => {
    const r = takeRest(play(), sheet, 'long', [{ move: 'prepare' }], d4)
    expect(r.patch.projects).toBeUndefined()
  })

  test('says what a project move still needs', () => {
    const ps = [tome({ roll: true })]
    expect(unready({ move: 'prepare' }, ps)).toBeNull()
    expect(unready({ move: 'project' }, ps)).toBe('Pick the project you work on')
    expect(unready({ move: 'project', project: 'p1' }, ps)).toBe('Say how the action roll came out')
    expect(unready({ move: 'project', project: 'p1', result: 'fear' }, ps)).toBeNull()
    expect(unready({ move: 'project', fresh: project({ id: 'n', name: '' }) }, ps)).toBe(
      'Name the new project',
    )
  })
})
