import { undo, isolateHistory } from '@codemirror/commands'
import { preload } from './compiler'
import { run, examples, type Trace } from './runtime'
import { createEditor, diagnostics, guides, previewMove } from './editor'
import { createDesigner } from './designer'
import { setDesign, dragging, end, render, setGuides } from './plot'

const initial = `// World coordinates in metres
SmoothPath path(1.0f);  // max speed in m/s

void setup() {
  path.setCornerRadius(1.0f);
  path.follow({{1.0f, 1.0f}, {2.0f, 5.0f}});
}

// The default loop updates path every 10 ms.
// Define loop() to try your own controller.
`
const byId = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T
const button = (id:string) => byId<HTMLButtonElement>(id)
const seek = byId<HTMLInputElement>('seek')
const duration = byId<HTMLInputElement>('duration')
const example = byId<HTMLSelectElement>('example')
const mode = byId<HTMLSelectElement>('mode')
const rate = byId<HTMLSelectElement>('rate')
const status = byId('status')
const log = byId('console')
const preview = byId('preview')
const empty: Trace = {samples:[],console:''}
let trace = empty, pinned: Trace | undefined
let ms = 0, frame = 0, last = 0
let active: AbortController | undefined
let pendingEdit: string | null = null
const editor = createEditor(initial, () => reset('Edited'))
const source = () => editor.state.doc.toString()
const designerPanel = byId('designer')
const runError = byId('run-error')
const designer = createDesigner(designerPanel, () => {
  if (!designerPanel.hidden) reset('Edited')
})
function switchWorkspace(designing:boolean) {
  designerPanel.hidden = !designing
  byId('code-panel').hidden = byId('examples-label').hidden = designing
  const key = byId('guide-key')
  key.textContent = designing ? 'Selected' : 'Guide'
  key.classList.toggle('selection', designing)
  button('designer-tab').setAttribute('aria-pressed', String(designing))
  button('code-tab').setAttribute('aria-pressed', String(!designing))
  reset('Ready')
  if (!designing) editor.requestMeasure()
}
button('designer-tab').onclick = () => { if (designerPanel.hidden) switchWorkspace(true) }
button('code-tab').onclick = () => { if (!designerPanel.hidden) switchWorkspace(false) }
if (location.hash === '#designer') switchWorkspace(true)

function draw() {
  const limit = Math.max(end(trace),end(pinned))
  ms = Math.min(limit,ms)
  seek.max = String(limit)
  seek.value = String(ms)
  seek.disabled = button('play').disabled = button('step').disabled = !trace.samples.length
  button('stop').disabled = !active && !frame
  button('compare').disabled = !pinned && !trace.samples.length
  button('compare').setAttribute('aria-pressed',String(!!pinned))
  document.querySelector<HTMLElement>('.pin')!.hidden = !pinned
  byId('time').textContent = (ms/1000).toFixed(2)+' / '+(limit/1000).toFixed(2)+' s'
  render(trace,ms,pinned)
}
function pause(label:string) {
  cancelAnimationFrame(frame)
  frame = 0
  button('play').textContent='Play'
  status.textContent = label
  draw()
}
function play() {
  if (ms >= +seek.max) ms = 0
  status.textContent = 'Playing'
  button('play').textContent='Pause'
  last = performance.now()
  function tick(now:number) {
    ms += Math.max(0,now-last)*+rate.value
    last=now
    if (ms >= +seek.max) return pause('Finished')
    frame=requestAnimationFrame(tick)
    draw()
  }
  frame=requestAnimationFrame(tick)
  draw()
}
function reset(label:string) {
  active?.abort()
  active=undefined
  trace = empty
  ms = 0
  pendingEdit = null
  preview.hidden = true
  log.textContent='Press Run to simulate your sketch.'
  log.classList.remove('error')
  runError.hidden = true
  const designing = !designerPanel.hidden
  button('run').disabled = designing && !designer.sketch()
  setDesign(designing ? designer.design() : undefined)
  const guide = designing ? undefined : guides(source())
  setGuides(guide)
  byId('hint').textContent = guide
    ? 'Drag a waypoint to edit its coordinates.'
    : 'Dragging requires one moveTo or follow call with literal coordinates.'
  pause(label)
}
async function start() {
  if (button('run').disabled || !duration.reportValidity()) return
  const designing = !designerPanel.hidden
  const code = designing ? designer.sketch() : source()
  if (code === undefined) return
  const sketchMode = designing ? 'short' : mode.value as 'short'|'full'
  reset('Loading compiler…')
  if (!designing) diagnostics(editor,'')
  const controller = active = new AbortController()
  const signal = controller.signal
  log.textContent = 'Preparing simulation…'
  draw()
  try {
    await preload()
    if (signal.aborted) return
    const result = await run(code,sketchMode,+duration.value,signal,
      stage => status.textContent=stage+'…')
    if (signal.aborted) return
    active=undefined
    trace=result
    log.textContent=result.console || 'No serial output.'
    if (trace.samples.length) play()
    else {
      if (example.value!=='BasicUsage') log.textContent+='\nCall simTrace(x, y, vx, vy) to record motion.'
      pause('Finished')
    }
  } catch (error) {
    if (signal.aborted) return
    active=undefined
    log.textContent=error instanceof Error ? error.message : String(error)
    log.classList.add('error')
    if (designing) {
      runError.textContent = log.textContent
      runError.hidden = false
    } else diagnostics(editor,log.textContent)
    pause('Failed · Run to retry')
  }
}
function replace(text:string) {
  editor.dispatch({changes:{from:0,to:editor.state.doc.length,insert:text},
    selection:{anchor:0},scrollIntoView:true,annotations:isolateHistory.of('full')})
}
for (const name of Object.keys(examples)) example.add(new Option(name,name))
example.onchange=()=>{
  mode.value=example.value?'full':'short'
  replace(examples[example.value] ?? initial)
}
mode.onchange=()=>reset('Edited')
button('run').onclick=start
document.addEventListener('keydown',event=>{
  if ((event.ctrlKey || event.metaKey) && event.key==='Enter') {
    event.preventDefault()
    if (!event.repeat) start()
  }
},true)
button('stop').onclick=()=>{
  if (active) {
    reset('Stopped')
    log.textContent='Run stopped.'
  } else pause('Stopped')
}
button('reset').onclick=()=>{
  pinned=undefined
  reset('Ready')
  if (designerPanel.hidden) diagnostics(editor,'')
}
button('play').onclick=()=>frame?pause('Paused'):play()
button('step').onclick=()=>{ms=Math.floor(ms/10)*10+10; pause('Paused')}
seek.oninput=()=>{ms=+seek.value; pause('Paused')}
button('compare').onclick=()=>{
  pinned=pinned?undefined:trace
  draw()
}
button('copy').onclick=async()=>{
  try {
    await navigator.clipboard.writeText(source())
    button('copy').textContent='Copied'
    setTimeout(()=>button('copy').textContent='Copy',1500)
  } catch {
    editor.focus()
    editor.dispatch({selection:{anchor:0,head:source().length}})
    log.textContent='Clipboard unavailable. Press Ctrl+C to copy the selected sketch.'
  }
}
button('undo').onclick=()=>{undo(editor);editor.focus()}
dragging((i,p)=>{
  pendingEdit=previewMove(source(),i,p.x,p.y)
  if (!pendingEdit) return
  if (frame) pause('Paused')
  preview.querySelector('span')!.textContent='P'+(i+1)+' → ('+p.x.toFixed(2)+', '+p.y.toFixed(2)+') m'
  preview.hidden=false
})
button('cancel').onclick=()=>{pendingEdit=null;preview.hidden=true}
button('apply').onclick=()=>{
  if (!pendingEdit) return
  replace(pendingEdit)
  start()
}
new ResizeObserver(draw).observe(byId('xy'))
reset('Loading compiler…')
preload().then(()=>{
  if (!active && status.textContent==='Loading compiler…') status.textContent='Ready'
}).catch(error=>{
  if (!active && trace===empty) {
    status.textContent='Download failed · Run to retry'
    log.textContent=String(error)
  }
})
