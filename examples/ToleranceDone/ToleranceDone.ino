// The tolerance is the radius of the arrival circle around the last waypoint. done becomes true only inside it.
#include <Arduino.h>
#include <SmoothPath.h>

using namespace smooth_path;

SmoothPath path(1.5f);

float odomX = 0.0f, odomY = 0.0f;  // demo robot, replace with your odometry and drive
void driveWorld(float vx, float vy) {
  odomX += vx * 0.01f;
  odomY += vy * 0.01f;
}

const Vec2 targets[] = {{2.0f, 0.0f}, {2.0f, 1.5f}, {0.0f, 0.0f}};
const float tolerances[] = {0.10f, 0.02f, 0.005f};  // [m] coarse, default, fine
int current = 0;

void startNext() {
  path.setTolerance(tolerances[current]);
  path.moveTo(targets[current]);
}

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000) {
  }
  startNext();
}

void loop() {
  static uint32_t last = 0;
  if (millis() - last < 10) return;
  last = millis();

  const Command c = path.update(odomX, odomY);
  driveWorld(c.vx, c.vy);
  if (!c.done) return;

  const float error = norm(sub(targets[current], makeVec(odomX, odomY)));
  Serial.printf("target %d done, tolerance %.3f m, error %.3f m\n", current, tolerances[current], error);
  if (++current < 3) {
    startNext();  // a new command right after done
  } else {
    path.stop();
  }
}
