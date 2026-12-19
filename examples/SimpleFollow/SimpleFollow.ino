// SmoothPath (Mode A) on a holonomic base: one object, one call per control cycle.
#include <Arduino.h>
#include <SmoothPath.h>

using namespace smooth_path;

SmoothPath path(1.5f);  // max velocity [m/s]; the rest has defaults

// Replace with your odometry (world frame, meters) and your holonomic drive (world-frame velocity).
float odomX = 0.0f, odomY = 0.0f;
void driveWorld(float vx, float vy) {
  odomX += vx * 0.01f;  // demo only: integrate the command as if the robot followed it exactly
  odomY += vy * 0.01f;
}

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000) {
  }
  path.follow({{3.0f, 0.0f}, {3.0f, 3.0f}, {0.0f, 3.0f}});
}

void loop() {
  static uint32_t last = 0;
  if (millis() - last < 10) return;  // 100 Hz control loop
  last = millis();

  Command c = path.update(odomX, odomY);
  driveWorld(c.vx, c.vy);

  static uint8_t n = 0;
  if (++n % 50 == 0 || c.done) {
    Serial.printf("x=%.2f y=%.2f vx=%.2f vy=%.2f progress=%.0f%% %s\n", odomX, odomY, c.vx, c.vy,
                  path.progress() * 100.0f, c.done ? "DONE" : "");
  }
  if (c.done) {
    // Alternate between the path and the start, one new command per arrival.
    static bool atStart = false;
    if (atStart) {
      path.follow({{3.0f, 0.0f}, {3.0f, 3.0f}, {0.0f, 3.0f}});
    } else {
      path.moveTo({0.0f, 0.0f});
    }
    atStart = !atStart;
  }
}
