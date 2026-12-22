// Tuning constants and the racer roster: every number the simulation and HUD share lives here.

export const GAME_TITLE = 'Solstice Cove Grand Prix';

export const RACE = {
  laps: 3,
  kartCount: 6,
  countdownSeconds: 3,
  fixedDt: 1 / 60,
  checkpoints: 12,
  rocketStartWindow: 0.45,
};

export const PHYSICS = {
  maxSpeed: 31,
  accel: 17,
  brake: 32,
  reverseMax: 9,
  coastDrag: 5,
  overSpeedDrag: 9,
  turnRate: 2.35,
  offroadSpeedScale: 0.56,
  offroadDrag: 14,
  wallRestitution: 0.35,
  wallSpeedKeep: 0.82,
  kartRadius: 1.25,
  gravity: 26,
  speedDisplayScale: 3.9,
};

export const DRIFT = {
  minSpeed: 11,
  baseYaw: 1.2,
  steerYaw: 0.95,
  visualAngle: 0.42,
  speedScale: 0.975,
  tierCharge: [1.0, 2.0, 3.1],
  tierBoost: [0.55, 0.95, 1.45],
  hopVelocity: 4.2,
};

export const BOOST = {
  driftSpeedScale: 1.3,
  padSpeedScale: 1.38,
  itemSpeedScale: 1.42,
  padSeconds: 1.1,
  turboSeconds: 1.5,
  tripleSeconds: 1.05,
  rocketSeconds: 0.9,
  accel: 55,
};

export const HIT = {
  spinSeconds: 0.85,
  invulnSeconds: 1.6,
  spinSpeedKeep: 0.32,
};

export const ITEM_TUNING = {
  boxRespawn: 3.2,
  boxRadius: 2.1,
  rouletteSeconds: 1.15,
  tarLifetime: 26,
  tarRadius: 1.9,
  bumperSpeed: 50,
  bumperLifetime: 7,
  bumperRadius: 1.7,
  galeRadius: 13,
  galeSeconds: 0.55,
  bellShieldSeconds: 3.2,
  bellBoostSeconds: 1.2,
  bellWarnSeconds: 1.7,
  shieldSeconds: 3.2,
};

/** The six racers: the player is index 0. Colours are body, accent stripe, helmet, suit. */
export const ROSTER = [
  { name: 'You', short: 'YOU', number: 1, body: '#ff7a18', accent: '#fff3dc', helmet: '#ffd23f', suit: '#14314f', skill: 1.0 },
  { name: 'Azzurra', short: 'AZZ', number: 2, body: '#1f5be8', accent: '#e9f2ff', helmet: '#ffffff', suit: '#0d1f4d', skill: 0.995 },
  { name: 'Menta', short: 'MEN', number: 3, body: '#13c98f', accent: '#0c3d33', helmet: '#f2fff8', suit: '#0b4a3a', skill: 0.985 },
  { name: 'Soleil', short: 'SOL', number: 4, body: '#ffc414', accent: '#3a2a00', helmet: '#ff5a36', suit: '#5a3d00', skill: 0.975 },
  { name: 'Prugna', short: 'PRU', number: 5, body: '#8a3fd1', accent: '#f4e6ff', helmet: '#ffcf4a', suit: '#2b0f45', skill: 0.97 },
  { name: 'Ribes', short: 'RIB', number: 6, body: '#d81f4e', accent: '#ffe3ea', helmet: '#1e1e2a', suit: '#46061a', skill: 0.965 },
];

export const PLACE_NAMES = ['1ST', '2ND', '3RD', '4TH', '5TH', '6TH'];
