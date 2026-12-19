import './designer.css'
import { generate, type Point, type Settings } from './designer-model'

function label(index: number): string {
  return (index >= 26 ? label(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + index % 26)
}

export function createDesigner(container: HTMLElement, changed: () => void) {
  let points = [{x:0,y:0}, {x:2,y:2}, {x:4,y:2}, {x:4,y:4}, {x:2,y:5}, {x:0,y:5}]
  let selected = [true, true, true, false, false]
  let draw = true
  const history: {points: Point[], selected: boolean[]}[] = []
  const field = (id: string, title: string, value: number) =>
    `<label>${title}<input type="number" step="any" id="${id}" value="${value}"></label>`
  container.innerHTML = `
    <div class="bar">
      <h2>Waypoints</h2>
      <button id="draw" aria-pressed="true">+ Draw</button>
      <button id="undo-point">Undo</button><button id="clear-points">Clear</button>
    </div>
    <div class="design-scroll">
      <div class="design-group">
        <small id="draw-help"></small>
        <details><summary></summary><div id="points"></div></details>
        <div class="design-row">
          <h2>Segments</h2><small id="selected-count"></small>
          <button id="select-all">All</button><button id="select-none">None</button>
        </div>
        <div id="segments"></div>
      </div>
      <div class="design-group">
        <div class="design-row"><h2>Motion</h2><label>Name <input id="design-name" value="path1" spellcheck="false"></label></div>
        <div class="design-grid">
          ${field('design-max','Max speed · m/s',1.5)}
          ${field('design-min','Min speed · m/s',0.2)}
          ${field('design-radius','Blend radius · m',0.3)}
          ${field('design-tolerance','Tolerance · m',0.02)}
        </div>
        <div class="design-grid ratios">
          ${field('ratio-0','Accel · %',20)}
          ${field('ratio-1','Cruise · %',60)}
          ${field('ratio-2','Decel · %',20)}
        </div>
      </div>
      <div id="generated" hidden>
        <small>Include &lt;SmoothPath.h&gt;. Declare the object globally and issue the command once when the sequence enters this path.</small>
        ${['declaration','command'].map(id => `
          <div class="design-row"><h2>${id === 'command' ? 'Command' : 'Declaration'}</h2>
            <button id="copy-${id}" aria-label="Copy ${id}">Copy</button></div>
          <pre id="${id}" tabindex="0"></pre>`).join('')}
      </div>
    </div>
    <div class="bar"><small id="design-error" role="alert"></small><button id="generate" class="primary">Generate</button></div>`

  const get = <T extends HTMLElement = HTMLElement>(id: string) => container.querySelector<T>('#' + id)!
  const error = get('design-error')
  const generated = get('generated')
  const undo = get<HTMLButtonElement>('undo-point')
  const help = get('draw-help')
  const segments = get('segments')
  const coords = get('points')
  const drawButton = get('draw')
  function invalidate() {
    generated.hidden = true
    error.textContent = ''
    changed()
  }
  function remember() {
    history.push({points: points.map(p => ({...p})), selected: [...selected]})
    if (history.length > 100) history.shift()
    undo.disabled = false
  }
  function count() {
    get('selected-count').textContent = `${selected.filter(Boolean).length} of ${selected.length}`
  }
  function render() {
    undo.disabled = !history.length
    get<HTMLButtonElement>('clear-points').disabled = !points.length
    container.querySelector('summary')!.textContent = `Coordinates · ${points.length} points (m)`
    coords.innerHTML = points.map((p,i) => `<div><b>${label(i)}</b>${(['x','y'] as const).map(axis =>
      `<label>${axis.toUpperCase()}<input type="number" step="any" aria-label="${label(i)} ${axis.toUpperCase()}" value="${p[axis]}"></label>`).join('')}</div>`).join('')
    segments.innerHTML = selected.map((checked,i) => `<label>
      <input type="checkbox" ${checked ? 'checked' : ''}>Path ${i+1}<span>${label(i)} → ${label(i+1)}</span>
      </label>`).join('') || '<small>Add two points to create a segment.</small>'
    count()
  }
  let editingCanvas = false
  function finishEdit() {
    editingCanvas = false
    window.removeEventListener('pointerup', finishEdit, true)
    window.removeEventListener('pointercancel', finishEdit, true)
    window.removeEventListener('blur', finishEdit)
  }
  function onEdit(next: Point[]) {
    if (!editingCanvas) {
      remember()
      editingCanvas = true
      window.addEventListener('pointerup', finishEdit, true)
      window.addEventListener('pointercancel', finishEdit, true)
      window.addEventListener('blur', finishEdit)
    }
    points = next.map((p,i) => p === points[i] ? p : {x:+p.x.toFixed(2), y:+p.y.toFixed(2)})
    selected = points.slice(1).map((_,i) => selected[i] ?? true)
    render()
    invalidate()
  }
  undo.onclick = () => {
    const previous = history.pop()
    if (!previous) return
    // Undo coordinates without changing checks made after the point edit.
    selected = previous.selected.map((checked,i) => selected[i] ?? checked)
    points = previous.points
    render()
    invalidate()
  }
  get('clear-points').onclick = () => { onEdit([]); finishEdit() }
  function showDrawMode() {
    drawButton.setAttribute('aria-pressed', String(draw))
    help.textContent = draw ? 'Click the plot to add a point. Drag a point to move it.' : 'Drag points to move them. Turn on Draw to add points.'
  }
  drawButton.onclick = () => {
    draw = !draw
    showDrawMode()
    changed()
  }
  coords.addEventListener('input', event => {
    const input = event.target as HTMLInputElement
    const index = [...coords.querySelectorAll('input')].indexOf(input)
    const value = input.valueAsNumber
    if (Number.isFinite(value)) {
      if (!input.dataset.edited) remember()
      input.dataset.edited = 'true'
      points[Math.floor(index/2)][index % 2 ? 'y' : 'x'] = value
    }
    invalidate()
  })
  coords.addEventListener('focusout', event => {
    const input = event.target as HTMLInputElement
    delete input.dataset.edited
  })
  segments.onchange = () => {
    selected = [...segments.querySelectorAll('input')].map(input => input.checked)
    count()
    invalidate()
  }
  for (const option of ['all','none']) {
    get('select-' + option).onclick = () => {
      selected.fill(option === 'all')
      segments.querySelectorAll('input').forEach(input => input.checked = option === 'all')
      count()
      invalidate()
    }
  }
  get('design-name').closest('.design-group')!.addEventListener('input', invalidate)

  function build() {
    const number = (id: string) => get<HTMLInputElement>(id).valueAsNumber
    const settings: Settings = {
      name: get<HTMLInputElement>('design-name').value.trim(),
      max: number('design-max'), min: number('design-min'),
      radius: number('design-radius'), tolerance: number('design-tolerance'),
      ratios: [number('ratio-0'), number('ratio-1'), number('ratio-2')]
    }
    try {
      if ([...coords.querySelectorAll('input')].some(input => !Number.isFinite(input.valueAsNumber)))
        throw new Error('Enter a number for each coordinate.')
      if (Math.abs(settings.ratios.reduce((sum, n) => sum + n, 0) - 100) > 1e-6)
        throw new Error('Accel, cruise and decel must total 100%.')
      const result = generate(points, selected, settings)
      get<HTMLButtonElement>('generate').disabled = false
      error.textContent = ''
      return result
    } catch (reason) {
      get<HTMLButtonElement>('generate').disabled = true
      error.textContent = reason instanceof Error ? reason.message : String(reason)
    }
  }
  get('generate').onclick = () => {
    const result = build()
    if (!result) return
    get('declaration').textContent = result.declaration
    get('command').textContent = result.command
    generated.hidden = false
    const scroll = generated.parentElement!
    scroll.scrollTop = scroll.scrollHeight
  }
  for (const id of ['declaration','command']) {
    const button = get('copy-' + id)
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText(get(id).textContent!)
        button.textContent = 'Copied'
        setTimeout(() => button.textContent = 'Copy', 1400)
      } catch {
        window.getSelection()?.selectAllChildren(get(id))
        error.textContent = 'Clipboard unavailable. Copy the selected text manually.'
      }
    }
  }
  render()
  showDrawMode()
  return {design: () => ({points, selected, draw, onEdit}), sketch: () => build()?.sketch}
}
