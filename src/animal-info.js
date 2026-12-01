// What each Wildlife & Aquatic animal is and how it moves. Plain data, so the
// gait layer, the pack loader and the tests can read it without loading any 3D.
//
//   biome   aquatic | savanna | sky | foliage: the team's yard, trail and landing effects
//   base    how it travels on a 1 to 5   fast   how it travels on a 6
//   hop     it jumps from cell to cell
//   hover   the height it floats at when still (birds, butterflies, swimmers)
//   shot    how its portrait is framed: camera height, distance and the height looked at
//   sound   the footfall sound (splash, paw, flap, croak, flutter, hum, chitter)   power   its capture effect
//   skin    the surface its parts are given: fur, feather, wet, scales or chitin (texgen.js)
//   pattern the coat painted on its body, if it has one: stripes, spots, a shell

export const INFO = {
  dolphin: { name: 'Dolphin', biome: 'aquatic', base: 'swim', fast: 'swim', hover: 0.16, sound: 'splash', power: 'splash', skin: 'wet', pattern: 'dolphin', shot: { y: -0.15, d: 1.9, h: 0.2 } },
  orca: { name: 'Orca', biome: 'aquatic', base: 'swim', fast: 'swim', hover: 0.18, sound: 'splash', power: 'splash', skin: 'wet', pattern: 'orca', shot: { y: -0.15, d: 2.0, h: 0.2 } },
  turtle: { name: 'Sea Turtle', biome: 'aquatic', base: 'swim', fast: 'swim', hover: 0.17, sound: 'splash', power: 'splash', skin: 'scales', pattern: 'shell', shot: { y: -0.1, d: 2.0, h: 0.2 } },
  manta: { name: 'Manta Ray', biome: 'aquatic', base: 'swim', fast: 'swim', hover: 0.2, sound: 'splash', power: 'splash', skin: 'wet', pattern: 'manta', shot: { y: -0.1, d: 2.7, h: 0.2 } },
  lion: { name: 'Lion', biome: 'savanna', base: 'walk', fast: 'run', hover: 0, sound: 'paw', power: 'claw', skin: 'fur', shot: { y: 0.0, d: 2.5, h: 0.42 } },
  tiger: { name: 'Tiger', biome: 'savanna', base: 'walk', fast: 'run', hover: 0, sound: 'paw', power: 'claw', skin: 'fur', pattern: 'tiger', shot: { y: 0.0, d: 2.5, h: 0.42 } },
  cheetah: { name: 'Cheetah', biome: 'savanna', base: 'walk', fast: 'run', hover: 0, sound: 'paw', power: 'claw', skin: 'fur', pattern: 'cheetah', shot: { y: 0.0, d: 2.5, h: 0.42 } },
  bear: { name: 'Brown Bear', biome: 'savanna', base: 'walk', fast: 'run', hover: 0, sound: 'paw', power: 'claw', skin: 'fur', shot: { y: 0.0, d: 2.4, h: 0.4 } },
  macaw: { name: 'Scarlet Macaw', biome: 'sky', base: 'fly', fast: 'fly', hover: 0.34, sound: 'flap', power: 'gust', skin: 'feather', shot: { y: 0.0, d: 2.2, h: 0.42 } },
  cardinal: { name: 'Cardinal', biome: 'sky', base: 'fly', fast: 'fly', hover: 0.34, sound: 'flap', power: 'gust', skin: 'feather', shot: { y: 0.0, d: 1.8, h: 0.4 } },
  hawk: { name: 'Red-tailed Hawk', biome: 'sky', base: 'fly', fast: 'fly', hover: 0.34, sound: 'flap', power: 'gust', skin: 'feather', shot: { y: 0.0, d: 2.2, h: 0.42 } },
  flamingo: { name: 'Flamingo', biome: 'sky', base: 'fly', fast: 'fly', hover: 0.5, sound: 'flap', power: 'gust', skin: 'feather', shot: { y: 0.5, d: 3.4, h: 0.85 } },
  frog: { name: 'Frog', biome: 'foliage', base: 'walk', fast: 'run', hop: true, hover: 0, sound: 'croak', power: 'leaf', skin: 'wet', pattern: 'frog', shot: { y: -0.1, d: 1.9, h: 0.22 } },
  butterfly: { name: 'Butterfly', biome: 'foliage', base: 'fly', fast: 'fly', hover: 0.42, sound: 'flutter', power: 'leaf', skin: 'fur', shot: { y: -0.05, d: 2.0, h: 0.45 } },
  beetle: { name: 'Emerald Beetle', biome: 'foliage', base: 'walk', fast: 'run', hover: 0, sound: 'hum', power: 'leaf', skin: 'chitin', shot: { y: -0.1, d: 1.8, h: 0.15 } },
  grasshopper: { name: 'Grasshopper', biome: 'foliage', base: 'walk', fast: 'run', hop: true, hover: 0, sound: 'chitter', power: 'leaf', skin: 'chitin', shot: { y: 0.0, d: 1.8, h: 0.3 } },
};

export const ANIMAL_IDS = Object.keys(INFO);
export const isAnimal = (id) => Object.prototype.hasOwnProperty.call(INFO, id);
