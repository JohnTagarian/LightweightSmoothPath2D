#ifndef SIM_ARDUINO_H
#define SIM_ARDUINO_H
#include <stdint.h>
#include <stdio.h>
#include <math.h>
#include "SmoothPath.h"

#define PI 3.14159265358979323846
static uint32_t simMs = 0;
static bool simFinished = false;
uint32_t millis() { return simMs; }
uint32_t micros() { return simMs * 1000; }
void simFinish() { simFinished = true; }

struct SimSerial {
  void begin(unsigned long) {}
  operator bool() const { return true; }
  template<typename... Args> int printf(const char* format, Args... args) {
    return ::printf(format, args...);
  }
  void print(const char* value) { ::printf("%s", value); }
  void print(char value) { ::printf("%c", value); }
  void print(double value, int digits = 2) { ::printf("%.*f", digits, value); }
  void print(float value, int digits = 2) { print((double)value, digits); }
  template<typename T> void print(T value) { ::printf("%lld", (long long)value); }
  template<typename... Args> void println(Args... args) {
    if (sizeof...(args)) print(args...);
    ::printf("\n");
  }
  void print() {}
} Serial;

// Record separator keeps trace rows separate even after Serial.print without newline.
void simTrace(float x, float y, float vx, float vy, float yaw = NAN,
              float progress = NAN, int done = -1, const smooth_path::SmoothPath* path = nullptr) {
  smooth_path::Vec2 goal = {NAN, NAN};
  const float tolerance = path && path->getGoal(goal) ? path->tolerance() : NAN;
  ::printf("\036%u %.9g %.9g %.9g %.9g %.9g %.9g %d %.9g %.9g %.9g\n",
           millis(), x, y, vx, vy, yaw, progress, done, goal.x, goal.y, tolerance);
}

#ifdef SIM_SHORT
using namespace smooth_path;
float odomX = 0, odomY = 0;
static float simVx, simVy;
void driveWorld(float vx, float vy) { simVx = vx; simVy = vy; }
#endif
#endif
