#include "SmoothPathPlanning.h"

#include <math.h>

namespace smooth_path {
namespace {

const float kEpsilon = 1e-6f;
const float kPi = 3.14159265358979323846f;

float clampFloat(float value, float low, float high) {
  if (value < low) {
    return low;
  }
  if (value > high) {
    return high;
  }
  return value;
}

float smoothStep(float value) {
  return value * value * (3.0f - 2.0f * value);
}

}  // namespace

Vec2 makeVec(float x, float y) {
  Vec2 v = {x, y};
  return v;
}

float dot(Vec2 a, Vec2 b) {
  return a.x * b.x + a.y * b.y;
}

float norm(Vec2 a) {
  return sqrtf(a.x * a.x + a.y * a.y);
}

Vec2 add(Vec2 a, Vec2 b) {
  return makeVec(a.x + b.x, a.y + b.y);
}

Vec2 sub(Vec2 a, Vec2 b) {
  return makeVec(a.x - b.x, a.y - b.y);
}

Vec2 mul(Vec2 a, float scalar) {
  return makeVec(a.x * scalar, a.y * scalar);
}

Vec2 normalize(Vec2 a) {
  const float length = norm(a);
  if (length <= kEpsilon) {
    return makeVec(0.0f, 0.0f);
  }
  return makeVec(a.x / length, a.y / length);
}

float angleBetween(Vec2 a, Vec2 b, bool degrees) {
  const float length = norm(a) * norm(b);
  if (length <= kEpsilon) {
    return 0.0f;
  }

  const float cosine = clampFloat(dot(a, b) / length, -1.0f, 1.0f);
  const float angle = acosf(cosine);
  return degrees ? angle * 180.0f / kPi : angle;
}

TurnaroundPath calculateTurnaroundPoint(Vec2 start, Vec2 corner, Vec2 end, float radius) {
  TurnaroundPath path = {
      makeVec(0.0f, 0.0f),
      corner,
      corner,
      radius,
      false,
  };

  if (radius <= 0.0f) {
    return path;
  }

  const Vec2 toStart = sub(start, corner);
  const Vec2 toEnd = sub(end, corner);
  const float startLength = norm(toStart);
  const float endLength = norm(toEnd);
  if (startLength <= kEpsilon || endLength <= kEpsilon) {
    return path;
  }

  const Vec2 d1 = normalize(toStart);
  const Vec2 d2 = normalize(toEnd);
  const float turnAngle = angleBetween(d1, d2, false);
  if (turnAngle <= kEpsilon || fabsf(kPi - turnAngle) <= kEpsilon) {
    return path;
  }

  const float tangentDistance = radius / tanf(turnAngle * 0.5f);
  if (tangentDistance > startLength || tangentDistance > endLength) {
    return path;
  }

  const Vec2 bisector = normalize(add(d1, d2));
  const float centerDistance = radius / sinf(turnAngle * 0.5f);

  path.center = add(corner, mul(bisector, centerDistance));
  path.entryPoint = add(corner, mul(d1, tangentDistance));
  path.exitPoint = add(corner, mul(d2, tangentDistance));
  path.valid = true;
  return path;
}

bool isInAngle(Vec2 point, Vec2 center, Vec2 firstBound, Vec2 secondBound) {
  const Vec2 selfVector = sub(point, center);
  const Vec2 bound1 = sub(firstBound, center);
  const Vec2 bound2 = sub(secondBound, center);
  const float maxAngle = angleBetween(bound1, bound2, true);

  const float angle1 = angleBetween(selfVector, bound1, true);
  const float angle2 = angleBetween(selfVector, bound2, true);

  return angle1 <= maxAngle && angle2 <= maxAngle;
}

VelocityConfig defaultVelocityConfig(float maxVelocity) {
  VelocityConfig config = {
      0.2f,
      0.6f,
      0.2f,
      maxVelocity,
      0.2f,
  };
  return config;
}

VelocityProfile trajectory(Vec2 position, Vec2 start, Vec2 target, const VelocityConfig& config) {
  VelocityProfile profile = {0.0f, 0.0f};

  const float totalDistance = norm(sub(target, start));
  if (totalDistance <= kEpsilon || config.maxVelocity <= 0.0f) {
    return profile;
  }

  const Vec2 toTarget = sub(target, position);
  const float remainingDistance = clampFloat(norm(toTarget), 0.0f, totalDistance);
  const float traveledDistance = totalDistance - remainingDistance;
  const float accelDistance = config.accelRatio * totalDistance;
  const float cruiseEndDistance = (config.accelRatio + config.cruiseRatio) * totalDistance;

  profile.headingRad = atan2f(toTarget.y, toTarget.x);

  if (traveledDistance <= accelDistance && accelDistance > kEpsilon) {
    const float t = clampFloat(traveledDistance / accelDistance, 0.0f, 1.0f);
    profile.velocity = config.minVelocity + (config.maxVelocity - config.minVelocity) * smoothStep(t);
  } else if (traveledDistance <= cruiseEndDistance) {
    profile.velocity = config.maxVelocity;
  } else if (config.decelRatio > kEpsilon) {
    const float decelDistance = config.decelRatio * totalDistance;
    const float t = clampFloat((traveledDistance - cruiseEndDistance) / decelDistance, 0.0f, 1.0f);
    profile.velocity = config.maxVelocity * (1.0f - smoothStep(t));
  }

  return profile;
}

VelocityProfile trajectory(const float position[2],
                           const float start[2],
                           const float target[2],
                           const float ratios[3],
                           float maxVelocity) {
  VelocityConfig config = {
      ratios[0],
      ratios[1],
      ratios[2],
      maxVelocity,
      0.2f,
  };
  return trajectory(makeVec(position[0], position[1]),
                    makeVec(start[0], start[1]),
                    makeVec(target[0], target[1]),
                    config);
}

}  // namespace smooth_path
