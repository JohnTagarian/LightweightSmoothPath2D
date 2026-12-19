import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { generate, type Settings } from '../designer-model'

const settings: Settings = { name: 'route2', max: 2, min: 0.1, radius: 0.4, tolerance: 0.01, ratios: [1, 2, 1] }
const points = [{x: 0, y: 0}, {x: -3, y: 1.25}, {x: 5, y: 0}, {x: 5, y: 2}]

test('selected segment starts at its own origin and issues one move', () => {
  const result = generate(points, [false, true, false], settings)
  expect(result.start).toEqual(points[1])
  expect(result.targets).toEqual([points[2]])
  expect(result.command).toContain('route2.moveTo({5.0f, 0.0f});')
  expect(result.sketch).toContain('odomX = -3.0f;')
  expect(result.sketch).toContain('odomY = 1.25f;')
})

test('one blended command compiles in both environments with identical tuning', () => {
  const { declaration, command, sketch } = generate(points, [false, true, true], settings)
  expect(declaration).toContain('smooth_path::SmoothPath route2(2.0f);')
  expect(command).toContain('route2.follow({{5.0f, 0.0f}, {5.0f, 2.0f}});')
  expect(command).toContain('route2.setRatios(1.0f, 2.0f, 1.0f);')
  for (const line of command.split('\n')) expect(sketch).toContain(line.replace('route2.', 'path.'))
  for (const input of [
    `#include "SmoothPath.h"
${declaration}
void start() { ${command} }`,
    `#define SIM_SHORT
#define SIM_DURATION 1000
#include "Arduino.h"
${sketch}
#include "runner.cpp"`,
  ]) execFileSync('g++', ['-std=c++11','-fsyntax-only','-I../src','-Ishim','-xc++','-'], { input })
})

test('requires a contiguous selection of one to sixteen segments', () => {
  expect(() => generate(points, [false,false,false], settings)).toThrow(/select/i)
  expect(() => generate(points, [true,false,true], settings)).toThrow(/contiguous/i)
  const line = Array.from({length: 18}, (_, x) => ({x, y: 0}))
  expect(generate(line, [...Array(16).fill(true), false], settings).targets).toHaveLength(16)
  expect(() => generate(line, Array(17).fill(true), settings)).toThrow(/16/)
})

test('rejects invalid C++ identifiers, coordinates and settings', () => {
  const invalid: Partial<Settings>[] = [
    {name: 'class'}, {name:'size_t'}, {name:'uint8_t'}, {name:'NULL'}, {name:'SMOOTH_PATH_MAX_POINTS'}, {name: '3x'}, {name: 'a();'}, {max: 0}, {min: -1}, {min: 0}, {min: 3},
    {radius: -1}, {tolerance: 0.0001}, {max: Infinity}, {radius: 1e40},
    {ratios: [-1,2,3]}, {ratios: [0,0,1e-7]}, {ratios: [1,NaN,0]},
  ]
  for (const change of invalid)
    expect(() => generate(points, [true,true,true], {...settings,...change})).toThrow()
  expect(() => generate([{x: NaN, y: 1}, points[0]], [true], settings)).toThrow()
})
