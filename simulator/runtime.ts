/// <reference types="vite/client" />
import { adapt } from './tools/examples'

export type Sample = {
  ms: number, x: number, y: number, vx: number, vy: number,
  yaw?: number, progress?: number, done?: boolean
  goal?: {x: number, y: number, tolerance: number}
}
export type Trace = { console: string, samples: Sample[] }

const sketches = import.meta.glob<string>('../examples/*/*.ino', {
  query: '?raw', import: 'default', eager: true,
})
export const examples: Record<string, string> = Object.fromEntries(
  Object.entries(sketches).map(([path, source]) => {
    const name = path.split('/').at(-2)!
    return [name, adapt(name, source)]
  })
)

export async function run(source: string, mode: 'short' | 'full', seconds: number,
                          signal: AbortSignal, onStatus?: (stage: string) => void): Promise<Trace> {
  signal.throwIfAborted()
  if (!Number.isFinite(seconds) || seconds < 0.01 || seconds > 60)
    throw Error('Duration must be between 0.01 and 60 seconds')
  return new Promise((resolve, reject) => {
    // Each run owns a distinct worker. Terminating it also discards stale messages.
    const worker = new Worker(new URL('./worker.ts', import.meta.url), {type: 'module'})
    const timer = setTimeout(() => fail(Error('Run timed out after 60 seconds')), 60000)
    function dispose() {
      worker.terminate()
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
    }
    function fail(reason: unknown) { dispose(); reject(reason) }
    function abort() { fail(signal.reason) }
    signal.addEventListener('abort', abort, {once: true})
    worker.onerror = event => fail(Error(event.message || 'Could not load simulator worker'))
    worker.onmessage = ({data}) => {
      if (signal.aborted) return
      if (data.status) return onStatus?.(data.status)
      if (data.error) return fail(Error(data.error))
      dispose()
      resolve(data.trace)
    }
    worker.postMessage({source, mode, duration: Math.round(seconds * 1000)})
  })
}
