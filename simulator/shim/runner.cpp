#ifdef SIM_SHORT
// A user-defined non-template loop() wins overload resolution.
template<typename = void> void loop() {
  const auto cmd = path.update(odomX, odomY);
  driveWorld(cmd.vx, cmd.vy);
  if (cmd.done) simFinish();
}
#endif

int main() {
  setup();
#ifdef SIM_SHORT
  simTrace(odomX, odomY, 0, 0, NAN, path.progress(), path.done(), &path);
#else
  if (!simFinished) loop(); // let sketches initialize static timers at t=0
#endif
  for (simMs = 10; simMs <= SIM_DURATION && !simFinished; simMs += 10) {
#ifdef SIM_SHORT
    driveWorld(0, 0);
#endif
    loop();
#ifdef SIM_SHORT
    odomX += simVx * 0.01f;
    odomY += simVy * 0.01f;
    simTrace(odomX, odomY, simVx, simVy, NAN, path.progress(), path.done(), &path);
#endif
  }
  return 0;
}
