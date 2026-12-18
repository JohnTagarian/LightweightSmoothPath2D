// Add visible, editable instrumentation to a copy of each original sketch.
export function adapt(name: string, source: string) {
  if (name === 'BasicUsage') return source
  const robot = name === 'RobotTemplate'
  const args = robot ? 'simX, simY, c.vx, c.vy, simYaw' : 'odomX, odomY, c.vx, c.vy, NAN'
  const anchor = robot ? /^  driveRobot\(cy .*$/m : /^  .*driveWorld\(c\.vx, c\.vy\);.*$/m
  if (!anchor.test(source)) throw Error('Missing drive call in ' + name)
  return source.replace(anchor, '$&\n  simTrace(' + args + ', path.progress(), c.done, &path);')
}
