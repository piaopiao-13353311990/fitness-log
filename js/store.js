import { SEED_DATA } from '../data/seed.js';

const STORAGE_KEY = 'qinglian_fitness_state_v1';

function defaultState() {
  const mastery = {};
  SEED_DATA.exercises.forEach(ex => {
    mastery[ex.name] = ex.status; // 'learned' | 'unlearned' | 'mastered'
  });
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    settings: {
      theme: 'auto', // 'auto' | 'light' | 'dark'
      ankleProtection: true,
      hideSkillTree: false,
      defaultRestSec: 60,
      cloud: {
        url: '',
        anonKey: '',
        syncId: ''
      }
    },
    mastery,
    exerciseNotes: {}, // { [exerciseName]: "个人笔记/教练提醒" }
    logs: structuredClone(SEED_DATA.initialLogs),
    plans: structuredClone(SEED_DATA.defaultPlans),
    measurements: [
      { date: '2026-12-15', weightKg: 51.0, waistCm: '', hipCm: '', thighCm: '', note: '初始记录（157cm / 102斤）' }
    ]
  };
}

class FitnessStore {
  constructor() {
    this.state = this.load();
    this.listeners = new Set();
    this.syncStatus = 'local'; // 'local' | 'syncing' | 'synced' | 'error'
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      const base = defaultState();
      return {
        ...base,
        ...parsed,
        settings: {
          ...base.settings,
          ...(parsed.settings || {}),
          cloud: { ...base.settings.cloud, ...(parsed.settings?.cloud || {}) }
        },
        mastery: { ...base.mastery, ...(parsed.mastery || {}) },
        exerciseNotes: { ...base.exerciseNotes, ...(parsed.exerciseNotes || {}) },
        logs: Array.isArray(parsed.logs) && parsed.logs.length ? parsed.logs : base.logs,
        plans: Array.isArray(parsed.plans) && parsed.plans.length ? parsed.plans : base.plans,
        measurements: Array.isArray(parsed.measurements) ? parsed.measurements : base.measurements
      };
    } catch {
      return defaultState();
    }
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    this.listeners.forEach(fn => fn(this.state, this.syncStatus));
  }

  save(triggerCloud = true) {
    this.state.updatedAt = new Date().toISOString();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    this.notify();
    if (triggerCloud && this.isCloudConfigured()) {
      this.pushCloud().catch(() => {});
    }
  }

  isCloudConfigured() {
    const c = this.state.settings.cloud;
    return Boolean(c.url && c.anonKey && c.syncId);
  }

  buildCloudHeaders(anonKey, extra = {}) {
    const headers = { 'apikey': anonKey, ...extra };
    // New Supabase sb_publishable_ keys are not JWTs and must not be sent as Bearer tokens
    if (!anonKey.startsWith('sb_publishable_')) {
      headers['Authorization'] = `Bearer ${anonKey}`;
    }
    return headers;
  }

  async pushCloud() {
    if (!this.isCloudConfigured()) return false;
    const { url, anonKey, syncId } = this.state.settings.cloud;
    const base = url.replace(/\/+$/, '');
    this.syncStatus = 'syncing';
    this.notify();
    try {
      const res = await fetch(`${base}/rest/v1/fitness_sync?on_conflict=sync_id`, {
        method: 'POST',
        headers: this.buildCloudHeaders(anonKey, {
          'Content-Type': 'application/json',
          'Prefer': 'resolution=merge-duplicates'
        }),
        body: JSON.stringify({
          sync_id: syncId,
          payload: this.state,
          updated_at: this.state.updatedAt
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      this.syncStatus = 'synced';
      this.notify();
      return true;
    } catch (err) {
      this.syncStatus = 'error';
      this.notify();
      throw err;
    }
  }

  async pullCloud() {
    if (!this.isCloudConfigured()) return false;
    const { url, anonKey, syncId } = this.state.settings.cloud;
    const base = url.replace(/\/+$/, '');
    this.syncStatus = 'syncing';
    this.notify();
    try {
      const res = await fetch(`${base}/rest/v1/fitness_sync?sync_id=eq.${encodeURIComponent(syncId)}&select=payload,updated_at`, {
        headers: this.buildCloudHeaders(anonKey)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = await res.json();
      if (rows.length && rows[0].payload) {
        const remote = rows[0].payload;
        const remoteTime = new Date(remote.updatedAt || 0).getTime();
        const localTime = new Date(this.state.updatedAt || 0).getTime();
        if (remoteTime > localTime) {
          // Preserve local cloud config in case remote didn't store key
          const cloudCfg = { ...this.state.settings.cloud };
          this.state = { ...defaultState(), ...remote };
          this.state.settings.cloud = cloudCfg;
          localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
        } else if (localTime > remoteTime) {
          await this.pushCloud();
          return true;
        }
      } else {
        await this.pushCloud();
        return true;
      }
      this.syncStatus = 'synced';
      this.notify();
      return true;
    } catch (err) {
      this.syncStatus = 'error';
      this.notify();
      throw err;
    }
  }

  exportJSON() {
    const clean = structuredClone(this.state);
    // Do not export cloud secret key in plain backup unless desired
    return JSON.stringify(clean, null, 2);
  }

  importJSON(raw) {
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.logs)) {
      throw new Error('备份文件格式不正确');
    }
    const cloudCfg = { ...this.state.settings.cloud };
    this.state = { ...defaultState(), ...parsed };
    if (!this.state.settings.cloud?.url) this.state.settings.cloud = cloudCfg;
    this.save(true);
  }

  // Helpers
  getCompletedPTCount() {
    return this.state.logs.filter(l => l.type === 'pt').length;
  }

  getLastExerciseHistory(exName) {
    const sorted = [...this.state.logs].sort((a, b) => b.date.localeCompare(a.date));
    const matches = [];
    for (const log of sorted) {
      const found = (log.exercises || []).find(e => e.name === exName || e.name.startsWith(exName.split('（')[0]));
      if (found) matches.push({ date: log.date, title: log.title, exercise: found });
    }
    return matches;
  }

  shouldSuggestUpgrade(exName) {
    const hist = this.getLastExerciseHistory(exName);
    if (hist.length < 2) return false;
    // Suggest upgrade if the last 2 sessions were marked 'easy' or all sets done cleanly with >= 12 reps
    const recent2 = hist.slice(0, 2);
    return recent2.every(h => {
      if (h.exercise.feeling === 'easy') return true;
      const sets = h.exercise.sets || [];
      return sets.length >= 3 && sets.every(s => s.done !== false && parseInt(s.r, 10) >= 12) && h.exercise.feeling !== 'hard';
    });
  }
}

export const store = new FitnessStore();
