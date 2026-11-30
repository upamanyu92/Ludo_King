// How a token moves: its gait, and the faux-3D pose that goes with it.
//
// Every character can walk. Each also has one faster way of getting about,
// which it uses on a 6 (and when it leaves the yard): run, fly or swim.
//
//   dice 1       slow walk
//   dice 2 - 5   walk, a little faster each time
//   dice 6       the character's own fast mode (run, fly or swim), fastest
//
// The board is flat, so "3D" is made on the canvas: the figure leans into its
// direction, squashes and stretches with each stride, grows a little when it
// comes toward the viewer and shrinks going away, turns to face where it is
// going, and gets a light-from-above shading pass (see render.js).

import { TAU, clamp, lerp } from './util.js';
import { INFO } from './animal-info.js';

export const MODES = ['walk', 'run', 'fly', 'swim'];
export const FAST_MODES = ['run', 'fly', 'swim'];

/** The fast mode of each of the sixteen drawn characters. */
export const ABILITY = {
  nova: 'fly', glorp: 'run', bolt: 'run', orbi: 'run', // space: jetpack pilot, blob, robot, tiny planet
  ember: 'run', bramble: 'run', hoot: 'fly', frost: 'fly', // wizard: apprentice, frog, owl, baby dragon
  pinch: 'run', squawk: 'fly', goldie: 'swim', inky: 'swim', // pirate: crab, parrot, goldfish, octopus
  comet: 'fly', sprout: 'run', dynamo: 'fly', tidal: 'swim', // hero city
};

/** What a hero of a pack does when it hurries, from the power it hits with. */
export const MOVE_BY_POWER = {
  blast: 'fly', lightning: 'fly', flame: 'fly', psychic: 'fly',
  web: 'run', slash: 'run', roots: 'run', venom: 'run', shock: 'run',
};

/** The wildlife entry of a pack hero (its animal), or null. */
export function animalOf(team, k) {
  const m = team && team.custom && team.members && team.members[k];
  return (m && m.animal && INFO[m.animal]) || null;
}

/** The fast mode for a token of a team: a drawn character, or a hero from a pack. */
export function fastModeOf(team, k) {
  const a = animalOf(team, k);
  if (a) return a.fast;
  if (team && team.custom) {
    const m = team.members && team.members[k];
    if (m && FAST_MODES.includes(m.move)) return m.move;
    return (m && MOVE_BY_POWER[m.power]) || 'run';
  }
  return (team && ABILITY[team.char]) || 'run';
}

/** How a token travels on a 1 to 5: animals swim, fly or walk; everyone else walks. */
export function baseModeOf(team, k) {
  const a = animalOf(team, k);
  return a ? a.base : 'walk';
}

/**
 * The gait for a dice value.
 *   mode      the base mode (walk, or swim/fly for some animals) for 1 to 5, otherwise the fast mode
 *   speed     0 (slowest) .. 1 (fastest)
 *   stepTime  seconds to cross one cell
 */
export function tierFor(dice, fastMode = 'run', baseMode = 'walk') {
  const d = clamp(Math.round(dice) || 1, 1, 6);
  const speed = (d - 1) / 5;
  const stepTime = d === 6 ? 0.1 : lerp(0.27, 0.15, speed / 0.8);
  return { mode: d === 6 ? fastMode : baseMode, speed, stepTime, dice: d };
}

/** A fresh gait state for a token. */
export function newGait() {
  return {
    mode: 'idle', // 'idle' | MODES
    target: 0, // 1 while it is travelling
    amt: 0, // eased 0..1
    speed: 0,
    cad: 6, // strides per second, in radians
    ph: Math.random() * TAU,
    dx: 0, dy: 0, // eased heading, screen units
    tdx: 0, tdy: 0,
    yaw: 1, // +1 facing right .. -1 facing left; passes through 0 when it turns
    danceT: Math.random() * 6,
    dance: 0, // eased 0..1 dance strength
    danceTarget: 0,
    danceBoost: 0, // seconds of a full dance left (arriving home)
    note: 0,
  };
}

/** Set the heading (a vector on the board) the token is going in. */
export function steer(g, dx, dy) {
  const len = Math.hypot(dx, dy) || 1;
  g.tdx = dx / len;
  g.tdy = dy / len;
}

/** Start or stop travelling. */
export function travel(g, tier) {
  if (!tier) {
    g.target = 0;
    return;
  }
  g.mode = tier.mode;
  g.speed = tier.speed;
  g.cad = TAU / Math.max(0.05, tier.stepTime) * (tier.mode === 'fly' ? 0.5 : tier.mode === 'swim' ? 0.4 : 0.5);
  g.target = 1;
}

/** Advance the gait by dt seconds. `homeDancing` is true while the token sits in the safe house. */
export function tickGait(g, dt, homeDancing = false) {
  const f = Math.min(1, dt * 12);
  g.amt += (g.target - g.amt) * f;
  if (g.target === 0 && g.amt < 0.02) {
    g.amt = 0;
    g.mode = 'idle';
  }
  g.ph += dt * (g.amt > 0.02 ? g.cad : 2.2);
  g.dx += (g.tdx - g.dx) * Math.min(1, dt * 10);
  g.dy += (g.tdy - g.dy) * Math.min(1, dt * 10);
  // turn to face the direction of travel, through a thin edge-on moment
  if (Math.abs(g.tdx) > 0.35 && g.target > 0) g.yaw += (Math.sign(g.tdx) - g.yaw) * Math.min(1, dt * 14);
  else if (g.target === 0) g.yaw += (1 - g.yaw) * Math.min(1, dt * 5);
  if (g.danceBoost > 0) g.danceBoost -= dt;
  g.danceTarget = g.danceBoost > 0 ? 1 : homeDancing ? 0.45 : 0;
  g.dance += (g.danceTarget - g.dance) * Math.min(1, dt * 6);
  if (g.dance < 0.01) g.dance = 0;
  if (g.dance > 0) g.danceT += dt;
}

/** The dance move playing at a given moment: 0 bounce, 1 twirl, 2 sway, 3 shimmy. */
export function danceMove(danceT) {
  return Math.floor(danceT / 1.15) % 4;
}

/**
 * The pose for this frame. Lengths are in character units (one unit is the
 * character's height).
 *   up      lift above the ground, added to the token's own lift
 *   rot     lean, radians (positive leans to the right)
 *   sx, sy  squash and stretch
 *   skew    sideways shear, a body wave (swimming, swaying)
 *   persp   perspective scale: bigger toward the viewer
 *   shadow  how much the ground shadow shrinks (1 = none)
 *   turn    horizontal scale from facing and twirling; negative mirrors
 * `mirror` is false for round portraits, which are not flipped: they shear instead.
 */
export function poseOf(g, time, mirror = true) {
  const p = { up: 0, rot: 0, sx: 1, sy: 1, skew: 0, persp: 1, shadow: 1, turn: 1 };
  const a = g.amt;
  const s = g.speed;
  if (a > 0.001) {
    const ph = g.ph;
    const lean = g.dx * (g.mode === 'walk' ? 0.05 + 0.1 * s : g.mode === 'swim' ? 0.05 : 0.2);
    p.rot += lean * a;
    p.persp += g.dy * 0.07 * a;
    if (g.mode === 'walk') {
      p.rot += Math.sin(ph) * (0.07 - 0.03 * s) * a; // waddle
      p.sy -= Math.abs(Math.cos(ph)) * 0.06 * a;
      p.sx += Math.abs(Math.cos(ph)) * 0.04 * a;
    } else if (g.mode === 'run') {
      p.rot += Math.sin(ph) * 0.05 * a;
      p.sy -= Math.abs(Math.cos(ph)) * 0.1 * a;
      p.sx += 0.1 * a + Math.abs(Math.cos(ph)) * 0.05 * a; // stretched along the run
    } else if (g.mode === 'fly') {
      p.up += (Math.sin(time * 8 + ph * 0.3) * 0.045 + 0.03) * a;
      p.rot += Math.sin(time * 5) * 0.04 * a;
      p.sy += Math.sin(time * 8) * 0.03 * a;
      p.shadow = 1 - 0.45 * a;
    } else if (g.mode === 'swim') {
      const w = Math.sin(ph * 1.3 + time * 3);
      p.rot += w * 0.16 * a;
      p.skew += Math.cos(ph * 1.3 + time * 3) * 0.14 * a;
      p.up += (-0.1 + Math.abs(w) * 0.05) * a;
      p.sx += w * 0.05 * a;
    }
  }
  // facing: a drawn character turns (mirrors), a portrait leans its perspective instead
  if (mirror) p.turn = Math.abs(g.yaw) < 0.18 ? Math.sign(g.yaw || 1) * 0.18 : g.yaw;
  else p.skew += -g.yaw * 0.1 * a;

  if (g.dance > 0) {
    const d = g.dance;
    const u = (g.danceT % 1.15) / 1.15;
    switch (danceMove(g.danceT)) {
      case 0: { // bounce
        const b = Math.abs(Math.sin(u * TAU * 2));
        p.up += b * 0.26 * d;
        p.sy -= (1 - b) * 0.1 * d;
        p.sx += (1 - b) * 0.06 * d;
        p.rot += Math.sin(u * TAU * 2) * 0.1 * d;
        break;
      }
      case 1: { // twirl: a full turn on the spot
        const ang = u * TAU;
        p.up += Math.sin(u * Math.PI) * 0.3 * d;
        p.turn *= lerp(1, Math.max(0.12, Math.abs(Math.cos(ang))) * (Math.cos(ang) < 0 ? -1 : 1), d);
        if (!mirror) p.sx *= lerp(1, Math.max(0.35, Math.abs(Math.cos(ang))), d);
        break;
      }
      case 2: { // sway
        p.rot += Math.sin(u * TAU * 2) * 0.3 * d;
        p.skew += Math.cos(u * TAU * 2) * 0.18 * d;
        p.up += Math.abs(Math.sin(u * TAU * 2)) * 0.1 * d;
        break;
      }
      default: { // shimmy
        p.sx += Math.sin(u * TAU * 8) * 0.1 * d;
        p.rot += Math.sin(u * TAU * 6) * 0.12 * d;
        p.up += Math.abs(Math.sin(u * TAU * 3)) * 0.12 * d;
        p.sy += Math.sin(u * TAU * 6) * 0.04 * d;
      }
    }
    p.shadow = Math.min(p.shadow, 1 - p.up * 0.6);
  }
  return p;
}
