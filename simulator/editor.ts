import { basicSetup, EditorView } from 'codemirror'
import { cpp, cppLanguage } from '@codemirror/lang-cpp'
import { completeFromList } from '@codemirror/autocomplete'
import { setDiagnostics } from '@codemirror/lint'
import type { SyntaxNode } from '@lezer/common'

export function createEditor(doc: string, changed: () => void) {
  const names = ['follow','moveTo','setCornerRadius','setTolerance','setRatios','setMinVelocity',
    'setMaxVelocity','setLateralGain','update','done','active','stop','progress','pathLength',
    'driveWorld','simTrace','SmoothPath','odomX','odomY','Command','Vec2']
  return new EditorView({
    doc, parent: document.querySelector('#editor')!,
    extensions: [basicSetup, cpp(), cppLanguage.data.of({ autocomplete: completeFromList(names) }),
      EditorView.updateListener.of(update => { if (update.docChanged) changed() })]
  })
}

export function diagnostics(view: EditorView, message: string) {
  const doc = view.state.doc
  const problems = [...message.matchAll(/:(\d+):(\d+): (?:fatal )?error: (.*)/g)]
    .filter(m => +m[1] > 0 && +m[1] <= doc.lines)
    .map(m => {
      const line = doc.line(+m[1])
      const from = Math.min(line.to, line.from + +m[2] - 1)
      return {from, to: Math.min(line.to, from+1), message: m[3], severity: 'error' as const}
    })
  view.dispatch(setDiagnostics(view.state, problems))
  if (problems.length) view.dispatch({effects: EditorView.scrollIntoView(problems[0].from)})
}

function children(node: SyntaxNode) {
  const result: SyntaxNode[] = []
  for (let n = node.firstChild; n; n = n.nextSibling)
    if (!['BlockComment','LineComment','(',')','{','}',','].includes(n.name)) result.push(n)
  return result
}

// Only a single command has a unique, statically identifiable final goal.
export function guides(source: string) {
  const text = (n: SyntaxNode) => source.slice(n.from,n.to)
  const calls: SyntaxNode[] = []
  let tolerance: number | undefined = 0.02
  let invalid = false
  cppLanguage.parser.parse(source).iterate({enter(ref) {
    if (ref.type.isError || (ref.name === 'PreprocDirective' && !/^#\s*include\b/.test(text(ref.node)))) invalid = true
    if (ref.name !== 'CallExpression') return
    const [callee,args] = children(ref.node)
    if (!callee || !args) return
    const field = callee.getChild('FieldIdentifier')
    if (!field) return
    const name = text(field)
    if (name === 'setTolerance') {
      const value = Number(text(args).slice(1,-1).replace(/f$/i,''))
      tolerance = Number.isFinite(value) ? Math.max(.001,value) : undefined
    }
    if (name === 'moveTo' || name === 'follow') calls.push(ref.node)
  }})
  if (invalid || calls.length !== 1) return
  const [callee,args] = children(calls[0])
  if (!/^\w+\s*\.\s*(moveTo|follow)$/.test(text(callee))) return
  const lists = children(args)
  if (lists.length !== 1 || lists[0].name !== 'InitializerList') return
  const pairs = text(callee).endsWith('follow') ? children(lists[0]) : lists
  const points = []
  for (const pair of pairs) {
    if (pair.name !== 'InitializerList') return
    const coords = children(pair)
    if (coords.length !== 2 || coords.some(n => !/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?f?$/i.test(text(n)))) return
    const [x,y] = coords.map(n => Number(text(n).replace(/f$/i,'')))
    if (!Number.isFinite(Math.fround(x)) || !Number.isFinite(Math.fround(y))) return
    points.push({x,y,coords})
  }
  if (points.length) return {points,tolerance}
}

export function previewMove(source: string, index: number, x: number, y: number): string | null {
  const point = guides(source)?.points[index]
  if (!point || !Number.isFinite(x) || !Number.isFinite(y)) return null
  const [a,b] = point.coords
  return source.slice(0,a.from) + x.toFixed(2) + 'f' + source.slice(a.to,b.from) +
    y.toFixed(2) + 'f' + source.slice(b.to)
}
