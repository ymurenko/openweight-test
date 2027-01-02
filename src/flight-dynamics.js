import * as THREE from 'three';

// This is a gameplay model in world units, not a calibrated kilogram/metre
// aircraft model. Mass is one, so the force constants are also accelerations.
// The 36-unit/s cruise value is a tuning reference, never a velocity assignment.
export const FLIGHT_MASS = 1;
export const FLIGHT_INERTIA = 2;
export const FLIGHT_CRUISE_SPEED = 36;
export const FLIGHT_GRAVITY = 9.81;
export const FLIGHT_DRAG_COEFFICIENT = 0.0028;
export const FLIGHT_LINEAR_DRAG = 0.04;
export const FLIGHT_THRUST_ACCELERATION = 10;
export const FLIGHT_DIVE_THRUST_ACCELERATION = 14;
export const FLIGHT_STRAFE_ACCELERATION = 6;
export const FLIGHT_REVERSAL_BRAKE_ACCELERATION = 12;
export const FLIGHT_RECOVERY_BRAKE_ACCELERATION = 8;
export const FLIGHT_CLIMB_ACCELERATION = 16;
export const FLIGHT_DESCENT_ACCELERATION = 5;
export const FLIGHT_VERTICAL_DAMPING = 2.5;
export const FLIGHT_LIFT_COEFFICIENT = FLIGHT_GRAVITY / (FLIGHT_CRUISE_SPEED * FLIGHT_CRUISE_SPEED);
export const FLIGHT_DIVE_LIFT_FACTOR = 0.25;
export const FLIGHT_TURN_RATE = 1.25;
export const FLIGHT_MAX_BANK = 0.38;
export const FLIGHT_MAX_PITCH = 0.28;
export const FLIGHT_DIVE_PITCH = FLIGHT_MAX_PITCH + 0.08;
export const FLIGHT_TRAVEL_PITCH = 0.05;
export const FLIGHT_TRAVEL_BANK = 0.16;
export const FLIGHT_ATTITUDE_RESPONSE = 7;
export const FLIGHT_YAW_RESPONSE = 5;
export const FLIGHT_ANGULAR_DAMPING = 0.35;
export const FLIGHT_MAX_ANGULAR_RATE = 1.8;

const LOCAL_FORWARD = new THREE.Vector3(1, 0, 0);
const LOCAL_UP = new THREE.Vector3(0, 1, 0);
const LOCAL_RIGHT = new THREE.Vector3(0, 0, 1);

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

export function flightOrientation(yaw, pitch, roll, target = new THREE.Quaternion()) {
  return target.setFromEuler(new THREE.Euler(roll, yaw, pitch, 'YXZ'));
}

export function flightBasis(orientation) {
  return {
    forward: LOCAL_FORWARD.clone().applyQuaternion(orientation).normalize(),
    up: LOCAL_UP.clone().applyQuaternion(orientation).normalize(),
    right: LOCAL_RIGHT.clone().applyQuaternion(orientation).normalize(),
  };
}

function brakingForce(velocity, acceleration, mass, dt, target) {
  const speed = velocity.length();
  if (speed < 1e-8 || acceleration <= 0 || dt <= 0) return target.set(0, 0, 0);
  // Limit the impulse to the current momentum. A brake can stop the aircraft,
  // but cannot push it backwards on its own during a large integration step.
  const magnitude = Math.min(acceleration * mass, mass * speed / dt);
  return target.copy(velocity).multiplyScalar(-magnitude / speed);
}

function attitudeTargets(
  controls, horizontalSpeed, diving, landingAttitude, velocity, basis,
) {
  const forwardPressed = Boolean(controls.forward || controls.back);
  const forwardInput = Number(Boolean(controls.forward)) - Number(Boolean(controls.back));
  const strafeInput = Number(Boolean(controls.left)) - Number(Boolean(controls.right));
  const yawInput = Number(Boolean(controls.yawLeft)) - Number(Boolean(controls.yawRight));
  const verticalInput = Number(Boolean(controls.up)) - Number(Boolean(controls.down));
  const authority = clamp(0.12 + horizontalSpeed / FLIGHT_CRUISE_SPEED, 0.12, 1);
  const horizontalInput = forwardPressed || strafeInput !== 0;
  let pitch = 0;
  let roll = 0;

  if (landingAttitude) {
    pitch = landingAttitude.pitch;
    roll = landingAttitude.roll;
  } else if (horizontalInput) {
    // Use horizontal velocity in the current heading frame. This makes a
    // reverse dive tilt tail-first instead of retaining a forward dive pose.
    const forward = new THREE.Vector3(basis.forward.x, 0, basis.forward.z).normalize();
    const right = new THREE.Vector3(basis.right.x, 0, basis.right.z).normalize();
    const forwardSpeed = velocity.dot(forward);
    const lateralSpeed = velocity.dot(right);
    const direction = Math.sign(forwardSpeed) || (forwardPressed ? forwardInput : 0);

    if (forwardPressed && direction !== 0) {
      const verticalTilt = verticalInput * (diving ? FLIGHT_DIVE_PITCH : FLIGHT_MAX_PITCH);
      // With no vertical command, a small nose-in-the-travel-direction tilt
      // is enough. Vertical commands retain their larger climb/dive pose.
      const travelTilt = verticalInput === 0 ? FLIGHT_TRAVEL_PITCH : 0;
      pitch = direction * (verticalTilt - travelTilt) * authority;
    }

    // Strafe and yawing both roll toward the actual lateral travel. The yaw
    // term supplies immediate bank authority before lateral speed builds.
    const travelRoll = clamp(lateralSpeed / FLIGHT_CRUISE_SPEED, -1, 1) * FLIGHT_TRAVEL_BANK;
    const yawRoll = -yawInput * FLIGHT_MAX_BANK * authority;
    roll = clamp(travelRoll + yawRoll, -FLIGHT_MAX_BANK, FLIGHT_MAX_BANK);
  }

  return {
    pitch,
    roll,
    // Q/E are dedicated yaw controls and remain available in a hover.
    yawRate: yawInput * FLIGHT_TURN_RATE,
  };
}

/**
 * Integrate one small flight-dynamics step. The state owns THREE.Vector3 and
 * THREE.Quaternion instances so callers can retain them between frames.
 *
 * This is a simplified lifting-aircraft model, not a wing-flap simulation.
 * Collective lift blends engine-driven hover lift with dynamic-pressure lift;
 * fly-by-wire assistance supplies bounded moments and vertical control. Set
 * actuators/lift/drag/attitude false in tests to isolate ballistic motion.
 */
export function integrateFlightDynamics(state, controls, dt, options = {}) {
  if (!Number.isFinite(dt) || !(dt > 0)) {
    return { actuatorPower: 0, dragPower: 0, gravityPower: 0 };
  }
  const mass = options.mass ?? FLIGHT_MASS;
  const inertia = options.inertia ?? FLIGHT_INERTIA;
  const gravity = options.gravity ?? FLIGHT_GRAVITY;
  const actuators = options.actuators !== false;
  const liftEnabled = options.lift !== false;
  const dragEnabled = options.drag !== false;
  const attitudeEnabled = options.attitude !== false;
  const recoveryBrake = options.recoveryBrake ?? 0;
  const landingAttitude = options.landingAttitude ?? null;
  const { position, velocity, orientation, angularVelocity } = state;
  const basis = flightBasis(orientation);
  const horizontalSpeed = Math.hypot(velocity.x, velocity.z);
  const speed = velocity.length();
  const forwardInput = Number(Boolean(controls.forward)) - Number(Boolean(controls.back));
  const strafeInput = Number(Boolean(controls.left)) - Number(Boolean(controls.right));
  const forwardPressed = Boolean(controls.forward || controls.back);
  const verticalInput = Number(Boolean(controls.up)) - Number(Boolean(controls.down));
  const diving = Boolean(controls.down);
  const targets = attitudeTargets(
    controls, horizontalSpeed, diving, landingAttitude, velocity, basis,
  );

  const actuatorForce = new THREE.Vector3();
  const dragForce = new THREE.Vector3();
  const liftForce = new THREE.Vector3();
  const gravityForce = new THREE.Vector3(0, -mass * gravity, 0);
  const brakeForce = new THREE.Vector3();

  if (actuators) {
    const thrustAcceleration = (diving ? FLIGHT_DIVE_THRUST_ACCELERATION : FLIGHT_THRUST_ACCELERATION)
      * forwardInput;
    actuatorForce.addScaledVector(basis.forward, mass * thrustAcceleration);
    // A/D always provide directional strafe thrust, including with W/S.
    actuatorForce.addScaledVector(basis.right, -mass * FLIGHT_STRAFE_ACCELERATION * strafeInput);

    const opposingForward = forwardInput !== 0
      && velocity.dot(basis.forward) * forwardInput < -1e-6;
    if (opposingForward) {
      // While the old motion opposes the commanded thrust, braking and reverse
      // thrust act in the same direction. Once it crosses zero, braking stops
      // and reverse thrust can establish motion gradually.
      brakingForce(velocity, FLIGHT_REVERSAL_BRAKE_ACCELERATION, mass, dt, brakeForce);
      actuatorForce.add(brakeForce);
    }
    if (recoveryBrake > 0 && !opposingForward) {
      brakingForce(velocity, recoveryBrake, mass, dt, brakeForce);
      actuatorForce.add(brakeForce);
    }
  }

  if (liftEnabled) {
    // The vertical component of body-up lift cancels gravity in level flight.
    // Dynamic pressure replaces part of the engine-driven flapping component;
    // collective hover assistance caps their sum at the available hover force.
    const verticalAuthority = Math.max(0.2, basis.up.y);
    const hoverLift = mass * gravity / verticalAuthority;
    const dynamicLift = mass * FLIGHT_LIFT_COEFFICIENT * horizontalSpeed * horizontalSpeed;
    const flappingLift = Math.max(0, hoverLift - dynamicLift);
    let liftMagnitude = Math.min(hoverLift, flappingLift + dynamicLift);
    if (diving && !landingAttitude) liftMagnitude *= FLIGHT_DIVE_LIFT_FACTOR;
    liftMagnitude = clamp(liftMagnitude, 0, mass * gravity * 4);
    liftForce.copy(basis.up).multiplyScalar(liftMagnitude);
    actuatorForce.add(liftForce);

    // Keep vertical fly-by-wire assistance in world space. Otherwise a
    // nose-down pitch would turn a descent command into horizontal braking.
    const verticalControl = verticalInput > 0
      ? FLIGHT_CLIMB_ACCELERATION
      : verticalInput < 0 ? -FLIGHT_DESCENT_ACCELERATION : 0;
    const verticalDamping = verticalInput < 0 && !landingAttitude ? 0 : FLIGHT_VERTICAL_DAMPING;
    const verticalAssist = mass * (verticalControl - verticalDamping * velocity.y);
    actuatorForce.y += clamp(verticalAssist, -mass * gravity * 2, mass * gravity * 2);
  }

  if (dragEnabled) {
    // Quadratic drag limits dive speed naturally; linear drag stabilizes low
    // speeds. Neither term assigns a target velocity.
    dragForce.copy(velocity).multiplyScalar(-(FLIGHT_DRAG_COEFFICIENT * speed + FLIGHT_LINEAR_DRAG));
  }

  const force = actuatorForce.clone().add(dragForce).add(gravityForce);
  velocity.addScaledVector(force, dt / mass);
  position.addScaledVector(velocity, dt);

  if (attitudeEnabled) {
    const euler = new THREE.Euler().setFromQuaternion(orientation, 'YXZ');
    const pitchError = targets.pitch - euler.z;
    const rollError = targets.roll - euler.x;
    const desiredRollRate = clamp(rollError * 2.5, -FLIGHT_MAX_ANGULAR_RATE, FLIGHT_MAX_ANGULAR_RATE);
    const desiredPitchRate = clamp(pitchError * 2.5, -FLIGHT_MAX_ANGULAR_RATE, FLIGHT_MAX_ANGULAR_RATE);
    // I*dω/dt = τ_control - c*ω. The fly-by-wire torque tracks desired body
    // rates; the separate damping term remains even when control is neutral.
    const angularAcceleration = new THREE.Vector3(
      (desiredRollRate - angularVelocity.x) * FLIGHT_ATTITUDE_RESPONSE
        - FLIGHT_ANGULAR_DAMPING * angularVelocity.x / inertia,
      (targets.yawRate - angularVelocity.y) * FLIGHT_YAW_RESPONSE
        - FLIGHT_ANGULAR_DAMPING * angularVelocity.y / inertia,
      (desiredPitchRate - angularVelocity.z) * FLIGHT_ATTITUDE_RESPONSE
        - FLIGHT_ANGULAR_DAMPING * angularVelocity.z / inertia,
    );
    angularVelocity.addScaledVector(angularAcceleration, dt);
    const angularSpeed = angularVelocity.length();
    if (angularSpeed > 1e-8) {
      const axis = angularVelocity.clone().multiplyScalar(1 / angularSpeed);
      const delta = new THREE.Quaternion().setFromAxisAngle(axis, angularSpeed * dt);
      // Body-axis angular velocity is applied in local space.
      orientation.multiply(delta).normalize();
    }
  }

  return {
    actuatorPower: actuatorForce.dot(velocity),
    dragPower: dragForce.dot(velocity),
    gravityPower: gravityForce.dot(velocity),
  };
}
