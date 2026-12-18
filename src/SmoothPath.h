#ifndef SMOOTH_PATH_H
#define SMOOTH_PATH_H

// SmoothPath: one object, a few calls.
//
//   SmoothPath sp(2.0f);                    // max velocity [m/s]; every other setting has a default
//   sp.moveTo({4, 0});                      // or sp.follow({{4, 0}, {4, 3}, {0, 3}});
//   loop:  Command c = sp.update(x, y);     // robot position (world frame), every control cycle
//          drive(c.vx, c.vy);               // world-frame velocity for a holonomic base
//          if (c.done) ...
//
// The path starts at the position given to the first update() after moveTo() / follow(), runs straight between
// waypoints and turns on a circular arc at every corner (radius shrunk automatically when the segments are short).
// A command is done only inside the tolerance circle of the last waypoint. A robot that overshoots is pulled back.
// Only the speed along the path depends on the mode:
//   SpeedMode::Ratio (Mode A): accelerate / cruise / decelerate over fixed fractions of the path length
//                              (the original trajectory() profile, applied to the whole path).
// No dynamic memory. Heading (yaw) is not controlled here.

#include <stddef.h>
#include <stdint.h>

#include "SmoothPathPlanning.h"

#ifndef SMOOTH_PATH_MAX_POINTS
#define SMOOTH_PATH_MAX_POINTS 16  // waypoints per follow(); override with -DSMOOTH_PATH_MAX_POINTS=n
#endif

namespace smooth_path {

enum class SpeedMode : uint8_t {
  Ratio,  // Mode A
  // Physical (Mode B: limits from max velocity / acceleration) is planned.
};

struct Command {
  float vx;     // world frame [m/s]
  float vy;     // world frame [m/s]
  float speed;  // profile speed along the path [m/s]
  bool done;    // true once the final waypoint is reached (vx = vy = 0)
};

class SmoothPath {
 public:
  explicit SmoothPath(float maxVelocity, SpeedMode mode = SpeedMode::Ratio);

  // New command; the previous one is dropped. Returns false (and stays idle) for an empty or too long list.
  bool moveTo(Vec2 target);
  bool follow(const Vec2* waypoints, size_t count);
  template <size_t N>
  bool follow(const Vec2 (&waypoints)[N]) {
    return follow(waypoints, N);
  }

  // Call every control cycle with the robot position (same frame as the waypoints).
  Command update(Vec2 position);
  Command update(float x, float y) { return update(makeVec(x, y)); }

  void stop();                 // drop the command; update() returns zero velocity, done = false
  bool active() const;         // a command is running
  bool done() const;           // the last command finished
  float progress() const;      // 0..1 along the path
  float pathLength() const;    // [m], 0 before the first update() of a command

  // Final requested waypoint while pending, running or done. Idle leaves goal unchanged.
  bool getGoal(Vec2& goal) const {
    if (!waypointCount_ || (!active() && !done())) return false;
    goal = waypoints_[waypointCount_ - 1];
    return true;
  }
  float tolerance() const { return tolerance_; }  // arrival radius [m]

  // Optional tuning. Defaults: ratios 0.2 / 0.6 / 0.2, min velocity 0.2 m/s, corner radius 0.3 m,
  // tolerance 0.02 m, lateral gain 2.0 1/s.
  void setMaxVelocity(float v);
  bool setRatios(float accel, float cruise, float decel);  // normalised to sum 1; false if invalid
  void setMinVelocity(float v);                            // start and end speed of the Ratio profile
  void setCornerRadius(float r);                           // 0 = sharp corners
  void setTolerance(float meters);                         // radius of the arrival circle, min 0.001 m
  void setLateralGain(float k);                            // pull back onto the path [1/s]

 private:
  struct Segment {
    bool arc;
    Vec2 a;           // line start | arc center
    Vec2 b;           // line end
    float radius;     // arc
    float angle0;     // arc start angle [rad]
    float sweep;      // arc signed sweep [rad] (+ = counter-clockwise)
    float length;
    float startS;     // path length before this segment
  };
  struct Projection {
    Vec2 point;
    Vec2 tangent;
    float along;      // distance along the segment
    float distance;   // from the robot
  };

  enum class State : uint8_t { Idle, Pending, Running, Done };

  void build(Vec2 start);
  void addLine(Vec2 from, Vec2 to);
  void addArc(Vec2 center, float radius, Vec2 entry, float sweep);
  Projection project(const Segment& seg, Vec2 p) const;
  float profileSpeed(float s) const;

  SpeedMode mode_;
  State state_;
  float maxVelocity_;
  float minVelocity_;
  float ratios_[3];
  float cornerRadius_;
  float tolerance_;
  float lateralGain_;

  Vec2 waypoints_[SMOOTH_PATH_MAX_POINTS];
  size_t waypointCount_;
  Segment segments_[2 * SMOOTH_PATH_MAX_POINTS + 1];
  size_t segmentCount_;
  size_t current_;
  float length_;
  float s_;
  Vec2 end_;  // final waypoint of the built path
};

}  // namespace smooth_path

#endif
