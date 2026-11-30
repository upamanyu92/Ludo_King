// A CSS 3D die. One element is shared by all players and is moved into the
// active player's plate.

const PIPS = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

// Cube rotation (x, y degrees) that brings each value to the front.
const FACE = { 1: [0, 0], 2: [90, 0], 3: [0, -90], 4: [0, 90], 5: [-90, 0], 6: [0, 180] };
const SIDES = [
  [1, 'front'], [6, 'back'], [3, 'right'], [4, 'left'], [5, 'top'], [2, 'bottom'],
];

export class Dice {
  constructor() {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'dice';
    el.id = 'dice';
    el.setAttribute('aria-label', 'Roll the dice');
    el.innerHTML = '<span class="dice-shadow"></span><span class="dice-body"><span class="dice-tilt"><span class="dice-cube"></span></span></span>';
    const cube = el.querySelector('.dice-cube');
    for (const [value, side] of SIDES) {
      const face = document.createElement('span');
      face.className = `dice-face dice-${side}`;
      for (let i = 0; i < 9; i++) {
        const pip = document.createElement('i');
        if (PIPS[value].includes(i)) pip.className = 'pip';
        face.appendChild(pip);
      }
      cube.appendChild(face);
    }
    this.el = el;
    this.cube = cube;
    this.body = el.querySelector('.dice-body');
    this.value = 1;
    this.rot = [0, 0];
    this.setState('idle');
  }

  /** 'idle' | 'ready' | 'rolling' | 'shown' */
  setState(state) {
    this.el.dataset.state = state;
    this.el.disabled = state !== 'ready';
  }

  mount(slot) {
    if (slot && this.el.parentNode !== slot) slot.appendChild(this.el);
  }

  /** Centre of the die in viewport pixels. */
  centre() {
    const r = this.el.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  }

  /** Tumble and settle on `value`. Resolves when the die has landed. */
  roll(value, ms = 720) {
    this.setState('rolling');
    this.value = value;
    this.el.setAttribute('aria-label', 'Dice');
    const [fx, fy] = FACE[value];
    const from = this.rot;
    const turnsX = 720 + 360 * Math.floor(Math.random() * 2);
    const turnsY = 720 + 360 * Math.floor(Math.random() * 2);
    const to = [fx + turnsX, fy + turnsY];
    const t = (r) => `rotateX(${r[0]}deg) rotateY(${r[1]}deg)`;
    const done = () => {
      this.rot = [fx, fy];
      this.cube.style.transform = t(this.rot);
      this.setState('shown');
      this.el.setAttribute('aria-label', `Dice shows ${value}`);
    };
    if (!this.cube.animate) {
      done();
      return Promise.resolve();
    }
    const spin = this.cube.animate([{ transform: t(from) }, { transform: t(to) }], {
      duration: ms, easing: 'cubic-bezier(.17,.84,.35,1)', fill: 'forwards',
    });
    this.body.animate(
      [
        { transform: 'translateY(0) scale(1)', offset: 0 },
        { transform: 'translateY(-70%) scale(1.12)', offset: 0.28 },
        { transform: 'translateY(0) scale(0.96)', offset: 0.6 },
        { transform: 'translateY(-22%) scale(1.03)', offset: 0.78 },
        { transform: 'translateY(0) scale(1)', offset: 1 },
      ],
      { duration: ms, easing: 'ease-out' }
    );
    return new Promise((resolve) => {
      let settled = false;
      const end = () => {
        if (settled) return;
        settled = true;
        try {
          spin.cancel();
        } catch {
          /* ignore */
        }
        done();
        resolve();
      };
      spin.onfinish = end;
      setTimeout(end, ms + 120);
    });
  }
}
