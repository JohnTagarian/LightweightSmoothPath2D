// Curved paths. Path 1 rounds every corner with an arc. Path 2 is a semicircle made of waypoints.
#include <Arduino.h>
#include <SmoothPath.h>

using namespace smooth_path;

SmoothPath path(1.5f);

float odomX = 0.0f, odomY = 0.0f;  // demo robot, replace with your odometry and drive
void driveWorld(float vx, float vy) {
  odomX += vx * 0.01f;
  odomY += vy * 0.01f;
}

// Path 2: semicircle of radius 1 m around (0, 1), from (0, 0) to (0, 2) through x > 0.
Vec2 semicircle[9];
void makeSemicircle() {
  for (int k = 0; k < 9; ++k) {
    const float a = -PI / 2.0f + PI * (k + 1) / 9.0f;
    semicircle[k] = makeVec(cosf(a), 1.0f + sinf(a));
  }
}

int stage = 0;

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000) {
  }
  makeSemicircle();

  // Path 1: an L turn with a 0.5 m corner arc. The radius shrinks if a leg is too short.
  path.setCornerRadius(0.5f);
  path.follow({{3.0f, 0.0f}, {3.0f, 2.0f}});
}

void loop() {
  static uint32_t last = 0;
  if (millis() - last < 10) return;
  last = millis();

  const Command c = path.update(odomX, odomY);
  driveWorld(c.vx, c.vy);
  if (!c.done) return;

  if (stage == 0) {
    Serial.printf("L turn done at x=%.2f y=%.2f, back to the start\n", odomX, odomY);
    path.moveTo({0.0f, 0.0f});
  } else if (stage == 1) {
    Serial.println("at the start, semicircle next");
    path.follow(semicircle, 9);
  } else if (stage == 2) {
    Serial.printf("semicircle done at x=%.2f y=%.2f\n", odomX, odomY);
    path.stop();
  }
  ++stage;
}
