// Writes public/themes/wildlife/teams.json for the Wildlife & Aquatic realm.
// Sixteen animals, four biomes. Portrait PNGs are rendered from the 3D models by
// tools/gen_wildlife.py (run after this one).
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'themes', 'wildlife');

// [name, role, animal, power, fast move, lines]
const TEAMS = [
  { teamId: 'red', teamName: 'Sky Flight', primaryColor: '#e5384f', accentColor: '#ffd166', members: [
    ['Scarlet Macaw', 'Sky Captain', 'macaw', 'gust', 'fly', {
      six: ['Six! Wings wide open!', 'Squawk! A big six!'], capture: ['Wing gust, off you go!', 'Blown off the board!'], captured: ['My feathers!', 'Ruffled, not beaten.'], home: ['Landed in the safe nest.', 'Home, sweet branch.'] }],
    ['Northern Cardinal', 'Scout', 'cardinal', 'gust', 'fly', {
      six: ['A lucky six, tweet!', 'Six! Up we go.'], capture: ['Swoosh! Caught you.', 'Quick as a flash!'], captured: ['Oh, my crest!', 'I will be back.'], home: ['Home and singing.', 'Safe in the hedge.'] }],
    ['Red-Tailed Hawk', 'Hunter', 'hawk', 'gust', 'fly', {
      six: ['Six. Eyes on the prize.', 'Soaring on a six.'], capture: ['Talons out. Gotcha!', 'Dive bomb!'], captured: ['Clipped a wing.', 'The hunt goes on.'], home: ['Perched at the summit.', 'Mission complete.'] }],
    ['Crimson Flamingo', 'Dancer', 'flamingo', 'gust', 'fly', {
      six: ['Six! Time to strut.', 'One leg and a six!'], capture: ['Pink power!', 'Flap flap, away!'], captured: ['Wobbly legs!', 'Back on my feet.'], home: ['Dance party at home!', 'Pink and proud.'] }],
  ] },
  { teamId: 'green', teamName: 'Jungle Hop', primaryColor: '#2fb86a', accentColor: '#d6f56b', members: [
    ['Tree Frog', 'Jumper', 'frog', 'leaf', 'run', {
      six: ['Ribbit! Big six!', 'Six! Boing boing!'], capture: ['Leaf splat!', 'Ribbit, you are out!'], captured: ['Croak! Not again.', 'Squished lily pad.'], home: ['Home on my lily pad.', 'Ribbit, safe at last.'] }],
    ['Green Butterfly', 'Glider', 'butterfly', 'leaf', 'fly', {
      six: ['Six! Flutter away!', 'Wings of a six.'], capture: ['Pollen puff, goodbye!', 'A leafy surprise!'], captured: ['My poor wing!', 'Fluttering back.'], home: ['Resting on a flower.', 'Safe in the garden.'] }],
    ['Emerald Beetle', 'Tank', 'beetle', 'leaf', 'run', {
      six: ['Click! A solid six.', 'Six, shell yeah!'], capture: ['Shell bump!', 'Tough as a leaf.'], captured: ['Flipped over!', 'Shell cracked...'], home: ['Tucked in my shell.', 'Home, shiny and safe.'] }],
    ['Grasshopper', 'Sprinter', 'grasshopper', 'leaf', 'run', {
      six: ['Six! Spring loaded!', 'Chirp! Big jump!'], capture: ['Leaf burst, hop away!', 'Springy surprise!'], captured: ['Missed my jump.', 'Chirp... try again.'], home: ['Jumped right home.', 'Chirping at the finish.'] }],
  ] },
  { teamId: 'yellow', teamName: 'Savanna Pride', primaryColor: '#f5b82e', accentColor: '#5a3fd1', members: [
    ['Lion', 'King', 'lion', 'claw', 'run', {
      six: ['ROAR! A royal six!', 'Six for the king!'], capture: ['Claw swipe!', 'The pride wins!'], captured: ['A king bows... briefly.', 'Grr. Who dared?'], home: ['The king is home.', 'Back to the rock.'] }],
    ['Tiger', 'Stalker', 'tiger', 'claw', 'run', {
      six: ['Six! Prowling on.', 'Stripes and sixes.'], capture: ['Pounce! Slash!', 'Out of the shadows!'], captured: ['Spotted in the grass.', 'Even tigers stumble.'], home: ['Slipped home unseen.', 'Quiet finish.'] }],
    ['Cheetah', 'Speedster', 'cheetah', 'claw', 'run', {
      six: ['Six! Zoom zoom!', 'Fastest six on earth.'], capture: ['Too fast for you!', 'Swipe and gone!'], captured: ['Out of breath...', 'Next sprint is mine.'], home: ['First one home!', 'Cheetah wins again.'] }],
    ['Brown Bear', 'Bruiser', 'bear', 'claw', 'run', {
      six: ['Six! Bear hug time.', 'Growl! Big number.'], capture: ['Big paw, big swipe!', 'Bear smash!'], captured: ['Ow, my paw!', 'Bears bounce back.'], home: ['Cosy in the den.', 'Home for a nap.'] }],
  ] },
  { teamId: 'blue', teamName: 'Ocean Tide', primaryColor: '#2f7bf5', accentColor: '#8be9ff', members: [
    ['Dolphin', 'Swimmer', 'dolphin', 'splash', 'swim', {
      six: ['Six! Jumping the waves!', 'Click click, a six!'], capture: ['Splash wave!', 'Surf is up, you are out!'], captured: ['Washed away!', 'Back to the deep.'], home: ['Home in the lagoon.', 'Splash! Safe at last.'] }],
    ['Orca', 'Hunter', 'orca', 'splash', 'swim', {
      six: ['Six! Dive deep.', 'The pod is proud.'], capture: ['Tail slap, big wave!', 'Orca breach!'], captured: ['Beached for a moment.', 'The tide will turn.'], home: ['Back with the pod.', 'Safe in deep water.'] }],
    ['Sea Turtle', 'Navigator', 'turtle', 'splash', 'swim', {
      six: ['Six! Slow and steady.', 'Even I hurry on a six.'], capture: ['Shell splash!', 'Slow, but sure.'], captured: ['Rolled by a wave.', 'I will paddle back.'], home: ['Home on the warm sand.', 'Slowly safe.'] }],
    ['Manta Ray', 'Glider', 'manta', 'splash', 'swim', {
      six: ['Six! Gliding away.', 'Wings of the sea!'], capture: ['Wave flap!', 'Swept away!'], captured: ['Caught in the current.', 'Gliding back soon.'], home: ['Floating home.', 'Safe in the blue.'] }],
  ] },
];

const out = {
  version: 1,
  packName: 'Wildlife & Aquatic',
  teams: TEAMS.map((t) => ({
    teamId: t.teamId,
    teamName: t.teamName,
    primaryColor: t.primaryColor,
    accentColor: t.accentColor,
    members: t.members.map(([name, role, animal, power, move, lines], i) => ({
      id: `${t.teamId}-${i + 1}`,
      name,
      role,
      animal,
      power,
      move,
      avatar: `avatars/${t.teamId}-${i + 1}.png`,
      lines: { rollSix: lines.six, capture: lines.capture, captured: lines.captured, home: lines.home },
    })),
  })),
};

// every line must fit the in-game speech bubble (see MAX_LINE in src/pack.js)
for (const t of out.teams)
  for (const m of t.members)
    for (const [k, list] of Object.entries(m.lines))
      for (const s of list) if (s.length > 34) throw new Error(`${m.name} ${k}: "${s}" is ${s.length} characters`);

await mkdir(path.join(dir, 'avatars'), { recursive: true });
await writeFile(path.join(dir, 'teams.json'), JSON.stringify(out, null, 2) + '\n');
console.log('wrote', path.join(dir, 'teams.json'), '-', out.teams.length * 4, 'animals');
