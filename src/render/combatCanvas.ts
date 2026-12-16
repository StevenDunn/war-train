import { CAR_TEMPLATES } from '../data/cars.ts';
import { BIOMES } from '../data/world.ts';
import type { CombatState, EnemyTrainCombat, GameState } from '../sim/types.ts';

export interface CombatCanvasHitboxes {
  playerCars: Array<{ carIndex: number; carId: string; x: number; y: number; w: number; h: number }>;
  couplings: Array<{ couplingIndex: number; x: number; y: number; r: number }>;
  enemies: Array<{ enemyId: string; x: number; y: number; w: number; h: number }>;
}

const LANE_Y_RATIOS = [0.24, 0.52, 0.8];
const METERS_TO_PX = 2.55;
const CAR_LEN_PX = 50;
const CAR_GAP_PX = 6;
const CAR_HEIGHT_PX = 26;

export function renderCombatCanvas(
  canvas: HTMLCanvasElement,
  state: GameState,
  selectedCrewId: string | null,
  selectedTurretCarId: string | null,
): CombatCanvasHitboxes {
  const hitboxes: CombatCanvasHitboxes = { playerCars: [], couplings: [], enemies: [] };
  const ctx = canvas.getContext('2d');
  const combat = state.combat;
  if (!ctx || !combat) return hitboxes;

  const W = canvas.width;
  const H = canvas.height;
  const playerAnchorX = W * 0.56;
  const biome = BIOMES[combat.biome];

  // 1. Biome terrain backdrop
  ctx.fillStyle = biome.groundColor;
  ctx.fillRect(0, 0, W, H);

  // Scrolling ground contours / ridges / salt cracks
  const scrollPx = (combat.distanceTraveled * 5.2) % 140;
  ctx.fillStyle = biome.accentColor;
  for (let i = -1; i < W / 140 + 2; i++) {
    const gx = i * 140 - scrollPx;
    ctx.globalAlpha = 0.28;
    ctx.fillRect(gx + 14, 18, 68, 12);
    ctx.fillRect(gx + 60, H - 34, 82, 14);
    ctx.fillRect(gx + 34, H * 0.36, 44, 8);
    ctx.fillRect(gx + 88, H * 0.65, 56, 9);
  }
  ctx.globalAlpha = 1;

  // Grade visual indicator strips along top/bottom edge
  if (combat.grade !== 'flat') {
    ctx.save();
    ctx.strokeStyle = combat.grade === 'uphill' ? 'rgba(226, 149, 58, 0.25)' : 'rgba(79, 146, 136, 0.25)';
    ctx.lineWidth = 3;
    for (let x = -scrollPx; x < W + 60; x += 65) {
      ctx.beginPath();
      const dir = combat.grade === 'uphill' ? -1 : 1;
      ctx.moveTo(x, 12);
      ctx.lineTo(x + 12 * dir, 22);
      ctx.lineTo(x, 32);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Three parallel rail tracks (ties + twin iron rails)
  const tieOffset = (combat.distanceTraveled * 7.5) % 18;
  for (let lane = 0; lane < 3; lane++) {
    const ly = H * LANE_Y_RATIOS[lane];

    // Gravel ballast bed
    ctx.fillStyle = 'rgba(20, 17, 14, 0.45)';
    ctx.fillRect(0, ly - 17, W, 34);

    // Sleepers / ties
    ctx.fillStyle = '#3b2e23';
    for (let tx = -tieOffset; tx < W + 20; tx += 18) {
      ctx.fillRect(tx, ly - 13, 5, 26);
    }

    // Twin steel rails
    ctx.strokeStyle = lane === combat.playerLane ? '#b5a894' : '#7b7164';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, ly - 8);
    ctx.lineTo(W, ly - 8);
    ctx.moveTo(0, ly + 8);
    ctx.lineTo(W, ly + 8);
    ctx.stroke();

    // Track number label on far left
    ctx.font = '600 10px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(235, 224, 200, 0.55)';
    ctx.fillText(`L${lane + 1}`, 8, ly + 4);
  }

  // 3. Upcoming Switch Junction marker ahead on player's track
  const distToSwitch = Math.max(0, combat.nextSwitchDistance - combat.distanceTraveled);
  const switchX = Math.min(W - 44, playerAnchorX + 75 + distToSwitch * 0.95);
  const playerLaneY = H * LANE_Y_RATIOS[combat.playerLane];

  if (switchX > playerAnchorX + 35) {
    ctx.save();
    ctx.strokeStyle = '#e8b865';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);

    if (combat.upcomingSwitch === 'left' && combat.playerLane > 0) {
      const targetY = H * LANE_Y_RATIOS[combat.playerLane - 1];
      ctx.beginPath();
      ctx.moveTo(switchX - 36, playerLaneY);
      ctx.lineTo(switchX + 24, targetY);
      ctx.stroke();
    } else if (combat.upcomingSwitch === 'right' && combat.playerLane < 2) {
      const targetY = H * LANE_Y_RATIOS[combat.playerLane + 1];
      ctx.beginPath();
      ctx.moveTo(switchX - 36, playerLaneY);
      ctx.lineTo(switchX + 24, targetY);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Switch lantern housing
    ctx.fillStyle = '#241e18';
    ctx.strokeStyle = '#e8b865';
    ctx.fillRect(switchX - 28, playerLaneY - 29, 64, 17);
    ctx.strokeRect(switchX - 28, playerLaneY - 29, 64, 17);
    ctx.font = '600 10px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#f3cd85';
    const arrow =
      combat.upcomingSwitch === 'left' ? '↖' : combat.upcomingSwitch === 'right' ? '↙' : '→';
    ctx.fillText(`SW ${arrow} ${Math.round(distToSwitch)}m`, switchX - 24, playerLaneY - 17);
    ctx.restore();
  }

  // 4. Draw Player Train (heading right ->)
  const playerY = lerpLaneY(H, combat.playerLaneVisualY);
  drawPlayerTrain(ctx, state, combat, playerAnchorX, playerY, selectedCrewId, selectedTurretCarId, hitboxes);

  // 5. Draw Enemy Trains & Grappling Lines
  for (const enemy of combat.enemies) {
    if (enemy.fled) continue;
    const ex = playerAnchorX + enemy.relX * METERS_TO_PX;
    const ey = lerpLaneY(H, enemy.laneVisualY);
    drawEnemyTrain(ctx, enemy, ex, ey, combat, hitboxes);

    // Grappling lines stretching to player train!
    if (!enemy.destroyed && enemy.grappleProgress > 8) {
      ctx.save();
      ctx.strokeStyle = enemy.grappleProgress > 75 ? '#ef6a58' : '#e0a952';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(ex - 20, ey);
      ctx.lineTo(playerAnchorX - 50, playerY);
      ctx.moveTo(ex - 45, ey);
      ctx.lineTo(playerAnchorX - 85, playerY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#f2b862';
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.fillText(
        `GRAPPLE ${Math.round(enemy.grappleProgress)}%`,
        (ex + playerAnchorX - 65) / 2 - 32,
        (ey + playerY) / 2,
      );
      ctx.restore();
    }
  }

  // 6. Firing lines & shell projectiles
  for (const proj of combat.projectiles) {
    const sx = playerAnchorX + proj.x * METERS_TO_PX;
    const sy = lerpLaneY(H, proj.laneY);
    const tx = playerAnchorX + proj.targetX * METERS_TO_PX;
    const ty = lerpLaneY(H, proj.targetLaneY);
    const px = sx + (tx - sx) * proj.progress;
    const py = sy + (ty - sy) * proj.progress;
    const tailP = Math.max(0, proj.progress - 0.14);
    const tailX = sx + (tx - sx) * tailP;
    const tailY = sy + (ty - sy) * tailP;

    ctx.save();
    ctx.strokeStyle = proj.fromPlayer ? '#ffcf70' : '#ff6f59';
    ctx.lineWidth = proj.fromPlayer ? 2 + proj.calibre * 0.5 : 2.2;
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(px, py);
    ctx.stroke();

    ctx.fillStyle = '#fff5db';
    ctx.beginPath();
    ctx.arc(px, py, proj.fromPlayer ? 3.2 : 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 7. Heading arrow & Grade badge HUD overlay on canvas
  ctx.save();
  ctx.fillStyle = 'rgba(20, 17, 14, 0.78)';
  ctx.fillRect(W - 210, 10, 198, 28);
  ctx.strokeStyle = '#6c5840';
  ctx.strokeRect(W - 210, 10, 198, 28);
  ctx.font = '600 11px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#efe5d2';
  const gradeLabel =
    combat.grade === 'uphill' ? '▲ UPHILL' : combat.grade === 'downhill' ? '▼ DOWNHILL' : '▬ FLAT';
  ctx.fillText(`HEADING → · ${gradeLabel}`, W - 200, 28);
  ctx.restore();

  return hitboxes;
}

function drawPlayerTrain(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  combat: CombatState,
  anchorX: number,
  y: number,
  selectedCrewId: string | null,
  selectedTurretCarId: string | null,
  hitboxes: CombatCanvasHitboxes,
): void {
  const cars = state.train.cars;

  // Smoke plumes from locomotive stack
  const smokeCount = combat.playerThrottle === 'full_steam' ? 7 : 4;
  for (let i = 0; i < smokeCount; i++) {
    const phase = (combat.elapsed * 2.2 + i * 0.35) % 1;
    const smX = anchorX - 10 - phase * (65 + combat.playerSpeed * 1.4);
    const smY = y - 8 - phase * 18;
    ctx.fillStyle = `rgba(215, 206, 194, ${(1 - phase) * 0.24})`;
    ctx.beginPath();
    ctx.arc(smX, smY, 5 + phase * 12, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < cars.length; i++) {
    const car = cars[i];
    const cx = anchorX - i * (CAR_LEN_PX + CAR_GAP_PX);
    const left = cx - CAR_LEN_PX;
    const top = y - CAR_HEIGHT_PX / 2;

    hitboxes.playerCars.push({
      carIndex: i,
      carId: car.id,
      x: left,
      y: top,
      w: CAR_LEN_PX,
      h: CAR_HEIGHT_PX,
    });

    // Coupling bar to previous car
    if (i > 0) {
      const coupX = cx + CAR_GAP_PX / 2;
      const holdingCrew = combat.crewUnits.filter(
        (u) => u.post === 'coupling' && u.targetCouplingIndex === i - 1 && u.moveProgress === 0,
      );
      ctx.strokeStyle = holdingCrew.length > 0 ? '#79d0c1' : '#8a7a68';
      ctx.lineWidth = holdingCrew.length > 0 ? 4 : 2.5;
      ctx.beginPath();
      ctx.moveTo(cx, y);
      ctx.lineTo(cx + CAR_GAP_PX, y);
      ctx.stroke();

      hitboxes.couplings.push({ couplingIndex: i - 1, x: coupX, y, r: 9 });
      if (holdingCrew.length > 0) {
        ctx.fillStyle = '#4f9288';
        ctx.beginPath();
        ctx.arc(coupX, y, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const wrecked = car.hp <= 0;
    // Car chassis
    ctx.fillStyle = wrecked
      ? '#261c1a'
      : i === 0
        ? '#483b2d'
        : car.type === 'gun'
          ? '#3b4248'
          : car.type === 'boxcar'
            ? '#4d3a2c'
            : car.type === 'workshop'
              ? '#3b4b46'
              : '#3b352f';
    ctx.strokeStyle =
      car.id === selectedTurretCarId
        ? '#f2c56d'
        : wrecked
          ? '#75332b'
          : '#c99b52';
    ctx.lineWidth = car.id === selectedTurretCarId ? 2.5 : 1.5;

    ctx.fillRect(left, top, CAR_LEN_PX, CAR_HEIGHT_PX);
    ctx.strokeRect(left, top, CAR_LEN_PX, CAR_HEIGHT_PX);

    // Cowcatcher ram wedge on locomotive front
    if (i === 0) {
      ctx.fillStyle = '#9c7840';
      ctx.beginPath();
      ctx.moveTo(cx, top + 2);
      ctx.lineTo(cx + 12 + state.train.upgrades.cowcatcher * 2, y);
      ctx.lineTo(cx, top + CAR_HEIGHT_PX - 2);
      ctx.closePath();
      ctx.fill();
    }

    // Volatile munitions stripe
    if (car.volatileCrates > 0) {
      ctx.fillStyle = '#d86c2c';
      ctx.fillRect(left + 4, top + 3, CAR_LEN_PX - 8, 4);
    }

    // Car short label + HP bar underneath
    ctx.font = '600 9px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#e8dec8';
    ctx.fillText(CAR_TEMPLATES[car.type].shortLabel, left + 4, top + CAR_HEIGHT_PX - 4);

    const hpRatio = Math.max(0, car.hp / Math.max(1, car.maxHp));
    ctx.fillStyle = '#14110f';
    ctx.fillRect(left + 2, top + CAR_HEIGHT_PX + 3, CAR_LEN_PX - 4, 4);
    ctx.fillStyle = hpRatio > 0.55 ? '#5da89c' : hpRatio > 0.25 ? '#e09b3e' : '#d44c3c';
    ctx.fillRect(left + 2, top + CAR_HEIGHT_PX + 3, (CAR_LEN_PX - 4) * hpRatio, 4);

    // Fire flicker
    if (car.fireIntensity > 0) {
      ctx.fillStyle = `rgba(240, 118, 40, ${0.4 + Math.sin(combat.elapsed * 16 + i) * 0.2})`;
      ctx.beginPath();
      ctx.arc(left + CAR_LEN_PX * 0.5, y, 7 + (car.fireIntensity / 100) * 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Turret circle (filled = manned, hollow = empty, echoing pitch doc sketch!)
    const turret = combat.turrets.find((t) => t.carIndex === i);
    if (turret && !wrecked) {
      const tx = left + CAR_LEN_PX * 0.55;
      const ty = y;
      const manned = combat.crewUnits.some(
        (u) => u.carIndex === i && u.moveProgress === 0 && u.post === 'turret',
      );

      // Subtle firing arc cone when selected or manned
      if (car.id === selectedTurretCarId) {
        ctx.save();
        ctx.fillStyle = 'rgba(232, 184, 101, 0.14)';
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        if (turret.arc === 'forward') {
          ctx.arc(tx, ty, 130, -0.55, 0.55);
        } else if (turret.arc === 'rear') {
          ctx.arc(tx, ty, 130, Math.PI - 0.55, Math.PI + 0.55);
        } else {
          ctx.arc(tx, ty, 110, -Math.PI * 0.78, -Math.PI * 0.22);
          ctx.lineTo(tx, ty);
          ctx.arc(tx, ty, 110, Math.PI * 0.22, Math.PI * 0.78);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Dashed line of fire to target when manned
      if (manned && turret.targetEnemyId) {
        const tgt = combat.enemies.find((e) => e.id === turret.targetEnemyId && !e.destroyed && !e.fled);
        if (tgt) {
          const ex = anchorX + tgt.relX * METERS_TO_PX - 20;
          const ey = lerpLaneY(ctx.canvas.height, tgt.laneVisualY);
          ctx.save();
          ctx.strokeStyle = 'rgba(130, 198, 224, 0.32)';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(ex, ey);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Turret barrel
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(turret.aimAngle);
      ctx.strokeStyle = manned ? '#f0c874' : '#7b7163';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(14, 0);
      ctx.stroke();

      // Muzzle flash
      if (combat.elapsed - turret.lastFiredAt < 0.12) {
        ctx.fillStyle = '#fff0a8';
        ctx.beginPath();
        ctx.arc(16, 0, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Turret dome
      ctx.beginPath();
      ctx.arc(tx, ty, 6.5, 0, Math.PI * 2);
      if (manned) {
        ctx.fillStyle = '#4f99b8';
        ctx.fill();
        ctx.strokeStyle = '#d9f0fb';
      } else {
        ctx.fillStyle = '#24201c';
        ctx.fill();
        ctx.strokeStyle = '#9aa8b0';
      }
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // Boarders inside this car!
    const boardersHere = combat.boarders.filter((b) => b.carIndex === i);
    boardersHere.forEach((b, bi) => {
      const bx = left + 12 + bi * 13;
      const by = top - 7;
      ctx.fillStyle = '#e04838';
      ctx.beginPath();
      ctx.arc(bx, by, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffd5ce';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.font = '700 8px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#fff';
      ctx.fillText('!', bx - 2, by + 3);
      void b;
    });
  }

  // Crew unit markers (moving smoothly car-to-car!)
  combat.crewUnits.forEach((unit, idx) => {
    const member = state.crew.find((c) => c.id === unit.crewId && c.alive);
    if (!member) return;
    const dir = Math.sign(unit.targetCarIndex - unit.carIndex);
    const visualIndex = unit.carIndex + dir * unit.moveProgress;
    const cx = anchorX - visualIndex * (CAR_LEN_PX + CAR_GAP_PX) - CAR_LEN_PX * 0.72 + (idx % 2) * 11;
    const cy = y - 16 - (idx % 2) * 7;

    ctx.fillStyle = unit.crewId === selectedCrewId ? '#f3c663' : '#79c3b6';
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#181410';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  });
}

function drawEnemyTrain(
  ctx: CanvasRenderingContext2D,
  enemy: EnemyTrainCombat,
  frontX: number,
  y: number,
  combat: CombatState,
  hitboxes: CombatCanvasHitboxes,
): void {
  const carLen = 44;
  const gap = 5;
  const totalW = enemy.cars.length * (carLen + gap);

  hitboxes.enemies.push({
    enemyId: enemy.id,
    x: frontX - totalW,
    y: y - 22,
    w: totalW + 14,
    h: 44,
  });

  for (let i = 0; i < enemy.cars.length; i++) {
    const ecar = enemy.cars[i];
    const cx = frontX - i * (carLen + gap);
    const left = cx - carLen;
    const top = y - 12;

    ctx.fillStyle = enemy.destroyed
      ? '#261a18'
      : ecar.hp <= 0
        ? '#33201e'
        : '#592822';
    ctx.strokeStyle = enemy.surrenderedOrCrippled ? '#f2b857' : '#d65d4b';
    ctx.lineWidth = 1.6;
    ctx.fillRect(left, top, carLen, 24);
    ctx.strokeRect(left, top, carLen, 24);

    if (ecar.hasTurret && ecar.hp > 0 && !enemy.destroyed) {
      ctx.beginPath();
      ctx.arc(left + carLen * 0.5, y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#d65d4b';
      ctx.fill();
      ctx.strokeStyle = '#ffd0c6';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }

    if (ecar.fireIntensity > 0 || enemy.surrenderedOrCrippled) {
      ctx.fillStyle = `rgba(242, 128, 38, ${0.4 + Math.sin(combat.elapsed * 14 + i) * 0.22})`;
      ctx.beginPath();
      ctx.arc(left + carLen * 0.5, y - 2, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Enemy nameplate & hull bar above
  const totalHp = enemy.cars.reduce((s, c) => s + Math.max(0, c.hp), 0);
  const totalMax = enemy.cars.reduce((s, c) => s + c.maxHp, 0);
  const ratio = totalMax > 0 ? totalHp / totalMax : 0;

  const label = enemy.destroyed
    ? `${enemy.name} [${enemy.boardedByPlayer ? 'CAPTURED' : 'WRECKED'}]`
    : `${enemy.name}${enemy.surrenderedOrCrippled ? ' · CRIPPLED (BOARD!)' : ''}`;

  ctx.font = '600 11px "IBM Plex Mono", monospace';
  const lx = frontX - totalW;
  ctx.fillStyle = enemy.surrenderedOrCrippled ? '#f4c56a' : '#f2c8be';
  ctx.fillText(label, lx, y - 20);

  ctx.fillStyle = '#181210';
  ctx.fillRect(lx, y - 17, Math.max(84, totalW - 6), 4);
  ctx.fillStyle = enemy.destroyed ? '#554742' : '#d85845';
  ctx.fillRect(lx, y - 17, Math.max(84, totalW - 6) * ratio, 4);
}

function lerpLaneY(H: number, visualLane: number): number {
  const clamped = Math.max(0, Math.min(2, visualLane));
  const lo = Math.floor(clamped);
  const hi = Math.min(2, lo + 1);
  const frac = clamped - lo;
  const r = LANE_Y_RATIOS[lo] + (LANE_Y_RATIOS[hi] - LANE_Y_RATIOS[lo]) * frac;
  return H * r;
}
