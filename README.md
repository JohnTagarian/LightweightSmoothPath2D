# SmoothPathPlanning

Lightweight 2D smooth path planning and velocity profiling helpers for Arduino and PlatformIO projects.

This library is useful when a robot needs to:

- Create a smooth circular turn around a waypoint.
- Calculate entry, exit, and center points for a turn radius.
- Generate a simple acceleration, cruise, and deceleration velocity profile.
- Keep path-planning math separate from the main Arduino sketch.

## Installation

### PlatformIO project

Copy this repository into your project `lib` directory:

```text
your-project/
  lib/
    SmoothPathPlanning/
      src/
      library.json
```

Then include the library:

```cpp
#include <SmoothPathPlanning.h>
```

### Git dependency

After this repository is pushed to GitHub, add it to `platformio.ini`:

```ini
lib_deps =
  https://github.com/YOUR_USERNAME/SmoothPathPlanning.git
```

Replace `YOUR_USERNAME` with your GitHub username.

## Quick Start

```cpp
#include <Arduino.h>
#include <SmoothPathPlanning.h>

using namespace smooth_path;

void setup() {
  Serial.begin(115200);

  Vec2 start = {0.0f, 0.0f};
  Vec2 corner = {4.0f, 4.0f};
  Vec2 end = {6.0f, 0.0f};

  TurnaroundPath path = calculateTurnaroundPoint(start, corner, end, 1.0f);
  if (path.valid) {
    Serial.println(path.center.x);
    Serial.println(path.center.y);
  }

  VelocityConfig config = defaultVelocityConfig(2.0f);
  VelocityProfile profile = trajectory({0.0f, 0.0f}, start, end, config);

  Serial.println(profile.velocity);
  Serial.println(profile.headingRad);
}

void loop() {
}
```

## API

### Vec2

```cpp
struct Vec2 {
  float x;
  float y;
};
```

Represents a 2D point or vector.

### calculateTurnaroundPoint

```cpp
TurnaroundPath calculateTurnaroundPoint(Vec2 start, Vec2 corner, Vec2 end, float radius);
```

Calculates a circular smoothing turn around `corner`.

Returns:

- `center`: circle center of the turn.
- `entryPoint`: tangent point on the incoming segment.
- `exitPoint`: tangent point on the outgoing segment.
- `radius`: requested radius.
- `valid`: `false` when the radius or points cannot create a valid turn.

Example:

```cpp
TurnaroundPath path = calculateTurnaroundPoint({0, 0}, {4, 4}, {6, 0}, 1.0f);
```

### trajectory

```cpp
VelocityProfile trajectory(Vec2 position, Vec2 start, Vec2 target, const VelocityConfig& config);
```

Calculates the velocity command and heading from the current `position` toward `target`.

`VelocityConfig` uses three ratios:

- `accelRatio`: part of the path used to accelerate.
- `cruiseRatio`: part of the path used at max velocity.
- `decelRatio`: part of the path used to decelerate.

The default profile is `0.2`, `0.6`, `0.2`.

```cpp
VelocityConfig config = defaultVelocityConfig(2.0f);
VelocityProfile profile = trajectory(robotPosition, startPoint, targetPoint, config);
```

The heading is returned in radians. Convert to degrees with:

```cpp
float headingDeg = profile.headingRad * 180.0f / PI;
```

## Project Structure

```text
src/SmoothPathPlanning.h          Public library API
src/SmoothPathPlanning.cpp        Library implementation
examples/BasicUsage/BasicUsage.ino Arduino example
library.json                      PlatformIO library metadata
```

## Notes

- The library does not allocate memory dynamically.
- Core math functions do not print to `Serial`.
- `TurnaroundPath.valid` should be checked before using the result.
- The library is wrapped in the `smooth_path` namespace.

## License

MIT. See [LICENSE](LICENSE).
