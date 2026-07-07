#include <Arduino.h>
#include <SmoothPathPlanning.h>

using namespace smooth_path;

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000) {
  }

  Vec2 start = {0.0f, 0.0f};
  Vec2 corner = {4.0f, 4.0f};
  Vec2 end = {6.0f, 0.0f};

  TurnaroundPath path = calculateTurnaroundPoint(start, corner, end, 1.0f);
  if (path.valid) {
    Serial.print("Center x: ");
    Serial.println(path.center.x, 3);
    Serial.print("Center y: ");
    Serial.println(path.center.y, 3);
  }

  VelocityConfig config = defaultVelocityConfig(2.0f);
  VelocityProfile profile = trajectory({0.0f, 0.0f}, {5.0f, 5.0f}, {15.0f, 15.0f}, config);

  Serial.print("Velocity: ");
  Serial.println(profile.velocity, 2);
}

void loop() {
}
