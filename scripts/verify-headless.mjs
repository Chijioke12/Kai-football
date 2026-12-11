// Headless 11v11 & Shootout Match Verification Harness
// Runs full FootballEngine simulations at 60Hz (dt = 1/60) without a browser
// to audit fairness, AI behavior, ball physics, set pieces, shootouts, and edge cases.

globalThis.window = globalThis;

const { FootballEngine } = await import('../src/engine.js');
const { PITCH_HALF_L, PITCH_HALF_W, GOAL_HALF_W, GOAL_HEIGHT } = await import('../src/pitch.js');
const { TEAMS } = await import('../src/teams.js');
const { sound } = await import('../src/audio.js');

sound.setMuted(true);

function makeDummySprites() {
  return {
    bakeMatchSprites: () => 25016,
    drawPlayer: () => {},
    drawBall: () => {},
    drawCrowdFan: () => {},
  };
}

function runHeadlessMatch(homeIdx, awayIdx, options = {}) {
  const sprites = makeDummySprites();
  let ended = false;
  const engine = new FootballEngine(sprites, () => {
    ended = true;
  });

  // Auto-pilot user team lightly if simulateUser = true, else test AI-only vs AI or smart user agent
  const simulateUserAgent = options.simulateUserAgent !== false;
  engine.startMatch(TEAMS[homeIdx], TEAMS[awayIdx], {
    durationSec: options.durationSec ?? 180,
    difficulty: options.difficulty ?? 'PRO',
    homeFormation: options.homeFormation ?? TEAMS[homeIdx].formation,
    awayFormation: options.awayFormation ?? TEAMS[awayIdx].formation,
    mode: options.mode ?? 'MATCH',
  });

  const dt = 1 / 60;
  const maxSteps = options.maxSteps ?? 180 * 60 * 3; // generous cap
  const anomalies = [];
  const stateCounts = {};
  let stuckBallTicks = 0;
  let lastBallPos = `${engine.ball.x.toFixed(2)},${engine.ball.y.toFixed(2)}`;
  let halftimeReached = false;
  let maxBallSpeed = 0;
  let setPieceStalls = 0;
  let kickoffsSeen = 0;
  let prevState = '';

  for (let step = 0; step < maxSteps; step++) {
    // Track state transitions
    if (engine.state !== prevState) {
      if (engine.state === 'KICKOFF') kickoffsSeen++;
      prevState = engine.state;
    }
    stateCounts[engine.state] = (stateCounts[engine.state] || 0) + 1;

    // Simple bot for the user-controlled player (Team 0) when simulateUserAgent is true
    if (simulateUserAgent && engine.controlled && (engine.state === 'LIVE' || engine.state === 'KICKOFF')) {
      const p = engine.controlled;
      const hasBall = engine.ball.owner === p;
      const attDir = engine.attackDir(0);
      if (engine.state === 'KICKOFF' && engine.kickoffTeam === 0 && engine.stateTimer < 0.3) {
        engine.onActionPress('PASS');
      } else if (hasBall) {
        const goalX = attDir * PITCH_HALF_L;
        const dxGoal = goalX - p.x;
        const dyGoal = -p.y * 0.6;
        const dGoal = Math.hypot(dxGoal, p.y);
        const scrGoal = engine.cam.worldDeltaToScreen(dxGoal, dyGoal);
        engine.setMoveVector(scrGoal.dx, scrGoal.dy, dGoal > 18);
        if (dGoal < 21 && Math.abs(p.y) < 15 && step % 40 === 0) {
          engine.onActionPress('SHOOT_DOWN');
          engine.input.shotPower = 0.72;
          engine.onActionRelease('SHOOT_UP');
        } else if (step % 75 === 0) {
          engine.onActionPress('PASS');
        }
      } else {
        // Chase ball
        const dx = engine.ball.x - p.x;
        const dy = engine.ball.y - p.y;
        const scr = engine.cam.worldDeltaToScreen(dx, dy);
        engine.setMoveVector(scr.dx, scr.dy, Math.hypot(dx, dy) > 8);
        if (Math.hypot(dx, dy) < 2.0 && engine.ball.owner && engine.ball.owner.team === 1 && step % 35 === 0) {
          engine.onActionPress('SHOOT_DOWN');
          engine.onActionRelease('SHOOT_UP');
        }
      }
    } else if ((engine.state === 'SHOOTOUT' || engine.state === 'PENALTY') && engine.penaltyContext && !engine.penaltyContext.taken) {
      if (engine.penaltyContext.kickingTeam === 0 && step % 35 === 0) {
        const dirY = Math.random() > 0.5 ? 1 : -1;
        const scrAim = engine.cam.worldDeltaToScreen(0, dirY);
        engine.setMoveVector(scrAim.dx, scrAim.dy, false);
        engine.onActionPress('SHOOT_DOWN');
        engine.input.shotPower = 0.72;
        engine.onActionRelease('SHOOT_UP');
      } else if (engine.penaltyContext.kickingTeam === 1 && engine.shootout.gkDiveDir === 0 && engine.shootout.aiShotTimer < 0.3) {
        engine.onActionPress(Math.random() > 0.5 ? 'GK_LEFT' : 'GK_RIGHT');
      }
    } else if (options.aiVsAi && engine.state === 'KICKOFF' && engine.kickoffTeam === 0 && engine.stateTimer <= 0) {
      engine.onActionPress('PASS');
    }

    if (options.aiVsAi) {
      if (engine.state === 'SET_PIECE' && engine.setPieceInfo?.team === 0 && engine.stateTimer <= 0.02) {
        // After executeSetPiece runs on next tick, AI will pass if controlled is cleared
      }
      engine.controlled = null;
    }

    engine.update(dt);

    // Handle Halftime resume cleanly
    if (engine.state === 'HALFTIME') {
      halftimeReached = true;
      engine.resumeSecondHalf();
    }

    if (engine.state === 'FULLTIME' || ended) {
      break;
    }

    // Sanity checks
    if (!Number.isFinite(engine.ball.x) || !Number.isFinite(engine.ball.y) || !Number.isFinite(engine.ball.z)) {
      anomalies.push(`NaN ball at step ${step}`);
      break;
    }
    const spd = Math.hypot(engine.ball.vx, engine.ball.vy);
    if (spd > maxBallSpeed) maxBallSpeed = spd;

    if (engine.state === 'LIVE') {
      const posKey = `${engine.ball.x.toFixed(2)},${engine.ball.y.toFixed(2)}`;
      if (posKey === lastBallPos && !engine.ball.owner) {
        stuckBallTicks++;
        if (stuckBallTicks === 180) {
          anomalies.push(`Unowned ball motionless for 3s at (${engine.ball.x.toFixed(1)}, ${engine.ball.y.toFixed(1)}) in state ${engine.state}`);
        }
      } else {
        stuckBallTicks = 0;
      }
      lastBallPos = posKey;
    }

    if (engine.state === 'SET_PIECE' && engine.stateTimer < -1) {
      setPieceStalls++;
    }

    for (const p of engine.players) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
        anomalies.push(`NaN player ${p.name} at step ${step}`);
        break;
      }
      if (Math.abs(p.x) > PITCH_HALF_L + 5 || Math.abs(p.y) > PITCH_HALF_W + 5) {
        anomalies.push(`Player ${p.name} escaped pitch: (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
        break;
      }
    }
  }

  return {
    home: TEAMS[homeIdx].code,
    away: TEAMS[awayIdx].code,
    difficulty: engine.difficulty,
    mode: engine.subMode,
    score: [...engine.score],
    shots: [...engine.stats.shots],
    onTarget: [...engine.stats.onTarget],
    fouls: [...engine.stats.fouls],
    corners: [...engine.stats.corners],
    possPct: (() => {
      const t = engine.stats.possessionTicks[0] + engine.stats.possessionTicks[1];
      return [Math.round((engine.stats.possessionTicks[0] / t) * 100), Math.round((engine.stats.possessionTicks[1] / t) * 100)];
    })(),
    ended,
    halftimeReached,
    kickoffsSeen,
    maxBallSpeed: Number(maxBallSpeed.toFixed(1)),
    setPieceStalls,
    yellows: engine.players.reduce((s, p) => s + p.yellowCards, 0),
    reds: engine.players.filter((p) => p.redCard).length,
    anomalies,
    finalState: engine.state,
    shootoutResults: engine.subMode === 'PENALTY_SHOOTOUT' ? engine.shootout.results : null,
  };
}

console.log('=== HEADLESS GAMEPLAY VERIFICATION ===\n');

const difficulties = ['AMATEUR', 'PRO', 'WORLD'];
for (const diff of difficulties) {
  console.log(`--- 4 Matches on ${diff} (Team 0 vs Team 1..4) ---`);
  let sumGoals = [0, 0];
  let sumShots = [0, 0];
  let sumPoss = [0, 0];
  let allAnomalies = [];
  for (let i = 0; i < 4; i++) {
    const res = runHeadlessMatch(0, (i + 1) % TEAMS.length, { difficulty: diff, durationSec: 120 });
    sumGoals[0] += res.score[0];
    sumGoals[1] += res.score[1];
    sumShots[0] += res.shots[0];
    sumShots[1] += res.shots[1];
    sumPoss[0] += res.possPct[0];
    sumPoss[1] += res.possPct[1];
    allAnomalies.push(...res.anomalies);
    console.log(
      `  ${res.home} ${res.score[0]}-${res.score[1]} ${res.away} | Shots ${res.shots[0]}-${res.shots[1]} (OT ${res.onTarget[0]}-${res.onTarget[1]}) | Poss ${res.possPct[0]}%-${res.possPct[1]}% | Cor ${res.corners[0]}-${res.corners[1]} | Foul ${res.fouls[0]}-${res.fouls[1]} | Ended=${res.ended} HT=${res.halftimeReached} MaxV=${res.maxBallSpeed}`
    );
  }
  console.log(
    `  AVG (${diff}): Goals ${sumGoals[0]}-${sumGoals[1]} | Shots ${sumShots[0]}-${sumShots[1]} | AvgPoss ${Math.round(sumPoss[0] / 4)}%-${Math.round(sumPoss[1] / 4)}% | Anomalies=${allAnomalies.length}`
  );
  if (allAnomalies.length) console.log('  ANOMALIES:', allAnomalies);
  console.log('');
}

console.log('--- Idle User (Team 0 AFK after kickoff vs AI Team 1 on PRO) ---');
{
  const res = runHeadlessMatch(0, 1, { difficulty: 'PRO', durationSec: 120, simulateUserAgent: false, aiVsAi: false });
  console.log(`  AFK ${res.home} ${res.score[0]}-${res.score[1]} ${res.away} | Shots ${res.shots[0]}-${res.shots[1]} | Poss ${res.possPct[0]}%-${res.possPct[1]}% | State=${res.finalState} | Anomalies:`, res.anomalies);
}

console.log('\n--- Mirrored Equal-Club AI-vs-AI Fairness Check (6 Matches, Team 0 vs Team 0 on PRO) ---');
{
  let sumGoals = [0, 0];
  let sumShots = [0, 0];
  let sumFouls = [0, 0];
  let sumPoss = [0, 0];
  let allAnom = [];
  for (let i = 0; i < 6; i++) {
    const res = runHeadlessMatch(0, 0, { difficulty: 'PRO', durationSec: 120, simulateUserAgent: false, aiVsAi: true });
    sumGoals[0] += res.score[0];
    sumGoals[1] += res.score[1];
    sumShots[0] += res.shots[0];
    sumShots[1] += res.shots[1];
    sumFouls[0] += res.fouls[0];
    sumFouls[1] += res.fouls[1];
    sumPoss[0] += res.possPct[0];
    sumPoss[1] += res.possPct[1];
    allAnom.push(...res.anomalies);
    console.log(
      `  Match #${i + 1}: T0 ${res.score[0]}-${res.score[1]} T1 | Shots ${res.shots[0]}-${res.shots[1]} (OT ${res.onTarget[0]}-${res.onTarget[1]}) | Poss ${res.possPct[0]}%-${res.possPct[1]}% | Cor ${res.corners[0]}-${res.corners[1]} | Foul ${res.fouls[0]}-${res.fouls[1]} | Ended=${res.ended} HT=${res.halftimeReached}`
    );
  }
  console.log(
    `  SYMMETRY TOTAL: Goals ${sumGoals[0]}-${sumGoals[1]} | Shots ${sumShots[0]}-${sumShots[1]} | Fouls ${sumFouls[0]}-${sumFouls[1]} | AvgPoss ${Math.round(sumPoss[0] / 6)}%-${Math.round(sumPoss[1] / 6)}% | Anomalies=${allAnom.length}`
  );
}

console.log('\n--- Penalty Shootout Headless Test ---');
for (let i = 0; i < 5; i++) {
  const res = runHeadlessMatch(0, 1, { mode: 'PENALTY', durationSec: 180, maxSteps: 60 * 60 });
  console.log(`  Shootout #${i + 1}: ${res.home} ${res.score[0]}-${res.score[1]} ${res.away} | Ended=${res.ended} | State=${res.finalState} | Results=${JSON.stringify(res.shootoutResults)} | Anomalies=${res.anomalies.length}`);
  if (res.anomalies.length) console.log('  ANOMALIES:', res.anomalies);
}
