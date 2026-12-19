// Straight paths with no arcs.
// A straight path is one moveTo(): one trajectory from the robot position to the target.
// Several straight legs are one moveTo() per leg, each started after the previous one is done.
#include <Arduino.h>
#include <SmoothPath.h>

using namespace smooth_path;

SmoothPath path(1.5f);  // max velocity [m/s]

// Demo robot: replace with your odometry [m] and your world-frame holonomic drive [m/s].
float odomX = 0.0f, odomY = 0.0f;
void driveWorld(float vx, float vy) {
  odomX += vx * 0.01f;
  odomY += vy * 0.01f;
}

// Leg 0 is a single straight move. Legs 1 to 3 go around a 2 m square back to the start.
const Vec2 legs[] = {{2.0f, 0.0f}, {2.0f, 2.0f}, {0.0f, 2.0f}, {0.0f, 0.0f}};
const int legCount = sizeof(legs) / sizeof(legs[0]);
int leg = 0;

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000) {
  }
  path.moveTo(legs[leg]);
}

void loop() {
  static uint32_t last = 0;
  if (millis() - last < 10) return;  // 100 Hz
  last = millis();

  const Command c = path.update(odomX, odomY);
  driveWorld(c.vx, c.vy);
  if (!c.done) return;

  Serial.printf("leg %d done at x=%.3f y=%.3f\n", leg, odomX, odomY);
  if (++leg < legCount) {
    path.moveTo(legs[leg]);  // next straight leg, from where the robot stopped
  } else {
    path.stop();
  }
}
