// Host simulation of SmoothPath on a holonomic robot that follows the command exactly (10 ms steps).
// Build and run from the repository root:
//   g++ -std=gnu++11 -O2 -Wall -Wextra -Isrc extras/host_test/test_smoothpath.cpp src/*.cpp -o /tmp/sp_test && /tmp/sp_test
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <initializer_list>

#include "SmoothPath.h"

using namespace smooth_path;

static int failures = 0;
static void check(bool ok, const char* what) {
  if (!ok) {
    printf("    FAIL: %s\n", what);
    ++failures;
  }
}

struct Run {
  bool done;
  float time;        // s
  float finalError;  // m from the target when done
  float peakAccel;   // m/s^2
  float minMidSpeed; // m/s, between 10 % and 90 % progress
  float minWaypointGap[SMOOTH_PATH_MAX_POINTS];  // closest approach to each waypoint
  float speedNearWaypoint[SMOOTH_PATH_MAX_POINTS];  // lowest speed within 5 cm of each waypoint
  Vec2 end;
};

static Run drive(SmoothPath& sp, Vec2 p, Vec2 target, const Vec2* wps = nullptr, size_t nw = 0,
                 float noise = 0.0f, int pushStep = -1, Vec2 push = {0, 0}, float maxTime = 60.0f) {
  Run r = {};
  r.minMidSpeed = 1e9f;
  for (size_t i = 0; i < SMOOTH_PATH_MAX_POINTS; ++i) r.minWaypointGap[i] = r.speedNearWaypoint[i] = 1e9f;
  const float dt = 0.01f;
  Vec2 vPrev = {0, 0};
  int i = 0;
  for (; i * dt < maxTime; ++i) {
    const Vec2 meas = add(p, makeVec(noise * (rand() / (float)RAND_MAX - 0.5f), noise * (rand() / (float)RAND_MAX - 0.5f)));
    const Command c = sp.update(meas);
    if (c.done) {
      r.done = true;
      break;
    }
    const Vec2 v = {c.vx, c.vy};
    if (i > 0) r.peakAccel = fmaxf(r.peakAccel, norm(sub(v, vPrev)) / dt);
    if (sp.progress() > 0.1f && sp.progress() < 0.9f) r.minMidSpeed = fminf(r.minMidSpeed, norm(v));
    for (size_t k = 0; k < nw; ++k) {
      const float gap = norm(sub(p, wps[k]));
      r.minWaypointGap[k] = fminf(r.minWaypointGap[k], gap);
      if (gap < 0.05f) r.speedNearWaypoint[k] = fminf(r.speedNearWaypoint[k], norm(v));
    }
    vPrev = v;
    p = add(p, mul(v, dt));
    if (i == pushStep) p = add(p, push);
  }
  r.time = i * dt;
  r.finalError = norm(sub(p, target));
  r.end = p;
  return r;
}

static void report(const char* name, const SmoothPath& sp, const Run& r) {
  printf("%-44s L=%5.2f m  done=%s  t=%6.2f s  error=%.3f m  peak accel=%5.1f m/s^2\n", name, sp.pathLength(),
         r.done ? "yes" : "NO ", r.time, r.finalError, r.peakAccel);
}

int main() {
  {  // straight line, one command
    SmoothPath sp(2.0f);
    sp.moveTo({4, 0});
    Run r = drive(sp, {0, 0}, {4, 0});
    report("moveTo 4 m", sp, r);
    check(r.done && r.finalError <= 0.02f, "arrives within 2 cm");
    check(r.time < 5.0f, "no creeping at the end");
  }
  {
    SmoothPath sp(2.0f);
    sp.moveTo({10, 0});
    Run r = drive(sp, {0, 0}, {10, 0});
    report("moveTo 10 m", sp, r);
    check(r.done && r.time < 10.5f, "10 m arrives without creeping");
  }
  {  // ratios that do not sum to 1
    SmoothPath sp(2.0f);
    check(sp.setRatios(0.2f, 0.6f, 0.1f), "ratios accepted");
    check(!sp.setRatios(-1.0f, 1.0f, 1.0f), "negative ratio rejected");
    sp.moveTo({4, 0});
    Run r = drive(sp, {0, 0}, {4, 0});
    report("ratios 0.2, 0.6, 0.1", sp, r);
    check(r.done, "arrives");
  }
  {  // rounded corners, radius shrunk to fit
    SmoothPath sp(2.0f);
    sp.setCornerRadius(1.5f);
    const Vec2 w[] = {{2, 0}, {2, 2}, {0, 2}};
    sp.follow(w);
    Run r = drive(sp, {0, 0}, {0, 2});
    report("two corners, radius 1.5 on 2 m legs", sp, r);
    check(r.done, "arrives");
    check(r.minMidSpeed > 0.5f, "does not stop at corners");
  }
  {  // braced list, square loop
    SmoothPath sp(1.5f);
    sp.follow({{3, 0}, {3, 3}, {0, 3}, {0, 0.5f}});
    Run r = drive(sp, {0, 0}, {0, 0.5f});
    report("square loop, braced list", sp, r);
    check(r.done && r.finalError <= 0.02f, "arrives");
  }
  {  // semicircle from waypoints: radius error against the true circle
    SmoothPath sp(1.0f);
    Vec2 arc[9];
    for (int k = 0; k < 9; ++k) {
      const float a = -1.5707963f + 3.1415927f * (k + 1) / 9.0f;
      arc[k] = makeVec(cosf(a), 1.0f + sinf(a));
    }
    sp.follow(arc, 9);
    // radius error measured during the drive
    Vec2 p = {0, 0};
    float worst = 0;
    bool done = false;
    for (int i = 0; i < 6000 && !done; ++i) {
      const Command c = sp.update(p);
      done = c.done;
      worst = fmaxf(worst, fabsf(norm(sub(p, makeVec(0, 1))) - 1.0f));
      p = add(p, mul(makeVec(c.vx, c.vy), 0.01f));
    }
    printf("%-44s L=%5.2f m  done=%s  worst radius error=%.3f m\n", "semicircle from 9 waypoints", sp.pathLength(),
           done ? "yes" : "NO ", worst);
    check(done && worst < 0.05f, "follows the circle within 5 cm");
  }
  {  // straight legs: one moveTo() per leg, the next one after done
    SmoothPath sp(1.5f);
    const Vec2 legs[] = {{2, 0}, {2, 2}, {0, 2}};
    Vec2 p = {0, 0};
    int leg = 0, steps = 0;
    float worstGap = 0, worstLateral = 0;
    sp.moveTo(legs[0]);
    while (leg < 3 && steps < 20000) {
      const Command c = sp.update(p);
      ++steps;
      if (c.done) {
        worstGap = fmaxf(worstGap, norm(sub(p, legs[leg])));
        if (++leg < 3) sp.moveTo(legs[leg]);
        continue;
      }
      // the legs run along x = const or y = const: distance to the line of the current leg
      const Vec2 a = leg == 0 ? makeVec(0, 0) : legs[leg - 1];
      const Vec2 b = legs[leg];
      worstLateral = fmaxf(worstLateral, fabsf(a.x == b.x ? p.x - a.x : p.y - a.y));
      p = add(p, mul(makeVec(c.vx, c.vy), 0.01f));
    }
    printf("%-44s legs=%d  t=%6.2f s  worst waypoint error=%.3f m  worst off-line=%.3f m\n",
           "straight legs, moveTo() per leg", leg, steps * 0.01f, worstGap, worstLateral);
    check(leg == 3, "all legs done");
    check(worstGap <= 0.02f, "every leg ends inside the tolerance circle");
    check(worstLateral <= 0.02f, "stays on the straight line");
  }
  {  // sharp corners without stopping (corner radius 0)
    SmoothPath sp(1.5f);
    sp.setCornerRadius(0.0f);
    sp.follow({{2, 0}, {2, 2}});
    Run r = drive(sp, {0, 0}, {2, 2});
    report("corner radius 0 (sharp, no stop)", sp, r);
    check(r.done, "arrives");
  }
  {  // tolerance circle: a larger circle finishes earlier
    for (float tol : {0.005f, 0.02f, 0.10f}) {
      SmoothPath sp(2.0f);
      sp.setTolerance(tol);
      sp.moveTo({4, 0});
      Run r = drive(sp, {0, 0}, {4, 0});
      char name[64];
      snprintf(name, sizeof name, "tolerance %.3f m", tol);
      report(name, sp, r);
      check(r.done && r.finalError <= tol + 1e-4f, "done only inside the tolerance circle");
    }
  }
  {  // done only inside the circle: a robot pushed past the end is pulled back
    SmoothPath sp(2.0f);
    sp.moveTo({4, 0});
    Run r = drive(sp, {0, 0}, {4, 0}, nullptr, 0, 0.0f, 250, {0.3f, 0.15f});
    report("pushed 0.3 m forward, 0.15 m sideways at 2.5 s", sp, r);
    check(r.done && r.finalError <= 0.02f, "done inside the circle after the push");
  }
  {
    SmoothPath sp(2.0f);
    sp.moveTo({4, 0});
    Run r = drive(sp, {0, 0}, {4, 0}, nullptr, 0, 0.02f);
    report("odometry noise +-1 cm", sp, r);
    check(r.done && r.finalError < 0.04f, "arrives with noise");
  }
  {
    SmoothPath sp(2.0f);
    sp.moveTo({4, 0});
    Run r = drive(sp, {0, 0}, {4, 0}, nullptr, 0, 0.0f, 100, {0, 0.4f});
    report("pushed 0.4 m sideways at 1 s", sp, r);
    check(r.done && r.finalError <= 0.02f, "recovers");
  }
  {
    SmoothPath sp(2.0f);
    sp.moveTo({0.01f, 0});
    check(sp.update(0, 0).done, "target inside the tolerance circle is done at once");
    SmoothPath idle(2.0f);
    const Command c = idle.update(0, 0);
    check(!c.done && c.vx == 0 && c.vy == 0, "idle returns zero");
    Vec2 tooMany[SMOOTH_PATH_MAX_POINTS + 1] = {};
    check(!idle.follow(tooMany), "too many waypoints rejected");
  }
  {  // new command mid-run
    SmoothPath sp(2.0f);
    sp.moveTo({4, 0});
    Vec2 p = {0, 0};
    for (int i = 0; i < 100; ++i) {
      const Command c = sp.update(p);
      p = add(p, mul(makeVec(c.vx, c.vy), 0.01f));
    }
    sp.moveTo({p.x, 3});
    Run r = drive(sp, p, {p.x, 3});
    report("new command mid-run", sp, r);
    check(r.done && r.finalError <= 0.02f, "re-plans and arrives");
  }
  printf("\n%s (%d failed)\n", failures ? "SOME CHECKS FAILED" : "ALL CHECKS PASSED", failures);
  return failures != 0;
}
