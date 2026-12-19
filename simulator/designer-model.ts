export type Point = { x: number, y: number }
export type Settings = {
  name: string, max: number, min: number, radius: number, tolerance: number,
  ratios: [number, number, number]
}

const reserved = new Set(`
  alignas alignof and and_eq asm auto bitand bitor bool break case catch char char8_t char16_t
  char32_t class compl concept const consteval constexpr constinit const_cast continue co_await
  co_return co_yield decltype default delete do double dynamic_cast else enum explicit export
  extern false float for friend goto if inline int long mutable namespace new noexcept not not_eq
  nullptr operator or or_eq private protected public register reinterpret_cast requires return
  short signed sizeof static static_assert static_cast struct switch template this thread_local
  throw true try typedef typeid typename union unsigned using virtual void volatile wchar_t while
  xor xor_eq main setup loop smooth_path std NULL size_t ptrdiff_t max_align_t
  intptr_t uintptr_t intmax_t uintmax_t SMOOTH_PATH_H SMOOTH_PATH_PLANNING_H SMOOTH_PATH_MAX_POINTS
  Serial HIGH LOW PI NAN INFINITY millis micros delay pinMode digitalWrite digitalRead
`.trim().split(/\s+/))

function literal(value: number) {
  const text = String(value)
  return text + (/[.e]/.test(text) ? 'f' : '.0f')
}

function validFloat(n: number) {
  return Number.isFinite(n) && Number.isFinite(Math.fround(n)) && (n === 0 || Math.fround(n) !== 0)
}

export function generate(points: Point[], selected: boolean[], s: Settings) {
  const first = selected.indexOf(true)
  const end = selected.lastIndexOf(true) + 1
  if (first < 0) throw Error('Select at least one segment.')
  if (selected.length !== points.length - 1) throw Error('Selection must match the path segments.')
  if (!selected.slice(first, end).every(Boolean)) throw Error('Select contiguous segments without gaps.')
  if (end - first > 16) throw Error('Select at most 16 segments per follow command.')
  const start = points[first]
  const targets = points.slice(first + 1, end + 1)
  if (![start, ...targets].every(p => validFloat(p.x) && validFloat(p.y)))
    throw Error('Point coordinates must be finite C++ floats.')

  const { name, max, min, radius, tolerance, ratios } = s
  if (!/^[a-zA-Z]\w*$/.test(name) || name.includes('__') || reserved.has(name) || /^u?int(_fast|_least)?(8|16|32|64)_t$/.test(name))
    throw Error('Use a non-reserved C++ variable name starting with a letter.')
  if (!validFloat(max) || max <= 0) throw Error('Maximum speed must be positive.')
  if (!validFloat(min) || min < 0 || min > max) throw Error('Minimum speed must be between zero and maximum speed.')
  if (!validFloat(radius) || radius < 0) throw Error('Corner radius must be zero or greater.')
  if (!validFloat(tolerance) || tolerance < 0.001) throw Error('Tolerance must be at least 0.001 m.')
  const sum = ratios.reduce((total, n) => Math.fround(total + Math.fround(n)), 0)
  if (ratios.length !== 3 || !ratios.every(n => validFloat(n) && n >= 0) || !Number.isFinite(sum) || sum <= 1e-6)
    throw Error('Use three non-negative ratios with a finite sum greater than 0.000001.')

  if (min === 0 && ratios[0] > 0)
    throw Error('Use a positive minimum speed to start the acceleration ramp.')
  const coords = targets.map(p => `{${literal(p.x)}, ${literal(p.y)}}`)
  const motion = coords.length === 1 ? `moveTo(${coords[0]})` : `follow({${coords.join(', ')}})`
  const declaration = (id: string) => `smooth_path::SmoothPath ${id}(${literal(max)});`
  const command = (id: string) => [
    `${id}.setMinVelocity(${literal(min)});`,
    `${id}.setCornerRadius(${literal(radius)});`,
    `${id}.setTolerance(${literal(tolerance)});`,
    `${id}.setRatios(${ratios.map(literal).join(', ')});`,
    `${id}.${motion};`,
  ]
  const sketch = `${declaration('path')}

void setup() {
  odomX = ${literal(start.x)};
  odomY = ${literal(start.y)};
  ${command('path').join('\n  ')}
}
`
  return { declaration: declaration(name), command: command(name).join('\n'), sketch, start, targets }
}
