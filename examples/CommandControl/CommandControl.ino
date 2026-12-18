// Command control: progress, a new command mid-run, stop(), a timeout and the lateral gain.
#include <Arduino.h>
#include <SmoothPath.h>

using namespace smooth_path;

SmoothPath path(1.5f);

float odomX = 0.0f, odomY = 0.0f;  // demo robot, replace with your odometry and drive
void driveWorld(float vx, float vy) {
  odomX += vx * 0.01f;
  odomY += vy * 0.01f;
}

enum Step { GoFar, Redirect, StopHalfway, Blocked, Finished };
Step step = GoFar;
uint32_t commandStart = 0;

void start(Vec2 target, const char* name) {
  path.moveTo(target);
  commandStart = millis();
  Serial.printf("%s: to (%.1f, %.1f)\n", name, target.x, target.y);
}

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000) {
  }
  path.setLateralGain(3.0f);  // stronger pull back onto the path [m/s per m of lateral error]
  start({4.0f, 0.0f}, "go far");
}

void loop() {
  static uint32_t last = 0;
  if (millis() - last < 10) return;
  last = millis();

  const Command c = path.update(odomX, odomY);
  if (step != Blocked) driveWorld(c.vx, c.vy);  // in step Blocked the demo robot does not move

  switch (step) {
    case GoFar:
      // pathLength() is known after the first update() of a command.
      if (path.progress() >= 0.5f) {
        Serial.printf("  half of %.2f m done at speed %.2f m/s, new target\n", path.pathLength(), c.speed);
        start({2.0f, 2.0f}, "redirect");  // replaces the running command; the new path starts here
        step = Redirect;
      }
      break;
    case Redirect:
      if (c.done) {
        Serial.printf("  done at x=%.2f y=%.2f\n", odomX, odomY);
        start({0.0f, 2.0f}, "stop halfway");
        step = StopHalfway;
      }
      break;
    case StopHalfway:
      if (path.progress() >= 0.5f) {
        path.stop();  // update() now returns zero velocity, active() and done() are false
        Serial.printf("  stopped at x=%.2f y=%.2f, active=%d done=%d\n", odomX, odomY, path.active(), path.done());
        start({0.0f, 0.0f}, "blocked robot");
        step = Blocked;
      }
      break;
    case Blocked:
      // A robot that cannot move never becomes done. A timeout ends the command.
      if (!c.done && millis() - commandStart > 2000) {
        path.stop();
        Serial.println("  timeout after 2 s, command stopped");
        step = Finished;
      }
      break;
    case Finished:
      break;
  }
}
