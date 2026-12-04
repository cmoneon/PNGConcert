/* =========================================================
   PNGConcert — Main Application Controller
   ========================================================= */

(function () {
  const MAX_USER_PHOTOS = 100;

  document.addEventListener('DOMContentLoaded', () => {
    // DOM Elements
    const skyCanvas = document.getElementById('skyCanvas');
    const crowdCanvas = document.getElementById('crowdCanvas');
    const stageVizCanvas = document.getElementById('stageVizCanvas');
    const stageStructure = document.getElementById('stageStructure');
    const skyTitle = document.getElementById('skyTitle');
    const wooferCones = Array.from(document.querySelectorAll('.woofer-cone'));

    // Music Player Elements
    const trackTitleEl = document.getElementById('trackTitle');
    const trackSubEl = document.getElementById('trackSub');
    const playlistStrip = document.getElementById('playlistStrip');
    const playPauseBtn = document.getElementById('playPauseBtn');
    const playIcon = document.getElementById('playIcon');
    const prevBtn = document.getElementById('prevBtn');
    const nextBtn = document.getElementById('nextBtn');
    const seekBar = document.getElementById('seekBar');
    const currentTimeEl = document.getElementById('currentTime');
    const durationTimeEl = document.getElementById('durationTime');
    const volumeSlider = document.getElementById('volumeSlider');
    const volumeIcon = document.getElementById('volumeIcon');
    const audioUploadInput = document.getElementById('audioUploadInput');
    const desktopAudioBtn = document.getElementById('desktopAudioBtn');

    // Crowd Drawer Elements
    const openCrowdBtn = document.getElementById('openCrowdBtn');
    const closeCrowdBtn = document.getElementById('closeCrowdBtn');
    const crowdDrawer = document.getElementById('crowdDrawer');
    const drawerBackdrop = document.getElementById('drawerBackdrop');
    const crowdCountBadge = document.getElementById('crowdCountBadge');
    const photoUploadInput = document.getElementById('photoUploadInput');
    const photoDropzone = document.getElementById('photoDropzone');
    const uploadSlotsLeft = document.getElementById('uploadSlotsLeft');
    const rosterCountText = document.getElementById('rosterCountText');
    const clearPhotosBtn = document.getElementById('clearPhotosBtn');
    const photoGrid = document.getElementById('photoGrid');
    const drawerNotice = document.getElementById('drawerNotice');
    const frameStyleSelect = document.getElementById('frameStyleSelect');
    const crowdModeSelect = document.getElementById('crowdModeSelect');
    const weirdClonesSlider = document.getElementById('weirdClonesSlider');
    const weirdClonesVal = document.getElementById('weirdClonesVal');
    const crowdSizeSlider = document.getElementById('crowdSizeSlider');
    const crowdSizeVal = document.getElementById('crowdSizeVal');
    const dropOverlay = document.getElementById('dropOverlay');

    // Initialize Audio Engine & Scene
    const audioEngine = new window.ConcertAudioEngine();
    const starterSprites = window.PNGCharacters.createStarterCharacters();
    const scene = new window.ConcertScene({
      skyCanvas,
      crowdCanvas,
      stageVizCanvas,
      stageStructureEl: stageStructure,
    });
    window.pngConcertScene = scene;

    // Uploaded user crowd photo state (up to 50)
    // Each entry: { id, name, img, url, canvas }
    let uploadedPhotos = [];
    let isSeeking = false;
    let noticeTimer = null;

    function showNotice(msg) {
      drawerNotice.textContent = msg;
      drawerNotice.hidden = false;
      if (noticeTimer) clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => {
        drawerNotice.hidden = true;
      }, 4500);
    }

    function formatTime(sec) {
      if (!Number.isFinite(sec) || sec < 0) return '0:00';
      const m = Math.floor(sec / 60);
      const s = Math.floor(sec % 60);
      return `${m}:${s < 10 ? '0' : ''}${s}`;
    }

    /* -------------------------------------------------------
       Crowd Roster & Photo Upload (Max 100 Photos)
       ------------------------------------------------------- */
    function getSpriteForUploadCopy(photo, copyIndex, applyWeirdEffects) {
      if (copyIndex === 0 || !applyWeirdEffects) {
        return {
          id: `${photo.id}-orig`,
          canvas: photo.canvas,
          width: photo.canvas.width,
          height: photo.canvas.height,
        };
      }
      const variantIdx = copyIndex - 1;
      if (!photo.variants) photo.variants = {};
      if (!photo.variants[variantIdx]) {
        const weirdCanvas = window.PNGCharacters.createWeirdVariant(photo.canvas, variantIdx);
        photo.variants[variantIdx] = {
          id: `${photo.id}-weird-${variantIdx}`,
          canvas: weirdCanvas,
          width: weirdCanvas.width,
          height: weirdCanvas.height,
        };
      }
      return photo.variants[variantIdx];
    }

    function rebuildCrowdRoster() {
      const mode = crowdModeSelect.value; // 'fill' | 'mix' | 'only'
      const targetPitSize = Number(crowdSizeSlider.value) || 50;
      const weirdPct = weirdClonesSlider ? Number(weirdClonesSlider.value) : 50;
      const weirdRatio = Math.max(0, Math.min(1, weirdPct / 100));
      crowdSizeVal.textContent = String(targetPitSize);
      if (weirdClonesVal) weirdClonesVal.textContent = String(weirdPct);

      let activeSprites = [];
      let desiredCount = targetPitSize;

      if (uploadedPhotos.length === 0) {
        activeSprites = starterSprites;
        desiredCount = targetPitSize;
      } else if (mode === 'only') {
        activeSprites = uploadedPhotos.map((p) => getSpriteForUploadCopy(p, 0, false));
        desiredCount = uploadedPhotos.length;
      } else if (mode === 'mix') {
        desiredCount = Math.max(targetPitSize, uploadedPhotos.length);
        // First pass: collect planned slots so we can apply exact weirdRatio across all duplicate clones
        const planned = [];
        let totalDupes = 0;
        for (let i = 0; i < desiredCount; i++) {
          if (i < uploadedPhotos.length) {
            planned.push({ kind: 'orig', photo: uploadedPhotos[i] });
          } else if (i % 2 === 0) {
            planned.push({ kind: 'dupe', photo: uploadedPhotos[i % uploadedPhotos.length] });
            totalDupes++;
          } else {
            planned.push({ kind: 'starter', sprite: starterSprites[i % starterSprites.length] });
          }
        }
        const weirdTarget = Math.round(totalDupes * weirdRatio);
        const weirdCountByPhoto = new Map();
        let weirdAssigned = 0;
        planned.forEach((slot) => {
          if (slot.kind === 'orig') {
            activeSprites.push(getSpriteForUploadCopy(slot.photo, 0, false));
          } else if (slot.kind === 'starter') {
            activeSprites.push(slot.sprite);
          } else {
            const makeWeird = weirdAssigned < weirdTarget;
            if (makeWeird) {
              const vIdx = (weirdCountByPhoto.get(slot.photo.id) || 0) + 1;
              weirdCountByPhoto.set(slot.photo.id, vIdx);
              weirdAssigned++;
              activeSprites.push(getSpriteForUploadCopy(slot.photo, vIdx, true));
            } else {
              activeSprites.push(getSpriteForUploadCopy(slot.photo, 0, false));
            }
          }
        });
      } else {
        // 'fill': Clone user's uploaded photos to fill the pit — exact percentage of duplicates get weird effects
        desiredCount = Math.max(targetPitSize, uploadedPhotos.length);
        const totalDupes = Math.max(0, desiredCount - uploadedPhotos.length);
        const weirdTarget = Math.round(totalDupes * weirdRatio);
        const weirdCountByPhoto = new Map();
        let weirdAssigned = 0;

        for (let i = 0; i < desiredCount; i++) {
          const p = uploadedPhotos[i % uploadedPhotos.length];
          if (i < uploadedPhotos.length) {
            activeSprites.push(getSpriteForUploadCopy(p, 0, false));
          } else if (weirdAssigned < weirdTarget) {
            const vIdx = (weirdCountByPhoto.get(p.id) || 0) + 1;
            weirdCountByPhoto.set(p.id, vIdx);
            weirdAssigned++;
            activeSprites.push(getSpriteForUploadCopy(p, vIdx, true));
          } else {
            activeSprites.push(getSpriteForUploadCopy(p, 0, false));
          }
        }
      }

      scene.setCrowdSprites(activeSprites, desiredCount);
    }

    function updatePhotoManagerUI() {
      const count = uploadedPhotos.length;
      const left = Math.max(0, MAX_USER_PHOTOS - count);

      crowdCountBadge.textContent = `${count} / ${MAX_USER_PHOTOS}`;
      rosterCountText.textContent = `Uploaded Photos: ${count} / ${MAX_USER_PHOTOS}`;
      uploadSlotsLeft.textContent =
        left > 0
          ? `${left} of ${MAX_USER_PHOTOS} slots available`
          : `Limit reached (${MAX_USER_PHOTOS} / ${MAX_USER_PHOTOS} photos)`;

      clearPhotosBtn.disabled = count === 0;

      photoGrid.innerHTML = '';
      if (count === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-grid-msg';
        empty.textContent =
          'No custom photos uploaded yet — starter concert PNGs are currently vibing in the pit!';
        photoGrid.appendChild(empty);
        return;
      }

      uploadedPhotos.forEach((item) => {
        const card = document.createElement('div');
        card.className = 'photo-thumb-card';
        card.title = item.name;

        const thumb = document.createElement('img');
        thumb.src = item.canvas.toDataURL('image/png');
        thumb.alt = item.name;

        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'thumb-remove-btn';
        rmBtn.textContent = '✕';
        rmBtn.title = `Remove ${item.name}`;
        rmBtn.addEventListener('click', () => removeUploadedPhoto(item.id));

        card.appendChild(thumb);
        card.appendChild(rmBtn);
        photoGrid.appendChild(card);
      });
    }

    async function handleImageFiles(fileList) {
      const imageFiles = Array.from(fileList).filter(
        (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(f.name)
      );
      if (!imageFiles.length) return 0;

      const available = MAX_USER_PHOTOS - uploadedPhotos.length;
      if (available <= 0) {
        showNotice(`Crowd photo limit reached (${MAX_USER_PHOTOS} / ${MAX_USER_PHOTOS}). Remove some photos to upload more!`);
        return 0;
      }

      const toProcess = imageFiles.slice(0, available);
      const skipped = imageFiles.length - toProcess.length;
      const style = frameStyleSelect.value;

      let added = 0;
      for (const file of toProcess) {
        try {
          const { img, url } = await window.PNGCharacters.loadImageFromFile(file);
          const spriteCanvas = window.PNGCharacters.renderUserPhotoSprite(img, style);
          uploadedPhotos.push({
            id: 'user-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
            name: file.name,
            img,
            url,
            canvas: spriteCanvas,
            variants: {},
          });
          added++;
        } catch (err) {
          console.warn('Could not load image:', file.name, err);
        }
      }

      if (skipped > 0) {
        showNotice(`Added ${added} photo${added === 1 ? '' : 's'}. Skipped ${skipped} because the max limit is ${MAX_USER_PHOTOS} photos.`);
      } else if (added > 0) {
        showNotice(`Welcome to the pit! Added ${added} crowd photo${added === 1 ? '' : 's'} (${uploadedPhotos.length}/${MAX_USER_PHOTOS}).`);
      }

      updatePhotoManagerUI();
      rebuildCrowdRoster();
      return added;
    }

    function removeUploadedPhoto(id) {
      const idx = uploadedPhotos.findIndex((p) => p.id === id);
      if (idx === -1) return;
      URL.revokeObjectURL(uploadedPhotos[idx].url);
      uploadedPhotos.splice(idx, 1);
      updatePhotoManagerUI();
      rebuildCrowdRoster();
    }

    function clearAllPhotos() {
      uploadedPhotos.forEach((p) => URL.revokeObjectURL(p.url));
      uploadedPhotos = [];
      updatePhotoManagerUI();
      rebuildCrowdRoster();
    }

    function reprocessUploadedStyles() {
      const style = frameStyleSelect.value;
      uploadedPhotos.forEach((item) => {
        item.canvas = window.PNGCharacters.renderUserPhotoSprite(item.img, style);
        item.variants = {};
      });
      updatePhotoManagerUI();
      rebuildCrowdRoster();
    }

    /* -------------------------------------------------------
       Drawer Open / Close
       ------------------------------------------------------- */
    function openDrawer() {
      crowdDrawer.classList.add('open');
      crowdDrawer.setAttribute('aria-hidden', 'false');
      drawerBackdrop.hidden = false;
    }

    function closeDrawer() {
      crowdDrawer.classList.remove('open');
      crowdDrawer.setAttribute('aria-hidden', 'true');
      drawerBackdrop.hidden = true;
    }

    openCrowdBtn.addEventListener('click', openDrawer);
    closeCrowdBtn.addEventListener('click', closeDrawer);
    drawerBackdrop.addEventListener('click', closeDrawer);

    photoUploadInput.addEventListener('change', (e) => {
      if (e.target.files?.length) {
        handleImageFiles(e.target.files);
        e.target.value = '';
      }
    });

    photoDropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      photoDropzone.classList.add('dragover');
    });
    photoDropzone.addEventListener('dragleave', () => {
      photoDropzone.classList.remove('dragover');
    });
    photoDropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      photoDropzone.classList.remove('dragover');
      if (e.dataTransfer?.files?.length) {
        handleImageFiles(e.dataTransfer.files);
      }
    });

    clearPhotosBtn.addEventListener('click', clearAllPhotos);
    frameStyleSelect.addEventListener('change', reprocessUploadedStyles);
    crowdModeSelect.addEventListener('change', rebuildCrowdRoster);
    if (weirdClonesSlider) {
      weirdClonesSlider.addEventListener('input', rebuildCrowdRoster);
    }
    crowdSizeSlider.addEventListener('input', rebuildCrowdRoster);

    /* -------------------------------------------------------
       Music Player UI & Stage Controls
       ------------------------------------------------------- */
    function renderPlaylistStrip() {
      const tracks = audioEngine.getTracks();
      const activeIdx = audioEngine.currentIndex;
      playlistStrip.innerHTML = '';

      if (!tracks.length) {
        const empty = document.createElement('span');
        empty.className = 'playlist-empty-msg';
        empty.textContent = 'No tracks in queue — upload audio or use Desktop Audio';
        playlistStrip.appendChild(empty);
        return;
      }

      tracks.forEach((track, idx) => {
        const pill = document.createElement('div');
        pill.className = 'track-pill' + (idx === activeIdx && !audioEngine.isDesktopAudioActive ? ' active' : '');

        const selectBtn = document.createElement('button');
        selectBtn.type = 'button';
        selectBtn.className = 'track-pill-label';
        selectBtn.textContent = '🎵 ' + track.title;
        selectBtn.title = `Play ${track.title}`;
        selectBtn.addEventListener('click', () => audioEngine.selectTrack(idx, true));

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'track-pill-remove';
        removeBtn.textContent = '✕';
        removeBtn.title = `Remove ${track.title}`;
        removeBtn.setAttribute('aria-label', `Remove ${track.title}`);
        removeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          audioEngine.removeTrack(idx);
        });

        pill.appendChild(selectBtn);
        pill.appendChild(removeBtn);
        playlistStrip.appendChild(pill);
      });
    }

    function updateTrackHeader() {
      if (audioEngine.isDesktopAudioActive) {
        trackTitleEl.textContent = 'Desktop / Tab Audio';
        trackSubEl.textContent = 'Crowd is bouncing live to your desktop or browser tab audio!';
        seekBar.disabled = true;
        currentTimeEl.textContent = 'LIVE';
        durationTimeEl.textContent = 'SYS';
        return;
      }

      const track = audioEngine.getCurrentTrack();
      if (!track) {
        trackTitleEl.textContent = 'No Tracks Loaded';
        trackSubEl.textContent = 'Upload an MP3 / WAV / OGG or click Desktop Audio';
        seekBar.disabled = true;
        seekBar.value = '0';
        currentTimeEl.textContent = '0:00';
        durationTimeEl.textContent = '0:00';
        return;
      }

      trackTitleEl.textContent = track.title;
      trackSubEl.textContent = track.subtitle;
      seekBar.disabled = false;
    }

    function updatePlayStateUI(isPlaying) {
      playIcon.textContent = isPlaying ? '⏸' : '▶';
    }

    audioEngine.on('trackChange', () => {
      updateTrackHeader();
      renderPlaylistStrip();
    });

    audioEngine.on('playlistChange', () => {
      renderPlaylistStrip();
      updateTrackHeader();
    });

    audioEngine.on('playStateChange', (playing) => {
      updatePlayStateUI(playing);
    });

    audioEngine.on('desktopAudioChange', (active) => {
      desktopAudioBtn.classList.toggle('active', active);
      desktopAudioBtn.textContent = active ? '🖥️ Audio ON' : '🖥️ Desktop Audio';
      updateTrackHeader();
      renderPlaylistStrip();
    });

    playPauseBtn.addEventListener('click', () => audioEngine.togglePlay());
    prevBtn.addEventListener('click', () => audioEngine.prevTrack(true));
    nextBtn.addEventListener('click', () => audioEngine.nextTrack(true));

    audioUploadInput.addEventListener('change', (e) => {
      if (e.target.files?.length) {
        audioEngine.addUploadedTracks(e.target.files);
        e.target.value = '';
      }
    });

    desktopAudioBtn.addEventListener('click', async () => {
      try {
        await audioEngine.toggleDesktopAudio();
      } catch (err) {
        if (err && err.message === 'NO_AUDIO_TRACK') {
          trackSubEl.textContent = 'No audio detected — pick a tab or screen and check "Share audio"!';
        } else if (err && err.message === 'UNSUPPORTED') {
          trackSubEl.textContent = 'Desktop audio capture requires Chrome, Edge, or a Chromium browser.';
        } else {
          trackSubEl.textContent = 'Desktop audio capture was cancelled or denied.';
        }
      }
    });

    volumeSlider.addEventListener('input', (e) => {
      const val = Number(e.target.value);
      audioEngine.setVolume(val);
      volumeIcon.textContent = val === 0 ? '🔇' : val < 0.45 ? '🔉' : '🔊';
    });

    seekBar.addEventListener('pointerdown', () => {
      isSeeking = true;
    });
    seekBar.addEventListener('input', (e) => {
      if (!seekBar.disabled) {
        audioEngine.seekToPercent(Number(e.target.value));
      }
    });
    seekBar.addEventListener('pointerup', () => {
      isSeeking = false;
    });
    seekBar.addEventListener('change', () => {
      isSeeking = false;
    });

    /* -------------------------------------------------------
       Global Drag & Drop (Images -> Crowd, Audio -> Stage)
       ------------------------------------------------------- */
    let dragCounter = 0;

    window.addEventListener('dragenter', (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      dragCounter++;
      if (!crowdDrawer.classList.contains('open')) {
        dropOverlay.hidden = false;
      }
    });

    window.addEventListener('dragover', (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
    });

    window.addEventListener('dragleave', () => {
      dragCounter = Math.max(0, dragCounter - 1);
      if (dragCounter === 0) {
        dropOverlay.hidden = true;
      }
    });

    window.addEventListener('drop', async (e) => {
      if (!e.dataTransfer?.files?.length) return;
      e.preventDefault();
      dragCounter = 0;
      dropOverlay.hidden = true;

      const files = Array.from(e.dataTransfer.files);
      const audioAdded = audioEngine.addUploadedTracks(files);
      const imagesAdded = await handleImageFiles(files);

      if (imagesAdded > 0 && audioAdded === 0) {
        // Crowd jumps immediately to celebrate new members!
      }
    });

    /* -------------------------------------------------------
       Keyboard Shortcuts
       ------------------------------------------------------- */
    document.addEventListener('keydown', (e) => {
      if (e.target.matches('input, select, textarea, button')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        audioEngine.togglePlay();
      } else if (e.key === 'Escape' && crowdDrawer.classList.contains('open')) {
        closeDrawer();
      }
    });

    /* -------------------------------------------------------
       Stage Hardware Visual Sync (Speaker Cones, Sky Title)
       ------------------------------------------------------- */
    function updateStageHardware(audio) {
      // 1. Left & right subwoofer cones physically pump with bass hits
      const pump = 1 + audio.bass * 0.34;
      wooferCones.forEach((cone) => {
        cone.style.transform = `scale(${pump.toFixed(3)})`;
      });

      // 2. Sky PNGConcert Title pulses very gently on beats
      const titleScale = 1 + audio.bass * 0.035;
      skyTitle.style.transform = `scale(${titleScale.toFixed(3)})`;
    }

    /* -------------------------------------------------------
       Main Animation Loop
       ------------------------------------------------------- */
    let lastTime = performance.now();

    function tick(now) {
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      const timeSec = now / 1000;

      const audioState = audioEngine.getAudioState(now);
      scene.updateAndRender(dt, timeSec, audioState);
      updateStageHardware(audioState, timeSec);

      // Update seek bar & clock
      if (!isSeeking) {
        const t = audioEngine.getTimeInfo();
        if (!t.live && !t.empty) {
          seekBar.value = t.percent.toFixed(1);
          currentTimeEl.textContent = formatTime(t.current);
          durationTimeEl.textContent = formatTime(t.duration);
        }
      }

      requestAnimationFrame(tick);
    }

    // Initial UI setup
    renderPlaylistStrip();
    updateTrackHeader();
    updatePhotoManagerUI();
    rebuildCrowdRoster();
    // Re-measure stage after fonts/layout settle
    requestAnimationFrame(() => scene.resize());
    setTimeout(() => scene.resize(), 350);

    requestAnimationFrame(tick);
  });
})();
