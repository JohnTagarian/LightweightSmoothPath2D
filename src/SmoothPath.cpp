#include "SmoothPath.h"

#include <math.h>

namespace smooth_path {
namespace {

const float kPi = 3.14159265358979323846f;
const float kTiny = 1e-6f;
const float kSamePoint = 1e-4f;   // waypoints closer than this are merged [m]
const float kMinAngle = 1e-3f;    // corners straighter / sharper than this get no arc [rad]

float clampf(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }
float minf(float a, float b) { return a < b ? a : b; }
float smoothStep(float t) { return t * t * (3.0f - 2.0f * t); }

float wrapPi(float a) {
  while (a > kPi) a -= 2.0f * kPi;
  while (a <= -kPi) a += 2.0f * kPi;
  return a;
}

float cross(Vec2 a, Vec2 b) { return a.x * b.y - a.y * b.x; }

}  // namespace

SmoothPath::SmoothPath(float maxVelocity, SpeedMode mode)
    : mode_(mode),
      state_(State::Idle),
      maxVelocity_(maxVelocity > 0.0f ? maxVelocity : 0.0f),
      minVelocity_(0.2f),
      ratios_{0.2f, 0.6f, 0.2f},
      cornerRadius_(0.3f),
      tolerance_(0.02f),
      lateralGain_(2.0f),
      waypointCount_(0),
      segmentCount_(0),
      current_(0),
      length_(0.0f),
      s_(0.0f),
      end_{0.0f, 0.0f} {}

bool SmoothPath::moveTo(Vec2 target) { return follow(&target, 1); }

bool SmoothPath::follow(const Vec2* waypoints, size_t count) {
  if (waypoints == nullptr || count == 0 || count > SMOOTH_PATH_MAX_POINTS) {
    stop();
    return false;
  }
  for (size_t i = 0; i < count; ++i) waypoints_[i] = waypoints[i];
  waypointCount_ = count;
  segmentCount_ = 0;
  current_ = 0;
  length_ = 0.0f;
  s_ = 0.0f;
  state_ = State::Pending;  // the path is built at the next update(), from the robot position
  return true;
}

void SmoothPath::stop() {
  state_ = State::Idle;
  waypointCount_ = 0;
  segmentCount_ = 0;
  length_ = 0.0f;
  s_ = 0.0f;
}

bool SmoothPath::active() const { return state_ == State::Pending || state_ == State::Running; }
bool SmoothPath::done() const { return state_ == State::Done; }
float SmoothPath::pathLength() const { return length_; }

float SmoothPath::progress() const {
  if (state_ == State::Done) return 1.0f;
  return length_ > kTiny ? clampf(s_ / length_, 0.0f, 1.0f) : 0.0f;
}

void SmoothPath::setMaxVelocity(float v) { maxVelocity_ = v > 0.0f ? v : 0.0f; }
void SmoothPath::setMinVelocity(float v) { minVelocity_ = v > 0.0f ? v : 0.0f; }
void SmoothPath::setCornerRadius(float r) { cornerRadius_ = r > 0.0f ? r : 0.0f; }
void SmoothPath::setTolerance(float m) { tolerance_ = m > 0.001f ? m : 0.001f; }
void SmoothPath::setLateralGain(float k) { lateralGain_ = k > 0.0f ? k : 0.0f; }

bool SmoothPath::setRatios(float accel, float cruise, float decel) {
  const float sum = accel + cruise + decel;
  if (accel < 0.0f || cruise < 0.0f || decel < 0.0f || sum <= kTiny) return false;
  ratios_[0] = accel / sum;
  ratios_[1] = cruise / sum;
  ratios_[2] = decel / sum;
  return true;
}

// ---- path geometry (shared by every speed mode) ----

void SmoothPath::addLine(Vec2 from, Vec2 to) {
  const float len = norm(sub(to, from));
  if (len <= kTiny) return;
  Segment& seg = segments_[segmentCount_++];
  seg.arc = false;
  seg.a = from;
  seg.b = to;
  seg.radius = 0.0f;
  seg.angle0 = 0.0f;
  seg.sweep = 0.0f;
  seg.length = len;
  seg.startS = length_;
  length_ += len;
}

void SmoothPath::addArc(Vec2 center, float radius, Vec2 entry, float sweep) {
  Segment& seg = segments_[segmentCount_++];
  seg.arc = true;
  seg.a = center;
  seg.b = center;
  seg.radius = radius;
  seg.angle0 = atan2f(entry.y - center.y, entry.x - center.x);
  seg.sweep = sweep;
  seg.length = radius * fabsf(sweep);
  seg.startS = length_;
  length_ += seg.length;
}

void SmoothPath::build(Vec2 start) {
  Vec2 pts[SMOOTH_PATH_MAX_POINTS + 1];
  size_t m = 0;
  pts[m++] = start;
  for (size_t i = 0; i < waypointCount_; ++i) {
    if (norm(sub(waypoints_[i], pts[m - 1])) > kSamePoint) pts[m++] = waypoints_[i];
  }

  segmentCount_ = 0;
  length_ = 0.0f;
  end_ = pts[m - 1];
  if (m < 2) return;

  Vec2 cursor = pts[0];
  for (size_t i = 1; i + 1 < m; ++i) {
    const Vec2 prev = pts[i - 1];
    const Vec2 corner = pts[i];
    const Vec2 next = pts[i + 1];
    const float lenPrev = norm(sub(prev, corner));
    const float lenNext = norm(sub(next, corner));
    // interior angle at the corner: pi = straight on, 0 = full reversal
    const float theta = angleBetween(sub(prev, corner), sub(next, corner), false);

    bool arcAdded = false;
    if (cornerRadius_ > 0.0f && theta > kMinAngle && theta < kPi - kMinAngle) {
      // A segment shared by two corners gives each at most half of its length; the first and last segments
      // belong to one corner only. This keeps neighbouring arcs from overlapping.
      const float availPrev = (i - 1 == 0) ? lenPrev : 0.5f * lenPrev;
      const float availNext = (i + 1 == m - 1) ? lenNext : 0.5f * lenNext;
      const float halfTan = tanf(0.5f * theta);
      const float tangent = minf(cornerRadius_ / halfTan, minf(availPrev, availNext));
      const float radius = tangent * halfTan * 0.999f;  // margin for the validity check below
      if (radius > 1e-3f) {
        const TurnaroundPath turn = calculateTurnaroundPoint(prev, corner, next, radius);
        if (turn.valid) {
          const float direction = cross(sub(corner, prev), sub(next, corner)) >= 0.0f ? 1.0f : -1.0f;
          addLine(cursor, turn.entryPoint);
          addArc(turn.center, radius, turn.entryPoint, direction * (kPi - theta));
          cursor = turn.exitPoint;
          arcAdded = true;
        }
      }
    }
    if (!arcAdded) {
      addLine(cursor, corner);
      cursor = corner;
    }
  }
  addLine(cursor, pts[m - 1]);
}

SmoothPath::Projection SmoothPath::project(const Segment& seg, Vec2 p) const {
  Projection out;
  if (!seg.arc) {
    const Vec2 ab = sub(seg.b, seg.a);
    const float t = clampf(dot(sub(p, seg.a), ab) / (seg.length * seg.length), 0.0f, 1.0f);
    out.point = add(seg.a, mul(ab, t));
    out.tangent = mul(ab, 1.0f / seg.length);
    out.along = t * seg.length;
  } else {
    const float sign = seg.sweep >= 0.0f ? 1.0f : -1.0f;
    const float span = fabsf(seg.sweep);
    const float mid = seg.angle0 + 0.5f * seg.sweep;
    const float rel = wrapPi(atan2f(p.y - seg.a.y, p.x - seg.a.x) - mid) * sign;
    const float swept = clampf(rel + 0.5f * span, 0.0f, span);
    const float phi = seg.angle0 + sign * swept;
    out.point = add(seg.a, makeVec(seg.radius * cosf(phi), seg.radius * sinf(phi)));
    out.tangent = makeVec(-sign * sinf(phi), sign * cosf(phi));
    out.along = seg.radius * swept;
  }
  out.distance = norm(sub(p, out.point));
  return out;
}

// ---- speed along the path (the only part that depends on the mode) ----

float SmoothPath::profileSpeed(float s) const {
  const float L = length_;
  const float vMax = maxVelocity_;
  const float vMin = minf(minVelocity_, vMax);
  switch (mode_) {
    case SpeedMode::Ratio:
    default: {
      // Original trajectory() shape over the whole path, by distance travelled. The end of the deceleration
      // is held at vMin so the robot reaches the tolerance instead of creeping towards it.
      const float accelEnd = ratios_[0] * L;
      const float cruiseEnd = (ratios_[0] + ratios_[1]) * L;
      if (s <= accelEnd && accelEnd > kTiny) {
        return vMin + (vMax - vMin) * smoothStep(clampf(s / accelEnd, 0.0f, 1.0f));
      }
      if (s <= cruiseEnd) return vMax;
      const float decelLength = ratios_[2] * L;
      if (decelLength <= kTiny) return vMax;
      const float t = clampf((s - cruiseEnd) / decelLength, 0.0f, 1.0f);
      const float v = vMax * (1.0f - smoothStep(t));
      return v > vMin ? v : vMin;
    }
  }
}

// ---- follower (shared) ----

Command SmoothPath::update(Vec2 position) {
  Command cmd = {0.0f, 0.0f, 0.0f, state_ == State::Done};
  if (state_ == State::Idle || state_ == State::Done) return cmd;

  if (state_ == State::Pending) {
    build(position);
    current_ = 0;
    s_ = 0.0f;
    state_ = State::Running;
    if (segmentCount_ == 0 || length_ <= tolerance_) {
      state_ = State::Done;
      cmd.done = true;
      return cmd;
    }
  }

  // Track the segment: move forward when the robot is past the current one's end or closer to the next one.
  Projection proj = project(segments_[current_], position);
  while (current_ + 1 < segmentCount_) {
    const Projection next = project(segments_[current_ + 1], position);
    if (proj.along >= segments_[current_].length - kTiny || next.distance <= proj.distance) {
      ++current_;
      proj = next;
    } else {
      break;
    }
  }

  const Segment& seg = segments_[current_];
  s_ = seg.startS + proj.along;

  const bool last = current_ + 1 == segmentCount_;
  if (last && norm(sub(position, end_)) <= tolerance_) {
    state_ = State::Done;
    s_ = length_;
    cmd.done = true;
    return cmd;
  }

  Vec2 v;
  float speed = 0.0f;
  if (last && proj.along >= seg.length - kTiny && dot(sub(position, end_), proj.tangent) > 0.0f) {
    // Past the end but outside the tolerance circle: pull straight back to the last waypoint.
    const float gain = lateralGain_ > kTiny ? lateralGain_ : 2.0f;
    v = mul(sub(end_, position), gain);
  } else {
    speed = profileSpeed(s_);
    v = add(mul(proj.tangent, speed), mul(sub(proj.point, position), lateralGain_));
  }
  const float vNorm = norm(v);
  if (vNorm > maxVelocity_ && vNorm > kTiny) v = mul(v, maxVelocity_ / vNorm);

  cmd.vx = v.x;
  cmd.vy = v.y;
  cmd.speed = speed;
  return cmd;
}

}  // namespace smooth_path
