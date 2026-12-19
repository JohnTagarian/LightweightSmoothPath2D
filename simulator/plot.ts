import type { Trace, Sample } from './runtime'
import type { guides } from './editor'

type Point = {x:number,y:number}
const green = '#00816e', orange = '#c65b20', ink = '#1c3645', grid = '#dfe7ea'
const el = (id:string) => document.getElementById(id)!
const xy = el('xy') as HTMLCanvasElement

function surface(canvas: HTMLCanvasElement) {
  const w = canvas.clientWidth, h = canvas.clientHeight, ratio = devicePixelRatio
  canvas.width = Math.round(w * ratio)
  canvas.height = Math.round(h * ratio)
  const ctx = canvas.getContext('2d')!
  ctx.scale(ratio,ratio)
  ctx.font = '11px monospace'
  ctx.lineCap = ctx.lineJoin = 'round'
  function line(points: Point[], color:string, width=1, dash:number[]=[]) {
    ctx.beginPath()
    ctx.setLineDash(dash)
    ctx.strokeStyle = color
    ctx.lineWidth = width
    for (const p of points) ctx.lineTo(p.x,p.y)
    ctx.stroke()
    ctx.setLineDash([])
  }
  function dot(p:Point,r:number,color:string) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(p.x,p.y,r,0,2*Math.PI)
    ctx.fill()
  }
  return {ctx,w,h,line,dot}
}

export function sampleAt(trace:Trace, ms:number) {
  const a = trace.samples
  let lo = 0, hi = a.length
  while (lo < hi) {
    const mid = (lo+hi) >> 1
    if (a[mid].ms > ms) hi = mid
    else lo = mid+1
  }
  return a[lo-1] as Sample | undefined
}

export const end = (t?:Trace) => t?.samples.at(-1)?.ms ?? 0
const speed = (s:Sample) => Math.hypot(s.vx,s.vy)
let guide: ReturnType<typeof guides>
export function setGuides(value:typeof guide) { guide = value }

let project = (p:Point) => p
let world = (p:Point) => p
type Design = {
  points:Point[]
  selected:boolean[]
  onEdit:(points:Point[])=>void
  draw:boolean
}
let design:Design | undefined
let index = -1
let view = {scale:1,ox:0,oy:0}
let redraw:(()=>void) | undefined
export function setDesign(value:Design | undefined) {
  if (!!design !== !!value) {
    index = -1
    redraw = undefined
  }
  design = value
  xy.style.cursor = value?.draw ? 'crosshair' : 'default'
}

export function dragging(preview:(index:number,point:Point)=>void) {
  function cursor(e:PointerEvent) {
    return {x:e.offsetX,y:e.offsetY}
  }
  function hit(e:PointerEvent) {
    return (design?.points ?? guide?.points)?.findIndex(p => {
      const a = project(p)
      return Math.hypot(a.x-e.offsetX,a.y-e.offsetY) < 15
    }) ?? -1
  }
  xy.onpointerdown = e => {
    if (design && (!e.isPrimary || e.button !== 0)) return
    index = hit(e)
    if (index < 0 && design?.draw) design.onEdit([...design.points,world(cursor(e))])
    if (index >= 0) xy.setPointerCapture(e.pointerId)
  }
  xy.onpointermove = e => {
    if (design && !e.isPrimary) return
    if (index >= 0) {
      const point = world(cursor(e))
      if (design) design.onEdit(design.points.map((p,i)=>i===index ? point : p))
      else preview(index,point)
    }
    xy.style.cursor = index >= 0 ? 'grabbing' : hit(e) >= 0 ? 'grab' : design?.draw ? 'crosshair' : 'default'
  }
  xy.onpointerup = xy.onpointercancel = e => {
    if (design && !e.isPrimary) return
    const moved = index >= 0
    index = -1
    if (design && moved) redraw?.()
  }
}

// BasicUsage prints these geometry values even though it has no motion samples.
function arcGeometry(log:string) {
  const points = [...log.matchAll(/^(center|entry|exit)\s+\(([-.\d]+), ([-.\d]+)\)/gm)]
    .map(m => ({name:m[1],x:+m[2],y:+m[3]}))
  return points.map(p=>p.name).join() === 'center,entry,exit' ? points : []
}

export function render(trace:Trace, ms:number, pinned?:Trace) {
  const {ctx,w,h,line,dot} = surface(xy)
  const plan = design
  const points = plan?.points ?? guide?.points ?? []
  const origin = {x:0,y:0}
  const geometry = plan || trace.samples.length ? [] : arcGeometry(trace.console)
  const sample = sampleAt(trace,ms)
  let left=0,right=0,top=0,bottom=0
  if (plan) {
    left = bottom = -1
    right = top = 6
  }
  for (const group of [points,geometry,trace.samples,pinned?.samples ?? []])
    for (const p of group) {
      left=Math.min(left,p.x); right=Math.max(right,p.x)
      top=Math.max(top,p.y); bottom=Math.min(bottom,p.y)
    }
  // Fit all stages once so a goal change never moves the coordinate frame.
  for (const s of trace.samples) {
    if (!s.goal) continue
    const {x,y,tolerance:r} = s.goal
    left=Math.min(left,x-r); right=Math.max(right,x+r)
    top=Math.max(top,y+r); bottom=Math.min(bottom,y-r)
  }
  if (!plan || index < 0) {
    const scale = Math.min(Math.max(1,w-122)/Math.max(1,right-left),Math.max(1,h-94)/Math.max(1,top-bottom))
    view = {scale,ox:w/2-(left+right)*scale/2,oy:h/2+(bottom+top)*scale/2}
  }
  redraw = plan && index >= 0 ? () => render(trace,ms,pinned) : undefined
  const {scale,ox,oy} = view
  project = p => ({x:ox+p.x*scale,y:oy-p.y*scale})
  world = p => ({x:(p.x-ox)/scale,y:(oy-p.y)/scale})
  const base = 10**Math.floor(Math.log10(45/scale))
  const tick = [1,2,5,10].find(n=>n*base*scale>=45)!*base
  ctx.fillStyle='#687e87'
  for (let i=Math.ceil(-ox/(tick*scale));i<=(w-ox)/(tick*scale);i++) {
    const x=ox+i*tick*scale
    line([{x,y:0},{x,y:h}],i?grid:'#aabcc2')
    ctx.fillText(String(+(i*tick).toPrecision(4)),x+4,h-8)
  }
  for (let i=Math.ceil((oy-h)/(tick*scale));i<=oy/(tick*scale);i++) {
    const y=oy-i*tick*scale
    line([{x:0,y},{x:w,y}],i?grid:'#aabcc2')
    ctx.fillText(String(+(i*tick).toPrecision(4)),8,y-5)
  }
  ctx.fillStyle=ink
  ctx.fillText('Y (m)',8,16)
  ctx.fillText('X (m)',w-42,h-23)
  if (geometry.length) {
    const [center,a,b] = geometry.map(project)
    line([a,center,b],ink,1,[4,4])
    const start = Math.atan2(a.y-center.y,a.x-center.x)
    const finish = Math.atan2(b.y-center.y,b.x-center.x)
    ctx.beginPath()
    ctx.arc(center.x,center.y,Math.hypot(a.x-center.x,a.y-center.y),start,finish,Math.sin(finish-start)<0)
    ctx.lineWidth=3
    ctx.strokeStyle=green
    ctx.stroke()
    geometry.forEach(p=>{
      const at = project(p)
      dot(at,4,ink)
      ctx.fillText(p.name,at.x+8,at.y)
    })
  }
  const first = plan?.selected.indexOf(true) ?? -1
  const start = plan ? points[first] ?? points[0] : origin
  const target = plan ? first >= 0 ? points[plan.selected.lastIndexOf(true)+1] : undefined : points.at(-1)
  const goal = sample?.goal ?? target
  const tolerance = sample?.goal?.tolerance ?? guide?.tolerance
  if (goal && tolerance) dot(project(goal),tolerance*scale,'#00816e35')
  if (plan) {
    points.slice(1).forEach((p,i)=>{
      const segment = [project(points[i]),project(p)]
      if (plan.selected[i]) line(segment,'#3972ad',2,[6,4])
      else line(segment,'#91a4ae',2,[6,6])
    })
  } else if (target) line([origin,...points].map(project),'#8297a5',2,[6,6])
  if (goal && !plan) {
    ctx.fillStyle=ink
    ctx.fillText('Start',ox+13,oy-8)
  }
  function trail(t:Trace,color:string) {
    const current = sampleAt(t,ms)
    const path = t.samples.map(project)
    line(path,color+'40',2)
    if (current) {
      line(path.slice(0,t.samples.indexOf(current)+1),color,3)
      dot(project(current),6,color)
    }
  }
  if (pinned) trail(pinned,orange)
  trail(trace,green)
  const guideAtGoal = target && goal && Math.hypot(target.x-goal.x,target.y-goal.y)<.00001
  const markers = !plan && goal && !guideAtGoal ? [...points,goal] : points
  markers.forEach((p,i)=>{
    const q=project(p)
    if (plan) {
      const active = plan.selected[i] || plan.selected[i-1]
      const color = active ? green : '#788f9c'
      dot(q,8,color); dot(q,5,'white'); dot(q,2,color)
      ctx.fillStyle=ink
      let label = ''
      for (let n=i+1;n>0;n=Math.floor((n-1)/26)) label=String.fromCharCode(65+(n-1)%26)+label
      if (goal && Math.hypot(goal.x-p.x,goal.y-p.y)<.00001) label+=' · Goal'
      else if (p===start) label+=' · Start'
      const width = ctx.measureText(label).width
      ctx.fillText(label,q.x+width+16>w?q.x-width-13:q.x+13,q.y-9)
      return
    }
    dot(q,8,ink); dot(q,5,'white'); dot(q,2,green)
    ctx.fillStyle=ink
    const label = i===markers.length-1 ? 'Goal' : 'P'+(i+1)
    const text = label+' ('+(+p.x.toFixed(3))+', '+(+p.y.toFixed(3))+')'
    const width = ctx.measureText(text).width
    ctx.fillText(text,q.x+width+16>w?q.x-width-13:q.x+13,q.y-9)
  })
  if (plan && goal && !points.some(p=>Math.hypot(goal.x-p.x,goal.y-p.y)<.00001)) {
    const q=project(goal)
    dot(q,6,green)
    ctx.fillStyle=ink
    ctx.fillText('Goal',q.x+12,q.y-9)
  }
  const robot = sample ?? (plan || goal ? start : undefined)
  if (robot) {
    const p = project(robot)
    dot(p,13,'#00816e35');dot(p,9,'white');dot(p,7,green)
    if (sample && speed(sample)>0) {
      const angle=Math.atan2(-sample.vy,sample.vx)
      ctx.save()
      ctx.translate(p.x,p.y);ctx.rotate(angle)
      const x=Math.min(45,speed(sample)*32+12)
      line([{x:0,y:0},{x,y:0}],green,3)
      line([{x:x-6,y:-4},{x,y:0},{x:x-6,y:4}],green,3)
      ctx.restore()
    }
  }
  const fmt=(n?:number)=>n?.toFixed(3) ?? '—'
  el('x').textContent=fmt(sample?.x)
  el('y').textContent=fmt(sample?.y)
  el('distance').textContent=fmt(goal && sample ? Math.hypot(goal.x-sample.x,goal.y-sample.y) : undefined)
  el('tolerance').textContent=fmt(tolerance)
  el('progress').textContent=sample?.progress===undefined?'—':(sample.progress*100).toFixed(1)+'%'
  el('done').textContent=sample?.done?.toString() ?? '—'
  el('yaw').parentElement!.hidden=sample?.yaw===undefined
  el('yaw').textContent=fmt(sample?.yaw)
  el('velocity').textContent=fmt(sample && speed(sample))
  speedGraph(trace,ms,pinned)
}

function speedGraph(trace:Trace,ms:number,pinned?:Trace) {
  const {line,w,h,dot} = surface(el('speed') as HTMLCanvasElement)
  const duration=Math.max(end(trace),end(pinned),1)
  let peak=.01
  for(const s of [...trace.samples,...(pinned?.samples ?? [])]) peak=Math.max(peak,speed(s))
  const project=(s:Sample)=>({x:s.ms/duration*w,y:h-4-speed(s)/peak*(h-9)})
  for(const y of [5,h/2,h-4]) line([{x:0,y},{x:w,y}],grid)
  if(pinned) line(pinned.samples.map(project),orange,2)
  line(trace.samples.map(project),green,2)
  const x=ms/duration*w
  line([{x,y:0},{x,y:h}],ink)
  const current=sampleAt(trace,ms)
  if(current) dot(project(current),4,green)
}
