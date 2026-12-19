// Low-level functions: one corner arc and one speed value. SmoothPath uses them internally.
#include <Arduino.h>
#include <SmoothPathPlanning.h>

using namespace smooth_path;

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000) {
  }

  // Arc of radius 1 m at the corner (4, 4) between the segments (0, 0)-(4, 4) and (4, 4)-(6, 0).
  const TurnaroundPath turn = calculateTurnaroundPoint({0.0f, 0.0f}, {4.0f, 4.0f}, {6.0f, 0.0f}, 1.0f);
  if (turn.valid) {
    Serial.printf("center (%.3f, %.3f)\n", turn.center.x, turn.center.y);
    Serial.printf("entry  (%.3f, %.3f)\n", turn.entryPoint.x, turn.entryPoint.y);
    Serial.printf("exit   (%.3f, %.3f)\n", turn.exitPoint.x, turn.exitPoint.y);
  }

  // A radius that does not fit on the segments gives valid = false.
  const TurnaroundPath tooBig = calculateTurnaroundPoint({0.0f, 0.0f}, {1.0f, 0.0f}, {1.0f, 1.0f}, 5.0f);
  Serial.printf("radius 5 m on 1 m segments: valid=%d\n", tooBig.valid);

  // Speed and heading for one straight move from (5, 5) to (15, 15), with the robot at (8, 8).
  const VelocityConfig config = defaultVelocityConfig(2.0f);  // ratios 0.2, 0.6, 0.2, min velocity 0.2 m/s
  const VelocityProfile profile = trajectory({8.0f, 8.0f}, {5.0f, 5.0f}, {15.0f, 15.0f}, config);
  Serial.printf("speed %.2f m/s, heading %.1f deg\n", profile.velocity, profile.headingRad * 180.0f / PI);
}

void loop() {
}
