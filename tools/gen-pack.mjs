// Writes the placeholder avatars for the Custom Hero Teams pack:
//   public/themes/custom-teams/avatars/red-1.svg .. yellow-4.svg
// Pass --json to also rewrite teams.json (this overwrites your edits).
//
// The heroes are original archetypes (Leader, Tank, Striker, Tech). Replace
// any avatar by dropping a same-named .png or .webp next to it.
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'themes', 'custom-teams');

const TEAMS = [
  {
    teamId: 'red', teamName: 'Crimson Guard', primaryColor: '#e5384f', accentColor: '#ffd166', teamLogo: 'avatars/logo-red.svg',
    members: [
      ['Captain Blaze', 'Leader', {
        six: ['Blaze it up!', 'Six! Fall in!'], capture: ['Stand down!', 'Guard breaks through!'], captured: ['Regroup!', 'Not on my watch...'], home: ['Mission complete!', 'Guard secured!'],
      }],
      ['Bulwark', 'Tank', {
        six: ['Full steam!', 'Six, no sweat.'], capture: ['Wall of red!', 'Bonk!'], captured: ['I felt that.', 'Dented...'], home: ['Safe behind the wall!', 'Home sweet home!'],
      }],
      ['Scarlet Dash', 'Striker', {
        six: ['Too fast!', 'Six! Catch me!'], capture: ['Gotcha!', 'Zip, zap!'], captured: ['Slowed down!', 'Ow, my pride!'], home: ['First one back!', 'Dash complete!'],
      }],
      ['Circuit', 'Tech', {
        six: ['Lucky number detected.', 'Six confirmed.'], capture: ['Target erased.', 'System override!'], captured: ['Rebooting...', 'Glitch!'], home: ['Upload complete.', 'Docked.'],
      }],
    ],
  },
  {
    teamId: 'blue', teamName: 'Azure Vanguard', primaryColor: '#2f7bf5', accentColor: '#8be9ff', teamLogo: 'avatars/logo-blue.svg',
    members: [
      ['Admiral Tide', 'Leader', {
        six: ['The tide turns!', 'Six! Full sail!'], capture: ['Overboard!', 'Wave goodbye!'], captured: ['Man overboard!', 'We will return.'], home: ['Harbour reached!', 'Fleet is home!'],
      }],
      ['Anchor', 'Tank', {
        six: ['Heavy luck!', 'Six, steady.'], capture: ['Dropped anchor!', 'Splash!'], captured: ['Sinking...', 'Cracked the hull.'], home: ['Anchored at last.', 'Solid landing.'],
      }],
      ['Riptide', 'Striker', {
        six: ['Surging ahead!', 'Six! Ride it!'], capture: ['Swept away!', 'Cowabunga!'], captured: ['Washed up...', 'Drained!'], home: ['Shore break!', 'Surf is up, I am in!'],
      }],
      ['Sonar', 'Tech', {
        six: ['Ping! Six.', 'Signal strong.'], capture: ['Contact lost!', 'Pinged and gone.'], captured: ['Signal dropped...', 'Static!'], home: ['Course locked in.', 'Transmission received.'],
      }],
    ],
  },
  {
    teamId: 'green', teamName: 'Emerald Squad', primaryColor: '#2fb86a', accentColor: '#d6f56b', teamLogo: 'avatars/logo-green.svg',
    members: [
      ['Warden Fern', 'Leader', {
        six: ['Nature approves!', 'Six! Grow!'], capture: ['Rooted out!', 'Branch off!'], captured: ['Uprooted!', 'The forest remembers.'], home: ['Back to the grove!', 'Canopy secured!'],
      }],
      ['Boulder', 'Tank', {
        six: ['Rolling six!', 'Rock steady.'], capture: ['Rockslide!', 'Crunch!'], captured: ['Chipped...', 'Cracks show.'], home: ['Settled in.', 'Rock solid finish!'],
      }],
      ['Viper', 'Striker', {
        six: ['Sssix!', 'Strike fast!'], capture: ['Sssnap!', 'Venom delivered!'], captured: ['Shed my skin...', 'Hisss!'], home: ['Slithered home.', 'Den reached!'],
      }],
      ['Patch', 'Tech', {
        six: ['Patch applied: six!', 'Bug-free six.'], capture: ['Deleted that bug.', 'Compiled and crushed!'], captured: ['Crash detected.', 'Needs a patch...'], home: ['Deployed!', 'Build passed.'],
      }],
    ],
  },
  {
    teamId: 'yellow', teamName: 'Golden Strike', primaryColor: '#f5b82e', accentColor: '#5a3fd1', teamLogo: 'avatars/logo-yellow.svg',
    members: [
      ['Marshal Gleam', 'Leader', {
        six: ['Shine bright!', 'Six! Onward!'], capture: ['Out of the light!', 'Strike one!'], captured: ['Dimmed...', 'We rise again.'], home: ['Gold standard!', 'Victory lap!'],
      }],
      ['Gong', 'Tank', {
        six: ['BONG! Six!', 'Big roll!'], capture: ['Gong show!', 'Clang!'], captured: ['Ringing ears...', 'Dong...'], home: ['Resounding finish!', 'Home, bong.'],
      }],
      ['Flare', 'Striker', {
        six: ['Spark of six!', 'Flare up!'], capture: ['Scorched!', 'Flash and gone!'], captured: ['Fizzled...', 'Burnt out!'], home: ['Blazing home!', 'Landed in a flash.'],
      }],
      ['Volt', 'Tech', {
        six: ['Charged six!', 'Power surge!'], capture: ['Short circuit!', 'Zap!'], captured: ['Power cut...', 'Blown fuse.'], home: ['Fully charged!', 'Grid connected.'],
      }],
    ],
  },
];

const SKIN = ['#f3cfa8', '#d9a577', '#b57a50', '#8a5636', '#f6dcc3'];
const HAIR = ['#2b1a14', '#5a3118', '#1c1f2e', '#c0762a', '#e9d27a', '#7a2b2b'];

const mix = (a, b, t) => {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const x = p(a), y = p(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
const lighten = (h, t) => mix(h, '#ffffff', t);
const darken = (h, t) => mix(h, '#000000', t);
// what each role does to the one it captures (see POWERS in src/pack.js)
const POWER_BY_ROLE = { Leader: 'blast', Tank: 'shock', Striker: 'slash', Tech: 'lightning' };
const INK = '#1d1233';

function star(cx, cy, r, fill) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.45 : r;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`);
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`;
}

function emblem(role, accent) {
  const x = 128, y = 228;
  if (role === 'Leader') return star(x, y, 20, accent);
  if (role === 'Tank') return `<path d="M${x - 18} ${y - 18}h36v20c0 14-10 22-18 26-8-4-18-12-18-26z" fill="${accent}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`;
  if (role === 'Striker') return `<path d="M${x + 6} ${y - 22}l-20 24h14l-6 22 22-28h-14z" fill="${accent}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`;
  return `<path d="M${x} ${y - 20}l18 10v20l-18 10-18-10v-20z" fill="${accent}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><circle cx="${x}" cy="${y}" r="6" fill="${INK}"/>`;
}

function avatar(team, index) {
  const [, role] = team.members[index];
  const main = team.primaryColor;
  const accent = team.accentColor;
  const t = TEAMS.indexOf(team);
  const skin = SKIN[(t * 2 + index * 3) % SKIN.length];
  const hair = HAIR[(t * 3 + index * 2 + 1) % HAIR.length];
  const suit = main;
  const dark = darken(main, 0.35);
  const wide = role === 'Tank';
  const headRx = wide ? 54 : 48;
  const headRy = wide ? 52 : 54;
  const cy = 118;
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256" role="img" aria-label="${team.members[index][0]}, ${role} of ${team.teamName}">`);
  out.push(`<defs><radialGradient id="bg" cx=".5" cy=".3" r=".85"><stop offset="0" stop-color="${lighten(main, 0.55)}"/><stop offset="1" stop-color="${darken(main, 0.45)}"/></radialGradient></defs>`);
  out.push(`<rect width="256" height="256" fill="url(#bg)"/>`);
  // action rays
  const rays = [];
  for (let i = 0; i < 12; i++) {
    const a1 = (i / 12) * Math.PI * 2;
    const a2 = a1 + Math.PI / 24;
    rays.push(`M128 118L${(128 + Math.cos(a1) * 220).toFixed(1)} ${(118 + Math.sin(a1) * 220).toFixed(1)}L${(128 + Math.cos(a2) * 220).toFixed(1)} ${(118 + Math.sin(a2) * 220).toFixed(1)}Z`);
  }
  out.push(`<path d="${rays.join('')}" fill="#fff" opacity=".12"/>`);
  // cape
  if (role === 'Leader') out.push(`<path d="M30 256 L52 168 Q128 214 204 168 L226 256Z" fill="${accent}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`);
  // shoulders
  const sh = wide
    ? 'M-6 256C-6 200 36 184 128 184C220 184 262 200 262 256Z'
    : 'M16 256C16 206 58 188 128 188C198 188 240 206 240 256Z';
  out.push(`<path d="${sh}" fill="${suit}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`);
  out.push(`<path d="M${wide ? 24 : 40} 256C${wide ? 30 : 44} 222 70 204 128 204" fill="none" stroke="${lighten(main, 0.4)}" stroke-width="5" stroke-linecap="round" opacity=".7"/>`);
  out.push(`<path d="M96 188 L128 222 L160 188" fill="${accent}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`);
  out.push(emblem(role, accent));
  // neck
  out.push(`<rect x="106" y="156" width="44" height="40" rx="14" fill="${darken(skin, 0.12)}" stroke="${INK}" stroke-width="5"/>`);
  // ears
  out.push(`<circle cx="${128 - headRx + 2}" cy="${cy + 6}" r="11" fill="${skin}" stroke="${INK}" stroke-width="5"/><circle cx="${128 + headRx - 2}" cy="${cy + 6}" r="11" fill="${skin}" stroke="${INK}" stroke-width="5"/>`);
  // hair behind head for Leader/Striker
  if (role === 'Striker') out.push(`<path d="M72 96 L58 58 L92 78 L104 38 L128 70 L152 38 L164 78 L198 58 L184 96Z" fill="${hair}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`);
  // head
  out.push(`<ellipse cx="128" cy="${cy}" rx="${headRx}" ry="${headRy}" fill="${skin}" stroke="${INK}" stroke-width="5"/>`);
  // hair front
  if (role === 'Leader') out.push(`<path d="M80 ${cy - 12}C78 66 110 50 142 54C166 58 178 74 176 ${cy - 12}C160 ${cy - 34} 132 ${cy - 40} 104 ${cy - 28}C94 ${cy - 24} 86 ${cy - 18} 80 ${cy - 12}Z" fill="${hair}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`);
  if (role === 'Tank') out.push(`<path d="M76 ${cy - 14}C74 64 100 56 128 56C156 56 182 64 180 ${cy - 14}C166 ${cy - 26} 90 ${cy - 26} 76 ${cy - 14}Z" fill="${hair}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`);
  if (role === 'Tech') out.push(`<path d="M82 ${cy - 16}C80 70 104 58 128 58C152 58 176 70 174 ${cy - 16}C162 ${cy - 34} 94 ${cy - 34} 82 ${cy - 16}Z" fill="${hair}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`);
  // eyes and brows
  const eyeY = cy + 2;
  const eyes = (x) => `<ellipse cx="${x}" cy="${eyeY}" rx="11" ry="${role === 'Striker' ? 8 : 10}" fill="#fff" stroke="${INK}" stroke-width="4"/><circle cx="${x + 2}" cy="${eyeY + 1}" r="5.5" fill="${INK}"/><circle cx="${x + 4}" cy="${eyeY - 1}" r="1.8" fill="#fff"/>`;
  if (role !== 'Tech') {
    out.push(eyes(108), eyes(148));
    out.push(`<path d="M94 ${eyeY - 18}L120 ${eyeY - 14}M162 ${eyeY - 18}L136 ${eyeY - 14}" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>`);
  }
  // role gear
  if (role === 'Tank') out.push(`<path d="M72 ${cy - 22}H184" stroke="${INK}" stroke-width="16" stroke-linecap="round"/><path d="M72 ${cy - 22}H184" stroke="${accent}" stroke-width="9" stroke-linecap="round"/>`);
  if (role === 'Striker') {
    out.push(`<path d="M72 ${eyeY - 12}Q128 ${eyeY - 26} 184 ${eyeY - 12}L196 ${eyeY - 2}Q186 ${eyeY + 16} 160 ${eyeY + 14}Q144 ${eyeY + 4} 128 ${eyeY + 12}Q112 ${eyeY + 4} 96 ${eyeY + 14}Q70 ${eyeY + 16} 60 ${eyeY - 2}Z" fill="${dark}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`);
    out.push(`<ellipse cx="108" cy="${eyeY}" rx="11" ry="6" fill="#fff"/><ellipse cx="148" cy="${eyeY}" rx="11" ry="6" fill="#fff"/><circle cx="110" cy="${eyeY + 1}" r="4" fill="${INK}"/><circle cx="150" cy="${eyeY + 1}" r="4" fill="${INK}"/>`);
    out.push(`<path d="M190 ${eyeY - 6}L226 ${eyeY - 22}L214 ${eyeY + 2}L232 ${eyeY + 8}L196 ${eyeY + 8}Z" fill="${accent}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`);
  }
  if (role === 'Tech') {
    out.push(`<path d="M72 ${eyeY - 2}H184" stroke="${INK}" stroke-width="14" stroke-linecap="round"/><path d="M72 ${eyeY - 2}H184" stroke="${dark}" stroke-width="8" stroke-linecap="round"/>`);
    for (const x of [106, 150]) out.push(`<circle cx="${x}" cy="${eyeY - 2}" r="21" fill="${INK}"/><circle cx="${x}" cy="${eyeY - 2}" r="16" fill="${accent}"/><circle cx="${x + 2}" cy="${eyeY - 1}" r="6" fill="${INK}"/><circle cx="${x - 5}" cy="${eyeY - 9}" r="4" fill="#fff" opacity=".85"/>`);
    out.push(`<path d="M176 ${cy + 4}L196 ${cy - 34}" stroke="${INK}" stroke-width="9" stroke-linecap="round"/><circle cx="197" cy="${cy - 38}" r="8" fill="${accent}" stroke="${INK}" stroke-width="4"/>`);
  }
  // nose and mouth
  out.push(`<path d="M124 ${cy + 16}Q128 ${cy + 22} 132 ${cy + 16}" fill="none" stroke="${darken(skin, 0.35)}" stroke-width="4" stroke-linecap="round"/>`);
  const mouth = {
    Leader: `M104 ${cy + 32}Q128 ${cy + 52} 152 ${cy + 32}Q128 ${cy + 40} 104 ${cy + 32}Z`,
    Tank: `M108 ${cy + 36}Q128 ${cy + 46} 148 ${cy + 36}`,
    Striker: `M108 ${cy + 34}Q130 ${cy + 50} 154 ${cy + 28}`,
    Tech: `M110 ${cy + 36}Q128 ${cy + 46} 146 ${cy + 36}`,
  }[role];
  out.push(role === 'Leader'
    ? `<path d="${mouth}" fill="#fff" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`
    : `<path d="${mouth}" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`);
  out.push('</svg>');
  return out.join('\n');
}

function logo(team) {
  const main = team.primaryColor;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="${team.teamName} logo">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${lighten(main, 0.4)}"/><stop offset="1" stop-color="${darken(main, 0.3)}"/></linearGradient></defs>
<path d="M64 8 112 24v38c0 28-20 50-48 58C36 112 16 90 16 62V24Z" fill="url(#g)" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>
${star(64, 62, 30, team.accentColor)}
</svg>`;
}

await mkdir(path.join(dir, 'avatars'), { recursive: true });
for (const team of TEAMS) {
  for (let i = 0; i < 4; i++) await writeFile(path.join(dir, 'avatars', `${team.teamId}-${i + 1}.svg`), avatar(team, i) + '\n');
  await writeFile(path.join(dir, 'avatars', `logo-${team.teamId}.svg`), logo(team) + '\n');
}
if (process.argv.includes('--json')) {
  const json = {
    version: 1,
    packName: 'Custom Hero Teams',
    teams: TEAMS.map((t) => ({
      teamId: t.teamId,
      teamName: t.teamName,
      primaryColor: t.primaryColor,
      accentColor: t.accentColor,
      teamLogo: t.teamLogo,
      members: t.members.map(([name, role, lines], i) => ({
        id: `${t.teamId}-${i + 1}`,
        name,
        role,
        avatar: `avatars/${t.teamId}-${i + 1}.svg`,
        power: POWER_BY_ROLE[role],
        lines: { rollSix: lines.six, capture: lines.capture, captured: lines.captured, home: lines.home },
      })),
    })),
  };
  await writeFile(path.join(dir, 'teams.json'), JSON.stringify(json, null, 2) + '\n');
}
console.log('Pack written to', dir);
