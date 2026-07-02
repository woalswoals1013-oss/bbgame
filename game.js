// =================================================================
// 🎮 NEON BREAKER - 게임 클라이언트 로직 (game.js)
// =================================================================
// 이 프로그램은 고등학생 및 입문자가 게임 개발의 핵심 원리(물리, 충돌, 사운드 합성,
// 파티클, 고해상도 렌더링, 아이템 시스템)를 쉽게 이해할 수 있도록 상세한 주석을 달아 작성되었습니다.

// -----------------------------------------------------------------
// 1. 게임 전역 설정 및 상수 정의
// -----------------------------------------------------------------
const GAME_WIDTH = 800;
const GAME_HEIGHT = 600;

const STATES = {
    START: 'START',
    PLAYING: 'PLAYING',
    GAMEOVER: 'GAMEOVER',
    VICTORY: 'VICTORY'
};

let gameState = STATES.START;
let score = 0;
let highScore = parseInt(localStorage.getItem('neon_breaker_highscore') || '0', 10);
let lives = 3;

// -----------------------------------------------------------------
// 2. HTML DOM 요소 연결
// -----------------------------------------------------------------
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const scoreVal = document.getElementById('scoreVal');
const highScoreVal = document.getElementById('highScoreVal');
const livesContainer = document.getElementById('livesContainer');

const startOverlay = document.getElementById('startOverlay');
const gameOverOverlay = document.getElementById('gameOverOverlay');
const victoryOverlay = document.getElementById('victoryOverlay');

const startBtn = document.getElementById('startBtn');
const restartLossBtn = document.getElementById('restartLossBtn');
const restartWinBtn = document.getElementById('restartWinBtn');

const finalScoreLoss = document.getElementById('finalScoreLoss');
const finalScoreWin = document.getElementById('finalScoreWin');

// -----------------------------------------------------------------
// 3. 키보드 입력 관리 시스템
// -----------------------------------------------------------------
const keys = {
    ArrowLeft: false,
    ArrowRight: false,
    a: false,
    d: false,
    KeyA: false,
    KeyD: false
};

window.addEventListener('keydown', (e) => {
    if (e.key in keys) keys[e.key] = true;
    if (e.code in keys) keys[e.code] = true;
});

window.addEventListener('keyup', (e) => {
    if (e.key in keys) keys[e.key] = false;
    if (e.code in keys) keys[e.code] = false;
});

let touchActive = false;

// -----------------------------------------------------------------
// 4. 플레이어 패들(Paddle) 객체 정의
// -----------------------------------------------------------------
const PADDLE_DEFAULT_WIDTH = 120;  // 패들의 기본 가로 길이
const PADDLE_EXPAND_WIDTH = 180;   // EXPAND 아이템 적용 시 확장된 길이
const PADDLE_EXPAND_DURATION = 8;  // EXPAND 효과 유지 시간 (초)

const paddle = {
    width: PADDLE_DEFAULT_WIDTH,
    height: 15,
    x: 0,
    y: GAME_HEIGHT - 40,
    speed: 1000,
    expandTimer: 0,  // EXPAND 파워업 남은 시간 (0이면 비활성)

    init() {
        this.width = PADDLE_DEFAULT_WIDTH;
        this.x = (GAME_WIDTH - this.width) / 2;
        this.expandTimer = 0;
    },

    // EXPAND 파워업을 활성화합니다. 이미 활성화 중이면 타이머만 갱신(리셋)합니다.
    activateExpand() {
        const oldCenterX = this.x + this.width / 2; // 현재 패들의 중심점 X좌표를 기억
        this.width = PADDLE_EXPAND_WIDTH;
        this.x = oldCenterX - this.width / 2; // 중심을 유지한 채로 좌우를 넓힘
        this.expandTimer = PADDLE_EXPAND_DURATION;

        // 확장된 패들이 화면 밖으로 삐져나가지 않도록 경계 클램핑
        if (this.x < 0) this.x = 0;
        if (this.x + this.width > GAME_WIDTH) this.x = GAME_WIDTH - this.width;
    },

    update(dt) {
        // EXPAND 타이머 감소 처리
        if (this.expandTimer > 0) {
            this.expandTimer -= dt;
            if (this.expandTimer <= 0) {
                // 타이머 만료: 패들을 원래 크기로 복구합니다.
                this.expandTimer = 0;
                const oldCenterX = this.x + this.width / 2;
                this.width = PADDLE_DEFAULT_WIDTH;
                this.x = oldCenterX - this.width / 2;
            }
        }

        if (!touchActive) {
            let moveDir = 0;
            if (keys.ArrowLeft || keys.a || keys.KeyA) moveDir -= 1;
            if (keys.ArrowRight || keys.d || keys.KeyD) moveDir += 1;

            this.x += moveDir * this.speed * dt;

            if (this.x < 0) this.x = 0;
            else if (this.x + this.width > GAME_WIDTH) this.x = GAME_WIDTH - this.width;
        }
    },

    draw() {
        ctx.save();

        // EXPAND 활성화 상태이면 하늘색 네온 글로우, 아니면 기본 주황색 글로우
        if (this.expandTimer > 0) {
            ctx.shadowColor = 'rgba(0, 240, 255, 0.8)';
        } else {
            ctx.shadowColor = 'rgba(255, 94, 0, 0.8)';
        }
        ctx.shadowBlur = 15;

        const grad = ctx.createLinearGradient(this.x, this.y, this.x, this.y + this.height);
        if (this.expandTimer > 0) {
            // EXPAND 상태 시 하늘색 그라데이션으로 교체
            grad.addColorStop(0, '#66ffff');
            grad.addColorStop(0.5, '#00f0ff');
            grad.addColorStop(1, '#0099aa');
        } else {
            grad.addColorStop(0, '#ff9e00');
            grad.addColorStop(0.5, '#ff5e00');
            grad.addColorStop(1, '#cc3f00');
        }
        ctx.fillStyle = grad;

        ctx.beginPath();
        const radius = 5;
        ctx.roundRect(this.x, this.y, this.width, this.height, radius);
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(this.x + radius, this.y + 2);
        ctx.lineTo(this.x + this.width - radius, this.y + 2);
        ctx.stroke();

        ctx.restore();
    }
};

// -----------------------------------------------------------------
// 5. 다중 공(Balls) 시스템
// -----------------------------------------------------------------
// 기존 단일 ball 객체 대신, 복수의 공을 배열로 관리합니다.
// MULTI-BALL 아이템 획득 시 이 배열에 추가 공들이 들어갑니다.
const BALL_SPEED = 420;
const BALL_RADIUS = 8;
let balls = []; // 현재 화면에 살아있는 공들의 배열

// 새로운 공 객체를 생성하여 반환하는 팩토리 함수입니다.
function createBall(x, y, dx, dy) {
    return {
        radius: BALL_RADIUS,
        x: x,
        y: y,
        dx: dx,
        dy: dy,
        speed: BALL_SPEED
    };
}

// 패들 위 중앙에 공 1개를 초기 스폰합니다.
function spawnInitialBall() {
    const x = paddle.x + paddle.width / 2;
    const y = paddle.y - BALL_RADIUS - 5;
    const angle = (Math.random() * 60 - 30) * Math.PI / 180;
    const dx = BALL_SPEED * Math.sin(angle);
    const dy = -BALL_SPEED * Math.cos(angle);
    return createBall(x, y, dx, dy);
}

// 개별 공의 물리 업데이트 (벽, 패들, 벽돌 충돌 처리)
// 반환값: true면 이 공은 살아있음, false면 바닥으로 떨어져 제거 대상
function updateSingleBall(b, dt) {
    b.x += b.dx * dt;
    b.y += b.dy * dt;

    // [좌우 벽 충돌]
    if (b.x - b.radius < 0) {
        b.x = b.radius;
        b.dx = -b.dx;
        playBounceSound();
    } else if (b.x + b.radius > GAME_WIDTH) {
        b.x = GAME_WIDTH - b.radius;
        b.dx = -b.dx;
        playBounceSound();
    }

    // [상단 벽 충돌]
    if (b.y - b.radius < 0) {
        b.y = b.radius;
        b.dy = -b.dy;
        playBounceSound();
    }

    // [하단 아웃 판정]
    if (b.y + b.radius > GAME_HEIGHT) {
        return false; // 이 공은 사망 → 배열에서 제거될 예정
    }

    // [패들 충돌 감지]
    if (b.dy > 0 &&
        b.y + b.radius >= paddle.y &&
        b.y - b.radius <= paddle.y + paddle.height &&
        b.x >= paddle.x &&
        b.x <= paddle.x + paddle.width) {

        const relativeHit = ((b.x - paddle.x) / paddle.width) * 2 - 1;
        const maxAngle = 60 * Math.PI / 180;
        const angle = relativeHit * maxAngle;

        b.dx = b.speed * Math.sin(angle);
        b.dy = -b.speed * Math.cos(angle);
        b.y = paddle.y - b.radius;
        playBounceSound();
    }

    // [벽돌 충돌 감지 (AABB-Circle)]
    for (const brick of bricks) {
        if (!brick.active) continue;

        const closestX = Math.max(brick.x, Math.min(b.x, brick.x + brick.width));
        const closestY = Math.max(brick.y, Math.min(b.y, brick.y + brick.height));

        const distX = b.x - closestX;
        const distY = b.y - closestY;
        const distance = Math.sqrt(distX * distX + distY * distY);

        if (distance < b.radius) {
            brick.active = false;
            score += brick.points;
            updateUI();

            createParticles(closestX, closestY, brick.hue);
            triggerScreenShake();
            playBreakSound(brick.hue);

            // 벽돌 파괴 시 20% 확률로 아이템 캡슐 스폰
            maybeSpawnItem(brick.x + brick.width / 2, brick.y + brick.height / 2);

            // 충돌 반사 처리
            if (b.x >= brick.x && b.x <= brick.x + brick.width) {
                b.dy = -b.dy;
                b.y = closestY + (distY >= 0 ? b.radius : -b.radius);
            } else if (b.y >= brick.y && b.y <= brick.y + brick.height) {
                b.dx = -b.dx;
                b.x = closestX + (distX >= 0 ? b.radius : -b.radius);
            } else {
                const nx = distX / distance;
                const ny = distY / distance;
                const dot = b.dx * nx + b.dy * ny;
                if (dot < 0) {
                    b.dx = b.dx - 2 * dot * nx;
                    b.dy = b.dy - 2 * dot * ny;
                }
                b.x = closestX + nx * b.radius;
                b.y = closestY + ny * b.radius;
            }

            // 승리 판정
            if (!bricks.some(br => br.active)) {
                triggerVictory();
            }
            break;
        }
    }

    return true; // 이 공은 아직 살아있음
}

// 공을 하얗게 빛나는 네온 원으로 그립니다.
function drawBall(b) {
    ctx.save();
    ctx.shadowColor = 'rgba(255, 255, 255, 0.8)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

// -----------------------------------------------------------------
// 6. 벽돌(Bricks) 생성 및 관리 시스템
// -----------------------------------------------------------------
const BRICK_ROWS = 5;
const BRICK_COLS = 10;
const BRICK_WIDTH = 66;
const BRICK_HEIGHT = 20;
const BRICK_PADDING = 10;
const BRICK_OFFSET_TOP = 90;
const BRICK_OFFSET_LEFT = 25;
const ROW_HUES = [330, 280, 190, 120, 35];
const bricks = [];

function initBricks() {
    bricks.length = 0;
    for (let r = 0; r < BRICK_ROWS; r++) {
        for (let c = 0; c < BRICK_COLS; c++) {
            const x = c * (BRICK_WIDTH + BRICK_PADDING) + BRICK_OFFSET_LEFT;
            const y = r * (BRICK_HEIGHT + BRICK_PADDING) + BRICK_OFFSET_TOP;
            const hue = ROW_HUES[r];
            const points = (BRICK_ROWS - r) * 10;
            bricks.push({
                x, y,
                width: BRICK_WIDTH,
                height: BRICK_HEIGHT,
                hue,
                color: `hsl(${hue}, 100%, 50%)`,
                points,
                active: true
            });
        }
    }
}

function drawBricks() {
    for (const b of bricks) {
        if (!b.active) continue;
        ctx.save();
        ctx.shadowColor = b.color;
        ctx.shadowBlur = 8;
        const grad = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.height);
        grad.addColorStop(0, `hsl(${b.hue}, 100%, 75%)`);
        grad.addColorStop(0.5, b.color);
        grad.addColorStop(1, `hsl(${b.hue}, 100%, 30%)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, b.width, b.height, 3);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
    }
}

// -----------------------------------------------------------------
// 7. 화면 흔들림(Screen Shake) 효과
// -----------------------------------------------------------------
let shakeTime = 0;
let shakeIntensity = 0;

function triggerScreenShake(duration = 0.12, intensity = 4) {
    shakeTime = duration;
    shakeIntensity = intensity;
}

// -----------------------------------------------------------------
// 8. 파티클(Particle) 이펙트 시스템
// -----------------------------------------------------------------
const particles = [];

function createParticles(x, y, hue) {
    const count = 12 + Math.floor(Math.random() * 6);
    for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 80 + Math.random() * 140;
        particles.push({
            x: x + (Math.random() - 0.5) * 10,
            y: y + (Math.random() - 0.5) * 10,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 50,
            gravity: 350,
            size: 2 + Math.random() * 3,
            hue,
            alpha: 1,
            decay: 1.2 + Math.random() * 1.0
        });
    }
}

function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.vx *= Math.pow(0.95, dt * 60);
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.alpha -= p.decay * dt;
        if (p.alpha <= 0) particles.splice(i, 1);
    }
}

function drawParticles() {
    for (const p of particles) {
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.shadowColor = `hsl(${p.hue}, 100%, 55%)`;
        ctx.shadowBlur = 6;
        ctx.fillStyle = `hsl(${p.hue}, 100%, 65%)`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

// -----------------------------------------------------------------
// 9. 아이템 캡슐(Power-Up Item) 시스템
// -----------------------------------------------------------------
// 아이템 타입 정의: E = EXPAND (패들 확장), M = MULTI (공 분열)
const ITEM_TYPES = {
    E: { label: 'E', hue: 190, color: '#00f0ff', name: 'EXPAND' },   // 하늘색
    M: { label: 'M', hue: 330, color: '#ff007f', name: 'MULTI' }     // 분홍색
};
const ITEM_DROP_CHANCE = 0.20; // 벽돌 파괴 시 아이템이 떨어질 확률 (20%)
const ITEM_FALL_SPEED = 150;   // 아이템 캡슐의 낙하 속도 (픽셀/초)
const ITEM_RADIUS = 12;        // 아이템 캡슐 원형의 반지름
const items = [];              // 현재 화면에 떨어지고 있는 아이템 캡슐들의 배열

// 벽돌이 파괴될 때 확률적으로 아이템을 스폰시키는 함수
function maybeSpawnItem(x, y) {
    if (Math.random() > ITEM_DROP_CHANCE) return; // 80%의 확률로 아이템 없이 그냥 지나감

    // E와 M 중 무작위로 하나를 골라 생성합니다.
    const typeKey = Math.random() < 0.5 ? 'E' : 'M';
    const type = ITEM_TYPES[typeKey];

    items.push({
        x: x,
        y: y,
        type: typeKey,      // 'E' 또는 'M'
        label: type.label,  // 캡슐 안에 표시될 글자
        hue: type.hue,      // HSL 색상 코드
        color: type.color,  // 네온 글로우 색상
        radius: ITEM_RADIUS,
        active: true
    });
}

// 아이템 캡슐들의 낙하 및 패들 충돌 감지를 처리합니다.
function updateItems(dt) {
    for (let i = items.length - 1; i >= 0; i--) {
        const item = items[i];
        if (!item.active) { items.splice(i, 1); continue; }

        // 중력에 의해 아래로 떨어집니다.
        item.y += ITEM_FALL_SPEED * dt;

        // [패들-아이템 충돌 감지]: 떨어지는 캡슐이 패들 위에 닿았는지 확인합니다.
        if (item.y + item.radius >= paddle.y &&
            item.y - item.radius <= paddle.y + paddle.height &&
            item.x + item.radius >= paddle.x &&
            item.x - item.radius <= paddle.x + paddle.width) {

            // 아이템 획득 성공! 효과를 발동합니다.
            activateItem(item.type);
            playItemPickupSound();
            item.active = false;
            items.splice(i, 1);
            continue;
        }

        // 화면 아래로 완전히 빠져나간 아이템은 제거합니다.
        if (item.y - item.radius > GAME_HEIGHT) {
            items.splice(i, 1);
        }
    }
}

// 획득한 아이템의 종류에 따라 해당 파워업 효과를 발동시킵니다.
function activateItem(type) {
    if (type === 'E') {
        // [EXPAND]: 패들 길이를 180px로 확장하고 8초 타이머를 (재)시작합니다.
        paddle.activateExpand();
    } else if (type === 'M') {
        // [MULTI-BALL]: 현재 첫 번째 공의 위치에서 양옆으로 추가 공 2개를 분사합니다.
        if (balls.length > 0) {
            const ref = balls[0]; // 기준이 될 공 (살아있는 첫 번째 공)

            // 기존 공의 속도 벡터를 30도 좌우로 회전시킨 새로운 공 2개를 만듭니다.
            const angleOffset = 30 * Math.PI / 180; // 30도를 라디안으로

            // 왼쪽으로 30도 회전한 속도 벡터
            const cos1 = Math.cos(-angleOffset);
            const sin1 = Math.sin(-angleOffset);
            const dx1 = ref.dx * cos1 - ref.dy * sin1;
            const dy1 = ref.dx * sin1 + ref.dy * cos1;

            // 오른쪽으로 30도 회전한 속도 벡터
            const cos2 = Math.cos(angleOffset);
            const sin2 = Math.sin(angleOffset);
            const dx2 = ref.dx * cos2 - ref.dy * sin2;
            const dy2 = ref.dx * sin2 + ref.dy * cos2;

            balls.push(createBall(ref.x, ref.y, dx1, dy1));
            balls.push(createBall(ref.x, ref.y, dx2, dy2));
        }
    }
}

// 아이템 캡슐들을 네온 글로우 원형으로 그립니다.
function drawItems() {
    for (const item of items) {
        if (!item.active) continue;

        ctx.save();
        // 캡슐의 네온 글로우 그림자
        ctx.shadowColor = item.color;
        ctx.shadowBlur = 12;

        // 반투명한 어두운 배경 원
        ctx.fillStyle = 'rgba(10, 8, 20, 0.7)';
        ctx.beginPath();
        ctx.arc(item.x, item.y, item.radius, 0, Math.PI * 2);
        ctx.fill();

        // 네온 테두리 원
        ctx.strokeStyle = item.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(item.x, item.y, item.radius, 0, Math.PI * 2);
        ctx.stroke();

        // 캡슐 중앙에 이니셜(E 또는 M) 텍스트 표시
        ctx.fillStyle = item.color;
        ctx.font = 'bold 12px "Orbitron"';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.label, item.x, item.y + 1);

        ctx.restore();
    }
}

// -----------------------------------------------------------------
// 10. 고화질 DPI 스케일링 설정 (Retina & 4K 대응)
// -----------------------------------------------------------------
function resizeCanvas() {
    const parent = canvas.parentElement;
    canvas.style.width = parent.clientWidth + 'px';
    canvas.style.height = parent.clientHeight + 'px';
}

function initCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = GAME_WIDTH * dpr;
    canvas.height = GAME_HEIGHT * dpr;
    ctx.scale(dpr, dpr);
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('orientationchange', () => setTimeout(resizeCanvas, 150));
}

// -----------------------------------------------------------------
// 11. 게임 UI 및 정보 패널 업데이트
// -----------------------------------------------------------------
function formatScore(num) {
    return String(num).padStart(4, '0');
}

function updateUI() {
    scoreVal.textContent = formatScore(score);
    highScoreVal.textContent = formatScore(highScore);
    const hearts = livesContainer.querySelectorAll('.heart');
    hearts.forEach((heart, idx) => {
        if (idx < lives) heart.classList.add('active');
        else heart.classList.remove('active');
    });
}

function showOverlay(state) {
    startOverlay.classList.add('hidden');
    gameOverOverlay.classList.add('hidden');
    victoryOverlay.classList.add('hidden');

    if (state === STATES.START) {
        startOverlay.classList.remove('hidden');
    } else if (state === STATES.GAMEOVER) {
        finalScoreLoss.textContent = score;
        gameOverOverlay.classList.remove('hidden');
    } else if (state === STATES.VICTORY) {
        finalScoreWin.textContent = score;
        victoryOverlay.classList.remove('hidden');
    }
}

// -----------------------------------------------------------------
// 12. 게임 상태 머신 전이 함수 (Start, Game Over, Victory)
// -----------------------------------------------------------------
function startGame() {
    score = 0;
    lives = 3;
    gameState = STATES.PLAYING;

    paddle.init();
    balls = [spawnInitialBall()]; // 공 1개로 시작
    initBricks();

    items.length = 0;      // 남아있던 아이템 캡슐 정리
    particles.length = 0;  // 남아있던 파티클 정리
    shakeTime = 0;

    updateUI();
    showOverlay(gameState);
}

function triggerGameOver() {
    gameState = STATES.GAMEOVER;
    if (score > highScore) {
        highScore = score;
        localStorage.setItem('neon_breaker_highscore', highScore);
    }
    updateUI();
    showOverlay(gameState);
    playGameOverSound();
}

function triggerVictory() {
    gameState = STATES.VICTORY;
    if (score > highScore) {
        highScore = score;
        localStorage.setItem('neon_breaker_highscore', highScore);
    }
    updateUI();
    showOverlay(gameState);
    playVictorySound();
}

// -----------------------------------------------------------------
// 13. 브라우저 보안 및 이벤트 바인딩
// -----------------------------------------------------------------
startBtn.addEventListener('click', () => { initAudio(); startGame(); });
restartLossBtn.addEventListener('click', () => { initAudio(); startGame(); });
restartWinBtn.addEventListener('click', () => { initAudio(); startGame(); });

// -----------------------------------------------------------------
// 13b. 터치 컨트롤 이벤트 핸들러 (모바일 대응)
// -----------------------------------------------------------------
function getTouchGameX(touch) {
    const rect = canvas.getBoundingClientRect();
    return (touch.clientX - rect.left) * GAME_WIDTH / rect.width;
}

function onTouchStart(e) {
    e.preventDefault();
    if (gameState !== STATES.PLAYING) return;
    touchActive = true;
    const gx = getTouchGameX(e.touches[0]);
    paddle.x = gx - paddle.width / 2;
    if (paddle.x < 0) paddle.x = 0;
    if (paddle.x + paddle.width > GAME_WIDTH) paddle.x = GAME_WIDTH - paddle.width;
}

function onTouchMove(e) {
    e.preventDefault();
    if (gameState !== STATES.PLAYING) return;
    const gx = getTouchGameX(e.touches[0]);
    paddle.x = gx - paddle.width / 2;
    if (paddle.x < 0) paddle.x = 0;
    if (paddle.x + paddle.width > GAME_WIDTH) paddle.x = GAME_WIDTH - paddle.width;
}

function onTouchEnd(e) {
    e.preventDefault();
    touchActive = false;
}

canvas.addEventListener('touchstart', onTouchStart, { passive: false });
canvas.addEventListener('touchmove', onTouchMove, { passive: false });
canvas.addEventListener('touchend', onTouchEnd, { passive: false });
canvas.addEventListener('touchcancel', onTouchEnd, { passive: false });

// -----------------------------------------------------------------
// 14. 메인 게임 핵심 엔진 업데이트/렌더링 루프
// -----------------------------------------------------------------
let lastTime = 0;

function update(dt) {
    if (shakeTime > 0) shakeTime -= dt;
    if (gameState !== STATES.PLAYING) return;

    paddle.update(dt);

    // 모든 공을 순회하며 물리를 업데이트합니다.
    // 바닥에 떨어진 공(updateSingleBall이 false를 반환)은 배열에서 제거됩니다.
    for (let i = balls.length - 1; i >= 0; i--) {
        const alive = updateSingleBall(balls[i], dt);
        if (!alive) {
            balls.splice(i, 1);
        }
    }

    // 모든 공이 사라졌을 때 라이프를 차감합니다.
    if (balls.length === 0 && gameState === STATES.PLAYING) {
        lives--;
        updateUI();
        playLifeLossSound();

        if (lives > 0) {
            // 패들과 아이템 효과를 초기화하고 공 1개를 다시 소환합니다.
            paddle.init();
            items.length = 0; // 떨어지던 아이템도 초기화
            balls = [spawnInitialBall()];
        } else {
            triggerGameOver();
        }
    }

    updateItems(dt);
    updateParticles(dt);
}

function draw() {
    ctx.save();

    if (shakeTime > 0) {
        const dx = (Math.random() - 0.5) * shakeIntensity;
        const dy = (Math.random() - 0.5) * shakeIntensity;
        ctx.translate(dx, dy);
    }

    ctx.clearRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // 배경 격자선
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.02)';
    ctx.lineWidth = 1;
    const gridSpacing = 40;
    for (let x = 0; x < GAME_WIDTH; x += gridSpacing) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, GAME_HEIGHT);
        ctx.stroke();
    }
    for (let y = 0; y < GAME_HEIGHT; y += gridSpacing) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(GAME_WIDTH, y);
        ctx.stroke();
    }

    if (gameState === STATES.PLAYING) {
        drawBricks();
        drawItems();       // 아이템 캡슐 렌더링
        drawParticles();
        paddle.draw();
        for (const b of balls) drawBall(b); // 모든 공 렌더링
    }

    ctx.restore();
}

function gameLoop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    const dt = Math.min((timestamp - lastTime) / 1000, 0.1);
    lastTime = timestamp;
    update(dt);
    draw();
    requestAnimationFrame(gameLoop);
}

// 초기화 시작
initCanvas();
updateUI();
showOverlay(gameState);
requestAnimationFrame(gameLoop);

// =================================================================
// 🎵 15. Web Audio API 기반 복고풍 8비트 합성 사운드 효과음 엔진
// =================================================================
let audioCtx = null;

function initAudio() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
}

// 공이 벽이나 패들에 부딪힐 때 (Triangle 파형)
function playBounceSound() {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(150, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(100, audioCtx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.08);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.08);
}

// 벽돌이 깨질 때 (Square 파형, 색상별 음계 차이)
function playBreakSound(hue) {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'square';
    const pitch = 250 + (360 - hue) * 1.2;
    osc.frequency.setValueAtTime(pitch, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(pitch * 1.5, audioCtx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.005, audioCtx.currentTime + 0.1);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.1);
}

// 생명이 깎일 때 (Sawtooth 파형)
function playLifeLossSound() {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(260, audioCtx.currentTime);
    osc.frequency.linearRampToValueAtTime(100, audioCtx.currentTime + 0.4);
    gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.4);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.4);
}

// 게임 오버 시 하행 멜로디
function playGameOverSound() {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const playNote = (freq, start, duration) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.12, start);
        gain.gain.exponentialRampToValueAtTime(0.01, start + duration);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(start);
        osc.stop(start + duration);
    };
    playNote(220, now, 0.25);
    playNote(196, now + 0.25, 0.25);
    playNote(147, now + 0.5, 0.65);
}

// 승리 시 아르페지오 멜로디
function playVictorySound() {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const playNote = (freq, start, duration) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.08, start);
        gain.gain.exponentialRampToValueAtTime(0.01, start + duration);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(start);
        osc.stop(start + duration);
    };
    playNote(261.63, now, 0.08);
    playNote(329.63, now + 0.08, 0.08);
    playNote(392.00, now + 0.16, 0.08);
    playNote(523.25, now + 0.24, 0.08);
    playNote(392.00, now + 0.32, 0.08);
    playNote(523.25, now + 0.40, 0.35);
}

// 아이템 획득 시 청량한 상행 효과음 (Triangle 파형 → 올라가는 짧은 팝업 소리)
function playItemPickupSound() {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(400, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(800, audioCtx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.12);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.12);
}
