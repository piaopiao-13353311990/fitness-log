import { SEED_DATA } from '../data/seed.js';
import { store } from './store.js';
import { renderBodyMapSVG } from './bodymap.js';
import { downloadWorkoutICS } from './ics.js';

// ---------- Utilities ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function findExercise(name) {
  if (!name) return null;
  const clean = name.replace(/（预估）$/, '').trim();
  return SEED_DATA.exercises.find(e => e.name === clean)
    || SEED_DATA.exercises.find(e => clean.startsWith(e.name.split('（')[0]) || e.name.startsWith(clean.split('（')[0]))
    || null;
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), 2600);
}

// ---------- Subtle Web Audio Chime for Rest Timer ----------
function playChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.45);
  } catch { /* ignore */ }
}

// ---------- UI State ----------
const ui = {
  tab: 'train',           // 'train' | 'moves' | 'gear' | 'log'
  trainMode: 'plan',      // 'plan' | 'pt'
  activePlanId: 'plan_lower',
  session: null,          // current active workout draft
  ptDraft: null,          // current PT lesson draft
  movesSub: 'bodymap',    // 'bodymap' | 'wiki' | 'skill'
  selectedMuscle: 'glutes',
  movesSearch: '',
  movesStatusFilter: 'all',
  gearPattern: 'h_push',
  gearSearch: '',
  logSub: 'calendar',     // 'calendar' | 'progress' | 'plans'
  calYear: 2026,
  calMonth: 11,           // 0-indexed -> 11 = Dec 2026 (where recent PT logs live)
  selectedDate: '2026-12-15',
  chartExercise: '坐姿髋外展（外展机）',
  editingPlanId: 'plan_lower',
  restRemaining: 0,
  restInterval: null
};

// Initialize session draft from active plan
function buildSessionFromPlan(planId) {
  const plan = store.state.plans.find(p => p.id === planId) || store.state.plans[0];
  return {
    planId: plan.id,
    title: plan.name,
    date: todayISO(),
    cardio: '',
    warmupDone: plan.warmup.map(() => false),
    cooldownDone: plan.cooldown.map(() => false),
    exercises: plan.items.map(item => ({
      name: item.name,
      rest: item.rest || store.state.settings.defaultRestSec || 60,
      feeling: '',
      note: '',
      sets: Array.from({ length: item.sets }, () => ({ w: item.w, r: item.r, done: false }))
    }))
  };
}

function buildPTDraft() {
  const nextNo = store.getCompletedPTCount() + 1;
  return {
    date: todayISO(),
    lessonNo: nextNo,
    muscleGroup: '下肢',
    cardio: '',
    coach: 'Jack',
    notes: '',
    exercises: [
      { name: '坐姿髋外展（外展机）', rest: 60, feeling: '', note: '', sets: [{ w: '16', r: '15', done: false }, { w: '24', r: '15', done: false }, { w: '24', r: '15', done: false }, { w: '24', r: '15', done: false }] }
    ]
  };
}

// ---------- Rest Timer ----------
function startRestTimer(seconds = 60) {
  clearInterval(ui.restInterval);
  ui.restRemaining = seconds;
  updateRestPill();
  document.getElementById('rest-pill').classList.remove('hidden');
  ui.restInterval = setInterval(() => {
    ui.restRemaining -= 1;
    if (ui.restRemaining <= 0) {
      clearInterval(ui.restInterval);
      document.getElementById('rest-pill').classList.add('hidden');
      playChime();
      showToast('休息结束，可以开始下一组');
    } else {
      updateRestPill();
    }
  }, 1000);
}

function updateRestPill() {
  const m = Math.floor(ui.restRemaining / 60);
  const s = ui.restRemaining % 60;
  document.getElementById('rest-time').textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ---------- Theme & Chrome ----------
function applyTheme() {
  const pref = store.state.settings.theme || 'auto';
  const dark = pref === 'dark' || (pref === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
}

function renderChrome() {
  applyTheme();
  const titles = { train: '今日训练', moves: '动作库', gear: '器械逻辑', log: '日历与进步' };
  document.getElementById('topbar-title').textContent = titles[ui.tab];

  document.querySelectorAll('.nav-item, .bnav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === ui.tab);
  });

  const ankleBtn = document.getElementById('btn-ankle-toggle');
  ankleBtn.classList.toggle('active', Boolean(store.state.settings.ankleProtection));

  const ptCount = store.getCompletedPTCount();
  const pct = Math.min(100, Math.round((ptCount / SEED_DATA.profile.totalPT) * 100));
  document.getElementById('sidebar-pt-progress').innerHTML = `
    <div class="pt-mini-row"><span>私教课进度</span><strong>${ptCount} / ${SEED_DATA.profile.totalPT} 节</strong></div>
    <div class="progress-bar"><i style="width:${pct}%"></i></div>
  `;

  const pill = document.getElementById('sync-status-pill');
  if (store.syncStatus === 'synced') {
    pill.textContent = '● 云端已同步';
    pill.className = 'sync-pill synced';
  } else if (store.syncStatus === 'syncing') {
    pill.textContent = '◌ 同步中…';
    pill.className = 'sync-pill';
  } else if (store.syncStatus === 'error') {
    pill.textContent = '● 同步异常(已存本地)';
    pill.className = 'sync-pill';
  } else {
    pill.textContent = store.isCloudConfigured() ? '● 云端就绪' : '● 本地已保存';
    pill.className = 'sync-pill';
  }
}

// ---------- Modal Helpers ----------
function openModal(title, bodyHtml, onBind) {
  document.getElementById('modal-title').textContent = title;
  const body = document.getElementById('modal-body');
  body.innerHTML = bodyHtml;
  document.getElementById('modal-backdrop').classList.remove('hidden');
  if (onBind) onBind(body);
}

function closeModal() {
  document.getElementById('modal-backdrop').classList.add('hidden');
  document.getElementById('modal-body').innerHTML = '';
}

function openExerciseModal(exName) {
  const ex = findExercise(exName);
  if (!ex) {
    showToast('该自定义动作暂无详细百科条目');
    return;
  }
  const mastery = store.state.mastery[ex.name] || ex.status;
  const note = store.state.exerciseNotes[ex.name] || '';
  const hist = store.getLastExerciseHistory(ex.name).slice(0, 3);

  const html = `
    ${ex.video ? `<video class="video-player" src="${esc(ex.video)}" autoplay loop muted playsinline controls></video>` : ''}
    <div class="pill-row">
      <span class="tag blue">${esc(ex.target || ex.cat)}</span>
      <span class="tag">${esc(ex.badge)}</span>
      ${ex.ankle && store.state.settings.ankleProtection ? `<span class="tag amber">🦶 含脚踝保护提示</span>` : ''}
    </div>
    <div>
      <div class="section-sub" style="margin-bottom:6px">掌握程度（点击切换）</div>
      <div class="pill-row" id="modal-mastery-row">
        <button class="pill ${mastery === 'unlearned' ? 'active' : ''}" data-m="unlearned" type="button">未学过</button>
        <button class="pill ${mastery === 'learned' ? 'active' : ''}" data-m="learned" type="button">私教带过</button>
        <button class="pill ${mastery === 'mastered' ? 'active' : ''}" data-m="mastered" type="button">已熟练</button>
      </div>
    </div>
    ${ex.ankle && store.state.settings.ankleProtection ? `<div class="banner warn" style="margin:0">${esc(ex.ankle)}</div>` : ''}
    <div class="kv-list">
      <div class="section-title" style="font-size:13.5px">核心要点</div>
      ${(ex.keyPoints || []).map((k, i) => `<div class="kv-item">${i + 1}. ${esc(k)}</div>`).join('')}
    </div>
    ${(ex.mistakes || []).length ? `
    <div class="kv-list">
      <div class="section-title" style="font-size:13.5px">常见易错点</div>
      ${ex.mistakes.map(m => `<div class="kv-item warn">⚠️ ${esc(m)}</div>`).join('')}
    </div>` : ''}
    <details class="flow-box" style="margin:0">
      <summary><span>展开完整教学（起始 / 行程 / 呼吸 / 自检 / B站视频）</span><span class="section-sub">▾</span></summary>
      <div class="kv-list" style="margin-top:10px">
        ${ex.details?.setup ? `<div class="kv-item"><strong>起始准备：</strong>${esc(ex.details.setup)}</div>` : ''}
        ${ex.details?.path ? `<div class="kv-item"><strong>动作行程：</strong>${esc(ex.details.path)}</div>` : ''}
        ${ex.details?.breath ? `<div class="kv-item"><strong>呼吸节奏：</strong>${esc(ex.details.breath)}</div>` : ''}
        ${ex.kp?.check ? `<div class="kv-item"><strong>防代偿自检：</strong>${esc(ex.kp.check)}</div>` : ''}
        ${ex.tip ? `<div class="kv-item"><strong>补充提示：</strong>${esc(ex.tip)}</div>` : ''}
        ${(ex.links || []).length ? `<div class="kv-item"><strong>精选视频：</strong>${ex.links.map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener" style="color:var(--accent);margin-right:10px">${esc(l.title)} ↗</a>`).join('')}</div>` : ''}
      </div>
    </details>
    ${hist.length ? `
    <div class="kv-list">
      <div class="section-title" style="font-size:13.5px">最近训练记录</div>
      ${hist.map(h => `<div class="kv-item">${esc(h.date)} · ${h.exercise.sets.map(s => `${esc(s.w)}×${esc(s.r)}`).join(' / ')}</div>`).join('')}
    </div>` : ''}
    <div>
      <div class="section-sub" style="margin-bottom:5px">我的专属笔记 / 教练提醒</div>
      <textarea class="textarea" id="modal-ex-note" rows="2" placeholder="记一句教练提醒的细节或你的发力心得…">${esc(note)}</textarea>
      <button class="btn btn-primary btn-sm" id="modal-save-note" type="button" style="margin-top:8px">保存笔记</button>
    </div>
  `;

  openModal(ex.name, html, (body) => {
    body.querySelectorAll('#modal-mastery-row .pill').forEach(btn => {
      btn.addEventListener('click', () => {
        store.state.mastery[ex.name] = btn.dataset.m;
        store.save(true);
        body.querySelectorAll('#modal-mastery-row .pill').forEach(b => b.classList.toggle('active', b === btn));
        showToast('掌握状态已更新');
        render();
      });
    });
    body.querySelector('#modal-save-note').addEventListener('click', () => {
      store.state.exerciseNotes[ex.name] = body.querySelector('#modal-ex-note').value.trim();
      store.save(true);
      showToast('动作笔记已保存');
    });
  });
}

function openSubstituteModal(exName, onPick) {
  const ex = findExercise(exName);
  const patternId = ex?.pattern || 'squat';
  const pattern = SEED_DATA.movementPatterns.find(p => p.id === patternId) || SEED_DATA.movementPatterns[0];
  const candidates = SEED_DATA.exercises.filter(e => e.pattern === patternId && e.name !== exName);

  const html = `
    <div class="pattern-banner" style="margin:0">
      <strong>同属底层模式：${esc(pattern.icon)} ${esc(pattern.name)}</strong>
      <span>${esc(pattern.logic)}</span>
    </div>
    <div class="banner warn" style="margin:0">⚠️ 换器械/换动作后，不同机器杠杆和配重比例不同，第一组请先用轻重量试探轨道。</div>
    <div class="kv-list">
      ${candidates.map(c => `
        <div class="card" style="padding:12px;display:flex;justify-content:space-between;align-items:center;gap:10px">
          <div>
            <div style="font-weight:600">${esc(c.name)} ${c.video ? '<span class="tag blue">视频</span>' : ''}</div>
            <div class="section-sub">${esc(c.target)} · ${esc(c.badge)}</div>
          </div>
          <button class="btn btn-secondary btn-sm" data-sub="${esc(c.name)}" type="button">换成这个</button>
        </div>
      `).join('')}
    </div>
  `;
  openModal(`替换「${exName}」`, html, (body) => {
    body.querySelectorAll('[data-sub]').forEach(btn => {
      btn.addEventListener('click', () => {
        onPick(btn.dataset.sub);
        closeModal();
        showToast(`已替换为：${btn.dataset.sub}`);
      });
    });
  });
}

function openAddExerciseModal(onAdd) {
  let q = '';
  const renderList = (container) => {
    const list = SEED_DATA.exercises.filter(e => e.cat !== '拉伸' && (!q || e.name.includes(q) || e.target.includes(q)));
    container.innerHTML = list.slice(0, 30).map(e => `
      <div class="card" style="padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px">
        <div>
          <div style="font-weight:600;font-size:14px">${esc(e.name)}</div>
          <div class="section-sub">${esc(e.target)} · ${esc(e.badge)}</div>
        </div>
        <button class="btn btn-secondary btn-sm" data-add="${esc(e.name)}" type="button">添加</button>
      </div>
    `).join('');
    container.querySelectorAll('[data-add]').forEach(btn => {
      btn.addEventListener('click', () => {
        onAdd(btn.dataset.add);
        closeModal();
      });
    });
  };

  openModal('添加训练动作', `
    <input class="input" id="add-ex-search" type="search" placeholder="搜索动作名或部位，或直接输入自定义动作名…">
    <button class="btn btn-secondary btn-sm" id="add-ex-custom" type="button" style="align-self:flex-start">+ 添加输入的自定义动作名</button>
    <div id="add-ex-list" class="kv-list"></div>
  `, (body) => {
    const input = body.querySelector('#add-ex-search');
    const listEl = body.querySelector('#add-ex-list');
    renderList(listEl);
    input.addEventListener('input', () => { q = input.value.trim(); renderList(listEl); });
    body.querySelector('#add-ex-custom').addEventListener('click', () => {
      const val = input.value.trim();
      if (!val) return showToast('请先在输入框填写动作名称');
      onAdd(val);
      closeModal();
    });
  });
}

function openSettingsModal() {
  const s = store.state.settings;
  const html = `
    <div class="card" style="display:flex;flex-direction:column;gap:12px">
      <div class="section-title">界面与偏好</div>
      <label class="check-row" style="justify-content:space-between">
        <span>🦶 脚踝保护提示（下肢动作高亮）</span>
        <input type="checkbox" id="set-ankle" ${s.ankleProtection ? 'checked' : ''}>
      </label>
      <label class="check-row" style="justify-content:space-between">
        <span>🎓 隐藏「36节技能树」窗口（毕业后可用）</span>
        <input type="checkbox" id="set-hide-skill" ${s.hideSkillTree ? 'checked' : ''}>
      </label>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
        <span>默认组间休息时长（秒）</span>
        <input class="input" id="set-rest" type="number" min="20" max="240" value="${s.defaultRestSec || 60}" style="width:90px;text-align:center">
      </div>
    </div>

    <div class="card" style="display:flex;flex-direction:column;gap:10px">
      <div class="section-title">☁️ 三端云同步（Supabase 免费版）</div>
      <div class="section-sub">填入你的 Supabase 项目信息与个人口令后，iPad / 安卓 / 电脑自动实时同步。未配置时默认安全保存在本机浏览器。</div>
      <input class="input" id="cloud-url" placeholder="Supabase Project URL (https://xxx.supabase.co)" value="${esc(s.cloud.url)}">
      <input class="input" id="cloud-key" placeholder="Supabase Anon Public Key" value="${esc(s.cloud.anonKey)}">
      <input class="input" id="cloud-id" placeholder="个人同步口令（自定义，如 piaopiao-fit-2026）" value="${esc(s.cloud.syncId)}">
      <div class="pill-row">
        <button class="btn btn-primary btn-sm" id="btn-save-cloud" type="button">保存并立即同步</button>
        <button class="btn btn-secondary btn-sm" id="btn-pull-cloud" type="button">从云端拉取</button>
      </div>
    </div>

    <div class="card" style="display:flex;flex-direction:column;gap:10px">
      <div class="section-title">💾 本地备份与恢复</div>
      <div class="pill-row">
        <button class="btn btn-secondary btn-sm" id="btn-export-json" type="button">导出 JSON 备份</button>
        <label class="btn btn-secondary btn-sm" style="cursor:pointer">导入 JSON 恢复<input type="file" id="inp-import-json" accept=".json" hidden></label>
      </div>
    </div>
  `;

  openModal('设置与云同步', html, (body) => {
    body.querySelector('#set-ankle').addEventListener('change', (e) => {
      store.state.settings.ankleProtection = e.target.checked;
      store.save(true);
      render();
    });
    body.querySelector('#set-hide-skill').addEventListener('change', (e) => {
      store.state.settings.hideSkillTree = e.target.checked;
      if (e.target.checked && ui.movesSub === 'skill') ui.movesSub = 'bodymap';
      store.save(true);
      render();
    });
    body.querySelector('#set-rest').addEventListener('change', (e) => {
      store.state.settings.defaultRestSec = Math.max(20, parseInt(e.target.value, 10) || 60);
      store.save(true);
    });
    body.querySelector('#btn-save-cloud').addEventListener('click', async () => {
      store.state.settings.cloud = {
        url: body.querySelector('#cloud-url').value.trim(),
        anonKey: body.querySelector('#cloud-key').value.trim(),
        syncId: body.querySelector('#cloud-id').value.trim()
      };
      store.save(false);
      if (!store.isCloudConfigured()) {
        showToast('已清空云端配置，当前为本地模式');
        return;
      }
      try {
        await store.pullCloud();
        showToast('云端同步成功 ✓');
        render();
      } catch (err) {
        showToast(`云端同步失败：${err.message}`);
      }
    });
    body.querySelector('#btn-pull-cloud').addEventListener('click', async () => {
      if (!store.isCloudConfigured()) return showToast('请先填写并保存云端配置');
      try {
        await store.pullCloud();
        showToast('已从云端拉取最新数据 ✓');
        render();
      } catch (err) {
        showToast(`拉取失败：${err.message}`);
      }
    });
    body.querySelector('#btn-export-json').addEventListener('click', () => {
      const blob = new Blob([store.exportJSON()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `轻练备份_${todayISO()}.json`;
      a.click();
      showToast('备份已导出');
    });
    body.querySelector('#inp-import-json').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        store.importJSON(await file.text());
        ui.session = buildSessionFromPlan(ui.activePlanId);
        showToast('备份导入成功 ✓');
        closeModal();
        render();
      } catch (err) {
        showToast(`导入失败：${err.message}`);
      }
    });
  });
}

// ---------- PAGE 1: 今日训练 ----------
function renderTrainPage(root) {
  if (!ui.session || ui.session.planId !== ui.activePlanId) {
    ui.session = buildSessionFromPlan(ui.activePlanId);
  }
  if (!ui.ptDraft) ui.ptDraft = buildPTDraft();

  const isPT = ui.trainMode === 'pt';
  const draft = isPT ? ui.ptDraft : ui.session;
  const activePlan = store.state.plans.find(p => p.id === ui.activePlanId) || store.state.plans[0];

  root.innerHTML = `
    <div class="train-controls">
      <div class="segmented">
        <button class="seg-btn ${!isPT ? 'active' : ''}" data-tmode="plan" type="button">按计划自练</button>
        <button class="seg-btn ${isPT ? 'active' : ''}" data-tmode="pt" type="button">记一节私教课 (${store.getCompletedPTCount()}/${SEED_DATA.profile.totalPT})</button>
      </div>
      ${!isPT ? `
        <div class="pill-row">
          ${store.state.plans.map(p => `<button class="pill ${p.id === ui.activePlanId ? 'active' : ''}" data-plan="${esc(p.id)}" type="button">${esc(p.weekday)} · ${esc(p.name.split('（')[0])}</button>`).join('')}
        </div>
      ` : ''}
    </div>

    ${store.state.settings.ankleProtection ? `
      <div class="banner warn">
        <span>🦶</span>
        <div><strong>脚踝保护已开启</strong>：下肢深蹲/分腿蹲请保持足弓收紧、重心压全脚掌；若脚踝微紧，优先点「换平替」切到固定器械。</div>
      </div>
    ` : ''}

    ${isPT ? `
      <div class="card" style="margin-bottom:14px;display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px">
        <div>
          <div class="section-sub">上课日期</div>
          <input class="input" id="pt-date" type="date" value="${esc(draft.date)}">
        </div>
        <div>
          <div class="section-sub">第几节私教课</div>
          <input class="input" id="pt-no" type="number" min="1" max="36" value="${draft.lessonNo}">
        </div>
        <div>
          <div class="section-sub">目标肌群</div>
          <select class="select" id="pt-mg">
            ${['下肢', '上肢·拉', '上肢·推', '全身', '核心'].map(g => `<option ${draft.muscleGroup === g ? 'selected' : ''}>${g}</option>`).join('')}
          </select>
        </div>
        <div>
          <div class="section-sub">有氧（可选）</div>
          <input class="input" id="pt-cardio" placeholder="如：爬坡 30分钟" value="${esc(draft.cardio)}">
        </div>
      </div>
    ` : `
      <details class="flow-box" open>
        <summary><span>🔥 第一步：练前激活（${draft.warmupDone.filter(Boolean).length}/${activePlan.warmup.length}）</span><span class="section-sub">5–10 分钟</span></summary>
        <div class="flow-list">
          ${activePlan.warmup.map((w, i) => `
            <label class="check-row ${draft.warmupDone[i] ? 'done' : ''}">
              <input type="checkbox" data-warm="${i}" ${draft.warmupDone[i] ? 'checked' : ''}>
              <span>${esc(w)}</span>
            </label>
          `).join('')}
        </div>
      </details>
    `}

    <div class="section-head">
      <div>
        <div class="section-title">${isPT ? `私教第 ${draft.lessonNo} 节动作记录` : `第二步：主项训练（${activePlan.name}）`}</div>
        <div class="section-sub">勾完一组自动开始休息倒计时 · 器械记录铁片配重，双手哑铃记相加重量</div>
      </div>
      <button class="btn btn-secondary btn-sm" id="btn-add-train-ex" type="button">+ 添加动作</button>
    </div>

    <div id="train-ex-list">
      ${draft.exercises.map((item, exIdx) => {
        const meta = findExercise(item.name);
        const hist = store.getLastExerciseHistory(item.name)[0];
        const upgrade = store.shouldSuggestUpgrade(item.name);
        const lastStr = hist ? `${hist.date}：${hist.exercise.sets.map(s => `${s.w}×${s.r}`).slice(0, 4).join(' / ')}` : '暂无历史记录';
        const personalNote = store.state.exerciseNotes[item.name] || '';
        return `
          <article class="ex-card" data-exidx="${exIdx}">
            <div class="ex-card-top">
              <div>
                <div class="ex-title">${esc(item.name)}</div>
                <div class="ex-meta">
                  ${meta ? `<span class="tag">${esc(meta.target)}</span>` : ''}
                  <span class="tag blue">上次：${esc(lastStr)}</span>
                  ${upgrade ? `<span class="tag green">✨ 连续达标 · 可尝试升档</span>` : ''}
                </div>
              </div>
              <div class="ex-actions">
                <button class="btn btn-secondary btn-sm" data-demo="${esc(item.name)}" type="button">🎬 演示</button>
                <button class="btn btn-secondary btn-sm" data-swap="${exIdx}" type="button">🔄 平替</button>
              </div>
            </div>

            ${meta?.star ? `<div class="ex-cue"><strong>核心口令：</strong>${esc(meta.star)}${personalNote ? `<div style="margin-top:4px;color:var(--accent)">📌 我的笔记：${esc(personalNote)}</div>` : ''}</div>` : ''}
            ${meta?.ankle && store.state.settings.ankleProtection ? `<div class="ex-cue" style="background:var(--warn-soft);color:var(--warn)">${esc(meta.ankle)}</div>` : ''}

            <div class="sets-table">
              ${item.sets.map((st, sIdx) => `
                <div class="set-row ${st.done ? 'done' : ''}">
                  <div class="set-num">第${sIdx + 1}组</div>
                  <input class="set-input" data-setw="${exIdx}:${sIdx}" value="${esc(st.w)}" placeholder="配重/自重" aria-label="重量">
                  <input class="set-input" data-setr="${exIdx}:${sIdx}" value="${esc(st.r)}" placeholder="次数/秒" aria-label="次数">
                  <button class="set-check ${st.done ? 'checked' : ''}" data-setdone="${exIdx}:${sIdx}" type="button" aria-label="完成本组">✓</button>
                </div>
              `).join('')}
            </div>

            <div class="ex-foot">
              <div class="feel-group">
                <button class="feel-btn easy ${item.feeling === 'easy' ? 'active' : ''}" data-feel="${exIdx}:easy" type="button">轻松</button>
                <button class="feel-btn just ${item.feeling === 'just' ? 'active' : ''}" data-feel="${exIdx}:just" type="button">刚好</button>
                <button class="feel-btn hard ${item.feeling === 'hard' ? 'active' : ''}" data-feel="${exIdx}:hard" type="button">吃力</button>
              </div>
              <input class="note-inline" data-exnote="${exIdx}" value="${esc(item.note)}" placeholder="随手记一句体感或教练提醒…">
              <div class="pill-row">
                <button class="btn-ghost btn-sm" data-addset="${exIdx}" type="button">+ 加组</button>
                <button class="btn-ghost btn-sm" data-rmex="${exIdx}" type="button" style="color:var(--muted)">移除</button>
              </div>
            </div>
          </article>
        `;
      }).join('')}
    </div>

    ${!isPT ? `
      <details class="flow-box">
        <summary><span>🧘 第三步：练后拉伸（${draft.cooldownDone.filter(Boolean).length}/${activePlan.cooldown.length}）</span><span class="section-sub">5–8 分钟</span></summary>
        <div class="flow-list">
          ${activePlan.cooldown.map((c, i) => `
            <label class="check-row ${draft.cooldownDone[i] ? 'done' : ''}">
              <input type="checkbox" data-cool="${i}" ${draft.cooldownDone[i] ? 'checked' : ''}>
              <span>${esc(c)}</span>
            </label>
          `).join('')}
        </div>
      </details>
    ` : ''}

    <div class="card finish-bar">
      <div style="flex:1;min-width:200px">
        <div style="font-weight:600">准备收工？</div>
        <div class="section-sub">保存后自动记录到训练日历，并同步更新你的动作进步曲线。</div>
      </div>
      <button class="btn btn-primary" id="btn-finish-workout" type="button">✓ 完成并保存本次训练</button>
    </div>
  `;

  // Bind events
  root.querySelectorAll('[data-tmode]').forEach(btn => {
    btn.addEventListener('click', () => { ui.trainMode = btn.dataset.tmode; render(); });
  });
  root.querySelectorAll('[data-plan]').forEach(btn => {
    btn.addEventListener('click', () => {
      ui.activePlanId = btn.dataset.plan;
      ui.session = buildSessionFromPlan(ui.activePlanId);
      render();
    });
  });

  if (isPT) {
    root.querySelector('#pt-date').addEventListener('change', e => { draft.date = e.target.value; });
    root.querySelector('#pt-no').addEventListener('change', e => { draft.lessonNo = parseInt(e.target.value, 10) || 1; render(); });
    root.querySelector('#pt-mg').addEventListener('change', e => { draft.muscleGroup = e.target.value; });
    root.querySelector('#pt-cardio').addEventListener('input', e => { draft.cardio = e.target.value; });
  } else {
    root.querySelectorAll('[data-warm]').forEach(cb => {
      cb.addEventListener('change', () => { draft.warmupDone[+cb.dataset.warm] = cb.checked; render(); });
    });
    root.querySelectorAll('[data-cool]').forEach(cb => {
      cb.addEventListener('change', () => { draft.cooldownDone[+cb.dataset.cool] = cb.checked; render(); });
    });
  }

  root.querySelector('#btn-add-train-ex').addEventListener('click', () => {
    openAddExerciseModal((name) => {
      draft.exercises.push({
        name,
        rest: store.state.settings.defaultRestSec || 60,
        feeling: '',
        note: '',
        sets: [{ w: '自重', r: '12', done: false }, { w: '自重', r: '12', done: false }, { w: '自重', r: '12', done: false }]
      });
      render();
    });
  });

  root.querySelectorAll('[data-demo]').forEach(btn => {
    btn.addEventListener('click', () => openExerciseModal(btn.dataset.demo));
  });
  root.querySelectorAll('[data-swap]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = +btn.dataset.swap;
      openSubstituteModal(draft.exercises[idx].name, (newName) => {
        draft.exercises[idx].name = newName;
        render();
      });
    });
  });
  root.querySelectorAll('[data-setw]').forEach(inp => {
    inp.addEventListener('input', () => {
      const [ei, si] = inp.dataset.setw.split(':').map(Number);
      draft.exercises[ei].sets[si].w = inp.value;
    });
  });
  root.querySelectorAll('[data-setr]').forEach(inp => {
    inp.addEventListener('input', () => {
      const [ei, si] = inp.dataset.setr.split(':').map(Number);
      draft.exercises[ei].sets[si].r = inp.value;
    });
  });
  root.querySelectorAll('[data-setdone]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [ei, si] = btn.dataset.setdone.split(':').map(Number);
      const st = draft.exercises[ei].sets[si];
      st.done = !st.done;
      if (st.done) startRestTimer(draft.exercises[ei].rest || store.state.settings.defaultRestSec || 60);
      render();
    });
  });
  root.querySelectorAll('[data-feel]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [ei, f] = btn.dataset.feel.split(':');
      draft.exercises[+ei].feeling = draft.exercises[+ei].feeling === f ? '' : f;
      render();
    });
  });
  root.querySelectorAll('[data-exnote]').forEach(inp => {
    inp.addEventListener('input', () => { draft.exercises[+inp.dataset.exnote].note = inp.value; });
  });
  root.querySelectorAll('[data-addset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const ex = draft.exercises[+btn.dataset.addset];
      const last = ex.sets[ex.sets.length - 1] || { w: '自重', r: '12' };
      ex.sets.push({ w: last.w, r: last.r, done: false });
      render();
    });
  });
  root.querySelectorAll('[data-rmex]').forEach(btn => {
    btn.addEventListener('click', () => {
      draft.exercises.splice(+btn.dataset.rmex, 1);
      render();
    });
  });

  root.querySelector('#btn-finish-workout').addEventListener('click', () => {
    if (!draft.exercises.length) return showToast('请至少添加一个训练动作');
    // Save personal notes back to exerciseNotes
    draft.exercises.forEach(e => {
      if (e.note.trim()) store.state.exerciseNotes[e.name] = e.note.trim();
      if (isPT && store.state.mastery[e.name] === 'unlearned') {
        store.state.mastery[e.name] = 'learned';
      }
    });

    const newLog = {
      id: `${isPT ? 'pt' : 'self'}_${Date.now()}`,
      date: draft.date || todayISO(),
      type: isPT ? 'pt' : 'self',
      lessonNo: isPT ? draft.lessonNo : undefined,
      title: isPT ? `私教第${draft.lessonNo}节 · ${draft.muscleGroup}` : `自主训练 · ${draft.title}`,
      muscleGroup: isPT ? draft.muscleGroup : draft.title,
      cardio: draft.cardio || '',
      notes: draft.notes || '',
      exercises: draft.exercises.map(e => ({
        name: e.name,
        feeling: e.feeling,
        note: e.note,
        sets: e.sets.map(s => ({ w: s.w, r: s.r, done: true }))
      }))
    };

    store.state.logs.push(newLog);
    store.save(true);
    if (isPT) ui.ptDraft = buildPTDraft();
    else ui.session = buildSessionFromPlan(ui.activePlanId);

    const [y, m] = newLog.date.split('-').map(Number);
    ui.calYear = y;
    ui.calMonth = m - 1;
    ui.selectedDate = newLog.date;
    showToast('本次训练已保存并记入日历 ✓');
    render();
  });
}

// ---------- PAGE 2: 动作库（3 个独立窗口切换） ----------
function renderMovesPage(root) {
  const hideSkill = store.state.settings.hideSkillTree;
  const subTabs = [
    { id: 'bodymap', label: '人体发力图' },
    { id: 'wiki', label: '动作百科' },
    ...(!hideSkill ? [{ id: 'skill', label: '36节技能树' }] : [])
  ];

  let bodyHtml = '';
  if (ui.movesSub === 'bodymap') {
    const mg = SEED_DATA.muscleGroups.find(m => m.id === ui.selectedMuscle) || SEED_DATA.muscleGroups[0];
    const matched = SEED_DATA.exercises.filter(e => e.muscle === mg.id);
    bodyHtml = `
      <div class="bodymap-wrap">
        <div class="bodymap-svg-box">
          ${renderBodyMapSVG(ui.selectedMuscle)}
          <div class="section-sub">点击身体部位，筛选对应发力动作</div>
        </div>
        <div>
          <div class="pill-row" style="margin-bottom:12px">
            ${SEED_DATA.muscleGroups.map(m => `<button class="pill ${m.id === ui.selectedMuscle ? 'active' : ''}" data-mg="${m.id}" type="button">${esc(m.name)}</button>`).join('')}
          </div>
          <div class="pattern-banner" style="margin-top:0">
            <strong>${esc(mg.name)}（${esc(mg.sub)}）</strong>
            <span>${esc(mg.tip)}</span>
          </div>
          <div class="cards-grid">
            ${matched.map(renderMoveCard).join('')}
          </div>
        </div>
      </div>
    `;
  } else if (ui.movesSub === 'wiki') {
    const q = ui.movesSearch.trim().toLowerCase();
    const list = SEED_DATA.exercises.filter(e => {
      const m = store.state.mastery[e.name] || e.status;
      if (ui.movesStatusFilter !== 'all' && m !== ui.movesStatusFilter) return false;
      if (q && !e.name.toLowerCase().includes(q) && !e.target.toLowerCase().includes(q) && !e.cat.toLowerCase().includes(q)) return false;
      return true;
    });
    bodyHtml = `
      <div style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:14px">
        <input class="input" id="moves-search" type="search" value="${esc(ui.movesSearch)}" placeholder="搜索动作名或发力部位…" style="flex:1;min-width:200px">
        <div class="pill-row">
          ${[
            ['all', '全部'],
            ['learned', '私教带过'],
            ['mastered', '已熟练'],
            ['unlearned', '主流未学']
          ].map(([k, lbl]) => `<button class="pill ${ui.movesStatusFilter === k ? 'active' : ''}" data-mstatus="${k}" type="button">${lbl}</button>`).join('')}
        </div>
      </div>
      <div class="cards-grid">
        ${list.map(renderMoveCard).join('') || '<div class="section-sub">没有找到匹配的动作</div>'}
      </div>
    `;
  } else if (ui.movesSub === 'skill') {
    const coreExercises = SEED_DATA.exercises.filter(e => e.cat !== '拉伸');
    const learnedCount = coreExercises.filter(e => ['learned', 'mastered'].includes(store.state.mastery[e.name] || e.status)).length;
    const masteredCount = coreExercises.filter(e => (store.state.mastery[e.name] || e.status) === 'mastered').length;
    const ptCount = store.getCompletedPTCount();
    const groups = SEED_DATA.muscleGroups.filter(m => m.id !== 'mobility');

    bodyHtml = `
      <div class="card" style="margin-bottom:16px">
        <div class="section-head" style="margin:0 0 8px">
          <div>
            <div class="section-title">36 节私教毕业进度</div>
            <div class="section-sub">已上 ${ptCount} / 36 节 · 已点亮 ${learnedCount} 个动作 · 已熟练 ${masteredCount} 个</div>
          </div>
          <span class="tag blue">${Math.round((ptCount / 36) * 100)}%</span>
        </div>
        <div class="progress-bar"><i style="width:${Math.min(100, Math.round((ptCount / 36) * 100))}%"></i></div>
        <div class="section-sub" style="margin-top:8px">点击任意动作可查看详情或切换「私教带过 / 已熟练」。36 节课毕业后，可在右上角「⚙ 设置」中一键隐藏本窗口。</div>
      </div>
      ${groups.map(g => {
        const items = coreExercises.filter(e => e.muscle === g.id);
        if (!items.length) return '';
        return `
          <div class="card skill-group">
            <div class="section-title" style="font-size:14px">${esc(g.name)} <span class="section-sub">(${items.filter(e => ['learned', 'mastered'].includes(store.state.mastery[e.name] || e.status)).length}/${items.length})</span></div>
            <div class="skill-chips">
              ${items.map(e => {
                const st = store.state.mastery[e.name] || e.status;
                const ic = st === 'mastered' ? '★' : st === 'learned' ? '●' : '○';
                return `<button class="skill-chip ${st}" data-open-ex="${esc(e.name)}" type="button"><span>${ic}</span><span>${esc(e.name.split('（')[0])}</span></button>`;
              }).join('')}
            </div>
          </div>
        `;
      }).join('')}
    `;
  }

  root.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:16px">
      <div class="segmented">
        ${subTabs.map(t => `<button class="seg-btn ${ui.movesSub === t.id ? 'active' : ''}" data-msub="${t.id}" type="button">${t.label}</button>`).join('')}
      </div>
      <span class="section-sub">共 ${SEED_DATA.exercises.length} 个动作（含 28 个发力演示视频）</span>
    </div>
    ${bodyHtml}
  `;

  root.querySelectorAll('[data-msub]').forEach(btn => {
    btn.addEventListener('click', () => { ui.movesSub = btn.dataset.msub; render(); });
  });
  root.querySelectorAll('[data-muscle], [data-mg]').forEach(el => {
    el.addEventListener('click', () => {
      ui.selectedMuscle = el.dataset.muscle || el.dataset.mg;
      render();
    });
  });
  const sInput = root.querySelector('#moves-search');
  if (sInput) {
    sInput.addEventListener('input', () => { ui.movesSearch = sInput.value; render(); });
  }
  root.querySelectorAll('[data-mstatus]').forEach(btn => {
    btn.addEventListener('click', () => { ui.movesStatusFilter = btn.dataset.mstatus; render(); });
  });
  root.querySelectorAll('[data-open-ex]').forEach(el => {
    el.addEventListener('click', () => openExerciseModal(el.dataset.openEx));
  });
}

function renderMoveCard(e) {
  const st = store.state.mastery[e.name] || e.status;
  const stTag = st === 'mastered' ? '<span class="tag green">已熟练</span>'
    : st === 'learned' ? '<span class="tag blue">私教带过</span>'
    : '<span class="tag">主流扩展</span>';
  return `
    <article class="move-card" data-open-ex="${esc(e.name)}">
      <div class="move-card-head">
        <div class="move-card-title">${esc(e.name)}</div>
        ${stTag}
      </div>
      <div class="pill-row">
        <span class="tag">${esc(e.target || e.cat)}</span>
        ${e.video ? '<span class="tag blue">🎬 视频</span>' : ''}
      </div>
      <div class="move-card-star">${esc(e.star || (e.keyPoints && e.keyPoints[0]) || '')}</div>
    </article>
  `;
}

// ---------- PAGE 3: 器械逻辑 ----------
function renderGearPage(root) {
  const pat = SEED_DATA.movementPatterns.find(p => p.id === ui.gearPattern) || SEED_DATA.movementPatterns[0];
  const q = ui.gearSearch.trim().toLowerCase();
  const list = SEED_DATA.equipments.filter(eq => {
    if (q) return eq.name.toLowerCase().includes(q) || eq.target.toLowerCase().includes(q);
    return eq.pattern === pat.id || (eq.universal && pat.id !== 'core');
  });

  root.innerHTML = `
    <details class="flow-box" open>
      <summary><span>🧭 换健身房通用 4 条调机法则（学会底层逻辑，换 10 家店不慌）</span><span class="section-sub">▾</span></summary>
      <div class="rules-grid">
        <div class="rule-item"><strong>1. 找旋转轴心</strong><span>几乎所有固定器械侧面都有一个彩色圆点（轴心），调座椅让你的关节（膝/肘/肩）对准它。</span></div>
        <div class="rule-item"><strong>2. 看轨迹判功能</strong><span>别记机器名字！往前推=练胸，往下拉=背宽，往后拉=背厚，伸髋=练臀。同轨迹机器皆可平替。</span></div>
        <div class="rule-item"><strong>3. 辨认配重单位</strong><span>插销铁片先看清标的是 kg 还是 lbs（1kg≈2.2lbs）；挂片器械记得两侧对称加片并卡紧卡扣。</span></div>
        <div class="rule-item"><strong>4. 新机先轻试 1 组</strong><span>不同品牌滑轮杠杆比例不同，同样的“8”，换店可能重一倍——第一组永远用轻重量找轨。</span></div>
      </div>
    </details>

    <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:14px 0">
      <div class="pill-row" style="flex:1">
        ${SEED_DATA.movementPatterns.map(p => `
          <button class="pill ${!q && p.id === ui.gearPattern ? 'active' : ''}" data-gpat="${p.id}" type="button">${p.icon} ${esc(p.name.split('（')[0])}</button>
        `).join('')}
      </div>
      <input class="input" id="gear-search" type="search" value="${esc(ui.gearSearch)}" placeholder="搜器械名…" style="width:180px">
    </div>

    ${!q ? `
      <div class="pattern-banner">
        <strong>${pat.icon} ${esc(pat.name)} · 底层逻辑</strong>
        <div>${esc(pat.logic)}</div>
        <div style="margin-top:6px;font-size:12.5px;opacity:0.9"><strong>主要发力：</strong>${esc(pat.primary)}</div>
      </div>
    ` : ''}

    <div class="cards-grid">
      ${list.map(eq => `
        <article class="card" style="display:flex;flex-direction:column;gap:8px">
          <div class="move-card-head">
            <div class="move-card-title">${esc(eq.name)}</div>
            <div class="pill-row">
              ${eq.used ? '<span class="tag green">已练过</span>' : '<span class="tag">待解锁</span>'}
              ${eq.universal ? '<span class="tag blue">多部位万能</span>' : ''}
            </div>
          </div>
          <div class="section-sub">${esc(eq.target)}</div>
          ${eq.star ? `<div class="ex-cue" style="margin:0">⭐ ${esc(eq.star)}</div>` : ''}
          <div class="pill-row">
            ${eq.video ? `<button class="btn btn-secondary btn-sm" data-gear-vid="${esc(eq.id)}" type="button">🎬 站内演示</button>` : ''}
            ${(eq.links || []).map(l => `<a class="btn btn-secondary btn-sm" href="${esc(l.url)}" target="_blank" rel="noopener" style="text-decoration:none">📺 ${esc(l.title.replace(/^B站搜索：|^B站：/, ''))} ↗</a>`).join('')}
          </div>
          <details class="flow-box" style="margin:0;padding:8px 10px">
            <summary style="font-size:13px"><span>怎么调 & 使用步骤</span><span class="section-sub">▾</span></summary>
            <div class="kv-list" style="margin-top:8px">
              ${(eq.ps || []).map(p => `<div class="kv-item">${esc(p)}</div>`).join('')}
              ${(eq.parts || []).length ? `<div class="kv-item"><strong>部件速认：</strong>${eq.parts.map(esc).join('；')}</div>` : ''}
              ${eq.tip ? `<div class="kv-item">💡 ${esc(eq.tip)}</div>` : ''}
            </div>
          </details>
        </article>
      `).join('')}
    </div>
  `;

  root.querySelectorAll('[data-gpat]').forEach(btn => {
    btn.addEventListener('click', () => { ui.gearPattern = btn.dataset.gpat; ui.gearSearch = ''; render(); });
  });
  root.querySelector('#gear-search').addEventListener('input', (e) => { ui.gearSearch = e.target.value; render(); });
  root.querySelectorAll('[data-gear-vid]').forEach(btn => {
    btn.addEventListener('click', () => {
      const eq = SEED_DATA.equipments.find(item => item.id === btn.dataset.gearVid);
      if (!eq) return;
      openModal(`${eq.name} · 演示与调试`, `
        ${eq.video ? `<video class="video-player" src="${esc(eq.video)}" autoplay loop muted playsinline controls></video>` : ''}
        ${eq.star ? `<div class="ex-cue" style="margin:0">⭐ ${esc(eq.star)}</div>` : ''}
        <div class="kv-list">
          ${(eq.ps || []).map(p => `<div class="kv-item">${esc(p)}</div>`).join('')}
          ${(eq.parts || []).length ? `<div class="kv-item"><strong>部件速认：</strong>${eq.parts.map(esc).join('；')}</div>` : ''}
        </div>
        ${(eq.links || []).length ? `<div class="pill-row">${eq.links.map(l => `<a class="btn btn-primary btn-sm" href="${esc(l.url)}" target="_blank" rel="noopener" style="text-decoration:none">📺 ${esc(l.title)} ↗</a>`).join('')}</div>` : ''}
      `);
    });
  });
}

// ---------- PAGE 4: 日历与进步 ----------
function renderLogPage(root) {
  const logs = store.state.logs;
  const ptCount = store.getCompletedPTCount();
  const learnedCount = SEED_DATA.exercises.filter(e => e.cat !== '拉伸' && ['learned', 'mastered'].includes(store.state.mastery[e.name] || e.status)).length;

  let subHtml = '';
  if (ui.logSub === 'calendar') {
    const first = new Date(ui.calYear, ui.calMonth, 1);
    const startDow = first.getDay(); // 0=Sun
    const daysInMonth = new Date(ui.calYear, ui.calMonth + 1, 0).getDate();
    const byDate = {};
    logs.forEach(l => { (byDate[l.date] ||= []).push(l); });

    const cells = [];
    for (let i = 0; i < startDow; i++) cells.push('<div class="cal-cell empty"></div>');
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${ui.calYear}-${String(ui.calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayLogs = byDate[iso] || [];
      const cls = dayLogs.some(l => l.type === 'pt') ? 'has-pt' : dayLogs.length ? 'has-self' : '';
      cells.push(`
        <button class="cal-cell ${cls} ${ui.selectedDate === iso ? 'selected' : ''}" data-cdate="${iso}" type="button">
          <span>${d}</span>
          ${dayLogs.length ? '<span class="cal-dot"></span>' : ''}
        </button>
      `);
    }

    const selLogs = byDate[ui.selectedDate] || [];

    subHtml = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:14px;align-items:start">
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <button class="btn btn-secondary btn-sm" id="cal-prev" type="button">‹ 上月</button>
            <strong>${ui.calYear} 年 ${ui.calMonth + 1} 月</strong>
            <button class="btn btn-secondary btn-sm" id="cal-next" type="button">下月 ›</button>
          </div>
          <div class="cal-grid">
            ${['日', '一', '二', '三', '四', '五', '六'].map(w => `<div class="cal-dow">${w}</div>`).join('')}
            ${cells.join('')}
          </div>
          <div class="pill-row" style="margin-top:12px;font-size:12px;color:var(--muted)">
            <span class="tag blue">● 私教课</span>
            <span class="tag green">● 自主训练</span>
          </div>
        </div>

        <div class="card">
          <div class="section-title" style="margin-bottom:8px">${esc(ui.selectedDate)} 训练详情</div>
          ${selLogs.length ? selLogs.map(l => `
            <div style="margin-bottom:12px">
              <div class="pill-row" style="margin-bottom:6px">
                <span class="tag ${l.type === 'pt' ? 'blue' : 'green'}">${esc(l.title)}</span>
                ${l.time ? `<span class="tag">${esc(l.time)}</span>` : ''}
                ${l.cardio ? `<span class="tag amber">🏃 ${esc(l.cardio)}</span>` : ''}
              </div>
              ${l.notes ? `<div class="section-sub" style="margin-bottom:8px">${esc(l.notes)}</div>` : ''}
              <div class="kv-list">
                ${(l.exercises || []).map(ex => `
                  <div class="kv-item">
                    <strong>${esc(ex.name)}</strong>
                    <div class="section-sub">${ex.sets.map(s => `${esc(s.w)}×${esc(s.r)}`).join(' · ')}</div>
                  </div>
                `).join('')}
              </div>
            </div>
          `).join('') : '<div class="section-sub">这一天没有训练记录。可点击有颜色标记的日期回看历史私教课。</div>'}
        </div>
      </div>

      <div class="card" style="margin-top:14px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px">
        <div>
          <div class="section-title">🔔 导出系统日历提醒（.ics）</div>
          <div class="section-sub">一键导入 iPad / 安卓 / 电脑自带日历，按你的周计划（周二/四/六/日）提前 30 分钟原生锁屏提醒。</div>
        </div>
        <div class="pill-row">
          <input class="input" id="ics-time" type="time" value="19:00" style="width:110px">
          <button class="btn btn-primary btn-sm" id="btn-export-ics" type="button">导出日历提醒</button>
        </div>
      </div>
    `;
  } else if (ui.logSub === 'progress') {
    const trackedNames = Array.from(new Set(logs.flatMap(l => (l.exercises || []).map(e => e.name.replace(/（预估）$/, '')))));
    if (!trackedNames.includes(ui.chartExercise) && trackedNames.length) ui.chartExercise = trackedNames[0];

    const points = [];
    [...logs].sort((a, b) => a.date.localeCompare(b.date)).forEach(l => {
      const ex = (l.exercises || []).find(e => e.name.replace(/（预估）$/, '') === ui.chartExercise);
      if (!ex) return;
      const nums = ex.sets.map(s => parseFloat(s.w)).filter(n => !Number.isNaN(n));
      const maxW = nums.length ? Math.max(...nums) : null;
      const reps = ex.sets.map(s => parseInt(s.r, 10)).filter(n => !Number.isNaN(n));
      const avgR = reps.length ? Math.round(reps.reduce((a, b) => a + b, 0) / reps.length) : 0;
      points.push({ date: l.date.slice(5), val: maxW !== null ? maxW : avgR, unit: maxW !== null ? '配重' : '次数' });
    });

    const chartSvg = renderSimpleLineChart(points);
    const ms = [...store.state.measurements].sort((a, b) => b.date.localeCompare(a.date));

    subHtml = `
      <div class="card" style="margin-bottom:14px">
        <div class="section-head" style="margin:0 0 10px">
          <div class="section-title">📈 动作力量 / 次数进步曲线</div>
          <select class="select" id="chart-ex-sel" style="width:auto;min-width:180px">
            ${trackedNames.map(n => `<option value="${esc(n)}" ${n === ui.chartExercise ? 'selected' : ''}>${esc(n)}</option>`).join('')}
          </select>
        </div>
        <div class="chart-box">${chartSvg}</div>
      </div>

      <div class="card">
        <div class="section-title" style="margin-bottom:4px">📏 梨形身材围度轻追踪（建议每 2 周记一次）</div>
        <div class="section-sub" style="margin-bottom:10px">小基数塑形看腰围/臀围/大腿围最直观，不必为每日体重小波动焦虑。</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin-bottom:10px">
          <input class="input" id="m-weight" type="number" step="0.1" placeholder="体重(kg)">
          <input class="input" id="m-waist" type="number" step="0.5" placeholder="腰围(cm)">
          <input class="input" id="m-hip" type="number" step="0.5" placeholder="臀围(cm)">
          <input class="input" id="m-thigh" type="number" step="0.5" placeholder="大腿围(cm)">
          <button class="btn btn-primary btn-sm" id="btn-add-measure" type="button">+ 记录今日</button>
        </div>
        <div class="kv-list">
          ${ms.map(m => `
            <div class="kv-item" style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px">
              <strong>${esc(m.date)}</strong>
              <span>体重 ${m.weightKg || '-'}kg · 腰 ${m.waistCm || '-'}cm · 臀 ${m.hipCm || '-'}cm · 腿 ${m.thighCm || '-'}cm</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  } else {
    const plan = store.state.plans.find(p => p.id === ui.editingPlanId) || store.state.plans[0];
    subHtml = `
      <details class="flow-box">
        <summary><span>📐 新手自主排课小口诀（36 节课后自己排计划用）</span><span class="section-sub">▾</span></summary>
        <div class="kv-list" style="margin-top:8px">
          <div class="kv-item"><strong>1. 先大后小：</strong>先练复合大动作（深蹲/臀桥/下拉/卧推），再练孤立小动作（侧平举/弯举/臂屈伸），最后核心。</div>
          <div class="kv-item"><strong>2. 每次 4–6 个动作即可：</strong>每个动作 3–4 组 × 12–15 次，总时长控制在 50–60 分钟，不贪多。</div>
          <div class="kv-item"><strong>3. 梨形身材黄金比例：</strong>下肢重臀大肌与臀中肌（髋外展/臀桥/硬拉），上肢适度练背与肩中后束，视觉上头肩比更舒展、显腰细。</div>
        </div>
      </details>

      <div class="pill-row" style="margin-bottom:12px">
        ${store.state.plans.map(p => `<button class="pill ${p.id === plan.id ? 'active' : ''}" data-eplan="${p.id}" type="button">${esc(p.weekday)} · ${esc(p.name.split('（')[0])}</button>`).join('')}
      </div>

      <div class="card">
        <div class="section-head" style="margin:0 0 10px">
          <div>
            <div class="section-title">${esc(plan.name)}</div>
            <div class="section-sub">修改后会自动同步到「今日训练」页</div>
          </div>
          <button class="btn btn-secondary btn-sm" id="btn-plan-add-ex" type="button">+ 添加动作</button>
        </div>
        <div class="kv-list">
          ${plan.items.map((it, idx) => `
            <div class="kv-item" style="display:grid;grid-template-columns:1fr 70px 70px 64px 36px;gap:6px;align-items:center">
              <strong style="font-size:13.5px">${esc(it.name)}</strong>
              <input class="set-input" data-pw="${idx}" value="${esc(it.w)}" title="目标配重">
              <input class="set-input" data-pr="${idx}" value="${esc(it.r)}" title="目标次数">
              <input class="set-input" data-ps="${idx}" type="number" min="1" max="8" value="${it.sets}" title="组数">
              <button class="btn-ghost btn-sm" data-prm="${idx}" type="button">✕</button>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  root.innerHTML = `
    <div class="stats-row">
      <div class="stat-box"><div class="stat-val">${ptCount} / 36</div><div class="stat-lbl">私教课进度</div></div>
      <div class="stat-box"><div class="stat-val">${logs.length} 次</div><div class="stat-lbl">累计训练打卡</div></div>
      <div class="stat-box"><div class="stat-val">${learnedCount} 个</div><div class="stat-lbl">已点亮动作技能</div></div>
    </div>

    <div style="margin-bottom:14px">
      <div class="segmented">
        <button class="seg-btn ${ui.logSub === 'calendar' ? 'active' : ''}" data-lsub="calendar" type="button">训练日历与提醒</button>
        <button class="seg-btn ${ui.logSub === 'progress' ? 'active' : ''}" data-lsub="progress" type="button">力量与围度进步</button>
        <button class="seg-btn ${ui.logSub === 'plans' ? 'active' : ''}" data-lsub="plans" type="button">自主排课计划</button>
      </div>
    </div>
    ${subHtml}
  `;

  root.querySelectorAll('[data-lsub]').forEach(btn => {
    btn.addEventListener('click', () => { ui.logSub = btn.dataset.lsub; render(); });
  });

  if (ui.logSub === 'calendar') {
    root.querySelector('#cal-prev').addEventListener('click', () => {
      ui.calMonth -= 1;
      if (ui.calMonth < 0) { ui.calMonth = 11; ui.calYear -= 1; }
      render();
    });
    root.querySelector('#cal-next').addEventListener('click', () => {
      ui.calMonth += 1;
      if (ui.calMonth > 11) { ui.calMonth = 0; ui.calYear += 1; }
      render();
    });
    root.querySelectorAll('[data-cdate]').forEach(btn => {
      btn.addEventListener('click', () => { ui.selectedDate = btn.dataset.cdate; render(); });
    });
    root.querySelector('#btn-export-ics').addEventListener('click', () => {
      const timeStr = root.querySelector('#ics-time').value || '19:00';
      downloadWorkoutICS({ plans: store.state.plans, timeStr });
      showToast('已生成 .ics 日历文件，点击即可导入系统日历');
    });
  } else if (ui.logSub === 'progress') {
    root.querySelector('#chart-ex-sel').addEventListener('change', (e) => {
      ui.chartExercise = e.target.value;
      render();
    });
    root.querySelector('#btn-add-measure').addEventListener('click', () => {
      const w = root.querySelector('#m-weight').value;
      const wa = root.querySelector('#m-waist').value;
      const hi = root.querySelector('#m-hip').value;
      const th = root.querySelector('#m-thigh').value;
      if (!w && !wa && !hi && !th) return showToast('请至少填写一项数据');
      store.state.measurements.push({ date: todayISO(), weightKg: w, waistCm: wa, hipCm: hi, thighCm: th });
      store.save(true);
      showToast('围度记录已保存 ✓');
      render();
    });
  } else {
    const plan = store.state.plans.find(p => p.id === ui.editingPlanId) || store.state.plans[0];
    root.querySelectorAll('[data-eplan]').forEach(btn => {
      btn.addEventListener('click', () => { ui.editingPlanId = btn.dataset.eplan; render(); });
    });
    root.querySelector('#btn-plan-add-ex').addEventListener('click', () => {
      openAddExerciseModal((name) => {
        plan.items.push({ name, sets: 4, w: '自重', r: '12', rest: 60 });
        store.save(true);
        ui.session = null;
        render();
      });
    });
    root.querySelectorAll('[data-pw]').forEach(i => i.addEventListener('change', () => { plan.items[+i.dataset.pw].w = i.value; store.save(true); ui.session = null; }));
    root.querySelectorAll('[data-pr]').forEach(i => i.addEventListener('change', () => { plan.items[+i.dataset.pr].r = i.value; store.save(true); ui.session = null; }));
    root.querySelectorAll('[data-ps]').forEach(i => i.addEventListener('change', () => { plan.items[+i.dataset.ps].sets = Math.max(1, parseInt(i.value, 10) || 3); store.save(true); ui.session = null; }));
    root.querySelectorAll('[data-prm]').forEach(b => b.addEventListener('click', () => { plan.items.splice(+b.dataset.prm, 1); store.save(true); ui.session = null; render(); }));
  }
}

function renderSimpleLineChart(points) {
  if (!points.length) return '<div class="section-sub" style="padding:24px 0;text-align:center">暂无数值记录</div>';
  const W = 520, H = 180, padL = 36, padR = 20, padT = 20, padB = 28;
  const vals = points.map(p => p.val);
  const minV = Math.min(...vals, 0);
  const maxV = Math.max(...vals, 1);
  const range = maxV - minV || 1;
  const coords = points.map((p, i) => {
    const x = points.length === 1 ? W / 2 : padL + (i / (points.length - 1)) * (W - padL - padR);
    const y = padT + (1 - (p.val - minV) / range) * (H - padT - padB);
    return { ...p, x, y };
  });
  const pathD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  return `
    <svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--border)" />
      ${coords.length > 1 ? `<path d="${pathD}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
      ${coords.map(c => `
        <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4.5" fill="var(--accent)" stroke="var(--surface)" stroke-width="2"/>
        <text x="${c.x.toFixed(1)}" y="${(c.y - 10).toFixed(1)}" text-anchor="middle" font-size="11" fill="var(--text)" font-weight="600">${c.val}</text>
        <text x="${c.x.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="var(--muted)">${esc(c.date)}</text>
      `).join('')}
    </svg>
  `;
}

// ---------- Main Render ----------
function render() {
  renderChrome();
  const root = document.getElementById('app-content');
  if (ui.tab === 'train') renderTrainPage(root);
  else if (ui.tab === 'moves') renderMovesPage(root);
  else if (ui.tab === 'gear') renderGearPage(root);
  else renderLogPage(root);
}

// ---------- Bootstrap ----------
document.querySelectorAll('.nav-item, .bnav-item').forEach(btn => {
  btn.addEventListener('click', () => {
    ui.tab = btn.dataset.tab;
    window.scrollTo({ top: 0, behavior: 'instant' });
    render();
  });
});

document.getElementById('btn-ankle-toggle').addEventListener('click', () => {
  store.state.settings.ankleProtection = !store.state.settings.ankleProtection;
  store.save(true);
  showToast(store.state.settings.ankleProtection ? '已开启脚踝保护提示' : '已关闭脚踝保护提示');
  render();
});

document.getElementById('btn-theme-toggle').addEventListener('click', () => {
  const cur = document.documentElement.getAttribute('data-theme');
  store.state.settings.theme = cur === 'dark' ? 'light' : 'dark';
  store.save(false);
  applyTheme();
});

document.getElementById('btn-open-settings').addEventListener('click', openSettingsModal);
document.getElementById('btn-open-settings-side').addEventListener('click', openSettingsModal);
document.getElementById('modal-close').addEventListener('click', closeModal);
document.getElementById('modal-backdrop').addEventListener('click', (e) => {
  if (e.target.id === 'modal-backdrop') closeModal();
});
document.getElementById('rest-plus').addEventListener('click', () => {
  ui.restRemaining += 15;
  updateRestPill();
});
document.getElementById('rest-skip').addEventListener('click', () => {
  clearInterval(ui.restInterval);
  document.getElementById('rest-pill').classList.add('hidden');
});

store.subscribe(() => renderChrome());

// Register PWA Service Worker
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// Auto pull cloud if configured
if (store.isCloudConfigured()) {
  store.pullCloud().then(() => render()).catch(() => {});
}

render();
