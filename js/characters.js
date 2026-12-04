/* =========================================================
   PNGConcert — Default Blank User Silhouette & User Photo Processor
   ========================================================= */

(function () {
  const MAX_SPRITE_DIM = 240;

  function createBlankUserCanvas() {
    const c = document.createElement('canvas');
    c.width = 220;
    c.height = 220;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);

    // Classic blank grey user avatar silhouette (head + neck + wide curved shoulders)
    ctx.fillStyle = '#808080';

    ctx.beginPath();
    // Start at top center of head
    ctx.moveTo(110, 14);
    // Right side of rounded-top head tapering down to cheek & jaw
    ctx.bezierCurveTo(142, 14, 152, 34, 152, 58);
    ctx.bezierCurveTo(152, 90, 147, 108, 134, 126);
    // Smooth curve into right neck & outward along right shoulder
    ctx.bezierCurveTo(131, 130, 132, 132, 136, 134);
    ctx.bezierCurveTo(164, 142, 198, 157, 210, 174);
    ctx.bezierCurveTo(214, 180, 215, 188, 215, 196);
    // Right edge straight down to flat bottom
    ctx.lineTo(215, 208);
    // Flat bottom edge across to left
    ctx.lineTo(5, 208);
    // Left edge up to left shoulder curve
    ctx.lineTo(5, 196);
    ctx.bezierCurveTo(5, 188, 6, 180, 10, 174);
    ctx.bezierCurveTo(22, 157, 56, 142, 84, 134);
    ctx.bezierCurveTo(88, 132, 89, 130, 86, 126);
    // Left jaw & cheek curving back up to top center of head
    ctx.bezierCurveTo(73, 108, 68, 90, 68, 58);
    ctx.bezierCurveTo(68, 34, 78, 14, 110, 14);
    ctx.closePath();
    ctx.fill();

    return c;
  }

  function createStarterCharacters() {
    const baseCanvas = createBlankUserCanvas();
    return [
      {
        id: 'default-user-0',
        canvas: baseCanvas,
        width: baseCanvas.width,
        height: baseCanvas.height,
        isStarter: true,
      },
    ];
  }

  /* -------------------------------------------------------
     Process User-Uploaded Photo into an Optimized Sprite Canvas
     Styles: 'png' | 'sticker' | 'circle' | 'magic'
     ------------------------------------------------------- */
  function removeSolidBackground(ctx, w, h) {
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    // Sample the 4 corners to detect a solid backdrop color
    const corners = [
      0,
      (w - 1) * 4,
      (h - 1) * w * 4,
      ((h - 1) * w + (w - 1)) * 4,
    ];

    const transparentCorners = corners.filter((i) => data[i + 3] < 40).length;
    if (transparentCorners >= 2) return;

    let bgR = 0,
      bgG = 0,
      bgB = 0;
    corners.forEach((i) => {
      bgR += data[i];
      bgG += data[i + 1];
      bgB += data[i + 2];
    });
    bgR /= 4;
    bgG /= 4;
    bgB /= 4;

    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;
    const threshold = 58;

    const matchesBg = (idx4) => {
      const dr = data[idx4] - bgR;
      const dg = data[idx4 + 1] - bgG;
      const db = data[idx4 + 2] - bgB;
      return Math.sqrt(dr * dr + dg * dg + db * db) < threshold;
    };

    const enqueue = (x, y) => {
      if (x < 0 || x >= w || y < 0 || y >= h) return;
      const pos = y * w + x;
      if (visited[pos]) return;
      const idx4 = pos * 4;
      if (matchesBg(idx4)) {
        visited[pos] = 1;
        queue[tail++] = pos;
      }
    };

    for (let x = 0; x < w; x++) {
      enqueue(x, 0);
      enqueue(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      enqueue(0, y);
      enqueue(w - 1, y);
    }

    while (head < tail) {
      const pos = queue[head++];
      const x = pos % w;
      const y = (pos - x) / w;
      data[pos * 4 + 3] = 0;

      enqueue(x + 1, y);
      enqueue(x - 1, y);
      enqueue(x, y + 1);
      enqueue(x, y - 1);
    }

    ctx.putImageData(imgData, 0, 0);
  }

  function renderUserPhotoSprite(img, style = 'png') {
    const scale = Math.min(
      1,
      MAX_SPRITE_DIM / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height)
    );
    const drawW = Math.max(24, Math.round((img.naturalWidth || img.width) * scale));
    const drawH = Math.max(24, Math.round((img.naturalHeight || img.height) * scale));

    if (style === 'circle') {
      const size = Math.min(MAX_SPRITE_DIM, Math.max(drawW, drawH));
      const pad = 10;
      const c = document.createElement('canvas');
      c.width = size + pad * 2;
      c.height = size + pad * 2;
      const ctx = c.getContext('2d');

      const cx = c.width / 2;
      const cy = c.height / 2;
      const r = size / 2;

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      const coverScale = Math.max(
        size / (img.naturalWidth || img.width),
        size / (img.naturalHeight || img.height)
      );
      const cw = (img.naturalWidth || img.width) * coverScale;
      const ch = (img.naturalHeight || img.height) * coverScale;
      ctx.drawImage(img, cx - cw / 2, cy - ch / 2, cw, ch);
      ctx.restore();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
      ctx.stroke();

      return c;
    }

    const pad = style === 'sticker' ? 14 : 4;
    const c = document.createElement('canvas');
    c.width = drawW + pad * 2;
    c.height = drawH + pad * 2;
    const ctx = c.getContext('2d');

    if (style === 'magic') {
      ctx.drawImage(img, pad, pad, drawW, drawH);
      removeSolidBackground(ctx, c.width, c.height);
      return c;
    }

    if (style === 'sticker') {
      const mask = document.createElement('canvas');
      mask.width = drawW;
      mask.height = drawH;
      const mCtx = mask.getContext('2d');
      mCtx.drawImage(img, 0, 0, drawW, drawH);
      mCtx.globalCompositeOperation = 'source-in';
      mCtx.fillStyle = '#ffffff';
      mCtx.fillRect(0, 0, drawW, drawH);

      const offsets = [
        [-6, 0], [6, 0], [0, -6], [0, 6],
        [-4, -4], [4, -4], [-4, 4], [4, 4],
      ];
      offsets.forEach(([ox, oy]) => {
        ctx.drawImage(mask, pad + ox, pad + oy);
      });
      ctx.drawImage(img, pad, pad, drawW, drawH);
      return c;
    }

    ctx.drawImage(img, pad, pad, drawW, drawH);
    return c;
  }

  function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        resolve({ img, url });
      };
      img.onerror = (err) => {
        URL.revokeObjectURL(url);
        reject(err);
      };
      img.src = url;
    });
  }

  /* -------------------------------------------------------
     Create Dark Silhouette Canvas for Casting Shadows Behind Sprites
     ------------------------------------------------------- */
  function createShadowSilhouette(sourceCanvas) {
    const c = document.createElement('canvas');
    c.width = sourceCanvas.width;
    c.height = sourceCanvas.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(sourceCanvas, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#04020d';
    ctx.fillRect(0, 0, c.width, c.height);
    return c;
  }

  /* -------------------------------------------------------
     Strange Image Effects for Duplicate Clones of Uploaded Photos
     (Always preserves original transparency!)
     ------------------------------------------------------- */
  function createWeirdVariant(baseCanvas, variantIndex) {
    const w = baseCanvas.width;
    const h = baseCanvas.height;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    const effectType = variantIndex % 12;
    const cycle = Math.floor(variantIndex / 12);

    if (effectType === 0) {
      // 1. Photo Negative / Inverted Colors
      ctx.drawImage(baseCanvas, 0, 0);
      const img = ctx.getImageData(0, 0, w, h);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        d[i] = 255 - d[i];
        d[i + 1] = 255 - d[i + 1];
        d[i + 2] = 255 - d[i + 2];
      }
      ctx.putImageData(img, 0, 0);
    } else if (effectType === 1) {
      // 2. Thermal / Heat-Vision Palette
      ctx.drawImage(baseCanvas, 0, 0);
      const img = ctx.getImageData(0, 0, w, h);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
        let r, g, b;
        if (lum < 0.25) {
          const t = lum / 0.25;
          r = 20 + t * 90; g = 10; b = 120 + t * 135;
        } else if (lum < 0.55) {
          const t = (lum - 0.25) / 0.3;
          r = 110 + t * 145; g = 10 + t * 40; b = 255 - t * 210;
        } else if (lum < 0.82) {
          const t = (lum - 0.55) / 0.27;
          r = 255; g = 50 + t * 185; b = 45 - t * 35;
        } else {
          const t = (lum - 0.82) / 0.18;
          r = 255; g = 235 + t * 20; b = 10 + t * 235;
        }
        d[i] = r; d[i + 1] = g; d[i + 2] = b;
      }
      ctx.putImageData(img, 0, 0);
    } else if (effectType === 2) {
      // 3. Chunky 8-Bit Pixelated Retro
      const blocks = Math.max(16, 24 - (cycle % 3) * 4);
      const smallW = Math.max(8, Math.round((w / Math.max(w, h)) * blocks));
      const smallH = Math.max(8, Math.round((h / Math.max(w, h)) * blocks));
      const tmp = document.createElement('canvas');
      tmp.width = smallW;
      tmp.height = smallH;
      const tCtx = tmp.getContext('2d');
      tCtx.imageSmoothingEnabled = false;
      tCtx.drawImage(baseCanvas, 0, 0, smallW, smallH);

      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tmp, 0, 0, w, h);
    } else if (effectType === 3) {
      // 4. RGB Chromatic Split + Glitch Slices
      ctx.drawImage(baseCanvas, 0, 0);
      const src = ctx.getImageData(0, 0, w, h);
      const out = ctx.createImageData(w, h);
      const s = src.data;
      const o = out.data;
      const shift = Math.max(4, Math.round(w * 0.045));

      for (let y = 0; y < h; y++) {
        // Occasional horizontal glitch band tear
        const band = Math.floor(y / 14);
        const glitchX = (band + cycle) % 5 === 0 ? ((band % 2 === 0 ? 1 : -1) * Math.round(shift * 1.4)) : 0;
        for (let x = 0; x < w; x++) {
          const dstIdx = (y * w + x) * 4;
          const rx = Math.max(0, Math.min(w - 1, x - shift + glitchX));
          const gx = Math.max(0, Math.min(w - 1, x + glitchX));
          const bx = Math.max(0, Math.min(w - 1, x + shift + glitchX));

          const rIdx = (y * w + rx) * 4;
          const gIdx = (y * w + gx) * 4;
          const bIdx = (y * w + bx) * 4;

          const alpha = Math.max(s[rIdx + 3], s[gIdx + 3], s[bIdx + 3]);
          o[dstIdx] = s[rIdx];
          o[dstIdx + 1] = s[gIdx + 1];
          o[dstIdx + 2] = s[bIdx + 2];
          o[dstIdx + 3] = alpha;
        }
      }
      ctx.putImageData(out, 0, 0);
    } else if (effectType === 4) {
      // 5. Funhouse Wavy Ripple Warp
      const amp = Math.max(5, w * 0.055);
      const freq = 0.075 + (cycle % 3) * 0.025;
      const phase = cycle * 1.7;
      for (let y = 0; y < h; y++) {
        const dx = Math.sin(y * freq + phase) * amp;
        ctx.drawImage(baseCanvas, 0, y, w, 1, dx, y, w, 1);
      }
    } else if (effectType === 5) {
      // 6. Symmetrical Mirror Face (Left half mirrored onto Right half!)
      const half = Math.floor(w / 2);
      ctx.drawImage(baseCanvas, 0, 0, half, h, 0, 0, half, h);
      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(baseCanvas, 0, 0, half, h, 0, 0, half, h);
      ctx.restore();
    } else if (effectType === 6) {
      // 7. Deep-Fried Overcooked Meme Crunch
      ctx.drawImage(baseCanvas, 0, 0);
      const img = ctx.getImageData(0, 0, w, h);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        // Crank contrast, saturation, warm glow, and slight posterize crunch
        let r = ((d[i] - 128) * 2.1 + 148);
        let g = ((d[i + 1] - 128) * 1.9 + 125);
        let b = ((d[i + 2] - 128) * 2.0 + 95);
        const avg = (r + g + b) / 3;
        r = avg + (r - avg) * 2.2;
        g = avg + (g - avg) * 2.0;
        b = avg + (b - avg) * 1.8;
        d[i] = Math.max(0, Math.min(255, Math.round(r / 32) * 32));
        d[i + 1] = Math.max(0, Math.min(255, Math.round(g / 32) * 32));
        d[i + 2] = Math.max(0, Math.min(255, Math.round(b / 32) * 32));
      }
      ctx.putImageData(img, 0, 0);
    } else if (effectType === 7) {
      // 8. Pop-Art Comic Posterize (Cyan / Magenta / Yellow)
      ctx.drawImage(baseCanvas, 0, 0);
      const img = ctx.getImageData(0, 0, w, h);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (lum < 85) {
          d[i] = 28; d[i + 1] = 16; d[i + 2] = 92;
        } else if (lum < 150) {
          d[i] = 255; d[i + 1] = 45; d[i + 2] = 165;
        } else if (lum < 205) {
          d[i] = 44; d[i + 1] = 246; d[i + 2] = 255;
        } else {
          d[i] = 255; d[i + 1] = 232; d[i + 2] = 75;
        }
      }
      ctx.putImageData(img, 0, 0);
    } else if (effectType === 8) {
      // 9. Psychedelic Solarize (Mid-highlights fold/invert!)
      ctx.drawImage(baseCanvas, 0, 0);
      const img = ctx.getImageData(0, 0, w, h);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        d[i] = d[i] > 128 ? (255 - d[i]) * 2 : d[i] * 1.4;
        d[i + 1] = d[i + 1] > 115 ? (255 - d[i + 1]) * 2 : d[i + 1] * 1.3;
        d[i + 2] = d[i + 2] > 140 ? (255 - d[i + 2]) * 2 : Math.min(255, d[i + 2] * 1.6);
      }
      ctx.putImageData(img, 0, 0);
    } else if (effectType === 9) {
      // 10. Phosphor Matrix / GameBoy Green Vision
      ctx.drawImage(baseCanvas, 0, 0);
      const img = ctx.getImageData(0, 0, w, h);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        const lum = Math.min(255, Math.max(0, (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] - 110) * 1.45 + 128));
        d[i] = lum * 0.22;
        d[i + 1] = Math.min(255, lum * 1.15);
        d[i + 2] = lum * 0.38;
      }
      ctx.putImageData(img, 0, 0);
    } else if (effectType === 10) {
      // 11. Upside-Down Topsy-Turvy Clone!
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(Math.PI);
      ctx.filter = `hue-rotate(${(90 + cycle * 65) % 360}deg) saturate(145%)`;
      ctx.drawImage(baseCanvas, -w / 2, -h / 2);
      ctx.restore();
    } else {
      // 12. Radioactive Alien Hue Shift
      const angle = (125 + cycle * 73) % 360;
      ctx.save();
      ctx.filter = `hue-rotate(${angle}deg) saturate(250%) contrast(120%)`;
      ctx.drawImage(baseCanvas, 0, 0);
      ctx.restore();
    }

    return c;
  }

  window.PNGCharacters = {
    createStarterCharacters,
    renderUserPhotoSprite,
    loadImageFromFile,
    createShadowSilhouette,
    createWeirdVariant,
  };
})();
