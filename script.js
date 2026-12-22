(() => {
  'use strict';

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  const VIEW_W = 480;
  const VIEW_H = 270;
  const WORLD_W = 1600;
  const WORLD_H = 1200;

  // --- Áudio 16-bit via Web Audio API ---
  const AudioEngine = (() => {
    let actx = null;
    let muted = false;

    function ensure() {
      if (!actx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) actx = new Ctx();
      }
      if (actx && actx.state === 'suspended') {
        actx.resume().catch(() => {});
      }
      return actx;
    }

    function tone(freq, type, duration, vol = 0.08, slideTo = null, delay = 0) {
      if (muted) return;
      const c = ensure();
      if (!c) return;
      const now = c.currentTime + delay;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    return {
      unlock: ensure,
      toggleMute() {
        muted = !muted;
        return muted;
      },
      isMuted() {
        return muted;
      },
      sword() {
        tone(520, 'square', 0.09, 0.06, 170);
      },
      arrow() {
        tone(760, 'triangle', 0.08, 0.06, 320);
      },
      fireball() {
        tone(280, 'sawtooth', 0.16, 0.07, 95);
      },
      spin() {
        tone(340, 'square', 0.24, 0.07, 780);
      },
      nova() {
        tone(180, 'sawtooth', 0.32, 0.09, 640);
        tone(520, 'triangle', 0.28, 0.07, 1120, 0.06);
      },
      dash() {
        tone(240, 'triangle', 0.11, 0.06, 480);
      },
      hit() {
        tone(150, 'square', 0.08, 0.07, 65);
      },
      hurt() {
        tone(190, 'sawtooth', 0.16, 0.09, 70);
      },
      pickup() {
        tone(660, 'square', 0.07, 0.06, 990);
        tone(990, 'square', 0.08, 0.06, 1320, 0.06);
      },
      chest() {
        tone(440, 'triangle', 0.09, 0.07, null, 0);
        tone(554, 'triangle', 0.09, 0.07, null, 0.08);
        tone(659, 'triangle', 0.16, 0.08, null, 0.16);
      },
      levelUp() {
        const notes = [523, 659, 784, 1046];
        notes.forEach((n, idx) => tone(n, 'square', 0.12, 0.07, null, idx * 0.08));
      },
      bossRoar() {
        tone(120, 'sawtooth', 0.4, 0.1, 55);
      }
    };
  })();

  // --- Gerador de Sprites em Pixel Art ---
  function renderMatrixToCanvas(matrix, palette, scale = 1) {
    const h = matrix.length;
    const w = matrix[0].length;
    const off = document.createElement('canvas');
    off.width = w * scale;
    off.height = h * scale;
    const octx = off.getContext('2d');
    octx.imageSmoothingEnabled = false;

    for (let y = 0; y < h; y++) {
      const row = matrix[y];
      for (let x = 0; x < w; x++) {
        const ch = row[x];
        if (!ch || ch === '.') continue;
        const color = palette[ch];
        if (!color) continue;
        octx.fillStyle = color;
        octx.fillRect(x * scale, y * scale, scale, scale);
      }
    }
    return off;
  }

  const PALETTES = {
    hero: {
      K: '#141824',
      G: '#2da44e',
      D: '#1b6b34',
      L: '#63d471',
      S: '#f6c28b',
      E: '#111827',
      B: '#7c4727',
      Y: '#ffd15c',
      R: '#d62828',
      W: '#f8fafc'
    },
    slimeGreen: {
      K: '#0f291e',
      M: '#38b000',
      L: '#9ef01a',
      D: '#007200',
      W: '#ffffff',
      E: '#081c15'
    },
    slimeBlue: {
      K: '#0c1f38',
      M: '#0096c7',
      L: '#90e0ef',
      D: '#023e8a',
      W: '#ffffff',
      E: '#061324'
    },
    goblin: {
      K: '#1f0d12',
      M: '#d62828',
      L: '#f77f00',
      D: '#8b1e24',
      S: '#f4a261',
      Y: '#ffd166',
      E: '#fff3b0'
    },
    golem: {
      K: '#160b24',
      P: '#7209b7',
      L: '#f72585',
      C: '#4cc9f0',
      D: '#3a0ca3',
      W: '#ffffff',
      G: '#b5179e'
    },
    bush: {
      K: '#0d2415',
      D: '#1a5e2a',
      M: '#2d933c',
      L: '#74c69d',
      F: '#ff758f'
    },
    tree: {
      K: '#102116',
      T: '#6f4518',
      TD: '#432818',
      D: '#1b5e20',
      M: '#2e7d32',
      L: '#66bb6a'
    },
    chestClosed: {
      K: '#1c1108',
      W: '#9c5a25',
      D: '#693812',
      Y: '#ffd15c',
      O: '#fff3b0'
    },
    chestOpen: {
      K: '#1c1108',
      W: '#7f481c',
      D: '#4e290d',
      Y: '#d4a017',
      I: '#2b1d12',
      G: '#9ef01a'
    }
  };

  const HERO_DOWN_A = [
    '....KKKKKK......',
    '...KGGGGGGK.....',
    '..KGGGGGGGGK....',
    '..KSSK..KSSK....',
    '..KSSK..KSSK....',
    '...KSSSSSSSSK...',
    '....KKKKKKKK....',
    '...KGGGGGGGGK...',
    '..KYLGGGGGGYRK..',
    '..KSLGGGGGGSRK..',
    '...KGGGGGGGGK...',
    '....KDDDDDDK....',
    '....KK....KK....',
    '...KBBK..KBBK...',
    '...KKKK..KKKK...'
  ];

  const HERO_DOWN_B = [
    '................',
    '....KKKKKK......',
    '...KGGGGGGK.....',
    '..KGGGGGGGGK....',
    '..KSSK..KSSK....',
    '..KSSK..KSSK....',
    '...KSSSSSSSSK...',
    '....KKKKKKKK....',
    '...KGGGGGGGGK...',
    '..KYLGGGGGGYRK..',
    '..KSLGGGGGGSRK..',
    '...KGGGGGGGGK...',
    '....KDDDDDDK....',
    '....KKK..KKK....',
    '...KBBK..KBBK...',
    '...KKKK..KKKK...'
  ];

  const HERO_UP_A = [
    '....KKKKKK......',
    '...KGGGGGGK.....',
    '..KGGGGGGGGK....',
    '..KGGGGGGGGK....',
    '..KGGGGGGGGK....',
    '...KGGGGGGGK....',
    '....KKKKKKKK....',
    '...KGGGGGGGGK...',
    '..KYLGGGGGGYRK..',
    '..KSLGGGGGGSRK..',
    '...KGGGGGGGGK...',
    '....KDDDDDDK....',
    '....KK....KK....',
    '...KBBK..KBBK...',
    '...KKKK..KKKK...'
  ];

  const HERO_SIDE_A = [
    '.....KKKKKK.....',
    '....KGGGGGGK....',
    '...KGGGGGGGGK...',
    '....KSSSSSSSK...',
    '....KSSKEKSSK...',
    '.....KSSSSSSK...',
    '......KKKKKK....',
    '....KGGGGGGGK...',
    '...KGLGGGGGGYK..',
    '...KGLGGGGGGSK..',
    '....KGGGGGGGK...',
    '.....KDDDDDDK...',
    '......KK..KK....',
    '.....KBBK.KBBK..',
    '.....KKKK.KKKK..'
  ];

  const SLIME_A = [
    '.....KKKKKK.....',
    '...KKLLLLLLKK...',
    '..KLLLLLLLLLLK..',
    '.KLLMMMMMMMMMMK.',
    '.KLMMEEMMEEMMMK.',
    'KLLMMWWMMWWMMMMK',
    'KMMMMMMMMMMMMMMK',
    'KDDMMMMMMMMMMMDD',
    '.KDDDDDDDDDDDDK.',
    '..KKKKKKKKKKKK..'
  ];

  const SLIME_B = [
    '................',
    '....KKKKKKKK....',
    '..KKLLLLLLLLKK..',
    '.KLLLLLLLLLLLLK.',
    'KLLMMMMMMMMMMMMK',
    'KLMMMEEMMEEMMMMK',
    'KLLMMWWMMWWMMMMK',
    'KDDDDMMMMMMMMMDD',
    '.KKKKKKKKKKKKKK.'
  ];

  const GOBLIN_A = [
    '....KKKKKKKK....',
    '...KMMMMMMMMK...',
    '..KMMYYYYYYMMK..',
    '.KSSKEEMMEEKSSK.',
    '..KSSSSSSSSSSK..',
    '...KDDDDDDDDK...',
    '..KMMLLLLLLMMK..',
    '.KSSKMMMMMMKSSK.',
    '..KK.KDDDDK.KK..',
    '....KBBK.KBBK...',
    '....KKKK.KKKK...'
  ];

  const GOLEM_A = [
    '......KKKKKKKKKKKK......',
    '....KKPPPPPPPPPPPPKK....',
    '...KPPCCCCCCCCCCCCPPK...',
    '..KPPCCWWWWWWWWWCCPPK...',
    '.KPPPPCCKCCCCKCCPPPPPK..',
    '.KPPPPCCCCCCCCCCPPPPPK..',
    'KPPGGGGPPPPPPPPGGGGPPPK.',
    'KPPGLGPDDDDDDDDPGLGPPPK.',
    'KPPGGGGPPPPPPPPGGGGPPPK.',
    'KPPKKKKPPPPPPPPKKKKPPPK.',
    '.KKKK.KPPPPPPPPK.KKKK...',
    '......KDDDDDDDDK........',
    '.....KPPPK..KPPPK.......',
    '.....KPPPK..KPPPK.......',
    '.....KKKKK..KKKKK.......'
  ];

  const BUSH_SPRITE = [
    '....KKKKKKKK....',
    '..KKDDDDDDDDKK..',
    '.KDDMMMMMMMMDDK.',
    'KDDMMLLLLLLMMDDK',
    'KDDMMLLFFLLMMDDK',
    'KDDMMMMMMMMMMDDK',
    '.KDDDDDDDDDDDDK.',
    '..KKKKKKKKKKKK..'
  ];

  const TREE_SPRITE = [
    '......KKKKKKKK......',
    '....KKDDDDDDDDKK....',
    '..KKDDMMMMMMMMDDKK..',
    '.KDDMMLLLLLLLLMMDDK.',
    'KDDMMLLLLLLLLLLMMDDK',
    'KDDMMMMMMMMMMMMMMDDK',
    'KDDMMMMMMMMMMMMMMDDK',
    '.KDDDDDDDDDDDDDDDDK.',
    '..KKKKKKKKKKKKKKKK..',
    '.......KTTTTK.......',
    '.......KTTTDK.......',
    '.......KTTTDK.......',
    '.......KKKKKK.......'
  ];

  const CHEST_CLOSED_SPRITE = [
    '..KKKKKKKKKKKK..',
    '.KYYYYYYYYYYYYK.',
    'KWWKKKKKKKKKKWWK',
    'KWWDWWWWWWWWDDWK',
    'KWWDDDDYYDDDDWWK',
    'KWWWWWWYYWWWWWWK',
    'KDDDDDDDDDDDDDDK',
    '.KKKKKKKKKKKKKK.'
  ];

  const CHEST_OPEN_SPRITE = [
    '..KKKKKKKKKKKK..',
    '.KGGGGGGGGGGGGK.',
    '.KIIIIIIIIIIIIK.',
    'KWWKKKKKKKKKKWWK',
    'KWWDWWWWWWWWDDWK',
    'KWWDDDDYYDDDDWWK',
    'KDDDDDDDDDDDDDDK',
    '.KKKKKKKKKKKKKK.'
  ];

  const SPRITES = {
    heroDownA: renderMatrixToCanvas(HERO_DOWN_A, PALETTES.hero, 1),
    heroDownB: renderMatrixToCanvas(HERO_DOWN_B, PALETTES.hero, 1),
    heroUpA: renderMatrixToCanvas(HERO_UP_A, PALETTES.hero, 1),
    heroSideA: renderMatrixToCanvas(HERO_SIDE_A, PALETTES.hero, 1),
    slimeGreenA: renderMatrixToCanvas(SLIME_A, PALETTES.slimeGreen, 1),
    slimeGreenB: renderMatrixToCanvas(SLIME_B, PALETTES.slimeGreen, 1),
    slimeBlueA: renderMatrixToCanvas(SLIME_A, PALETTES.slimeBlue, 1),
    slimeBlueB: renderMatrixToCanvas(SLIME_B, PALETTES.slimeBlue, 1),
    goblinA: renderMatrixToCanvas(GOBLIN_A, PALETTES.goblin, 1),
    golemA: renderMatrixToCanvas(GOLEM_A, PALETTES.golem, 2),
    bush: renderMatrixToCanvas(BUSH_SPRITE, PALETTES.bush, 1),
    tree: renderMatrixToCanvas(TREE_SPRITE, PALETTES.tree, 2),
    chestClosed: renderMatrixToCanvas(CHEST_CLOSED_SPRITE, PALETTES.chestClosed, 1),
    chestOpen: renderMatrixToCanvas(CHEST_OPEN_SPRITE, PALETTES.chestOpen, 1)
  };

  // --- Referências do DOM ---
  const hpBar = document.getElementById('hp-bar');
  const mpBar = document.getElementById('mp-bar');
  const xpBar = document.getElementById('xp-bar');
  const hpText = document.getElementById('hp-text');
  const mpText = document.getElementById('mp-text');
  const lvlText = document.getElementById('lvl-text');
  const goldText = document.getElementById('gold-text');
  const potText = document.getElementById('pot-text');
  const killsText = document.getElementById('kills-text');
  const muteBtn = document.getElementById('mute-btn');

  const bossHud = document.getElementById('boss-hud');
  const bossHpBar = document.getElementById('boss-hp-bar');

  const overlayStart = document.getElementById('overlay-start');
  const overlayEnd = document.getElementById('overlay-end');
  const startBtn = document.getElementById('start-btn');
  const restartBtn = document.getElementById('restart-btn');

  const endEyebrow = document.getElementById('end-eyebrow');
  const endTitle = document.getElementById('end-title');
  const endDesc = document.getElementById('end-desc');
  const endStats = document.getElementById('end-stats');

  const cdSpin = document.getElementById('cd-spin');
  const cdNova = document.getElementById('cd-nova');
  const cdDash = document.getElementById('cd-dash');

  const weaponSlots = Array.from(document.querySelectorAll('.slot[data-wep]'));

  // --- Estado do Jogo ---
  const WEAPONS = [
    { id: 0, name: 'Espada Lendária', mpCost: 0, cooldown: 0.24 },
    { id: 1, name: 'Arco Élfico', mpCost: 0, cooldown: 0.28 },
    { id: 2, name: 'Cajado de Fogo', mpCost: 8, cooldown: 0.34 }
  ];

  let state = 'start'; // 'start' | 'playing' | 'victory' | 'gameover'
  let elapsed = 0;
  let screenShake = 0;

  const camera = { x: 0, y: 0 };

  const player = {
    x: 800,
    y: 940,
    w: 12,
    h: 12,
    speed: 96,
    facing: 'down', // 'up' | 'down' | 'left' | 'right'
    animTimer: 0,
    animFrame: 0,
    hp: 100,
    maxHp: 100,
    mp: 60,
    maxMp: 60,
    xp: 0,
    nextXp: 50,
    level: 1,
    baseAtk: 18,
    gold: 0,
    potions: 3,
    kills: 0,
    weapon: 0,
    atkTimer: 0,
    atkCooldown: 0,
    spinTimer: 0,
    spinCd: 0,
    spinMaxCd: 3.0,
    novaCd: 0,
    novaMaxCd: 4.5,
    dashTimer: 0,
    dashCd: 0,
    dashMaxCd: 1.1,
    invulnTimer: 0,
    hurtFlash: 0,
    vx: 0,
    vy: 0
  };

  let enemies = [];
  let projectiles = [];
  let particles = [];
  let floatingTexts = [];
  let pickups = [];
  let bushes = [];
  let chests = [];
  let trees = [];
  let ruinsPillars = [];
  let boss = null;

  // --- Controles ---
  const keys = new Set();
  const touchDirs = { up: false, down: false, left: false, right: false };

  function setWeapon(idx) {
    if (idx < 0 || idx >= WEAPONS.length) return;
    player.weapon = idx;
    weaponSlots.forEach((el, i) => el.classList.toggle('active', i === idx));
  }

  weaponSlots.forEach((el) => {
    el.addEventListener('click', () => {
      AudioEngine.unlock();
      setWeapon(Number(el.dataset.wep));
    });
  });

  document.getElementById('skill-spin-slot').addEventListener('click', () => {
    AudioEngine.unlock();
    trySpinAttack();
  });
  document.getElementById('skill-nova-slot').addEventListener('click', () => {
    AudioEngine.unlock();
    tryNovaAttack();
  });
  document.getElementById('skill-dash-slot').addEventListener('click', () => {
    AudioEngine.unlock();
    tryDash();
  });

  muteBtn.addEventListener('click', () => {
    AudioEngine.unlock();
    const m = AudioEngine.toggleMute();
    muteBtn.textContent = m ? '🔇' : '🔊';
  });

  function startGame() {
    AudioEngine.unlock();
    resetWorld();
    state = 'playing';
    overlayStart.classList.add('hidden');
    overlayEnd.classList.add('hidden');
  }

  startBtn.addEventListener('click', startGame);
  restartBtn.addEventListener('click', startGame);

  window.addEventListener('keydown', (e) => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code)) {
      e.preventDefault();
    }
    AudioEngine.unlock();

    if (state !== 'playing') {
      if (code === 'Enter' || code === 'Space') {
        startGame();
      }
      return;
    }

    keys.add(code);

    if (code === 'Digit1') setWeapon(0);
    if (code === 'Digit2') setWeapon(1);
    if (code === 'Digit3') setWeapon(2);
    if (code === 'Tab') setWeapon((player.weapon + 1) % WEAPONS.length);

    if (code === 'Space' || code === 'KeyJ') tryAttack();
    if (code === 'KeyU' || code === 'KeyI') trySpinAttack();
    if (code === 'KeyO' || code === 'KeyF') tryNovaAttack();
    if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyK') tryDash();
    if (code === 'KeyQ' || code === 'Digit4') tryUsePotion();
    if (code === 'KeyE') tryInteractChest();
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  // Botões Touch
  document.querySelectorAll('#dpad .t-btn').forEach((btn) => {
    const dir = btn.dataset.dir;
    const press = (ev) => {
      ev.preventDefault();
      AudioEngine.unlock();
      touchDirs[dir] = true;
      btn.classList.add('pressed');
    };
    const release = (ev) => {
      ev.preventDefault();
      touchDirs[dir] = false;
      btn.classList.remove('pressed');
    };
    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointerleave', release);
    btn.addEventListener('pointercancel', release);
  });

  document.getElementById('t-atk').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    AudioEngine.unlock();
    if (state === 'playing') tryAttack();
  });
  document.getElementById('t-spin').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    AudioEngine.unlock();
    if (state === 'playing') trySpinAttack();
  });
  document.getElementById('t-nova').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    AudioEngine.unlock();
    if (state === 'playing') tryNovaAttack();
  });
  document.getElementById('t-dash').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    AudioEngine.unlock();
    if (state === 'playing') tryDash();
  });

  // --- Criação e Reset do Mundo ---
  function resetWorld() {
    elapsed = 0;
    screenShake = 0;

    player.x = 800;
    player.y = 940;
    player.facing = 'down';
    player.maxHp = 100;
    player.hp = 100;
    player.maxMp = 60;
    player.mp = 60;
    player.xp = 0;
    player.nextXp = 50;
    player.level = 1;
    player.baseAtk = 18;
    player.gold = 0;
    player.potions = 3;
    player.kills = 0;
    player.atkTimer = 0;
    player.atkCooldown = 0;
    player.spinTimer = 0;
    player.spinCd = 0;
    player.novaCd = 0;
    player.dashTimer = 0;
    player.dashCd = 0;
    player.invulnTimer = 0;
    player.hurtFlash = 0;
    player.vx = 0;
    player.vy = 0;
    setWeapon(0);

    projectiles = [];
    particles = [];
    floatingTexts = [];
    pickups = [];
    enemies = [];
    bushes = [];
    chests = [];
    trees = [];
    ruinsPillars = [];

    // Pilares das Ruínas ao Norte (Arena do Boss em y ~ 240, x ~ 800)
    const pillarCoords = [
      [620, 150], [980, 150],
      [620, 340], [980, 340],
      [540, 245], [1060, 245]
    ];
    ruinsPillars = pillarCoords.map(([x, y]) => ({ x, y, w: 20, h: 24 }));

    // Árvores ao redor do mapa evitando trilha, vila e arena
    const treeSpots = [
      [140, 200], [260, 160], [390, 240], [180, 420], [330, 520],
      [1220, 180], [1360, 250], [1460, 410], [1260, 500], [1420, 620],
      [150, 740], [290, 860], [160, 1030], [420, 1080], [1210, 880],
      [1380, 1020], [1120, 1080], [520, 660], [1080, 680], [360, 360]
    ];
    trees = treeSpots.map(([x, y]) => ({ x, y, w: 20, h: 16 }));

    // Arbustos cortáveis
    const bushSpots = [
      [640, 860], [664, 860], [940, 860], [964, 860],
      [480, 540], [504, 548], [1080, 540], [1104, 548],
      [730, 620], [870, 620], [320, 720], [1260, 720],
      [680, 430], [920, 430], [240, 960], [1340, 960]
    ];
    bushes = bushSpots.map(([x, y]) => ({ x, y, w: 16, h: 14, alive: true }));

    // Baús
    const chestSpots = [
      [210, 290, 'potion'],
      [1390, 320, 'gold'],
      [220, 1070, 'potion'],
      [1380, 1070, 'gold'],
      [800, 120, 'treasure']
    ];
    chests = chestSpots.map(([x, y, reward]) => ({
      x,
      y,
      w: 16,
      h: 14,
      opened: false,
      reward
    }));

    // Inimigos iniciais
    const enemyDefs = [
      { type: 'slimeGreen', x: 640, y: 780 },
      { type: 'slimeGreen', x: 960, y: 780 },
      { type: 'slimeGreen', x: 520, y: 610 },
      { type: 'slimeBlue', x: 1060, y: 610 },
      { type: 'slimeBlue', x: 760, y: 500 },
      { type: 'goblin', x: 860, y: 470 },
      { type: 'goblin', x: 420, y: 880 },
      { type: 'goblin', x: 1180, y: 860 },
      { type: 'slimeBlue', x: 300, y: 440 },
      { type: 'goblin', x: 1290, y: 440 }
    ];
    enemyDefs.forEach((d) => spawnEnemy(d.type, d.x, d.y));

    // Chefe Golem de Cristal na Arena das Ruínas
    boss = {
      name: 'GOLEM DE CRISTAL',
      x: 800,
      y: 220,
      w: 28,
      h: 26,
      hp: 420,
      maxHp: 420,
      phase: 1,
      aiTimer: 1.4,
      patternIdx: 0,
      chargeTimer: 0,
      chargeVx: 0,
      chargeVy: 0,
      hurtFlash: 0,
      animTimer: 0,
      alive: true
    };

    syncHud();
  }

  function spawnEnemy(type, x, y) {
    const configs = {
      slimeGreen: {
        hp: 34,
        atk: 10,
        speed: 38,
        xp: 18,
        gold: 6,
        w: 14,
        h: 12,
        spriteA: SPRITES.slimeGreenA,
        spriteB: SPRITES.slimeGreenB
      },
      slimeBlue: {
        hp: 54,
        atk: 14,
        speed: 46,
        xp: 28,
        gold: 10,
        w: 14,
        h: 12,
        spriteA: SPRITES.slimeBlueA,
        spriteB: SPRITES.slimeBlueB
      },
      goblin: {
        hp: 68,
        atk: 18,
        speed: 58,
        xp: 36,
        gold: 14,
        w: 14,
        h: 14,
        spriteA: SPRITES.goblinA,
        spriteB: SPRITES.goblinA
      }
    };
    const cfg = configs[type] || configs.slimeGreen;
    enemies.push({
      type,
      x,
      y,
      w: cfg.w,
      h: cfg.h,
      hp: cfg.hp,
      maxHp: cfg.hp,
      atk: cfg.atk,
      speed: cfg.speed,
      xp: cfg.xp,
      gold: cfg.gold,
      spriteA: cfg.spriteA,
      spriteB: cfg.spriteB,
      animTimer: Math.random(),
      hurtFlash: 0,
      knockVx: 0,
      knockVy: 0
    });
  }

  // --- Efeitos Visuais ---
  function addFloatingText(x, y, text, color = '#ffffff') {
    floatingTexts.push({
      x,
      y,
      text: String(text),
      color,
      life: 0.75,
      maxLife: 0.75
    });
  }

  function spawnParticles(x, y, color, count = 8, speed = 65) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = speed * (0.4 + Math.random() * 0.8);
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: Math.random() < 0.5 ? 2 : 3,
        color,
        life: 0.25 + Math.random() * 0.25
      });
    }
  }

  function spawnPickup(x, y, kind, value = 1) {
    pickups.push({
      x,
      y,
      kind, // 'coin' | 'heart' | 'potion'
      value,
      bob: Math.random() * Math.PI * 2,
      life: 25
    });
  }

  // --- Ações e Skills do Jogador ---
  function getFacingVector() {
    if (player.facing === 'up') return { x: 0, y: -1 };
    if (player.facing === 'down') return { x: 0, y: 1 };
    if (player.facing === 'left') return { x: -1, y: 0 };
    return { x: 1, y: 0 };
  }

  function tryAttack() {
    if (player.atkCooldown > 0) return;
    const wep = WEAPONS[player.weapon];

    if (wep.mpCost > 0) {
      if (player.mp < wep.mpCost) {
        addFloatingText(player.x, player.y - 12, 'SEM MP!', '#5ce1d6');
        return;
      }
      player.mp -= wep.mpCost;
    }

    player.atkCooldown = wep.cooldown;
    player.atkTimer = 0.14;

    const dir = getFacingVector();

    if (wep.id === 0) {
      // Espada Lendária: corte em arco + corta arbustos
      AudioEngine.sword();
      const hitX = player.x + dir.x * 16;
      const hitY = player.y + dir.y * 16;
      const dmg = Math.round(player.baseAtk * 1.1);

      damageInRadius(hitX, hitY, 20, dmg, dir.x * 130, dir.y * 130, '#ffd15c');
      cutBushesInRadius(hitX, hitY, 18);
      spawnParticles(hitX, hitY, '#fff3b0', 5, 55);
    } else if (wep.id === 1) {
      // Arco Élfico: flecha rápida
      AudioEngine.arrow();
      const dmg = Math.round(player.baseAtk * 0.95);
      projectiles.push({
        fromPlayer: true,
        kind: 'arrow',
        x: player.x + dir.x * 10,
        y: player.y + dir.y * 10,
        vx: dir.x * 240,
        vy: dir.y * 240,
        dmg,
        life: 1.0,
        radius: 5
      });
    } else if (wep.id === 2) {
      // Cajado de Fogo: orbe explosivo
      AudioEngine.fireball();
      const dmg = Math.round(player.baseAtk * 1.45);
      projectiles.push({
        fromPlayer: true,
        kind: 'fireball',
        x: player.x + dir.x * 11,
        y: player.y + dir.y * 11,
        vx: dir.x * 175,
        vy: dir.y * 175,
        dmg,
        life: 1.1,
        radius: 7
      });
    }
    syncHud();
  }

  function trySpinAttack() {
    if (player.spinCd > 0) return;
    AudioEngine.spin();
    player.spinCd = player.spinMaxCd;
    player.spinTimer = 0.28;
    player.invulnTimer = Math.max(player.invulnTimer, 0.28);

    const dmg = Math.round(player.baseAtk * 1.5);
    damageInRadius(player.x, player.y, 34, dmg, 0, 0, '#90e0ef');
    cutBushesInRadius(player.x, player.y, 32);
    spawnParticles(player.x, player.y, '#90e0ef', 14, 95);
    screenShake = Math.max(screenShake, 3);
    syncHud();
  }

  function tryNovaAttack() {
    if (player.novaCd > 0) return;
    const cost = 20;
    if (player.mp < cost) {
      addFloatingText(player.x, player.y - 12, 'SEM MP!', '#5ce1d6');
      return;
    }
    AudioEngine.nova();
    player.mp -= cost;
    player.novaCd = player.novaMaxCd;

    const dmg = Math.round(player.baseAtk * 2.1);
    damageInRadius(player.x, player.y, 52, dmg, 0, 0, '#ff8fab');
    cutBushesInRadius(player.x, player.y, 48);
    spawnParticles(player.x, player.y, '#ff758f', 20, 120);
    screenShake = Math.max(screenShake, 5);
    syncHud();
  }

  function tryDash() {
    if (player.dashCd > 0 || player.dashTimer > 0) return;
    AudioEngine.dash();
    player.dashCd = player.dashMaxCd;
    player.dashTimer = 0.16;
    player.invulnTimer = Math.max(player.invulnTimer, 0.22);

    const dir = getFacingVector();
    player.vx = dir.x * 255;
    player.vy = dir.y * 255;
    spawnParticles(player.x, player.y, '#e2e8f0', 6, 45);
    syncHud();
  }

  function tryUsePotion() {
    if (player.potions <= 0 || player.hp >= player.maxHp) return;
    AudioEngine.pickup();
    player.potions -= 1;
    const heal = Math.round(player.maxHp * 0.45);
    player.hp = Math.min(player.maxHp, player.hp + heal);
    addFloatingText(player.x, player.y - 12, `+${heal} HP`, '#63d471');
    spawnParticles(player.x, player.y, '#63d471', 10, 55);
    syncHud();
  }

  function tryInteractChest() {
    for (const ch of chests) {
      if (ch.opened) continue;
      const dist = Math.hypot(player.x - ch.x, player.y - ch.y);
      if (dist <= 26) {
        ch.opened = true;
        AudioEngine.chest();
        spawnParticles(ch.x, ch.y, '#ffd15c', 12, 65);
        if (ch.reward === 'potion') {
          player.potions += 2;
          addFloatingText(ch.x, ch.y - 10, '+2 POÇÕES!', '#63d471');
        } else if (ch.reward === 'gold') {
          player.gold += 35;
          addFloatingText(ch.x, ch.y - 10, '+35 OURO!', '#ffd15c');
        } else {
          player.gold += 50;
          player.potions += 2;
          gainXp(40);
          addFloatingText(ch.x, ch.y - 10, 'TESOURO REAL!', '#ffd15c');
        }
        syncHud();
        return;
      }
    }
  }

  function cutBushesInRadius(cx, cy, radius) {
    for (const b of bushes) {
      if (!b.alive) continue;
      if (Math.hypot(b.x - cx, b.y - cy) <= radius) {
        b.alive = false;
        spawnParticles(b.x, b.y, '#74c69d', 8, 55);
        const r = Math.random();
        if (r < 0.45) spawnPickup(b.x, b.y, 'coin', 3);
        else if (r < 0.72) spawnPickup(b.x, b.y, 'heart', 18);
      }
    }
  }

  function damageInRadius(cx, cy, radius, dmg, kx, ky, color) {
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (Math.hypot(e.x - cx, e.y - cy) <= radius + e.w * 0.5) {
        applyDamageToEnemy(e, i, dmg, kx, ky, color);
      }
    }
    if (boss && boss.alive) {
      if (Math.hypot(boss.x - cx, boss.y - cy) <= radius + boss.w * 0.5) {
        applyDamageToBoss(dmg, color);
      }
    }
  }

  function applyDamageToEnemy(e, index, dmg, kx, ky, color) {
    AudioEngine.hit();
    e.hp -= dmg;
    e.hurtFlash = 0.12;
    e.knockVx = kx;
    e.knockVy = ky;
    addFloatingText(e.x, e.y - 10, `-${dmg}`, color);

    if (e.hp <= 0) {
      spawnParticles(e.x, e.y, color, 10, 75);
      player.kills += 1;
      gainXp(e.xp);
      player.gold += e.gold;
      addFloatingText(e.x, e.y - 18, `+${e.xp} XP`, '#c792ff');

      if (Math.random() < 0.5) spawnPickup(e.x, e.y, 'coin', e.gold);
      else if (Math.random() < 0.35) spawnPickup(e.x, e.y, 'heart', 18);
      else if (Math.random() < 0.15) spawnPickup(e.x, e.y, 'potion', 1);

      enemies.splice(index, 1);
      syncHud();
    }
  }

  function applyDamageToBoss(dmg, color) {
    if (!boss || !boss.alive) return;
    AudioEngine.hit();
    boss.hp -= dmg;
    boss.hurtFlash = 0.12;
    addFloatingText(boss.x + (Math.random() - 0.5) * 14, boss.y - 18, `-${dmg}`, color);

    if (boss.phase === 1 && boss.hp <= boss.maxHp * 0.5) {
      boss.phase = 2;
      AudioEngine.bossRoar();
      screenShake = 6;
      addFloatingText(boss.x, boss.y - 28, 'FASE 2!', '#ff4d6d');
      spawnParticles(boss.x, boss.y, '#f72585', 22, 110);
      spawnEnemy('slimeBlue', boss.x - 45, boss.y + 30);
      spawnEnemy('slimeBlue', boss.x + 45, boss.y + 30);
    }

    if (boss.hp <= 0) {
      boss.hp = 0;
      boss.alive = false;
      player.kills += 1;
      player.gold += 150;
      gainXp(120);
      spawnParticles(boss.x, boss.y, '#f72585', 34, 140);
      screenShake = 8;
      syncHud();
      showEndScreen(true);
    }
  }

  function damagePlayer(dmg) {
    if (player.invulnTimer > 0 || state !== 'playing') return;
    AudioEngine.hurt();
    player.hp = Math.max(0, player.hp - dmg);
    player.invulnTimer = 0.65;
    player.hurtFlash = 0.18;
    screenShake = Math.max(screenShake, 4);
    addFloatingText(player.x, player.y - 12, `-${dmg}`, '#ff6b78');
    syncHud();

    if (player.hp <= 0) {
      showEndScreen(false);
    }
  }

  function gainXp(amount) {
    player.xp += amount;
    while (player.xp >= player.nextXp) {
      player.xp -= player.nextXp;
      player.level += 1;
      player.nextXp = Math.round(player.nextXp * 1.35);
      player.maxHp += 15;
      player.hp = player.maxHp;
      player.maxMp += 10;
      player.mp = player.maxMp;
      player.baseAtk += 5;
      AudioEngine.levelUp();
      addFloatingText(player.x, player.y - 22, `NÍVEL ${player.level}!`, '#ffd15c');
      spawnParticles(player.x, player.y, '#ffd15c', 18, 95);
    }
  }

  function showEndScreen(victory) {
    state = victory ? 'victory' : 'gameover';
    overlayEnd.classList.remove('hidden');
    if (victory) {
      endEyebrow.textContent = 'ARENA PURIFICADA';
      endTitle.textContent = 'VITÓRIA LENDÁRIA!';
      endDesc.textContent =
        'Você derrotou o Golem de Cristal e restaurou a paz nas ruínas antigas.';
    } else {
      endEyebrow.textContent = 'VOCÊ FOI DERROTADO';
      endTitle.textContent = 'FIM DE JOGO';
      endDesc.textContent =
        'Recupere o fôlego, use suas habilidades e tente novamente contra as criaturas.';
    }
    endStats.innerHTML = `
      <span>NÍVEL ${player.level}</span>
      <span>🪙 ${player.gold}</span>
      <span>⚔️ ${player.kills}</span>
    `;
  }

  // --- Colisão com Obstáculos ---
  function collidesObstacle(x, y, w, h) {
    const pad = 4;
    if (x - w * 0.5 < 16 + pad || x + w * 0.5 > WORLD_W - 16 - pad) return true;
    if (y - h * 0.5 < 16 + pad || y + h * 0.5 > WORLD_H - 16 - pad) return true;

    for (const t of trees) {
      if (Math.abs(x - t.x) < (w + t.w) * 0.42 && Math.abs(y - (t.y + 8)) < (h + t.h) * 0.38) {
        return true;
      }
    }
    for (const p of ruinsPillars) {
      if (Math.abs(x - p.x) < (w + p.w) * 0.46 && Math.abs(y - p.y) < (h + p.h) * 0.44) {
        return true;
      }
    }
    for (const b of bushes) {
      if (!b.alive) continue;
      if (Math.abs(x - b.x) < (w + b.w) * 0.42 && Math.abs(y - b.y) < (h + b.h) * 0.42) {
        return true;
      }
    }
    for (const c of chests) {
      if (Math.abs(x - c.x) < (w + c.w) * 0.44 && Math.abs(y - c.y) < (h + c.h) * 0.44) {
        return true;
      }
    }
    return false;
  }

  function moveEntityWithSlide(ent, dx, dy) {
    const nextX = ent.x + dx;
    if (!collidesObstacle(nextX, ent.y, ent.w, ent.h)) {
      ent.x = nextX;
    }
    const nextY = ent.y + dy;
    if (!collidesObstacle(ent.x, nextY, ent.w, ent.h)) {
      ent.y = nextY;
    }
  }

  // --- Atualização do Jogo ---
  function update(dt) {
    elapsed += dt;
    if (screenShake > 0) screenShake = Math.max(0, screenShake - dt * 18);

    if (state !== 'playing') return;

    // Regeneração leve de MP
    player.mp = Math.min(player.maxMp, player.mp + dt * 4.5);

    // Timers do jogador
    if (player.atkTimer > 0) player.atkTimer = Math.max(0, player.atkTimer - dt);
    if (player.atkCooldown > 0) player.atkCooldown = Math.max(0, player.atkCooldown - dt);
    if (player.spinTimer > 0) player.spinTimer = Math.max(0, player.spinTimer - dt);
    if (player.spinCd > 0) player.spinCd = Math.max(0, player.spinCd - dt);
    if (player.novaCd > 0) player.novaCd = Math.max(0, player.novaCd - dt);
    if (player.dashTimer > 0) player.dashTimer = Math.max(0, player.dashTimer - dt);
    if (player.dashCd > 0) player.dashCd = Math.max(0, player.dashCd - dt);
    if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);
    if (player.hurtFlash > 0) player.hurtFlash = Math.max(0, player.hurtFlash - dt);

    // Movimento
    let ix = 0;
    let iy = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft') || touchDirs.left) ix -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight') || touchDirs.right) ix += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp') || touchDirs.up) iy -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown') || touchDirs.down) iy += 1;

    if (ix !== 0 && iy !== 0) {
      const inv = 1 / Math.SQRT2;
      ix *= inv;
      iy *= inv;
    }

    if (player.dashTimer > 0) {
      moveEntityWithSlide(player, player.vx * dt, player.vy * dt);
    } else {
      if (Math.abs(ix) > Math.abs(iy) + 0.05) {
        player.facing = ix < 0 ? 'left' : 'right';
      } else if (Math.abs(iy) > 0.05) {
        player.facing = iy < 0 ? 'up' : 'down';
      }
      moveEntityWithSlide(player, ix * player.speed * dt, iy * player.speed * dt);
    }

    if (Math.hypot(ix, iy) > 0.05 || player.dashTimer > 0) {
      player.animTimer += dt * 8;
      player.animFrame = Math.floor(player.animTimer) % 2;
    } else {
      player.animFrame = 0;
    }

    // Inimigos
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      e.animTimer += dt * 4.5;
      if (e.hurtFlash > 0) e.hurtFlash = Math.max(0, e.hurtFlash - dt);

      if (Math.hypot(e.knockVx, e.knockVy) > 4) {
        moveEntityWithSlide(e, e.knockVx * dt, e.knockVy * dt);
        e.knockVx *= Math.pow(0.002, dt);
        e.knockVy *= Math.pow(0.002, dt);
      } else {
        const dx = player.x - e.x;
        const dy = player.y - e.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 6 && dist < 240) {
          moveEntityWithSlide(e, (dx / dist) * e.speed * dt, (dy / dist) * e.speed * dt);
        }
      }

      if (Math.hypot(player.x - e.x, player.y - e.y) < (player.w + e.w) * 0.52) {
        damagePlayer(e.atk);
      }
    }

    // Chefe Golem de Cristal
    if (boss && boss.alive) {
      boss.animTimer += dt * (boss.phase === 2 ? 7 : 4);
      if (boss.hurtFlash > 0) boss.hurtFlash = Math.max(0, boss.hurtFlash - dt);

      const distToPlayer = Math.hypot(player.x - boss.x, player.y - boss.y);
      const bossActive = distToPlayer < 330 || boss.hp < boss.maxHp;

      if (boss.chargeTimer > 0) {
        boss.chargeTimer = Math.max(0, boss.chargeTimer - dt);
        moveEntityWithSlide(boss, boss.chargeVx * dt, boss.chargeVy * dt);
        if (Math.random() < 0.5) {
          spawnParticles(boss.x, boss.y, '#f72585', 2, 35);
        }
      } else if (bossActive) {
        const dx = player.x - boss.x;
        const dy = player.y - boss.y;
        const len = Math.max(1, Math.hypot(dx, dy));
        const spd = boss.phase === 2 ? 42 : 28;
        if (distToPlayer > 24) {
          moveEntityWithSlide(boss, (dx / len) * spd * dt, (dy / len) * spd * dt);
        }

        boss.aiTimer -= dt;
        if (boss.aiTimer <= 0) {
          const mode = boss.patternIdx % 3;
          boss.patternIdx += 1;
          boss.aiTimer = boss.phase === 2 ? 1.45 : 2.1;

          if (mode === 0) {
            // Investida em direção ao herói
            boss.chargeTimer = 0.55;
            boss.chargeVx = (dx / len) * (boss.phase === 2 ? 195 : 150);
            boss.chargeVy = (dy / len) * (boss.phase === 2 ? 195 : 150);
            addFloatingText(boss.x, boss.y - 24, 'INVESTIDA!', '#ff8fab');
          } else if (mode === 1) {
            // Anel de orbes mágicos
            const count = boss.phase === 2 ? 10 : 6;
            for (let k = 0; k < count; k++) {
              const ang = (Math.PI * 2 * k) / count + elapsed;
              projectiles.push({
                fromPlayer: false,
                kind: 'bossOrb',
                x: boss.x,
                y: boss.y,
                vx: Math.cos(ang) * 105,
                vy: Math.sin(ang) * 105,
                dmg: boss.phase === 2 ? 18 : 14,
                life: 2.4,
                radius: 5
              });
            }
          } else {
            // Rajada direcionada
            for (const spread of [-0.22, 0, 0.22]) {
              const baseAng = Math.atan2(dy, dx) + spread;
              projectiles.push({
                fromPlayer: false,
                kind: 'bossOrb',
                x: boss.x,
                y: boss.y,
                vx: Math.cos(baseAng) * 135,
                vy: Math.sin(baseAng) * 135,
                dmg: 16,
                life: 2.2,
                radius: 5
              });
            }
          }
        }
      }

      if (Math.hypot(player.x - boss.x, player.y - boss.y) < (player.w + boss.w) * 0.52) {
        damagePlayer(boss.phase === 2 ? 22 : 16);
      }
    }

    // Projéteis
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;

      let remove = p.life <= 0 || collidesObstacle(p.x, p.y, 4, 4);

      if (!remove && p.fromPlayer) {
        for (let j = enemies.length - 1; j >= 0; j--) {
          const e = enemies[j];
          if (Math.hypot(p.x - e.x, p.y - e.y) <= p.radius + e.w * 0.55) {
            const kLen = Math.max(1, Math.hypot(p.vx, p.vy));
            const color = p.kind === 'fireball' ? '#ff9f1c' : '#fde68a';
            applyDamageToEnemy(e, j, p.dmg, (p.vx / kLen) * 90, (p.vy / kLen) * 90, color);
            if (p.kind === 'fireball') {
              spawnParticles(p.x, p.y, '#ff5400', 10, 75);
              damageInRadius(p.x, p.y, 26, Math.round(p.dmg * 0.5), 0, 0, '#ff7b00');
            }
            remove = true;
            break;
          }
        }
        if (!remove && boss && boss.alive) {
          if (Math.hypot(p.x - boss.x, p.y - boss.y) <= p.radius + boss.w * 0.55) {
            const color = p.kind === 'fireball' ? '#ff9f1c' : '#fde68a';
            applyDamageToBoss(p.dmg, color);
            if (p.kind === 'fireball') spawnParticles(p.x, p.y, '#ff5400', 10, 75);
            remove = true;
          }
        }
      } else if (!remove && !p.fromPlayer) {
        if (Math.hypot(p.x - player.x, p.y - player.y) <= p.radius + player.w * 0.48) {
          damagePlayer(p.dmg);
          remove = true;
        }
      }

      if (remove) projectiles.splice(i, 1);
    }

    // Coletáveis
    for (let i = pickups.length - 1; i >= 0; i--) {
      const pk = pickups[i];
      pk.bob += dt * 5;
      pk.life -= dt;
      if (pk.life <= 0) {
        pickups.splice(i, 1);
        continue;
      }
      if (Math.hypot(player.x - pk.x, player.y - pk.y) <= 15) {
        AudioEngine.pickup();
        if (pk.kind === 'coin') {
          player.gold += pk.value;
          addFloatingText(pk.x, pk.y - 8, `+${pk.value}G`, '#ffd15c');
        } else if (pk.kind === 'heart') {
          const healed = Math.min(player.maxHp - player.hp, pk.value);
          player.hp += healed;
          addFloatingText(pk.x, pk.y - 8, `+${healed} HP`, '#ff6b78');
        } else if (pk.kind === 'potion') {
          player.potions += pk.value;
          addFloatingText(pk.x, pk.y - 8, '+1 POÇÃO', '#63d471');
        }
        syncHud();
        pickups.splice(i, 1);
      }
    }

    // Partículas e Textos Flutuantes
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) particles.splice(i, 1);
    }

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y -= 18 * dt;
      ft.life -= dt;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }

    // Câmera centralizada no jogador dentro dos limites do mundo
    camera.x = Math.max(0, Math.min(WORLD_W - VIEW_W, Math.round(player.x - VIEW_W * 0.5)));
    camera.y = Math.max(0, Math.min(WORLD_H - VIEW_H, Math.round(player.y - VIEW_H * 0.5)));

    syncHud();
  }

  function syncHud() {
    hpBar.style.width = `${Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100))}%`;
    mpBar.style.width = `${Math.max(0, Math.min(100, (player.mp / player.maxMp) * 100))}%`;
    xpBar.style.width = `${Math.max(0, Math.min(100, (player.xp / player.nextXp) * 100))}%`;

    hpText.textContent = `${Math.ceil(player.hp)}/${player.maxHp}`;
    mpText.textContent = `${Math.floor(player.mp)}/${player.maxMp}`;
    lvlText.textContent = `NV.${player.level}`;
    goldText.textContent = player.gold;
    potText.textContent = player.potions;
    killsText.textContent = player.kills;

    const showBoss = Boolean(boss && boss.alive && Math.hypot(player.x - boss.x, player.y - boss.y) < 360);
    bossHud.classList.toggle('hidden', !showBoss);
    if (boss) {
      bossHpBar.style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`;
    }

    updateCdBadge(cdSpin, player.spinCd);
    updateCdBadge(cdNova, player.novaCd);
    updateCdBadge(cdDash, player.dashCd);
  }

  function updateCdBadge(el, val) {
    if (val > 0.05) {
      el.classList.add('active');
      el.textContent = val.toFixed(1);
    } else {
      el.classList.remove('active');
      el.textContent = '';
    }
  }

  // --- Renderização em Pixel Art ---
  function draw() {
    const shakeX = screenShake > 0 ? Math.round((Math.random() - 0.5) * screenShake * 2) : 0;
    const shakeY = screenShake > 0 ? Math.round((Math.random() - 0.5) * screenShake * 2) : 0;
    const camX = camera.x + shakeX;
    const camY = camera.y + shakeY;

    // Grama base
    ctx.fillStyle = '#388e3c';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    // Padrão quadriculado de grama 16x16
    const tile = 16;
    const startCol = Math.floor(camX / tile);
    const endCol = Math.ceil((camX + VIEW_W) / tile);
    const startRow = Math.floor(camY / tile);
    const endRow = Math.ceil((camY + VIEW_H) / tile);

    for (let r = startRow; r <= endRow; r++) {
      for (let c = startCol; c <= endCol; c++) {
        const sx = c * tile - camX;
        const sy = r * tile - camY;
        const hash = Math.abs((c * 73856093) ^ (r * 19349663));
        ctx.fillStyle = hash % 2 === 0 ? '#3e9942' : '#358539';
        ctx.fillRect(sx, sy, tile, tile);

        if (hash % 17 === 0) {
          ctx.fillStyle = '#66bb6a';
          ctx.fillRect(sx + 5, sy + 6, 2, 2);
        } else if (hash % 29 === 0) {
          ctx.fillStyle = '#ffd166';
          ctx.fillRect(sx + 9, sy + 4, 2, 2);
        }
      }
    }

    // Trilhas de terra ligando vila (800, 940) -> centro (800, 620) -> arena das ruínas (800, 240)
    ctx.fillStyle = '#c89d66';
    const path1X = 776 - camX;
    ctx.fillRect(path1X, 230 - camY, 48, 740);
    ctx.fillRect(360 - camX, 604 - camY, 880, 32);

    ctx.fillStyle = '#a97c48';
    ctx.fillRect(path1X, 230 - camY, 48, 4);
    ctx.fillRect(path1X, 966 - camY, 48, 4);

    // Arena das Ruínas ao Norte
    const arenaX = 640 - camX;
    const arenaY = 120 - camY;
    ctx.fillStyle = '#4b5563';
    ctx.fillRect(arenaX, arenaY, 320, 240);
    ctx.strokeStyle = '#9ca3af';
    ctx.lineWidth = 2;
    ctx.strokeRect(arenaX + 2, arenaY + 2, 316, 236);

    // Selo mágico no centro da arena
    ctx.strokeStyle = '#c084fc';
    ctx.beginPath();
    ctx.arc(800 - camX, 240 - camY, 54, 0, Math.PI * 2);
    ctx.stroke();

    // Pilares das Ruínas
    for (const p of ruinsPillars) {
      const px = Math.round(p.x - p.w * 0.5 - camX);
      const py = Math.round(p.y - p.h * 0.5 - camY);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(px + 2, py + p.h - 4, p.w, 6);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(px, py, p.w, p.h);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(px, py, p.w, 4);
      ctx.fillStyle = '#4cc9f0';
      ctx.fillRect(px + p.w * 0.5 - 2, py + 8, 4, 6);
    }

    // Baús
    for (const ch of chests) {
      const spr = ch.opened ? SPRITES.chestOpen : SPRITES.chestClosed;
      const dx = Math.round(ch.x - spr.width * 0.5 - camX);
      const dy = Math.round(ch.y - spr.height * 0.5 - camY);
      ctx.drawImage(spr, dx, dy);
    }

    // Arbustos
    for (const b of bushes) {
      if (!b.alive) continue;
      const dx = Math.round(b.x - SPRITES.bush.width * 0.5 - camX);
      const dy = Math.round(b.y - SPRITES.bush.height * 0.5 - camY);
      ctx.drawImage(SPRITES.bush, dx, dy);
    }

    // Coletáveis
    for (const pk of pickups) {
      const bobY = Math.round(Math.sin(pk.bob) * 2);
      const dx = Math.round(pk.x - camX);
      const dy = Math.round(pk.y + bobY - camY);
      if (pk.kind === 'coin') {
        ctx.fillStyle = '#ffd15c';
        ctx.fillRect(dx - 3, dy - 3, 6, 6);
        ctx.fillStyle = '#fff3b0';
        ctx.fillRect(dx - 2, dy - 2, 2, 2);
      } else if (pk.kind === 'heart') {
        ctx.fillStyle = '#ff4d6d';
        ctx.fillRect(dx - 3, dy - 2, 6, 5);
        ctx.fillRect(dx - 2, dy - 3, 2, 2);
        ctx.fillRect(dx + 1, dy - 3, 2, 2);
      } else {
        ctx.fillStyle = '#63d471';
        ctx.fillRect(dx - 3, dy - 2, 6, 6);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(dx - 1, dy - 4, 2, 2);
      }
    }

    // Entidades ordenadas por Y para profundidade top-down
    const renderQueue = [];

    for (const t of trees) {
      renderQueue.push({ y: t.y + 12, drawFn: () => drawTree(t, camX, camY) });
    }

    for (const e of enemies) {
      renderQueue.push({ y: e.y, drawFn: () => drawEnemy(e, camX, camY) });
    }

    if (boss && boss.alive) {
      renderQueue.push({ y: boss.y, drawFn: () => drawBoss(boss, camX, camY) });
    }

    renderQueue.push({ y: player.y, drawFn: () => drawPlayer(camX, camY) });

    renderQueue.sort((a, b) => a.y - b.y);
    for (const item of renderQueue) {
      item.drawFn();
    }

    // Projéteis
    for (const p of projectiles) {
      const px = Math.round(p.x - camX);
      const py = Math.round(p.y - camY);
      if (p.kind === 'arrow') {
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(px - 3, py - 1, 6, 2);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(px - 1, py - 2, 2, 4);
      } else if (p.kind === 'fireball') {
        ctx.fillStyle = '#ff5400';
        ctx.fillRect(px - 4, py - 4, 8, 8);
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(px - 2, py - 2, 4, 4);
      } else {
        ctx.fillStyle = '#f72585';
        ctx.fillRect(px - 3, py - 3, 6, 6);
        ctx.fillStyle = '#4cc9f0';
        ctx.fillRect(px - 1, py - 1, 2, 2);
      }
    }

    // Partículas
    for (const pt of particles) {
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.round(pt.x - camX), Math.round(pt.y - camY), pt.size, pt.size);
    }

    // Textos flutuantes
    ctx.font = '7px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    for (const ft of floatingTexts) {
      const fx = Math.round(ft.x - camX);
      const fy = Math.round(ft.y - camY);
      ctx.fillStyle = '#090c12';
      ctx.fillText(ft.text, fx + 1, fy + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, fx, fy);
    }

    // Minimapa no canto inferior direito (acima do HUD)
    drawMinimap();
  }

  function drawTree(t, camX, camY) {
    const dx = Math.round(t.x - SPRITES.tree.width * 0.5 - camX);
    const dy = Math.round(t.y - SPRITES.tree.height * 0.65 - camY);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(
      Math.round(t.x - camX),
      Math.round(t.y + 10 - camY),
      11,
      5,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.drawImage(SPRITES.tree, dx, dy);
  }

  function drawEnemy(e, camX, camY) {
    const sx = Math.round(e.x - camX);
    const sy = Math.round(e.y - camY);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 5, 6, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    const spr = Math.floor(e.animTimer) % 2 === 0 ? e.spriteA : e.spriteB;
    ctx.drawImage(spr, Math.round(e.x - spr.width * 0.5 - camX), Math.round(e.y - spr.height * 0.6 - camY));

    if (e.hurtFlash > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillRect(sx - 5, sy - 6, 10, 10);
    }

    if (e.hp < e.maxHp) {
      const bw = 14;
      ctx.fillStyle = '#090c12';
      ctx.fillRect(sx - bw * 0.5, sy - 12, bw, 3);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(sx - bw * 0.5, sy - 12, Math.max(1, Math.round(bw * (e.hp / e.maxHp))), 3);
    }
  }

  function drawBoss(b, camX, camY) {
    const sx = Math.round(b.x - camX);
    const sy = Math.round(b.y - camY);
    const bob = Math.round(Math.sin(b.animTimer) * 2);

    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 12, 13, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.drawImage(
      SPRITES.golemA,
      Math.round(b.x - SPRITES.golemA.width * 0.5 - camX),
      Math.round(b.y - SPRITES.golemA.height * 0.65 + bob - camY)
    );

    if (b.hurtFlash > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillRect(sx - 12, sy - 14 + bob, 24, 22);
    }
  }

  function drawPlayer(camX, camY) {
    const sx = Math.round(player.x - camX);
    const sy = Math.round(player.y - camY);

    if (player.invulnTimer > 0 && Math.floor(elapsed * 24) % 2 === 0 && player.spinTimer <= 0) {
      return;
    }

    // Sombra
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 6, 6, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    let spr = SPRITES.heroDownA;
    if (player.facing === 'up') spr = SPRITES.heroUpA;
    else if (player.facing === 'left' || player.facing === 'right') spr = SPRITES.heroSideA;
    else spr = player.animFrame === 0 ? SPRITES.heroDownA : SPRITES.heroDownB;

    ctx.save();
    const drawX = Math.round(player.x - spr.width * 0.5 - camX);
    const drawY = Math.round(player.y - spr.height * 0.65 - camY);

    if (player.facing === 'left') {
      ctx.translate(drawX + spr.width, drawY);
      ctx.scale(-1, 1);
      ctx.drawImage(spr, 0, 0);
    } else {
      ctx.drawImage(spr, drawX, drawY);
    }
    ctx.restore();

    // Arco de corte da espada
    if (player.atkTimer > 0 && player.weapon === 0) {
      const dir = getFacingVector();
      const slashX = sx + dir.x * 13;
      const slashY = sy + dir.y * 13;
      ctx.strokeStyle = '#fff3b0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      const baseAngle = Math.atan2(dir.y, dir.x);
      ctx.arc(slashX, slashY, 10, baseAngle - 0.9, baseAngle + 0.9);
      ctx.stroke();
    }

    // Ataque giratório 360°
    if (player.spinTimer > 0) {
      ctx.strokeStyle = '#90e0ef';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(sx, sy, 26, elapsed * 18, elapsed * 18 + Math.PI * 1.6);
      ctx.stroke();
    }
  }

 function drawMinimap() {
    const mw = 68;
    const mh = 51;
    const mx = VIEW_W - mw - 8;
    const my = VIEW_H - mh - 76;

    ctx.fillStyle = 'rgba(10, 14, 22, 0.82)';
    ctx.fillRect(mx, my, mw, mh);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.strokeRect(mx, my, mw, mh);

    // Arena do chefe no minimapa
    ctx.fillStyle = '#a855f7';
    ctx.fillRect(
      mx + Math.round((640 / WORLD_W) * mw),
      my + Math.round((120 / WORLD_H) * mh),
      Math.max(2, Math.round((320 / WORLD_W) * mw)),
      Math.max(2, Math.round((240 / WORLD_H) * mh))
    );

    // Inimigos
    ctx.fillStyle = '#ef4444';
    for (const e of enemies) {
      const ex = mx + Math.round((e.x / WORLD_W) * mw);
      const ey = my + Math.round((e.y / WORLD_H) * mh);
      ctx.fillRect(ex, ey, 2, 2);
    }

    // Chefe
    if (boss && boss.alive) {
      ctx.fillStyle = '#f72585';
      ctx.fillRect(
        mx + Math.round((boss.x / WORLD_W) * mw) - 1,
        my + Math.round((boss.y / WORLD_H) * mh) - 1,
        3,
        3
      );
    }

    // Jogador
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(
      mx + Math.round((player.x / WORLD_W) * mw) - 1,
      my + Math.round((player.y / WORLD_H) * mh) - 1,
      3,
      3
    );
  }

  // --- Loop Principal ---
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  resetWorld();
  requestAnimationFrame(loop);
})();
