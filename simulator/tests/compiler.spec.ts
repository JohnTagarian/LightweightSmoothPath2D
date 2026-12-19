import { test, expect } from '@playwright/test'
import { createServer, type Connect } from 'vite'

test('worker compiles edits, retries a failed download and reports user line numbers', async ({ page }) => {
  let downloads = 0
  const probe: Connect.NextHandleFunction = (req, res, next) => {
    if (req.url?.endsWith('/probe.html')) {
      res.setHeader('Content-Type', 'text/html')
      return res.end('<!doctype html>')
    }
    if (req.url?.includes('/clang.wasm?v=')) {
      if (++downloads === 1) {
        res.statusCode = 503
        res.setHeader('Cache-Control', 'no-store')
        return res.end()
      }
      res.setHeader('Cache-Control', 'public, max-age=3600')
    }
    next()
  }
  const server = await createServer({
    server: { host: '127.0.0.1', port: 5175 },
    plugins: [{ name: 'compiler-probe', configureServer(vite) { vite.middlewares.use(probe) } }],
  })
  try {
    await server.listen()
    await page.goto(server.resolvedUrls!.local[0] + 'probe.html')
    const run = (speed: string) => page.evaluate(async speed => {
      const source = `#include "SmoothPath.h"
#include <stdio.h>
int main(){smooth_path::SmoothPath p(${speed});p.moveTo({8,0});p.update(0,0);printf("%f",p.update(2,0).vx);}`
      const url = new URL('compiler.ts', location.href)
      const code = `
        import {execute, preload} from "${url}"
        let output = ""
        preload().catch(() => {})
        execute(${JSON.stringify(source)}, chunk => output += chunk)
          .then(() => postMessage(output)).catch(error => postMessage(String(error)))
      `
      const script = URL.createObjectURL(new Blob([code], {type:'text/javascript'}))
      const start = performance.now()
      const worker = new Worker(script, { type: 'module' })
      try {
        const output = await new Promise<string>((resolve, reject) => {
          worker.onmessage = e => resolve(e.data)
          worker.onerror = e => reject(Error(e.message))
        })
        return {output, ms: Math.round(performance.now() - start)}
      } finally {
        worker.terminate()
        URL.revokeObjectURL(script)
      }
    }, speed)
    expect((await run('1')).output).toContain('503')
    const first = await run('1')
    const second = await run('2')
    console.log('Compiler retry and warm times (ms)', first.ms, second.ms)
    expect(first.output).toBe('1.000000')
    expect(second.output).toBe('2.000000')
    expect((await run('broken')).output).toContain('sketch.ino:3:')
    expect(downloads).toBe(2)
  } finally {
    await server.close()
  }
})

test('stalled preload releases queued callers and retries in the same page', async ({ page }) => {
  const server = await createServer({server: {host: '127.0.0.1', port: 5176}})
  try {
    await server.listen()
    const url = server.resolvedUrls!.local[0]
    await page.route(url, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.clock.install()
    await page.goto(url)
    await page.evaluate(async () => {
      const { preload } = await import('./' + 'compiler.ts') as typeof import('../compiler')
      const fetchAsset = window.fetch
      window.fetch = (input, options) => {
        if (!String(input).includes('/library.json?')) return fetchAsset(input, options)
        window.fetch = fetchAsset
        return new Promise((_, reject) => options?.signal?.addEventListener('abort', () => {
          document.body.dataset.aborted = 'yes'
          reject(options.signal!.reason)
        }))
      }
      void Promise.allSettled([preload(), preload()]).then(results => {
        document.body.textContent = results.map(r => r.status === 'rejected' ? String(r.reason) : 'ok').join('\n')
      })
    })
    await page.clock.fastForward(120_000)
    await expect(page.locator('body')).toHaveAttribute('data-aborted', 'yes')
    await expect(page.locator('body')).toHaveText(/timed out.*timed out/s)
    await page.evaluate(async () => {
      const { preload } = await import('./' + 'compiler.ts') as typeof import('../compiler')
      await preload()
    })
  } finally {
    await server.close()
  }
})
