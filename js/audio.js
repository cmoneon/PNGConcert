/* =========================================================
   PNGConcert — Web Audio Engine, Playlist Manager, Desktop Audio & FFT Analyzer
   ========================================================= */

(function () {
  const DEFAULT_TRACKS = [
    {
      id: 'default-beatninja',
      type: 'file',
      title: 'BeatNinja VS OST',
      subtitle: 'Default Track • Press Play or drop your own music',
      url: 'audio/BeatNinja-VS-OST.mp3?v=2',
      isBlob: false,
    },
  ];

  class ConcertAudioEngine {
    constructor() {
      this.ctx = null;
      this.analyser = null;
      this.masterGain = null;

      this.audioEl = new Audio();
      this.audioEl.crossOrigin = 'anonymous';
      this.audioEl.preload = 'metadata';
      this.mediaSource = null;

      this.desktopStream = null;
      this.desktopSource = null;
      this.isDesktopAudioActive = false;

      this.tracks = DEFAULT_TRACKS.map((t) => ({ ...t }));
      this.currentIndex = this.tracks.length > 0 ? 0 : -1;
      this.isPlaying = false;
      this.volume = 0.8;

      if (this.tracks[0]) {
        this.audioEl.src = this.tracks[0].url;
      }

      // FFT buffers & beat detector state
      this.freqData = new Uint8Array(128);
      this.timeData = new Uint8Array(128);
      this.bassHistory = [];
      this.lastBeatTime = 0;
      this.smoothBass = 0;
      this.smoothMid = 0;
      this.smoothTreble = 0;
      this.smoothEnergy = 0;

      this.listeners = {
        trackChange: [],
        playStateChange: [],
        playlistChange: [],
        desktopAudioChange: [],
      };

      this.audioEl.addEventListener('ended', () => {
        if (!this.isDesktopAudioActive && this.tracks.length > 0) {
          if (this.tracks.length === 1) {
            this.audioEl.currentTime = 0;
            this.play();
          } else {
            this.nextTrack(true);
          }
        }
      });
    }

    on(event, fn) {
      if (this.listeners[event]) this.listeners[event].push(fn);
    }

    emit(event, payload) {
      if (this.listeners[event]) {
        this.listeners[event].forEach((fn) => fn(payload));
      }
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AudioCtx();

        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 256;
        this.analyser.smoothingTimeConstant = 0.76;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.volume;

        this.analyser.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);

        this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
        this.timeData = new Uint8Array(this.analyser.frequencyBinCount);
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }

      if (!this.mediaSource) {
        this.mediaSource = this.ctx.createMediaElementSource(this.audioEl);
        this.mediaSource.connect(this.analyser);
      }
    }

    getCurrentTrack() {
      if (this.currentIndex < 0 || this.currentIndex >= this.tracks.length) return null;
      return this.tracks[this.currentIndex];
    }

    getTracks() {
      return this.tracks;
    }

    addUploadedTracks(fileList) {
      const files = Array.from(fileList).filter(
        (f) => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac|aac|webm)$/i.test(f.name)
      );
      if (!files.length) return 0;

      const startIndex = this.tracks.length;
      files.forEach((file) => {
        const cleanName = file.name.replace(/\.[^/.]+$/, '');
        this.tracks.push({
          id: 'file-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
          type: 'file',
          title: cleanName,
          subtitle: 'Uploaded Audio Track',
          url: URL.createObjectURL(file),
          isBlob: true,
        });
      });

      this.emit('playlistChange', this.tracks);
      this.selectTrack(startIndex, true);
      return files.length;
    }

    removeTrack(index) {
      if (index < 0 || index >= this.tracks.length) return;
      const [removed] = this.tracks.splice(index, 1);
      if (removed && removed.isBlob && removed.url) {
        URL.revokeObjectURL(removed.url);
      }

      if (this.tracks.length === 0) {
        if (!this.isDesktopAudioActive) {
          this._stopPlaybackInternal();
          this.audioEl.removeAttribute('src');
          this.audioEl.load();
          this.emit('playStateChange', false);
        }
        this.currentIndex = -1;
        this.emit('playlistChange', this.tracks);
        this.emit('trackChange', { track: null, index: -1 });
        return;
      }

      if (index < this.currentIndex) {
        this.currentIndex -= 1;
        this.emit('playlistChange', this.tracks);
        return;
      }

      if (index === this.currentIndex) {
        const wasPlaying = this.isPlaying && !this.isDesktopAudioActive;
        this.currentIndex = Math.min(index, this.tracks.length - 1);
        const nextTrack = this.getCurrentTrack();

        if (!this.isDesktopAudioActive) {
          this._stopPlaybackInternal();
          if (nextTrack) {
            this.audioEl.src = nextTrack.url;
            this.audioEl.currentTime = 0;
          }
          if (wasPlaying && nextTrack) {
            this.play();
          } else {
            this.emit('playStateChange', false);
          }
        }
        this.emit('playlistChange', this.tracks);
        this.emit('trackChange', { track: nextTrack, index: this.currentIndex });
        return;
      }

      this.emit('playlistChange', this.tracks);
    }

    selectTrack(index, autoPlay = true) {
      if (index < 0 || index >= this.tracks.length) return;
      if (this.isDesktopAudioActive) {
        this.stopDesktopAudio();
      }

      const wasPlaying = this.isPlaying;
      this._stopPlaybackInternal();

      this.currentIndex = index;
      const track = this.getCurrentTrack();

      if (track) {
        this.audioEl.src = track.url;
        this.audioEl.currentTime = 0;
      }

      this.emit('trackChange', { track, index: this.currentIndex });

      if (autoPlay || wasPlaying) {
        this.play();
      }
    }

    prevTrack(autoPlay = true) {
      if (!this.tracks.length) return;
      const nextIdx = (this.currentIndex - 1 + this.tracks.length) % this.tracks.length;
      this.selectTrack(nextIdx, autoPlay);
    }

    nextTrack(autoPlay = true) {
      if (!this.tracks.length) return;
      const nextIdx = (this.currentIndex + 1) % this.tracks.length;
      this.selectTrack(nextIdx, autoPlay);
    }

    async togglePlay() {
      if (this.isDesktopAudioActive) {
        this.stopDesktopAudio();
        return;
      }
      if (!this.tracks.length) return;
      if (this.isPlaying) {
        this.pause();
      } else {
        await this.play();
      }
    }

    async play() {
      const track = this.getCurrentTrack();
      if (!track) return;

      this.ensureContext();
      if (this.isDesktopAudioActive) {
        this.stopDesktopAudio();
      }

      const targetSrc = new URL(track.url, window.location.href).href;
      if (this.audioEl.src !== targetSrc) {
        this.audioEl.src = track.url;
      }

      try {
        await this.audioEl.play();
        this.isPlaying = true;
        this.emit('playStateChange', true);
      } catch (err) {
        console.warn('Audio playback failed:', err);
        this.isPlaying = false;
        this.emit('playStateChange', false);
      }
    }

    pause() {
      this._stopPlaybackInternal();
      this.emit('playStateChange', false);
    }

    _stopPlaybackInternal() {
      this.audioEl.pause();
      this.isPlaying = false;
    }

    setVolume(val) {
      this.volume = Math.max(0, Math.min(1, Number(val)));
      if (this.masterGain && this.ctx && !this.isDesktopAudioActive) {
        this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
      }
    }

    seekToPercent(pct) {
      const track = this.getCurrentTrack();
      if (track && Number.isFinite(this.audioEl.duration) && this.audioEl.duration > 0) {
        this.audioEl.currentTime = (pct / 100) * this.audioEl.duration;
      }
    }

    getTimeInfo() {
      if (this.isDesktopAudioActive) {
        return { current: 0, duration: 0, percent: 0, live: true };
      }
      const track = this.getCurrentTrack();
      if (!track) {
        return { current: 0, duration: 0, percent: 0, live: false, empty: true };
      }
      const dur = Number.isFinite(this.audioEl.duration) ? this.audioEl.duration : 0;
      const cur = this.audioEl.currentTime || 0;
      return {
        current: cur,
        duration: dur,
        percent: dur > 0 ? (cur / dur) * 100 : 0,
        live: false,
      };
    }

    async toggleDesktopAudio() {
      if (this.isDesktopAudioActive) {
        this.stopDesktopAudio();
        return false;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        throw new Error('UNSUPPORTED');
      }

      try {
        this.ensureContext();
        this._stopPlaybackInternal();

        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
          systemAudio: 'include',
          selfBrowserSurface: 'exclude',
        });

        const audioTracks = stream.getAudioTracks();
        if (!audioTracks.length) {
          stream.getTracks().forEach((t) => t.stop());
          throw new Error('NO_AUDIO_TRACK');
        }

        // Disable video frames (we only need the audio track for the visualizer)
        stream.getVideoTracks().forEach((vt) => {
          vt.enabled = false;
        });

        this.desktopStream = stream;
        const audioOnlyStream = new MediaStream(audioTracks);
        this.desktopSource = this.ctx.createMediaStreamSource(audioOnlyStream);

        // Route ONLY into the analyser (mute masterGain so we don't double-play desktop audio)
        this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.01);
        this.desktopSource.connect(this.analyser);

        const handleEnded = () => {
          if (this.desktopStream === stream) {
            this.stopDesktopAudio();
          }
        };
        audioTracks[0].addEventListener('ended', handleEnded);
        if (stream.getVideoTracks()[0]) {
          stream.getVideoTracks()[0].addEventListener('ended', handleEnded);
        }

        this.isDesktopAudioActive = true;
        this.isPlaying = true;
        this.emit('desktopAudioChange', true);
        this.emit('playStateChange', true);
        return true;
      } catch (err) {
        this.isDesktopAudioActive = false;
        this.emit('desktopAudioChange', false);
        throw err;
      }
    }

    stopDesktopAudio() {
      if (this.desktopSource) {
        try {
          this.desktopSource.disconnect();
        } catch (_) {}
        this.desktopSource = null;
      }
      if (this.desktopStream) {
        this.desktopStream.getTracks().forEach((t) => t.stop());
        this.desktopStream = null;
      }
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
      }
      this.isDesktopAudioActive = false;
      this.isPlaying = false;
      this.emit('desktopAudioChange', false);
      this.emit('playStateChange', false);
    }

    /* -------------------------------------------------------
       Real-Time FFT Analysis & Beat Detection
       ------------------------------------------------------- */
    getAudioState(nowMs) {
      if (!this.analyser || !this.isPlaying) {
        this.smoothBass *= 0.9;
        this.smoothMid *= 0.9;
        this.smoothTreble *= 0.9;
        this.smoothEnergy *= 0.9;
        for (let i = 0; i < this.freqData.length; i++) {
          this.freqData[i] = Math.max(0, this.freqData[i] * 0.88);
        }
        return {
          playing: false,
          bass: this.smoothBass,
          mid: this.smoothMid,
          treble: this.smoothTreble,
          energy: this.smoothEnergy,
          beat: 0,
          freqData: this.freqData,
        };
      }

      this.analyser.getByteFrequencyData(this.freqData);

      let bassSum = 0;
      for (let i = 0; i < 8; i++) bassSum += this.freqData[i];
      const rawBass = bassSum / (8 * 255);

      let midSum = 0;
      for (let i = 8; i < 36; i++) midSum += this.freqData[i];
      const rawMid = midSum / (28 * 255);

      let trebleSum = 0;
      for (let i = 36; i < 96; i++) trebleSum += this.freqData[i];
      const rawTreble = trebleSum / (60 * 255);

      const rawEnergy = rawBass * 0.52 + rawMid * 0.32 + rawTreble * 0.16;

      this.smoothBass = rawBass > this.smoothBass ? this.smoothBass * 0.35 + rawBass * 0.65 : this.smoothBass * 0.82 + rawBass * 0.18;
      this.smoothMid = rawMid > this.smoothMid ? this.smoothMid * 0.4 + rawMid * 0.6 : this.smoothMid * 0.84 + rawMid * 0.18;
      this.smoothTreble = rawTreble > this.smoothTreble ? this.smoothTreble * 0.35 + rawTreble * 0.65 : this.smoothTreble * 0.84 + rawTreble * 0.18;
      this.smoothEnergy = this.smoothEnergy * 0.72 + rawEnergy * 0.28;

      this.bassHistory.push(rawBass);
      if (this.bassHistory.length > 30) this.bassHistory.shift();
      const avgBass = this.bassHistory.reduce((a, b) => a + b, 0) / this.bassHistory.length;

      let beat = 0;
      const minGapMs = 190;
      if (rawBass > 0.34 && rawBass > avgBass * 1.24 && nowMs - this.lastBeatTime > minGapMs) {
        beat = Math.min(1, (rawBass - avgBass) * 3.2 + 0.35);
        this.lastBeatTime = nowMs;
      }

      return {
        playing: true,
        bass: this.smoothBass,
        mid: this.smoothMid,
        treble: this.smoothTreble,
        energy: this.smoothEnergy,
        beat,
        freqData: this.freqData,
      };
    }
  }

  window.ConcertAudioEngine = ConcertAudioEngine;
})();
