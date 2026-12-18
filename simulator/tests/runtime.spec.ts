import { createServer, type ViteDevServer } from 'vite'
import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'

const curve = `SmoothPath path(1.0f);
void setup() {
  path.setCornerRadius(1.0f);
  path.follow({{1,1},{2,5}});
}`

let server: ViteDevServer
test.beforeAll(async () => {
  server = await createServer({server: {host:'127.0.0.1', port: 5174}})
  await server.listen()
})
test.afterAll(async () => { await server?.close() })
test.beforeEach(async ({ page }) => {
  const url = server.resolvedUrls!.local[0]
  await page.route(url, route => route.fulfill({contentType:'text/html', body:'<!doctype html>'}))
  await page.goto(url)
})

test('short loop fallback, redirect and recovery from Stop', async ({ page }) => {
  const [end, redirected, stopped, after] = await page.evaluate(async source => {
    const { run } = await import('./' + 'runtime.ts') as typeof import('../runtime')
    const play = async (code: string) => (await run(code, 'short', 15, new AbortController().signal)).samples.at(-1)!
    const end = await play(source)
    const redirected = await play(source + `
void loop(){
  if (millis() == 1000) path.moveTo({-1,0});
  auto c = path.update(odomX,odomY);
  driveWorld(c.vx,c.vy);
}`)
    const controller = new AbortController()
    const pending = run(source + 'void loop(){while(true){volatile int value=0; ++value;}}', 'short', 1, controller.signal,
      stage => { if (stage === 'Running') setTimeout(() => controller.abort(), 100) })
    const stopped = await pending.then(() => '', error => error.name)
    const after = await play(source + 'void loop(){if(millis()==10){driveWorld(5,0);driveWorld(2,0);}}')
    return [end, redirected, stopped, after] as const
  }, curve)
  expect(end.goal).toMatchObject({x: 2, y: 5})
  expect(redirected.goal).toMatchObject({x: -1, y: 0})
  expect(end.done).toBe(true)
  expect(end.ms).toBeLessThan(10000) // Default loop stops on arrival, before the 15 s horizon.
  expect(Math.hypot(end.x - 2, end.y - 5)).toBeLessThan(0.02)
  expect(Math.hypot(redirected.x + 1, redirected.y)).toBeLessThan(0.02)
  expect(stopped).toBe('AbortError')
  expect(after.x).toBeCloseTo(0.02, 6)
})

test('full sketches preserve unknown telemetry and finish explicitly', async ({page}) => {
  const result = await page.evaluate(async () => {
    const {run} = await import('./' + 'runtime.ts') as typeof import('../runtime')
    return run(`void setup(){Serial.print("ready");}
      void loop(){simTrace(0,1,2,3); if (micros() == 10000) simFinish();}`,
      'full', 30, new AbortController().signal)
  })
  expect(result.console).toBe('ready')
  expect(result.samples).toEqual([0,10].map(ms => ({ms, x:0, y:1, vx:2, vy:3})))
})

test('all eight full sketches agree with g++', async ({page}, info) => {
  test.setTimeout(180_000)
  const examples = await page.evaluate(async () => (await import('./' + 'runtime.ts') as typeof import('../runtime')).examples)
  expect(Object.keys(examples)).toHaveLength(8)
  for (const [name, source] of Object.entries(examples)) {
    const executable = info.outputPath(name)
    execFileSync('g++', ['-std=c++11','-Ishim','-I../src','../src/SmoothPath.cpp','../src/SmoothPathPlanning.cpp',
      '-x','c++','-','-o', executable], {input: source + '\n#include "tests/native.cpp"\n'})
    const output = execFileSync(executable, { encoding: 'utf8' })
    const trace = await page.evaluate(async code => {
      const {run} = await import('./' + 'runtime.ts') as typeof import('../runtime')
      return run(code, 'full', 30, new AbortController().signal)
    }, source)
    if (name === 'BasicUsage') {
      expect(trace.console).toEqual(output)
      expect(trace.console).toMatch(/center .*\nentry .*\nexit .*\n.*valid=0/)
      expect(trace.samples).toHaveLength(0)
      continue
    }
    const rows = Array.from(output.matchAll(/\x1e([^\n]+)\n/g), m => m[1].split(' ').map(Number))
    expect(rows.length).toBe(3000)
    expect(trace.samples).toHaveLength(rows.length)
    let error = 0
    rows.forEach(([ms,x,y], i) => {
      const sample = trace.samples[i]
      if (sample.ms !== ms) throw Error(name + ' tick mismatch')
      error = Math.max(error, Math.hypot(sample.x-x,sample.y-y))
    })
    expect(error, name).toBeLessThan(0.001)
    const events = trace.samples.filter(s => s.done).map(s => s.ms)
    const expected = rows.filter(row => row[7] === 1)
    expect(events.length).toBe(expected.length)
    events.forEach((ms, i) => expect(Math.abs(ms-expected[i][0])).toBeLessThanOrEqual(10))
    if (name === 'ToleranceDone') {
      const goals = trace.samples.filter(s => s.done).map(s => s.goal)
      expect(goals.map(g => [g?.x, g?.y])).toEqual([[2,0], [2,1.5], [0,0]])
      expect(goals.map(g => g?.tolerance.toFixed(3))).toEqual(['0.100','0.020','0.005'])
    }
    if (name === 'CommandControl') {
      expect(trace.samples[0].goal).toMatchObject({x: 4, y: 0})
      expect(trace.samples.some(s => s.goal?.x === 2 && s.goal.y === 2)).toBe(true)
      expect(trace.samples.at(-1)?.goal).toBeUndefined()
    }
    if (name === 'CurvedPath') expect(trace.console).toContain('semicircle done')
    if (name === 'RobotTemplate') expect(trace.samples.at(-1)!.yaw).toBeGreaterThan(0)
  }
})

test('simFinish in setup prevents a zero-time loop call', async ({page}) => {
  const result = await page.evaluate(async () => {
    const {run} = await import('./' + 'runtime.ts') as typeof import('../runtime')
    return run('void setup(){simFinish();} void loop(){Serial.print("unexpected");}',
      'full', 1, new AbortController().signal)
  })
  expect(result).toEqual({samples:[], console:''})
})
