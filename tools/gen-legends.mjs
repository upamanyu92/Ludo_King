// Writes the Hero Legends pack: public/themes/hero-legends/ (teams.json + 20 SVGs).
// Sixteen original heroes. Names, costumes and faces are our own designs.
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'themes', 'hero-legends');
const INK = '#1d1233';

// gear: how the hero looks. power: the capture effect they use.
const TEAMS = [
  { teamId: 'red', teamName: 'Steel Vanguard', primaryColor: '#e5384f', accentColor: '#ffd166', members: [
    ['Arc Marshal', 'Leader / Tech', 'blast', 'helm', '#c6d0e4', '#2b1a14', {
      six: ['Power at one hundred!', 'Six! Systems green.'], capture: ['Arc blast, direct hit!', 'Target neutralised.'], captured: ['Armour breached!', 'Rerouting power...'], home: ['Base secured.', 'Mission accomplished.'] }],
    ['Bastion Prime', 'Tactician / Shield', 'shock', 'cap', '#e2b98f', '#3a2a1a', {
      six: ['Plan is working.', 'Six! Hold formation.'], capture: ['Shield wall!', 'Outflanked!'], captured: ['Fall back!', 'Regroup, team!'], home: ['Line held.', 'Safe and sound.'] }],
    ['Stormhammer', 'Heavy / Lightning', 'lightning', 'crest', '#f1cfa6', '#e9d27a', {
      six: ['By the sky, six!', 'Thunder rolls!'], capture: ['Feel the thunder!', 'Struck down!'], captured: ['A mighty blow!', 'I have been humbled.'], home: ['To the hall!', 'Home at last!'] }],
    ['Gargantus', 'Tank / Smash', 'shock', 'brute', '#9ba6bd', '#222', {
      six: ['SIX! GARGANTUS HAPPY!', 'Big number!'], capture: ['SMASH!', 'Gargantus squish!'], captured: ['Ow! Gargantus angry!', 'Grr...'], home: ['Gargantus home!', 'Nap time.'] }],
  ] },
  { teamId: 'blue', teamName: 'Wild Talents', primaryColor: '#2f7bf5', accentColor: '#8be9ff', members: [
    ['Razorback', 'Striker / Claws', 'slash', 'claws', '#d9a577', '#4a3320', {
      six: ['Sharp roll!', 'Six! Snikt-snack.'], capture: ['Sliced!', 'Claws out, you are out!'], captured: ['Just a scratch.', 'Heals fast, hurts more.'], home: ['Back to the den.', 'Sheathed and safe.'] }],
    ['Captain Visor', 'Leader / Optic Blast', 'blast', 'visor', '#f3cfa8', '#6b3a1c', {
      six: ['Good vision, good roll!', 'Six! Eyes front.'], capture: ['Beam on target!', 'Focus fire!'], captured: ['Visor cracked!', 'Seeing stars.'], home: ['Squad is home.', 'Eyes on the finish!'] }],
    ['Gale Queen', 'Elemental / Lightning', 'lightning', 'storm', '#8a5636', '#f2f4ff', {
      six: ['The winds favour me!', 'Six! Storm rising.'], capture: ['Struck by lightning!', 'Blown away!'], captured: ['Clouds darken.', 'The sky weeps.'], home: ['Calm skies ahead.', 'Return to the clouds.'] }],
    ['Psyra', 'Telekinetic / Firebird', 'psychic', 'psy', '#f6dcc3', '#d9541e', {
      six: ['I saw that six coming.', 'Mind over dice.'], capture: ['Mind blast!', 'Thrown across the board!'], captured: ['My thoughts scatter...', 'Phoenix will rise.'], home: ['Reborn at home!', 'Peace of mind.'] }],
  ] },
  { teamId: 'green', teamName: 'Star Rovers', primaryColor: '#2fb86a', accentColor: '#d6f56b', members: [
    ['Cosmo Rogue', 'Leader / Blasters', 'blast', 'bandit', '#e2b98f', '#5a3118', {
      six: ['Lucky six, baby!', 'Six! Cue the music.'], capture: ['Pew pew!', 'Blasted outta here!'], captured: ['Plan B, folks!', 'Ow, my dignity!'], home: ['Dance party at home!', 'Nailed it.'] }],
    ['Sable Edge', 'Striker / Blade', 'slash', 'blade', '#a98bd1', '#1c1f2e', {
      six: ['As expected.', 'Six. Precise.'], capture: ['One clean cut.', 'Edge wins.'], captured: ['A wound. Nothing more.', 'I will return.'], home: ['Mission done.', 'Silent finish.'] }],
    ['Timberon', 'Tank / Roots', 'roots', 'bark', '#8a5a36', '#4fa04a', {
      six: ['I am six!', 'Timber! Six!'], capture: ['I am rooted!', 'Branch slam!'], captured: ['I am... sap.', 'Leaf me alone...'], home: ['I am home.', 'Planted at last.'] }],
    ['Fuse', 'Tech / Explosives', 'blast', 'hardhat', '#c98f65', '#7a2b2b', {
      six: ['Boom! A six!', 'Counting down to six!'], capture: ['Kaboom!', 'Surprise delivery!'], captured: ['Short fuse!', 'That was not in the plan!'], home: ['Nothing exploded!', 'Safe and sparkly.'] }],
  ] },
  { teamId: 'yellow', teamName: 'Spark Street Crew', primaryColor: '#f5b82e', accentColor: '#5a3fd1', members: [
    ['Silkrunner', 'Agile / Webs', 'web', 'webmask', '#f3cfa8', '#2b1a14', {
      six: ['Swinging in with a six!', 'Six! Thwip!'], capture: ['Caught in my web!', 'Stuck on you!'], captured: ['Tangled up!', 'Web snapped!'], home: ['Home sweet rooftop.', 'Swung home!'] }],
    ['Nightstitch', 'Stealth / Venom Strike', 'venom', 'ninja', '#8a5636', '#1c1f2e', {
      six: ['Silent six.', 'You never saw it.'], capture: ['Venom strike!', 'Shadow sting!'], captured: ['Spotted!', 'Cover blown.'], home: ['Vanished home.', 'Back in the shadows.'] }],
    ['Cinder Kid', 'Striker / Flame', 'flame', 'flamehair', '#f6dcc3', '#ff7a1f', {
      six: ['Flame on, six!', 'Six! Hot streak!'], capture: ['Burn bright!', 'Too hot to handle!'], captured: ['Fizzled out...', 'Doused!'], home: ['Warm welcome!', 'Fully fired up!'] }],
    ['Rockjaw', 'Tank / Clobber', 'shock', 'rock', '#8e8a99', '#222', {
      six: ['It is clobbering time, six!', 'Solid six.'], capture: ['Clobbered!', 'Rock and roll!'], captured: ['Ow, my pebbles!', 'Cracked...'], home: ['Rock solid finish.', 'Home, grumbling.'] }],
  ] },
];

// how each hero hurries on a 6 (walk is used for the rest): run, fly or swim
const MOVES = {
  'Arc Marshal': 'fly', 'Bastion Prime': 'run', Stormhammer: 'fly', Gargantus: 'run',
  Razorback: 'run', 'Captain Visor': 'run', 'Gale Queen': 'fly', Psyra: 'fly',
  'Cosmo Rogue': 'fly', 'Sable Edge': 'run', Timberon: 'run', Fuse: 'fly',
  Silkrunner: 'run', Nightstitch: 'run', 'Cinder Kid': 'fly', Rockjaw: 'run',
};

const mix = (a, b, t) => {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const x = p(a), y = p(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
const lighten = (h, t) => mix(h, '#ffffff', t);
const darken = (h, t) => mix(h, '#000000', t);
const S = (w = 5) => `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;

function star(cx, cy, r, fill) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.45 : r;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`);
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}" ${S(4)}/>`;
}

function emblem(power, accent) {
  const x = 128, y = 228;
  const f = `fill="${accent}" ${S(4)}`;
  switch (power) {
    case 'lightning': return `<path d="M${x + 6} ${y - 22}l-20 24h14l-6 22 22-28h-14z" ${f}/>`;
    case 'blast': return `<circle cx="${x}" cy="${y}" r="17" ${f}/><circle cx="${x}" cy="${y}" r="7" fill="#fff" ${S(3)}/>`;
    case 'slash': return `<path d="M${x - 16} ${y - 18}l12 36M${x - 2} ${y - 20}l12 38M${x + 12} ${y - 18}l12 36" fill="none" stroke="${accent}" stroke-width="7" stroke-linecap="round"/>`;
    case 'flame': return `<path d="M${x} ${y - 22}c10 12 16 16 16 28a16 16 0 0 1-32 0c0-8 4-12 8-16 0 6 4 8 8 8-4-8-2-14 0-20z" ${f}/>`;
    case 'web': return `<path d="M${x - 18} ${y}h36M${x} ${y - 18}v36M${x - 13} ${y - 13}l26 26M${x + 13} ${y - 13}l-26 26" stroke="${accent}" stroke-width="4" stroke-linecap="round"/><circle cx="${x}" cy="${y}" r="10" fill="none" stroke="${accent}" stroke-width="4"/>`;
    case 'roots': return `<path d="M${x} ${y + 20}V${y - 8}M${x} ${y}q-14-4-18-18M${x} ${y - 4}q14-4 18-18" fill="none" stroke="${accent}" stroke-width="7" stroke-linecap="round"/>`;
    case 'psychic': return `<circle cx="${x}" cy="${y}" r="18" fill="none" stroke="${accent}" stroke-width="6"/><circle cx="${x}" cy="${y}" r="6" fill="${accent}"/>`;
    case 'venom': return `<path d="M${x} ${y - 22}c12 16 18 22 18 32a18 18 0 0 1-36 0c0-10 6-16 18-32z" ${f}/>`;
    default: return `<path d="M${x - 18} ${y - 18}h36v20c0 14-10 22-18 26-8-4-18-12-18-26z" ${f}/>`; // shock: shield
  }
}

function eyes(x1, x2, y, o = {}) {
  const rx = o.rx || 11, ry = o.ry || 10;
  const one = (x) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#fff" ${S(4)}/>` +
    (o.glow ? `<circle cx="${x}" cy="${y}" r="${ry - 2}" fill="${o.glow}"/>` : `<circle cx="${x + 2}" cy="${y + 1}" r="5.5" fill="${INK}"/><circle cx="${x + 4}" cy="${y - 1}" r="1.8" fill="#fff"/>`);
  return one(x1) + one(x2);
}

function hero(team, i) {
  const [name, role, power, gear, skin, hair] = team.members[i];
  const main = team.primaryColor, accent = team.accentColor;
  const cy = 118;
  let rx = 48, ry = 54;
  if (gear === 'brute' || gear === 'rock') { rx = 56; ry = 52; }
  const o = [];
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256" role="img" aria-label="${name}, ${role}, ${team.teamName}">`);
  o.push(`<defs><radialGradient id="bg" cx=".5" cy=".3" r=".85"><stop offset="0" stop-color="${lighten(main, 0.5)}"/><stop offset="1" stop-color="${darken(main, 0.5)}"/></radialGradient></defs>`);
  o.push(`<rect width="256" height="256" fill="url(#bg)"/>`);
  const rays = [];
  for (let k = 0; k < 10; k++) {
    const a1 = (k / 10) * Math.PI * 2, a2 = a1 + Math.PI / 20;
    rays.push(`M128 118L${(128 + Math.cos(a1) * 220).toFixed(1)} ${(118 + Math.sin(a1) * 220).toFixed(1)}L${(128 + Math.cos(a2) * 220).toFixed(1)} ${(118 + Math.sin(a2) * 220).toFixed(1)}Z`);
  }
  o.push(`<path d="${rays.join('')}" fill="#fff" opacity=".12"/>`);
  // behind the head
  if (gear === 'psy') o.push(`<circle cx="128" cy="${cy - 4}" r="84" fill="${accent}" opacity=".35"/><circle cx="128" cy="${cy - 4}" r="70" fill="none" stroke="#fff" stroke-width="5" opacity=".6"/>`);
  if (gear === 'crest') o.push(`<path d="M70 ${cy - 10}Q54 ${cy + 40} 66 190L190 190Q202 ${cy + 40} 186 ${cy - 10}Z" fill="${hair}" ${S()}/>`);
  if (gear === 'storm') o.push(`<path d="M66 ${cy - 6}Q40 ${cy + 50} 56 200L200 200Q216 ${cy + 50} 190 ${cy - 6}Z" fill="${hair}" ${S()}/>`);
  if (gear === 'psy') o.push(`<path d="M68 ${cy - 8}Q36 ${cy + 40} 60 196Q92 170 100 150L156 150Q164 170 196 196Q220 ${cy + 40} 188 ${cy - 8}Z" fill="${hair}" ${S()}/>`);
  if (gear === 'blade') o.push(`<path d="M168 ${cy - 30}Q226 ${cy - 40} 214 ${cy + 40}Q196 ${cy + 8} 176 ${cy + 4}Z" fill="${hair}" ${S()}/>`);
  if (gear === 'claws') o.push(`<path d="M74 ${cy - 6}L50 ${cy - 44}L86 ${cy - 34}L82 ${cy - 74}L116 ${cy - 52}L128 ${cy - 80}L142 ${cy - 52}L176 ${cy - 74}L172 ${cy - 34}L206 ${cy - 44}L182 ${cy - 6}Z" fill="${hair}" ${S()}/>`);
  if (gear === 'flamehair') o.push(`<path d="M72 ${cy - 10}Q54 ${cy - 52} 82 ${cy - 62}Q84 ${cy - 90} 106 ${cy - 100}Q112 ${cy - 80} 124 ${cy - 94}Q130 ${cy - 112} 150 ${cy - 106}Q150 ${cy - 80} 168 ${cy - 78}Q192 ${cy - 56} 184 ${cy - 10}Z" fill="${hair}" ${S()}/><path d="M92 ${cy - 24}Q108 ${cy - 66} 128 ${cy - 44}Q140 ${cy - 72} 162 ${cy - 28}Z" fill="#ffd23f"/>`);
  if (power === 'lightning' && gear === 'crest') o.push('');
  // shoulders and chest
  const wide = gear === 'brute' || gear === 'rock';
  o.push(`<path d="${wide ? 'M-8 256C-8 198 34 182 128 182C222 182 264 198 264 256Z' : 'M16 256C16 206 58 188 128 188C198 188 240 206 240 256Z'}" fill="${main}" ${S()}/>`);
  if (gear === 'bark') o.push(`<path d="M40 256L56 206M96 252L92 200M170 252L174 200M212 256L196 208" stroke="${darken(main, 0.4)}" stroke-width="4" stroke-linecap="round"/>`);
  o.push(`<path d="M96 188 L128 222 L160 188" fill="${accent}" ${S()}/>`);
  o.push(emblem(power, accent));
  o.push(`<rect x="106" y="156" width="44" height="40" rx="14" fill="${darken(skin, 0.14)}" ${S()}/>`);
  if (gear !== 'helm') o.push(`<circle cx="${128 - rx + 2}" cy="${cy + 6}" r="11" fill="${skin}" ${S()}/><circle cx="${128 + rx - 2}" cy="${cy + 6}" r="11" fill="${skin}" ${S()}/>`);
  // head
  o.push(`<ellipse cx="128" cy="${cy}" rx="${rx}" ry="${ry}" fill="${skin}" ${S()}/>`);
  const brow = (c = INK) => `<path d="M94 ${cy - 16}L120 ${cy - 12}M162 ${cy - 16}L136 ${cy - 12}" stroke="${c}" stroke-width="6" stroke-linecap="round"/>`;
  const smile = `<path d="M108 ${cy + 34}Q128 ${cy + 48} 148 ${cy + 34}" fill="none" ${S(5)}/>`;
  const nose = `<path d="M124 ${cy + 16}Q128 ${cy + 22} 132 ${cy + 16}" fill="none" stroke="${darken(skin, 0.35)}" stroke-width="4" stroke-linecap="round"/>`;
  switch (gear) {
    case 'helm':
      o.push(`<path d="M76 ${cy - 4}Q76 ${cy - 66} 128 ${cy - 66}Q180 ${cy - 66} 180 ${cy - 4}L176 ${cy + 40}Q128 ${cy + 66} 80 ${cy + 40}Z" fill="${skin}" ${S()}/>`);
      o.push(`<path d="M90 ${cy - 22}H166L160 ${cy + 4}H96Z" fill="#101828" ${S()}/><path d="M96 ${cy - 14}H160" stroke="${accent}" stroke-width="9" stroke-linecap="round"/>`);
      o.push(`<path d="M104 ${cy + 26}H152" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><circle cx="128" cy="${cy - 52}" r="6" fill="${accent}" ${S(3)}/>`);
      break;
    case 'cap':
      o.push(`<path d="M76 ${cy - 8}Q80 ${cy - 62} 128 ${cy - 62}Q176 ${cy - 62} 180 ${cy - 8}Q128 ${cy - 30} 76 ${cy - 8}Z" fill="${darken(main, 0.5)}" ${S()}/><path d="M80 ${cy - 22}Q128 ${cy - 42} 176 ${cy - 22}" fill="none" stroke="${accent}" stroke-width="8" stroke-linecap="round"/>`);
      o.push(eyes(108, 148, cy + 2), brow(), nose, smile, `<path d="M84 ${cy + 4}Q86 ${cy + 46} 128 ${cy + 66}" fill="none" stroke="${darken(main, 0.5)}" stroke-width="5"/>`);
      break;
    case 'crest':
      o.push(`<path d="M80 ${cy - 6}C76 ${cy - 56} 110 ${cy - 62} 128 ${cy - 62}C146 ${cy - 62} 180 ${cy - 56} 176 ${cy - 6}C160 ${cy - 30} 96 ${cy - 30} 80 ${cy - 6}Z" fill="${hair}" ${S()}/>`);
      o.push(`<path d="M82 ${cy - 30}H174" stroke="${INK}" stroke-width="14" stroke-linecap="round"/><path d="M82 ${cy - 30}H174" stroke="${accent}" stroke-width="8" stroke-linecap="round"/>`);
      o.push(`<path d="M80 ${cy - 30}L52 ${cy - 62}L72 ${cy - 22}ZM176 ${cy - 30}L204 ${cy - 62}L184 ${cy - 22}Z" fill="${accent}" ${S(4)}/>`);
      o.push(eyes(108, 148, cy + 2), brow(), nose, `<path d="M92 ${cy + 28}Q128 ${cy + 76} 164 ${cy + 28}Q128 ${cy + 44} 92 ${cy + 28}Z" fill="${hair}" ${S(4)}/>`);
      break;
    case 'brute':
      o.push(`<path d="M80 ${cy - 22}L176 ${cy - 22}" stroke="${darken(skin, 0.3)}" stroke-width="10" stroke-linecap="round"/>`);
      o.push(eyes(106, 150, cy - 2, { rx: 9, ry: 8 }), `<path d="M88 ${cy - 22}L118 ${cy - 10}M168 ${cy - 22}L138 ${cy - 10}" stroke="${INK}" stroke-width="8" stroke-linecap="round"/>`);
      o.push(`<path d="M100 ${cy + 30}Q128 ${cy + 22} 156 ${cy + 30}L150 ${cy + 46}L106 ${cy + 46}Z" fill="#fff" ${S(4)}/><path d="M114 ${cy + 30}v16M128 ${cy + 28}v18M142 ${cy + 30}v16" stroke="${INK}" stroke-width="3"/>`);
      break;
    case 'claws':
      o.push(`<path d="M76 ${cy - 6}Q128 ${cy - 52} 180 ${cy - 6}Q128 ${cy - 22} 76 ${cy - 6}Z" fill="${hair}" ${S()}/>`);
      o.push(eyes(108, 148, cy + 2, { ry: 8 }), `<path d="M94 ${cy - 14}L120 ${cy - 6}M162 ${cy - 14}L136 ${cy - 6}" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>`);
      o.push(nose, `<path d="M108 ${cy + 36}Q130 ${cy + 46} 152 ${cy + 28}" fill="none" ${S(5)}/><path d="M80 ${cy + 30}l-18 6M80 ${cy + 40}l-20 6" stroke="${hair}" stroke-width="7" stroke-linecap="round"/><path d="M176 ${cy + 30}l18 6M176 ${cy + 40}l20 6" stroke="${hair}" stroke-width="7" stroke-linecap="round"/>`);
      break;
    case 'visor':
      o.push(`<path d="M80 ${cy - 6}Q84 ${cy - 56} 128 ${cy - 56}Q172 ${cy - 56} 176 ${cy - 6}Q128 ${cy - 26} 80 ${cy - 6}Z" fill="${hair}" ${S()}/>`);
      o.push(`<path d="M70 ${cy - 8}H186V${cy + 14}H70Z" fill="#661020" ${S()}/><path d="M84 ${cy}H172" stroke="#ff4d6d" stroke-width="10" stroke-linecap="round"/><path d="M92 ${cy}H120" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".8"/>`);
      o.push(nose, `<path d="M108 ${cy + 36}Q128 ${cy + 46} 148 ${cy + 36}" fill="none" ${S(5)}/>`);
      break;
    case 'storm':
      o.push(`<path d="M80 ${cy - 4}Q84 ${cy - 60} 128 ${cy - 60}Q172 ${cy - 60} 176 ${cy - 4}Q150 ${cy - 34} 128 ${cy - 30}Q106 ${cy - 34} 80 ${cy - 4}Z" fill="${hair}" ${S()}/>`);
      o.push(eyes(108, 148, cy + 2, { glow: '#bfefff' }), brow('#fff'), nose, smile);
      break;
    case 'psy':
      o.push(`<path d="M78 ${cy - 4}Q84 ${cy - 62} 128 ${cy - 62}Q172 ${cy - 62} 178 ${cy - 4}Q150 ${cy - 24} 128 ${cy - 20}Q106 ${cy - 24} 78 ${cy - 4}Z" fill="${hair}" ${S()}/><path d="M128 ${cy - 52}l8 12-8 12-8-12z" fill="${accent}" ${S(3)}/>`);
      o.push(eyes(108, 148, cy + 2, { glow: '#ffcf4d' }), brow(), nose, `<path d="M112 ${cy + 36}Q128 ${cy + 44} 144 ${cy + 36}" fill="none" ${S(5)}/>`);
      break;
    case 'bandit':
      o.push(`<path d="M78 ${cy - 6}Q80 ${cy - 62} 128 ${cy - 62}Q176 ${cy - 62} 178 ${cy - 6}Q128 ${cy - 26} 78 ${cy - 6}Z" fill="${hair}" ${S()}/>`);
      o.push(`<path d="M74 ${cy - 14}H182V${cy + 22}Q128 ${cy + 40} 74 ${cy + 22}Z" fill="#8892a6" ${S()}/>`);
      o.push(`<ellipse cx="106" cy="${cy + 2}" rx="12" ry="9" fill="${accent}" ${S(3)}/><ellipse cx="150" cy="${cy + 2}" rx="12" ry="9" fill="${accent}" ${S(3)}/>`);
      o.push(`<path d="M106 ${cy + 44}Q128 ${cy + 58} 150 ${cy + 44}" fill="none" ${S(5)}/>`);
      break;
    case 'blade':
      o.push(`<path d="M80 ${cy - 4}Q86 ${cy - 62} 140 ${cy - 58}Q176 ${cy - 54} 176 ${cy - 4}Q136 ${cy - 34} 80 ${cy - 4}Z" fill="${hair}" ${S()}/>`);
      o.push(eyes(108, 148, cy + 4, { ry: 7 }), `<path d="M94 ${cy - 10}L120 ${cy - 2}M162 ${cy - 10}L136 ${cy - 2}" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>`);
      o.push(`<path d="M92 ${cy + 8}l16 4M92 ${cy + 18}l16 2M164 ${cy + 8}l-16 4M164 ${cy + 18}l-16 2" stroke="${darken(skin, 0.35)}" stroke-width="4" stroke-linecap="round"/>`, nose, `<path d="M112 ${cy + 38}H144" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`);
      break;
    case 'bark':
      o.push(`<path d="M86 ${cy - 24}L74 ${cy - 62}L102 ${cy - 44}L112 ${cy - 78}L128 ${cy - 48}L144 ${cy - 78}L154 ${cy - 44}L182 ${cy - 62}L170 ${cy - 24}Q128 ${cy - 44} 86 ${cy - 24}Z" fill="${hair}" ${S()}/>`);
      o.push(`<path d="M90 ${cy - 10}v18M168 ${cy + 4}v22M110 ${cy + 40}l10 10M150 ${cy + 36}l-8 12" stroke="${darken(skin, 0.4)}" stroke-width="4" stroke-linecap="round"/>`);
      o.push(eyes(108, 148, cy + 4, { rx: 10, ry: 11 }), nose, `<path d="M110 ${cy + 36}Q128 ${cy + 46} 146 ${cy + 36}" fill="none" ${S(5)}/>`);
      break;
    case 'hardhat':
      o.push(`<path d="M72 ${cy - 4}Q74 ${cy - 66} 128 ${cy - 66}Q182 ${cy - 66} 184 ${cy - 4}Z" fill="#ff9a2e" ${S()}/><path d="M64 ${cy - 4}H192" stroke="${INK}" stroke-width="12" stroke-linecap="round"/><path d="M64 ${cy - 4}H192" stroke="#ffb95e" stroke-width="6" stroke-linecap="round"/><circle cx="128" cy="${cy - 40}" r="11" fill="#fff6a8" ${S(4)}/>`);
      o.push(`<circle cx="106" cy="${cy + 12}" r="17" fill="#2a3040" ${S(4)}/><circle cx="150" cy="${cy + 12}" r="17" fill="#2a3040" ${S(4)}/><circle cx="106" cy="${cy + 12}" r="11" fill="${accent}"/><circle cx="150" cy="${cy + 12}" r="11" fill="${accent}"/><circle cx="108" cy="${cy + 13}" r="4" fill="${INK}"/><circle cx="152" cy="${cy + 13}" r="4" fill="${INK}"/>`);
      o.push(`<path d="M108 ${cy + 44}Q128 ${cy + 58} 148 ${cy + 44}" fill="none" ${S(5)}/>`);
      break;
    case 'webmask':
      o.push(`<path d="M76 ${cy + 2}Q72 ${cy - 62} 128 ${cy - 62}Q184 ${cy - 62} 180 ${cy + 2}Q184 ${cy + 52} 128 ${cy + 60}Q72 ${cy + 52} 76 ${cy + 2}Z" fill="${main}" ${S()}/>`);
      o.push(`<path d="M128 ${cy - 60}V${cy + 58}M80 ${cy - 24}Q128 ${cy - 10} 176 ${cy - 24}M76 ${cy + 8}Q128 ${cy + 22} 180 ${cy + 8}M86 ${cy + 36}Q128 ${cy + 48} 170 ${cy + 36}" fill="none" stroke="${darken(main, 0.4)}" stroke-width="3"/>`);
      o.push(`<path d="M86 ${cy - 6}L114 ${cy + 4}L108 ${cy + 18}L84 ${cy + 8}ZM170 ${cy - 6}L142 ${cy + 4}L148 ${cy + 18}L172 ${cy + 8}Z" fill="${accent}" ${S(4)}/>`);
      break;
    case 'ninja':
      o.push(`<path d="M72 ${cy + 6}Q68 ${cy - 66} 128 ${cy - 66}Q188 ${cy - 66} 184 ${cy + 6}Q184 ${cy + 60} 128 ${cy + 64}Q72 ${cy + 60} 72 ${cy + 6}Z" fill="#241c3a" ${S()}/>`);
      o.push(`<path d="M84 ${cy - 8}Q128 ${cy - 24} 172 ${cy - 8}L168 ${cy + 16}Q128 ${cy + 4} 88 ${cy + 16}Z" fill="${skin}" ${S(4)}/>`);
      o.push(`<ellipse cx="108" cy="${cy + 2}" rx="11" ry="6" fill="#d6a6ff"/><ellipse cx="148" cy="${cy + 2}" rx="11" ry="6" fill="#d6a6ff"/><path d="M96 ${cy - 8}L120 ${cy}M160 ${cy - 8}L136 ${cy}" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`);
      o.push(`<path d="M120 ${cy + 40}q8 14 8 26 8-12 8-26" fill="#9be85a" ${S(3)}/>`);
      break;
    case 'flamehair':
      o.push(eyes(108, 148, cy + 4), brow(), `<circle cx="96" cy="${cy + 22}" r="2.6" fill="${darken(skin, 0.3)}"/><circle cx="106" cy="${cy + 26}" r="2.6" fill="${darken(skin, 0.3)}"/><circle cx="150" cy="${cy + 26}" r="2.6" fill="${darken(skin, 0.3)}"/><circle cx="160" cy="${cy + 22}" r="2.6" fill="${darken(skin, 0.3)}"/>`, nose, `<path d="M106 ${cy + 36}Q128 ${cy + 54} 150 ${cy + 36}Q128 ${cy + 42} 106 ${cy + 36}Z" fill="#fff" ${S(4)}/>`);
      break;
    case 'rock':
      o.push(`<path d="M74 ${cy - 20}L96 ${cy - 34}L120 ${cy - 24}L140 ${cy - 36}L164 ${cy - 24}L184 ${cy - 18}" fill="none" stroke="${darken(skin, 0.4)}" stroke-width="5" stroke-linejoin="round"/><path d="M96 ${cy + 40}l14-12 10 10M160 ${cy + 6}l12 14-10 8" fill="none" stroke="${darken(skin, 0.45)}" stroke-width="4" stroke-linecap="round"/>`);
      o.push(eyes(106, 150, cy - 2, { rx: 10, ry: 9 }), `<path d="M88 ${cy - 22}L118 ${cy - 10}M168 ${cy - 22}L138 ${cy - 10}" stroke="${INK}" stroke-width="9" stroke-linecap="round"/>`, `<path d="M104 ${cy + 36}Q128 ${cy + 30} 152 ${cy + 36}" fill="none" ${S(6)}/>`);
      break;
    default:
      o.push(eyes(108, 148, cy + 2), brow(), nose, smile);
  }
  o.push('</svg>');
  return o.join('\n');
}

function logo(team) {
  const main = team.primaryColor;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="${team.teamName} logo">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${lighten(main, 0.4)}"/><stop offset="1" stop-color="${darken(main, 0.3)}"/></linearGradient></defs>
<circle cx="64" cy="64" r="54" fill="url(#g)" ${S(6)}/>
${star(64, 64, 32, team.accentColor)}
</svg>`;
}

await mkdir(path.join(dir, 'avatars'), { recursive: true });
for (const t of TEAMS) {
  for (let i = 0; i < 4; i++) await writeFile(path.join(dir, 'avatars', `${t.teamId}-${i + 1}.svg`), hero(t, i) + '\n');
  await writeFile(path.join(dir, 'avatars', `logo-${t.teamId}.svg`), logo(t) + '\n');
}
const json = {
  version: 1,
  packName: 'Hero Legends',
  teams: TEAMS.map((t) => ({
    teamId: t.teamId, teamName: t.teamName, primaryColor: t.primaryColor, accentColor: t.accentColor, teamLogo: `avatars/logo-${t.teamId}.svg`,
    members: t.members.map(([name, role, power, , , , lines], i) => ({
      id: `${t.teamId}-${i + 1}`, name, role, power, move: MOVES[name], avatar: `avatars/${t.teamId}-${i + 1}.svg`,
      lines: { rollSix: lines.six, capture: lines.capture, captured: lines.captured, home: lines.home },
    })),
  })),
};
await writeFile(path.join(dir, 'teams.json'), JSON.stringify(json, null, 2) + '\n');
console.log('Hero Legends pack written to', dir);
