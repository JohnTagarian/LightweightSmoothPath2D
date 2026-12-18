# SmoothPathPlanning

SmoothPathPlanning is a 2D path follower and velocity profile library for Arduino and PlatformIO. It builds for a
Teensy 4.1 and does not allocate memory.

The library has two layers:

- `SmoothPath` drives a holonomic robot through a list of waypoints. You pass the robot position every control
  cycle, and it returns a velocity in the world frame.
- The low-level functions in `SmoothPathPlanning.h` compute one corner arc or one speed value. `SmoothPath` uses
  them internally.

## Installation

### Copy into a PlatformIO project

Copy this repository into the `lib` directory of your project:

```text
your-project/
  lib/
    SmoothPathPlanning/
      src/
      library.json
```

### Add as a Git dependency

Add the repository to `platformio.ini`:

```ini
lib_deps =
  https://github.com/JohnTagarian/LightweightSmoothPath2D.git
```

## Quick start

```cpp
#include <Arduino.h>
#include <SmoothPath.h>

using namespace smooth_path;

SmoothPath path(1.5f);  // max velocity in m/s

void setup() {
  path.follow({{3, 0}, {3, 3}, {0, 3}});
}

void loop() {
  // Call once per control cycle, for example at 100 Hz.
  Command c = path.update(odomX, odomY);
  driveWorld(c.vx, c.vy);
  if (c.done) {
    // The robot is within 2 cm of the last waypoint.
  }
}
```

`odomX`, `odomY` and `driveWorld()` belong to your robot code. The position and the waypoints use the same frame,
in meters. `examples/SimpleFollow` has a complete sketch.

## How SmoothPath works

1. The first `update()` after `follow()` or `moveTo()` builds the path. The path starts at the position passed to
   that call.
2. The path is straight between waypoints and turns on a circular arc at every corner. The default radius is
   0.3 m. If a segment is too short for the radius, `SmoothPath` uses a smaller radius at that corner. A segment
   between two corners gives each corner at most half of its length, so neighbouring arcs never overlap.
3. Each `update()` finds the closest point on the path and the distance travelled along the path.
4. The command is the profile speed in the path direction plus a correction toward the closest point. The
   correction is the lateral error times the lateral gain. The total is limited to the max velocity.
5. The command finishes when the robot is within the tolerance of the last waypoint or has passed the end of the
   path. After that, `update()` returns zero velocity and `done` is true.

`update()` uses the position only, not time. The speed depends on the distance travelled along the path. If the
robot stops on the way, for example because the motors are disabled, it continues from the same point on the path
when it moves again.

## Commands

| Call | Effect |
|---|---|
| `moveTo(target)` | Drive to one point. |
| `follow(waypoints)` | Drive through up to 16 waypoints. Accepts an array or a braced list. |
| `update(x, y)` | Return the velocity command for the current position. `update(Vec2)` also works. |
| `stop()` | Drop the command. `update()` then returns zero velocity with `done` false. |
| `active()` | True while a command runs. |
| `done()` | True after the last command finished. |
| `progress()` | Distance travelled divided by the path length, 0 to 1. |
| `pathLength()` | Path length in meters. It is 0 until the first `update()` of a command. |

A new `moveTo()` or `follow()` replaces the running command, and the new path starts at the robot position.
`follow()` returns false and stops the robot for an empty list or more than `SMOOTH_PATH_MAX_POINTS` waypoints. To
raise the limit of 16, build with `-DSMOOTH_PATH_MAX_POINTS=32`.

`SmoothPath` does not control the heading. Run your yaw controller separately.

## Settings

Every setting has a default. A new corner radius applies from the next command. The other settings apply from the
next `update()`.

| Setting | Default | Effect |
|---|---|---|
| `setMaxVelocity(v)` | constructor value | Max speed in m/s. |
| `setRatios(accel, cruise, decel)` | 0.2, 0.6, 0.2 | Fractions of the path length for each speed phase. See Mode A. |
| `setMinVelocity(v)` | 0.2 m/s | Speed at the start and at the end of the path. |
| `setCornerRadius(r)` | 0.3 m | Arc radius at corners. 0 gives sharp corners. |
| `setTolerance(d)` | 0.02 m | Arrival distance. |
| `setLateralGain(k)` | 2.0 per second | Correction speed in m/s per meter of lateral error. |

## Speed modes

The constructor takes the mode as its second argument:

```cpp
SmoothPath path(1.5f, SpeedMode::Ratio);
```

Only the speed along the path depends on the mode. The path geometry and the lateral correction are the same in
every mode.

### Mode A: ratio

`SpeedMode::Ratio` is the default. Its speed profile has three phases over the path length:

1. Accelerate from the min velocity to the max velocity on a smoothstep curve.
2. Cruise at the max velocity.
3. Decelerate on a smoothstep curve. The speed stays at or above the min velocity, so the robot reaches the
   tolerance at the min velocity.

`setRatios()` sets the fraction of the path length for each phase. The values do not need to sum to 1, because
`setRatios()` divides each one by their sum. `setRatios(1, 3, 1)` gives the same profile as
`setRatios(0.2, 0.6, 0.2)`. A negative value or three zeros return false and keep the previous ratios. An
acceleration ratio of 0 starts at the max velocity. A deceleration ratio of 0 keeps the max velocity up to the last
waypoint.

Simulated results on a straight path at a max velocity of 2 m/s:

| Ratios | 1 m: time, peak accel, peak decel | 4 m: time, peak accel, peak decel |
|---|---|---|
| 0.2, 0.6, 0.2 | 0.91 s, 17 m/s², 21 m/s² | 3.91 s, 4.5 m/s², 5.0 m/s² |
| 0.3, 0.4, 0.3 | 1.16 s, 12 m/s², 14 m/s² | 4.91 s, 3.0 m/s², 3.3 m/s² |
| 0.1, 0.8, 0.1 | 0.66 s, 32 m/s², 45 m/s² | 2.91 s, 8.9 m/s², 10.2 m/s² |
| 0.2, 0.4, 0.4 | 1.20 s, 17 m/s², 10 m/s² | 5.07 s, 4.5 m/s², 2.5 m/s² |

Each phase is a fraction of the path length, so a short path accelerates harder than a long path with the same
ratios. With 0.2, 0.6, 0.2 the 1 m path brakes at 21 m/s² and the 4 m path at 5 m/s². Tune the ratios on the
shortest path the robot drives. For short moves, you can also lower the max velocity:

```cpp
path.setMaxVelocity(distance < 1.5f ? 1.0f : 2.0f);
path.moveTo(target);
```

Mode A does not slow down at corners. At 1.5 m/s on a 0.3 m arc, the lateral acceleration is 7.5 m/s². A corner
without an arc, for example a full reversal, changes direction at the profile speed.

### Mode B: physical

Mode B is not implemented yet. It will take a max velocity and a max acceleration, and compute the acceleration
distance, the braking distance and the corner speed from them.

## Low-level API

All functions are in the `smooth_path` namespace. None of them print to `Serial`.

### Vec2

```cpp
struct Vec2 {
  float x;
  float y;
};
```

`Vec2` is a 2D point or vector. `makeVec`, `add`, `sub`, `mul`, `dot`, `norm`, `normalize` and `angleBetween`
operate on it.

### calculateTurnaroundPoint

```cpp
TurnaroundPath calculateTurnaroundPoint(Vec2 start, Vec2 corner, Vec2 end, float radius);
```

This function computes a circular arc of `radius` that touches the segment from `start` to `corner` and the segment
from `corner` to `end`. The result has these fields:

- `center` is the center of the arc.
- `entryPoint` is where the arc touches the first segment.
- `exitPoint` is where the arc touches the second segment.
- `radius` is the requested radius.
- `valid` is false when the radius is not positive, two points coincide, the three points lie on one line, or the
  arc does not fit on one of the segments. Check it before you use the other fields.

```cpp
TurnaroundPath turn = calculateTurnaroundPoint({0, 0}, {4, 4}, {6, 0}, 1.0f);
```

### trajectory

```cpp
VelocityProfile trajectory(Vec2 position, Vec2 start, Vec2 target, const VelocityConfig& config);
```

This function returns a speed and a heading for one straight move from `start` to `target`. The heading points from
`position` to `target`, in radians. The speed follows the ratio profile, by the distance from `position` to
`target`. `defaultVelocityConfig(maxVelocity)` returns the ratios 0.2, 0.6, 0.2 and a min velocity of 0.2 m/s. An
overload takes plain `float` arrays and always uses a min velocity of 0.2 m/s.

`trajectory()` differs from `SmoothPath` in two ways:

- The deceleration ends at 0 m/s, so the speed keeps falling as the robot nears the target. In simulation, a 4 m
  move at 2 m/s took 13.4 s to come within 1 cm of the target.
- If the ratios sum to less than 1, the speed reaches 0 before the target. With 0.2, 0.6, 0.1 the robot stopped
  0.40 m short.

Use `SmoothPath` to drive a robot.

To convert the heading to degrees:

```cpp
float headingDeg = profile.headingRad * 180.0f / PI;
```

## Files

| File | Content |
|---|---|
| `src/SmoothPath.h`, `src/SmoothPath.cpp` | `SmoothPath` follower |
| `src/SmoothPathPlanning.h`, `src/SmoothPathPlanning.cpp` | Low-level functions |
| `examples/SimpleFollow/SimpleFollow.ino` | `SmoothPath` example |
| `examples/BasicUsage/BasicUsage.ino` | Low-level example |
| `library.json` | PlatformIO library metadata |

## License

MIT. See [LICENSE](LICENSE).
