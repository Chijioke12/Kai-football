// 11v11 Football Match Simulation Engine, Physics, Tactical AI & Rules
import { sound } from './audio.js';
import {
  CANVAS_H,
  CANVAS_W,
  GOAL_DEPTH,
  GOAL_HALF_W,
  GOAL_HEIGHT,
  IsometricCamera,
  PENALTY_HALF_W,
  PENALTY_L,
  PENALTY_SPOT_DIST,
  PITCH_HALF_L,
  PITCH_HALF_W,
  StadiumRenderer,
} from './pitch.js';
import { ANIMS, angleToDirIndex } from './sprites.js';
import { FORMATIONS } from './teams.js';

const GRAVITY = 21.5; // m/s^2

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function dist2(x1, y1, x2, y2) {
  return Math.hypot(x2 - x1, y2 - y1);
}

export class FootballEngine {
  constructor(sprites, onMatchEnd) {
    this.sprites = sprites;
    this.onMatchEnd = onMatchEnd;
    this.cam = new IsometricCamera();
    this.stadium = new StadiumRenderer(sprites);

    this.players = [];
    this.referee = null;
    this.ball = {
      x: 0,
      y: 0,
      z: 0.14,
      vx: 0,
      vy: 0,
      vz: 0,
      spin: 0,
      owner: null,
      lastTouchTeam: 0,
      lastTouchPlayer: null,
      pickupCooldown: 0,
      curveY: 0,
    };

    this.particles = [];
    this.state = 'KICKOFF'; // KICKOFF | LIVE | GOAL | SET_PIECE | PENALTY | HALFTIME | FULLTIME | SHOOTOUT
    this.subMode = 'MATCH'; // MATCH | PENALTY_SHOOTOUT
    this.stateTimer = 0;
    this.bannerText = '';
    this.bannerSub = '';
    this.bannerTimer = 0;

    this.half = 1;
    this.matchTimeSec = 0; // 0..5400 (00:00 to 90:00)
    this.realMatchSeconds = 180; // default 3 min match
    this.difficulty = 'PRO'; // AMATEUR | PRO | WORLD

    this.score = [0, 0];
    this.stats = {
      shots: [0, 0],
      onTarget: [0, 0],
      possessionTicks: [1, 1],
      fouls: [0, 0],
      corners: [0, 0],
    };

    this.controlled = null; // user active player
    this.passTarget = null; // highlighted yellow arrow teammate
    this.supportPresser = null; // 2nd man press
    this.kickoffTeam = 0;
    this.setPieceInfo = null;

    // Input state
    this.input = {
      dx: 0,
      dy: 0,
      sprint: false,
      chargingShot: false,
      shotPower: 0,
      lastPassTap: 0,
      lastDirTapTime: 0,
      lastDirKey: '',
      pressActive: false,
      supportPress: false,
    };

    // Penalty shootout tracking
    this.shootout = {
      round: 1,
      turnTeam: 0, // 0 = user shoots, 1 = AI shoots
      results: [[], []],
      phase: 'READY', // READY | RUNUP | RESULT
      aiShotTimer: 0,
      gkDiveDir: 0, // -1 left (negative y), +1 right (positive y), 0 center
    };
  }

  startMatch(homeTeam, awayTeam, options = {}) {
    this.homeTeam = homeTeam;
    this.awayTeam = awayTeam;
    this.realMatchSeconds = options.durationSec || 180;
    this.difficulty = options.difficulty || 'PRO';
    this.homeFormation = options.homeFormation || homeTeam.formation || '4-4-2';
    this.awayFormation = options.awayFormation || awayTeam.formation || '4-4-2';
    this.subMode = options.mode === 'PENALTY' ? 'PENALTY_SHOOTOUT' : 'MATCH';

    this.sprites.bakeMatchSprites(homeTeam, awayTeam);

    this.score = [0, 0];
    this.half = 1;
    this.matchTimeSec = 0;
    this.stats = {
      shots: [0, 0],
      onTarget: [0, 0],
      possessionTicks: [1, 1],
      fouls: [0, 0],
      corners: [0, 0],
    };
    this.particles = [];
    this.createSquads();

    if (this.subMode === 'PENALTY_SHOOTOUT') {
      this.startPenaltyShootout();
    } else {
      this.setupKickoff(0);
    }
  }

  createSquads() {
    this.players = [];
    const buildTeam = (teamObj, teamIdx, formName) => {
      const slots = FORMATIONS[formName] || FORMATIONS['4-4-2'];
      for (let i = 0; i < 11; i++) {
        const roster = teamObj.roster[i];
        const slot = slots[i];
        const isGK = i === 0;
        const atlasKey = isGK
          ? teamIdx === 0
            ? 'home_gk'
            : 'away_gk'
          : `${teamIdx === 0 ? 'home' : 'away'}_${i % 2}`;

        this.players.push({
          id: teamIdx * 11 + i,
          team: teamIdx,
          index: i,
          isGK,
          role: slot.role,
          baseX: slot.x,
          baseY: slot.y,
          name: roster.name,
          num: roster.num,
          spd: roster.spd,
          sho: roster.sho,
          pas: roster.pas,
          dri: roster.dri,
          def: roster.def,
          atlasKey,
          x: 0,
          y: 0,
          z: 0,
          vx: 0,
          vy: 0,
          fx: teamIdx === 0 ? 1 : -1,
          fy: 0,
          dirIdx: teamIdx === 0 ? 6 : 2,
          anim: isGK ? 'gk_ready' : 'idle',
          animTime: Math.random() * 2,
          actionLock: 0,
          stamina: 1.0,
          yellowCards: 0,
          redCard: false,
          oneTwoTimer: 0,
          feintCooldown: 0,
          aiDecisionTimer: Math.random() * 0.25,
          diveDir: 0,
        });
      }
    };

    buildTeam(this.homeTeam, 0, this.homeFormation);
    buildTeam(this.awayTeam, 1, this.awayFormation);

    this.referee = {
      x: 0,
      y: -12,
      vx: 0,
      vy: 0,
      fx: 0,
      fy: 1,
      dirIdx: 0,
      anim: 'idle',
      animTime: 0,
      atlasKey: 'ref',
    };
  }

  attackDir(teamIdx) {
    // Half 1: Team 0 attacks +1 (right), Team 1 attacks -1 (left)
    // Half 2: Swap sides!
    const base = teamIdx === 0 ? 1 : -1;
    return this.half === 1 ? base : -base;
  }

  setupKickoff(teamIdx) {
    this.kickoffTeam = teamIdx;
    this.state = 'KICKOFF';
    this.stateTimer = 0.85;
    this.ball.x = 0;
    this.ball.y = 0;
    this.ball.z = 0.14;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.ball.owner = null;
    this.ball.pickupCooldown = 0;

    for (const p of this.players) {
      if (p.redCard) continue;
      const dir = this.attackDir(p.team);
      p.vx = 0;
      p.vy = 0;
      p.actionLock = 0;
      p.oneTwoTimer = 0;
      p.anim = p.isGK ? 'gk_ready' : 'idle';

      // Position in own half
      let wx = p.baseX * (PITCH_HALF_L * 0.88) * dir;
      if (dir > 0 && wx > -2.5) wx = -2.5;
      if (dir < 0 && wx < 2.5) wx = 2.5;
      if (p.isGK) wx = -dir * (PITCH_HALF_L - 2.2);
      p.x = wx;
      p.y = p.baseY * (PITCH_HALF_W * 0.88);
      p.fx = dir;
      p.fy = 0;
      p.dirIdx = angleToDirIndex(p.fx, p.fy, this.cam);
    }

    // Put kickoff team's two strikers near center spot (matching Screenshot 5!)
    const teamPlayers = this.players.filter((p) => p.team === teamIdx && !p.redCard);
    const taker = teamPlayers[10] || teamPlayers[9];
    const partner = teamPlayers[9] || teamPlayers[8];
    const dir = this.attackDir(teamIdx);
    if (taker) {
      taker.x = -dir * 0.8;
      taker.y = 0.2;
      this.ball.owner = taker;
    }
    if (partner) {
      partner.x = -dir * 4.5;
      partner.y = -4.2;
    }

    if (teamIdx === 0) {
      this.controlled = taker || teamPlayers[7];
    } else {
      this.controlled = this.players.find((p) => p.team === 0 && p.index === 10) || this.players[7];
    }

    this.referee.x = -2;
    this.referee.y = -8;
    this.cam.update(0, 0, 1, true);
    this.showBanner(this.half === 1 && this.matchTimeSec < 5 ? 'KICK OFF!' : 'RESTART', `${this.homeTeam.code} vs ${this.awayTeam.code}`, 1.4);
    sound.playWhistle('short');
  }

  startPenaltyShootout() {
    this.state = 'SHOOTOUT';
    this.shootout = {
      round: 1,
      turnTeam: 0,
      results: [[], []],
      phase: 'READY',
      aiShotTimer: 1.3,
      gkDiveDir: 0,
    };
    this.setupPenaltyKick(0, true);
  }

  setupPenaltyKick(kickingTeam, isShootout = false) {
    this.state = isShootout ? 'SHOOTOUT' : 'PENALTY';
    const attDir = this.attackDir(kickingTeam);
    const goalX = attDir * PITCH_HALF_L;
    const spotX = goalX - attDir * PENALTY_SPOT_DIST;

    this.ball.x = spotX;
    this.ball.y = 0;
    this.ball.z = 0.14;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.ball.owner = null;
    this.ball.pickupCooldown = 0;

    // Position GK on goal line, kicker behind spot, everyone else outside box
    const defTeam = 1 - kickingTeam;
    const gk = this.players.find((p) => p.team === defTeam && p.isGK);
    const kicker = this.players.find((p) => p.team === kickingTeam && p.index === 10) ||
      this.players.find((p) => p.team === kickingTeam && !p.isGK);

    for (const p of this.players) {
      if (p.redCard) continue;
      p.vx = 0;
      p.vy = 0;
      p.actionLock = 0;
      if (p === gk) {
        p.x = goalX - attDir * 0.6;
        p.y = 0;
        p.fx = -attDir;
        p.fy = 0;
        p.anim = 'gk_ready';
      } else if (p === kicker) {
        p.x = spotX - attDir * 2.2;
        p.y = 0;
        p.fx = attDir;
        p.fy = 0;
        p.anim = 'idle';
        this.ball.owner = p;
      } else {
        p.x = spotX - attDir * (9.5 + (p.index % 4) * 2.5);
        p.y = (p.index - 5) * 3.4;
        p.fx = attDir;
        p.fy = 0;
        p.anim = 'idle';
      }
      p.dirIdx = angleToDirIndex(p.fx, p.fy, this.cam);
    }

    this.penaltyContext = { kickingTeam, defTeam, gk, kicker, goalX, attDir, spotX, taken: false, resultTimer: 0 };
    if (kickingTeam === 0) {
      this.controlled = kicker;
      this.showBanner('PENALTY KICK!', 'AIM + PRESS 0 TO SHOOT', 2.2);
    } else {
      this.controlled = gk;
      this.shootout.aiShotTimer = 1.45;
      this.shootout.gkDiveDir = 0;
      this.showBanner('PENALTY SAVE!', 'PRESS 4 (LEFT) OR 6 (RIGHT)', 2.4);
    }
    this.cam.update((spotX + goalX) * 0.5, 0, 1, true);
    sound.playWhistle('short');
  }

  showBanner(text, sub = '', dur = 1.8) {
    this.bannerText = text;
    this.bannerSub = sub;
    this.bannerTimer = dur;
  }

  // Triggered from KaiOS / keyboard / touch inputs
  onActionPress(action) {
    if (this.state === 'HALFTIME' || this.state === 'FULLTIME') return;

    // Penalty Save Controls: 4 (left) / 6 (right)
    if ((this.state === 'PENALTY' || this.state === 'SHOOTOUT') && this.penaltyContext && this.penaltyContext.kickingTeam === 1) {
      if (!this.penaltyContext.taken) {
        if (action === 'GK_LEFT') {
          this.shootout.gkDiveDir = -1;
          this.triggerGKDive(this.penaltyContext.gk, -1);
          return;
        }
        if (action === 'GK_RIGHT') {
          this.shootout.gkDiveDir = 1;
          this.triggerGKDive(this.penaltyContext.gk, 1);
          return;
        }
      }
    }

    if (this.state === 'KICKOFF' && this.kickoffTeam === 0 && (action === 'PASS' || action === 'SHOOT' || action === 'LONG')) {
      this.state = 'LIVE';
    }

    if (!this.controlled) return;
    const p = this.controlled;
    const hasBall = this.ball.owner === p;

    if (action === 'PASS') {
      const now = performance.now();
      const isDoubleTap = now - this.input.lastPassTap < 330;
      this.input.lastPassTap = now;

      if (hasBall) {
        this.performPass(p, false, isDoubleTap);
      } else {
        // Switch or press ball handler
        this.input.pressActive = true;
        this.switchToBestDefender();
      }
    } else if (action === 'LONG') {
      if (hasBall) {
        this.performPass(p, true, false);
      } else {
        this.switchToBestDefender(true);
      }
    } else if (action === 'FEINT') {
      if (hasBall && p.actionLock <= 0 && p.feintCooldown <= 0) {
        p.anim = 'feint';
        p.animTime = 0;
        p.actionLock = 0.42;
        p.feintCooldown = 0.85;
        // Lateral burst
        const perpX = -p.fy;
        const perpY = p.fx;
        const side = Math.random() > 0.5 ? 1 : -1;
        p.vx = p.fx * 6.8 + perpX * side * 3.8;
        p.vy = p.fy * 6.8 + perpY * side * 3.8;
        sound.playBlip(480, 0.05, 'sine', 0.04);
      } else if (!hasBall) {
        this.input.supportPress = true;
      }
    } else if (action === 'SHOOT_DOWN') {
      if (hasBall) {
        this.input.chargingShot = true;
        this.input.shotPower = 0.22;
      } else if (this.state === 'LIVE' && p.actionLock <= 0) {
        this.performSlideTackle(p);
      }
    } else if (action === 'SHOOT_UP') {
      if (this.input.chargingShot) {
        this.input.chargingShot = false;
        if (this.ball.owner === p) {
          this.performShot(p, this.input.shotPower);
        }
        this.input.shotPower = 0;
      }
    }
  }

  onActionRelease(action) {
    if (action === 'PASS') this.input.pressActive = false;
    if (action === 'FEINT') this.input.supportPress = false;
    if (action === 'SHOOT_UP') this.onActionPress('SHOOT_UP');
  }

  setMoveVector(dx, dy, sprint = false, dirKey = '') {
    if (dirKey && dirKey !== this.input.lastDirKey) {
      const now = performance.now();
      if (now - this.input.lastDirTapTime < 260 && dirKey === this.prevTapKey) {
        this.doubleTapSprint = true;
      }
      this.prevTapKey = dirKey;
      this.input.lastDirTapTime = now;
    }
    if (dx === 0 && dy === 0) {
      this.doubleTapSprint = false;
    }
    const len = Math.hypot(dx, dy);
    this.input.dx = len > 0 ? dx / len : 0;
    this.input.dy = len > 0 ? dy / len : 0;
    this.input.sprint = sprint || !!this.doubleTapSprint;
  }

  // Convert screen-relative D-pad (dx, dy) into world coordinates so pressing UP on D-pad moves UP on screen!
  screenDirToWorld(sdx, sdy) {
    if (sdx === 0 && sdy === 0) return { wx: 0, wy: 0 };
    // Invert IsometricCamera worldDeltaToScreen:
    // scr.dx = (wx * cosT - wy * sinT) * ppm
    // scr.dy = (wx * sinT + wy * cosT) * squash * ppm
    const rx = sdx;
    const ry = sdy / this.cam.squash;
    const wx = rx * this.cam.cosT + ry * this.cam.sinT;
    const wy = -rx * this.cam.sinT + ry * this.cam.cosT;
    const len = Math.hypot(wx, wy) || 1;
    return { wx: wx / len, wy: wy / len };
  }

  triggerGKDive(gk, sideSign) {
    if (!gk || gk.actionLock > 0) return;
    // Dive across goal (perpendicular to facing)
    const dir = this.attackDir(1 - gk.team);
    gk.diveDir = sideSign;
    gk.anim = sideSign < 0 ? 'gk_dive_left' : 'gk_dive_right';
    gk.animTime = 0;
    gk.actionLock = 0.65;
    gk.vx = 0;
    gk.vy = sideSign * 8.2 * (dir > 0 ? 1 : 1);
  }

  performPass(p, isLong = false, isOneTwo = false) {
    const target = this.findBestPassTarget(p, isLong);
    this.ball.owner = null;
    this.ball.pickupCooldown = 0.22;
    this.ball.lastTouchTeam = p.team;
    this.ball.lastTouchPlayer = p;

    let tx, ty;
    if (target) {
      const lead = isLong ? 0.55 : 0.28;
      tx = target.x + target.vx * lead;
      ty = target.y + target.vy * lead;
    } else {
      tx = p.x + p.fx * (isLong ? 22 : 12);
      ty = p.y + p.fy * (isLong ? 22 : 12);
    }

    const dx = tx - this.ball.x;
    const dy = ty - this.ball.y;
    const d = Math.hypot(dx, dy) || 1;
    const nx = dx / d;
    const ny = dy / d;

    p.fx = nx;
    p.fy = ny;
    p.dirIdx = angleToDirIndex(nx, ny, this.cam);
    p.anim = isLong ? 'long_pass' : 'pass';
    p.animTime = 0;
    p.actionLock = isLong ? 0.34 : 0.24;

    if (isLong) {
      const speed = clamp(12 + d * 0.42, 14, 24);
      this.ball.vx = nx * speed;
      this.ball.vy = ny * speed;
      this.ball.vz = clamp(6.5 + d * 0.16, 6.8, 12.2);
      sound.playKick(0.75);
    } else {
      const speed = clamp(11 + d * 0.58, 12.5, 22);
      this.ball.vx = nx * speed;
      this.ball.vy = ny * speed;
      this.ball.vz = 0.6;
      sound.playPass();
    }

    if (isOneTwo && p.team === 0) {
      p.oneTwoTimer = 2.6;
      this.showBanner('1-2!', '', 0.75);
    }

    if (p.team === 0 && target) {
      this.controlled = target;
    }
    this.spawnTurfDust(this.ball.x, this.ball.y, 4);
  }

  performShot(p, powerNorm = 0.7) {
    const attDir = this.attackDir(p.team);
    const goalX = attDir * PITCH_HALF_L;

    // Aim Y using player input or facing angle
    let aimY = clamp(p.fy * 5.2, -GOAL_HALF_W * 0.88, GOAL_HALF_W * 0.88);
    if (p.team === 0 && (this.input.dx !== 0 || this.input.dy !== 0)) {
      const wDir = this.screenDirToWorld(this.input.dx, this.input.dy);
      aimY = clamp(wDir.wy * 4.5, -GOAL_HALF_W * 0.92, GOAL_HALF_W * 0.92);
    } else if (p.team === 1) {
      aimY = (Math.random() > 0.5 ? 1 : -1) * (1.2 + Math.random() * (GOAL_HALF_W - 1.5));
    }

    // Slight accuracy variance based on shooting stat and power
    const acc = (100 - p.sho) * 0.032 + Math.max(0, powerNorm - 0.85) * 2.2;
    aimY += (Math.random() * 2 - 1) * acc;

    const dx = goalX - this.ball.x;
    const dy = aimY - this.ball.y;
    const d = Math.hypot(dx, dy) || 1;
    const nx = dx / d;
    const ny = dy / d;

    const speed = 22 + powerNorm * 14 + (p.sho - 70) * 0.14;
    const isHeader = this.ball.z > 0.9;

    this.ball.owner = null;
    this.ball.pickupCooldown = 0.25;
    this.ball.lastTouchTeam = p.team;
    this.ball.lastTouchPlayer = p;
    this.ball.vx = nx * speed;
    this.ball.vy = ny * speed;
    this.ball.vz = isHeader ? 2.4 : 2.8 + powerNorm * 6.4;
    this.ball.curveY = (p.fy - ny) * 2.4;

    p.fx = nx;
    p.fy = ny;
    p.dirIdx = angleToDirIndex(nx, ny, this.cam);
    p.anim = isHeader ? 'header' : 'shoot';
    p.animTime = 0;
    p.actionLock = 0.38;

    this.stats.shots[p.team]++;
    if (Math.abs(aimY) <= GOAL_HALF_W) this.stats.onTarget[p.team]++;

    if (this.state === 'PENALTY' || this.state === 'SHOOTOUT') {
      this.penaltyContext.taken = true;
      this.penaltyContext.resultTimer = 2.1;
    }

    sound.playShoot(powerNorm);
    this.cam.shake(2.0, 0.12);
    this.spawnTurfDust(this.ball.x, this.ball.y, 7);
  }

  performSlideTackle(p) {
    p.anim = 'tackle';
    p.animTime = 0;
    p.actionLock = 0.56;
    p.vx = p.fx * 9.8;
    p.vy = p.fy * 9.8;
    this.spawnTurfDust(p.x, p.y, 8);
    sound.playKick(0.3);
  }

  findBestPassTarget(passer, isLong = false) {
    let best = null;
    let bestScore = -1e9;
    let aimX = passer.fx;
    let aimY = passer.fy;

    if (passer.team === 0 && (this.input.dx !== 0 || this.input.dy !== 0)) {
      const w = this.screenDirToWorld(this.input.dx, this.input.dy);
      aimX = w.wx;
      aimY = w.wy;
    }

    for (const mate of this.players) {
      if (mate.team !== passer.team || mate === passer || mate.redCard) continue;
      const dx = mate.x - passer.x;
      const dy = mate.y - passer.y;
      const d = Math.hypot(dx, dy);
      if (d < 2.2 || d > (isLong ? 54 : 34)) continue;

      const dot = (dx / d) * aimX + (dy / d) * aimY;
      const idealDist = isLong ? 28 : 13;
      const distPenalty = Math.abs(d - idealDist) * 0.04;
      const forwardBonus = (mate.x - passer.x) * this.attackDir(passer.team) * 0.025;
      const score = dot * 3.0 - distPenalty + forwardBonus - (mate.isGK ? 1.5 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    return best;
  }

  switchToBestDefender(forceNext = false) {
    const candidates = this.players
      .filter((p) => p.team === 0 && !p.isGK && !p.redCard)
      .sort((a, b) => dist2(a.x, a.y, this.ball.x, this.ball.y) - dist2(b.x, b.y, this.ball.x, this.ball.y));

    if (candidates.length === 0) return;
    if (forceNext && this.controlled === candidates[0] && candidates[1]) {
      this.controlled = candidates[1];
    } else {
      this.controlled = candidates[0];
    }
  }

  spawnTurfDust(wx, wy, count = 5) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: wx + (Math.random() - 0.5) * 0.6,
        y: wy + (Math.random() - 0.5) * 0.6,
        z: 0.1 + Math.random() * 0.3,
        vx: (Math.random() - 0.5) * 2.5,
        vy: (Math.random() - 0.5) * 2.5,
        vz: 1.2 + Math.random() * 2.0,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.55,
        col: Math.random() > 0.4 ? '#65a30d' : '#d9f99d',
      });
    }
  }

  update(dt) {
    const clampedDt = Math.min(0.05, dt);
    this.stadium.update(clampedDt);
    this.updateParticles(clampedDt);

    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - clampedDt);
    }

    if (this.state === 'HALFTIME' || this.state === 'FULLTIME') {
      return;
    }

    if (this.state === 'KICKOFF') {
      this.stateTimer -= clampedDt;
      if (this.stateTimer <= 0 && this.kickoffTeam === 1) {
        // AI takes kickoff pass automatically
        this.state = 'LIVE';
        if (this.ball.owner) this.performPass(this.ball.owner, false, false);
      }
      this.updateAnimations(clampedDt);
      return;
    }

    if (this.state === 'GOAL') {
      this.stateTimer -= clampedDt;
      this.updateBallPhysics(clampedDt);
      this.updateAnimations(clampedDt);
      if (this.stateTimer <= 0) {
        this.setupKickoff(1 - this.lastScoringTeam);
      }
      return;
    }

    if (this.state === 'SET_PIECE') {
      this.stateTimer -= clampedDt;
      this.updateAnimations(clampedDt);
      if (this.stateTimer <= 0) {
        this.executeSetPiece();
      }
      return;
    }

    if (this.state === 'PENALTY' || this.state === 'SHOOTOUT') {
      this.updatePenaltyState(clampedDt);
      return;
    }

    // LIVE match clock
    const prevHalf = this.half;
    const gameSecPerRealSec = 2700 / (this.realMatchSeconds * 0.5);
    this.matchTimeSec += clampedDt * gameSecPerRealSec;

    if (prevHalf === 1 && this.matchTimeSec >= 2700) {
      this.matchTimeSec = 2700;
      this.state = 'HALFTIME';
      sound.playWhistle('half');
      this.showBanner('HALF TIME', `${this.homeTeam.code} ${this.score[0]} - ${this.score[1]} ${this.awayTeam.code}`, 99);
      return;
    }
    if (prevHalf === 2 && this.matchTimeSec >= 5400) {
      this.matchTimeSec = 5400;
      this.state = 'FULLTIME';
      sound.playWhistle('full');
      sound.playCrowdCheer(0.85);
      this.showBanner('FULL TIME', `${this.homeTeam.code} ${this.score[0]} - ${this.score[1]} ${this.awayTeam.code}`, 99);
      if (this.onMatchEnd) this.onMatchEnd();
      return;
    }

    // Track possession
    if (this.ball.owner) {
      this.stats.possessionTicks[this.ball.owner.team]++;
    }

    // Shot charge meter
    if (this.input.chargingShot) {
      this.input.shotPower = Math.min(1.0, this.input.shotPower + clampedDt * 1.65);
      if (this.ball.owner !== this.controlled) {
        this.input.chargingShot = false;
        this.input.shotPower = 0;
      }
    }

    // Update pass target indicator
    if (this.controlled && this.ball.owner === this.controlled) {
      this.passTarget = this.findBestPassTarget(this.controlled, false);
    } else {
      this.passTarget = null;
    }

    this.updatePlayers(clampedDt);
    this.updateReferee(clampedDt);
    this.updateBallPhysics(clampedDt);

    // Camera smoothly leads ahead of the ball in direction of play
    const leadX = this.ball.x + clamp(this.ball.vx * 0.28, -5, 5);
    const leadY = this.ball.y + clamp(this.ball.vy * 0.2, -3, 3);
    this.cam.update(leadX, leadY, clampedDt);
  }

  resumeSecondHalf() {
    if (this.state !== 'HALFTIME') return;
    this.half = 2;
    this.setupKickoff(1);
  }

  updatePenaltyState(dt) {
    const ctx = this.penaltyContext;
    if (!ctx) return;

    if (!ctx.taken) {
      if (ctx.kickingTeam === 0) {
        if (this.input.chargingShot) {
          this.input.shotPower = Math.min(1.0, this.input.shotPower + dt * 1.5);
        }
        // AI GK subtly shifts on the line
        ctx.gk.y = Math.sin(performance.now() * 0.005) * 1.3;
      } else {
        // AI kicker pauses then shoots
        this.shootout.aiShotTimer -= dt;
        if (this.shootout.aiShotTimer <= 0 && ctx.kicker) {
          this.performShot(ctx.kicker, 0.72 + Math.random() * 0.2);
        }
      }
    } else {
      ctx.resultTimer -= dt;
      this.updateBallPhysics(dt);
      // GK dive check
      if (ctx.gk && ctx.gk.actionLock <= 0 && ctx.kickingTeam === 1 && this.shootout.gkDiveDir === 0) {
        // User didn't press 4/6 yet; auto-ready
      } else if (ctx.gk && ctx.kickingTeam === 0 && ctx.gk.actionLock <= 0 && Math.abs(this.ball.x - ctx.goalX) < 10) {
        // AI GK dives!
        const dive = this.ball.y > 0.6 ? 1 : this.ball.y < -0.6 ? -1 : Math.random() > 0.5 ? 1 : -1;
        this.triggerGKDive(ctx.gk, dive);
      }

      if (ctx.gk && ctx.gk.actionLock > 0) {
        ctx.gk.x += ctx.gk.vx * dt;
        ctx.gk.y += ctx.gk.vy * dt;
        ctx.gk.vx *= 0.92;
        ctx.gk.vy *= 0.92;
        ctx.gk.actionLock = Math.max(0, ctx.gk.actionLock - dt);
      }

      if (ctx.resultTimer <= 0) {
        if (this.state === 'PENALTY') {
          // Return to live play via goal kick
          this.setupGoalKick(ctx.defTeam, 0);
        } else {
          // Advance shootout!
          this.advanceShootout(false);
        }
      }
    }
    this.updateAnimations(dt);
  }

  advanceShootout(scored) {
    const t = this.shootout.turnTeam;
    this.shootout.results[t].push(scored ? 'O' : 'X');
    if (scored) this.score[t]++;

    const r0 = this.shootout.results[0].length;
    const r1 = this.shootout.results[1].length;
    const s0 = this.score[0];
    const s1 = this.score[1];

    // Check shootout winner (best of 5, then sudden death)
    if (r0 === r1 && r0 >= 5 && s0 !== s1) {
      this.state = 'FULLTIME';
      sound.playWhistle('full');
      this.showBanner('SHOOTOUT WINNER!', `${s0 > s1 ? this.homeTeam.code : this.awayTeam.code} WINS ${s0}-${s1}`, 99);
      if (this.onMatchEnd) this.onMatchEnd();
      return;
    }
    if (r0 <= 5 && r1 <= 5) {
      const rem0 = 5 - r0;
      const rem1 = 5 - r1;
      if (s0 > s1 + rem1 || s1 > s0 + rem0) {
        this.state = 'FULLTIME';
        sound.playWhistle('full');
        this.showBanner('SHOOTOUT WINNER!', `${s0 > s1 ? this.homeTeam.code : this.awayTeam.code} WINS ${s0}-${s1}`, 99);
        if (this.onMatchEnd) this.onMatchEnd();
        return;
      }
    }

    this.shootout.turnTeam = 1 - t;
    if (this.shootout.turnTeam === 0) this.shootout.round++;
    this.setupPenaltyKick(this.shootout.turnTeam, true);
  }

  updatePlayers(dt) {
    const ballOwner = this.ball.owner;
    const possessionTeam = ballOwner ? ballOwner.team : this.ball.lastTouchTeam;

    // Auto-switch user control if ball is loose & close to another user teammate
    if (this.controlled && ballOwner && ballOwner.team === 0 && ballOwner !== this.controlled) {
      this.controlled = ballOwner;
    } else if (!ballOwner && this.controlled) {
      // Find closest user outfield player if user isn't actively closing down
      let best = this.controlled;
      let bestD = dist2(best.x, best.y, this.ball.x, this.ball.y);
      for (const p of this.players) {
        if (p.team !== 0 || p.isGK || p.redCard) continue;
        const d = dist2(p.x, p.y, this.ball.x, this.ball.y);
        if (d < bestD - 2.2) {
          bestD = d;
          best = p;
        }
      }
      if (best !== this.controlled && bestD < 8) {
        this.controlled = best;
      }
    }

    // Identify nearest AI defender to ball for pressing
    const aiPressers = [null, null];
    [0, 1].forEach((tIdx) => {
      let minD = 1e9;
      for (const p of this.players) {
        if (p.team !== tIdx || p.isGK || p.redCard || p === this.controlled) continue;
        const d = dist2(p.x, p.y, this.ball.x, this.ball.y);
        if (d < minD) {
          minD = d;
          aiPressers[tIdx] = p;
        }
      }
    });

    for (const p of this.players) {
      if (p.redCard) continue;
      if (p.feintCooldown > 0) p.feintCooldown = Math.max(0, p.feintCooldown - dt);
      if (p.oneTwoTimer > 0) p.oneTwoTimer = Math.max(0, p.oneTwoTimer - dt);

      if (p.actionLock > 0) {
        p.actionLock = Math.max(0, p.actionLock - dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= Math.pow(0.08, dt);
        p.vy *= Math.pow(0.08, dt);
        p.x = clamp(p.x, -PITCH_HALF_L - 1.5, PITCH_HALF_L + 1.5);
        p.y = clamp(p.y, -PITCH_HALF_W - 1.5, PITCH_HALF_W + 1.5);
        this.updateSingleAnim(p, dt);
        continue;
      }

      if (p === this.controlled) {
        this.updateUserPlayer(p, dt);
      } else if (p.isGK) {
        this.updateGoalkeeperAI(p, dt);
      } else {
        const isPresser = p === aiPressers[p.team] && (!ballOwner || ballOwner.team !== p.team);
        const isSupport = p.team === 0 && this.input.supportPress && p === aiPressers[0];
        this.updateFieldPlayerAI(p, dt, possessionTeam, isPresser || isSupport);
      }

      // Apply velocity & clamp
      p.x = clamp(p.x + p.vx * dt, -PITCH_HALF_L - 1.2, PITCH_HALF_L + 1.2);
      p.y = clamp(p.y + p.vy * dt, -PITCH_HALF_W - 1.2, PITCH_HALF_W + 1.2);

      // Soft player-player separation & tackle collision
      for (const other of this.players) {
        if (other.id <= p.id || other.redCard) continue;
        const dx = other.x - p.x;
        const dy = other.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.001 && d < 1.1) {
          const push = (1.1 - d) * 0.5;
          p.x -= (dx / d) * push;
          p.y -= (dy / d) * push;
          other.x += (dx / d) * push;
          other.y += (dy / d) * push;

          // Slide tackle foul / dispossession check
          if (p.team !== other.team) {
            this.checkTackleDuel(p, other);
          }
        }
      }

      this.updateSingleAnim(p, dt);
    }
  }

  checkTackleDuel(a, b) {
    const aTackling = a.anim === 'tackle' && a.actionLock > 0.12;
    const bTackling = b.anim === 'tackle' && b.actionLock > 0.12;
    if (!aTackling && !bTackling) return;

    const tackler = aTackling ? a : b;
    const victim = aTackling ? b : a;
    if (victim.anim === 'stumble') return;

    if (this.ball.owner === victim) {
      // Check angle: from behind = higher foul risk
      const dot = tackler.fx * victim.fx + tackler.fy * victim.fy;
      const foulChance = dot > 0.35 ? 0.45 : 0.12;
      if (Math.random() < foulChance) {
        this.triggerFoul(tackler, victim);
      } else {
        // Clean dispossession!
        this.ball.owner = tackler;
        this.ball.lastTouchTeam = tackler.team;
        this.ball.lastTouchPlayer = tackler;
        victim.anim = 'stumble';
        victim.animTime = 0;
        victim.actionLock = 0.45;
        sound.playKick(0.35);
      }
    }
  }

  triggerFoul(tackler, victim) {
    this.stats.fouls[tackler.team]++;
    victim.anim = 'stumble';
    victim.animTime = 0;
    victim.actionLock = 0.7;
    sound.playWhistle('foul');

    const defDir = this.attackDir(tackler.team);
    const ownGoalX = -defDir * PITCH_HALF_L;
    const inBox = Math.abs(victim.x - ownGoalX) < PENALTY_L && Math.abs(victim.y) < PENALTY_HALF_W;

    if (Math.random() < 0.45) {
      tackler.yellowCards++;
      if (tackler.yellowCards >= 2) {
        tackler.redCard = true;
        this.showBanner('RED CARD!', `${tackler.name} SENT OFF`, 2.2);
      } else {
        this.showBanner('YELLOW CARD', `${tackler.name} BOOKED`, 1.8);
      }
    }

    if (inBox) {
      this.setupPenaltyKick(victim.team, false);
    } else {
      this.setupFreeKick(victim.team, victim.x, victim.y);
    }
  }

  setupFreeKick(teamIdx, wx, wy) {
    this.state = 'SET_PIECE';
    this.stateTimer = 0.9;
    this.setPieceInfo = { type: 'FREE_KICK', team: teamIdx, x: clamp(wx, -PITCH_HALF_L + 3, PITCH_HALF_L - 3), y: clamp(wy, -PITCH_HALF_W + 3, PITCH_HALF_W - 3) };
    this.ball.owner = null;
    this.ball.x = this.setPieceInfo.x;
    this.ball.y = this.setPieceInfo.y;
    this.ball.z = 0.14;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.showBanner('FREE KICK', teamIdx === 0 ? this.homeTeam.code : this.awayTeam.code, 1.3);
  }

  setupThrowIn(teamIdx, wx, wy) {
    this.state = 'SET_PIECE';
    this.stateTimer = 0.75;
    const edgeY = wy < 0 ? -PITCH_HALF_W : PITCH_HALF_W;
    this.setPieceInfo = { type: 'THROW_IN', team: teamIdx, x: clamp(wx, -PITCH_HALF_L + 2, PITCH_HALF_L - 2), y: edgeY };
    this.ball.owner = null;
    this.ball.x = this.setPieceInfo.x;
    this.ball.y = edgeY;
    this.ball.z = 0.14;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.showBanner('THROW IN', teamIdx === 0 ? this.homeTeam.code : this.awayTeam.code, 1.0);
    sound.playWhistle('short');
  }

  setupGoalKick(defTeam, ySign) {
    this.state = 'SET_PIECE';
    this.stateTimer = 0.85;
    const dir = this.attackDir(defTeam);
    const gx = -dir * (PITCH_HALF_L - 5.2);
    const gy = ySign * 4.5;
    this.setPieceInfo = { type: 'GOAL_KICK', team: defTeam, x: gx, y: gy };
    this.ball.owner = null;
    this.ball.x = gx;
    this.ball.y = gy;
    this.ball.z = 0.14;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.showBanner('GOAL KICK', defTeam === 0 ? this.homeTeam.code : this.awayTeam.code, 1.1);
  }

  setupCornerKick(attTeam, ySign) {
    this.stats.corners[attTeam]++;
    this.state = 'SET_PIECE';
    this.stateTimer = 0.95;
    const dir = this.attackDir(attTeam);
    const cx = dir * (PITCH_HALF_L - 0.8);
    const cy = (ySign < 0 ? -1 : 1) * (PITCH_HALF_W - 0.8);
    this.setPieceInfo = { type: 'CORNER', team: attTeam, x: cx, y: cy };
    this.ball.owner = null;
    this.ball.x = cx;
    this.ball.y = cy;
    this.ball.z = 0.14;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.showBanner('CORNER KICK', attTeam === 0 ? this.homeTeam.code : this.awayTeam.code, 1.2);
    sound.playWhistle('short');
  }

  executeSetPiece() {
    const info = this.setPieceInfo;
    this.state = 'LIVE';
    if (!info) return;

    const taker =
      info.type === 'GOAL_KICK'
        ? this.players.find((p) => p.team === info.team && p.isGK)
        : this.players
            .filter((p) => p.team === info.team && !p.isGK && !p.redCard)
            .sort((a, b) => dist2(a.x, a.y, info.x, info.y) - dist2(b.x, b.y, info.x, info.y))[0];

    if (taker) {
      taker.x = info.x;
      taker.y = info.y;
      taker.fx = this.attackDir(info.team);
      taker.fy = info.y > 0 ? -0.3 : info.y < 0 ? 0.3 : 0;
      this.ball.owner = taker;
      if (info.team === 0) this.controlled = taker;

      if (info.type === 'CORNER') {
        // Whip cross into the 6-yard box!
        const dir = this.attackDir(info.team);
        const targetX = dir * (PITCH_HALF_L - 8.5);
        const targetY = (Math.random() - 0.5) * 6;
        const dx = targetX - info.x;
        const dy = targetY - info.y;
        const d = Math.hypot(dx, dy) || 1;
        this.ball.owner = null;
        this.ball.pickupCooldown = 0.25;
        this.ball.vx = (dx / d) * 19;
        this.ball.vy = (dy / d) * 19;
        this.ball.vz = 8.4;
        taker.anim = 'long_pass';
        taker.animTime = 0;
        taker.actionLock = 0.35;
        sound.playKick(0.75);
      } else if (info.type === 'GOAL_KICK') {
        this.performPass(taker, true, false);
      } else if (info.team === 1) {
        this.performPass(taker, info.type === 'FREE_KICK' && Math.random() > 0.5, false);
      }
    }
  }

  updateUserPlayer(p, dt) {
    const hasBall = this.ball.owner === p;
    const baseMaxSpd = 6.2 + (p.spd - 70) * 0.085;
    const sprinting = this.input.sprint && p.stamina > 0.05;
    const maxSpd = sprinting ? baseMaxSpd * 1.28 : hasBall ? baseMaxSpd * 0.94 : baseMaxSpd;

    if (sprinting && (this.input.dx !== 0 || this.input.dy !== 0)) {
      p.stamina = Math.max(0, p.stamina - dt * 0.28);
    } else {
      p.stamina = Math.min(1, p.stamina + dt * 0.16);
    }

    if (this.input.dx !== 0 || this.input.dy !== 0) {
      const wDir = this.screenDirToWorld(this.input.dx, this.input.dy);
      p.vx = wDir.wx * maxSpd;
      p.vy = wDir.wy * maxSpd;
      p.fx = wDir.wx;
      p.fy = wDir.wy;
      p.dirIdx = angleToDirIndex(p.fx, p.fy, this.cam);
      p.anim = hasBall ? 'dribble' : sprinting ? 'sprint' : 'run';
    } else if (this.input.pressActive && !hasBall) {
      // Auto-jockey toward ball handler
      const dx = this.ball.x - p.x;
      const dy = this.ball.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      p.vx = (dx / d) * maxSpd * 0.96;
      p.vy = (dy / d) * maxSpd * 0.96;
      p.fx = dx / d;
      p.fy = dy / d;
      p.dirIdx = angleToDirIndex(p.fx, p.fy, this.cam);
      p.anim = 'run';
    } else {
      p.vx *= Math.pow(0.02, dt);
      p.vy *= Math.pow(0.02, dt);
      p.anim = 'idle';
    }
  }

  updateGoalkeeperAI(gk, dt) {
    const defDir = this.attackDir(gk.team);
    const goalX = -defDir * (PITCH_HALF_L - 1.3);
    const hasBall = this.ball.owner === gk;

    if (hasBall) {
      gk.aiDecisionTimer -= dt;
      gk.vx = 0;
      gk.vy = 0;
      gk.fx = defDir;
      gk.fy = 0;
      gk.dirIdx = angleToDirIndex(gk.fx, gk.fy, this.cam);
      gk.anim = 'gk_catch';
      if (gk.aiDecisionTimer <= 0) {
        this.performPass(gk, Math.random() > 0.45, false);
      }
      return;
    }

    // Track ball angle along goalmouth
    const targetY = clamp(this.ball.y * 0.36, -GOAL_HALF_W * 0.9, GOAL_HALF_W * 0.9);
    const ballDist = dist2(gk.x, gk.y, this.ball.x, this.ball.y);
    const threatInBox = Math.abs(this.ball.x - goalX) < 13 && Math.abs(this.ball.y) < 11 && !this.ball.owner;

    // Dive for fast incoming shots
    const shotHeadingToGoal =
      Math.sign(this.ball.vx) === -defDir &&
      Math.abs(this.ball.vx) > 10 &&
      Math.abs(this.ball.x - goalX) < 15 &&
      Math.abs(this.ball.y - gk.y) > 0.9;

    if (shotHeadingToGoal && gk.actionLock <= 0) {
      const diveSide = this.ball.y > gk.y ? 1 : -1;
      const gkSkill = this.difficulty === 'WORLD' ? 0.85 : this.difficulty === 'PRO' ? 0.65 : 0.42;
      if (Math.random() < gkSkill) {
        this.triggerGKDive(gk, diveSide);
        return;
      }
    }

    const tx = threatInBox ? clamp(this.ball.x, goalX - 2, goalX + defDir * 9) : goalX;
    const ty = threatInBox ? this.ball.y : targetY;
    const dx = tx - gk.x;
    const dy = ty - gk.y;
    const d = Math.hypot(dx, dy);

    if (d > 0.3) {
      const spd = threatInBox ? 6.4 : 4.8;
      gk.vx = (dx / d) * spd;
      gk.vy = (dy / d) * spd;
      gk.anim = 'run';
    } else {
      gk.vx = 0;
      gk.vy = 0;
      gk.anim = 'gk_ready';
    }
    const lookX = this.ball.x - gk.x;
    const lookY = this.ball.y - gk.y;
    const ld = Math.hypot(lookX, lookY) || 1;
    gk.fx = lookX / ld;
    gk.fy = lookY / ld;
    gk.dirIdx = angleToDirIndex(gk.fx, gk.fy, this.cam);
  }

  updateFieldPlayerAI(p, dt, possessionTeam, isPresser) {
    const attDir = this.attackDir(p.team);
    const hasBall = this.ball.owner === p;
    const baseMaxSpd = (5.7 + (p.spd - 70) * 0.075) * (this.difficulty === 'AMATEUR' && p.team === 1 ? 0.86 : this.difficulty === 'WORLD' && p.team === 1 ? 1.07 : 0.98);

    if (hasBall) {
      // AI Ball Carrier Decision Making
      p.aiDecisionTimer -= dt;
      const goalX = attDir * PITCH_HALF_L;
      const distToGoal = dist2(p.x, p.y, goalX, 0);

      // Shoot if in range with decent angle
      if (distToGoal < 23 && Math.abs(p.y) < 16 && p.aiDecisionTimer <= 0) {
        this.performShot(p, 0.65 + Math.random() * 0.3);
        return;
      }

      // Check nearby defender pressure
      let closestOpp = 99;
      for (const o of this.players) {
        if (o.team === p.team || o.redCard) continue;
        const d = dist2(p.x, p.y, o.x, o.y);
        if (d < closestOpp) closestOpp = d;
      }

      if ((closestOpp < 3.6 || p.aiDecisionTimer < -0.5) && Math.random() < 0.72) {
        const mate = this.findBestPassTarget(p, distToGoal > 35 && Math.random() < 0.35);
        if (mate && (mate.x - p.x) * attDir > -6) {
          this.performPass(p, distToGoal > 42 && Math.random() < 0.35, false);
          return;
        }
      }

      if (p.aiDecisionTimer <= 0) p.aiDecisionTimer = 0.45 + Math.random() * 0.45;

      // Dribble toward opponent goal with slight weave
      const dx = goalX - p.x;
      const dy = (0 - p.y) * 0.45;
      const d = Math.hypot(dx, dy) || 1;
      p.vx = (dx / d) * baseMaxSpd * 0.92;
      p.vy = (dy / d) * baseMaxSpd * 0.92;
      p.fx = dx / d;
      p.fy = dy / d;
      p.dirIdx = angleToDirIndex(p.fx, p.fy, this.cam);
      p.anim = 'dribble';
      return;
    }

    // Off-ball movement: One-Two overlap, Pressing, or Tactical Formation Anchor
    if (p.oneTwoTimer > 0) {
      p.vx = attDir * baseMaxSpd * 1.18;
      p.vy = 0;
      p.fx = attDir;
      p.fy = 0;
      p.dirIdx = angleToDirIndex(p.fx, p.fy, this.cam);
      p.anim = 'sprint';
      return;
    }

    if (isPresser) {
      const dx = this.ball.x - p.x;
      const dy = this.ball.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      p.vx = (dx / d) * baseMaxSpd * 1.04;
      p.vy = (dy / d) * baseMaxSpd * 1.04;
      p.fx = dx / d;
      p.fy = dy / d;
      p.dirIdx = angleToDirIndex(p.fx, p.fy, this.cam);
      p.anim = d > 6 ? 'sprint' : 'run';

      // AI defender slide tackle chance if opponent has ball
      if (p.team === 1 && this.ball.owner && this.ball.owner.team === 0 && d < 2.1 && Math.random() < 0.025) {
        this.performSlideTackle(p);
      }
      return;
    }

    // Tactical Anchor shifted by ball position & team possession
    const inPossession = possessionTeam === p.team;
    const ballProgress = (this.ball.x * attDir) / PITCH_HALF_L; // -1..+1
    const shiftX = ballProgress * 18 + (inPossession ? 10 : -8);
    const shiftY = this.ball.y * 0.26;

    let anchorX = p.baseX * (PITCH_HALF_L * 0.82) * attDir + shiftX * attDir;
    let anchorY = p.baseY * (PITCH_HALF_W * 0.85) + shiftY;

    // Strikers push onto shoulder of defense when attacking
    if (inPossession && p.index >= 8) {
      anchorX += attDir * 7.5;
    }

    anchorX = clamp(anchorX, -PITCH_HALF_L + 4, PITCH_HALF_L - 4);
    anchorY = clamp(anchorY, -PITCH_HALF_W + 3, PITCH_HALF_W - 3);

    const dx = anchorX - p.x;
    const dy = anchorY - p.y;
    const d = Math.hypot(dx, dy);

    if (d > 1.4) {
      const spd = d > 10 ? baseMaxSpd * 0.96 : baseMaxSpd * 0.72;
      p.vx = (dx / d) * spd;
      p.vy = (dy / d) * spd;
      p.fx = dx / d;
      p.fy = dy / d;
      p.dirIdx = angleToDirIndex(p.fx, p.fy, this.cam);
      p.anim = d > 9 ? 'run' : 'walk';
    } else {
      p.vx *= Math.pow(0.05, dt);
      p.vy *= Math.pow(0.05, dt);
      const lx = this.ball.x - p.x;
      const ly = this.ball.y - p.y;
      const ld = Math.hypot(lx, ly) || 1;
      p.fx = lx / ld;
      p.fy = ly / ld;
      p.dirIdx = angleToDirIndex(p.fx, p.fy, this.cam);
      p.anim = 'idle';
    }
  }

  updateReferee(dt) {
    const r = this.referee;
    // Stay 9-14m away from the ball near midfield/play axis
    const tx = clamp(this.ball.x * 0.72, -38, 38);
    const ty = clamp(this.ball.y - 10, -PITCH_HALF_W + 3, PITCH_HALF_W - 3);
    const dx = tx - r.x;
    const dy = ty - r.y;
    const d = Math.hypot(dx, dy);
    if (d > 2.2) {
      const spd = d > 12 ? 5.6 : 3.6;
      r.vx = (dx / d) * spd;
      r.vy = (dy / d) * spd;
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.fx = dx / d;
      r.fy = dy / d;
      r.dirIdx = angleToDirIndex(r.fx, r.fy, this.cam);
      r.anim = d > 10 ? 'run' : 'walk';
    } else {
      r.anim = 'idle';
    }
    this.updateSingleAnim(r, dt);
  }

  updateSingleAnim(entity, dt) {
    const meta = ANIMS[entity.anim] || ANIMS.idle;
    entity.animTime += dt * meta.speed;
    if (meta.loop) {
      if (entity.animTime >= meta.frames) entity.animTime %= meta.frames;
    } else {
      if (entity.animTime >= meta.frames - 1) entity.animTime = meta.frames - 1;
    }
  }

  updateAnimations(dt) {
    for (const p of this.players) {
      if (!p.redCard) this.updateSingleAnim(p, dt);
    }
    this.updateSingleAnim(this.referee, dt);
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z = Math.max(0, pt.z + pt.vz * dt);
      pt.vz -= GRAVITY * 0.65 * dt;
    }
  }

  updateBallPhysics(dt) {
    const b = this.ball;
    if (b.pickupCooldown > 0) b.pickupCooldown = Math.max(0, b.pickupCooldown - dt);

    if (b.owner) {
      const p = b.owner;
      const dribbleBounce = p.anim === 'dribble' ? Math.abs(Math.sin(p.animTime * 0.9)) * 0.35 : 0;
      const offset = 0.68 + dribbleBounce;
      b.x = p.x + p.fx * offset;
      b.y = p.y + p.fy * offset;
      b.z = 0.14;
      b.vx = p.vx;
      b.vy = p.vy;
      b.vz = 0;
      b.spin += Math.hypot(p.vx, p.vy) * dt * 2.8;
      return;
    }

    // Free ball flight & turf physics
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.vy += b.curveY * dt;
    b.curveY *= Math.pow(0.4, dt);

    b.z += b.vz * dt;
    b.vz -= GRAVITY * dt;

    if (b.z <= 0.14) {
      b.z = 0.14;
      if (b.vz < -2.2) {
        b.vz = -b.vz * 0.56;
        sound.playKick(0.18);
      } else {
        b.vz = 0;
      }
      // Ground rolling friction
      const drag = Math.pow(0.28, dt);
      b.vx *= drag;
      b.vy *= drag;
    } else {
      // Air drag
      const airDrag = Math.pow(0.84, dt);
      b.vx *= airDrag;
      b.vy *= airDrag;
    }

    b.spin += Math.hypot(b.vx, b.vy) * dt * 3.2;

    // Goalpost & Crossbar Collisions
    [-1, 1].forEach((side) => {
      const gx = side * PITCH_HALF_L;
      if (Math.abs(b.x - gx) < 0.35 && b.z < GOAL_HEIGHT + 0.2) {
        // Posts
        [-GOAL_HALF_W, GOAL_HALF_W].forEach((py) => {
          if (Math.abs(b.y - py) < 0.32) {
            b.vx = -b.vx * 0.65;
            b.vy += (b.y - py) * 5;
            sound.playPost();
            this.cam.shake(3.0, 0.2);
          }
        });
        // Crossbar
        if (Math.abs(b.y) <= GOAL_HALF_W && Math.abs(b.z - GOAL_HEIGHT) < 0.28) {
          b.vx = -b.vx * 0.65;
          b.vz = -b.vz * 0.55;
          sound.playPost();
          this.cam.shake(3.0, 0.2);
        }
      }
    });

    // Player Ball Pickup / GK Save
    if (b.pickupCooldown <= 0 && (this.state === 'LIVE' || this.state === 'PENALTY' || this.state === 'SHOOTOUT')) {
      for (const p of this.players) {
        if (p.redCard || p.actionLock > 0.28) continue;
        const reach = p.isGK ? (p.anim.startsWith('gk_dive') ? 1.85 : 1.35) : 0.95;
        const maxZ = p.isGK ? 2.1 : 1.25;
        if (b.z <= maxZ && dist2(p.x, p.y, b.x, b.y) < reach) {
          if (this.state === 'PENALTY' || this.state === 'SHOOTOUT') {
            if (p === this.penaltyContext?.gk) {
              // Heroic penalty save!
              b.vx = -b.vx * 0.35;
              b.vy = (Math.random() - 0.5) * 6;
              b.vz = 2.0;
              b.pickupCooldown = 0.4;
              sound.playKick(0.6);
              sound.playCrowdCheer(0.8);
              this.showBanner('WHAT A SAVE!', `${p.name} DENIES IT!`, 1.8);
              if (this.state === 'SHOOTOUT') {
                this.penaltyContext.resultTimer = 1.1;
                setTimeout(() => {
                  if (this.state === 'SHOOTOUT') this.advanceShootout(false);
                }, 900);
              }
              return;
            }
          }

          b.owner = p;
          b.lastTouchTeam = p.team;
          b.lastTouchPlayer = p;
          if (p.isGK) {
            p.anim = 'gk_catch';
            p.animTime = 0;
            p.aiDecisionTimer = 0.75;
            sound.playKick(0.25);
          } else if (p.team === 0) {
            this.controlled = p;
          }
          return;
        }
      }
    }

    // Check Goals & Out-of-Bounds
    if (this.state === 'LIVE' || this.state === 'PENALTY' || this.state === 'SHOOTOUT') {
      // Right Goal (+PITCH_HALF_L)
      if (b.x > PITCH_HALF_L + 0.15) {
        if (Math.abs(b.y) < GOAL_HALF_W - 0.12 && b.z <= GOAL_HEIGHT) {
          this.handleGoal('right');
          return;
        } else if (this.state === 'LIVE') {
          const attTeam = this.attackDir(0) > 0 ? 0 : 1;
          if (b.lastTouchTeam === attTeam) {
            this.setupGoalKick(1 - attTeam, b.y >= 0 ? 1 : -1);
          } else {
            this.setupCornerKick(attTeam, b.y >= 0 ? 1 : -1);
          }
          return;
        }
      }
      // Left Goal (-PITCH_HALF_L)
      if (b.x < -PITCH_HALF_L - 0.15) {
        if (Math.abs(b.y) < GOAL_HALF_W - 0.12 && b.z <= GOAL_HEIGHT) {
          this.handleGoal('left');
          return;
        } else if (this.state === 'LIVE') {
          const attTeam = this.attackDir(0) < 0 ? 0 : 1;
          if (b.lastTouchTeam === attTeam) {
            this.setupGoalKick(1 - attTeam, b.y >= 0 ? 1 : -1);
          } else {
            this.setupCornerKick(attTeam, b.y >= 0 ? 1 : -1);
          }
          return;
        }
      }
      // Sidelines (Throw-ins)
      if (this.state === 'LIVE' && (b.y < -PITCH_HALF_W - 0.25 || b.y > PITCH_HALF_W + 0.25)) {
        this.setupThrowIn(1 - b.lastTouchTeam, b.x, b.y);
        return;
      }
    }

    // Keep ball inside goal net box during GOAL celebration
    if (this.state === 'GOAL') {
      const gx = this.lastGoalSide === 'right' ? PITCH_HALF_L : -PITCH_HALF_L;
      const backX = gx + (this.lastGoalSide === 'right' ? GOAL_DEPTH - 0.2 : -GOAL_DEPTH + 0.2);
      if (this.lastGoalSide === 'right' && b.x > backX) {
        b.x = backX;
        b.vx = -Math.abs(b.vx) * 0.25;
      }
      if (this.lastGoalSide === 'left' && b.x < backX) {
        b.x = backX;
        b.vx = Math.abs(b.vx) * 0.25;
      }
      b.y = clamp(b.y, -GOAL_HALF_W + 0.2, GOAL_HALF_W - 0.2);
    }
  }

  handleGoal(side) {
    this.lastGoalSide = side;
    // Which team attacks this side?
    const scoringTeam = side === 'right' ? (this.attackDir(0) > 0 ? 0 : 1) : this.attackDir(0) < 0 ? 0 : 1;
    this.lastScoringTeam = scoringTeam;

    this.stadium.triggerNetRipple(side, this.ball.y, this.ball.z);
    this.stadium.triggerCrowdRoar(1.0);
    sound.playNet();
    sound.playCrowdCheer(1.0);
    sound.playWhistle('short');
    this.cam.shake(4.0, 0.35);

    if (this.state === 'SHOOTOUT') {
      this.showBanner('GOAL!', `${this.penaltyContext?.kicker?.name || 'STRIKER'} SCORES!`, 1.4);
      this.state = 'GOAL';
      setTimeout(() => {
        if (this.subMode === 'PENALTY_SHOOTOUT' && this.state !== 'FULLTIME') {
          this.advanceShootout(true);
        }
      }, 1300);
      return;
    }

    this.score[scoringTeam]++;
    this.state = 'GOAL';
    this.stateTimer = 2.6;

    const scorer = this.ball.lastTouchPlayer && this.ball.lastTouchPlayer.team === scoringTeam
      ? this.ball.lastTouchPlayer
      : this.players.find((p) => p.team === scoringTeam && p.index === 10);

    for (const p of this.players) {
      if (p.team === scoringTeam && !p.redCard) {
        p.anim = 'celebrate';
        p.animTime = Math.random() * 4;
      }
    }

    const teamCode = scoringTeam === 0 ? this.homeTeam.code : this.awayTeam.code;
    this.showBanner('GOAL!', `${teamCode} · ${scorer ? scorer.name : ''}`, 2.5);
  }

  render(ctx) {
    // 1. Pitch & Stadium Stands
    this.stadium.drawPitchAndStadium(ctx, this.cam);

    // 2. Collect depth-sorted drawables (players, referee, ball, particles, goals)
    const items = [];

    // Goals sorted by depth at goal center
    items.push({
      depth: this.cam.depthOf(-PITCH_HALF_L - 0.5, 0),
      draw: () => this.stadium.drawGoal(ctx, this.cam, 'left'),
    });
    items.push({
      depth: this.cam.depthOf(PITCH_HALF_L + 0.5, 0),
      draw: () => this.stadium.drawGoal(ctx, this.cam, 'right'),
    });

    // Players
    for (const p of this.players) {
      if (p.redCard) continue;
      const scr = this.cam.worldToScreen(p.x, p.y, p.z);
      if (scr.x < -30 || scr.x > CANVAS_W + 30 || scr.y < -30 || scr.y > CANVAS_H + 45) continue;

      items.push({
        depth: this.cam.depthOf(p.x, p.y),
        draw: () => {
          // Ground shadow ellipse
          ctx.fillStyle = 'rgba(10, 22, 8, 0.42)';
          ctx.beginPath();
          ctx.ellipse(scr.x, scr.y + 1, 7.2, 3.6, 0, 0, Math.PI * 2);
          ctx.fill();

          this.sprites.drawPlayer(ctx, p.atlasKey, p.anim, Math.floor(p.animTime), p.dirIdx, scr.x, scr.y, 0.92);

          // Red downward triangle over controlled player (matching Screenshot 5!)
          if (p === this.controlled) {
            this.drawMarkerTriangle(ctx, scr.x, scr.y - 36, '#ef4444');
          } else if (p === this.passTarget) {
            // Yellow downward triangle over pass target!
            this.drawMarkerTriangle(ctx, scr.x, scr.y - 36, '#facc15');
          }
        },
      });
    }

    // Referee
    {
      const r = this.referee;
      const scr = this.cam.worldToScreen(r.x, r.y, 0);
      if (scr.x >= -30 && scr.x <= CANVAS_W + 30 && scr.y >= -30 && scr.y <= CANVAS_H + 45) {
        items.push({
          depth: this.cam.depthOf(r.x, r.y),
          draw: () => {
            ctx.fillStyle = 'rgba(10, 22, 8, 0.36)';
            ctx.beginPath();
            ctx.ellipse(scr.x, scr.y + 1, 6.8, 3.2, 0, 0, Math.PI * 2);
            ctx.fill();
            this.sprites.drawPlayer(ctx, r.atlasKey, r.anim, Math.floor(r.animTime), r.dirIdx, scr.x, scr.y, 0.9);
          },
        });
      }
    }

    // Ball
    {
      const b = this.ball;
      const gScr = this.cam.worldToScreen(b.x, b.y, 0);
      const bScr = this.cam.worldToScreen(b.x, b.y, b.z);
      const shadowScale = clamp(1 - b.z * 0.1, 0.4, 1);
      items.push({
        depth: this.cam.depthOf(b.x, b.y) + 0.12,
        draw: () => {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
          ctx.beginPath();
          ctx.ellipse(gScr.x, gScr.y + 0.5, 4.2 * shadowScale, 2.2 * shadowScale, 0, 0, Math.PI * 2);
          ctx.fill();
          this.sprites.drawBall(ctx, bScr.x, bScr.y - 2, b.spin, 0.88);
        },
      });
    }

    // Sort back-to-front
    items.sort((a, b) => a.depth - b.depth);
    for (let i = 0; i < items.length; i++) {
      items[i].draw();
    }

    // Turf Dust Particles
    for (const pt of this.particles) {
      const s = this.cam.worldToScreen(pt.x, pt.y, pt.z);
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.col;
      ctx.fillRect(Math.round(s.x), Math.round(s.y), 2.2, 2.2);
    }
    ctx.globalAlpha = 1;

    // Off-screen Ball / Goal Yellow Edge Arrow (like Screenshot 1 & 4!)
    this.drawOffscreenIndicator(ctx);
  }

  drawMarkerTriangle(ctx, x, y, color) {
    const bob = Math.sin(performance.now() * 0.008) * 1.4;
    const ty = Math.round(y + bob);
    const tx = Math.round(x);
    ctx.beginPath();
    ctx.moveTo(tx - 5, ty - 7);
    ctx.lineTo(tx + 5, ty - 7);
    ctx.lineTo(tx, ty);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#090d12';
    ctx.stroke();
  }

  drawOffscreenIndicator(ctx) {
    if (!this.controlled) return;
    // Point toward opponent goal when user has ball, or toward ball if ball is offscreen
    const bScr = this.cam.worldToScreen(this.ball.x, this.ball.y, this.ball.z);
    let targetScr = null;
    if (bScr.x < 8 || bScr.x > CANVAS_W - 8 || bScr.y < 24 || bScr.y > CANVAS_H - 28) {
      targetScr = bScr;
    } else if (this.ball.owner && this.ball.owner.team === 0) {
      const gx = this.attackDir(0) * PITCH_HALF_L;
      const gScr = this.cam.worldToScreen(gx, 0, 1);
      if (gScr.x < 4 || gScr.x > CANVAS_W - 4 || gScr.y < 22 || gScr.y > CANVAS_H - 22) {
        targetScr = gScr;
      }
    }

    if (!targetScr) return;
    const cx = CANVAS_W * 0.5;
    const cy = CANVAS_H * 0.52;
    const dx = targetScr.x - cx;
    const dy = targetScr.y - cy;
    const ang = Math.atan2(dy, dx);
    const edgeX = clamp(cx + Math.cos(ang) * 138, 12, CANVAS_W - 12);
    const edgeY = clamp(cy + Math.sin(ang) * 165, 34, CANVAS_H - 34);

    ctx.save();
    ctx.translate(edgeX, edgeY);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-4, -5);
    ctx.lineTo(-4, 5);
    ctx.closePath();
    ctx.fillStyle = '#facc15';
    ctx.fill();
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = '#0a0e14';
    ctx.stroke();
    ctx.restore();
  }
}
