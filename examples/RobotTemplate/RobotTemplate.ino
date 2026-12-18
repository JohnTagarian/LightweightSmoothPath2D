// Template for a real robot. Fill in the three functions marked ROBOT.
// - readOdometry(): the latest x, y [m] and yaw [rad] in the world frame, for example from the main computer.
// - driveRobot(): a velocity in the robot frame (x forward, y left) [m/s] for the holonomic drive.
// - SmoothPath works in the world frame, so the command is rotated by -yaw before it goes to the drive.
// The loop runs at a fixed 100 Hz and stops the robot when the odometry is older than 200 ms.
#include <Arduino.h>
#include <SmoothPath.h>

using namespace smooth_path;

SmoothPath path(1.0f);

const uint32_t kPeriodUs = 10000;        // 100 Hz control loop
const uint32_t kOdomTimeoutMs = 200;     // stop when no odometry arrives for this long
const uint32_t kCommandTimeoutMs = 15000;

struct Odometry {
  float x, y, yaw;
  uint32_t stampMs;  // millis() when it arrived
};

// ---- demo robot, replace the three ROBOT functions ----
float simX = 0.0f, simY = 0.0f, simYaw = 0.5f;  // the demo robot starts turned by 0.5 rad

// ROBOT: return true and fill odom when a new odometry message has arrived.
bool readOdometry(Odometry& odom) {
  simYaw += 0.002f;  // the demo robot turns slowly, the yaw controller is not part of SmoothPath
  odom = {simX, simY, simYaw, millis()};
  return true;
}

// ROBOT: send a robot-frame velocity to the drive.
void driveRobot(float vxRobot, float vyRobot) {
  // demo: rotate back to the world frame and move
  simX += (cosf(simYaw) * vxRobot - sinf(simYaw) * vyRobot) * 0.01f;
  simY += (sinf(simYaw) * vxRobot + cosf(simYaw) * vyRobot) * 0.01f;
}

// ROBOT: stop the motors.
void stopMotors() { driveRobot(0.0f, 0.0f); }
// ---- end of the demo robot ----

Odometry odom = {0.0f, 0.0f, 0.0f, 0};
bool haveOdom = false;
uint32_t commandStart = 0;

void startCommand() {
  path.follow({{2.0f, 0.0f}, {2.0f, 1.5f}, {0.0f, 1.5f}});
  commandStart = millis();
}

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000) {
  }
  startCommand();
}

void loop() {
  static uint32_t lastUs = micros();
  if (micros() - lastUs < kPeriodUs) return;
  lastUs += kPeriodUs;

  Odometry fresh;
  if (readOdometry(fresh)) {
    odom = fresh;
    haveOdom = true;
  }
  if (!haveOdom || millis() - odom.stampMs > kOdomTimeoutMs) {
    stopMotors();  // keep the command; it continues when the odometry comes back
    return;
  }

  const Command c = path.update(odom.x, odom.y);

  // world frame to robot frame: rotate by -yaw
  const float cy = cosf(odom.yaw), sy = sinf(odom.yaw);
  driveRobot(cy * c.vx + sy * c.vy, -sy * c.vx + cy * c.vy);

  if (path.active() && millis() - commandStart > kCommandTimeoutMs) {
    path.stop();
    stopMotors();
    Serial.println("command timeout");
  }
  if (c.done) {
    Serial.printf("done at x=%.3f y=%.3f yaw=%.2f\n", odom.x, odom.y, odom.yaw);
    path.stop();
  }
}
