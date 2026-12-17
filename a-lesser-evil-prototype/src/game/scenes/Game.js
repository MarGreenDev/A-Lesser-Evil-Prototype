import { Scene, Input, Math as PhaserMath, Scenes } from 'phaser';

const WORLD = { width: 1728, height: 1280 };
const COLORS = {
    ink: 0x111719, outline: 0x1b2020, grass: 0x2f3a38, grassLight: 0x394441,
    path: 0x625d54, pathLight: 0x746b5c, gold: '#d9b879', pale: '#d9d4c7'
};

export class Game extends Scene
{
    constructor () { super('Game'); }

    preload ()
    {
        // Load short, locally generated WAVs before create() tries to play them.
        // Keeping them in Phaser's audio cache lets this.sound handle playback.
        this.load.audio('sword-swing', 'assets/audio/sword-swing.wav');
        this.load.audio('impact', 'assets/audio/impact.wav');
        this.load.audio('creature-lunge', 'assets/audio/creature-lunge.wav');
        this.load.audio('wraith-bolt', 'assets/audio/wraith-bolt.wav');
        this.load.audio('monster-fall', 'assets/audio/monster-fall.wav');
        this.load.audio('geralt-hit', 'assets/audio/geralt-hit.wav');
        this.load.audio('choice', 'assets/audio/choice.wav');
        this.load.audio('igni', 'assets/audio/igni.wav');
    }

    // Phaser calls create() once the Scene has finished loading. This is the
    // setup point for this prototype: initialize state, build the display,
    // connect input, then configure the Camera that renders the Scene.
    create ()
    {
        this.player = { x: 510, y: 635, speed: 190, hp: 5, maxHp: 5, facing: { x: 1, y: 0 }, attack: 0, invuln: 0, igniCooldown: 0 };
        this.enemies = [];
        this.kills = 0;
        this.ended = false;
        this.choiceOpen = false;
        this.choice = null;
        this.obstacles = [];
        // Keep the game state (positions, health, enemy data) separate from
        // Phaser's display objects (the things that are actually drawn).
        this.makeWorld();
        this.makeActors();
        this.makeAtmosphere();
        this.makeHud();

        // addKeys creates Key objects we can query each frame in update().
        this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,Q,E,ONE,TWO,THREE,ESC,R');

        // Phaser exposes the first connected controller as pad1. Listen for
        // hot-plug events as well, and remove those listeners when this Scene shuts down.
        this.pad = this.input.gamepad.pad1 || null;
        this.padButtonWasDown = { A: false, B: false, X: false, Y: false };
        this.onPadConnected = (pad) => {
            if (!this.pad) this.pad = pad;
        };
        this.onPadDisconnected = (pad) => {
            if (this.pad === pad) this.pad = this.input.gamepad.pad1 || null;
            this.padButtonWasDown = { A: false, B: false, X: false, Y: false };
        };
        this.input.gamepad.on(Input.Gamepad.Events.CONNECTED, this.onPadConnected);
        this.input.gamepad.on(Input.Gamepad.Events.DISCONNECTED, this.onPadDisconnected);
        this.events.once(Scenes.Events.SHUTDOWN, () => {
            this.input.gamepad.off(Input.Gamepad.Events.CONNECTED, this.onPadConnected);
            this.input.gamepad.off(Input.Gamepad.Events.DISCONNECTED, this.onPadDisconnected);
        });

        // Bounds keep the Camera inside the map. startFollow tracks Geralt;
        // the two 0.09 values smooth the camera's movement (horizontal, vertical).
        this.cameras.main.setBounds(0, 0, WORLD.width, WORLD.height);
        this.cameras.main.startFollow(this.geralt, true, 0.09, 0.09);
        this.cameras.main.setRoundPixels(true);
        this.cameras.main.setZoom(1);
        this.showIntro();
    }

    makeWorld ()
    {
        // Graphics is useful for drawing many simple shapes as one static
        // Game Object. These coordinates are world coordinates, not screen pixels.
        const bg = this.add.graphics().setDepth(-20);
        bg.fillStyle(COLORS.grass).fillRect(0, 0, WORLD.width, WORLD.height);
        // Dappled, deliberately blocky ground.
        for (let y = 16; y < WORLD.height; y += 32)
        for (let x = 16; x < WORLD.width; x += 32)
        {
            const n = (x * 13 + y * 7) % 17;
            if (n < 4) bg.fillStyle(n === 0 ? 0x526047 : COLORS.grassLight).fillRect(x, y, 3 + n, 3);
        }
        // Old road through the village.
        bg.fillStyle(COLORS.path).fillRect(0, 568, WORLD.width, 132);
        bg.fillStyle(COLORS.pathLight).fillRect(0, 568, WORLD.width, 5).fillRect(0, 695, WORLD.width, 5);
        bg.fillStyle(0x65583f).fillRect(0, 627, WORLD.width, 3);
        // Tower approach and plaza.
        bg.fillStyle(COLORS.path).fillRect(1280, 390, 180, 400);
        bg.fillStyle(COLORS.pathLight).fillRect(1280, 390, 5, 400).fillRect(1455, 390, 5, 400);
        bg.fillStyle(0x92815e).fillRect(1180, 330, 380, 150);
        bg.fillStyle(0x766746).fillRect(1180, 330, 380, 5).fillRect(1180, 475, 380, 5);
        // Village houses and market stalls.
        this.drawHouse(180, 345, 190, 150); this.drawHouse(520, 285, 210, 185);
        this.drawHouse(870, 350, 190, 145); this.drawHouse(210, 785, 200, 150);
        this.drawHouse(590, 790, 220, 160); this.drawHouse(960, 795, 180, 145);
        this.drawStall(460, 604, 84, 55, 0xa44235); this.drawStall(770, 615, 90, 50, 0xc49b50);
        this.drawStall(1080, 610, 72, 52, 0x7d4a36);
        this.drawTower(1320, 185);
        // A few pools of lamplight give the road a little warmth against the cold dusk.
        this.drawLantern(565, 545);
        this.drawLantern(1170, 540);
        this.drawLantern(1215, 392);
        // Trees and stones as landmarks around the playable village.
        const trees = [[90,230],[410,240],[810,235],[1120,265],[1540,275],[80,825],[470,1015],[870,1030],[1200,945],[1570,820],[1500,1050],[85,1090],[1080,1050],[390,460],[1160,450]];
        trees.forEach(([x,y]) => this.drawTree(x,y));
        const stones = [[125,610],[915,610],[610,740],[1015,710],[1205,595],[390,690],[1530,550],[760,530]];
        stones.forEach(([x,y]) => this.drawStone(x,y));
        // Blood-dark flecks foreshadow the violence on the road.
        [[420,644],[970,588],[1125,658],[1230,420]].forEach(([x,y]) => {
            bg.fillStyle(0x672c2a, 0.8).fillRect(x,y,11,4).fillRect(x+5,y-3,4,10);
        });
        this.add.text(1370, 132, 'THE OLD TOWER', { fontFamily: 'monospace', fontSize: '13px', color: '#c4ae7c', letterSpacing: 2 }).setOrigin(0.5).setDepth(2);
        this.add.text(850, 548, 'BLAVIKEN', { fontFamily: 'monospace', fontSize: '12px', color: '#d1bd8e', letterSpacing: 5 }).setOrigin(0.5).setDepth(2);
    }

    drawHouse (x, y, w, h)
    {
        // These rectangles are also used by canStand() as simple collision
        // boxes. Keeping art and collision coordinates together makes layouts easier to edit.
        this.obstacles.push({ x: x - 5, y: y + 38, w: w + 10, h: h - 48 });
        // A single Graphics object can hold many fillRect drawing commands.
        const g = this.add.graphics().setDepth(y + h);
        g.fillStyle(0x292a25).fillRect(x - 9, y + h - 13, w + 18, 19);
        g.fillStyle(0x766447).fillRect(x, y + 34, w, h - 34);
        g.fillStyle(0x564633).fillRect(x + 13, y + 50, w - 26, h - 66);
        g.fillStyle(0x40372c).fillRect(x - 14, y + 25, w + 28, 17);
        g.fillStyle(0x795044).fillRect(x - 20, y - 10, w / 2 + 20, 43);
        g.fillStyle(0x694238).fillRect(x + w / 2, y - 10, w / 2 + 20, 43);
        g.fillStyle(0xa17a53).fillRect(x + w / 2 - 3, y - 14, 6, 48);
        g.fillStyle(0x312c25).fillRect(x + w * 0.43, y + h - 74, 31, 57);
        g.fillStyle(0xb3945c).fillRect(x + w * 0.43 + 22, y + h - 44, 4, 4);
        g.fillStyle(0x9b8054).fillRect(x + 24, y + 75, 35, 29).fillRect(x + w - 59, y + 75, 35, 29);
        g.fillStyle(0x45473c).fillRect(x + 29, y + 80, 25, 19).fillRect(x + w - 54, y + 80, 25, 19);
    }

    drawStall (x, y, w, h, cloth)
    {
        const g = this.add.graphics().setDepth(y + 20);
        g.fillStyle(0x282925).fillRect(x - 4, y + h - 5, w + 8, 10);
        g.fillStyle(0x594a35).fillRect(x + 6, y + 22, 5, h - 18).fillRect(x + w - 11, y + 22, 5, h - 18);
        g.fillStyle(cloth).fillRect(x, y, w, 26);
        g.fillStyle(0xe0c37e).fillRect(x + 12, y, 7, 26).fillRect(x + 39, y, 7, 26).fillRect(x + 66, y, 7, 26);
        g.fillStyle(0x8a6c45).fillRect(x + 4, y + 35, w - 8, 7);
    }

    drawTree (x, y)
    {
        this.obstacles.push({ x: x - 13, y: y - 2, w: 26, h: 22 });
        const g = this.add.graphics().setDepth(y + 12);
        g.fillStyle(0x282a25).fillRect(x - 19, y + 2, 42, 16);
        g.fillStyle(0x55452f).fillRect(x - 5, y - 8, 11, 27);
        g.fillStyle(0x28382e).fillRect(x - 23, y - 37, 45, 37);
        g.fillStyle(0x344637).fillRect(x - 31, y - 24, 61, 23);
        g.fillStyle(0x526047).fillRect(x - 13, y - 32, 12, 6).fillRect(x + 7, y - 17, 7, 5);
    }

    drawStone (x, y)
    {
        const g = this.add.graphics().setDepth(y + 5);
        g.fillStyle(0x292c28).fillRect(x - 14, y + 7, 30, 8);
        g.fillStyle(0x666556).fillRect(x - 12, y, 25, 12);
        g.fillStyle(0x827d68).fillRect(x - 7, y + 1, 8, 3);
    }

    drawTower (x, y)
    {
        this.obstacles.push({ x: x - 4, y: y + 20, w: 112, h: 120 });
        const g = this.add.graphics().setDepth(y + 160);
        g.fillStyle(0x272925).fillRect(x - 23, y + 125, 150, 21);
        g.fillStyle(0x77705e).fillRect(x, y + 17, 104, 132);
        g.fillStyle(0x625e51).fillRect(x + 12, y + 31, 80, 104);
        g.fillStyle(0x817966).fillRect(x - 11, y + 10, 126, 16);
        g.fillStyle(0x514b40).fillRect(x - 8, y - 8, 15, 23).fillRect(x + 24, y - 8, 15, 23).fillRect(x + 56, y - 8, 15, 23).fillRect(x + 89, y - 8, 15, 23);
        g.fillStyle(0x2a2926).fillRect(x + 39, y + 92, 26, 43);
        g.fillStyle(0x9f4b39).fillRect(x + 18, y + 49, 18, 25).fillRect(x + 70, y + 49, 18, 25);
        g.fillStyle(0x3e3730).fillRect(x + 22, y + 53, 10, 18).fillRect(x + 74, y + 53, 10, 18);
    }

    drawLantern (x, y)
    {
        // Layered translucent circles fake a soft pool of light without a
        // renderer-specific lighting effect, so it also works in Canvas mode.
        this.add.circle(x, y, 56, 0xe9a34e, 0.035).setDepth(y - 12);
        this.add.circle(x, y, 34, 0xe9a34e, 0.07).setDepth(y - 11);
        this.add.rectangle(x, y + 6, 4, 20, 0x3a3024).setDepth(y - 10);
        const flame = this.add.rectangle(x, y - 7, 7, 9, 0xf3bd68).setDepth(y - 9);
        this.tweens.add({ targets: flame, alpha: 0.55, scaleY: 0.72, duration: 420, yoyo: true, repeat: -1 });
    }

    makeActors ()
    {
        // A Container groups the pixel shapes into one movable actor. The
        // shapes inside it use local coordinates around (0, 0).
        this.geralt = this.add.container(this.player.x, this.player.y).setDepth(this.player.y + 20);
        const g = this.add.graphics();
        g.fillStyle(0x171a18).fillRect(-13, 9, 26, 8);
        g.fillStyle(0x3c4441).fillRect(-9, -10, 18, 22);
        g.fillStyle(0xb9b5a5).fillRect(-7, -19, 14, 13);
        g.fillStyle(0xddd4bd).fillRect(-6, -20, 12, 5);
        g.fillStyle(0xc9a654).fillRect(-10, -5, 20, 4);
        g.fillStyle(0x292b29).fillRect(-8, -14, 16, 3);
        g.fillStyle(0xded7c6).fillRect(9, -10, 3, 29);
        g.fillStyle(0x8e835f).fillRect(8, 14, 5, 3);
        g.fillStyle(0x333532).fillRect(-10, 11, 7, 5).fillRect(3, 11, 7, 5);
        this.geralt.add(g);
        this.shadow = this.add.ellipse(this.player.x, this.player.y + 13, 27, 9, 0x111410, 0.44).setDepth(this.player.y + 1);
        this.spawnEnemy('drowner', 770, 625);
        this.spawnEnemy('drowner', 1040, 645);
        this.spawnEnemy('wraith', 1180, 425);
        this.spawnEnemy('wraith', 1435, 535);
        this.spawnEnemy('drowner', 1345, 735);
        this.renfri = this.makePerson(1365, 390, 0x7f3531, 0xd5ad79);
        this.renfri.label = this.add.text(1365, 356, 'RENFRI', { fontFamily: 'monospace', fontSize: '11px', color: '#dfc99c', backgroundColor: '#29251e', padding: { x: 4, y: 2 } }).setOrigin(0.5).setDepth(1500);

        // A villager to challenge from the market-side path.
        this.gwentNpc = this.makePerson(875, 742, 0x6d5542, 0xc89268);
        const cards = this.add.graphics();
        cards.fillStyle(0xd8c79e).fillRect(9, -9, 6, 10).fillRect(15, -7, 6, 10);
        cards.fillStyle(0x5e4937).fillRect(10, -8, 2, 4).fillRect(16, -6, 2, 4);
        this.gwentNpc.add(cards);
        this.gwentNpc.label = this.add.text(875, 708, 'CARD SHARP', { fontFamily: 'monospace', fontSize: '10px', color: '#e2c994', backgroundColor: '#29251e', padding: { x: 4, y: 2 } }).setOrigin(0.5).setDepth(1500);
    }

    makeAtmosphere ()
    {
        // Slow, low-contrast ellipses read as ground fog. They live in world
        // space, so they drift through the village as the Camera follows Geralt.
        const wisps = [[250, 580], [620, 680], [970, 580], [1190, 650], [1460, 465], [870, 900]];
        wisps.forEach(([x, y], i) => {
            const mist = this.add.ellipse(x, y, 260 + (i % 3) * 70, 24 + (i % 2) * 10, 0xa2aaa0, 0.055)
                .setDepth(y + 8);
            this.tweens.add({
                targets: mist,
                x: x + (i % 2 ? -115 : 115),
                alpha: 0.11,
                duration: 9000 + i * 850,
                yoyo: true,
                repeat: -1,
                ease: 'Sine.InOut'
            });
        });

        // Phaser's camera does not have a built-in vignette here, so make a
        // subtle fixed border from nested translucent rectangles. It sits above
        // the world but below the HUD (depth 2000), and never scrolls.
        const vignette = this.add.graphics().setScrollFactor(0).setDepth(1900);
        const bands = [
            [0, 0, 18, 768, 0.20], [18, 0, 22, 768, 0.12], [40, 0, 28, 768, 0.07], [68, 0, 32, 768, 0.035],
            [1006, 0, 18, 768, 0.20], [984, 0, 22, 768, 0.12], [956, 0, 28, 768, 0.07], [924, 0, 32, 768, 0.035],
            [0, 0, 1024, 12, 0.14], [0, 12, 1024, 16, 0.08], [0, 740, 1024, 28, 0.08], [0, 756, 1024, 12, 0.16]
        ];
        bands.forEach(([x, y, w, h, alpha]) => {
            vignette.fillStyle(0x0b1012, alpha).fillRect(x, y, w, h);
        });
    }

    makePerson (x, y, clothes, skin)
    {
        const c = this.add.container(x, y).setDepth(y + 20);
        const g = this.add.graphics();
        g.fillStyle(0x171a18).fillRect(-13, 9, 26, 8);
        g.fillStyle(clothes).fillRect(-9, -10, 18, 22);
        g.fillStyle(skin).fillRect(-6, -19, 12, 12);
        g.fillStyle(0x342c28).fillRect(-7, -21, 14, 5);
        c.add(g); return c;
    }

    spawnEnemy (type, x, y)
    {
        // Each enemy has plain JS data for its behavior and Phaser objects
        // for its appearance and health bar. This keeps update logic readable.
        const c = this.add.container(x, y).setDepth(y + 20);
        const g = this.add.graphics();
        if (type === 'drowner')
        {
            g.fillStyle(0x1d2826).fillRect(-14, 9, 28, 8);
            g.fillStyle(0x50665a).fillRect(-11, -7, 22, 19);
            g.fillStyle(0x738472).fillRect(-7, -14, 14, 10);
            g.fillStyle(0x1b201d).fillRect(-8, -12, 4, 3).fillRect(4, -12, 4, 3);
            g.fillStyle(0x8a4637).fillRect(-14, 2, 6, 4).fillRect(8, 2, 6, 4);
        }
        else
        {
            g.fillStyle(0x25263a).fillRect(-15, 4, 30, 15);
            g.fillStyle(0x707891).fillRect(-10, -13, 20, 24);
            g.fillStyle(0x9ca7ad).fillRect(-6, -18, 12, 10);
            g.fillStyle(0xc2b978).fillRect(-5, -14, 3, 3).fillRect(3, -14, 3, 3);
            g.fillStyle(0x424b68).fillRect(-18, -5, 8, 17).fillRect(10, -5, 8, 17);
        }
        c.add(g);
        const hp = type === 'drowner' ? 2 : 2;
        this.enemies.push({ type, x, y, hp, maxHp: hp, speed: type === 'drowner' ? 58 : 40, attack: 0, phase: Math.random() * 6 });
        this.enemies[this.enemies.length - 1].view = c;
        this.enemies[this.enemies.length - 1].bar = this.add.rectangle(x, y - 24, 28, 4, 0x6a2826).setDepth(y + 30);
        this.enemies[this.enemies.length - 1].barBack = this.add.rectangle(x, y - 24, 32, 6, 0x201e1a).setDepth(y + 29);
    }

    makeHud ()
    {
        // Scroll factor 0 pins these Game Objects to the viewport while the
        // Camera scrolls through the larger world. Depth puts HUD above the map.
        this.hudBg = this.add.rectangle(18, 18, 390, 112, 0x151816, 0.94).setOrigin(0).setScrollFactor(0).setDepth(2000).setStrokeStyle(2, 0x776747);
        this.title = this.add.text(34, 29, 'THE LESSER EVIL', { fontFamily: 'monospace', fontSize: '15px', color: COLORS.gold, letterSpacing: 2 }).setScrollFactor(0).setDepth(2001);
        this.healthText = this.add.text(34, 54, 'VITALITY', { fontFamily: 'monospace', fontSize: '10px', color: '#c7bca2' }).setScrollFactor(0).setDepth(2001);
        this.hearts = this.add.text(120, 50, '♥ ♥ ♥ ♥ ♥', { fontFamily: 'monospace', fontSize: '16px', color: '#bd5948' }).setScrollFactor(0).setDepth(2001);
        this.goal = this.add.text(34, 77, 'CLEAR THE ROAD  ·  FIND THE OLD TOWER', { fontFamily: 'monospace', fontSize: '9px', color: '#a9a28d' }).setScrollFactor(0).setDepth(2001);
        this.controls = this.add.text(1006, 28, 'WASD / STICK  MOVE\nSPACE / A  SWORD\nQ / X  IGNI\nE / B  TALK / GWENT', { fontFamily: 'monospace', fontSize: '11px', color: '#dfd4b8', align: 'right', lineSpacing: 6, backgroundColor: '#151816dd', padding: { x: 10, y: 9 } }).setOrigin(1, 0).setScrollFactor(0).setDepth(2001);
        this.igniStatus = this.add.text(34, 101, 'Q  IGNI  READY', { fontFamily: 'monospace', fontSize: '10px', color: '#e7a14f' }).setScrollFactor(0).setDepth(2001);
        this.message = this.add.text(512, 718, '', { fontFamily: 'monospace', fontSize: '13px', color: '#f0d99c', align: 'center', backgroundColor: '#181a17dd', padding: { x: 12, y: 8 } }).setOrigin(0.5).setScrollFactor(0).setDepth(2002);
        this.objective = this.add.text(1008, 738, 'BLAVIKEN  ·  DUSK', { fontFamily: 'monospace', fontSize: '10px', color: '#b9aa89' }).setOrigin(1).setScrollFactor(0).setDepth(2001);
    }

    showIntro ()
    {
        // The intro is another set of screen-pinned Game Objects. A one-time
        // keyboard event removes it and enables the gameplay update loop.
        this.panel = this.add.rectangle(512, 382, 620, 250, 0x171916, 0.97).setScrollFactor(0).setDepth(3000).setStrokeStyle(2, 0x9a7946);
        this.introTitle = this.add.text(512, 310, 'A LESSER EVIL', { fontFamily: 'monospace', fontSize: '27px', color: COLORS.gold, letterSpacing: 5 }).setOrigin(0.5).setScrollFactor(0).setDepth(3001);
        this.introBody = this.add.text(512, 382, 'Blaviken is caught between a sorcerer and a band of outcasts.\nThe road is crawling with drowned dead and restless shades.\n\nClear a path to the tower. Then choose what a witcher should do.', { fontFamily: 'monospace', fontSize: '13px', color: '#d5cfbd', align: 'center', lineSpacing: 10 }).setOrigin(0.5).setScrollFactor(0).setDepth(3001);
        this.introHint = this.add.text(512, 472, 'PRESS ANY KEY  ·  CONTROLLER A TO BEGIN', { fontFamily: 'monospace', fontSize: '12px', color: '#d9af67', letterSpacing: 2 }).setOrigin(0.5).setScrollFactor(0).setDepth(3001);
        this.started = false;
        this.input.keyboard.once(Input.Keyboard.Events.ANY_KEY_DOWN, () => this.beginGame());
    }

    beginGame ()
    {
        if (this.started) return;
        this.started = true;
        [this.panel, this.introTitle, this.introBody, this.introHint].forEach((o) => o.destroy());
        this.message.setText('The road is yours, witcher.').setAlpha(1);
        this.time.delayedCall(2300, () => this.message.setText(''));
    }

    readPadButtons ()
    {
        // Gamepad buttons stay down for several frames, so convert them into
        // one-frame presses, just like Keyboard.JustDown does for keys.
        const pressed = { A: false, B: false, X: false, Y: false };
        if (!this.pad) return pressed;

        for (const button of Object.keys(pressed))
        {
            const isDown = Boolean(this.pad[button]);
            pressed[button] = isDown && !this.padButtonWasDown[button];
            this.padButtonWasDown[button] = isDown;
        }
        return pressed;
    }

    getControllerMove ()
    {
        if (!this.pad) return { x: 0, y: 0 };

        const stick = this.pad.leftStick;
        let x = stick.x + Number(this.pad.right) - Number(this.pad.left);
        let y = stick.y + Number(this.pad.down) - Number(this.pad.up);
        const magnitude = Math.hypot(x, y);

        // Ignore small stick drift, then cap diagonal and stick-plus-D-pad values.
        if (magnitude < 0.2) return { x: 0, y: 0 };
        if (magnitude > 1)
        {
            x /= magnitude;
            y /= magnitude;
        }
        return { x, y };
    }

    playSfx (key, volume = 0.45, rate = 1)
    {
        // Sound Manager plays a one-shot and cleans it up when it finishes.
        // Phaser unlocks browser audio after the intro's first key press.
        this.sound.play(key, { volume, rate });
    }

    update (time, delta)
    {
        // Phaser calls update every frame. delta is elapsed milliseconds;
        // convert to seconds so movement speeds are expressed as pixels/second.
        const padPress = this.readPadButtons();
        if (!this.started)
        {
            if (padPress.A || padPress.B) this.beginGame();
            return;
        }
        if (this.ended)
        {
            if (padPress.A) this.scene.restart();
            return;
        }
        if (this.gwent)
        {
            this.updateGwent(padPress);
            return;
        }
        const dt = Math.min(delta / 1000, 0.04);
        const p = this.player;
        p.attack = Math.max(0, p.attack - dt); p.invuln = Math.max(0, p.invuln - dt);
        p.igniCooldown = Math.max(0, p.igniCooldown - dt);

        // Opposing keys cancel each other. Normalize the vector so diagonal
        // movement is not faster than horizontal or vertical movement.
        let dx = Number(this.keys.D.isDown || this.keys.RIGHT.isDown) - Number(this.keys.A.isDown || this.keys.LEFT.isDown);
        let dy = Number(this.keys.S.isDown || this.keys.DOWN.isDown) - Number(this.keys.W.isDown || this.keys.UP.isDown);
        const controllerMove = this.getControllerMove();
        const usingControllerMove = controllerMove.x !== 0 || controllerMove.y !== 0;
        if (usingControllerMove)
        {
            dx = controllerMove.x;
            dy = controllerMove.y;
        }
        if (dx || dy)
        {
            const len = Math.hypot(dx, dy);
            const speedScale = usingControllerMove ? Math.min(1, len) : 1;
            dx /= len; dy /= len;
            const nextX = PhaserMath.Clamp(p.x + dx * p.speed * speedScale * dt, 28, WORLD.width - 28);
            const nextY = PhaserMath.Clamp(p.y + dy * p.speed * speedScale * dt, 28, WORLD.height - 28);
            // Test each axis separately: when a wall blocks one direction,
            // the other axis can still move, which lets Geralt slide along it.
            if (this.canStand(nextX, p.y)) p.x = nextX;
            if (this.canStand(p.x, nextY)) p.y = nextY;
            p.facing = { x: dx, y: dy };
        }
        // Auto aim at the closest enemy in range. Movement direction remains
        // the facing direction when no enemy is close enough to target.
        if (!this.aimAtNearestEnemy(240) && (dx || dy)) p.facing = { x: dx, y: dy };
        this.geralt.setPosition(p.x, p.y).setDepth(p.y + 20);
        this.shadow.setPosition(p.x, p.y + 13).setDepth(p.y + 1);
        this.geralt.rotation = p.facing.x < 0 ? Math.PI : 0;
        // JustDown fires once when a key changes from up to down. Use it for
        // actions; isDown above is better for continuous movement.
        if ((Input.Keyboard.JustDown(this.keys.SPACE) || padPress.A) && p.attack <= 0) this.swing();
        if ((Input.Keyboard.JustDown(this.keys.Q) || padPress.X) && p.igniCooldown <= 0) this.castIgni();
        this.updateEnemies(dt, time);
        this.igniStatus.setText(p.igniCooldown <= 0 ? 'Q  IGNI  READY' : `Q  IGNI  ${p.igniCooldown.toFixed(1)}s`);
        this.igniStatus.setColor(p.igniCooldown <= 0 ? '#e7a14f' : '#817968');
        this.hearts.setText(Array.from({ length: p.maxHp }, (_, i) => i < p.hp ? '♥' : '·').join(' '));
        this.goal.setText(`${this.enemies.length ? `THREATS REMAINING: ${this.enemies.length}` : 'THE ROAD IS QUIET'}  ·  FIND RENFRI`);
        this.renfri.setDepth(this.renfri.y + 20);
        this.renfri.label.setPosition(this.renfri.x, this.renfri.y - 34);
        this.gwentNpc.setDepth(this.gwentNpc.y + 20);
        this.gwentNpc.label.setPosition(this.gwentNpc.x, this.gwentNpc.y - 34);
        const nearCardSharp = PhaserMath.Distance.Between(p.x, p.y, this.gwentNpc.x, this.gwentNpc.y) < 70;
        if (nearCardSharp)
        {
            this.message.setText('Press E to play Gwent');
            if (Input.Keyboard.JustDown(this.keys.E) || padPress.B)
            {
                this.openGwent();
                return;
            }
        }
        else if (this.message.text === 'Press E to play Gwent') this.message.setText('');
        const nearRenfri = PhaserMath.Distance.Between(p.x, p.y, this.renfri.x, this.renfri.y) < 70;
        if (!this.choice && nearRenfri && this.enemies.length === 0)
        {
            this.message.setText('Press E to face Renfri');
            if (Input.Keyboard.JustDown(this.keys.E) || padPress.B) this.openChoice();
        }
        else if (!this.choice && this.message.text === 'Press E to face Renfri' && (!nearRenfri || this.enemies.length)) this.message.setText('');
        if (this.choice)
        {
            if (Input.Keyboard.JustDown(this.keys.ONE) || padPress.X) this.finishChoice('spare');
            if (Input.Keyboard.JustDown(this.keys.TWO) || padPress.Y) this.finishChoice('strike');
        }
        if (p.hp <= 0) this.gameOver();
    }

    canStand (x, y)
    {
        // The player is represented for collision purposes by a small box
        // around their feet. This avoids Phaser Physics setup for a tiny demo.
        return !this.obstacles.some((r) => x + 7 > r.x && x - 7 < r.x + r.w && y + 5 > r.y && y - 5 < r.y + r.h);
    }

    aimAtNearestEnemy (range)
    {
        const p = this.player;
        let target = null;
        let nearestDistance = range;

        for (const enemy of this.enemies)
        {
            const distance = PhaserMath.Distance.Between(p.x, p.y, enemy.x, enemy.y);
            if (distance < nearestDistance)
            {
                target = enemy;
                nearestDistance = distance;
            }
        }

        if (!target) return false;

        const dx = target.x - p.x;
        const dy = target.y - p.y;
        const distance = Math.hypot(dx, dy) || 1;
        p.facing = { x: dx / distance, y: dy / distance };
        return true;
    }

    swing ()
    {
        // The sword flash is a temporary Rectangle Game Object. Damage uses
        // distance plus a facing check, so attacks only hit in front of Geralt.
        const p = this.player; p.attack = 0.48;
        this.playSfx('sword-swing', 0.38, PhaserMath.FloatBetween(0.94, 1.08));
        const blade = this.add.rectangle(p.x + p.facing.x * 23, p.y + p.facing.y * 23, 36, 4, 0xd7d1bb).setRotation(Math.atan2(p.facing.y, p.facing.x)).setDepth(p.y + 40);
        this.tweens.add({ targets: blade, alpha: 0, duration: 130, onComplete: () => blade.destroy() });
        for (const enemy of [...this.enemies])
        {
            const vx = enemy.x - p.x, vy = enemy.y - p.y;
            const dist = Math.hypot(vx, vy);
            const facingDot = dist ? (vx * p.facing.x + vy * p.facing.y) / dist : 1;
            if (dist < 66 && facingDot > -0.15)
            {
                this.playSfx('impact', 0.42, PhaserMath.FloatBetween(0.9, 1.12));
                enemy.hp -= 1;
                enemy.view.setAlpha(0.35);
                this.time.delayedCall(100, () => enemy.view?.setAlpha(1));
                if (enemy.hp <= 0) this.killEnemy(enemy);
            }
        }
    }

    castIgni ()
    {
        const p = this.player;
        p.igniCooldown = 4;
        this.playSfx('igni', 0.48, PhaserMath.FloatBetween(0.94, 1.06));

        // Expanding circles and outward sparks make a short, readable fire burst.
        // They are normal Phaser Shapes, so no external particles or textures are needed.
        const outerFlare = this.add.circle(p.x, p.y, 42, 0xf06c28, 0.48).setDepth(p.y + 44).setScale(0.2);
        const innerFlare = this.add.circle(p.x, p.y, 23, 0xffd16a, 0.82).setDepth(p.y + 45).setScale(0.2);
        [outerFlare, innerFlare].forEach((flare) => {
            this.tweens.add({
                targets: flare,
                scale: 3.1,
                alpha: 0,
                duration: 300,
                ease: 'Cubic.easeOut',
                onComplete: () => flare.destroy()
            });
        });

        for (let i = 0; i < 12; i++)
        {
            const angle = (i / 12) * Math.PI * 2 + PhaserMath.FloatBetween(-0.15, 0.15);
            const distance = PhaserMath.Between(75, 135);
            const spark = this.add.rectangle(p.x, p.y, PhaserMath.Between(4, 8), PhaserMath.Between(4, 9), i % 2 ? 0xffb33e : 0xffe18a)
                .setDepth(p.y + 46)
                .setRotation(angle);
            this.tweens.add({
                targets: spark,
                x: p.x + Math.cos(angle) * distance,
                y: p.y + Math.sin(angle) * distance,
                alpha: 0,
                scale: 0.2,
                duration: PhaserMath.Between(240, 420),
                ease: 'Cubic.easeOut',
                onComplete: () => spark.destroy()
            });
        }

        // Igni catches nearby enemies: the first damage lands now, then the
        // burn deals one more point after a short delay.
        for (const enemy of [...this.enemies])
        {
            if (PhaserMath.Distance.Between(p.x, p.y, enemy.x, enemy.y) > 132) continue;

            enemy.hp -= 1;
            this.playSfx('impact', 0.3, PhaserMath.FloatBetween(0.82, 0.98));
            if (enemy.hp <= 0)
            {
                this.killEnemy(enemy);
                continue;
            }

            enemy.burning = 0.85;
            enemy.burnTick = 0.38;
            enemy.flame = this.add.circle(enemy.x, enemy.y - 17, 7, 0xffa33b, 0.9).setDepth(enemy.y + 40);
            this.tweens.add({ targets: enemy.flame, scale: 1.45, alpha: 0.45, duration: 130, yoyo: true, repeat: -1 });
        }
    }

    openGwent ()
    {
        // The match runs as a small screen-space overlay. Returning early from
        // update() freezes the village while the two players take turns.
        this.gwent = {
            hand: [
                { name: 'Wolf Scout', power: 2 },
                { name: 'Silver Blade', power: 4 },
                { name: 'White Wolf', power: 6 }
            ],
            npcHand: [2, 4, 6],
            wins: 0,
            losses: 0,
            ties: 0,
            round: 0,
            lastRound: 'Choose a card to begin.',
            finished: false
        };
        this.playSfx('choice', 0.3, 0.9);
        this.renderGwent();
    }

    updateGwent (padPress)
    {
        if (Input.Keyboard.JustDown(this.keys.ESC) || padPress.B)
        {
            this.closeGwent();
            return;
        }

        if (this.gwent.finished)
        {
            if (Input.Keyboard.JustDown(this.keys.R) || padPress.A) this.openGwent();
            return;
        }

        if (Input.Keyboard.JustDown(this.keys.ONE) || padPress.A) this.playGwentCard(0);
        else if (Input.Keyboard.JustDown(this.keys.TWO) || padPress.X) this.playGwentCard(1);
        else if (Input.Keyboard.JustDown(this.keys.THREE) || padPress.Y) this.playGwentCard(2);
    }

    playGwentCard (handIndex)
    {
        const match = this.gwent;
        const playerCard = match.hand.splice(handIndex, 1)[0];
        if (!playerCard) return;

        const npcIndex = PhaserMath.Between(0, match.npcHand.length - 1);
        const npcCard = match.npcHand.splice(npcIndex, 1)[0];
        match.round++;

        if (playerCard.power > npcCard) match.wins++;
        else if (playerCard.power < npcCard) match.losses++;
        else match.ties++;

        match.lastRound = `Round ${match.round}: ${playerCard.name} (${playerCard.power}) vs the card sharp (${npcCard}).`;
        this.playSfx('impact', 0.28, 1.1);
        if (match.hand.length === 0) match.finished = true;
        this.renderGwent();
    }

    renderGwent ()
    {
        // Rebuild this tiny panel after a card is played; it only changes three times.
        this.gwentObjects?.forEach((object) => object.destroy());
        this.gwentObjects = [];

        const addPanelObject = (object) => {
            object.setScrollFactor(0).setDepth(3500);
            this.gwentObjects.push(object);
            return object;
        };
        addPanelObject(this.add.rectangle(512, 384, 720, 470, 0x171916, 0.98).setStrokeStyle(2, 0x9a7946));
        addPanelObject(this.add.text(512, 195, 'GWENT AT THE CROSSROADS', { fontFamily: 'monospace', fontSize: '21px', color: COLORS.gold, letterSpacing: 2 }).setOrigin(0.5));
        addPanelObject(this.add.text(512, 235, `ROUND ${Math.min(this.gwent.round + 1, 3)} / 3     YOU ${this.gwent.wins}  —  ${this.gwent.losses} CARD SHARP`, { fontFamily: 'monospace', fontSize: '12px', color: '#c6bda8' }).setOrigin(0.5));
        addPanelObject(this.add.text(512, 276, this.gwent.lastRound, { fontFamily: 'monospace', fontSize: '11px', color: '#d9c99f' }).setOrigin(0.5));

        if (this.gwent.finished)
        {
            const result = this.gwent.wins > this.gwent.losses
                ? 'YOU WIN — THE CARD SHARP SLIDES YOU A FEW COINS.'
                : this.gwent.wins < this.gwent.losses
                    ? 'YOU LOSE — THE CARD SHARP COLLECTS THE STAKES.'
                    : 'A DRAW — THE NEXT ROUND WILL SETTLE IT.';
            addPanelObject(this.add.text(512, 380, result, { fontFamily: 'monospace', fontSize: '12px', color: '#e8d49f', align: 'center', wordWrap: { width: 580 } }).setOrigin(0.5));
            addPanelObject(this.add.text(512, 480, '[R / A] PLAY AGAIN       [ESC / B] LEAVE THE TABLE', { fontFamily: 'monospace', fontSize: '11px', color: '#dfb86e' }).setOrigin(0.5));
            return;
        }

        const cardX = [330, 512, 694];
        this.gwent.hand.forEach((card, index) => {
            const x = cardX[index];
            addPanelObject(this.add.rectangle(x, 400, 150, 150, 0x34362f).setStrokeStyle(2, 0x85734f));
            const controllerButton = ['A', 'X', 'Y'][index];
            addPanelObject(this.add.text(x, 348, `[${index + 1} / ${controllerButton}]`, { fontFamily: 'monospace', fontSize: '12px', color: '#dbbd7b' }).setOrigin(0.5));
            addPanelObject(this.add.text(x, 392, card.name, { fontFamily: 'monospace', fontSize: '11px', color: '#e0dccd', align: 'center', wordWrap: { width: 130 } }).setOrigin(0.5));
            addPanelObject(this.add.text(x, 438, `POWER ${card.power}`, { fontFamily: 'monospace', fontSize: '12px', color: '#dfb86e' }).setOrigin(0.5));
        });
        addPanelObject(this.add.text(512, 525, 'PLAY WITH 1 / 2 / 3 OR A / X / Y. HIGHER POWER WINS.', { fontFamily: 'monospace', fontSize: '10px', color: '#b8b09e' }).setOrigin(0.5));
        addPanelObject(this.add.text(512, 555, '[ESC / B] LEAVE THE TABLE', { fontFamily: 'monospace', fontSize: '10px', color: '#898270' }).setOrigin(0.5));
    }

    closeGwent ()
    {
        this.gwentObjects.forEach((object) => object.destroy());
        this.gwentObjects = [];
        this.gwent = null;
        this.message.setText('The card sharp folds his hand.');
        this.time.delayedCall(1500, () => { if (!this.ended && !this.gwent) this.message.setText(''); });
    }

    updateEnemies (dt, time)
    {
        // A lightweight enemy AI: approach within range, then use a cooldown
        // before attacking. Wraiths keep their distance and fire a moving bolt.
        const p = this.player;
        for (const e of [...this.enemies])
        {
            // Burning is stored on the enemy, so the effect follows it even
            // while it moves. The delayed tick gives the fire burst a little impact.
            if (e.burning > 0)
            {
                e.burning = Math.max(0, e.burning - dt);
                e.burnTick -= dt;
                if (e.burnTick <= 0)
                {
                    e.burnTick = Infinity;
                    e.hp -= 1;
                    if (e.hp <= 0)
                    {
                        this.killEnemy(e);
                        continue;
                    }
                }
                if (e.burning === 0 && e.flame)
                {
                    e.flame.destroy();
                    e.flame = null;
                }
            }

            e.attack = Math.max(0, e.attack - dt);
            const dx = p.x - e.x, dy = p.y - e.y, dist = Math.hypot(dx, dy) || 1;
            if (dist < 320)
            {
                if (e.type === 'wraith' && dist < 160)
                {
                    e.x -= dx / dist * e.speed * dt * 0.75;
                    e.y -= dy / dist * e.speed * dt * 0.75;
                }
                else if (dist > 34)
                {
                    e.x += dx / dist * e.speed * dt;
                    e.y += dy / dist * e.speed * dt;
                }
                if (dist < (e.type === 'wraith' ? 230 : 38) && e.attack <= 0)
                {
                    e.attack = e.type === 'wraith' ? 1.7 : 1.15;
                    if (e.type === 'wraith' && dist > 55) this.enemyBolt(e);
                    else
                    {
                        this.playSfx('creature-lunge', 0.34, PhaserMath.FloatBetween(0.9, 1.1));
                        this.hurtPlayer();
                    }
                }
            }
            else { e.phase += dt; e.x += Math.sin(e.phase) * 5 * dt; }
            e.view.setPosition(e.x, e.y).setDepth(e.y + 20);
            if (e.flame) e.flame.setPosition(e.x, e.y - 17).setDepth(e.y + 40);
            e.bar.setPosition(e.x, e.y - 24).setSize(28 * e.hp / e.maxHp, 4).setDepth(e.y + 30);
            e.barBack.setPosition(e.x, e.y - 24).setDepth(e.y + 29);
        }
    }

    enemyBolt (e)
    {
        // A Tween moves this projectile to the player's position over time;
        // its completion callback decides whether it landed a hit.
        this.playSfx('wraith-bolt', 0.34, PhaserMath.FloatBetween(0.94, 1.08));
        const bolt = this.add.rectangle(e.x, e.y, 9, 9, 0x91a1bb).setDepth(e.y + 5);
        this.tweens.add({ targets: bolt, x: this.player.x, y: this.player.y, duration: 520, onComplete: () => {
            if (PhaserMath.Distance.Between(bolt.x, bolt.y, this.player.x, this.player.y) < 32) this.hurtPlayer();
            bolt.destroy();
        } });
    }

    hurtPlayer ()
    {
        // Invulnerability time prevents a single enemy overlap from draining
        // every heart. Camera shake is a built-in Camera effect.
        if (this.player.invuln > 0) return;
        this.playSfx('geralt-hit', 0.5, PhaserMath.FloatBetween(0.9, 1.05));
        this.player.hp -= 1; this.player.invuln = 0.9;
        this.geralt.setAlpha(0.35);
        this.time.delayedCall(130, () => this.geralt.setAlpha(1));
        this.cameras.main.shake(100, 0.003);
        this.message.setText('Steel and silver. Watch your footing.');
        this.time.delayedCall(850, () => { if (!this.choice && !this.ended) this.message.setText(''); });
    }

    killEnemy (enemy)
    {
        // Remove the data entry so updateEnemies no longer processes it, then
        // destroy its visuals so Phaser stops drawing them.
        this.enemies = this.enemies.filter((e) => e !== enemy);
        enemy.view.destroy(); enemy.bar.destroy(); enemy.barBack.destroy();
        if (enemy.flame) enemy.flame.destroy();
        this.playSfx('monster-fall', 0.44, PhaserMath.FloatBetween(0.9, 1.12));
        this.kills++;
        this.message.setText(enemy.type === 'drowner' ? 'The drowned dead return to the mud.' : 'The shade unravels in the dusk.');
        this.time.delayedCall(1500, () => { if (!this.choice && !this.ended) this.message.setText(''); });
    }

    openChoice ()
    {
        // The story prompt is screen-space UI, so it remains centered as the
        // Camera follows Geralt. Keys 1 and 2 choose the two outcomes.
        this.choice = true;
        this.playSfx('choice', 0.55);
        this.panel = this.add.rectangle(512, 380, 670, 260, 0x171916, 0.97).setScrollFactor(0).setDepth(3000).setStrokeStyle(2, 0x9a7946);
        this.choiceTitle = this.add.text(512, 302, 'THE LESSER EVIL', { fontFamily: 'monospace', fontSize: '22px', color: COLORS.gold, letterSpacing: 3 }).setOrigin(0.5).setScrollFactor(0).setDepth(3001);
        this.choiceBody = this.add.text(512, 365, 'Renfri: “He says I am a monster. The town believes him.\nWill you let him hide behind his tower?”\n\nA witcher’s work is choosing which blood to leave on the snow.', { fontFamily: 'monospace', fontSize: '13px', color: '#d5cfbd', align: 'center', lineSpacing: 8 }).setOrigin(0.5).setScrollFactor(0).setDepth(3001);
        this.choiceOptions = this.add.text(512, 456, '[1 / X] LOWER YOUR SWORD      [2 / Y] DRAW STEEL', { fontFamily: 'monospace', fontSize: '11px', color: '#e2bd76', letterSpacing: 1 }).setOrigin(0.5).setScrollFactor(0).setDepth(3001);
    }

    finishChoice (choice)
    {
        this.choice = false; this.ended = true; this.choiceResult = choice;
        this.playSfx('choice', choice === 'spare' ? 0.4 : 0.62, choice === 'spare' ? 0.9 : 0.72);
        [this.panel, this.choiceTitle, this.choiceBody, this.choiceOptions].forEach((o) => o.destroy());
        this.panel = this.add.rectangle(512, 382, 600, 240, 0x171916, 0.97).setScrollFactor(0).setDepth(3000).setStrokeStyle(2, 0x9a7946);
        this.introTitle = this.add.text(512, 320, choice === 'spare' ? 'THE WITCHER WALKS AWAY' : 'A BLOODY DAWN', { fontFamily: 'monospace', fontSize: '21px', color: COLORS.gold, letterSpacing: 2 }).setOrigin(0.5).setScrollFactor(0).setDepth(3001);
        const copy = choice === 'spare'
            ? 'The sword stays sheathed. The town will tell its own story.\nSome curses are made by fear; some are made by men.'
            : 'Steel answers steel. By morning, Blaviken will name you\nthe Butcher. The choice was yours; the tale is theirs.';
        this.introBody = this.add.text(512, 388, copy, { fontFamily: 'monospace', fontSize: '13px', color: '#d5cfbd', align: 'center', lineSpacing: 10 }).setOrigin(0.5).setScrollFactor(0).setDepth(3001);
        this.introHint = this.add.text(512, 454, 'PRESS R TO PLAY AGAIN', { fontFamily: 'monospace', fontSize: '12px', color: '#d9af67', letterSpacing: 2 }).setOrigin(0.5).setScrollFactor(0).setDepth(3001);
        this.input.keyboard.once(Input.Keyboard.Events.KEY_DOWN + 'R', () => this.scene.restart());
    }

    gameOver ()
    {
        this.ended = true;
        this.panel = this.add.rectangle(512, 382, 540, 200, 0x171916, 0.97).setScrollFactor(0).setDepth(3000).setStrokeStyle(2, 0x9a7946);
        this.introTitle = this.add.text(512, 337, 'THE ROAD CLAIMS ANOTHER', { fontFamily: 'monospace', fontSize: '20px', color: '#c87961', letterSpacing: 2 }).setOrigin(0.5).setScrollFactor(0).setDepth(3001);
        this.introBody = this.add.text(512, 390, 'Even a witcher can be overwhelmed.\nThe village will remember the silence.', { fontFamily: 'monospace', fontSize: '13px', color: '#d5cfbd', align: 'center', lineSpacing: 8 }).setOrigin(0.5).setScrollFactor(0).setDepth(3001);
        this.introHint = this.add.text(512, 445, 'PRESS R TO TRY AGAIN', { fontFamily: 'monospace', fontSize: '12px', color: '#d9af67', letterSpacing: 2 }).setOrigin(0.5).setScrollFactor(0).setDepth(3001);
        this.input.keyboard.once(Input.Keyboard.Events.KEY_DOWN + 'R', () => this.scene.restart());
    }
}
