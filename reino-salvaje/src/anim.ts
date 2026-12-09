import type { HumanRig } from './models';
import { damp } from './util';

// Animación por código: cada fotograma se calcula una "pose" y el muñeco se acerca suavemente a ella.

export interface Pose {
  pivotY: number; pivotRX: number; pivotRY: number; pivotRZ: number;
  torsoRX: number; torsoRY: number; torsoRZ: number;
  headRX: number; headRY: number;
  armLX: number; armLZ: number; armRX: number; armRY: number; armRZ: number;
  foreLX: number; foreRX: number;
  legLX: number; legRX: number; shinLX: number; shinRX: number;
}

export function neutralPose(): Pose {
  return {
    pivotY: 0.95, pivotRX: 0, pivotRY: 0, pivotRZ: 0,
    torsoRX: 0, torsoRY: 0, torsoRZ: 0, headRX: 0, headRY: 0,
    armLX: 0, armLZ: 0.12, armRX: 0, armRY: 0, armRZ: -0.12,
    foreLX: -0.2, foreRX: -0.25,
    legLX: 0, legRX: 0, shinLX: 0, shinRX: 0,
  };
}

/** Aplica la pose. k = rapidez de la transición (más alto = más brusco). */
export function applyPose(rig: HumanRig, p: Pose, k: number, dt: number) {
  const d = (a: number, b: number) => damp(a, b, k, dt);
  rig.pivot.position.y = d(rig.pivot.position.y, p.pivotY);
  rig.pivot.rotation.x = d(rig.pivot.rotation.x, p.pivotRX);
  rig.pivot.rotation.y = d(rig.pivot.rotation.y, p.pivotRY);
  rig.pivot.rotation.z = d(rig.pivot.rotation.z, p.pivotRZ);
  rig.torso.rotation.x = d(rig.torso.rotation.x, p.torsoRX);
  rig.torso.rotation.y = d(rig.torso.rotation.y, p.torsoRY);
  rig.torso.rotation.z = d(rig.torso.rotation.z, p.torsoRZ);
  rig.head.rotation.x = d(rig.head.rotation.x, p.headRX);
  rig.head.rotation.y = d(rig.head.rotation.y, p.headRY);
  rig.armL.rotation.x = d(rig.armL.rotation.x, p.armLX);
  rig.armL.rotation.z = d(rig.armL.rotation.z, p.armLZ);
  rig.armR.rotation.x = d(rig.armR.rotation.x, p.armRX);
  rig.armR.rotation.y = d(rig.armR.rotation.y, p.armRY);
  rig.armR.rotation.z = d(rig.armR.rotation.z, p.armRZ);
  rig.foreL.rotation.x = d(rig.foreL.rotation.x, p.foreLX);
  rig.foreR.rotation.x = d(rig.foreR.rotation.x, p.foreRX);
  rig.legL.rotation.x = d(rig.legL.rotation.x, p.legLX);
  rig.legR.rotation.x = d(rig.legR.rotation.x, p.legRX);
  rig.shinL.rotation.x = d(rig.shinL.rotation.x, p.shinLX);
  rig.shinR.rotation.x = d(rig.shinR.rotation.x, p.shinRX);
}

/** Ciclo de caminar/correr. speed01: 0 quieto, 1 caminar, 2 correr. */
export function gait(p: Pose, phase: number, speed01: number) {
  const amp = Math.min(1, speed01) * 0.55 + Math.max(0, speed01 - 1) * 0.35;
  const s = Math.sin(phase);
  p.legLX = s * amp; p.legRX = -s * amp;
  p.shinLX = Math.max(0, -Math.cos(phase)) * amp * 1.4;
  p.shinRX = Math.max(0, Math.cos(phase)) * amp * 1.4;
  p.armLX = -s * amp * 0.9; p.armRX = s * amp * 0.9;
  p.pivotY = 0.95 - Math.abs(Math.cos(phase)) * 0.05 * Math.min(2, speed01);
  p.torsoRX = Math.max(0, speed01 - 1) * 0.18;
  p.torsoRY = s * 0.08 * Math.min(1, speed01);
}

/** Interpolación entre tramos: devuelve 0..1 dentro de [a,b]. */
export const seg = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
export const ease = (t: number) => t * t * (3 - 2 * t);
