/* =========================================================
   PNGConcert — Starry Sky, Stage LED Visualizer & Bouncing Crowd Pit
   ========================================================= */

(function () {
  const NEON_COLORS = ['#2cf6ff', '#ff3cac', '#ffd166', '#9b5de5', '#00f5d4', '#ff70a6'];
  const CROWDSURF_INTERVAL_SEC = 120; // Every 2 minutes a random PNG crowdsurfs!

  class ConcertScene {
    constructor({ skyCanvas, crowdCanvas, stageVizCanvas, stageStructureEl }) {
      this.skyCanvas = skyCanvas;
      this.skyCtx = skyCanvas.getContext('2d');

      this.crowdCanvas = crowdCanvas;
      this.crowdCtx = crowdCanvas.getContext('2d');

      this.stageVizCanvas = stageVizCanvas;
      this.stageVizCtx = stageVizCanvas.getContext('2d');

      this.stageStructureEl = stageStructureEl;

      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.stageBottomY = this.height * 0.54;
      this.stageCenterX = this.width / 2;
      this.stageTopY = this.height * 0.18;

      this.bounceIntensity = 0.72;
      this.crowdSize = 50;
      this.sprites = [];
      this.crowdMembers = [];

      // Sky entities
      this.stars = [];
      this.shootingStars = [];
      this.spotlights = [];
      this.colorPhase = 0;

      // Crowdsurfing easter egg state (triggers every 2 minutes)
      this.crowdSurfTimer = 0;
      this.crowdSurfer = null;
      this.currentGridRows = 4;
      this.currentGridCols = 10;

      this._initSky();
      this.resize();
      window.addEventListener('resize', () => this.resize());
    }

    _initSky() {
      this.stars = [];
      const count = 185;
      for (let i = 0; i < count; i++) {
        this.stars.push({
          x: Math.random(),
          y: Math.random(),
          r: Math.random() < 0.14 ? 1.8 + Math.random() * 1.6 : 0.6 + Math.random() * 1.25,
          twinkleSpeed: 0.8 + Math.random() * 2.8,
          phase: Math.random() * Math.PI * 2,
          sparkle: Math.random() < 0.16,
          tint: Math.random() < 0.25 ? '#9df9ff' : Math.random() < 0.25 ? '#ffd6f0' : '#ffffff',
        });
      }

      this.spotlights = [
        { offsetX: -0.36, baseAngle: -0.34, sweepSpeed: 0.22, sweepAmp: 0.24, colorIdx: 0, phase: 0.3 },
        { offsetX: -0.14, baseAngle: -0.12, sweepSpeed: 0.18, sweepAmp: 0.2, colorIdx: 3, phase: 1.9 },
        { offsetX: 0.14, baseAngle: 0.12, sweepSpeed: 0.2, sweepAmp: 0.2, colorIdx: 1, phase: 3.4 },
        { offsetX: 0.36, baseAngle: 0.34, sweepSpeed: 0.16, sweepAmp: 0.24, colorIdx: 2, phase: 5.0 },
      ];
    }

    resize() {
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      [this.skyCanvas, this.crowdCanvas].forEach((canvas) => {
        canvas.width = Math.floor(this.width * this.dpr);
        canvas.height = Math.floor(this.height * this.dpr);
        canvas.style.width = this.width + 'px';
        canvas.style.height = this.height + 'px';
      });

      this.skyCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.crowdCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // Resize stage visualizer canvas to match its container
      const vizRect = this.stageVizCanvas.parentElement.getBoundingClientRect();
      this.stageVizCanvas.width = Math.max(10, Math.floor(vizRect.width * this.dpr));
      this.stageVizCanvas.height = Math.max(10, Math.floor(vizRect.height * this.dpr));
      this.stageVizCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.stageVizW = vizRect.width;
      this.stageVizH = vizRect.height;

      // Measure stage geometry so crowd aligns cleanly with the stage baseline
      if (this.stageStructureEl) {
        const sRect = this.stageStructureEl.getBoundingClientRect();
        this.stageBottomY = sRect.bottom;
        this.stageTopY = sRect.top;
        this.stageLeftX = sRect.left;
        this.stageRightX = sRect.right;
        this.stageWidth = sRect.width;
        this.stageCenterX = sRect.left + sRect.width / 2;
      }

      // Re-sort rows & columns dynamically for the new window dimensions
      this._assignCrowdGrid();
      this._layoutCrowdPositions();
    }

    setBounceIntensity(val) {
      this.bounceIntensity = Number(val) || 1;
    }

    setCrowdSprites(sprites, desiredCount) {
      this.sprites = sprites && sprites.length ? sprites : [];
      if (typeof desiredCount === 'number') {
        this.crowdSize = desiredCount;
      }
      this._rebuildCrowd();
    }

    _computeOptimalGrid(count) {
      if (count <= 4) {
        return { rows: 1, cols: count };
      }
      const pitW = Math.max(240, this.width);
      const pitH = Math.max(150, this.height - this.stageBottomY);
      const aspect = pitW / pitH;

      // Wide screens get more columns & fewer rows; narrow/tall screens get more rows & fewer columns
      // (+1 row for a fuller, deeper multi-row concert crowd)
      const idealRows = Math.round(Math.sqrt(count / Math.max(0.75, aspect * 1.12))) + 1;
      const minRows = count >= 10 ? 3 : 2;
      const maxRows = Math.min(10, Math.max(3, Math.ceil(count / 2)));
      const rows = Math.max(minRows, Math.min(maxRows, idealRows));
      const cols = Math.ceil(count / rows);
      return { rows, cols };
    }

    _rebuildCrowd() {
      if (!this.sprites.length) {
        this.crowdMembers = [];
        this.crowdSurfer = null;
        return;
      }

      this.crowdSurfer = null;

      const count = Math.max(1, this.crowdSize);
      const members = [];

      for (let i = 0; i < count; i++) {
        const sprite = this.sprites[i % this.sprites.length];
        const bands = ['bass', 'bass', 'mid', 'treble'];
        const band = bands[i % bands.length];

        members.push({
          id: i,
          sprite,
          row: 0,
          rows: 1,
          colNorm: 0.5,
          jitterSeed: Math.random() - 0.5,
          x: 0,
          baseY: 0,
          scale: 1,
          jumpY: 0,
          jumpVy: 0,
          jumpCooldown: Math.random() * 0.35,
          smoothGroove: 0,
          tilt: 0,
          squashX: 1,
          squashY: 1,
          phase: Math.random() * Math.PI * 2,
          swaySpeed: 1.7 + Math.random() * 1.1,
          jumpPower: 0.85 + Math.random() * 0.3,
          band,
          glowColor: NEON_COLORS[i % NEON_COLORS.length],
          flip: Math.random() < 0.45 ? -1 : 1,
          excitement: 0,
          isCrowdsurfing: false,
        });
      }

      // Shuffle sprite & glow color assignments so duplicates aren't clumped together
      for (let i = members.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmpSprite = members[i].sprite;
        members[i].sprite = members[j].sprite;
        members[j].sprite = tmpSprite;

        const k = Math.floor(Math.random() * (i + 1));
        const tmpGlow = members[i].glowColor;
        members[i].glowColor = members[k].glowColor;
        members[k].glowColor = tmpGlow;
      }

      this.crowdMembers = members;
      this._assignCrowdGrid();
      this._layoutCrowdPositions();
    }

    _assignCrowdGrid() {
      const count = this.crowdMembers.length;
      if (!count) return;

      const { rows, cols } = this._computeOptimalGrid(count);
      this.currentGridRows = rows;
      this.currentGridCols = cols;

      // Sort deterministically by id before re-bucketing into rows & columns
      this.crowdMembers.sort((a, b) => a.id - b.id);

      for (let i = 0; i < count; i++) {
        const m = this.crowdMembers[i];
        m.row = Math.min(rows - 1, Math.floor((i * rows) / count));
        m.rows = rows;
      }

      for (let r = 0; r < rows; r++) {
        const rowItems = this.crowdMembers.filter((m) => m.row === r);
        const n = rowItems.length;
        const stagger = r % 2 === 1 && n > 1 ? 0.22 / n : 0;
        rowItems.forEach((m, idx) => {
          const baseNorm = n === 1 ? 0.5 : (idx + 0.5) / n;
          const jitter = n > 1 ? (m.jitterSeed * 0.36) / n : 0;
          m.colNorm = Math.max(0.02, Math.min(0.98, baseNorm + stagger + jitter));
        });
      }

      // Sort back-to-front by row, then slight phase order
      this.crowdMembers.sort((a, b) => a.row - b.row || a.phase - b.phase);
    }

    _layoutCrowdPositions() {
      if (!this.crowdMembers.length) return;

      // Gently scale down slightly when 50-100 PNGs are packed in so everyone remains readable
      const densityScale = this.crowdMembers.length > 50
        ? Math.max(0.76, 1 - (this.crowdMembers.length - 50) * 0.0045)
        : 1;
      const baseSize = Math.max(96, Math.min(188, this.width / 6.1)) * densityScale;
      const backScale = 0.68;
      const frontScale = 1.3;
      const backSize = baseSize * backScale;

      // Place back row baseline right below the stage riser so their heads/shoulders
      // line up cleanly against the stage baseline with no awkward floor gap
      const pitTop = Math.min(
        this.height * 0.72,
        Math.max(this.stageBottomY + backSize * 0.76, this.height * 0.56)
      );
      const pitBottom = this.height + 44;
      const pitHeight = Math.max(120, pitBottom - pitTop);

      // Align back-row horizontal span with the stage width, fanning out to full width in front
      const stageSpan = this.stageWidth || Math.min(this.width * 0.85, 820);
      const backLeft = Math.max(16, this.stageCenterX - stageSpan * 0.54);
      const backRight = Math.min(this.width - 16, this.stageCenterX + stageSpan * 0.54);

      this.crowdMembers.forEach((m) => {
        const depthT = m.rows <= 1 ? 1 : m.row / (m.rows - 1); // 0 = back row at stage front, 1 = front row near camera
        const perspT = Math.pow(depthT, 1.18);

        const rowLeft = backLeft * (1 - perspT) + -18 * perspT;
        const rowRight = backRight * (1 - perspT) + (this.width + 18) * perspT;

        m.x = rowLeft + m.colNorm * (rowRight - rowLeft);
        const rowJitter = Math.sin(m.phase * 3.1) * 8;
        m.baseY = pitTop + perspT * pitHeight + rowJitter;

        const depthScale = backScale + perspT * (frontScale - backScale);
        m.drawSize = baseSize * depthScale;
        m.depthT = depthT;
      });
    }

    /* -------------------------------------------------------
       Crowdsurfing Easter Egg (Every 2 Minutes!)
       ------------------------------------------------------- */
    triggerCrowdSurf() {
      if (!this.crowdMembers.length || this.crowdSurfer) return false;

      const candidate =
        this.crowdMembers[Math.floor(Math.random() * this.crowdMembers.length)];
      candidate.isCrowdsurfing = true;

      const dir = Math.random() < 0.5 ? 1 : -1;
      const margin = Math.max(110, candidate.drawSize);
      const startX = dir === 1 ? -margin * 0.45 : this.width + margin * 0.45;
      const endX = dir === 1 ? this.width + margin * 0.45 : -margin * 0.45;

      // Ride right across the top of the crowd heads, cleanly below the stage controls
      const rideY = Math.max(
        this.stageBottomY + 62,
        this.stageBottomY + (this.height - this.stageBottomY) * 0.34
      );

      this.crowdSurfer = {
        member: candidate,
        sprite: candidate.sprite,
        dir,
        startX,
        endX,
        x: startX,
        y: rideY,
        rideY,
        size: Math.max(124, Math.min(182, this.width / 6.2)),
        elapsed: 0,
        duration: 8.5,
      };
      return true;
    }

    _spawnShootingStar() {
      const startX = Math.random() * this.width * 0.8 + this.width * 0.1;
      const startY = Math.random() * this.height * 0.24 + 16;
      const dir = Math.random() < 0.5 ? 1 : -1;
      this.shootingStars.push({
        x: startX,
        y: startY,
        vx: dir * (480 + Math.random() * 340),
        vy: 140 + Math.random() * 150,
        len: 70 + Math.random() * 80,
        life: 0.7 + Math.random() * 0.45,
        age: 0,
      });
    }

    /* -------------------------------------------------------
       Main Frame Update & Render
       ------------------------------------------------------- */
    updateAndRender(dt, timeSec, audio) {
      const clampedDt = Math.min(0.05, Math.max(0.001, dt));
      // Calm, steady ambient color drift completely detached from audio spikes
      this.colorPhase += clampedDt * 0.14;

      // Occasional peaceful shooting star in the night sky
      if (Math.random() < 0.0038) {
        this._spawnShootingStar();
      }

      // Crowdsurfing easter egg timer: every 2 minutes a random PNG crowdsurfs!
      if (!this.crowdSurfer && this.crowdMembers.length > 0) {
        this.crowdSurfTimer += clampedDt;
        if (this.crowdSurfTimer >= CROWDSURF_INTERVAL_SEC) {
          this.crowdSurfTimer = 0;
          this.triggerCrowdSurf();
        }
      }

      this._renderSky(clampedDt, timeSec);
      this._renderStageViz(timeSec, audio);
      this._updateAndRenderCrowd(clampedDt, timeSec, audio);
    }

    _renderSky(dt, timeSec) {
      const ctx = this.skyCtx;
      const w = this.width;
      const h = this.height;

      // 1. Calm, expansive outdoor midnight sky gradient (detached from audio)
      const horizonStop = Math.min(0.76, Math.max(0.56, this.stageBottomY / h));
      const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
      skyGrad.addColorStop(0, '#02040f');
      skyGrad.addColorStop(horizonStop * 0.55, '#0a102b');
      skyGrad.addColorStop(horizonStop, '#1a1238');
      skyGrad.addColorStop(1, '#070512');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);

      // 2. Soft, steady ambient stage glow halo (no audio strobing)
      const haloGrad = ctx.createRadialGradient(
        this.stageCenterX,
        this.stageTopY + 140,
        25,
        this.stageCenterX,
        this.stageTopY + 140,
        Math.max(w * 0.56, 440)
      );
      haloGrad.addColorStop(0, 'rgba(130, 82, 214, 0.16)');
      haloGrad.addColorStop(0.5, 'rgba(214, 62, 155, 0.07)');
      haloGrad.addColorStop(1, 'rgba(4, 6, 20, 0)');
      ctx.fillStyle = haloGrad;
      ctx.fillRect(0, 0, w, h);

      // 3. Calmly Twinkling Stars across the expansive night sky above the horizon
      const starHorizonY = Math.max(this.stageBottomY - 24, h * 0.56);
      for (let i = 0; i < this.stars.length; i++) {
        const s = this.stars[i];
        const sx = s.x * w;
        const sy = s.y * starHorizonY;
        const horizonFade = Math.min(1, Math.max(0, (starHorizonY - sy) / 90));
        const twinkle = 0.45 + 0.55 * Math.sin(timeSec * (s.twinkleSpeed * 0.7) + s.phase);
        const alpha = Math.min(1, twinkle * 0.88 * horizonFade);
        const radius = s.r;

        ctx.fillStyle = s.tint;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(sx, sy, radius, 0, Math.PI * 2);
        ctx.fill();

        // Gentle 4-point star shimmer on featured stars
        if (s.sparkle && twinkle > 0.74) {
          const flareLen = radius * 3.1;
          ctx.strokeStyle = s.tint;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx - flareLen, sy);
          ctx.lineTo(sx + flareLen, sy);
          ctx.moveTo(sx, sy - flareLen);
          ctx.lineTo(sx, sy + flareLen);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;

      // 4. Shooting Stars
      for (let i = this.shootingStars.length - 1; i >= 0; i--) {
        const st = this.shootingStars[i];
        st.age += dt;
        st.x += st.vx * dt;
        st.y += st.vy * dt;
        if (st.age >= st.life) {
          this.shootingStars.splice(i, 1);
          continue;
        }
        const progress = st.age / st.life;
        const alpha = Math.sin(progress * Math.PI);
        const speed = Math.hypot(st.vx, st.vy);
        const tailX = st.x - (st.vx / speed) * st.len;
        const tailY = st.y - (st.vy / speed) * st.len;

        const grad = ctx.createLinearGradient(st.x, st.y, tailX, tailY);
        grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
        grad.addColorStop(0.4, `rgba(157, 249, 255, ${alpha * 0.6})`);
        grad.addColorStop(1, 'rgba(157, 249, 255, 0)');

        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(st.x, st.y);
        ctx.lineTo(tailX, tailY);
        ctx.stroke();
      }

      // 5. Calm, Gently Panning Concert Spotlights (completely detached from audio)
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const originY = Math.max(this.stageTopY + 45, h * 0.42);
      const beamLength = Math.max(h * 0.95, 680);

      this.spotlights.forEach((beam) => {
        const originX = this.stageCenterX + beam.offsetX * Math.min(w * 0.82, 820);
        const angle = beam.baseAngle + Math.sin(timeSec * beam.sweepSpeed + beam.phase) * beam.sweepAmp;

        const color = NEON_COLORS[beam.colorIdx % NEON_COLORS.length];
        const intensity = 0.145;
        const spread = 0.118;

        ctx.save();
        ctx.translate(originX, originY);
        ctx.rotate(angle);

        const grad = ctx.createLinearGradient(0, 0, 0, -beamLength);
        grad.addColorStop(0, this._hexToRgba(color, intensity * 1.4));
        grad.addColorStop(0.55, this._hexToRgba(color, intensity * 0.58));
        grad.addColorStop(1, this._hexToRgba(color, 0));

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-10, 0);
        ctx.lineTo(-Math.tan(spread) * beamLength, -beamLength);
        ctx.lineTo(Math.tan(spread) * beamLength, -beamLength);
        ctx.lineTo(10, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      });
      ctx.restore();

      // 6. Calm, Grounded Crowd Horizon Wash beneath the elevated stage
      const groundTop = Math.max(this.stageBottomY - 12, h * 0.56);
      const pitGrad = ctx.createLinearGradient(0, groundTop, 0, h);
      pitGrad.addColorStop(0, 'rgba(10, 8, 24, 0)');
      pitGrad.addColorStop(0.22, 'rgba(38, 28, 76, 0.34)');
      pitGrad.addColorStop(0.6, 'rgba(18, 12, 38, 0.72)');
      pitGrad.addColorStop(1, 'rgba(5, 4, 13, 0.98)');
      ctx.fillStyle = pitGrad;
      ctx.fillRect(0, groundTop, w, h - groundTop);
    }

    _renderStageViz(timeSec, audio) {
      const ctx = this.stageVizCtx;
      const w = this.stageVizW || 500;
      const h = this.stageVizH || 240;

      ctx.clearRect(0, 0, w, h);

      // Background subtle pulsing LED grid glow
      const bgGrad = ctx.createRadialGradient(w / 2, h * 0.55, 10, w / 2, h * 0.55, w * 0.65);
      bgGrad.addColorStop(0, `rgba(255, 60, 172, ${0.12 + audio.bass * 0.34})`);
      bgGrad.addColorStop(0.55, `rgba(44, 246, 255, ${0.08 + audio.mid * 0.18})`);
      bgGrad.addColorStop(1, 'rgba(10, 12, 28, 0.2)');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Symmetrical Spectrum Bars across the Stage Screen
      const barCount = 36;
      const half = barCount / 2;
      const barW = w / barCount;
      const freq = audio.freqData;

      for (let i = 0; i < half; i++) {
        const binIdx = Math.min(freq.length - 1, Math.floor((i / half) * 56) + 1);
        let val = freq[binIdx] / 255;

        // Gentle idle sine waves when paused
        if (!audio.playing) {
          val = 0.08 + 0.06 * Math.sin(timeSec * 2.4 + i * 0.45);
        }

        const barH = Math.max(6, val * h * 0.86);
        const hue = (185 + (i / half) * 145 + timeSec * 18) % 360;
        const barGrad = ctx.createLinearGradient(0, h, 0, h - barH);
        barGrad.addColorStop(0, `hsla(${hue}, 95%, 56%, 0.72)`);
        barGrad.addColorStop(1, `hsla(${(hue + 40) % 360}, 100%, 72%, 0.92)`);
        ctx.fillStyle = barGrad;

        // Right half (from center outward)
        const rx = w / 2 + i * barW + 2;
        ctx.fillRect(rx, h - barH, Math.max(2, barW - 4), barH);

        // Left half (mirrored)
        const lx = w / 2 - (i + 1) * barW + 2;
        ctx.fillRect(lx, h - barH, Math.max(2, barW - 4), barH);
      }

      // Subtle LED Jumbotron scanlines
      ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
      for (let y = 0; y < h; y += 5) {
        ctx.fillRect(0, y, w, 1.5);
      }
    }

    _updateAndRenderCrowd(dt, timeSec, audio) {
      const ctx = this.crowdCtx;
      ctx.clearRect(0, 0, this.width, this.height);

      // Gentle, floaty concert gravity so jumps are smooth parabolic arcs with zero jitter
      const gravity = 860;
      const intensity = this.bounceIntensity;

      // Update & draw crowd members back-to-front
      for (let i = 0; i < this.crowdMembers.length; i++) {
        const m = this.crowdMembers[i];
        if (m.isCrowdsurfing) continue;

        // Pick band reactivity per crowd member
        let bandVal = audio.bass;
        if (m.band === 'mid') bandVal = audio.mid * 0.9 + audio.bass * 0.25;
        if (m.band === 'treble') bandVal = audio.treble * 0.8 + audio.mid * 0.4;

        // Low-pass filter the member's groove level so raw FFT fluctuations never cause micro-jitter
        const targetGroove = audio.playing ? bandVal : 0;
        m.smoothGroove += (targetGroove - m.smoothGroove) * Math.min(1, dt * 5.5);

        if (m.jumpCooldown > 0) {
          m.jumpCooldown = Math.max(0, m.jumpCooldown - dt);
        }

        // Crowd members underneath an active crowdsurfer smoothly lift upward to pass them along
        if (this.crowdSurfer && m.jumpY >= -2 && m.jumpCooldown <= 0) {
          const distX = Math.abs(m.x - this.crowdSurfer.x);
          if (distX < 95) {
            m.jumpVy = -(175 + (1 - distX / 95) * 110);
            m.jumpCooldown = 0.42;
          }
        }

        // Smooth, rhythmic beat-driven bounce (with cooldown to eliminate twitchy micro-hops)
        if (audio.playing && m.jumpY >= -1 && m.jumpCooldown <= 0) {
          const beatHit = audio.beat > 0.22;
          const strongGroove = m.smoothGroove > 0.34;

          if (beatHit || strongGroove) {
            const chance = beatHit ? 0.62 : 0.06;
            if (Math.random() < chance) {
              const strength = beatHit ? Math.max(audio.beat, m.smoothGroove) : m.smoothGroove;
              const jumpVel = -(175 + strength * 185) * m.jumpPower * intensity;
              m.jumpVy = jumpVel;
              m.jumpCooldown = 0.34 + Math.random() * 0.22;
              // Gentle takeoff stretch
              m.squashX = 0.94;
              m.squashY = 1.07;
            }
          }
        }

        // Physics integration
        m.jumpVy += gravity * dt;
        m.jumpY += m.jumpVy * dt;

        // Keep jumping crowd members cleanly below the stage player controls
        const minHeadY = this.stageBottomY - 34;
        const maxJumpUp = Math.min(-24, minHeadY - (m.baseY - m.drawSize));
        if (m.jumpY < maxJumpUp) {
          m.jumpY = maxJumpUp;
          if (m.jumpVy < 0) m.jumpVy *= -0.1;
        }

        // Smooth cushioned landing on pit floor
        if (m.jumpY > 0) {
          if (m.jumpVy > 110) {
            const impact = Math.min(0.14, (m.jumpVy / 900) * 0.14);
            m.squashX = 1 + impact;
            m.squashY = 1 - impact;
          }
          m.jumpY = 0;
          m.jumpVy = 0;
        }

        // Smoothly recover squash & stretch toward 1
        m.squashX += (1 - m.squashX) * Math.min(1, dt * 8);
        m.squashY += (1 - m.squashY) * Math.min(1, dt * 8);
        m.excitement = Math.max(0, m.excitement - dt * 1.5);

        // Silky, cusp-free rhythmic sway & gentle vertical groove (zero FFT noise jitter)
        const swayAmp = audio.playing ? 0.032 + m.smoothGroove * 0.048 * intensity : 0.018;
        const targetSway = Math.sin(timeSec * m.swaySpeed + m.phase) * swayAmp;
        m.tilt += (targetSway - m.tilt) * Math.min(1, dt * 6);

        const smoothWave = (1 - Math.cos(timeSec * (m.swaySpeed * 1.4) + m.phase)) * 0.5;
        const idleBob = audio.playing
          ? -smoothWave * (3 + m.smoothGroove * 11 * intensity)
          : Math.sin(timeSec * 1.5 + m.phase) * 1.8;

        // Compute sprite draw dimensions preserving aspect ratio
        const sprite = m.sprite;
        const sw = sprite.canvas.width;
        const sh = sprite.canvas.height;
        const aspect = sw / sh;
        let drawW = m.drawSize;
        let drawH = m.drawSize;
        if (aspect > 1) {
          drawH = drawW / aspect;
        } else {
          drawW = drawH * aspect;
        }

        const drawX = m.x;
        const drawY = m.baseY + m.jumpY + idleBob;

        // Ground shadow beneath bouncing crowd member
        const airFactor = Math.max(0.45, 1 + m.jumpY / 160);
        ctx.save();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
        ctx.beginPath();
        ctx.ellipse(drawX, m.baseY - 4, drawW * 0.34 * airFactor, 7 * airFactor, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Lazily cache dark silhouette canvas for casting shadows onto images behind this one
        if (!sprite.shadowCanvas && window.PNGCharacters?.createShadowSilhouette) {
          sprite.shadowCanvas = window.PNGCharacters.createShadowSilhouette(sprite.canvas);
        }

        // Pass 1: Cast a tight, subtle silhouette shadow right behind the casting image onto images behind it
        if (i > 0 && sprite.shadowCanvas) {
          const shadowShiftX = (drawX - this.stageCenterX) * 0.008;
          const shadowShiftY = -3;
          ctx.save();
          ctx.globalCompositeOperation = 'source-atop';
          ctx.translate(drawX + shadowShiftX, drawY + shadowShiftY);
          ctx.rotate(m.tilt);
          ctx.scale(m.squashX * m.flip, m.squashY);
          ctx.globalAlpha = 0.45;
          ctx.shadowColor = 'rgba(3, 1, 12, 0.85)';
          ctx.shadowBlur = 7;
          ctx.drawImage(sprite.shadowCanvas, -drawW / 2, -drawH, drawW, drawH);
          ctx.restore();
        }

        // Pass 2: Draw PNG Crowd Member anchored at feet/bottom center with persistent colored neon glow
        ctx.save();
        ctx.translate(drawX, drawY);
        ctx.rotate(m.tilt);
        ctx.scale(m.squashX * m.flip, m.squashY);

        ctx.shadowColor = m.glowColor;
        ctx.shadowBlur = audio.playing ? 12 + m.smoothGroove * 14 : 11;

        // Back rows slightly softer opacity for layered concert depth
        ctx.globalAlpha = 0.78 + m.depthT * 0.22;
        ctx.drawImage(sprite.canvas, -drawW / 2, -drawH, drawW, drawH);
        ctx.restore();
      }

      // Render active crowdsurfing PNG riding across the top of the crowd!
      if (this.crowdSurfer) {
        this._updateAndRenderCrowdSurfer(dt, timeSec, audio);
      }
    }

    _updateAndRenderCrowdSurfer(dt, timeSec, audio) {
      const s = this.crowdSurfer;
      s.elapsed += dt;
      const t = s.elapsed / s.duration;

      if (t >= 1) {
        if (s.member) {
          s.member.isCrowdsurfing = false;
          s.member.jumpVy = -260;
        }
        this.crowdSurfer = null;
        return;
      }

      // Smooth horizontal glide across the crowd pit
      const easeX = t;
      s.x = s.startX + (s.endX - s.startX) * easeX;

      // Lift-up at the start, buoyant surfing wave in the middle, gentle dip at the exit
      const edgeArc = Math.sin(Math.min(1, t / 0.14) * (Math.PI / 2)) *
        Math.sin(Math.min(1, (1 - t) / 0.14) * (Math.PI / 2));
      const waveBob = Math.sin(timeSec * 5.2) * 14 + Math.sin(timeSec * 8.6) * 5;
      const beatLift = audio.playing ? -audio.bass * 22 : 0;
      s.y = s.rideY + (1 - edgeArc) * 90 + waveBob + beatLift;

      // Laid-back horizontal crowdsurfing tilt (~80 deg) rocking smoothly on the crowd's hands
      const baseAngle = s.dir === 1 ? -1.32 : 1.32;
      const rockAngle = Math.sin(timeSec * 4.4) * 0.22;

      const sprite = s.sprite;
      const sw = sprite.canvas.width;
      const sh = sprite.canvas.height;
      const aspect = sw / sh;
      let drawW = s.size;
      let drawH = s.size;
      if (aspect > 1) {
        drawH = drawW / aspect;
      } else {
        drawW = drawH * aspect;
      }

      const ctx = this.crowdCtx;

      // Cast crowdsurfer's shadow onto the crowd heads directly beneath them
      if (!sprite.shadowCanvas && window.PNGCharacters?.createShadowSilhouette) {
        sprite.shadowCanvas = window.PNGCharacters.createShadowSilhouette(sprite.canvas);
      }
      if (sprite.shadowCanvas) {
        ctx.save();
        ctx.globalCompositeOperation = 'source-atop';
        ctx.translate(s.x, s.y + 11);
        ctx.rotate(baseAngle + rockAngle);
        ctx.globalAlpha = Math.min(0.45, edgeArc * 0.6);
        ctx.shadowColor = 'rgba(3, 1, 12, 0.85)';
        ctx.shadowBlur = 10;
        ctx.drawImage(sprite.shadowCanvas, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();
      }

      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(baseAngle + rockAngle);

      // Soft spotlight glow around the crowdsurfer so the easter egg pops!
      ctx.shadowColor = '#ffd166';
      ctx.shadowBlur = 22;
      ctx.globalAlpha = Math.min(1, edgeArc * 1.4);
      ctx.drawImage(sprite.canvas, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
    }

    _hexToRgba(hex, alpha) {
      const clean = hex.replace('#', '');
      const num = parseInt(clean, 16);
      const r = (num >> 16) & 255;
      const g = (num >> 8) & 255;
      const b = num & 255;
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }

  window.ConcertScene = ConcertScene;
})();
