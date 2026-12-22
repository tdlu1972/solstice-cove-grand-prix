// Player input: keyboard, gamepad and on-screen touch/mouse buttons merged into one driving state,
// plus edge-triggered actions (use item, pause, restart, mute, music).

const KEYS = {
  throttle: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  drift: ['ShiftLeft', 'ShiftRight', 'Space'],
};
const ACTIONS = {
  item: ['KeyE', 'Enter', 'KeyX', 'KeyF', 'NumpadEnter'],
  pause: ['KeyP', 'Escape'],
  restart: ['KeyR'],
  mute: ['KeyM'],
  music: ['KeyN'],
};

export class Input {
  constructor() {
    this.down = new Set();
    this.queue = [];
    this.touch = { throttle: false, brake: false, left: false, right: false, drift: false };
    this.onAnyGesture = null;
    this.gpItemWas = false;
    this.gpPauseWas = false;
    addEventListener('keydown', (e) => {
      if (e.repeat) { if (this.isGameKey(e.code)) e.preventDefault(); return; }
      this.down.add(e.code);
      for (const [a, codes] of Object.entries(ACTIONS)) if (codes.includes(e.code)) this.queue.push(a);
      if (this.isGameKey(e.code)) e.preventDefault();
      this.onAnyGesture?.();
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
    addEventListener('pointerdown', () => this.onAnyGesture?.());
  }

  isGameKey(code) {
    return Object.values(KEYS).some((c) => c.includes(code)) || Object.values(ACTIONS).some((c) => c.includes(code));
  }

  held(name) {
    return KEYS[name].some((c) => this.down.has(c)) || this.touch[name];
  }

  /** Bind on-screen buttons: elements with data-touch="throttle|brake|left|right|drift|item". */
  bindTouch(root) {
    for (const el of root.querySelectorAll('[data-touch]')) {
      const name = el.dataset.touch;
      const on = (e) => {
        e.preventDefault();
        el.classList.add('on');
        if (name === 'item') this.queue.push('item'); else this.touch[name] = true;
        this.onAnyGesture?.();
      };
      const off = (e) => { e.preventDefault(); el.classList.remove('on'); if (name !== 'item') this.touch[name] = false; };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off);
      el.addEventListener('pointerleave', off);
      el.addEventListener('pointercancel', off);
    }
  }

  /** Current analogue driving state. */
  state() {
    let steer = (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0);
    let throttle = this.held('throttle') ? 1 : 0;
    let brake = this.held('brake') ? 1 : 0;
    let drift = this.held('drift');
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      const ax = gp.axes[0] ?? 0;
      if (Math.abs(ax) > 0.15) steer = Math.max(-1, Math.min(1, ax * 1.2));
      if (gp.buttons[14]?.pressed) steer = -1;
      if (gp.buttons[15]?.pressed) steer = 1;
      throttle = Math.max(throttle, gp.buttons[7]?.value ?? 0, gp.buttons[0]?.pressed ? 1 : 0);
      brake = Math.max(brake, gp.buttons[6]?.value ?? 0, gp.buttons[1]?.pressed ? 1 : 0);
      drift = drift || !!gp.buttons[5]?.pressed || !!gp.buttons[4]?.pressed;
      const itemNow = !!gp.buttons[2]?.pressed || !!gp.buttons[3]?.pressed;
      if (itemNow && !this.gpItemWas) this.queue.push('item');
      this.gpItemWas = itemNow;
      const pauseNow = !!gp.buttons[9]?.pressed;
      if (pauseNow && !this.gpPauseWas) this.queue.push('pause');
      this.gpPauseWas = pauseNow;
    }
    return { throttle, brake, steer, drift, useItem: false };
  }

  /** Drain edge-triggered actions since the last call. */
  actions() {
    const q = this.queue;
    this.queue = [];
    return q;
  }
}
