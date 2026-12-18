import { execute, preload } from './compiler'
import shim from './shim/Arduino.h?raw'
import runner from './shim/runner.cpp?raw'
import type { Trace } from './runtime'

function parse(output: string): Trace {
  const samples: Trace['samples'] = []
  const log = output.replace(/\x1e([^\n]*)\n/g, (_, row: string) => {
    const [ms,x,y,vx,vy,yaw,progress,done,gx,gy,tolerance] = row.split(' ').map(Number)
    if (![ms,x,y,vx,vy].every(Number.isFinite)) throw Error('Invalid simTrace coordinates')
    if (samples.length >= 65000) throw Error('Too many samples')
    samples.push({ms,x,y,vx,vy,
      ...(Number.isFinite(yaw) && {yaw}),
      ...(Number.isFinite(progress) && {progress}),
      ...(done >= 0 && {done: Boolean(done)}),
      ...([gx,gy,tolerance].every(Number.isFinite) && {goal: {x: gx, y: gy, tolerance}}),
    })
    return ''
  })
  return {samples, console: log.length <= 65536 ? log : log.slice(0,65536) + '\n[output truncated]'}
}

self.onmessage = async ({data: {source, mode, duration}}) => {
  try {
    const code = [
      '#include "SmoothPath.h"',
      '#define SIM_DURATION ' + duration,
      mode === 'short' ? '#define SIM_SHORT' : '',
      shim,
      '#line 1 "sketch.ino"',
      source.replace(/^[ \t]*#[ \t]*include[ \t]*[<"]Arduino\.h[>"]/gm, ''),
      '#line 1 "runner.cpp"',
      runner,
    ].join('\n')
    let output = ''
    self.postMessage({status: 'Loading compiler'})
    await preload()
    self.postMessage({status: 'Compiling'})
    await execute(code, chunk => { output += chunk }, () => self.postMessage({status: 'Running'}))
    self.postMessage({trace: parse(output)})
  } catch (error) {
    self.postMessage({error: String(error)})
  }
}
