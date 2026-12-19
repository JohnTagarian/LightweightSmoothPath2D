# SmoothPathPlanning

SmoothPathPlanning is a 2D path follower and velocity profile library for Arduino and PlatformIO. It builds for a
Teensy 4.1 and does not allocate memory.

The library has two layers:

- `SmoothPath` drives a holonomic robot along straight lines and curves. You pass the robot position every control
  cycle, and it returns a velocity in the world frame.
- The low-level functions in `SmoothPathPlanning.h` compute one corner arc or one speed value. `SmoothPath` uses
  them internally.

## Browser simulator

[Design a path for PlatformIO](https://irap-foundation.github.io/LightweightSmoothPath2D/#designer). Click the plot to add points, select consecutive segments and set one velocity profile. **Run** previews the motion. **Generate** gives you a declaration and a command to copy separately. Your firmware controls when each path runs.

[Open SmoothPath2D](https://irap-foundation.github.io/LightweightSmoothPath2D/) and press **Run** to simulate the first curve. Edit C++, drag literal waypoints or select one of the eight examples. The first visit downloads about 60 MB of compiler assets. See the [playground guide](simulator/README.md) for custom loops, simulation limits and local builds.

## Setup in PlatformIO

### 1. Create a project

In VS Code, open PlatformIO Home, click New Project, and choose the board Teensy 4.1 and the framework Arduino.
From a terminal, the same project is:

```bash
mkdir my_robot && cd my_robot
pio project init --board teensy41
```

### 2. Add the library

Put this `platformio.ini` in the project root:

```ini
[env:teensy41]
platform = teensy
board = teensy41
framework = arduino
monitor_speed = 115200
lib_deps =
  https://github.com/iRAP-Foundation/LightweightSmoothPath2D.git#main
```

On the first build, PlatformIO downloads the Teensy platform, the Teensy Arduino framework, the ARM compiler and
this library. The library needs no other libraries. To fix the library at one version, replace `#main` with a
commit hash or a tag.

To use a local copy instead, copy this repository into the `lib` directory of the project and leave `lib_deps`
out:

```text
my_robot/
  platformio.ini
  lib/
    SmoothPathPlanning/
      src/
      library.json
  src/
    main.cpp
```

### 3. Allow USB upload on Linux

Linux needs the Teensy udev rules once per computer:

```bash
curl -fsSL https://www.pjrc.com/teensy/00-teensy.rules | sudo tee /etc/udev/rules.d/00-teensy.rules
sudo udevadm control --reload-rules && sudo udevadm trigger
```

### 4. Build, upload and watch the output

Include the library in `src/main.cpp`:

```cpp
#include <Arduino.h>
#include <SmoothPath.h>
```

Then build and upload from the project root:

```bash
pio run                  # build
pio run -t upload        # build and upload to the Teensy
pio device monitor       # serial output
pio pkg update           # fetch a newer version of the library
```

Every sketch in `examples/` runs without a robot. Each one has a demo robot that moves exactly as commanded, so
the serial output shows the path. To run an example, copy its `.ino` file into `src/main.cpp`. The section
"Files" lists what each example covers.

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
in meters. `driveWorld()` takes a velocity in the world frame. If your drive takes a velocity in the robot frame,
rotate the command first, as the section "Use on a real robot" shows. `examples/SimpleFollow` has a complete
sketch.

## How SmoothPath works

1. The first `update()` after `follow()` or `moveTo()` builds the path. The path starts at the position passed to
   that call.
2. The path is straight between waypoints and turns on a circular arc at every corner. The default radius is
   0.3 m. If a segment is too short for the radius, `SmoothPath` uses a smaller radius at that corner. A segment
   between two corners gives each corner at most half of its length, so neighbouring arcs never overlap.
3. Each `update()` finds the closest point on the path and the distance travelled along the path.
4. The command is the profile speed in the path direction plus a correction toward the closest point. The
   correction is the lateral error times the lateral gain. The total is limited to the max velocity.
5. The command is done when the robot is inside the tolerance circle of the last waypoint. The section
   "Tolerance circle and done" has the details.

`update()` uses the position only, not time. The speed depends on the distance travelled along the path. If the
robot stops on the way, for example because the motors are disabled, it continues from the same point on the path
when it moves again.

## Examples

### Straight path

A straight path is one `moveTo()`. It runs one trajectory from the robot position to the target, with no arc.

```cpp
path.moveTo({2.0f, 1.0f});
```

For several straight legs, call `moveTo()` once per leg. Start the next leg after the previous one is done. Each
leg has its own speed profile, so the robot slows to the min velocity at every waypoint before it turns:

```cpp
const Vec2 legs[] = {{2, 0}, {2, 2}, {0, 2}};
int leg = 0;

void setup() {
  path.moveTo(legs[0]);
}

void loop() {
  Command c = path.update(odomX, odomY);
  driveWorld(c.vx, c.vy);
  if (c.done && ++leg < 3) path.moveTo(legs[leg]);
}
```

In simulation at a max velocity of 1.5 m/s, these three legs took 7.0 s. Every leg ended within 1.8 cm of its
waypoint, and the robot stayed within 1.8 cm of the straight lines. `examples/StraightLine` has the full sketch.

Do not use `follow()` with `setCornerRadius(0)` for straight legs. That path keeps the profile speed through the
corner and turns instantly. In simulation the turn needed 214 m/s².

### Curved path

`follow()` rounds every corner with an arc. Set the radius before the command:

```cpp
path.setCornerRadius(0.5f);
path.follow({{3, 0}, {3, 2}});  // an L turn with a 0.5 m arc
```

For a curve with no corners, place waypoints along the curve. This semicircle has a radius of 1 m around
(0, 1) and starts at (0, 0):

```cpp
Vec2 semicircle[9];
for (int k = 0; k < 9; ++k) {
  const float a = -PI / 2.0f + PI * (k + 1) / 9.0f;
  semicircle[k] = makeVec(cosf(a), 1.0f + sinf(a));
}
path.follow(semicircle, 9);
```

In simulation at 1 m/s, the robot stayed within 1.5 cm of the true circle. More waypoints follow the curve more
closely, up to the limit of 16 waypoints per command. `examples/CurvedPath` has both paths.

### Speed ratios

```cpp
SmoothPath path(2.0f);
path.setRatios(0.3f, 0.4f, 0.3f);  // accelerate over 30 %, cruise over 40 %, decelerate over 30 %
path.setMinVelocity(0.15f);        // start speed and arrival speed
path.moveTo({4, 0});
```

The section "Mode A: ratio" explains the profile and has simulated times for several ratios.
`examples/RatioTuning` also lowers the max velocity for short moves.

### Tolerance circle and done

The tolerance is the radius of a circle around the last waypoint. The default is 0.02 m.

```cpp
path.setTolerance(0.05f);  // done within 5 cm
path.moveTo({2, 0});
```

These rules decide `done`:

- `done` becomes true only when the measured position is inside the tolerance circle of the last waypoint.
- If the robot passes the end of the path outside the circle, `update()` returns a velocity straight back to the
  last waypoint until the robot is inside the circle. The speed is the lateral gain times the distance. In
  simulation, a robot pushed 0.3 m forward and 0.15 m sideways near the end came back and was done inside 2 cm.
- If the target is already inside the circle at the first `update()`, the command is done at once.
- After `done`, `update()` returns zero velocity with `done` true until the next `moveTo()`, `follow()` or
  `stop()`.
- The intermediate waypoints of `follow()` have no circle. The robot passes them on the arcs.
- A robot that cannot move never becomes done. Add a timeout in your code if the robot can get blocked:

```cpp
if (!c.done && millis() - commandStart > 8000) path.stop();
```

A larger circle finishes earlier. Simulated 4 m moves at 2 m/s:

| Tolerance | Time | Final error |
|---|---|---|
| 0.005 m | 3.98 s | 0.005 m |
| 0.02 m | 3.91 s | 0.019 m |
| 0.10 m | 3.51 s | 0.099 m |

`done` uses the measured position, so odometry noise shifts the real final error. With ±1 cm of noise and the
default circle, the real final error in simulation was 2.2 cm. Keep the tolerance larger than the odometry noise.
The minimum tolerance is 0.001 m. `examples/ToleranceDone` runs three targets with three tolerances.

### Command control

A running command can be replaced, stopped or timed out:

```cpp
if (path.progress() >= 0.5f) path.moveTo({2, 2});          // new target from the current position
if (obstacleAhead) path.stop();                             // zero velocity, active() and done() false
if (!c.done && millis() - commandStart > 8000) path.stop(); // timeout for a blocked robot
```

`path.pathLength()` is known after the first `update()` of a command, and `c.speed` is the profile speed at the
current point. `setLateralGain()` sets how hard the robot is pulled back onto the path. `examples/CommandControl`
runs all of these in order.

## Use on a real robot

`examples/RobotTemplate` is a starting point for a robot. Fill in three functions:

| Function | What to put in |
|---|---|
| `readOdometry()` | The latest x and y in meters and the yaw in radians, in the world frame, with the arrival time. |
| `driveRobot(vx, vy)` | Send a velocity in the robot frame, x forward and y left, to the holonomic drive. |
| `stopMotors()` | Stop the motors. |

`SmoothPath` works in the world frame. The template rotates the command by minus the yaw before it goes to the
drive:

```cpp
const float cy = cosf(yaw), sy = sinf(yaw);
driveRobot(cy * c.vx + sy * c.vy, -sy * c.vx + cy * c.vy);
```

The template also runs the loop at a fixed 100 Hz with `micros()`, stops the motors when the odometry is older
than 200 ms and stops a command after 15 s. When the odometry comes back, the command continues from the robot
position. In the demo, the robot turned from 0.5 rad to 2.15 rad on the way and still finished within 2 cm.

`SmoothPath` does not control the yaw. Run your yaw controller next to it.

## Commands

| Call | Effect |
|---|---|
| `moveTo(target)` | Drive to one point on a straight line. |
| `follow(waypoints)` | Drive through up to 16 waypoints with arcs at the corners. Accepts an array or a braced list. |
| `follow(array, count)` | The same, with a pointer and a count. |
| `update(x, y)` | Return the velocity command for the current position. `update(Vec2)` also works. |
| `stop()` | Drop the command. `update()` then returns zero velocity with `done` false. |
| `active()` | True while a command runs. |
| `done()` | True after the last command finished. |
| `progress()` | Distance travelled divided by the path length, 0 to 1. |
| `pathLength()` | Path length in meters. It is 0 until the first `update()` of a command. |

`Command` has four fields. `vx` and `vy` are the world-frame velocity in m/s. `speed` is the profile speed along
the path. `done` is the arrival flag.

A new `moveTo()` or `follow()` replaces the running command, and the new path starts at the robot position.
`follow()` returns false and stops the robot for an empty list or more than `SMOOTH_PATH_MAX_POINTS` waypoints. To
raise the limit of 16, add `build_flags = -DSMOOTH_PATH_MAX_POINTS=32` to `platformio.ini`.


## Settings

Every setting has a default. A new corner radius applies from the next command. The other settings apply from the
next `update()`.

| Setting | Default | Effect |
|---|---|---|
| `setMaxVelocity(v)` | constructor value | Max speed in m/s. |
| `setRatios(accel, cruise, decel)` | 0.2, 0.6, 0.2 | Fractions of the path length for each speed phase. |
| `setMinVelocity(v)` | 0.2 m/s | Speed at the start and at the end of the path. |
| `setCornerRadius(r)` | 0.3 m | Arc radius at corners. 0 gives sharp corners. |
| `setTolerance(d)` | 0.02 m | Radius of the arrival circle, at least 0.001 m. |
| `setLateralGain(k)` | 2.0 per second | Correction speed in m/s per meter of lateral error. |

## Speed modes

The constructor takes the mode as its second argument:

```cpp
SmoothPath path(1.5f, SpeedMode::Ratio);
```

Only the speed along the path depends on the mode. The path geometry, the lateral correction and the tolerance
circle are the same in every mode.

### Mode A: ratio

`SpeedMode::Ratio` is the default. Its speed profile has three phases over the path length:

1. Accelerate from the min velocity to the max velocity on a smoothstep curve.
2. Cruise at the max velocity.
3. Decelerate on a smoothstep curve. The speed stays at or above the min velocity, so the robot reaches the
   tolerance circle at the min velocity.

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

Mode A does not slow down at corners. At 1.5 m/s on a 0.3 m arc, the lateral acceleration is 7.5 m/s².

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

`SmoothPath::moveTo()` runs the same profile without these two problems. Use `SmoothPath` to drive a robot.

To convert the heading to degrees:

```cpp
float headingDeg = profile.headingRad * 180.0f / PI;
```

## Development

The host test simulates a holonomic robot that follows every command exactly, at 10 ms steps. It covers straight
moves, legs, arcs, the semicircle, ratios, tolerances, pushes, odometry noise and new commands. It needs only g++:

```bash
g++ -std=gnu++11 -O2 -Wall -Wextra -Isrc extras/host_test/test_smoothpath.cpp src/*.cpp -o /tmp/sp_test
/tmp/sp_test
```

To build every example for the Teensy 4.1:

```bash
for ex in examples/*/; do pio ci "$ex" --lib . --board teensy41; done
```

## Files

| File | Content |
|---|---|
| `src/SmoothPath.h`, `src/SmoothPath.cpp` | `SmoothPath` follower |
| `src/SmoothPathPlanning.h`, `src/SmoothPathPlanning.cpp` | Low-level functions |
| `examples/SimpleFollow` | Quick start: a path and back to the start, repeated |
| `examples/StraightLine` | One straight move, then straight legs with one `moveTo()` each |
| `examples/CurvedPath` | Rounded corners and a semicircle from waypoints |
| `examples/RatioTuning` | Ratios, min velocity and max velocity for short moves |
| `examples/ToleranceDone` | Three targets with three tolerances |
| `examples/CommandControl` | Progress, a new command mid-run, `stop()`, a timeout and the lateral gain |
| `examples/RobotTemplate` | Real robot template: odometry input, robot-frame drive, odometry and command timeouts |
| `examples/BasicUsage` | Low-level functions: a corner arc, an invalid arc and one `trajectory()` value |
| `extras/host_test` | Host simulation test |
| `library.json` | PlatformIO library metadata |

## License

MIT. See [LICENSE](LICENSE).
