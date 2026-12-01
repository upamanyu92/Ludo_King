// The four realms. Each one re-skins the board, the cast, the dice, the
// particles and the sound. All characters are original designs.

import { palette } from './util.js';
import { TEAM_SEAT_ORDER, PACK_IDS, PACKS, builtInPack, cleanAssignment, defaultAssignment, isPackId } from './pack.js';

const UI_FONT = '"Baloo 2", "Trebuchet MS", "Segoe UI", sans-serif';

function team(char, name, color, lines) {
  return { char, name, color, shades: palette(color), lines };
}

export const THEMES = {
  space: {
    id: 'space',
    name: 'Starfall',
    genre: 'Space saga',
    blurb: 'A pilot, a blob, a robot and a tiny planet race across the nebula.',
    font: `"Oxanium", ${UI_FONT}`,
    teams: [
      team('nova', 'Captain Nova', '#ff4f6e', {
        out: ['Ignition!', 'Lift-off!'], capture: ['Target down!', 'Bullseye!'], hit: ['Mayday!', 'Abort!'], home: ['Docked!', 'Mission done!'], six: ['Full thrust!'],
      }),
      team('glorp', 'Glorp', '#35d07f', {
        out: ['Glorp go!', 'Squish!'], capture: ['Slurp!', 'Bloop!'], hit: ['Glorp sad.', 'Blub...'], home: ['Glorp home!'], six: ['Six eyes? No, three!'],
      }),
      team('bolt', 'Bolt', '#ffc531', {
        out: ['Booting up.', 'Beep!'], capture: ['Deleted.', 'Zzzap!'], hit: ['Error 404.', 'Rebooting...'], home: ['Task complete.'], six: ['Maximum output!'],
      }),
      team('orbi', 'Orbi', '#3fb6ff', {
        out: ['Into orbit!', 'Wheee!'], capture: ['Gravity wins!', 'Boop!'], hit: ['Spinning out!', 'Whoa!'], home: ['Full circle!'], six: ['Six moons!'],
      }),
    ],
    ui: { bg: ['#0b0a2a', '#1c0f45'], ink: '#eef2ff', soft: '#a7b0e0', panel: '#191a4d', edge: '#3a3f96', accent: '#7cf5ff', accentInk: '#06203a' },
    board: {
      frame: ['#262a6e', '#11123a'], rim: '#7cf5ff', base: '#0d0f33', tile: ['#27306f', '#1a2057'], tileEdge: '#4d5bd0',
      line: '#7cf5ff', star: '#fff4a8', centre: '#0b0a2a', flat: false, glow: true, radius: 0.2,
    },
    dice: { face: '#f4f7ff', edge: '#b7c3ff', pip: '#20174f', glow: '#7cf5ff' },
    fx: { capture: 'ZAP!', home: 'WARP!', six: 'SIX!', sparks: ['#7cf5ff', '#ffffff', '#ff7ad9', '#fff4a8'], additive: true },
    music: { bpm: 74, root: 50, scale: [0, 2, 4, 6, 7, 9, 11], chords: [0, 4, 5, 3], pad: 'sine', lead: 'triangle', swing: 0 },
    sound: { hop: 'blip', capture: 'laser' },
  },

  wizard: {
    id: 'wizard',
    name: 'Spellspire',
    genre: 'Wizard academy',
    blurb: 'An apprentice, a frog druid, an owl professor and a baby dragon duel with charms.',
    font: `"Almendra", ${UI_FONT}`,
    teams: [
      team('ember', 'Ember', '#e5475f', {
        out: ['Abra-go!', 'Wand ready!'], capture: ['Vanish!', 'Poof!'], hit: ['My hat!', 'Counter-spell...'], home: ['Top marks!'], six: ['A lucky charm!'],
      }),
      team('bramble', 'Bramble', '#37b86f', {
        out: ['Ribbit!', 'Hop to it!'], capture: ['Croak!', 'Leaf it to me!'], hit: ['Un-frog me!', 'Rib... oof.'], home: ['Pond sweet pond!'], six: ['Six flies!'],
      }),
      team('hoot', 'Professor Hoot', '#f2b632', {
        out: ['Class begins.', 'Attention!'], capture: ['Detention!', 'Incorrect!'], hit: ['How undignified.', 'Hoo did that?'], home: ['Lesson learned.'], six: ['Six out of six!'],
      }),
      team('frost', 'Frost', '#4f86ff', {
        out: ['Rawr!', 'Brrr!'], capture: ['Frozen!', 'Chomp!'], hit: ['Eep!', 'Too cold...'], home: ['Cosy cave!'], six: ['Icy six!'],
      }),
    ],
    ui: { bg: ['#1a1038', '#3a1d5c'], ink: '#fdf3d8', soft: '#cbb7e6', panel: '#2b1a4f', edge: '#6b4aa6', accent: '#ffd36b', accentInk: '#3b2108' },
    board: {
      frame: ['#5a3a86', '#2c1a4d'], rim: '#ffd36b', base: '#efe1bd', tile: ['#fff6dc', '#ecdcb2'], tileEdge: '#c9ad73',
      line: '#8a6a2f', star: '#b8862b', centre: '#2c1a4d', flat: false, glow: false, radius: 0.18,
    },
    dice: { face: '#fff6dc', edge: '#d9bf86', pip: '#4a2a7a', glow: '#ffd36b' },
    fx: { capture: 'POOF!', home: 'ALAKAZAM!', six: 'SIX!', sparks: ['#ffd36b', '#ffffff', '#c59bff', '#8ef0d0'], additive: true },
    music: { bpm: 66, root: 45, scale: [0, 2, 3, 5, 7, 8, 11], chords: [0, 5, 3, 4], pad: 'triangle', lead: 'sine', swing: 0.12 },
    sound: { hop: 'chime', capture: 'poof' },
  },

  pirate: {
    id: 'pirate',
    name: 'Coral Coast',
    genre: 'Pirate seas',
    blurb: 'A crab captain, a parrot, a hungry treasure chest and an octopus hunt for gold.',
    font: `"Pirata One", ${UI_FONT}`,
    teams: [
      team('pinch', 'Captain Pinch', '#f0553a', {
        out: ['Anchors up!', 'Sideways, ho!'], capture: ['Snip snap!', 'Walk the plank!'], hit: ['Shell shock!', 'Me claws!'], home: ['Land ho!'], six: ['Six doubloons!'],
      }),
      team('squawk', 'Squawk', '#2fb58a', {
        out: ['Squawk!', 'Wings out!'], capture: ['Pieces of eight!', 'Gotcha!'], hit: ['Awk!', 'Ruffled!'], home: ['Nest sweet nest!'], six: ['Six crackers!'],
      }),
      team('goldie', 'Goldie', '#f5b82e', {
        out: ['Chomp chomp!', 'Open up!'], capture: ['Yum!', 'Mine!'], hit: ['Locked out!', 'Clunk.'], home: ['Buried safe!'], six: ['Jackpot!'],
      }),
      team('inky', 'Inky', '#2f8fe0', {
        out: ['All arms on deck!', 'Splish!'], capture: ['Inked!', 'Squeeze!'], hit: ['Glub...', 'Tangled!'], home: ['Eight thumbs up!'], six: ['Six of eight!'],
      }),
    ],
    ui: { bg: ['#0e4a6b', '#0a2d4a'], ink: '#fff5df', soft: '#a9d6e5', panel: '#123a57', edge: '#2f7a9c', accent: '#ffcf5c', accentInk: '#3d2408' },
    board: {
      frame: ['#9a6238', '#5b3519'], rim: '#f6dca0', base: '#e9cf98', tile: ['#fbecc4', '#e8d19a'], tileEdge: '#b8935a',
      line: '#7b4f24', star: '#b5651d', centre: '#5b3519', flat: false, glow: false, radius: 0.12,
    },
    dice: { face: '#fbecc4', edge: '#c9a96a', pip: '#5b2c14', glow: '#ffcf5c' },
    fx: { capture: 'SPLASH!', home: 'TREASURE!', six: 'SIX!', sparks: ['#ffcf5c', '#ffffff', '#7fe3ff', '#ffe9a8'], additive: false },
    music: { bpm: 88, root: 50, scale: [0, 2, 3, 5, 7, 9, 10], chords: [0, 6, 3, 4], pad: 'triangle', lead: 'square', swing: 0.3 },
    sound: { hop: 'wood', capture: 'splash' },
  },

  hero: {
    id: 'hero',
    name: 'Metro Mighty',
    genre: 'Superhero city',
    blurb: 'Four rookie heroes patrol the skyline in a comic-book showdown.',
    font: `"Bangers", ${UI_FONT}`,
    teams: [
      team('comet', 'Crimson Comet', '#f23d3d', {
        out: ['Comet incoming!', 'On patrol!'], capture: ['Justice!', 'Take that!'], hit: ['Not the cape!', 'Ooof!'], home: ['City saved!'], six: ['Super six!'],
      }),
      team('sprout', 'Sprout', '#2fc24a', {
        out: ['Grow time!', 'Rooting for me!'], capture: ['Weeded out!', 'Thorn in your side!'], hit: ['I wilted...', 'Leaf me alone!'], home: ['Back to my roots!'], six: ['Six petals!'],
      }),
      team('dynamo', 'Dynamo', '#ffcf1f', {
        out: ['Gadgets on!', 'Jets primed!'], capture: ['Bolted!', 'Wrench in the works!'], hit: ['Short circuit!', 'My goggles!'], home: ['Workshop time!'], six: ['Six gears!'],
      }),
      team('tidal', 'Tidal', '#2f7bf5', {
        out: ['Surf\'s up!', 'Making waves!'], capture: ['Washed away!', 'Splash down!'], hit: ['Wipe-out!', 'Low tide...'], home: ['High tide!'], six: ['Six waves!'],
      }),
    ],
    ui: { bg: ['#1b1f5e', '#3d1d5c'], ink: '#fffbe8', soft: '#c4c8f5', panel: '#232a72', edge: '#4c57c9', accent: '#ffe14d', accentInk: '#1b1036' },
    board: {
      frame: ['#ffe14d', '#f5a623'], rim: '#141024', base: '#fffbe8', tile: ['#ffffff', '#f1f1ff'], tileEdge: '#141024',
      line: '#141024', star: '#141024', centre: '#141024', flat: true, glow: false, radius: 0.08,
    },
    dice: { face: '#ffffff', edge: '#d7d9f5', pip: '#141024', glow: '#ffe14d' },
    fx: { capture: 'POW!', home: 'HOORAY!', six: 'SIX!', sparks: ['#ffe14d', '#ffffff', '#ff5d5d', '#5db8ff'], additive: false },
    music: { bpm: 96, root: 48, scale: [0, 2, 4, 5, 7, 9, 11], chords: [0, 3, 4, 0], pad: 'sawtooth', lead: 'square', swing: 0 },
    sound: { hop: 'pop', capture: 'punch' },
  },

  // Four teams of four characters, described by public/themes/custom-teams.
  // Its `teams` list is rebuilt from the pack by setCustomPack/assignCustomTeams.
  custom: {
    id: 'custom',
    look: 'hero',
    name: 'Custom Hero Teams',
    genre: 'Your own heroes',
    blurb: 'Four teams of four heroes, one hero for every token. Swap in your own art and names.',
    font: `"Bangers", ${UI_FONT}`,
    rev: 0,
    teams: [],
    ui: { bg: ['#141a52', '#34165a'], ink: '#fffbe8', soft: '#c4c8f5', panel: '#1f256b', edge: '#4c57c9', accent: '#ffd24d', accentInk: '#1b1036' },
    board: {
      frame: ['#3a2f9a', '#1a1352'], rim: '#ffd24d', base: '#fffbe8', tile: ['#ffffff', '#f1f1ff'], tileEdge: '#141024',
      line: '#141024', star: '#141024', centre: '#141024', flat: true, glow: false, radius: 0.08,
    },
    dice: { face: '#ffffff', edge: '#d7d9f5', pip: '#141024', glow: '#ffd24d' },
    fx: { capture: 'KO!', home: 'HOME!', six: 'SIX!', sparks: ['#ffd24d', '#ffffff', '#ff5d5d', '#5db8ff'], additive: false },
    music: { bpm: 100, root: 48, scale: [0, 2, 4, 5, 7, 9, 11], chords: [0, 3, 4, 0], pad: 'sawtooth', lead: 'square', swing: 0 },
    sound: { hop: 'pop', capture: 'punch' },
  },

  // Sixteen original heroes in four teams (public/themes/hero-legends). Every hero
  // has a power that shapes their capture effect.
  legends: {
    id: 'legends',
    look: 'hero',
    name: 'Hero Legends',
    genre: 'Sixteen original heroes',
    blurb: 'Four super teams, a different hero on every token. Each one hits with their own power.',
    font: `"Bangers", ${UI_FONT}`,
    rev: 0,
    teams: [],
    ui: { bg: ['#10163f', '#2a1048'], ink: '#fff7e0', soft: '#bfc5f2', panel: '#1a1f5c', edge: '#5560d6', accent: '#ffb82e', accentInk: '#1b1036' },
    board: {
      frame: ['#2a2a9c', '#150f4c'], rim: '#ffb82e', base: '#fff9e8', tile: ['#ffffff', '#f3f0ff'], tileEdge: '#141024',
      line: '#141024', star: '#141024', centre: '#141024', flat: true, glow: false, radius: 0.08,
    },
    dice: { face: '#ffffff', edge: '#d7d9f5', pip: '#141024', glow: '#ffb82e' },
    fx: { capture: 'KO!', home: 'SAFE!', six: 'SIX!', sparks: ['#ffb82e', '#ffffff', '#ff5d7a', '#5db8ff'], additive: false },
    music: { bpm: 108, root: 45, scale: [0, 2, 3, 5, 7, 8, 10], chords: [0, 5, 3, 4], pad: 'sawtooth', lead: 'square', swing: 0 },
    sound: { hop: 'pop', capture: 'punch' },
  },
  // Wildlife & Aquatic: sixteen animals in four biomes (public/themes/wildlife).
  // This realm plays on the 3D board; each animal has its own gait (see animals.js).
  wildlife: {
    id: 'wildlife',
    look: 'wildlife',
    world3d: true,
    name: 'Wildlife & Aquatic',
    genre: '3D animal adventure',
    blurb: 'Dolphins swim, lions run, macaws fly and frogs hop. Sixteen animals race home in 3D.',
    font: UI_FONT,
    rev: 0,
    teams: [],
    ui: { bg: ['#0c3a4a', '#1a6247'], ink: '#f3fff6', soft: '#a8d8c8', panel: '#114a4f', edge: '#2f8f7a', accent: '#ffd166', accentInk: '#1d2a12' },
    board: {
      frame: ['#8a5d33', '#4a2f17'], rim: '#ffd166', base: '#2f6b52', tile: ['#fbf3dd', '#f1e6c6'], tileEdge: '#c9b98b',
      line: '#8a6a2f', star: '#ffc531', centre: '#2f6b52', flat: false, glow: true, radius: 0.12,
    },
    dice: { face: '#f8f0dc', edge: '#e0c898', pip: '#b9801f', glow: '#ffd166' }, // ivory, gold pips
    fx: { capture: 'GOTCHA!', home: 'SAFE!', six: 'SIX!', sparks: ['#ffd166', '#ffffff', '#7fe3ff', '#9be85a'], additive: false },
    music: { bpm: 92, root: 52, scale: [0, 2, 4, 5, 7, 9, 11], chords: [0, 4, 5, 3], pad: 'sine', lead: 'triangle', swing: 0.1 },
    sound: { hop: 'wood', capture: 'splash' },
  },
};

export const THEME_IDS = ['wildlife', 'space', 'wizard', 'pirate', 'hero', 'custom', 'legends'];
export const UI_FONT_STACK = UI_FONT;
export const getTheme = (id) => THEMES[id] || THEMES.space;

// ------------------------------------------------------ hero pack themes ---
// 'custom' and 'legends' are built from a pack (see pack.js). They share one
// seating: which team colour sits in which seat.

const packState = { packs: Object.fromEntries(PACK_IDS.map((id) => [id, builtInPack(id)])), order: defaultAssignment() };

/** The engine speaks of out/capture/hit/home/six; the pack of rollSix/capture/captured/home. */
function engineLines(member) {
  const l = member.lines;
  return { out: [], six: l.rollSix, capture: l.capture, hit: l.captured, home: l.home };
}

function rebuildPackTheme(id) {
  const pack = packState.packs[id];
  const theme = THEMES[id];
  theme.name = pack.name || PACKS[id].name;
  theme.teams = packState.order.map((teamId) => {
    const t = pack.teams[teamId];
    return {
      char: null,
      custom: true,
      packId: id,
      teamId,
      name: t.teamName,
      baseName: t.baseName || t.teamName,
      color: t.primaryColor,
      accent: t.accentColor,
      shades: palette(t.primaryColor),
      members: t.members.map((m) => ({ ...m, quips: engineLines(m) })),
      logoImg: t.logoImg,
      lines: { out: [], six: [], capture: [], hit: [], home: [] },
    };
  });
  // the quip lines of the team's first member stand in wherever one team voice is needed
  for (const tm of theme.teams) tm.lines = tm.members[0].quips;
  theme.rev++;
}

/** True for the themes built from a hero pack. */
export const isPackTheme = (id) => isPackId(id);

/** Use a pack (from teams.json plus the player's edits) for one hero theme. */
export function setCustomPack(pack, id = 'custom') {
  packState.packs[id] = pack;
  rebuildPackTheme(id);
}

/** Choose which team plays in each seat, as a list of four team ids. */
export function assignCustomTeams(order) {
  packState.order = cleanAssignment(order);
  for (const id of PACK_IDS) rebuildPackTheme(id);
}

export const customOrder = () => packState.order.slice();
export const customPack = (id = 'custom') => packState.packs[id];
export const TEAM_IDS = TEAM_SEAT_ORDER;

for (const id of PACK_IDS) rebuildPackTheme(id);
