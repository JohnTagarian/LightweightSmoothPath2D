// Mode A speed profile: the ratios split each path into accelerate, cruise and decelerate by distance.
#include <Arduino.h>
#include <SmoothPath.h>

using namespace smooth_path;

SmoothPath path(2.0f);

float odomX = 0.0f, odomY = 0.0f;  // demo robot, replace with your odometry and drive
void driveWorld(float vx, float vy) {
  odomX += vx * 0.01f;
  odomY += vy * 0.01f;
}

// Short moves accelerate harder with the same ratios, so they get a lower max velocity here.
void moveWithSpeedForDistance(Vec2 target) {
  const float distance = norm(sub(target, makeVec(odomX, odomY)));
  path.setMaxVelocity(distance < 1.5f ? 1.0f : 2.0f);
  path.moveTo(target);
}

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000) {
  }
  // 30 % of the path to accelerate, 40 % at max velocity, 30 % to decelerate.
  // The values are divided by their sum, so setRatios(3, 4, 3) gives the same profile.
  if (!path.setRatios(0.3f, 0.4f, 0.3f)) Serial.println("invalid ratios, previous ratios kept");
  path.setMinVelocity(0.15f);  // start speed and arrival speed [m/s]
  moveWithSpeedForDistance({4.0f, 0.0f});
}

void loop() {
  static uint32_t last = 0;
  static uint32_t started = millis();
  if (millis() - last < 10) return;
  last = millis();

  const Command c = path.update(odomX, odomY);
  driveWorld(c.vx, c.vy);

  static uint8_t n = 0;
  if (path.active() && ++n % 10 == 0) {
    Serial.printf("progress=%3.0f%% speed=%.2f\n", path.progress() * 100.0f, c.speed);
  }
  if (c.done) {
    Serial.printf("done in %.2f s\n", (millis() - started) / 1000.0f);
    path.stop();
  }
}
