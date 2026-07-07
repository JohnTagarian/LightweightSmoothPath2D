#ifndef SMOOTH_PATH_PLANNING_H
#define SMOOTH_PATH_PLANNING_H

#include <stddef.h>

namespace smooth_path {

struct Vec2 {
  float x;
  float y;
};

struct VelocityProfile {
  float velocity;
  float headingRad;
};

struct VelocityConfig {
  float accelRatio;
  float cruiseRatio;
  float decelRatio;
  float maxVelocity;
  float minVelocity;
};

struct TurnaroundPath {
  Vec2 center;
  Vec2 entryPoint;
  Vec2 exitPoint;
  float radius;
  bool valid;
};

Vec2 makeVec(float x, float y);
float dot(Vec2 a, Vec2 b);
float norm(Vec2 a);
Vec2 add(Vec2 a, Vec2 b);
Vec2 sub(Vec2 a, Vec2 b);
Vec2 mul(Vec2 a, float scalar);
Vec2 normalize(Vec2 a);
float angleBetween(Vec2 a, Vec2 b, bool degrees = false);

TurnaroundPath calculateTurnaroundPoint(Vec2 start, Vec2 corner, Vec2 end, float radius);
bool isInAngle(Vec2 point, Vec2 center, Vec2 firstBound, Vec2 secondBound);

VelocityConfig defaultVelocityConfig(float maxVelocity);
VelocityProfile trajectory(Vec2 position, Vec2 start, Vec2 target, const VelocityConfig& config);
VelocityProfile trajectory(const float position[2],
                           const float start[2],
                           const float target[2],
                           const float ratios[3],
                           float maxVelocity);

}  // namespace smooth_path

#endif
