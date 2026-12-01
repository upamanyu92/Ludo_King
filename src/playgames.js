// Google Play Games Services, through the native plugin of the Android app.
//
// On the web, and in the Android app until play/GAMES.md has been followed (the
// Play Games app id is set), every call here does nothing: the game plays the
// same and `state.configured` stays false, which keeps the settings row hidden.
import { Capacitor, registerPlugin } from '@capacitor/core';

class PlayGames {
  constructor() {
    this.plugin = Capacitor.isNativePlatform() ? registerPlugin('PlayGames') : null;
    this.state = { configured: false, signedIn: false, name: '' };
    this.listeners = new Set();
  }

  onChange(fn) {
    this.listeners.add(fn);
  }

  set(s) {
    this.state = { configured: !!s.configured, signedIn: !!s.signedIn, name: s.name || '' };
    for (const fn of this.listeners) fn(this.state);
  }

  /** Ask the plugin where things stand (and so start the automatic sign-in). */
  async init() {
    if (!this.plugin) return this.state;
    try {
      this.plugin.addListener('auth', (s) => this.set(s));
      this.set(await this.plugin.status());
    } catch {
      /* no plugin in this build: carry on without it */
    }
    return this.state;
  }

  get ready() {
    return !!this.plugin && this.state.configured;
  }

  async signIn() {
    if (!this.ready) return;
    try {
      this.set(await this.plugin.signIn());
    } catch {
      /* the player closed the sign-in */
    }
  }

  // Each call below is fire and forget: Play Games queues what it cannot send now.
  unlock(key) {
    if (this.ready && this.state.signedIn) this.plugin.unlock({ key }).catch(() => {});
  }

  progress(key, steps = 1) {
    if (this.ready && this.state.signedIn) this.plugin.progress({ key, steps }).catch(() => {});
  }

  setSteps(key, steps) {
    if (this.ready && this.state.signedIn) this.plugin.setSteps({ key, steps }).catch(() => {});
  }

  score(key, score) {
    if (this.ready && this.state.signedIn) this.plugin.score({ key, score }).catch(() => {});
  }

  showAchievements() {
    if (this.ready) this.plugin.showAchievements().catch(() => {});
  }

  showLeaderboards() {
    if (this.ready) this.plugin.showLeaderboards().catch(() => {});
  }

  /** The cloud save as an object, or null when there is none or it cannot be read. */
  async loadSave() {
    if (!this.ready || !this.state.signedIn) return null;
    try {
      const r = await this.plugin.loadSave();
      return r && r.data ? JSON.parse(r.data) : null;
    } catch {
      return null;
    }
  }

  async storeSave(obj) {
    if (!this.ready || !this.state.signedIn) return false;
    try {
      await this.plugin.storeSave({ data: JSON.stringify(obj) });
      return true;
    } catch {
      return false;
    }
  }
}

export const playGames = new PlayGames();
