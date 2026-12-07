/* Affiliate Skill Dashboard — Frontend App (Vanilla JS, Zero CDN, SSE Live Console) */
(() => {
  'use strict';

  const STATE_LABELS = {
    published: 'Đã đăng',
    scheduled: 'Đã lên lịch',
    draft: 'Chờ đăng nháp',
    publishing: 'Đang đăng',
    proposed: 'Đề xuất video',
    empty: 'Slot trống',
    past_empty: 'Đã qua',
    failed: 'Lỗi / 1 phần',
    cancelled: 'Đã hủy',
  };

  const SKILL_PRESETS = {
    'them-link': [
      {label: 'Lấy thông tin link mới', args: 'fetch các link mới và viết research.md'},
    ],
    'dang-video': [
      {label: 'Lên lịch tự động', args: 'lên lịch tự động vào các slot trống'},
      {label: 'Đồng bộ Zernio (status)', args: 'cập nhật trạng thái bài đăng từ Zernio (status)'},
      {label: 'Xem kế hoạch (plan)', args: 'xem lịch đăng hiện tại (plan)'},
      {label: 'Dời lịch theo cấu hình', args: 'reschedule theo cấu hình channels.config.mjs hiện tại'},
    ],
    'lam-video-aff': [
      {label: 'Làm 1 video Muse 20s', args: '<slug> provider muse 20s'},
      {label: 'Làm 1 video Bé Heo', args: '<slug> nhân vật be-heo provider muse 20s'},
      {label: 'Làm 1 video Vũ Kay', args: '<slug> nhân vật vukay provider muse 20s'},
    ],
    'lam-nhieu-video-aff': [
      {label: 'Làm 3 video (tự chọn SP)', args: 'làm 3 video cho các sản phẩm đạt chuẩn chưa có video'},
      {label: 'Làm 5 video Muse 20s', args: 'làm 5 video provider muse 20s xoay vòng nhân vật'},
    ],
    'tai-khoan-flow': [
      {label: 'Kiểm tra tài khoản & credit', args: 'kiểm tra danh sách tài khoản Flow và số credit còn lại'},
      {label: 'Quét credit mới nhất', args: 'quét lại credit thật từ Google Flow'},
    ],
    dashboard: [
      {label: 'Xem hướng dẫn Dashboard', args: 'hướng dẫn khởi chạy và cấu hình dashboard'},
    ],
  };

  const app = {
    state: null,
    activeTab: 'overview',
    scheduleDays: 7,
    scheduleDragMode: 'fast',
    dragPayload: null,
    dragJustEndedAt: 0,
    scheduleBusy: false,
    cartHelperCollapsed: true,
    overviewCartShowAll: false,
    selectedChannelId: null,
    productFilter: 'all',
    productSearch: '',
    globalSearch: '',
    globalSearchOpen: false,
    globalSearchActiveIdx: -1,
    videoFilter: 'all',
    videoSearch: '',
    skillSearch: '',
    selectedSkillName: null,
    selectedSkillOriginal: '',
    skillDirty: false,
    consoleExpanded: false,
    activeJobId: null,
    activeEventSource: null,
    activeJobLogs: [],
    activeJobMeta: null,
    consoleAutoScroll: true,
    timerInterval: null,
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  // ---------------------------------------------------------------------------
  // Utilities
  // ---------------------------------------------------------------------------

  const ICONS = {
    box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
    film: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18M17 3v18M3 7.5h4M3 12h18M3 16.5h4M17 7.5h4M17 16.5h4"/></svg>',
    cart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>',
  };

  function channelInitials(name) {
    const words = String(name || 'AS').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return 'AS';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeSearchText(str) {
    return String(str ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  function matchesSearch(fields, query) {
    const q = normalizeSearchText(query);
    if (!q) return true;
    const tokens = q.split(' ').filter(Boolean);
    const hay = normalizeSearchText(Array.isArray(fields) ? fields.join(' ') : fields);
    return tokens.every((t) => hay.includes(t));
  }

  function highlightMatch(text, query) {
    const raw = String(text ?? '').normalize('NFC');
    const q = normalizeSearchText(query);
    if (!q || !raw) return esc(raw);
    const tokens = [...new Set(q.split(' ').filter(Boolean))].sort((a, b) => b.length - a.length);
    const chars = Array.from(raw);
    let norm = '';
    const idxMap = [];
    for (let i = 0; i < chars.length; i++) {
      const piece = chars[i]
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[đĐ]/g, 'd')
        .toLowerCase();
      for (let k = 0; k < piece.length; k++) {
        norm += piece[k];
        idxMap.push(i);
      }
    }
    const marks = new Uint8Array(chars.length);
    for (const tok of tokens) {
      let from = 0;
      while (from < norm.length) {
        const pos = norm.indexOf(tok, from);
        if (pos === -1) break;
        const end = pos + tok.length;
        for (let j = pos; j < end; j++) {
          marks[idxMap[j]] = 1;
        }
        from = end;
      }
    }
    let out = '';
    let open = false;
    for (let i = 0; i < chars.length; i++) {
      if (marks[i] && !open) { out += '<mark class="search-hl">'; open = true; }
      else if (!marks[i] && open) { out += '</mark>'; open = false; }
      out += esc(chars[i]);
    }
    if (open) out += '</mark>';
    return out;
  }

  function formatHookText(text) {
    return esc(text).replace(/\*([^*]+)\*/g, '<em>$1</em>');
  }

  function formatNumber(n) {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    return Number(n).toLocaleString('vi-VN');
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
    try {
      return new Intl.DateTimeFormat('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  }

  function formatDuration(startedAt, endedAt) {
    if (!startedAt) return '';
    const start = Date.parse(startedAt);
    const end = endedAt ? Date.parse(endedAt) : Date.now();
    if (!Number.isFinite(start) || !Number.isFinite(end)) return '';
    const sec = Math.max(0, Math.floor((end - start) / 1000));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
  }

  function toast(message, type = 'info') {
    const container = $('#toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.2s';
      setTimeout(() => el.remove(), 220);
    }, 3200);
  }

  async function copyText(text, label = 'Nội dung') {
    const clean = String(text ?? '');
    if (!clean) {
      toast(`Không có ${label.toLowerCase()} để copy`, 'err');
      return;
    }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(clean);
      } else {
        const ta = document.createElement('textarea');
        ta.value = clean;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      toast(`Đã copy ${label}`, 'ok');
    } catch {
      toast('Không thể copy vào clipboard', 'err');
    }
  }

  async function api(url, options = {}) {
    const res = await fetch(url, {
      headers: {'Content-Type': 'application/json', ...(options.headers ?? {})},
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Lỗi HTTP ${res.status}`);
    }
    return data;
  }

  function renderSimpleMarkdown(md) {
    const lines = String(md ?? '').replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let inList = false;
    const inline = (s) => esc(s)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>');

    for (const line of lines) {
      const t = line.trim();
      if (!t) {
        if (inList) { out.push('</ul>'); inList = false; }
        continue;
      }
      if (/^###\s+/.test(t)) {
        if (inList) { out.push('</ul>'); inList = false; }
        out.push(`<h3>${inline(t.replace(/^###\s+/, ''))}</h3>`);
      } else if (/^##\s+/.test(t)) {
        if (inList) { out.push('</ul>'); inList = false; }
        out.push(`<h2>${inline(t.replace(/^##\s+/, ''))}</h2>`);
      } else if (/^#\s+/.test(t)) {
        if (inList) { out.push('</ul>'); inList = false; }
        out.push(`<h1>${inline(t.replace(/^#\s+/, ''))}</h1>`);
      } else if (/^[-*]\s+/.test(t)) {
        if (!inList) { out.push('<ul>'); inList = true; }
        out.push(`<li>${inline(t.replace(/^[-*]\s+/, ''))}</li>`);
      } else {
        if (inList) { out.push('</ul>'); inList = false; }
        out.push(`<p>${inline(t)}</p>`);
      }
    }
    if (inList) out.push('</ul>');
    return out.join('\n') || '<p class="muted">File trống.</p>';
  }

  function activeChannelGrid() {
    const grids = app.state?.scheduleGrid?.channels ?? [];
    if (!grids.length) return null;
    return grids.find((g) => g.channel.id === app.selectedChannelId) ?? grids[0];
  }

  // ---------------------------------------------------------------------------
  // Skill Execution (ALL UI actions route through POST /api/skills/:name/run)
  // ---------------------------------------------------------------------------

  async function runSkill(skillName, args = '') {
    try {
      const res = await api(`/api/skills/${encodeURIComponent(skillName)}/run`, {
        method: 'POST',
        body: JSON.stringify({args}),
      });
      toast(`Đang chạy skill /${skillName}`, 'ok');
      openConsole(true);
      await refreshState({keepSkillEditor: true});
      connectJobStream(res.job.id);
      return res.job;
    } catch (err) {
      toast(`Lỗi chạy /${skillName}: ${err.message}`, 'err');
      throw err;
    }
  }

  // ---------------------------------------------------------------------------
  // Live Console Drawer & SSE Stream
  // ---------------------------------------------------------------------------

  function openConsole(expand = true) {
    app.consoleExpanded = expand;
    const drawer = $('#console-drawer');
    drawer.classList.toggle('collapsed', !expand);
    $('#console-toggle-btn').textContent = expand ? 'Thu gọn' : 'Mở rộng';
  }

  function renderConsoleJobsStrip() {
    const jobs = app.state?.jobs ?? [];
    const strip = $('#console-jobs-strip');
    if (!jobs.length) {
      strip.innerHTML = '<span class="muted-xs">Chưa có lịch sử phiên chạy</span>';
      return;
    }
    strip.innerHTML = jobs.slice(0, 12).map((j) => {
      const dotCls = j.status === 'running' ? 'dot-scheduled' : j.status === 'done' ? 'dot-published' : j.status === 'stopped' ? 'dot-draft' : 'dot-failed';
      const active = j.id === app.activeJobId ? 'active' : '';
      return `<button type="button" class="console-job-tab ${active}" data-job-id="${esc(j.id)}" title="${esc(j.displayCommand)}"><span class="dot-indicator ${dotCls}"></span>/${esc(j.skill)}</button>`;
    }).join('');
  }

  function updateConsoleHeader(job) {
    const dot = $('#console-status-dot');
    const cmdEl = $('#console-current-cmd');
    const stopBtn = $('#console-stop-btn');
    const timerEl = $('#console-timer');

    if (!job) {
      dot.className = 'console-dot';
      cmdEl.textContent = 'Sẵn sàng';
      stopBtn.classList.add('hidden');
      timerEl.textContent = '';
      return;
    }

    dot.className = `console-dot ${job.status}`;
    cmdEl.textContent = `/${job.skill}${job.args ? ` ${job.args}` : ''}`;
    cmdEl.title = job.displayCommand || cmdEl.textContent;
    stopBtn.classList.toggle('hidden', job.status !== 'running');
    timerEl.textContent = formatDuration(job.startedAt, job.endedAt);
  }

  function appendLogDom(log) {
    const out = $('#console-output');
    const div = document.createElement('div');
    div.className = `log-line log-${log.kind || log.stream || 'text'}`;
    div.textContent = log.text;
    out.appendChild(div);
    if (app.consoleAutoScroll) {
      out.scrollTop = out.scrollHeight;
    }
  }

  function renderAllConsoleLogs(logs) {
    const out = $('#console-output');
    out.innerHTML = '';
    if (!logs || !logs.length) {
      out.innerHTML = '<div class="log-line log-system">Đang chờ dữ liệu từ tiến trình skill…</div>';
      return;
    }
    const frag = document.createDocumentFragment();
    for (const log of logs) {
      const div = document.createElement('div');
      div.className = `log-line log-${log.kind || log.stream || 'text'}`;
      div.textContent = log.text;
      frag.appendChild(div);
    }
    out.appendChild(frag);
    out.scrollTop = out.scrollHeight;
  }

  function disconnectJobStream() {
    if (app.activeEventSource) {
      app.activeEventSource.close();
      app.activeEventSource = null;
    }
  }

  function connectJobStream(jobId) {
    disconnectJobStream();
    app.activeJobId = jobId;
    app.activeJobLogs = [];
    app.consoleAutoScroll = true;
    renderConsoleJobsStrip();
    renderAllConsoleLogs([]);

    const es = new EventSource(`/api/jobs/${encodeURIComponent(jobId)}/stream`);
    app.activeEventSource = es;

    es.addEventListener('init', (ev) => {
      const payload = JSON.parse(ev.data);
      app.activeJobMeta = payload.job;
      app.activeJobLogs = payload.logs ?? [];
      updateConsoleHeader(payload.job);
      renderAllConsoleLogs(app.activeJobLogs);
    });

    es.addEventListener('log', (ev) => {
      const payload = JSON.parse(ev.data);
      if (payload.log) {
        app.activeJobLogs.push(payload.log);
        appendLogDom(payload.log);
      }
    });

    es.addEventListener('status', (ev) => {
      const payload = JSON.parse(ev.data);
      if (payload.job) {
        app.activeJobMeta = payload.job;
        updateConsoleHeader(payload.job);
        updateJobBadgeFromState();
      }
    });

    es.addEventListener('done', async (ev) => {
      const payload = JSON.parse(ev.data);
      if (payload.job) {
        app.activeJobMeta = payload.job;
        updateConsoleHeader(payload.job);
        if (payload.job.status === 'done') {
          toast(`Skill /${payload.job.skill} đã hoàn tất — đang làm mới dữ liệu`, 'ok');
        } else if (payload.job.status === 'stopped') {
          toast(`Đã dừng skill /${payload.job.skill}`, 'info');
        } else {
          toast(`Skill /${payload.job.skill} kết thúc với lỗi (exit ${payload.job.exitCode})`, 'err');
        }
      }
      disconnectJobStream();
      await refreshState({keepSkillEditor: true});
    });

    es.onerror = () => {
      if (app.activeJobMeta && app.activeJobMeta.status !== 'running') {
        disconnectJobStream();
      }
    };
  }

  // ---------------------------------------------------------------------------
  // State Loading & Master Render
  // ---------------------------------------------------------------------------

  async function refreshState({keepSkillEditor = true} = {}) {
    try {
      const data = await api(`/api/state?days=${app.scheduleDays}`);
      app.state = data;
      if (!app.selectedChannelId && data.channels?.length) {
        app.selectedChannelId = data.channels[0].id;
      }
      renderHeader();
      renderTabBadges();
      renderOverview();
      renderSchedule();
      renderProducts();
      renderVideos();
      renderSkillsDirectory({keepSkillEditor});
      renderJobsHistory();
      renderConsoleJobsStrip();
      if (app.globalSearchOpen) renderGlobalSearchDropdown();

      // Auto-select latest job in console if none chosen yet
      if (!app.activeJobId && data.jobs?.length) {
        app.activeJobId = data.jobs[0].id;
        app.activeJobMeta = data.jobs[0];
        updateConsoleHeader(data.jobs[0]);
      } else if (app.activeJobId) {
        const latest = data.jobs?.find((j) => j.id === app.activeJobId);
        if (latest) {
          app.activeJobMeta = latest;
          updateConsoleHeader(latest);
        }
      }
    } catch (err) {
      toast(`Không tải được dữ liệu Dashboard: ${err.message}`, 'err');
    }
  }

  function updateJobBadgeFromState() {
    const jobs = app.state?.jobs ?? [];
    const running = jobs.filter((j) => j.status === 'running').length ||
      (app.activeJobMeta?.status === 'running' ? 1 : 0);
    const btn = $('#jobs-status-btn');
    const txt = $('#jobs-status-text');
    if (!btn || !txt) return;
    btn.classList.toggle('running', running > 0);
    txt.textContent = running > 0 ? `Đang chạy (${running})` : 'Console';
  }

  const TG_STATUS_LABELS = {
    queued: {label: 'Chờ xử lý', cls: 'badge-amber'},
    pending: {label: 'Chờ xử lý', cls: 'badge-amber'},
    running: {label: 'Đang chạy', cls: 'badge-blue'},
    in_progress: {label: 'Đang chạy', cls: 'badge-blue'},
    done: {label: 'Hoàn tất', cls: 'badge-green'},
    scheduled: {label: 'Đã lên lịch', cls: 'badge-green'},
    needs_review: {label: 'Chờ duyệt', cls: 'badge-purple'},
    rejected: {label: 'Từ chối', cls: 'badge-red'},
    failed: {label: 'Lỗi', cls: 'badge-red'},
    cancelled: {label: 'Đã hủy', cls: 'badge-gray'},
  };

  const TG_TYPE_LABELS = {
    create_video: 'Tạo video',
    cancel_schedule: 'Hủy lịch',
    approve_schedule: 'Duyệt lịch',
    mark_cart: 'Gắn giỏ',
    sync_status: 'Đồng bộ',
  };

  function getTelegramCounts(tg) {
    const q = tg?.queue ?? {};
    // Supports both `{counts, jobs}` and VPS server shape `{queue, activeJobs, upcomingJobs, reviewJobs, recentJobs}`
    const counts = q.counts ?? q.queue ?? {};
    let jobs = [];
    if (Array.isArray(q.jobs)) {
      jobs = q.jobs;
    } else {
      const seen = new Set();
      for (const bucket of [q.activeJobs, q.upcomingJobs, q.reviewJobs, q.recentJobs]) {
        if (!Array.isArray(bucket)) continue;
        for (const j of bucket) {
          if (!j || seen.has(j.id)) continue;
          seen.add(j.id);
          jobs.push(j);
        }
      }
    }
    const queued = Number(counts.queued ?? counts.pending ?? jobs.filter((j) => ['queued', 'pending'].includes(j.status)).length) || 0;
    const running = Number(counts.running ?? counts.in_progress ?? jobs.filter((j) => ['running', 'in_progress'].includes(j.status)).length) || 0;
    const done = Number(counts.done ?? jobs.filter((j) => ['done', 'scheduled'].includes(j.status)).length) || 0;
    const failed = Number(counts.failed ?? jobs.filter((j) => j.status === 'failed').length) || 0;
    const vpsWorkerOnline = Boolean(q.workerOnline ?? q.worker?.online);
    return {queued, running, done, failed, jobs, vpsWorkerOnline};
  }

  function renderHeader() {
    const ov = app.state.overview;
    const name = ov.channelName || 'Affiliate Skill';
    $('#header-channel-name').textContent = name;
    const mark = $('#brand-mark');
    if (mark) mark.textContent = channelInitials(name);
    document.title = `${name} — Dashboard`;

    // Show quiet inline CLI warning inside Skills tab only if CLI is missing
    const cliWarn = $('#skills-cli-warning');
    if (cliWarn) {
      if (ov.cli?.found) {
        cliWarn.classList.add('hidden');
        cliWarn.textContent = '';
      } else {
        cliWarn.classList.remove('hidden');
        cliWarn.textContent = 'Chưa tìm thấy Agent CLI để chạy skill tự động. Cài Claude Code, Antigravity CLI (agy) hoặc cấu hình biến môi trường SKILL_CLI.';
      }
    }

    updateJobBadgeFromState();
  }

  function renderTabBadges() {
    const ov = app.state.overview;
    const todayTotal = (ov.today.published || 0) + (ov.today.scheduled || 0) + (ov.today.draft || 0);
    $('#badge-schedule').textContent = `${todayTotal}/${ov.today.totalSlots || 0}`;
    $('#badge-products').textContent = ov.products.total;
    $('#badge-videos').textContent = ov.videos.unscheduled;
    $('#badge-skills').textContent = app.state.skills.length;
  }

  // ---------------------------------------------------------------------------
  // GLOBAL PRODUCT SEARCH (Header / Tabbar Instant Search + Live Filtering)
  // ---------------------------------------------------------------------------

  function collectGlobalSearchResults(query) {
    const state = app.state;
    if (!state) return {products: [], scheduleCells: [], videos: [], needsCart: [], tgJobs: []};
    const q = String(query ?? '').trim();

    const products = (state.products ?? []).filter((p) =>
      matchesSearch([p.shortName, p.fullName, p.title, p.slug, p.productId, p.category, p.shopName, p.statusLabel], q),
    );

    const scheduleCells = [];
    const grid = activeChannelGrid();
    if (grid) {
      const seen = new Set();
      const chId = grid.channel.id;
      for (const row of grid.rows ?? []) {
        for (const cell of row.cells ?? []) {
          if (cell.state === 'empty' || cell.state === 'past_empty') continue;
          if (!matchesSearch([cell.productName, cell.productFullName, cell.title, cell.videoSlug, cell.productId, cell.product], q)) continue;
          const key = `slot:${cell.slot}:${cell.videoSlug || ''}`;
          if (seen.has(key)) continue;
          seen.add(key);
          scheduleCells.push({kind: 'slot', channelId: chId, cell});
        }
      }
      for (const col of grid.offSlotDays ?? []) {
        (col.items ?? []).forEach((item, idx) => {
          if (!matchesSearch([item.productName, item.productFullName, item.title, item.videoSlug, item.productId, item.product], q)) return;
          const key = `off:${col.day}:${idx}:${item.videoSlug || ''}`;
          if (seen.has(key)) return;
          seen.add(key);
          scheduleCells.push({kind: 'offslot', channelId: chId, day: col.day, idx, cell: item});
        });
      }
      scheduleCells.sort((a, b) => String(b.cell.slot ?? '').localeCompare(String(a.cell.slot ?? '')));
    }

    const videos = (state.videos ?? []).filter((v) =>
      matchesSearch([v.productName, v.title, v.slug, v.product, v.hookText, v.character, v.style], q),
    );

    const needsCart = [...(state.scheduleGrid?.needsCart ?? [])]
      .filter((item) => matchesSearch([item.productName, item.productFullName, item.title, item.productId, item.videoSlug, item.slot], q))
      .sort((a, b) => String(b.slot ?? '').localeCompare(String(a.slot ?? '')));

    const {jobs} = getTelegramCounts(state.telegram);
    const tgJobs = jobs.filter((j) =>
      matchesSearch([j.title_hint, j.resolved_url, j.raw_url, j.character_hint, j.id], q),
    );

    return {products, scheduleCells, videos, needsCart, tgJobs};
  }

  function syncGlobalSearchChrome() {
    const wrap = $('#global-search-wrap');
    const input = $('#global-product-search');
    const clearBtn = $('#global-search-clear');
    const kbd = $('#global-search-kbd');
    const hasQuery = Boolean(app.globalSearch.trim());
    if (wrap) wrap.classList.toggle('has-query', hasQuery);
    if (clearBtn) clearBtn.classList.toggle('hidden', !hasQuery);
    if (kbd) kbd.classList.toggle('hidden', hasQuery || document.activeElement === input);
    if (input) input.setAttribute('aria-expanded', app.globalSearchOpen ? 'true' : 'false');
  }

  function openGlobalSearchDropdown() {
    app.globalSearchOpen = true;
    app.globalSearchActiveIdx = -1;
    renderGlobalSearchDropdown();
    $('#global-search-dropdown')?.classList.remove('hidden');
    syncGlobalSearchChrome();
  }

  function closeGlobalSearchDropdown() {
    app.globalSearchOpen = false;
    app.globalSearchActiveIdx = -1;
    $('#global-search-dropdown')?.classList.add('hidden');
    syncGlobalSearchChrome();
  }

  function setGlobalSearch(value, {openDropdown = true, syncCurrentTab = true} = {}) {
    const prev = app.globalSearch;
    app.globalSearch = String(value ?? '');
    const input = $('#global-product-search');
    if (input && input.value !== app.globalSearch) input.value = app.globalSearch;

    if (syncCurrentTab) {
      if (app.activeTab === 'products' || (!app.globalSearch.trim() && app.productSearch === prev)) {
        app.productSearch = app.globalSearch;
        const ps = $('#product-search');
        if (ps && ps.value !== app.productSearch) ps.value = app.productSearch;
      }
      if (app.activeTab === 'videos' || (!app.globalSearch.trim() && app.videoSearch === prev)) {
        app.videoSearch = app.globalSearch;
        const vs = $('#video-search');
        if (vs && vs.value !== app.videoSearch) vs.value = app.videoSearch;
      }
    }

    syncGlobalSearchChrome();
    if (app.state) {
      renderOverview();
      renderSchedule();
      renderProducts();
      renderVideos();
    }
    if (openDropdown) {
      openGlobalSearchDropdown();
    } else if (app.globalSearchOpen) {
      renderGlobalSearchDropdown();
    }
  }

  function clearGlobalSearch({focus = false} = {}) {
    setGlobalSearch('', {openDropdown: false, syncCurrentTab: true});
    closeGlobalSearchDropdown();
    if (focus) $('#global-product-search')?.focus();
  }

  function jumpToProductCard(slug, queryText = '') {
    closeGlobalSearchDropdown();
    app.productFilter = 'all';
    $$('#product-status-filters .filter-pill').forEach((b) => b.classList.toggle('active', b.dataset.filter === 'all'));
    if (queryText) {
      app.productSearch = queryText;
      const ps = $('#product-search');
      if (ps) ps.value = queryText;
    }
    switchTab('products');
    renderProducts();
    requestAnimationFrame(() => {
      const card = slug ? $(`#products-grid [data-product-slug="${CSS.escape(slug)}"]`) : $('#products-grid .product-card');
      if (card) {
        card.scrollIntoView({behavior: 'smooth', block: 'center'});
        card.classList.remove('search-focus');
        void card.offsetWidth;
        card.classList.add('search-focus');
      }
    });
  }

  function renderGlobalSearchDropdown() {
    const dropdown = $('#global-search-dropdown');
    if (!dropdown) return;
    if (!app.state) {
      dropdown.innerHTML = '<div class="gs-empty">Đang tải dữ liệu sản phẩm…</div>';
      return;
    }

    const q = app.globalSearch.trim();
    const {products, scheduleCells, videos, needsCart} = collectGlobalSearchResults(q);
    const sections = [];

    if (!q) {
      const recent = products.slice(0, 6);
      if (!recent.length) {
        sections.push(`
          <div class="gs-empty">
            <div>Chưa có sản phẩm nào trong kho.</div>
            <button type="button" class="btn btn-primary btn-xs" data-gs-add-link="1">Thêm link sản phẩm</button>
          </div>
        `);
      } else {
        sections.push(`
          <div class="gs-group-head">
            <span>Sản phẩm (${products.length})</span>
            <span>Chọn để mở hoặc tạo nhanh</span>
          </div>
          <div class="gs-list">
            ${recent.map((p) => renderGlobalProductRowHtml(p, '')).join('')}
          </div>
        `);
      }
      dropdown.innerHTML = `
        <div class="gs-body">${sections.join('')}</div>
        <div class="gs-footer">
          <span>Gõ tên sản phẩm (có hoặc không dấu), ID hoặc slug</span>
          <div class="gs-footer-actions">
            <button type="button" class="btn btn-ghost btn-xs" data-gs-open-tab="products">Xem tất cả (${products.length}) →</button>
          </div>
        </div>
      `;
      return;
    }

    const totalHits = products.length + scheduleCells.length + videos.length + needsCart.length;
    if (!totalHits) {
      dropdown.innerHTML = `
        <div class="gs-body">
          <div class="gs-empty">
            <div>Không tìm thấy kết quả khớp <strong>"${esc(q)}"</strong>.</div>
            <div class="action-row">
              <button type="button" class="btn btn-secondary btn-xs" data-clear-global-search="1">Xóa từ khóa</button>
              <button type="button" class="btn btn-primary btn-xs" data-gs-add-link="1">Thêm link mới</button>
            </div>
          </div>
        </div>
      `;
      return;
    }

    if (products.length) {
      sections.push(`
        <div class="gs-group-head">
          <span>Sản phẩm (${products.length})</span>
          ${products.length > 6 ? `<button type="button" class="btn btn-ghost btn-xs" data-gs-open-tab="products">Xem đủ ${products.length} →</button>` : ''}
        </div>
        <div class="gs-list">
          ${products.slice(0, 6).map((p) => renderGlobalProductRowHtml(p, q)).join('')}
        </div>
      `);
    }

    if (scheduleCells.length) {
      sections.push(`
        <div class="gs-group-head">
          <span>Lịch đăng (${scheduleCells.length})</span>
          <button type="button" class="btn btn-ghost btn-xs" data-gs-open-tab="schedule">Xem trên Lịch →</button>
        </div>
        <div class="gs-list">
          ${scheduleCells.slice(0, 5).map((entry) => {
            const c = entry.cell;
            const stLabel = STATE_LABELS[c.state] || c.state;
            const badgeCls = {
              published: 'badge-green',
              scheduled: 'badge-blue',
              draft: 'badge-amber',
              publishing: 'badge-amber',
              proposed: 'badge-purple',
              failed: 'badge-red',
            }[c.state] || 'badge-gray';
            const attr = entry.kind === 'offslot'
              ? `data-gs-offslot="${esc(entry.day)}:${entry.idx}" data-gs-channel="${esc(entry.channelId)}"`
              : `data-gs-slot="${esc(c.slot)}" data-gs-channel="${esc(entry.channelId)}"`;
            return `
              <div class="gs-item" role="option" tabindex="-1" ${attr}>
                <div class="gs-item-left">
                  <div class="gs-thumb-ph">${ICONS.calendar}</div>
                  <div class="gs-info">
                    <div class="gs-title">${highlightMatch(c.productName || c.title || '—', q)}</div>
                    <div class="gs-sub">
                      <span class="mono">${esc(c.slot)}</span>
                      <span class="badge ${badgeCls}">${esc(stLabel)}</span>
                      ${c.state === 'published' && !c.cartAttached ? '<span class="badge badge-amber">Chưa gắn giỏ</span>' : ''}
                      ${c.title && c.title !== c.productName ? `<span>${highlightMatch(c.title, q)}</span>` : ''}
                    </div>
                  </div>
                </div>
                <div class="gs-actions">
                  ${c.productLink ? `<button type="button" class="btn btn-ghost btn-xs" data-copy-text="${esc(c.productLink)}" data-copy-label="link sản phẩm" title="Copy link sản phẩm">Link</button>` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `);
    }

    if (videos.length) {
      sections.push(`
        <div class="gs-group-head">
          <span>Video trong máy (${videos.length})</span>
          ${videos.length > 4 ? `<button type="button" class="btn btn-ghost btn-xs" data-gs-open-tab="videos">Xem đủ ${videos.length} →</button>` : ''}
        </div>
        <div class="gs-list">
          ${videos.slice(0, 4).map((v) => {
            const stText = v.publishedStatus ? (STATE_LABELS[v.publishedStatus] || v.publishedStatus) : (v.ready ? 'Sẵn sàng' : 'Chưa ghép');
            const stCls = v.publishedStatus ? 'badge-green' : v.ready ? 'badge-blue' : 'badge-amber';
            const thumb = v.thumbnailUrl
              ? `<img class="gs-thumb" src="${esc(v.thumbnailUrl)}" alt="${esc(v.title)}" loading="lazy" />`
              : `<div class="gs-thumb-ph">${ICONS.film}</div>`;
            return `
              <div class="gs-item" role="option" tabindex="-1" data-gs-video="${esc(v.slug)}">
                <div class="gs-item-left">
                  ${thumb}
                  <div class="gs-info">
                    <div class="gs-title">${highlightMatch(v.productName || v.title, q)}</div>
                    <div class="gs-sub">
                      <span class="badge ${stCls}">${esc(stText)}</span>
                      ${v.character ? `<span>${esc(v.character)}</span>` : ''}
                      ${v.style ? `<span>${esc(v.style)}</span>` : ''}
                      ${v.seconds ? `<span>${esc(v.seconds)}s</span>` : ''}
                    </div>
                  </div>
                </div>
                <div class="gs-actions">
                  <span class="btn btn-secondary btn-xs">Xem</span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `);
    }

    if (needsCart.length) {
      sections.push(`
        <div class="gs-group-head">
          <span>Chưa gắn giỏ hàng (${needsCart.length})</span>
        </div>
        <div class="gs-list">
          ${needsCart.slice(0, 4).map((item) => `
            <div class="gs-item" role="option" tabindex="-1" data-gs-cart="${esc(item.videoSlug)}">
              <div class="gs-item-left">
                ${item.productRefImage ? `<img class="gs-thumb" src="${esc(item.productRefImage)}" alt="${esc(item.productName)}" loading="lazy" />` : `<div class="gs-thumb-ph">${ICONS.cart}</div>`}
                <div class="gs-info">
                  <div class="gs-title">${highlightMatch(item.productName || item.title, q)}</div>
                  <div class="gs-sub">
                    <span class="mono">${esc(item.slot)}</span>
                    ${item.productId ? `<code>#${esc(item.productId)}</code>` : ''}
                  </div>
                </div>
              </div>
              <div class="gs-actions">
                ${item.tiktokUrl && item.productLink ? `<button type="button" class="btn btn-primary btn-xs" data-copy-and-open-url="${esc(item.tiktokUrl)}" data-copy-and-open-text="${esc(item.productLink)}" title="Copy link SP & mở TikTok">Mở TikTok</button>` : ''}
                <button type="button" class="btn btn-success btn-xs" data-quick-cart-slug="${esc(item.videoSlug)}" data-quick-cart-channel="${esc(item.channel)}" title="Đánh dấu đã gắn giỏ">Đã gắn</button>
              </div>
            </div>
          `).join('')}
        </div>
      `);
    }

    dropdown.innerHTML = `
      <div class="gs-body">${sections.join('')}</div>
      <div class="gs-footer">
        <span>${products.length} SP · ${scheduleCells.length} lịch · ${videos.length} video</span>
        <div class="gs-footer-actions">
          <button type="button" class="btn btn-secondary btn-xs" data-gs-open-tab="products">Tab Sản phẩm</button>
          <button type="button" class="btn btn-secondary btn-xs" data-gs-open-tab="schedule">Tab Lịch đăng</button>
        </div>
      </div>
    `;
  }

  function renderGlobalProductRowHtml(p, q) {
    const stBadge = {
      researched: 'badge-green',
      rejected: 'badge-red',
      fetched: 'badge-blue',
      new: 'badge-gray',
      captcha: 'badge-amber',
      error: 'badge-red',
    }[p.status] || 'badge-gray';
    const thumb = p.thumbUrl
      ? `<img class="gs-thumb" src="${esc(p.thumbUrl)}" alt="${esc(p.shortName)}" loading="lazy" />`
      : `<div class="gs-thumb-ph">${ICONS.box}</div>`;
    return `
      <div class="gs-item" role="option" tabindex="-1" data-gs-product="${esc(p.slug)}" data-gs-product-name="${esc(p.shortName)}">
        <div class="gs-item-left">
          ${thumb}
          <div class="gs-info">
            <div class="gs-title" title="${esc(p.title)}">${highlightMatch(p.shortName, q)}</div>
            <div class="gs-sub">
              <span class="badge ${stBadge}">${esc(p.statusLabel)}</span>
              ${p.rating != null ? `<span>★ ${esc(p.rating)}</span>` : ''}
              <span>${p.videoCount} video</span>
              ${p.productId ? `<code>#${esc(p.productId)}</code>` : ''}
            </div>
          </div>
        </div>
        <div class="gs-actions">
          <button type="button" class="btn btn-primary btn-xs" data-open-create-video="${esc(p.slug)}" title="Tạo video cho sản phẩm này">Tạo video</button>
          <button type="button" class="btn btn-secondary btn-xs" data-open-research="${esc(p.slug)}" title="Xem research.md">Research</button>
          ${p.affiliateUrl ? `<button type="button" class="btn btn-ghost btn-xs" data-copy-text="${esc(p.affiliateUrl)}" data-copy-label="link sản phẩm" title="Copy link affiliate">Link</button>` : ''}
        </div>
      </div>
    `;
  }

  function moveGlobalSearchHighlight(delta) {
    const items = $$('#global-search-dropdown .gs-item');
    if (!items.length) return;
    if (app.globalSearchActiveIdx < 0) {
      app.globalSearchActiveIdx = delta > 0 ? 0 : items.length - 1;
    } else {
      app.globalSearchActiveIdx = (app.globalSearchActiveIdx + delta + items.length) % items.length;
    }
    items.forEach((el, i) => {
      const on = i === app.globalSearchActiveIdx;
      el.classList.toggle('is-active', on);
      if (on) el.scrollIntoView({block: 'nearest'});
    });
  }

  function activateGlobalSearchItem(el) {
    if (!el) return;
    if (el.dataset.gsProduct) {
      jumpToProductCard(el.dataset.gsProduct, app.globalSearch.trim() || el.dataset.gsProductName || '');
      return;
    }
    if (el.dataset.gsSlot) {
      const chId = el.dataset.gsChannel;
      const slot = el.dataset.gsSlot;
      const grid = (app.state?.scheduleGrid?.channels ?? []).find((g) => g.channel.id === chId) ?? activeChannelGrid();
      closeGlobalSearchDropdown();
      if (!grid) return;
      for (const row of grid.rows) {
        const found = row.cells.find((c) => c.slot === slot);
        if (found) { openSlotDrawer(found, chId); return; }
      }
      return;
    }
    if (el.dataset.gsOffslot) {
      const chId = el.dataset.gsChannel;
      const [day, idxStr] = el.dataset.gsOffslot.split(':');
      const grid = (app.state?.scheduleGrid?.channels ?? []).find((g) => g.channel.id === chId) ?? activeChannelGrid();
      const item = grid?.offSlotDays?.find((d) => d.day === day)?.items?.[Number(idxStr)];
      closeGlobalSearchDropdown();
      if (item) openSlotDrawer(item, chId);
      return;
    }
    if (el.dataset.gsVideo) {
      closeGlobalSearchDropdown();
      openVideoModal(el.dataset.gsVideo);
      return;
    }
    if (el.dataset.gsCart) {
      closeGlobalSearchDropdown();
      switchTab('overview');
      $('#needs-cart-list')?.scrollIntoView({behavior: 'smooth', block: 'center'});
    }
  }

  // ---------------------------------------------------------------------------
  // TAB 1: OVERVIEW
  // ---------------------------------------------------------------------------

  function renderOverview() {
    const ov = app.state.overview;
    const today = ov.today;
    const filled = today.published + today.scheduled + today.draft;
    const totalSlots = today.totalSlots || today.videosPerDay || 1;
    const pct = Math.min(100, Math.round((filled / totalSlots) * 100));
    const q = app.globalSearch.trim();

    const searchBanner = $('#overview-search-banner');
    if (searchBanner) {
      if (!q) {
        searchBanner.classList.add('hidden');
        searchBanner.innerHTML = '';
      } else {
        const hits = collectGlobalSearchResults(q);
        searchBanner.classList.remove('hidden');
        searchBanner.innerHTML = `
          <div class="search-filter-banner-left">
            <span>Đang lọc theo <strong>"${esc(q)}"</strong></span>
            <span class="badge badge-gray">${hits.products.length} sản phẩm</span>
            <span class="badge badge-gray">${hits.scheduleCells.length} lịch đăng</span>
            <span class="badge badge-gray">${hits.videos.length} video</span>
            ${hits.needsCart.length ? `<span class="badge badge-amber">${hits.needsCart.length} chưa gắn giỏ</span>` : ''}
          </div>
          <div class="toolbar-group">
            <button type="button" class="btn btn-secondary btn-xs" data-gs-open-tab="products">Xem ở Sản phẩm</button>
            <button type="button" class="btn btn-secondary btn-xs" data-gs-open-tab="schedule">Xem trên Lịch</button>
            <button type="button" class="btn btn-ghost btn-xs" data-clear-global-search="1">Xóa lọc</button>
          </div>
        `;
      }
    }

    const pendingOrErr = (ov.products.pending || 0) + (ov.products.error || 0);
    $('#overview-kpis').innerHTML = `
      <button type="button" class="metric-cell is-clickable" data-goto-tab="products">
        <div class="metric-head"><span>Sản phẩm</span><span class="tabular">${ov.products.total} tổng</span></div>
        <div class="metric-value-row">
          <span class="metric-value">${ov.products.researched}</span>
          <span class="metric-unit">đạt chuẩn</span>
        </div>
        <div class="metric-foot">
          <span class="${ov.products.rejected > 0 ? 'txt-err' : ''}">${ov.products.rejected} từ chối</span>
          <span>·</span>
          <span class="${pendingOrErr > 0 ? 'txt-warn' : ''}">${pendingOrErr} chờ xử lý</span>
        </div>
      </button>

      <button type="button" class="metric-cell is-clickable" data-goto-tab="videos">
        <div class="metric-head"><span>Video chờ đăng</span><span class="tabular">${ov.videos.total} trong máy</span></div>
        <div class="metric-value-row">
          <span class="metric-value">${ov.videos.unscheduled}</span>
          <span class="metric-unit">sẵn sàng</span>
        </div>
        <div class="metric-foot">
          <span>${ov.totals.published} đã đăng</span>
          <span>·</span>
          ${ov.videos.withIssues > 0
            ? `<span class="txt-err">${ov.videos.withIssues} cảnh báo thoại</span>`
            : '<span class="txt-ok">Thoại ổn định</span>'}
        </div>
      </button>

      <button type="button" class="metric-cell is-clickable" data-goto-tab="schedule">
        <div class="metric-head"><span>Lịch hôm nay</span><span class="tabular">${pct}%</span></div>
        <div class="metric-value-row">
          <span class="metric-value">${filled}</span>
          <span class="metric-unit">/ ${today.totalSlots} khung giờ</span>
        </div>
        <div class="metric-bar"><div class="metric-bar-fill" style="width:${pct}%"></div></div>
        <div class="metric-foot">
          <span>${today.published} đăng</span>
          <span>·</span>
          <span>${today.scheduled} hẹn</span>
          <span>·</span>
          <span>${today.empty} trống</span>
        </div>
      </button>

      <div class="metric-cell">
        <div class="metric-head"><span>Tín dụng Flow</span><span class="metric-tag">${esc(ov.flow.defaultProvider.toUpperCase())}</span></div>
        <div class="metric-value-row">
          <span class="metric-value">${formatNumber(ov.flow.totalCredits)}</span>
          <span class="metric-unit">≈ ${ov.flow.estimatedClips} clip</span>
        </div>
        <div class="metric-foot">
          <span>${ov.flow.activeAccounts}/${ov.flow.totalAccounts} tài khoản đang bật</span>
        </div>
      </div>
    `;

    // Today strip
    const grid = activeChannelGrid();
    const stripEl = $('#overview-today-strip');
    if (!grid || !grid.rows.length) {
      stripEl.innerHTML = '<div class="empty-box">Chưa có cấu hình khung giờ kênh.</div>';
    } else {
      const todayDay = grid.days.find((d) => d.isToday);
      let todayMatchCount = 0;
      const stripHtml = grid.rows.map((row) => {
        const cell = row.cells.find((c) => c.day === grid.todaySummary.date);
        if (!cell) return '';
        const label = STATE_LABELS[cell.state] || cell.state;
        const name = cell.productName || cell.title || (cell.state === 'empty' ? 'Slot trống' : '—');
        const hasItem = cell.state !== 'empty' && cell.state !== 'past_empty';
        const isMatch = q && hasItem && matchesSearch([cell.productName, cell.productFullName, cell.title, cell.videoSlug, cell.productId, cell.product], q);
        if (isMatch) todayMatchCount++;
        const searchCls = q ? (isMatch ? 'search-match' : 'search-dim') : '';
        return `
          <button type="button" class="today-slot-item st-${esc(cell.state)} ${searchCls}" data-open-slot="${esc(cell.slot)}" data-channel="${esc(grid.channel.id)}">
            <span class="today-slot-time">${esc(row.time)}</span>
            <span class="today-slot-info">
              <div class="today-slot-name">${isMatch ? highlightMatch(name, q) : esc(name)}</div>
              <div class="today-slot-state">${esc(label)}${cell.draft ? ' · Nháp' : ''}</div>
            </span>
          </button>
        `;
      }).join('');
      const baseSub = todayDay
        ? `${todayDay.fullLabel} · ${grid.times.length} khung giờ`
        : `${grid.times.length} khung giờ`;
      $('#today-strip-subtitle').textContent = q
        ? `${baseSub} · Khớp ${todayMatchCount} khung giờ`
        : baseSub;
      stripEl.innerHTML = stripHtml;
    }

    // Telegram Worker & Queue card
    renderTelegramCard();

    // Needs Cart list (sorted newest first so today's freshly published posts are right on top)
    const allNeedsCart = [...(app.state.scheduleGrid.needsCart ?? [])].sort((a, b) => String(b.slot ?? '').localeCompare(String(a.slot ?? '')));
    const needsCart = q
      ? allNeedsCart.filter((item) => matchesSearch([item.productName, item.productFullName, item.title, item.productId, item.videoSlug, item.slot], q))
      : allNeedsCart;
    const cartCountEl = $('#needs-cart-count');
    if (cartCountEl) {
      cartCountEl.textContent = q ? `${needsCart.length}/${allNeedsCart.length} bài` : `${needsCart.length} bài`;
      cartCountEl.classList.toggle('has-items', needsCart.length > 0);
    }
    const batchBtn = $('#btn-copy-cart-batch');
    if (batchBtn) batchBtn.disabled = needsCart.length === 0;
    const cartEl = $('#needs-cart-list');
    const showAllOvCart = Boolean(app.overviewCartShowAll || q);
    const ovLimit = showAllOvCart ? null : 5;
    const ovHidden = !showAllOvCart && needsCart.length > 5 ? needsCart.length - 5 : 0;
    cartEl.innerHTML = renderCartRowsHtml(needsCart, {
      maxItems: ovLimit,
      emptyText: q
        ? `Không có bài chờ gắn giỏ nào khớp "${q}".`
        : 'Không có bài TikTok nào đang chờ gắn giỏ hàng.',
    }) + (ovHidden > 0
      ? `<div class="cart-helper-more"><button type="button" class="btn btn-ghost btn-xs" data-expand-overview-cart="1">Xem thêm ${ovHidden} bài…</button></div>`
      : (!q && needsCart.length > 5
        ? '<div class="cart-helper-more"><button type="button" class="btn btn-ghost btn-xs" data-expand-overview-cart="0">Thu gọn</button></div>'
        : ''));
  }

  function buildCartBatchText(items) {
    if (!items.length) return '';
    const lines = [`DANH SÁCH BÀI CHƯA GẮN GIỎ (${items.length} bài)`, ''];
    items.forEach((item, i) => {
      lines.push(`${i + 1}. [${item.slot}] ${item.productFullName || item.productName}`);
      if (item.productId) lines.push(`   • ID SP: ${item.productId}`);
      if (item.productLink) lines.push(`   • Link SP: ${item.productLink}`);
      if (item.tiktokUrl) lines.push(`   • Bài TikTok: ${item.tiktokUrl}`);
      else lines.push(`   • Video: ${item.title} (${item.draft ? 'trong hộp nháp' : 'chưa có URL'})`);
      lines.push('');
    });
    return lines.join('\n').trim();
  }

  function renderCartRowsHtml(items, {emptyText = 'Không có bài nào chờ gắn giỏ.', maxItems = null} = {}) {
    if (!items.length) return `<div class="empty-box">${esc(emptyText)}</div>`;
    const q = app.globalSearch.trim();
    const visible = maxItems ? items.slice(0, maxItems) : items;
    return `<div class="cart-list">${visible.map((item) => {
      const link = item.productLink || '';
      const prodName = item.productFullName || item.productName || item.title;
      const thumb = item.productRefImage
        ? `<img class="cart-row-thumb" src="${esc(item.productRefImage)}" alt="${esc(item.productName)}" loading="lazy" />`
        : `<div class="cart-row-thumb cart-row-thumb-ph">${ICONS.box}</div>`;
      return `
        <div class="cart-row">
          ${thumb}
          <div class="cart-row-main">
            <div class="cart-row-title">${q ? highlightMatch(item.productName, q) : esc(item.productName)} — <span class="muted">${q ? highlightMatch(item.title, q) : esc(item.title)}</span></div>
            <div class="cart-row-meta">
              <span class="mono">${esc(item.slot)}</span>
              <span>${esc(item.channel)}</span>
              ${item.productId ? `<code title="Product ID để tìm trong TikTok Shop">#${esc(item.productId)}</code>` : ''}
              ${item.draft ? '<span class="badge badge-amber">Nháp TikTok</span>' : '<span class="badge badge-green">Công khai</span>'}
            </div>
          </div>
          <div class="cart-row-actions">
            ${item.tiktokUrl && link ? `<button type="button" class="btn btn-primary btn-xs" data-copy-and-open-url="${esc(item.tiktokUrl)}" data-copy-and-open-text="${esc(link)}" title="Copy link sản phẩm và mở thẳng bài TikTok">Mở TikTok</button>` : (item.tiktokUrl ? `<a class="btn btn-primary btn-xs" href="${esc(item.tiktokUrl)}" target="_blank" rel="noopener">Mở TikTok</a>` : '')}
            ${link ? `<button type="button" class="btn btn-secondary btn-xs" data-copy-text="${esc(link)}" data-copy-label="link sản phẩm">Link SP</button>` : ''}
            ${item.productId ? `<button type="button" class="btn btn-secondary btn-xs" data-copy-text="${esc(item.productId)}" data-copy-label="ID sản phẩm">Copy ID</button>` : ''}
            <button type="button" class="btn btn-ghost btn-xs" data-copy-text="${esc(prodName)}" data-copy-label="tên sản phẩm">Tên SP</button>
            ${item.caption ? `<button type="button" class="btn btn-ghost btn-xs" data-copy-text="${esc(item.caption)}" data-copy-label="caption">Caption</button>` : ''}
            <button type="button" class="btn btn-success btn-xs" data-quick-cart-slug="${esc(item.videoSlug)}" data-quick-cart-channel="${esc(item.channel)}">Đã gắn giỏ</button>
          </div>
        </div>
      `;
    }).join('')}</div>`;
  }

  function renderScheduleCartHelper(ch) {
    const el = $('#schedule-cart-helper');
    if (!el) return;
    const q = app.globalSearch.trim();
    const allNeeds = [...(app.state?.scheduleGrid?.needsCart ?? [])]
      .filter((it) => !ch?.id || it.channel === ch.id)
      .filter((it) => !q || matchesSearch([it.productName, it.productFullName, it.title, it.productId, it.videoSlug, it.slot], q))
      .sort((a, b) => String(b.slot ?? '').localeCompare(String(a.slot ?? '')));
    if (!allNeeds.length) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    el.classList.remove('hidden');
    const collapsed = Boolean(app.cartHelperCollapsed);
    const showAll = Boolean(app.cartHelperShowAll);
    const limit = showAll ? null : 5;
    const hiddenCount = !showAll && allNeeds.length > 5 ? allNeeds.length - 5 : 0;
    el.innerHTML = `
      <div class="cart-helper-head">
        <div class="cart-helper-title-wrap">
          <span class="cart-helper-title">Chờ gắn giỏ hàng</span>
          <span class="badge badge-amber">${allNeeds.length} bài</span>
        </div>
        <div class="toolbar-group">
          <button type="button" class="btn btn-secondary btn-xs" data-copy-cart-channel="${esc(ch?.id || '')}">Copy danh sách (${allNeeds.length})</button>
          <button type="button" class="btn btn-ghost btn-xs" data-toggle-cart-helper="1">${collapsed ? 'Mở rộng' : 'Thu gọn'}</button>
        </div>
      </div>
      ${collapsed ? '' : `
        <div class="cart-helper-body">
          ${renderCartRowsHtml(allNeeds, {maxItems: limit})}
          ${hiddenCount > 0 ? `<div class="cart-helper-more"><button type="button" class="btn btn-ghost btn-xs" data-expand-cart-all="1">Xem thêm ${hiddenCount} bài…</button></div>` : (allNeeds.length > 5 ? `<div class="cart-helper-more"><button type="button" class="btn btn-ghost btn-xs" data-expand-cart-all="0">Thu gọn</button></div>` : '')}
        </div>
      `}
    `;
  }

  function renderTelegramCard() {
    const badgesEl = $('#tg-queue-badges');
    const bodyEl = $('#tg-queue-body');
    const subEl = $('#tg-queue-subtitle');
    if (!badgesEl || !bodyEl) return;

    const tg = app.state?.telegram ?? {};
    const worker = tg.worker ?? {};
    const queue = tg.queue ?? null;
    const {queued, running, done, failed, jobs, vpsWorkerOnline} = getTelegramCounts(tg);
    const online = Boolean(worker.online || vpsWorkerOnline);
    const paused = Boolean(worker.paused || queue?.paused);

    if (subEl) {
      if (online) {
        const modeLabel = worker.mode === 'ssh-tunnel' || worker.mode === 'ssh-tunnel-fallback' ? 'SSH tunnel' : 'HTTPS';
        subEl.textContent = `Worker trực tuyến (${modeLabel})${worker.lastPollAt ? ` · ${formatDateTime(worker.lastPollAt)}` : ''}`;
      } else if (queue) {
        subEl.textContent = `${done} hoàn tất${failed > 0 ? ` · ${failed} lỗi` : ''}${queued > 0 ? ` · ${queued} chờ` : ''}`;
      } else {
        subEl.textContent = 'Nhận link tự động qua @vukayaffbot';
      }
    }

    const badgeParts = [];
    if (online) {
      badgeParts.push(paused
        ? '<span class="badge badge-amber">Tạm dừng</span>'
        : '<span class="badge badge-green">Online</span>');
    } else {
      badgeParts.push('<span class="badge badge-gray">Offline</span>');
    }
    if (running > 0) badgeParts.push(`<span class="badge badge-blue">${running} đang chạy</span>`);
    if (queued > 0) badgeParts.push(`<span class="badge badge-amber">${queued} chờ</span>`);
    badgesEl.innerHTML = badgeParts.join('');

    const sections = [];

    if (!worker.online) {
      sections.push(`
        <div class="tg-offline-note">
          <span>Chạy <code>npm run worker</code> để nhận link tự động</span>
          <button type="button" class="btn btn-secondary btn-xs" data-copy-text="npm run worker" data-copy-label="lệnh chạy worker">Copy</button>
        </div>
      `);
    } else if (worker.lastError) {
      sections.push(`<div class="quality-banner err" style="margin-bottom:10px">${esc(worker.lastError)}</div>`);
    }

    if (worker.activeJob) {
      const aj = worker.activeJob;
      const lastLine = Array.isArray(aj.recentLogs) && aj.recentLogs.length ? aj.recentLogs[aj.recentLogs.length - 1] : '';
      sections.push(`
        <div class="tg-active-box">
          <div class="tg-active-head">
            <span>Đang xử lý Job #${esc(aj.id)} · ${esc(TG_TYPE_LABELS[aj.type] || aj.type)}</span>
            <span class="badge badge-blue">${esc(aj.stage || 'running')}</span>
          </div>
          ${aj.message ? `<div style="font-size:12px">${esc(aj.message)}</div>` : ''}
          ${lastLine ? `<div class="tg-active-log" title="${esc(lastLine)}">${esc(lastLine)}</div>` : ''}
        </div>
      `);
    }

    const q = app.globalSearch.trim();
    const filteredJobs = q
      ? jobs.filter((j) => matchesSearch([j.title_hint, j.resolved_url, j.raw_url, j.character_hint, j.id], q))
      : jobs;
    if (filteredJobs.length) {
      sections.push(`
        <div class="tg-job-list">
          ${filteredJobs.slice(0, 5).map((j) => {
            const st = TG_STATUS_LABELS[j.status] || {label: j.status || 'unknown', cls: 'badge-gray'};
            const typeLabel = TG_TYPE_LABELS[j.type] || j.type || 'job';
            const title = j.title_hint || j.resolved_url || j.raw_url || `Job #${j.id}`;
            return `
              <div class="tg-job-row">
                <div class="tg-job-main">
                  <div class="tg-job-title" title="${esc(title)}">${q ? highlightMatch(title, q) : esc(title)}</div>
                  <div class="tg-job-meta">
                    <span class="mono">#${esc(j.id)}</span>
                    <span>${esc(typeLabel)}</span>
                    ${j.created_at ? `<span>${esc(formatDateTime(j.created_at))}</span>` : ''}
                  </div>
                </div>
                <span class="badge ${st.cls}">${esc(st.label)}</span>
              </div>
            `;
          }).join('')}
        </div>
      `);
    } else if (q && jobs.length) {
      sections.push(`<div class="empty-box" style="padding:14px">Không có job khớp "${esc(q)}".</div>`);
    } else if (worker.online && !worker.activeJob) {
      sections.push('<div class="empty-box" style="padding:14px">Hàng đợi đang trống.</div>');
    }

    bodyEl.innerHTML = sections.join('');
  }

  // ---------------------------------------------------------------------------
  // TAB 2: VISUAL SCHEDULE GRID
  // ---------------------------------------------------------------------------

  function isMovableScheduledCell(cell) {
    if (!cell || cell.state !== 'scheduled' || !cell.videoSlug) return false;
    const nowClock = app.state?.overview?.now?.clock || '';
    if (nowClock && cell.slot && cell.slot < nowClock) return false;
    return true;
  }

  function renderScheduleReadyTray(ch) {
    const tray = $('#schedule-ready-tray');
    if (!tray) return;
    const readyVideos = (app.state?.videos ?? []).filter((v) => v.ready && !v.publishedStatus && !(v.dialogueIssues?.length));
    if (!readyVideos.length) {
      tray.classList.add('hidden');
      tray.innerHTML = '';
      return;
    }
    tray.classList.remove('hidden');
    const q = app.globalSearch.trim();
    tray.innerHTML = `
      <span class="ready-tray-label">Video sẵn sàng (${readyVideos.length}) — kéo vào ô trống để lên lịch:</span>
      <div class="ready-tray-list">
        ${readyVideos.map((v) => {
          const isMatch = q && matchesSearch([v.productName, v.title, v.slug, v.product], q);
          const searchCls = q ? (isMatch ? 'search-match' : 'search-dim') : '';
          return `
            <div class="ready-chip ${searchCls}" draggable="true"
              data-drag-kind="ready"
              data-drag-slug="${esc(v.slug)}"
              data-drag-label="${esc(v.productName || v.title || v.slug)}"
              data-drag-channel="${esc(ch.id)}"
              title="Kéo thả vào bất kỳ ô Slot trống nào để lên lịch (${esc(v.slug)})">
              <span class="drag-grip" aria-hidden="true">⋮⋮</span>
              <span class="ready-chip-text">${isMatch ? highlightMatch(v.productName || v.title, q) : esc(v.productName || v.title)}</span>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderSchedule() {
    const grids = app.state.scheduleGrid.channels ?? [];
    const sel = $('#schedule-channel-select');
    sel.innerHTML = grids.map((g) => `<option value="${esc(g.channel.id)}" ${g.channel.id === app.selectedChannelId ? 'selected' : ''}>${esc(g.channel.name)} (${esc(g.channel.id)})</option>`).join('');

    const grid = activeChannelGrid();
    const metaEl = $('#schedule-channel-meta');
    const container = $('#schedule-grid-container');

    if (!grid) {
      metaEl.innerHTML = '';
      renderScheduleReadyTray({id: ''});
      renderScheduleCartHelper({id: ''});
      container.innerHTML = '<div class="empty-box" style="margin:16px">Chưa có kênh nào trong <code>channels.config.mjs</code>.</div>';
      return;
    }

    const ch = grid.channel;
    metaEl.innerHTML = `
      <span>${ch.videosPerDay} bài/ngày · ${grid.times.length} khung giờ</span>
      <span>·</span>
      <span>Cách ${ch.productGapDays} ngày/SP</span>
      <span>·</span>
      <span>${ch.tiktokDraft ? 'Đăng nháp' : 'Đăng thẳng'}</span>
    `;

    renderScheduleReadyTray(ch);
    renderScheduleCartHelper(ch);

    const thead = `
      <thead>
        <tr>
          <th class="col-time">Khung giờ</th>
          ${grid.days.map((d) => `
            <th class="${d.isToday ? 'is-today' : ''}">
              <div class="day-hdr-top">${esc(d.weekdayShort)}</div>
              <div class="day-hdr-date">${esc(d.shortDate)}</div>
              ${d.isToday ? '<span class="day-today-tag">Hôm nay</span>' : ''}
            </th>
          `).join('')}
        </tr>
      </thead>
    `;

    const q = app.globalSearch.trim();
    let scheduleMatchCount = 0;

    const tbodyRows = grid.rows.map((row) => `
      <tr>
        <td class="col-time">${esc(row.time)}</td>
        ${row.cells.map((cell, di) => {
          const dayMeta = grid.days[di];
          const stLabel = STATE_LABELS[cell.state] || cell.state;
          const title = cell.productName || cell.title || (cell.state === 'empty' ? '+ Slot trống' : '—');
          const badges = [];
          if (cell.state === 'published' && !cell.cartAttached) badges.push('Chưa giỏ');
          if (cell.draft) badges.push('Nháp');
          if (cell.count > 1) badges.push(`×${cell.count}`);

          const hasItem = cell.state !== 'empty' && cell.state !== 'past_empty';
          const isMatch = q && hasItem && matchesSearch([cell.productName, cell.productFullName, cell.title, cell.videoSlug, cell.productId, cell.product], q);
          if (isMatch) scheduleMatchCount++;

          const movableScheduled = isMovableScheduledCell(cell);
          const draggableProposed = cell.state === 'proposed' && Boolean(cell.videoSlug);
          const canDrag = movableScheduled || draggableProposed;
          const dragKind = movableScheduled ? 'scheduled' : draggableProposed ? 'proposed' : '';
          const canDropEmpty = cell.state === 'empty';
          const canDropSwap = movableScheduled;

          const extraCls = [
            canDrag ? 'is-draggable' : '',
            canDropEmpty ? 'is-drop-candidate-empty' : '',
            canDropSwap ? 'is-drop-candidate-swap' : '',
            q ? (isMatch ? 'search-match' : 'search-dim') : '',
          ].filter(Boolean).join(' ');

          const dragAttrs = canDrag
            ? `draggable="true" data-drag-kind="${dragKind}" data-drag-slug="${esc(cell.videoSlug)}" data-drag-slot="${esc(cell.slot)}" data-drag-label="${esc(title)}" data-drag-channel="${esc(ch.id)}" title="Kéo thả để đổi khung giờ hoặc hoán đổi · Bấm để xem chi tiết"`
            : canDropEmpty
              ? `title="Thả bài vào đây để dời lịch sang ${esc(cell.slot)} · Hoặc bấm để chọn video"`
              : '';
          const dropAttrs = (canDropEmpty || canDropSwap)
            ? `data-drop-slot="${esc(cell.slot)}" data-drop-state="${esc(cell.state)}" data-drop-channel="${esc(ch.id)}"${canDropSwap ? ` data-drop-slug="${esc(cell.videoSlug)}" data-drop-label="${esc(title)}"` : ''}`
            : '';

          return `
            <td class="${dayMeta.isToday ? 'is-today' : ''}">
              <button type="button" class="slot-cell-btn st-${esc(cell.state)} ${extraCls}" data-open-slot="${esc(cell.slot)}" data-channel="${esc(ch.id)}" ${dragAttrs} ${dropAttrs}>
                <span class="slot-cell-top">
                  <span>${canDrag ? '<span class="drag-grip" aria-hidden="true">⋮⋮</span>' : ''}${esc(stLabel)}</span>
                  <span class="slot-cell-top-right">
                    <span>${esc(badges.join(' · '))}</span>
                    ${cell.productLink ? `<span class="slot-copy-mini" role="button" tabindex="0" data-copy-text="${esc(cell.productLink)}" data-copy-label="link sản phẩm" title="Copy nhanh link sản phẩm">${ICONS.copy}</span>` : ''}
                  </span>
                </span>
                <span class="slot-cell-title">${isMatch ? highlightMatch(title, q) : esc(title)}</span>
              </button>
            </td>
          `;
        }).join('')}
      </tr>
    `).join('');

    const offSlotRow = grid.hasOffSlotPosts ? `
      <tr>
        <td class="col-time" title="Bài đăng ngoài các khung giờ cố định — kéo lên lưới trên để xếp đúng khung giờ">Ngoài giờ</td>
        ${grid.offSlotDays.map((col, di) => {
          const dayMeta = grid.days[di];
          if (!col.items.length) return `<td class="${dayMeta.isToday ? 'is-today' : ''}"><div class="muted-xs" style="text-align:center;padding:12px 0">—</div></td>`;
          return `
            <td class="${dayMeta.isToday ? 'is-today' : ''}">
              <div class="offslot-stack">
                ${col.items.map((item, idx) => {
                  const movable = isMovableScheduledCell(item);
                  const label = item.productName || item.title;
                  const isMatch = q && matchesSearch([item.productName, item.productFullName, item.title, item.videoSlug, item.productId, item.product], q);
                  if (isMatch) scheduleMatchCount++;
                  const searchCls = q ? (isMatch ? 'search-match' : 'search-dim') : '';
                  const dragAttrs = movable
                    ? `draggable="true" data-drag-kind="scheduled" data-drag-slug="${esc(item.videoSlug)}" data-drag-slot="${esc(item.slot)}" data-drag-label="${esc(label)}" data-drag-channel="${esc(ch.id)}" data-drop-slot="${esc(item.slot)}" data-drop-state="scheduled" data-drop-channel="${esc(ch.id)}" data-drop-slug="${esc(item.videoSlug)}" data-drop-label="${esc(label)}" title="Kéo lên một ô khung giờ cố định để dời lịch, hoặc thả lên bài khác để hoán đổi"`
                    : '';
                  return `
                    <button type="button" class="slot-cell-btn st-${esc(item.state)} ${movable ? 'is-draggable is-drop-candidate-swap' : ''} ${searchCls}" data-open-offslot="${esc(col.day)}:${idx}" data-channel="${esc(ch.id)}" ${dragAttrs}>
                      <span class="slot-cell-top">
                        <span class="offslot-time-tag">${movable ? '<span class="drag-grip" aria-hidden="true">⋮⋮</span>' : ''}${esc(item.time)}</span>
                        <span>${[item.state === 'published' && !item.cartAttached ? 'Chưa giỏ' : '', item.draft ? 'Nháp' : ''].filter(Boolean).join(' · ')}</span>
                      </span>
                      <span class="slot-cell-title">${isMatch ? highlightMatch(label, q) : esc(label)}</span>
                    </button>
                  `;
                }).join('')}
              </div>
            </td>
          `;
        }).join('')}
      </tr>
    ` : '';

    const schedBanner = $('#schedule-search-banner');
    if (schedBanner) {
      if (!q) {
        schedBanner.classList.add('hidden');
        schedBanner.innerHTML = '';
      } else {
        schedBanner.classList.remove('hidden');
        schedBanner.innerHTML = `
          <div class="search-filter-banner-left">
            <span>Lọc lịch theo sản phẩm <strong>"${esc(q)}"</strong></span>
            <span class="badge ${scheduleMatchCount ? 'badge-blue' : 'badge-gray'}">${scheduleMatchCount} ô khớp</span>
          </div>
          <button type="button" class="btn btn-ghost btn-xs" data-clear-global-search="1">Xóa lọc</button>
        `;
      }
    }

    container.innerHTML = `<table class="schedule-table">${thead}<tbody>${tbodyRows}${offSlotRow}</tbody></table>`;
  }

  function clearDragVisuals() {
    const table = $('#schedule-grid-container .schedule-table');
    if (table) table.classList.remove('is-drag-active');
    $$('#panel-schedule .is-dragging').forEach((el) => el.classList.remove('is-dragging'));
    $$('#panel-schedule .drop-over-move, #panel-schedule .drop-over-swap').forEach((el) => {
      el.classList.remove('drop-over-move', 'drop-over-swap');
    });
  }

  function resolveDropAction(drag, targetEl) {
    if (!drag || !targetEl) return null;
    const dropSlot = targetEl.dataset.dropSlot;
    const dropState = targetEl.dataset.dropState;
    const dropChannel = targetEl.dataset.dropChannel || drag.channel;
    const dropSlug = targetEl.dataset.dropSlug || '';
    const dropLabel = targetEl.dataset.dropLabel || '';
    if (!dropSlot || dropChannel !== drag.channel) return null;
    if (drag.slot && dropSlot === drag.slot && (!dropSlug || dropSlug === drag.slug)) return null;

    if (dropState === 'empty') {
      return {
        action: drag.kind === 'scheduled' ? 'reschedule' : 'schedule',
        channel: dropChannel,
        slug: drag.slug,
        label: drag.label,
        fromSlot: drag.slot || null,
        targetSlot: dropSlot,
      };
    }
    if (dropState === 'scheduled' && drag.kind === 'scheduled' && dropSlug && dropSlug !== drag.slug) {
      return {
        action: 'swap',
        channel: dropChannel,
        slug: drag.slug,
        label: drag.label,
        fromSlot: drag.slot || null,
        targetSlug: dropSlug,
        targetLabel: dropLabel,
        targetSlot: dropSlot,
      };
    }
    return null;
  }

  async function executeScheduleDrop(move, {allowSameProduct = false} = {}) {
    if (!move || app.scheduleBusy) return;

    // Optional AI Agent mode: delegate fully to `/dang-video` skill in Live Console
    if (app.scheduleDragMode === 'agent') {
      const forceFlag = allowSameProduct ? ' --allow-same-product' : '';
      let args = '';
      if (move.action === 'swap') {
        args = `hoán đổi giờ đăng giữa ${move.slug} và ${move.targetSlug} trên kênh ${move.channel} (swap ${move.slug} ${move.targetSlug} --channel ${move.channel}${forceFlag})`;
      } else if (move.action === 'reschedule') {
        args = `dời lịch video ${move.slug} trên kênh ${move.channel} sang lúc ${move.targetSlot} (reschedule ${move.slug} --channel ${move.channel} --at "${move.targetSlot}"${forceFlag})`;
      } else {
        args = `lên lịch video ${move.slug} lên kênh ${move.channel} vào lúc ${move.targetSlot} (schedule ${move.slug} --channel ${move.channel} --at "${move.targetSlot}"${forceFlag})`;
      }
      await runSkill('dang-video', args);
      return;
    }

    app.scheduleBusy = true;
    const busyEls = [
      move.fromSlot ? $(`#schedule-grid-container [data-drag-slug="${CSS.escape(move.slug)}"]`) : null,
      $(`#schedule-grid-container [data-drop-slot="${CSS.escape(move.targetSlot)}"]`),
    ].filter(Boolean);
    busyEls.forEach((el) => el.classList.add('is-moving'));

    const actionText = move.action === 'swap'
      ? `Đang hoán đổi ${move.fromSlot?.slice(11) || ''} ↔ ${move.targetSlot.slice(11)} lên Zernio…`
      : `Đang dời lịch sang ${move.targetSlot} trên Zernio…`;
    toast(actionText, 'info');

    try {
      const res = await fetch('/api/schedule/move', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          action: move.action,
          channel: move.channel,
          slug: move.slug,
          targetSlot: move.targetSlot,
          targetSlug: move.targetSlug || undefined,
          allowSameProduct,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409 && data.canForce) {
          openModal('Xung đột luật cách ngày sản phẩm', `
            <div class="quality-banner warn" style="margin-bottom:12px">${esc(data.error)}</div>
            <p class="muted">Luật mặc định giữ cùng một sản phẩm cách nhau tối thiểu <strong>${esc(app.state?.config?.productGapDays ?? 7)} ngày</strong> để tránh TikTok đánh trùng nội dung. Bạn vẫn muốn thực hiện thay đổi này chứ?</p>
            <div class="action-row" style="justify-content:flex-end;margin-top:14px">
              <button type="button" class="btn btn-ghost" data-close-modal>Hủy</button>
              <button type="button" class="btn btn-primary" id="btn-force-schedule-move">Vẫn dời (--allow-same-product)</button>
            </div>
          `);
          $('#btn-force-schedule-move')?.addEventListener('click', () => {
            closeModal();
            executeScheduleDrop(move, {allowSameProduct: true});
          });
          return;
        }
        throw new Error(data.error || `Lỗi HTTP ${res.status}`);
      }

      const okMsg = move.action === 'swap'
        ? `✔ Đã hoán đổi: ${move.fromSlot || move.slug} ⇄ ${move.targetSlot}`
        : `✔ Đã cập nhật lịch → ${move.targetSlot}`;
      toast(okMsg, 'ok');
      await refreshState({keepSkillEditor: true});
    } catch (err) {
      toast(`✖ Không điều chỉnh được lịch: ${err.message}`, 'err');
    } finally {
      busyEls.forEach((el) => el.classList.remove('is-moving'));
      app.scheduleBusy = false;
    }
  }

  function openSlotDrawer(cell, channelId) {
    const chId = channelId || cell.channel || activeChannelGrid()?.channel?.id || '';
    const stLabel = STATE_LABELS[cell.state] || cell.state;
    const statusBadgeClass = {
      published: 'badge-green',
      scheduled: 'badge-blue',
      draft: 'badge-amber',
      publishing: 'badge-amber',
      proposed: 'badge-purple',
      failed: 'badge-red',
      empty: 'badge-gray',
      past_empty: 'badge-gray',
    }[cell.state] || 'badge-gray';

    $('#drawer-eyebrow').textContent = `Kênh ${chId} · ${cell.slot}`;
    $('#drawer-title').textContent = cell.productName || cell.title || `Slot ${cell.slot}`;

    const readyVideos = (app.state?.videos ?? []).filter((v) => v.ready && !v.publishedStatus);
    const hasPost = ['published', 'scheduled', 'draft', 'publishing', 'failed'].includes(cell.state);
    const isProposed = cell.state === 'proposed';
    const isEmpty = cell.state === 'empty' || cell.state === 'past_empty';

    const hashtags = cell.hashtags ?? [];
    const extraTags = cell.extraHashtags ?? [];
    const fullCaptionWithTags = cell.caption
      ? (hashtags.length && !cell.caption.includes('#') ? `${cell.caption}\n\n${hashtags.join(' ')}` : cell.caption)
      : '';

    const bodyHtml = [];
    bodyHtml.push(`
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <span class="badge ${statusBadgeClass}">${esc(stLabel)}</span>
        ${cell.draft ? '<span class="badge badge-amber">Nháp TikTok</span>' : ''}
        ${cell.state === 'published' ? (cell.cartAttached ? '<span class="badge badge-green">Đã gắn giỏ</span>' : '<span class="badge badge-amber">Chưa gắn giỏ</span>') : ''}
        ${cell.videoSlug ? `<code title="Video slug">${esc(cell.videoSlug)}</code>` : ''}
      </div>
    `);

    if (cell.error) {
      bodyHtml.push(`<div class="quality-banner err">Lỗi nền tảng: ${esc(cell.error)}</div>`);
    }

    if (hasPost || isProposed) {
      bodyHtml.push(`
        <div class="detail-section">
          <div class="detail-section-title">Thông tin bài &amp; Sản phẩm</div>
          <div><strong>Tiêu đề video:</strong> ${esc(cell.title || '—')}</div>
          <div><strong>Sản phẩm:</strong> ${esc(cell.productFullName || cell.productName || '—')}</div>
          <div class="action-row" style="margin-top:4px">
            ${cell.tiktokUrl && cell.productLink ? `<button type="button" class="btn btn-primary btn-xs" data-copy-and-open-url="${esc(cell.tiktokUrl)}" data-copy-and-open-text="${esc(cell.productLink)}">Copy link + Mở TikTok</button>` : (cell.tiktokUrl ? `<a class="btn btn-secondary btn-xs" href="${esc(cell.tiktokUrl)}" target="_blank" rel="noopener">Mở bài TikTok</a>` : '')}
            ${cell.productLink ? `<button type="button" class="btn btn-secondary btn-xs" data-copy-text="${esc(cell.productLink)}" data-copy-label="link sản phẩm">Copy link SP</button>` : ''}
            ${cell.productId ? `<button type="button" class="btn btn-secondary btn-xs" data-copy-text="${esc(cell.productId)}" data-copy-label="ID sản phẩm">Copy ID</button>` : ''}
            ${cell.productFullName || cell.productName ? `<button type="button" class="btn btn-ghost btn-xs" data-copy-text="${esc(cell.productFullName || cell.productName)}" data-copy-label="tên sản phẩm">Copy tên SP</button>` : ''}
            ${cell.productLink ? `<a class="btn btn-ghost btn-xs" href="${esc(cell.productLink)}" target="_blank" rel="noopener">Mở Shop</a>` : ''}
          </div>
        </div>
      `);

      bodyHtml.push(`
        <div class="detail-section">
          <div class="detail-section-title">Caption &amp; Hashtags</div>
          <div class="caption-box">${esc(fullCaptionWithTags || '(Chưa có caption)')}</div>
          ${hashtags.length ? `<div class="tags-wrap">${hashtags.map((t) => `<span class="tag-chip">${esc(t)}</span>`).join('')}</div>` : ''}
          ${extraTags.length ? `<div class="muted-xs">Hashtag gợi ý thêm tay: <code>${esc(extraTags.join(' '))}</code></div>` : ''}
          <div class="action-row">
            <button type="button" class="btn btn-primary btn-xs" data-copy-text="${esc(fullCaptionWithTags)}" data-copy-label="caption">Copy Caption</button>
            ${hashtags.length ? `<button type="button" class="btn btn-secondary btn-xs" data-copy-text="${esc(hashtags.join(' '))}" data-copy-label="hashtag">Copy Hashtag</button>` : ''}
            ${extraTags.length ? `<button type="button" class="btn btn-ghost btn-xs" data-copy-text="${esc(extraTags.join(' '))}" data-copy-label="hashtag gợi ý">Copy tag thêm</button>` : ''}
          </div>
        </div>
      `);
    }

    // Skill Actions section (ALL go via /dang-video!)
    const actionButtons = [];
    if (isProposed && cell.videoSlug) {
      actionButtons.push(`<button type="button" class="btn btn-primary" data-drawer-skill="dang-video" data-drawer-args="lên lịch video ${esc(cell.videoSlug)} lên kênh ${esc(chId)} vào lúc ${esc(cell.slot)}">Lên lịch video đề xuất vào ${esc(cell.slot)}</button>`);
    }
    if (isEmpty || isProposed) {
      if (readyVideos.length) {
        actionButtons.push(`
          <div class="detail-section" style="margin-top:4px">
            <div class="detail-section-title">Chọn video sẵn sàng xếp vào slot ${esc(cell.slot)}</div>
            <select id="drawer-pick-video" class="input">
              ${readyVideos.map((v) => `<option value="${esc(v.slug)}">${esc(v.productName)} — ${esc(v.title)}</option>`).join('')}
            </select>
            <button type="button" class="btn btn-primary btn-sm" id="drawer-schedule-picked" data-slot="${esc(cell.slot)}" data-channel="${esc(chId)}">Xếp vào ${esc(cell.slot)}</button>
          </div>
        `);
      } else {
        actionButtons.push('<div class="muted-xs">Chưa có video sẵn sàng trong máy. Vào tab Sản phẩm để chạy <code>/lam-video-aff</code>.</div>');
      }
      actionButtons.push(`<button type="button" class="btn btn-secondary" data-drawer-skill="dang-video" data-drawer-args="lên lịch tự động các video sẵn sàng vào slot trống của kênh ${esc(chId)}">Lên lịch tự động các slot trống</button>`);
    }
    if (cell.state === 'published' && !cell.cartAttached) {
      actionButtons.push(`<button type="button" class="btn btn-success" data-quick-cart-slug="${esc(cell.videoSlug)}" data-quick-cart-channel="${esc(chId)}" data-close-drawer-after="1">Đánh dấu đã gắn giỏ</button>`);
    } else if (cell.state === 'published' && cell.cartAttached) {
      actionButtons.push(`<button type="button" class="btn btn-ghost btn-sm" data-quick-cart-slug="${esc(cell.videoSlug)}" data-quick-cart-channel="${esc(chId)}" data-quick-cart-undo="1" data-close-drawer-after="1">Bỏ đánh dấu đã gắn giỏ</button>`);
    }
    if (cell.state === 'failed') {
      actionButtons.push(`<button type="button" class="btn btn-primary" data-drawer-skill="dang-video" data-drawer-args="đăng lại (retry) bài ${esc(cell.videoSlug)} trên kênh ${esc(chId)}">Đăng lại bài bị lỗi</button>`);
    }
    if (hasPost) {
      actionButtons.push(`<button type="button" class="btn btn-secondary" data-drawer-skill="dang-video" data-drawer-args="cập nhật trạng thái (status) từ Zernio cho kênh ${esc(chId)}">Đồng bộ trạng thái Zernio</button>`);
    }
    if (cell.state === 'scheduled' || cell.state === 'failed') {
      actionButtons.push(`<button type="button" class="btn btn-danger-outline" data-drawer-skill="dang-video" data-drawer-args="hủy bài ${esc(cell.videoSlug)} trên kênh ${esc(chId)} (cancel)">Hủy bài này</button>`);
    }

    bodyHtml.push(`
      <div class="detail-section">
        <div class="detail-section-title">Thao tác qua Skill <code>/dang-video</code></div>
        <div class="action-stack">${actionButtons.join('')}</div>
      </div>
    `);

    $('#drawer-body').innerHTML = bodyHtml.join('');
    $('#drawer-overlay').classList.remove('hidden');
    $('#slot-drawer').classList.remove('hidden');
  }

  function closeDrawer() {
    $('#drawer-overlay').classList.add('hidden');
    $('#slot-drawer').classList.add('hidden');
  }

  // ---------------------------------------------------------------------------
  // TAB 3: PRODUCTS
  // ---------------------------------------------------------------------------

  function productMatchesFilter(p, filter) {
    if (filter === 'all') return true;
    if (filter === 'researched') return p.status === 'researched';
    if (filter === 'rejected') return p.status === 'rejected';
    if (filter === 'pending') return p.status === 'new' || p.status === 'fetched';
    if (filter === 'error') return p.status === 'error' || p.status === 'captcha';
    return true;
  }

  function renderProducts() {
    const all = app.state.products ?? [];
    const minRating = app.state.config?.minRating ?? 4.3;

    // Update filter counts
    for (const f of ['all', 'researched', 'rejected', 'pending', 'error']) {
      const el = $(`[data-count="${f}"]`);
      if (el) el.textContent = all.filter((p) => productMatchesFilter(p, f)).length;
    }

    const q = app.productSearch.trim();
    const filtered = all.filter((p) => {
      if (!productMatchesFilter(p, app.productFilter)) return false;
      if (!q) return true;
      return matchesSearch([p.shortName, p.fullName, p.title, p.slug, p.productId, p.category, p.shopName, p.statusLabel], q);
    });

    const grid = $('#products-grid');
    if (!filtered.length) {
      grid.innerHTML = '<div class="empty-box" style="grid-column:1/-1">Không tìm thấy sản phẩm phù hợp. Dán link TikTok Shop vào khung trên để chạy <code>/them-link</code>.</div>';
      return;
    }

    grid.innerHTML = filtered.map((p) => {
      const lowRating = p.rating != null && Number(p.rating) < minRating;
      const stBadge = {
        researched: 'badge-green',
        rejected: 'badge-red',
        fetched: 'badge-blue',
        new: 'badge-gray',
        captcha: 'badge-amber',
        error: 'badge-red',
      }[p.status] || 'badge-gray';

      const thumb = p.thumbUrl
        ? `<img class="product-thumb" src="${esc(p.thumbUrl)}" alt="${esc(p.shortName)}" loading="lazy" />`
        : `<div class="product-thumb-placeholder">${ICONS.box}</div>`;

      const ratingChip = p.rating != null
        ? `<span class="${lowRating ? 'metric-rating-low' : 'metric-rating-ok'}" title="${lowRating ? `Thấp hơn chuẩn ${minRating}★` : 'Đạt chuẩn sao'}">★ ${esc(p.rating)}</span>`
        : '<span class="muted">★ —</span>';

      const qualityBanner = p.quality?.errors?.length
        ? `<div class="quality-banner err">${esc(p.quality.errors.join(' · '))}</div>`
        : p.quality?.warnings?.length
          ? `<div class="quality-banner warn">${esc(p.quality.warnings.join(' · '))}</div>`
          : '';

      return `
        <article class="product-card ${p.status === 'rejected' || lowRating ? 'is-rejected' : ''}" data-product-slug="${esc(p.slug)}">
          <div class="product-top">
            ${thumb}
            <div class="product-info">
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                <span class="badge ${stBadge}">${esc(p.statusLabel)}</span>
                ${p.category ? `<span class="badge badge-gray">${esc(p.category)}</span>` : ''}
              </div>
              <div class="product-title" title="${esc(p.title)}">${q ? highlightMatch(p.shortName, q) : esc(p.shortName)}</div>
              <div class="product-full" title="${esc(p.title)}">${q ? highlightMatch(p.title, q) : esc(p.title)}</div>
            </div>
          </div>

          <div class="product-metrics">
            <span class="metric-price">${esc(p.price || 'Chưa rõ giá')}</span>
            ${ratingChip}
            <span>${formatNumber(p.reviewCount)} đánh giá</span>
            <span>${formatNumber(p.soldCount)} bán</span>
            <span>${p.videoCount} video</span>
            <span title="Ảnh sạch / tổng ảnh">${p.cleanImagesCount}/${p.totalImages} ảnh</span>
          </div>

          ${qualityBanner}

          <div class="product-actions">
            <button type="button" class="btn btn-primary btn-xs" data-open-create-video="${esc(p.slug)}">Tạo video</button>
            <button type="button" class="btn btn-secondary btn-xs" data-open-research="${esc(p.slug)}" ${p.hasResearch ? '' : 'title="Chưa có file research.md"'}>Research</button>
            ${p.affiliateUrl ? `<button type="button" class="btn btn-secondary btn-xs" data-copy-text="${esc(p.affiliateUrl)}" data-copy-label="link sản phẩm">Copy link</button>` : ''}
            ${p.productId ? `<button type="button" class="btn btn-ghost btn-xs" data-copy-text="${esc(p.productId)}" data-copy-label="ID sản phẩm" title="#${esc(p.productId)}">ID</button>` : ''}
            ${p.affiliateUrl ? `<a class="btn btn-ghost btn-xs" href="${esc(p.affiliateUrl)}" target="_blank" rel="noopener">Shop ↗</a>` : ''}
            <button type="button" class="btn btn-danger-outline btn-xs product-delete-btn" data-delete-product="${esc(p.slug)}" title="Xoá sản phẩm">Xoá</button>
          </div>
        </article>
      `;
    }).join('');
  }

  async function quickMarkCart({slug, channel, undo = false, closeDrawerAfter = false, btn = null}) {
    if (!slug || !channel) return;
    const origText = btn?.textContent;
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Đang lưu…';
    }
    try {
      const data = await api('/api/schedule/cart', {
        method: 'POST',
        body: JSON.stringify({slug, channel, undo}),
      });
      if (closeDrawerAfter) closeDrawer();
      toast(data.message || (undo ? 'Đã bỏ đánh dấu gắn giỏ' : 'Đã đánh dấu gắn giỏ hàng'), 'ok');
      await refreshState({keepSkillEditor: true});
    } catch (err) {
      toast(err.message, 'err');
      if (btn) {
        btn.disabled = false;
        btn.textContent = origText;
      }
    }
  }

  async function quickSyncSchedule(channel) {
    toast('Đang đồng bộ bài đăng từ Zernio…', 'info');
    try {
      const data = await api('/api/schedule/sync', {
        method: 'POST',
        body: JSON.stringify({channel}),
      });
      toast(data.message || 'Đã đồng bộ xong từ Zernio', 'ok');
      await refreshState({keepSkillEditor: true});
    } catch (err) {
      toast(`Đồng bộ Zernio lỗi: ${err.message}`, 'err');
    }
  }

  function openDeleteProductModal(slug) {
    const p = (app.state?.products ?? []).find((x) => x.slug === slug);
    const title = p?.shortName || p?.title || slug;
    const warnVideos = p?.videoCount > 0
      ? `<div class="quality-banner warn">Sản phẩm này đang có <strong>${p.videoCount} video</strong> liên quan trong lịch sử (lịch đăng đã lên Zernio sẽ không bị xoá).</div>`
      : '';
    openModal('Xoá sản phẩm', `
      <div class="detail-section">
        <div>Bạn có chắc muốn xoá sản phẩm <strong>${esc(title)}</strong>?</div>
        <div class="muted-xs">Slug: <code>${esc(slug)}</code> · Xoá khỏi <code>products.json</code> và thư mục <code>products/${esc(slug)}/</code>.</div>
        ${warnVideos}
        <div class="action-row" style="justify-content:flex-end;margin-top:8px">
          <button type="button" class="btn btn-ghost btn-sm" data-close-modal="1">Huỷ</button>
          <button type="button" class="btn btn-danger btn-sm" id="modal-confirm-delete-product" data-slug="${esc(slug)}">Xác nhận xoá</button>
        </div>
      </div>
    `);
  }

  async function executeDeleteProduct(slug, btn = null) {
    if (!slug) return;
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Đang xoá…';
    }
    try {
      const data = await api(`/api/products/${encodeURIComponent(slug)}`, {method: 'DELETE'});
      closeModal();
      toast(data.message || `Đã xoá sản phẩm ${slug}`, 'ok');
      await refreshState({keepSkillEditor: true});
    } catch (err) {
      toast(`Xoá thất bại: ${err.message}`, 'err');
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Xác nhận xoá';
      }
    }
  }

  async function openResearchModal(slug) {
    openModal(`research.md · ${slug}`, '<div class="muted">Đang đọc research.md…</div>');
    try {
      const data = await api(`/api/products/${encodeURIComponent(slug)}/research`);
      if (!data.exists) {
        $('#modal-body').innerHTML = `
          <div class="empty-box">
            <p>Sản phẩm <code>${esc(slug)}</code> chưa có file <code>research.md</code>.</p>
            <button type="button" class="btn btn-primary btn-sm" id="modal-run-research" data-slug="${esc(slug)}">Chạy /them-link để phân tích</button>
          </div>
        `;
      } else {
        $('#modal-body').innerHTML = `
          <div class="action-row" style="justify-content:flex-end">
            <button type="button" class="btn btn-secondary btn-xs" data-copy-text="${esc(data.content)}" data-copy-label="research.md">Copy Markdown</button>
          </div>
          <div class="md-view">${renderSimpleMarkdown(data.content)}</div>
        `;
      }
    } catch (err) {
      $('#modal-body').innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
    }
  }

  function openCreateVideoModal(slug) {
    const product = (app.state.products ?? []).find((p) => p.slug === slug);
    const cfg = app.state.config ?? {};
    const chars = app.state.characters ?? [];
    const styles = cfg.styles ?? ['lifestyle', 'hai_huoc', 'pov', 'drama', 'cam_xuc', 'cinematic', 'motion', 'tvc', 'chot_don'];
    const defaultProvider = cfg.defaultProvider || 'muse';

    const warnHtml = product?.quality?.errors?.length
      ? `<div class="quality-banner err">⚠ Lưu ý: ${esc(product.quality.errors.join(' · '))}. Skill /lam-video-aff sẽ từ chối nếu sản phẩm không đạt chuẩn trừ khi bạn xác nhận rõ.</div>`
      : '';

    const html = `
      ${warnHtml}
      <form id="create-video-form" class="form-grid" data-slug="${esc(slug)}">
        <div class="form-field full">
          <label class="field-label">Sản phẩm</label>
          <div class="caption-box"><strong>${esc(product?.shortName || slug)}</strong> <span class="muted">(${esc(slug)})</span></div>
        </div>
        <div class="form-field">
          <label class="field-label" for="cv-character">Nhân vật</label>
          <select id="cv-character" class="input">
            <option value="auto">Tự động (auto)</option>
            ${chars.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.id)} · ${esc(c.gender || '')})</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label class="field-label" for="cv-style">Phong cách (style)</label>
          <select id="cv-style" class="input">
            <option value="auto">Tự động (auto)</option>
            ${styles.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label class="field-label" for="cv-provider">Nguồn tạo clip (provider)</label>
          <select id="cv-provider" class="input">
            <option value="muse" ${defaultProvider === 'muse' ? 'selected' : ''}>Muse (clip 10s · không watermark)</option>
            <option value="flow" ${defaultProvider === 'flow' ? 'selected' : ''}>Google Flow (clip 15s · dùng credit)</option>
          </select>
        </div>
        <div class="form-field">
          <label class="field-label" for="cv-duration">Thời lượng</label>
          <select id="cv-duration" class="input"></select>
        </div>
        <div class="form-field full">
          <label class="field-label" for="cv-note">Yêu cầu thêm cho kịch bản (tuỳ chọn)</label>
          <input id="cv-note" class="input" type="text" placeholder="Ví dụ: tập trung nhấn mạnh giá hời, hook thật nhanh…" />
        </div>
        <div class="form-field full action-row" style="justify-content:flex-end;margin-top:6px">
          <button type="button" class="btn btn-ghost" data-close-modal>Hủy</button>
          <button type="submit" class="btn btn-primary">▶ Chạy /lam-video-aff</button>
        </div>
      </form>
    `;

    openModal(`Tạo video qua /lam-video-aff`, html);

    const syncDurations = () => {
      const prov = $('#cv-provider').value;
      const list = prov === 'muse' ? (cfg.museDurations || [10, 20, 30]) : (cfg.flowDurations || [15, 30]);
      const def = prov === 'muse' ? 20 : 15;
      $('#cv-duration').innerHTML = list.map((d) => `<option value="${d}" ${d === def ? 'selected' : ''}>${d} giây</option>`).join('');
    };
    syncDurations();
    $('#cv-provider').addEventListener('change', syncDurations);
  }

  function openBatchVideoModal() {
    const cfg = app.state.config ?? {};
    const chars = app.state.characters ?? [];
    const defaultProvider = cfg.defaultProvider || 'muse';
    const html = `
      <form id="batch-video-form" class="form-grid">
        <div class="form-field">
          <label class="field-label" for="bv-count">Số lượng video</label>
          <input id="bv-count" class="input" type="number" min="1" max="20" value="3" />
        </div>
        <div class="form-field">
          <label class="field-label" for="bv-character">Nhân vật</label>
          <select id="bv-character" class="input">
            <option value="auto">Tự động xoay vòng (auto)</option>
            ${chars.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.id)})</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label class="field-label" for="bv-provider">Nguồn clip</label>
          <select id="bv-provider" class="input">
            <option value="muse" ${defaultProvider === 'muse' ? 'selected' : ''}>Muse</option>
            <option value="flow" ${defaultProvider === 'flow' ? 'selected' : ''}>Google Flow</option>
          </select>
        </div>
        <div class="form-field">
          <label class="field-label" for="bv-duration">Thời lượng</label>
          <select id="bv-duration" class="input">
            <option value="20" selected>20 giây</option>
            <option value="10">10 giây</option>
            <option value="15">15 giây</option>
            <option value="30">30 giây</option>
          </select>
        </div>
        <div class="form-field full">
          <label class="field-label" for="bv-note">Ghi chú thêm</label>
          <input id="bv-note" class="input" type="text" placeholder="Ví dụ: ưu tiên sản phẩm đạt chuẩn chưa có video…" />
        </div>
        <div class="form-field full action-row" style="justify-content:flex-end">
          <button type="button" class="btn btn-ghost" data-close-modal>Hủy</button>
          <button type="submit" class="btn btn-primary">▶ Chạy /lam-nhieu-video-aff</button>
        </div>
      </form>
    `;
    openModal('Làm lô video qua /lam-nhieu-video-aff', html);
  }

  // ---------------------------------------------------------------------------
  // TAB 4: VIDEOS
  // ---------------------------------------------------------------------------

  function videoMatchesFilter(v, filter) {
    if (filter === 'all') return true;
    if (filter === 'unscheduled') return v.ready && !v.publishedStatus;
    if (filter === 'scheduled') return Boolean(v.publishedStatus);
    if (filter === 'issues') return (v.dialogueIssues?.length ?? 0) > 0;
    return true;
  }

  function renderVideos() {
    const all = app.state.videos ?? [];
    for (const f of ['all', 'unscheduled', 'scheduled', 'issues']) {
      const el = $(`[data-vcount="${f}"]`);
      if (el) el.textContent = all.filter((v) => videoMatchesFilter(v, f)).length;
    }

    const q = app.videoSearch.trim();
    const filtered = all.filter((v) => {
      if (!videoMatchesFilter(v, app.videoFilter)) return false;
      if (!q) return true;
      return matchesSearch([v.title, v.slug, v.productName, v.product, v.character, v.style, v.hookText, v.caption], q);
    });

    const grid = $('#videos-grid');
    if (!filtered.length) {
      grid.innerHTML = '<div class="empty-box" style="grid-column:1/-1">Không có video nào trong <code>videos/</code> khớp bộ lọc (lưu ý: video đã đăng lên Zernio có thể đã được dọn tự động theo <code>cleanupAfterPublish</code>).</div>';
      return;
    }

    grid.innerHTML = filtered.map((v) => {
      const statusBadge = v.publishedStatus
        ? `<span class="badge badge-green">${esc(STATE_LABELS[v.publishedStatus] || v.publishedStatus)}</span>`
        : v.ready
          ? '<span class="badge badge-blue">Sẵn sàng đăng</span>'
          : '<span class="badge badge-amber">Chưa ghép xong</span>';

      return `
        <article class="video-card">
          <div class="video-thumb-wrap" data-open-video="${esc(v.slug)}">
            ${v.thumbnailUrl ? `<img src="${esc(v.thumbnailUrl)}" alt="${esc(v.title)}" loading="lazy" />` : ''}
            <div class="video-thumb-overlay">
              <div class="video-badges-top">
                ${statusBadge}
                ${v.style ? `<span class="badge badge-gray">${esc(v.style)}</span>` : ''}
                ${v.character ? `<span class="badge badge-purple">${esc(v.character)}</span>` : ''}
                ${v.provider ? `<span class="badge badge-gray">${esc(v.provider)}</span>` : ''}
                ${v.seconds ? `<span class="badge badge-gray">${v.seconds}s</span>` : ''}
              </div>
              <div class="video-hook">${v.hookText ? formatHookText(v.hookText) : '▶ Xem chi tiết'}</div>
            </div>
          </div>

          <div class="video-body">
            <div class="video-title">${q ? highlightMatch(v.title, q) : esc(v.title)}</div>
            <div class="muted-xs">${q ? highlightMatch(v.productName, q) : esc(v.productName)}</div>
            <div class="video-caption-preview">${esc(v.captionText || v.caption || '(Chưa có caption)')}</div>
            ${v.dialogueIssues?.length ? `<div class="quality-banner err">Lỗi thoại: ${esc(v.dialogueIssues.join('; '))}</div>` : ''}
            <div class="video-actions">
              <button type="button" class="btn btn-secondary btn-xs" data-open-video="${esc(v.slug)}">Xem &amp; Soát</button>
              <button type="button" class="btn btn-ghost btn-xs" data-copy-text="${esc(v.captionText || v.caption)}" data-copy-label="caption">Caption</button>
              <button type="button" class="btn btn-primary btn-xs" data-schedule-video="${esc(v.slug)}">Lên lịch</button>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  function openVideoModal(slug) {
    const v = (app.state.videos ?? []).find((x) => x.slug === slug);
    if (!v) return;
    const chId = activeChannelGrid()?.channel?.id || 'vukaykhampha';
    const tags = v.mergedHashtags?.length ? v.mergedHashtags : (v.hashtags ?? []);
    const fullCaption = v.captionText || v.caption || '';

    const html = `
      <div class="video-modal-grid">
        <div>
          <div class="segmented" style="margin-bottom:8px" id="vm-media-tabs">
            <button type="button" class="seg-btn active" data-vm-view="video">Video</button>
            ${v.checkUrl ? '<button type="button" class="seg-btn" data-vm-view="check">check.jpg</button>' : ''}
            ${v.thumbnailUrl ? '<button type="button" class="seg-btn" data-vm-view="thumb">Ảnh bìa</button>' : ''}
          </div>
          <div id="vm-view-video">
            ${v.videoUrl
              ? `<video class="video-player" controls playsinline preload="metadata" src="${esc(v.videoUrl)}" ${v.thumbnailUrl ? `poster="${esc(v.thumbnailUrl)}"` : ''}></video>`
              : '<div class="empty-box">Chưa có file video.mp4</div>'}
          </div>
          <div id="vm-view-check" class="hidden">
            ${v.checkUrl ? `<img class="preview-img" src="${esc(v.checkUrl)}" alt="check.jpg" />` : ''}
          </div>
          <div id="vm-view-thumb" class="hidden">
            ${v.thumbnailUrl ? `<img class="preview-img" src="${esc(v.thumbnailUrl)}" alt="thumbnail.jpg" />` : ''}
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:12px">
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            ${v.style ? `<span class="badge badge-blue">${esc(v.style)}</span>` : ''}
            ${v.character ? `<span class="badge badge-purple">${esc(v.character)}</span>` : ''}
            ${v.provider ? `<span class="badge badge-gray">${esc(v.provider)}</span>` : ''}
            ${v.seconds ? `<span class="badge badge-gray">${v.seconds}s</span>` : ''}
          </div>
          <div>
            <div class="field-label">Tiêu đề &amp; Hook</div>
            <div><strong>${esc(v.title)}</strong></div>
            ${v.hookText ? `<div class="muted-xs" style="margin-top:2px">Hook: ${esc(v.hookText)}</div>` : ''}
          </div>
          <div class="detail-section">
            <div class="detail-section-title">Caption &amp; Hashtags</div>
            <div class="caption-box">${esc(fullCaption || '(Trống)')}</div>
            ${tags.length ? `<div class="tags-wrap">${tags.map((t) => `<span class="tag-chip">${esc(t)}</span>`).join('')}</div>` : ''}
            <div class="action-row">
              <button type="button" class="btn btn-secondary btn-xs" data-copy-text="${esc(fullCaption)}" data-copy-label="caption">Copy Caption</button>
              ${tags.length ? `<button type="button" class="btn btn-ghost btn-xs" data-copy-text="${esc(tags.join(' '))}" data-copy-label="hashtag">Copy Hashtags</button>` : ''}
            </div>
          </div>

          <form id="modal-schedule-video-form" class="detail-section" data-slug="${esc(v.slug)}" data-channel="${esc(chId)}">
            <div class="detail-section-title">Lên lịch đăng qua <code>/dang-video</code></div>
            <input id="msv-at" class="input" type="text" placeholder='Giờ cụ thể tuỳ chọn (vd: 2026-12-06 19:30) — để trống để tự xếp slot kế tiếp' />
            <button type="submit" class="btn btn-primary btn-sm">Lên lịch bài này</button>
          </form>
        </div>
      </div>
    `;
    openModal(v.title, html);

    $('#vm-media-tabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-vm-view]');
      if (!btn) return;
      const view = btn.dataset.vmView;
      $$('#vm-media-tabs .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      ['video', 'check', 'thumb'].forEach((k) => {
        const el = $(`#vm-view-${k}`);
        if (el) el.classList.toggle('hidden', k !== view);
      });
    });
  }

  // ---------------------------------------------------------------------------
  // TAB 5: SKILLS & DIRECT SKILL.MD EDITOR
  // ---------------------------------------------------------------------------

  function renderSkillsDirectory({keepSkillEditor = true} = {}) {
    const skills = app.state.skills ?? [];
    const q = app.skillSearch.trim().toLowerCase();
    const filtered = skills.filter((s) =>
      !q || s.name.toLowerCase().includes(q) || (s.description || '').toLowerCase().includes(q),
    );

    const listEl = $('#skill-list');
    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty-box">Không thấy skill nào trong <code>.agents/skills/</code>.</div>';
      return;
    }

    listEl.innerHTML = filtered.map((s) => `
      <button type="button" class="skill-item ${s.name === app.selectedSkillName ? 'active' : ''}" data-select-skill="${esc(s.name)}">
        <div class="skill-item-top">
          <span class="skill-item-name">/${esc(s.name)}</span>
          <span class="badge ${s.claudeLinked ? 'badge-green' : 'badge-amber'}" title="${s.claudeLinked ? 'Đã symlink .claude/skills' : 'Chưa symlink .claude/skills (vẫn chạy được qua đường dẫn SKILL.md)'}">
            ${s.claudeLinked ? 'linked' : 'agents'}
          </span>
        </div>
        <div class="skill-item-desc">${esc(s.description || '(Chưa có mô tả)')}</div>
      </button>
    `).join('');

    if (!app.selectedSkillName && skills.length) {
      selectSkill(skills[0].name);
    } else if (app.selectedSkillName && !keepSkillEditor) {
      selectSkill(app.selectedSkillName);
    }
  }

  async function selectSkill(name) {
    if (app.skillDirty && app.selectedSkillName && app.selectedSkillName !== name) {
      if (!window.confirm(`Skill /${app.selectedSkillName} có thay đổi chưa lưu. Bỏ thay đổi và chuyển sang /${name}?`)) {
        return;
      }
    }
    app.selectedSkillName = name;
    renderSkillsDirectory({keepSkillEditor: true});

    try {
      const {skill} = await api(`/api/skills/${encodeURIComponent(name)}`);
      $('#skill-selected-name').textContent = `/${skill.name}`;
      $('#skill-selected-desc').textContent = skill.description || '';
      const linkBadge = $('#skill-link-badge');
      linkBadge.className = `badge ${skill.claudeLinked ? 'badge-green' : 'badge-amber'}`;
      linkBadge.textContent = skill.claudeLinked ? 'linked' : 'agents';

      $('#skill-selected-meta').innerHTML = `
        <span><code>${esc(skill.filePath)}</code></span>
        <span>Cập nhật: ${esc(formatDateTime(skill.updatedAt))}</span>
        <span>${formatNumber(skill.size)} bytes</span>
      `;
      $('#skill-run-btn').textContent = `Chạy /${skill.name}`;
      $('#skill-run-args').value = '';

      // Presets
      const presets = SKILL_PRESETS[skill.name] ?? [];
      $('#skill-presets').innerHTML = presets.map((p) =>
        `<button type="button" class="preset-chip" data-fill-args="${esc(p.args)}">${esc(p.label)}</button>`,
      ).join('');

      app.selectedSkillOriginal = skill.content;
      app.skillDirty = false;
      $('#skill-editor').value = skill.content;
      $('#skill-dirty-badge').classList.add('hidden');
      $('#skill-save-error').classList.add('hidden');
      updateEditorStats();
    } catch (err) {
      toast(`Không đọc được skill /${name}: ${err.message}`, 'err');
    }
  }

  function updateEditorStats() {
    const val = $('#skill-editor').value;
    const lines = val ? val.split('\n').length : 0;
    $('#skill-editor-stats').textContent = `${lines} dòng · ${val.length} ký tự`;
    app.skillDirty = val !== app.selectedSkillOriginal;
    $('#skill-dirty-badge').classList.toggle('hidden', !app.skillDirty);
  }

  async function saveSelectedSkill() {
    if (!app.selectedSkillName) return;
    const content = $('#skill-editor').value;
    const errBox = $('#skill-save-error');
    errBox.classList.add('hidden');
    const btn = $('#skill-save-btn');
    btn.disabled = true;
    try {
      const {skill} = await api(`/api/skills/${encodeURIComponent(app.selectedSkillName)}`, {
        method: 'PUT',
        body: JSON.stringify({content}),
      });
      app.selectedSkillOriginal = skill.content;
      app.skillDirty = false;
      $('#skill-editor').value = skill.content;
      updateEditorStats();
      toast(`Đã lưu /${skill.name} — có hiệu lực ngay cho mọi lần chạy tiếp theo!`, 'ok');
      await refreshState({keepSkillEditor: true});
    } catch (err) {
      errBox.textContent = `✖ ${err.message}`;
      errBox.classList.remove('hidden');
      toast(err.message, 'err');
    } finally {
      btn.disabled = false;
    }
  }

  function renderJobsHistory() {
    const jobs = app.state.jobs ?? [];
    const el = $('#jobs-history-list');
    if (!jobs.length) {
      el.innerHTML = '<div class="empty-box">Chưa có phiên chạy skill nào.</div>';
      return;
    }
    el.innerHTML = `
      <table class="jobs-table">
        <thead>
          <tr>
            <th>Trạng thái</th>
            <th>Skill</th>
            <th>Đối số</th>
            <th>Bắt đầu</th>
            <th>Thời gian</th>
            <th>Log</th>
          </tr>
        </thead>
        <tbody>
          ${jobs.slice(0, 20).map((j) => {
            const stClass = j.status === 'done' ? 'badge-green' : j.status === 'running' ? 'badge-blue' : j.status === 'stopped' ? 'badge-amber' : 'badge-red';
            return `
              <tr data-open-job="${esc(j.id)}">
                <td><span class="badge ${stClass}">${esc(j.status)}</span></td>
                <td class="mono"><strong>/${esc(j.skill)}</strong></td>
                <td style="max-width:300px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(j.args)}">${esc(j.args || '—')}</td>
                <td>${esc(formatDateTime(j.startedAt))}</td>
                <td class="mono">${esc(formatDuration(j.startedAt, j.endedAt))}</td>
                <td>${j.logCount} dòng</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
  }

  // ---------------------------------------------------------------------------
  // Modal Helpers
  // ---------------------------------------------------------------------------

  function openModal(title, bodyHtml) {
    $('#modal-title').textContent = title;
    $('#modal-body').innerHTML = bodyHtml;
    $('#modal-overlay').classList.remove('hidden');
    $('#app-modal').classList.remove('hidden');
  }

  function closeModal() {
    const video = $('#app-modal video');
    if (video) video.pause();
    $('#modal-overlay').classList.add('hidden');
    $('#app-modal').classList.add('hidden');
  }

  function switchTab(tabName) {
    app.activeTab = tabName;
    $$('.tab-btn').forEach((btn) => {
      const on = btn.dataset.tab === tabName;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.dataset.panel === tabName);
    });
  }

  // ---------------------------------------------------------------------------
  // Event Wiring
  // ---------------------------------------------------------------------------

  function bindEvents() {
    // Tabs
    $$('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Global product search bar
    const globalSearchInput = $('#global-product-search');
    const globalSearchClear = $('#global-search-clear');
    const globalSearchWrap = $('#global-search-wrap');
    if (globalSearchInput) {
      globalSearchInput.addEventListener('focus', () => {
        openGlobalSearchDropdown();
      });
      globalSearchInput.addEventListener('blur', () => {
        syncGlobalSearchChrome();
      });
      globalSearchInput.addEventListener('input', (e) => {
        setGlobalSearch(e.target.value, {openDropdown: true, syncCurrentTab: true});
      });
      globalSearchInput.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (!app.globalSearchOpen) openGlobalSearchDropdown();
          moveGlobalSearchHighlight(1);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (!app.globalSearchOpen) openGlobalSearchDropdown();
          moveGlobalSearchHighlight(-1);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          const items = $$('#global-search-dropdown .gs-item');
          const active = app.globalSearchActiveIdx >= 0 ? items[app.globalSearchActiveIdx] : items[0];
          if (active) {
            activateGlobalSearchItem(active);
          } else if (app.globalSearch.trim()) {
            jumpToProductCard(null, app.globalSearch.trim());
          }
        } else if (e.key === 'Escape') {
          e.preventDefault();
          if (app.globalSearchOpen) {
            closeGlobalSearchDropdown();
          } else if (app.globalSearch) {
            clearGlobalSearch();
          }
          globalSearchInput.blur();
        }
      });
    }
    globalSearchClear?.addEventListener('click', () => {
      clearGlobalSearch({focus: true});
    });
    document.addEventListener('mousedown', (e) => {
      if (app.globalSearchOpen && globalSearchWrap && !globalSearchWrap.contains(e.target)) {
        closeGlobalSearchDropdown();
      }
    });

    // Header actions
    $('#refresh-btn').addEventListener('click', async () => {
      await refreshState({keepSkillEditor: true});
      toast('Đã làm mới dữ liệu từ ổ đĩa', 'ok');
    });
    $('#jobs-status-btn').addEventListener('click', () => openConsole(!app.consoleExpanded));
    $('#goto-schedule-btn').addEventListener('click', () => switchTab('schedule'));

    // Quick actions on Overview
    $('#quick-actions').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const chId = activeChannelGrid()?.channel?.id || 'vukaykhampha';
      switch (btn.dataset.action) {
        case 'quick-add-link':
          switchTab('products');
          $('#add-link-input')?.focus();
          break;
        case 'quick-batch-video':
          openBatchVideoModal();
          break;
        case 'quick-auto-schedule':
          runSkill('dang-video', `lên lịch tự động các video sẵn sàng vào các slot trống của kênh ${chId}`);
          break;
        case 'quick-sync-status':
          runSkill('dang-video', `cập nhật trạng thái từ Zernio (status) cho kênh ${chId}`);
          break;
        case 'quick-flow-accounts':
          runSkill('tai-khoan-flow', 'kiểm tra danh sách tài khoản Flow và số credit còn lại');
          break;
        case 'quick-open-skills':
          switchTab('skills');
          break;
      }
    });

    // Schedule controls
    $('#schedule-channel-select').addEventListener('change', (e) => {
      app.selectedChannelId = e.target.value;
      renderOverview();
      renderSchedule();
    });
    $('#schedule-days-group').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-days]');
      if (!btn) return;
      app.scheduleDays = Number(btn.dataset.days) || 7;
      $$('#schedule-days-group .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      await refreshState({keepSkillEditor: true});
    });
    $('#btn-sched-auto').addEventListener('click', () => {
      const chId = activeChannelGrid()?.channel?.id || 'vukaykhampha';
      runSkill('dang-video', `lên lịch tự động vào các slot trống cho kênh ${chId}`);
    });
    $('#btn-sched-status').addEventListener('click', () => {
      const chId = activeChannelGrid()?.channel?.id || 'vukaykhampha';
      quickSyncSchedule(chId);
    });
    $('#btn-sched-reschedule').addEventListener('click', () => {
      const chId = activeChannelGrid()?.channel?.id || 'vukaykhampha';
      runSkill('dang-video', `dời lịch các bài đang chờ (reschedule) theo cấu hình khung giờ hiện tại của kênh ${chId}`);
    });

    // Add link form (/them-link)
    $('#add-link-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const raw = $('#add-link-input').value.trim();
      const note = $('#add-link-note').value.trim();
      if (!raw) {
        toast('Hãy dán ít nhất 1 link TikTok Shop trước khi chạy /them-link', 'err');
        return;
      }
      const links = raw.split(/\s+/).filter(Boolean).join(' ');
      const args = note ? `${links} --note "${note}"` : links;
      await runSkill('them-link', args);
      $('#add-link-input').value = '';
      $('#add-link-note').value = '';
    });

    // Product filters
    $('#product-status-filters').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-filter]');
      if (!btn) return;
      app.productFilter = btn.dataset.filter;
      $$('#product-status-filters .filter-pill').forEach((b) => b.classList.toggle('active', b === btn));
      renderProducts();
    });
    $('#product-search').addEventListener('input', (e) => {
      app.productSearch = e.target.value;
      renderProducts();
    });

    // Video filters
    $('#video-status-filters').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-filter]');
      if (!btn) return;
      app.videoFilter = btn.dataset.filter;
      $$('#video-status-filters .filter-pill').forEach((b) => b.classList.toggle('active', b === btn));
      renderVideos();
    });
    $('#video-search').addEventListener('input', (e) => {
      app.videoSearch = e.target.value;
      renderVideos();
    });
    $('#btn-videos-schedule-all').addEventListener('click', () => {
      const chId = activeChannelGrid()?.channel?.id || 'vukaykhampha';
      runSkill('dang-video', `lên lịch tự động các video sẵn sàng cho kênh ${chId}`);
    });

    // Skills controls
    $('#skill-search').addEventListener('input', (e) => {
      app.skillSearch = e.target.value;
      renderSkillsDirectory({keepSkillEditor: true});
    });
    $('#reload-skills-btn').addEventListener('click', async () => {
      await refreshState({keepSkillEditor: false});
      toast('Đã đọc lại toàn bộ SKILL.md từ ổ đĩa', 'ok');
    });
    $('#skill-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-select-skill]');
      if (btn) selectSkill(btn.dataset.selectSkill);
    });
    $('#skill-presets').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-fill-args]');
      if (!btn) return;
      $('#skill-run-args').value = btn.dataset.fillArgs;
      $('#skill-run-args').focus();
    });
    $('#skill-run-btn').addEventListener('click', () => {
      if (!app.selectedSkillName) return;
      runSkill(app.selectedSkillName, $('#skill-run-args').value.trim());
    });
    $('#skill-run-args').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && app.selectedSkillName) {
        e.preventDefault();
        runSkill(app.selectedSkillName, $('#skill-run-args').value.trim());
      }
    });
    $('#skill-editor').addEventListener('input', updateEditorStats);
    $('#skill-revert-btn').addEventListener('click', () => {
      $('#skill-editor').value = app.selectedSkillOriginal;
      $('#skill-save-error').classList.add('hidden');
      updateEditorStats();
    });
    $('#skill-save-btn').addEventListener('click', saveSelectedSkill);

    // Console drawer controls
    $('#console-bar').addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      openConsole(!app.consoleExpanded);
    });
    $('#console-toggle-btn').addEventListener('click', () => openConsole(!app.consoleExpanded));
    $('#console-stop-btn').addEventListener('click', async () => {
      if (!app.activeJobId) return;
      try {
        await api(`/api/jobs/${encodeURIComponent(app.activeJobId)}/stop`, {method: 'POST'});
        toast('Đã gửi lệnh dừng skill', 'info');
      } catch (err) {
        toast(err.message, 'err');
      }
    });
    $('#console-copy-btn').addEventListener('click', () => {
      const text = app.activeJobLogs.map((l) => l.text).join('\n');
      copyText(text, 'log Console');
    });
    $('#console-jobs-strip').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-job-id]');
      if (btn) connectJobStream(btn.dataset.jobId);
    });
    $('#console-output').addEventListener('scroll', (e) => {
      const el = e.target;
      app.consoleAutoScroll = el.scrollHeight - el.scrollTop - el.clientHeight < 36;
    });

    // Close drawer / modal
    $('#drawer-close').addEventListener('click', closeDrawer);
    $('#drawer-overlay').addEventListener('click', closeDrawer);
    $('#modal-close').addEventListener('click', closeModal);
    $('#modal-overlay').addEventListener('click', closeModal);
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const input = $('#global-product-search');
        if (input) {
          input.focus();
          input.select();
          openGlobalSearchDropdown();
        }
        return;
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = (document.activeElement?.tagName || '').toLowerCase();
        if (!['input', 'textarea', 'select'].includes(tag) && !document.activeElement?.isContentEditable) {
          e.preventDefault();
          const input = $('#global-product-search');
          if (input) {
            input.focus();
            input.select();
            openGlobalSearchDropdown();
          }
          return;
        }
      }
      if (e.key === 'Escape') {
        closeGlobalSearchDropdown();
        closeDrawer();
        closeModal();
      }
    });

    // Schedule drag mode toggle
    $('#schedule-drag-mode-group')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-drag-mode]');
      if (!btn) return;
      app.scheduleDragMode = btn.dataset.dragMode === 'agent' ? 'agent' : 'fast';
      $$('#schedule-drag-mode-group .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      toast(
        app.scheduleDragMode === 'fast'
          ? 'Chế độ kéo thả nhanh (~1s trực tiếp qua publish.mjs)'
          : 'Chế độ kéo thả qua AI Agent (/dang-video)',
        'info',
      );
    });

    // Drag & Drop rescheduling on Schedule panel (grid + off-slot + ready tray)
    const schedPanel = $('#panel-schedule');
    if (schedPanel) {
      schedPanel.addEventListener('dragstart', (e) => {
        const src = e.target.closest('[data-drag-slug]');
        if (!src || app.scheduleBusy) {
          e.preventDefault();
          return;
        }
        const payload = {
          kind: src.dataset.dragKind || 'scheduled',
          slug: src.dataset.dragSlug,
          slot: src.dataset.dragSlot || '',
          label: src.dataset.dragLabel || src.dataset.dragSlug,
          channel: src.dataset.dragChannel || activeChannelGrid()?.channel?.id || '',
        };
        app.dragPayload = payload;
        try {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('application/json', JSON.stringify(payload));
          e.dataTransfer.setData('text/plain', payload.slug);
        } catch {
          // Ignore browsers with restricted dataTransfer
        }
        src.classList.add('is-dragging');
        const table = $('#schedule-grid-container .schedule-table');
        if (table) table.classList.add('is-drag-active');
      });

      schedPanel.addEventListener('dragover', (e) => {
        if (!app.dragPayload) return;
        const target = e.target.closest('[data-drop-slot]');
        if (!target) return;
        const move = resolveDropAction(app.dragPayload, target);
        if (!move) return;
        e.preventDefault();
        try {
          e.dataTransfer.dropEffect = 'move';
        } catch {
          // Ignore
        }
        const cls = move.action === 'swap' ? 'drop-over-swap' : 'drop-over-move';
        if (!target.classList.contains(cls)) {
          $$('#panel-schedule .drop-over-move, #panel-schedule .drop-over-swap').forEach((el) => {
            if (el !== target) el.classList.remove('drop-over-move', 'drop-over-swap');
          });
          target.classList.add(cls);
        }
      });

      schedPanel.addEventListener('dragleave', (e) => {
        const target = e.target.closest('[data-drop-slot]');
        if (!target) return;
        if (e.relatedTarget && target.contains(e.relatedTarget)) return;
        target.classList.remove('drop-over-move', 'drop-over-swap');
      });

      schedPanel.addEventListener('drop', (e) => {
        if (!app.dragPayload) return;
        const target = e.target.closest('[data-drop-slot]');
        const move = resolveDropAction(app.dragPayload, target);
        clearDragVisuals();
        app.dragPayload = null;
        app.dragJustEndedAt = Date.now();
        if (!move) return;
        e.preventDefault();
        executeScheduleDrop(move);
      });

      schedPanel.addEventListener('dragend', () => {
        clearDragVisuals();
        app.dragPayload = null;
        app.dragJustEndedAt = Date.now();
      });
    }

    // Delegated clicks across dynamic panels, drawers & modals
    document.addEventListener('click', (e) => {
      if (Date.now() - app.dragJustEndedAt < 250 && e.target.closest('#panel-schedule')) {
        return;
      }
      const gotoTabEl = e.target.closest('[data-goto-tab]');
      if (gotoTabEl) {
        switchTab(gotoTabEl.dataset.gotoTab);
        return;
      }

      const clearGlobalBtn = e.target.closest('[data-clear-global-search]');
      if (clearGlobalBtn) {
        clearGlobalSearch();
        return;
      }

      const gsOpenTabBtn = e.target.closest('[data-gs-open-tab]');
      if (gsOpenTabBtn) {
        const targetTab = gsOpenTabBtn.dataset.gsOpenTab;
        const q = app.globalSearch.trim();
        closeGlobalSearchDropdown();
        if (targetTab === 'products') {
          app.productFilter = 'all';
          $$('#product-status-filters .filter-pill').forEach((b) => b.classList.toggle('active', b.dataset.filter === 'all'));
          app.productSearch = q;
          const ps = $('#product-search');
          if (ps) ps.value = q;
          switchTab('products');
          renderProducts();
        } else if (targetTab === 'videos') {
          app.videoFilter = 'all';
          $$('#video-status-filters .filter-pill').forEach((b) => b.classList.toggle('active', b.dataset.filter === 'all'));
          app.videoSearch = q;
          const vs = $('#video-search');
          if (vs) vs.value = q;
          switchTab('videos');
          renderVideos();
        } else {
          switchTab(targetTab);
        }
        return;
      }

      const gsAddLinkBtn = e.target.closest('[data-gs-add-link]');
      if (gsAddLinkBtn) {
        closeGlobalSearchDropdown();
        switchTab('products');
        $('#add-link-input')?.focus();
        return;
      }

      // Close dropdown when clicking action buttons inside a search item (create video / research / quick cart / open TikTok)
      if (app.globalSearchOpen && e.target.closest('.gs-actions button')) {
        if (!e.target.closest('[data-copy-text]')) {
          closeGlobalSearchDropdown();
        }
      }

      const gsItem = e.target.closest('.gs-item');
      if (gsItem && !e.target.closest('.gs-actions button, .gs-actions a')) {
        activateGlobalSearchItem(gsItem);
        return;
      }

      const copyOpenBtn = e.target.closest('[data-copy-and-open-url]');
      if (copyOpenBtn) {
        e.stopPropagation();
        const url = copyOpenBtn.dataset.copyAndOpenUrl;
        const text = copyOpenBtn.dataset.copyAndOpenText || '';
        if (text) copyText(text, 'link sản phẩm');
        if (url) window.open(url, '_blank', 'noopener');
        return;
      }

      const copyBtn = e.target.closest('[data-copy-text]');
      if (copyBtn) {
        e.stopPropagation();
        copyText(copyBtn.dataset.copyText, copyBtn.dataset.copyLabel || 'Nội dung');
        return;
      }

      const copyCartBatchBtn = e.target.closest('#btn-copy-cart-batch, [data-copy-cart-channel]');
      if (copyCartBatchBtn) {
        const chFilter = copyCartBatchBtn.dataset.copyCartChannel || '';
        const q = app.globalSearch.trim();
        const items = [...(app.state?.scheduleGrid?.needsCart ?? [])]
          .filter((it) => !chFilter || it.channel === chFilter)
          .filter((it) => !q || matchesSearch([it.productName, it.productFullName, it.title, it.productId, it.videoSlug, it.slot], q))
          .sort((a, b) => String(b.slot ?? '').localeCompare(String(a.slot ?? '')));
        if (!items.length) {
          toast('Không có bài nào chưa gắn giỏ để copy', 'info');
          return;
        }
        copyText(buildCartBatchText(items), `danh sách ${items.length} bài cần gắn giỏ`);
        return;
      }

      const toggleCartHelperBtn = e.target.closest('[data-toggle-cart-helper]');
      if (toggleCartHelperBtn) {
        app.cartHelperCollapsed = !app.cartHelperCollapsed;
        renderScheduleCartHelper(activeChannelGrid()?.channel);
        return;
      }

      const expandOverviewCartBtn = e.target.closest('[data-expand-overview-cart]');
      if (expandOverviewCartBtn) {
        app.overviewCartShowAll = expandOverviewCartBtn.dataset.expandOverviewCart === '1';
        renderOverview();
        return;
      }

      const expandCartAllBtn = e.target.closest('[data-expand-cart-all]');
      if (expandCartAllBtn) {
        app.cartHelperShowAll = expandCartAllBtn.dataset.expandCartAll === '1';
        renderScheduleCartHelper(activeChannelGrid()?.channel);
        return;
      }

      const quickSyncBtn = e.target.closest('[data-quick-sync]');
      if (quickSyncBtn) {
        const chId = activeChannelGrid()?.channel?.id || 'vukaykhampha';
        quickSyncSchedule(chId);
        return;
      }

      const quickCartBtn = e.target.closest('[data-quick-cart-slug]');
      if (quickCartBtn) {
        quickMarkCart({
          slug: quickCartBtn.dataset.quickCartSlug,
          channel: quickCartBtn.dataset.quickCartChannel,
          undo: quickCartBtn.dataset.quickCartUndo === '1',
          closeDrawerAfter: quickCartBtn.dataset.closeDrawerAfter === '1',
          btn: quickCartBtn,
        });
        return;
      }

      const delProdBtn = e.target.closest('[data-delete-product]');
      if (delProdBtn) {
        openDeleteProductModal(delProdBtn.dataset.deleteProduct);
        return;
      }

      const confirmDelBtn = e.target.closest('#modal-confirm-delete-product');
      if (confirmDelBtn) {
        executeDeleteProduct(confirmDelBtn.dataset.slug, confirmDelBtn);
        return;
      }

      const closeModalBtn = e.target.closest('[data-close-modal]');
      if (closeModalBtn) {
        closeModal();
        return;
      }

      // Needs cart mark button
      const cartBtn = e.target.closest('[data-mark-cart]');
      if (cartBtn) {
        const item = app.state?.scheduleGrid?.needsCart?.[Number(cartBtn.dataset.markCart)];
        if (item) {
          runSkill('dang-video', `đánh dấu đã gắn giỏ hàng (cart ${item.videoSlug} --channel ${item.channel})`);
        }
        return;
      }

      // Open slot drawer (regular slot)
      const slotBtn = e.target.closest('[data-open-slot]');
      if (slotBtn) {
        const chId = slotBtn.dataset.channel;
        const slot = slotBtn.dataset.openSlot;
        const grid = (app.state?.scheduleGrid?.channels ?? []).find((g) => g.channel.id === chId) ?? activeChannelGrid();
        if (!grid) return;
        for (const row of grid.rows) {
          const found = row.cells.find((c) => c.slot === slot);
          if (found) {
            openSlotDrawer(found, chId);
            return;
          }
        }
        return;
      }

      // Open off-slot post drawer
      const offBtn = e.target.closest('[data-open-offslot]');
      if (offBtn) {
        const chId = offBtn.dataset.channel;
        const [day, idxStr] = offBtn.dataset.openOffslot.split(':');
        const grid = (app.state?.scheduleGrid?.channels ?? []).find((g) => g.channel.id === chId) ?? activeChannelGrid();
        const col = grid?.offSlotDays?.find((d) => d.day === day);
        const item = col?.items?.[Number(idxStr)];
        if (item) openSlotDrawer(item, chId);
        return;
      }

      // Drawer skill button
      const drawerSkill = e.target.closest('[data-drawer-skill]');
      if (drawerSkill) {
        closeDrawer();
        runSkill(drawerSkill.dataset.drawerSkill, drawerSkill.dataset.drawerArgs || '');
        return;
      }

      // Drawer picked video schedule button
      const pickBtn = e.target.closest('#drawer-schedule-picked');
      if (pickBtn) {
        const slug = $('#drawer-pick-video')?.value;
        if (slug) {
          closeDrawer();
          runSkill('dang-video', `lên lịch video ${slug} lên kênh ${pickBtn.dataset.channel} vào lúc ${pickBtn.dataset.slot}`);
        }
        return;
      }

      // Product actions
      const researchBtn = e.target.closest('[data-open-research]');
      if (researchBtn) {
        openResearchModal(researchBtn.dataset.openResearch);
        return;
      }
      const runResBtn = e.target.closest('#modal-run-research');
      if (runResBtn) {
        closeModal();
        runSkill('them-link', `phân tích và viết research.md cho sản phẩm ${runResBtn.dataset.slug}`);
        return;
      }
      const createVidBtn = e.target.closest('[data-open-create-video]');
      if (createVidBtn) {
        openCreateVideoModal(createVidBtn.dataset.openCreateVideo);
        return;
      }

      // Video actions
      const openVidBtn = e.target.closest('[data-open-video]');
      if (openVidBtn) {
        openVideoModal(openVidBtn.dataset.openVideo);
        return;
      }
      const schedVidBtn = e.target.closest('[data-schedule-video]');
      if (schedVidBtn) {
        const chId = activeChannelGrid()?.channel?.id || 'vukaykhampha';
        runSkill('dang-video', `lên lịch video ${schedVidBtn.dataset.scheduleVideo} lên kênh ${chId}`);
        return;
      }

      // Job history row
      const jobRow = e.target.closest('[data-open-job]');
      if (jobRow) {
        openConsole(true);
        connectJobStream(jobRow.dataset.openJob);
      }
    });

    // Modal form submissions
    document.addEventListener('submit', (e) => {
      if (e.target.id === 'create-video-form') {
        e.preventDefault();
        const slug = e.target.dataset.slug;
        const character = $('#cv-character').value;
        const style = $('#cv-style').value;
        const provider = $('#cv-provider').value;
        const duration = $('#cv-duration').value;
        const note = $('#cv-note').value.trim();
        const parts = [slug];
        if (style !== 'auto') parts.push(`style ${style}`);
        parts.push(`${duration}s`);
        if (character !== 'auto') parts.push(`nhân vật ${character}`);
        parts.push(`provider ${provider}`);
        if (note) parts.push(`— ${note}`);
        closeModal();
        runSkill('lam-video-aff', parts.join(' '));
        return;
      }

      if (e.target.id === 'batch-video-form') {
        e.preventDefault();
        const count = $('#bv-count').value || '3';
        const character = $('#bv-character').value;
        const provider = $('#bv-provider').value;
        const duration = $('#bv-duration').value;
        const note = $('#bv-note').value.trim();
        const parts = [`làm ${count} video`, `${duration}s`, `provider ${provider}`];
        if (character !== 'auto') parts.push(`nhân vật ${character}`);
        if (note) parts.push(`— ${note}`);
        closeModal();
        runSkill('lam-nhieu-video-aff', parts.join(' '));
        return;
      }

      if (e.target.id === 'modal-schedule-video-form') {
        e.preventDefault();
        const slug = e.target.dataset.slug;
        const chId = e.target.dataset.channel;
        const at = $('#msv-at').value.trim();
        const args = at
          ? `lên lịch video ${slug} lên kênh ${chId} vào lúc ${at}`
          : `lên lịch video ${slug} lên kênh ${chId}`;
        closeModal();
        runSkill('dang-video', args);
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Active Job Elapsed Timer
  // ---------------------------------------------------------------------------

  function startJobTimer() {
    const tick = () => {
      if (app.activeJobMeta?.status === 'running') {
        const el = $('#console-timer');
        if (el) el.textContent = formatDuration(app.activeJobMeta.startedAt, null);
      }
    };
    tick();
    app.timerInterval = setInterval(tick, 1000);
  }

  // ---------------------------------------------------------------------------
  // Bootstrap
  // ---------------------------------------------------------------------------

  bindEvents();
  startJobTimer();
  refreshState({keepSkillEditor: false});
})();
