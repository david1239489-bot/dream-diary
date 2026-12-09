// Controles: teclado + ratón en PC, y joystick + botones táctiles en celular/tablet.

export type Action =
  | 'attack' | 'heavy' | 'jump' | 'dodge' | 'interact' | 'ability' | 'dog' | 'rest'
  | 'inventory' | 'quests' | 'pause' | 'eat' | 'map';

const KEYMAP: Record<string, Action> = {
  Space: 'jump', KeyC: 'dodge', KeyE: 'interact', KeyQ: 'ability', KeyG: 'dog', KeyR: 'rest',
  KeyI: 'inventory', Tab: 'inventory', KeyJ: 'quests', Escape: 'pause', KeyF: 'heavy', KeyH: 'eat', KeyM: 'map',
};

export class Input {
  private keys = new Set<string>();
  private pressed = new Set<Action>();
  blockHeld = false;
  lookDX = 0; lookDY = 0; zoom = 0;
  locked = false;
  readonly touch: boolean;
  private joy = { x: 0, y: 0, id: -1, cx: 0, cy: 0 };
  private touchRun = false;
  private lookTouch = { id: -1, x: 0, y: 0 };
  /** Se pone en false cuando hay un menú abierto. */
  enabled = true;
  onLockChange: (locked: boolean) => void = () => {};

  constructor(private canvas: HTMLCanvasElement, private ui: HTMLElement) {
    this.touch = 'ontouchstart' in window || matchMedia('(pointer: coarse)').matches;
    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.code === 'Tab') e.preventDefault();
      if (!e.repeat) {
        const a = KEYMAP[e.code];
        if (a) this.pressed.add(a);
      }
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.blockHeld = false; });

    canvas.addEventListener('mousedown', (e) => {
      if (this.touch) return;
      if (!this.locked) { if (this.enabled) this.requestLock(); return; }
      if (e.button === 0) this.pressed.add('attack');
      if (e.button === 2) this.blockHeld = true;
    });
    addEventListener('mouseup', (e) => { if (e.button === 2) this.blockHeld = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.lookDX += e.movementX; this.lookDY += e.movementY;
    });
    addEventListener('wheel', (e) => { if (this.enabled) this.zoom += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) this.blockHeld = false;
      this.onLockChange(this.locked);
    });

    if (this.touch) this.buildTouchControls();
  }

  requestLock() {
    if (this.touch) return;
    try {
      const r = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (r && typeof r.catch === 'function') r.catch(() => {});
    } catch { /* el navegador puede negarse; el jugador puede hacer clic otra vez */ }
  }

  exitLock() { if (document.pointerLockElement) document.exitPointerLock(); }

  /** ¿Se pulsó esta acción en este fotograma? (se consume) */
  take(a: Action) {
    if (this.pressed.has(a)) { this.pressed.delete(a); return true; }
    return false;
  }

  press(a: Action) { this.pressed.add(a); }

  /** Llamar al final de cada fotograma. */
  endFrame() {
    this.pressed.clear();
    this.lookDX = 0; this.lookDY = 0; this.zoom = 0;
  }

  get move() {
    let x = 0, y = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    x += this.joy.x; y += this.joy.y;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }

  get run() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchRun;
  }

  get block() { return this.blockHeld || (this.enabled && this.keys.has('KeyV')); }

  // ------------------------------------------------------------ táctil
  private buildTouchControls() {
    const wrap = document.createElement('div');
    wrap.id = 'touch';
    wrap.innerHTML = `
      <div id="joy"><div id="joy-knob"></div></div>
      <div id="tbtns">
        <button data-a="attack" class="big">⚔️</button>
        <button data-a="heavy">💥</button>
        <button data-hold="block">🛡️</button>
        <button data-a="dodge">💨</button>
        <button data-a="jump">⤒</button>
        <button data-a="ability">🌀</button>
        <button data-toggle="run">🏃</button>
        <button data-a="interact" id="t-interact">✋</button>
      </div>`;
    this.ui.appendChild(wrap);
    const joy = wrap.querySelector('#joy') as HTMLElement;
    const knob = wrap.querySelector('#joy-knob') as HTMLElement;
    const R = 55;
    joy.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0];
      const r = joy.getBoundingClientRect();
      this.joy.id = t.identifier; this.joy.cx = r.left + r.width / 2; this.joy.cy = r.top + r.height / 2;
      this.updateJoy(t.clientX, t.clientY, knob, R);
      e.preventDefault();
    }, { passive: false });
    joy.addEventListener('touchmove', (e) => {
      for (const t of Array.from(e.changedTouches)) if (t.identifier === this.joy.id) this.updateJoy(t.clientX, t.clientY, knob, R);
      e.preventDefault();
    }, { passive: false });
    const endJoy = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) if (t.identifier === this.joy.id) {
        this.joy.id = -1; this.joy.x = 0; this.joy.y = 0; knob.style.transform = '';
      }
    };
    joy.addEventListener('touchend', endJoy); joy.addEventListener('touchcancel', endJoy);

    for (const b of Array.from(wrap.querySelectorAll('button'))) {
      const btn = b as HTMLButtonElement;
      btn.addEventListener('touchstart', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (btn.dataset.a) this.pressed.add(btn.dataset.a as Action);
        if (btn.dataset.hold) this.blockHeld = true;
        if (btn.dataset.toggle) { this.touchRun = !this.touchRun; btn.classList.toggle('on', this.touchRun); }
        btn.classList.add('down');
      }, { passive: false });
      const up = () => { if (btn.dataset.hold) this.blockHeld = false; btn.classList.remove('down'); };
      btn.addEventListener('touchend', up); btn.addEventListener('touchcancel', up);
    }

    // Arrastrar en la pantalla gira la cámara
    this.canvas.addEventListener('touchstart', (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (this.lookTouch.id === -1) { this.lookTouch = { id: t.identifier, x: t.clientX, y: t.clientY }; }
      }
    }, { passive: true });
    this.canvas.addEventListener('touchmove', (e) => {
      for (const t of Array.from(e.changedTouches)) if (t.identifier === this.lookTouch.id) {
        this.lookDX += (t.clientX - this.lookTouch.x) * 2.2;
        this.lookDY += (t.clientY - this.lookTouch.y) * 2.2;
        this.lookTouch.x = t.clientX; this.lookTouch.y = t.clientY;
      }
      e.preventDefault();
    }, { passive: false });
    const endLook = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) if (t.identifier === this.lookTouch.id) this.lookTouch.id = -1;
    };
    this.canvas.addEventListener('touchend', endLook); this.canvas.addEventListener('touchcancel', endLook);
  }

  private updateJoy(x: number, y: number, knob: HTMLElement, R: number) {
    let dx = x - this.joy.cx, dy = y - this.joy.cy;
    const l = Math.hypot(dx, dy);
    if (l > R) { dx = (dx / l) * R; dy = (dy / l) * R; }
    this.joy.x = dx / R; this.joy.y = -dy / R;
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  setTouchVisible(v: boolean) {
    const el = document.getElementById('touch');
    if (el) el.style.display = v ? '' : 'none';
  }
}
