/**
 * BRAWL STARS CLONE - LOGIQUE BATTLE ROYALE
 */

const CONFIG = {
    PLAYER_SPEED: 0.22,
    BOT_SPEED: 0.08,
    MAP_SIZE: 80,
    MAX_HP: 4000,
    RELOAD_TIME: 1500,
    BOT_SPAWN_RATE: 1500,
    BOT_ATTACK_RANGE: 16,
    PROJECTILE_DMG: 800,
    MAX_PLAYERS: 10 
};

let scene, camera, renderer, clock;
let player, entities = [], projectiles = [], environment = [];
let gameActive = false;
let keys = {};
let kills = 0;
let ammo = 3;
let superCharge = 0;
let lastReload = Date.now();
let lastBotSpawn = 0;
let totalBotsSpawned = 0;

const joyState = {
    move: { x: 0, y: 0, active: false },
    shoot: { x: 0, y: 0, active: false }
};

function init() {
    try {
        scene = new THREE.Scene();
        scene.background = new THREE.Color(0x2ecc71);
        scene.fog = new THREE.Fog(0x2ecc71, 30, 90);

        camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);
        camera.position.set(0, 40, 25);
        camera.lookAt(0, 0, 0);

        renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.shadowMap.enabled = true;
        document.getElementById('game-container').appendChild(renderer.domElement);

        const ambient = new THREE.AmbientLight(0xffffff, 0.9);
        scene.add(ambient);

        const sun = new THREE.DirectionalLight(0xffffff, 0.6);
        sun.position.set(40, 60, 20);
        sun.castShadow = true;
        scene.add(sun);

        clock = new THREE.Clock();

        createMap();
        createPlayer();
        setupEvents();
        setupJoystick('move-joystick', 'move-knob', 'move');
        setupJoystick('shoot-joystick', 'shoot-knob', 'shoot');

        document.getElementById('play-button').addEventListener('click', startGame);
        document.getElementById('loading-screen').style.display = 'none';
        
        animate();
    } catch (e) {
        console.error(e);
    }
}

function setupEvents() {
    window.addEventListener('keydown', e => keys[e.code] = true);
    window.addEventListener('keyup', e => keys[e.code] = false);
    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    });
}

function setupJoystick(containerId, knobId, type) {
    const container = document.getElementById(containerId);
    const knob = document.getElementById(knobId);
    let active = false;

    const update = (e) => {
        if (!active) return;
        const rect = container.getBoundingClientRect();
        const touch = e.touches ? e.touches[0] : e;
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        
        let dx = touch.clientX - centerX;
        let dy = touch.clientY - centerY;
        const dist = Math.sqrt(dx*dx + dy*dy);
        const max = rect.width / 2;

        if (dist > max) { dx *= max/dist; dy *= max/dist; }
        
        knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        joyState[type].x = dx / max;
        joyState[type].y = dy / max;
        joyState[type].active = true;
    };

    const stop = () => {
        active = false;
        knob.style.transform = `translate(-50%, -50%)`;
        joyState[type].active = false;
        joyState[type].x = 0; joyState[type].y = 0;
    };

    container.addEventListener('mousedown', () => active = true);
    container.addEventListener('touchstart', (e) => { active = true; e.preventDefault(); }, {passive: false});
    window.addEventListener('mousemove', update);
    window.addEventListener('touchmove', update, {passive: false});
    window.addEventListener('mouseup', stop);
    window.addEventListener('touchend', stop);
}

function createMap() {
    const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(250, 250),
        new THREE.MeshPhongMaterial({ color: 0x27ae60 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const b = CONFIG.MAP_SIZE / 2;
    addObstacle(0, b, CONFIG.MAP_SIZE, 4, 'wall'); 
    addObstacle(0, -b, CONFIG.MAP_SIZE, 4, 'wall'); 
    addObstacle(b, 0, 4, CONFIG.MAP_SIZE, 'wall'); 
    addObstacle(-b, 0, 4, CONFIG.MAP_SIZE, 'wall'); 

    for(let i=0; i<50; i++) {
        const x = (Math.random() - 0.5) * (CONFIG.MAP_SIZE - 20);
        const z = (Math.random() - 0.5) * (CONFIG.MAP_SIZE - 20);
        if (Math.abs(x) < 10 && Math.abs(z) < 10) continue;
        addObstacle(x, z, 4, 4, Math.random() > 0.4 ? 'box' : 'wall');
    }
}

function addObstacle(x, z, w, d, type) {
    const geo = new THREE.BoxGeometry(w, 6, d);
    const mat = new THREE.MeshPhongMaterial({ color: type === 'wall' ? 0x7f8c8d : 0xf39c12 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, 3, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    environment.push({ x, z, halfW: w/2, halfD: d/2, type });
}

function createPlayer() {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.8, 1.2, 4, 12),
        new THREE.MeshPhongMaterial({ color: 0x3498db })
    );
    body.position.y = 1.4;
    group.add(body);
    
    const eye = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.3, 0.3), new THREE.MeshBasicMaterial({color: 0xffffff}));
    eye.position.set(0, 2.0, 0.6);
    group.add(eye);

    scene.add(group);
    player = { mesh: group, hp: CONFIG.MAX_HP, radius: 1.0, lastShot: 0, id: 'player' };
}

function spawnBot() {
    if (totalBotsSpawned >= CONFIG.MAX_PLAYERS - 1) return;

    const group = new THREE.Group();
    const body = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 2.6, 1.6),
        new THREE.MeshPhongMaterial({ color: 0xe74c3c })
    );
    body.position.y = 1.3;
    group.add(body);

    const eye = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.4, 0.4), new THREE.MeshBasicMaterial({color: 0x000000}));
    eye.position.set(0, 2.2, 0.8);
    group.add(eye);

    let rx, rz;
    do {
        rx = (Math.random() - 0.5) * (CONFIG.MAP_SIZE - 15);
        rz = (Math.random() - 0.5) * (CONFIG.MAP_SIZE - 15);
    } while (new THREE.Vector2(rx, rz).distanceTo(new THREE.Vector2(player.mesh.position.x, player.mesh.position.z)) < 25);

    group.position.set(rx, 0, rz);
    scene.add(group);
    
    entities.push({
        mesh: group,
        hp: 3200,
        radius: 1.3,
        lastShot: Date.now() + Math.random() * 2000,
        id: 'bot_' + Math.random(),
        type: 'bot'
    });

    totalBotsSpawned++;
}

function updateBots() {
    const now = Date.now();
    if (now - lastBotSpawn > CONFIG.BOT_SPAWN_RATE && totalBotsSpawned < CONFIG.MAX_PLAYERS - 1) {
        spawnBot();
        lastBotSpawn = now;
    }

    for (let i = entities.length - 1; i >= 0; i--) {
        const bot = entities[i];
        
        let closestTarget = player.hp > 0 ? player : null;
        let minDist = closestTarget ? bot.mesh.position.distanceTo(player.mesh.position) : Infinity;

        entities.forEach(otherBot => {
            if (otherBot === bot) return;
            const d = bot.mesh.position.distanceTo(otherBot.mesh.position);
            if (d < minDist) {
                minDist = d;
                closestTarget = otherBot;
            }
        });

        if (closestTarget && minDist < 30) {
            const dir = closestTarget.mesh.position.clone().sub(bot.mesh.position).normalize();
            bot.mesh.rotation.y = Math.atan2(dir.x, dir.z);

            if (minDist > 8) {
                const nextX = bot.mesh.position.x + dir.x * CONFIG.BOT_SPEED;
                const nextZ = bot.mesh.position.z + dir.z * CONFIG.BOT_SPEED;
                if (!checkGlobalCollision(nextX, nextZ, bot.radius)) {
                    bot.mesh.position.x = nextX;
                    bot.mesh.position.z = nextZ;
                }
            }

            if (minDist < CONFIG.BOT_ATTACK_RANGE && now - bot.lastShot > 1600) {
                spawnProjectile(bot.mesh.position, dir, bot);
                bot.lastShot = now;
            }
        }
    }

    if (totalBotsSpawned === CONFIG.MAX_PLAYERS - 1 && entities.length === 0 && player.hp > 0) {
        gameOver(true);
    }
}

function checkGlobalCollision(nx, nz, radius) {
    for (const obj of environment) {
        const closestX = Math.max(obj.x - obj.halfW, Math.min(nx, obj.x + obj.halfW));
        const closestZ = Math.max(obj.z - obj.halfD, Math.min(nz, obj.z + obj.halfD));
        const dx = nx - closestX;
        const dz = nz - closestZ;
        if ((dx*dx + dz*dz) < (radius * radius)) return true;
    }
    return false;
}

function updatePlayer() {
    if (player.hp <= 0) return;

    let dx = 0, dz = 0;
    if (keys['KeyW'] || keys['KeyZ'] || keys['ArrowUp']) dz -= 1;
    if (keys['KeyS'] || keys['ArrowDown']) dz += 1;
    if (keys['KeyA'] || keys['KeyQ'] || keys['ArrowLeft']) dx -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) dx += 1;

    if (joyState.move.active) { dx = joyState.move.x; dz = joyState.move.y; }

    if (dx !== 0 || dz !== 0) {
        const moveVec = new THREE.Vector2(dx, dz).normalize().multiplyScalar(CONFIG.PLAYER_SPEED);
        const nx = player.mesh.position.x + moveVec.x;
        const nz = player.mesh.position.z + moveVec.y;
        
        if (!checkGlobalCollision(nx, player.mesh.position.z, player.radius)) player.mesh.position.x = nx;
        if (!checkGlobalCollision(player.mesh.position.x, nz, player.radius)) player.mesh.position.z = nz;

        player.mesh.rotation.y = Math.atan2(dx, dz);
    }

    if (joyState.shoot.active && ammo > 0 && Date.now() - player.lastShot > 400) {
        spawnProjectile(player.mesh.position, new THREE.Vector3(joyState.shoot.x, 0, joyState.shoot.y), player);
        player.lastShot = Date.now();
        ammo--;
        updateUI();
    }
}

function spawnProjectile(pos, dir, owner) {
    const isPlayer = owner.id === 'player';
    const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.6),
        new THREE.MeshBasicMaterial({ color: isPlayer ? 0xffff00 : 0xff3300 })
    );
    mesh.position.copy(pos);
    mesh.position.y = 1.6;
    scene.add(mesh);
    projectiles.push({ 
        mesh, 
        dir: dir.clone().normalize(), 
        life: 60, 
        ownerId: owner.id, 
        isPlayerProjectile: isPlayer 
    });
}

function updateProjectiles() {
    for (let i = projectiles.length - 1; i >= 0; i--) {
        const p = projectiles[i];
        p.mesh.position.add(p.dir.clone().multiplyScalar(0.75));
        p.life--;

        let hitSomething = false;

        for (const obj of environment) {
            if (p.mesh.position.distanceTo(new THREE.Vector3(obj.x, 3, obj.z)) < 3.0) {
                hitSomething = true; break;
            }
        }

        const p2D = new THREE.Vector2(p.mesh.position.x, p.mesh.position.z);

        if (!hitSomething && p.ownerId !== 'player' && player.hp > 0) {
            const player2D = new THREE.Vector2(player.mesh.position.x, player.mesh.position.z);
            if (p2D.distanceTo(player2D) < player.radius + 0.5) {
                player.hp -= CONFIG.PROJECTILE_DMG;
                hitSomething = true;
                updateUI();
                if (player.hp <= 0) gameOver(false);
            }
        }

        if (!hitSomething) {
            for (let j = entities.length - 1; j >= 0; j--) {
                const bot = entities[j];
                if (p.ownerId === bot.id) continue; 

                const bot2D = new THREE.Vector2(bot.mesh.position.x, bot.mesh.position.z);
                if (p2D.distanceTo(bot2D) < bot.radius + 0.6) {
                    bot.hp -= CONFIG.PROJECTILE_DMG;
                    hitSomething = true;
                    if (p.isPlayerProjectile) {
                        superCharge = Math.min(100, superCharge + 10);
                        updateUI();
                    }
                    
                    if (bot.hp <= 0) {
                        scene.remove(bot.mesh);
                        entities.splice(j, 1);
                        if (p.isPlayerProjectile) kills++;
                        updateUI();
                    }
                    break;
                }
            }
        }

        if (p.life <= 0 || hitSomething) {
            scene.remove(p.mesh);
            projectiles.splice(i, 1);
        }
    }
}

function handleReload() {
    if (ammo < 3 && Date.now() - lastReload > CONFIG.RELOAD_TIME) {
        ammo++; lastReload = Date.now(); updateUI();
    }
}

function updateUI() {
    document.getElementById('kill-count').innerText = kills;
    document.getElementById('remaining-count').innerText = (entities.length + (player.hp > 0 ? 1 : 0));
    
    const hpBar = document.getElementById('hp-bar');
    if (hpBar) {
        const pct = Math.max(0, (player.hp / CONFIG.MAX_HP) * 100);
        hpBar.style.width = pct + '%';
    }
    
    const slots = document.querySelectorAll('.ammo-slot');
    slots.forEach((s, i) => s.style.opacity = i < ammo ? '1' : '0.2');

    const sBar = document.getElementById('super-bar');
    if (sBar) sBar.style.width = superCharge + '%';
}

function animate() {
    requestAnimationFrame(animate);
    if (gameActive) {
        updatePlayer();
        updateBots();
        updateProjectiles();
        handleReload();
        
        camera.position.x += (player.mesh.position.x - camera.position.x) * 0.1;
        camera.position.z += (player.mesh.position.z + 28 - camera.position.z) * 0.1;
        camera.lookAt(player.mesh.position);
    }
    if (renderer) renderer.render(scene, camera);
}

function startGame() {
    document.getElementById('menu-overlay').style.display = 'none';
    document.getElementById('game-over-screen').style.display = 'none';
    document.getElementById('hud').style.display = 'block';
    gameActive = true;
    player.hp = CONFIG.MAX_HP;
    player.mesh.position.set(0, 0, 0);
    kills = 0;
    totalBotsSpawned = 0;
    superCharge = 0;
    updateUI();
}

function gameOver(win) {
    if (!gameActive) return;
    gameActive = false;
    
    const screen = document.getElementById('game-over-screen');
    const status = document.getElementById('end-status');
    const score = document.getElementById('final-score');
    const rank = document.getElementById('final-rank');
    
    const position = entities.length + 1;
    
    status.innerText = win ? "VICTOIRE !" : "VAINCU !";
    status.style.color = win ? "var(--brawl-yellow)" : "var(--brawl-red)";
    score.innerText = "Eliminations : " + kills;
    rank.innerText = "Rang : " + position + (position === 1 ? "er" : "ème");
    
    document.getElementById('hud').style.display = 'none';
    screen.style.display = 'flex';
}

window.onload = init;