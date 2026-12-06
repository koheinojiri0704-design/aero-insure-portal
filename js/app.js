(() => {
  const STORAGE_KEYS = {
    theme: 'aero_insure_theme_v1',
    compare: 'aero_insure_compare_v1',
    watchedPeople: 'aero_insure_watched_people_v1'
  };

  const state = {
    activeTab: 'morning',
    companies: [],
    news: [],
    incidents: [],
    peopleMoves: [],
    msigDeep: null,
    msigNews: [],
    earningsUpdates: [],
    marketPulse: null,
    newsCategory: 'all',
    newsQuery: '',
    onlyHighImpact: false,
    onlyEarningsNews: false,
    incidentFilter: 'all',
    incidentJpFilter: 'all',
    incidentQuery: '',
    peopleDomain: 'all',
    peopleQuery: '',
    onlyWatchedPeople: false,
    msigSection: 'all',
    companyGroup: 'all',
    companySort: 'cr',
    compareIds: ['tokio-marine', 'ms-ad', 'sompo'],
    rankingMode: 'cr',
    mapSelectedId: 'ms-ad',
    watchedPeople: {},
    modalCompanyId: null,
    modalIncidentId: null
  };

  function loadStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore quota errors in private mode
    }
  }

  function applyTheme(theme) {
    const t = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    const sun = document.getElementById('theme-icon-sun');
    const moon = document.getElementById('theme-icon-moon');
    if (sun && moon) {
      sun.style.display = t === 'dark' ? 'none' : 'block';
      moon.style.display = t === 'dark' ? 'block' : 'none';
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', t === 'dark' ? '#0B1220' : '#0C2D48');
    }
    saveStorage(STORAGE_KEYS.theme, t);
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2600);
  }

  async function fetchJson(url) {
    let res = await fetch(url, { cache: 'no-store' }).catch(() => null);
    if (!res || !res.ok) {
      res = await fetch(url).catch(() => null);
    }
    if (!res || !res.ok) {
      throw new Error(`HTTP ${res ? res.status : 'network error'} on ${url}`);
    }
    return res.json();
  }

  async function loadAllData() {
    const [companiesData, newsData, incidentsData, peopleData, msigDeepData, msigNewsData, updatesData, pulseData] = await Promise.all([
      fetchJson('./data/companies.json'),
      fetchJson('./data/news.json'),
      fetchJson('./data/incidents.json').catch(() => []),
      fetchJson('./data/people_moves.json').catch(() => []),
      fetchJson('./data/msig_deep.json').catch(() => null),
      fetchJson('./data/msig_news.json').catch(() => []),
      fetchJson('./data/earnings_updates.json').catch(() => []),
      fetchJson('./data/market_pulse.json').catch(() => null)
    ]);

    state.companies = companiesData;
    state.news = newsData;
    state.incidents = incidentsData;
    state.peopleMoves = peopleData;
    state.msigDeep = msigDeepData;
    state.msigNews = msigNewsData;
    state.earningsUpdates = updatesData;
    state.marketPulse = pulseData;

    const badgeText = document.getElementById('last-updated-text');
    if (badgeText && state.marketPulse?.lastUpdatedJst) {
      badgeText.textContent = state.marketPulse.lastUpdatedJst;
    }
  }

  function updateCompareDock() {
    const dock = document.getElementById('compare-dock');
    const countEl = document.getElementById('compare-count');
    const chipsEl = document.getElementById('compare-dock-chips');
    if (!dock || !countEl || !chipsEl) return;

    const show = state.compareIds.length > 0 && state.activeTab === 'earnings';
    dock.hidden = !show;
    countEl.textContent = String(state.compareIds.length);
    chipsEl.innerHTML = state.compareIds
      .map((id) => {
        const c = state.companies.find((x) => x.id === id);
        return c ? `<span class="dock-chip">${c.name}</span>` : '';
      })
      .join('');
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.nav-tab[data-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    const isAnalytics = ['earnings', 'compare', 'rankings'].includes(tabName);
    document.querySelectorAll('.mobile-tab[data-tab]').forEach((btn) => {
      if (btn.dataset.analyticsGroup === 'true') {
        btn.classList.toggle('active', isAnalytics);
      } else {
        btn.classList.toggle('active', btn.dataset.tab === tabName);
      }
    });
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openCompanyModal(companyId) {
    const comp = state.companies.find((c) => c.id === companyId);
    if (!comp) return;
    closeIncidentModal();
    state.modalCompanyId = companyId;
    const color = window.AeroCharts.getBrandColor(comp);
    document.getElementById('modal-company-group').textContent = comp.groupLabel;
    document.getElementById('modal-company-title').innerHTML = `<span class="brand-dot" style="background:${color};margin-right:6px;"></span>${comp.name}（${comp.englishName}）`;
    document.getElementById('modal-company-sub').textContent = `${comp.hq} · ${comp.ticker} · ${comp.latestPeriod}`;
    document.getElementById('modal-company-body').innerHTML = window.AeroRenderers.renderCompanyModalBody(comp, state);
    document.getElementById('company-modal').hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeCompanyModal() {
    state.modalCompanyId = null;
    const el = document.getElementById('company-modal');
    if (el) el.hidden = true;
    if (!state.modalIncidentId) {
      document.body.style.overflow = '';
    }
  }

  function openIncidentModal(incidentId) {
    const inc = state.incidents.find((i) => i.id === incidentId);
    if (!inc) return;
    closeCompanyModal();
    state.modalIncidentId = incidentId;
    document.getElementById('modal-incident-badges').innerHTML = `
      <span class="sev-badge sev-${inc.severity}">${inc.severityLabel}</span>
      <span class="jp-cov-badge jp-${inc.japanCoverageStatus}">${inc.japanCoverageLabel}</span>
      <span class="reg-pill">${inc.registration}</span>
    `;
    document.getElementById('modal-incident-title').textContent = inc.title;
    document.getElementById('modal-incident-sub').textContent = `${inc.date} · ${inc.aircraftModel} · ${inc.location}`;
    document.getElementById('modal-incident-body').innerHTML = window.AeroRenderers.renderIncidentModalBody(inc, state);
    document.getElementById('incident-modal').hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeIncidentModal() {
    state.modalIncidentId = null;
    const el = document.getElementById('incident-modal');
    if (el) el.hidden = true;
    if (!state.modalCompanyId) {
      document.body.style.overflow = '';
    }
  }

  function openPwaModal() {
    document.getElementById('pwa-modal').hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closePwaModal() {
    document.getElementById('pwa-modal').hidden = true;
    document.body.style.overflow = '';
  }

  function toggleCompareId(id) {
    const idx = state.compareIds.indexOf(id);
    if (idx >= 0) {
      state.compareIds.splice(idx, 1);
    } else {
      if (state.compareIds.length >= 4) {
        showToast('横比較は最大4社まで選択できます');
        return;
      }
      state.compareIds.push(id);
    }
    saveStorage(STORAGE_KEYS.compare, state.compareIds);
    render();
    if (state.modalCompanyId) {
      openCompanyModal(state.modalCompanyId);
    }
  }

  function toggleWatchPerson(personId) {
    if (state.watchedPeople[personId]) {
      delete state.watchedPeople[personId];
      showToast('人物ウォッチを解除しました');
    } else {
      state.watchedPeople[personId] = { savedAt: new Date().toISOString().slice(0, 10) };
      showToast('人物ウォッチに登録しました ★');
    }
    saveStorage(STORAGE_KEYS.watchedPeople, state.watchedPeople);
    render();
  }

  function render() {
    const container = document.getElementById('view-container');
    if (!container) return;

    if (state.activeTab === 'morning') {
      container.innerHTML = window.AeroRenderers.renderMorningView(state);
    } else if (state.activeTab === 'incidents') {
      container.innerHTML = window.AeroRenderers.renderIncidentsView(state);
    } else if (state.activeTab === 'people') {
      container.innerHTML = window.AeroRenderers.renderPeopleView(state);
    } else if (state.activeTab === 'msig') {
      container.innerHTML = window.AeroRenderers.renderMsigView(state);
    } else if (state.activeTab === 'earnings') {
      container.innerHTML = window.AeroRenderers.renderEarningsView(state);
    } else if (state.activeTab === 'compare') {
      container.innerHTML = window.AeroRenderers.renderCompareView(state);
    } else if (state.activeTab === 'rankings') {
      container.innerHTML = window.AeroRenderers.renderRankingsView(state);
    }

    updateCompareDock();
  }

  function bindGlobalEvents() {
    document.addEventListener('click', (e) => {
      const tabBtn = e.target.closest('[data-tab]');
      if (tabBtn) {
        switchTab(tabBtn.dataset.tab);
        return;
      }

      const openMsig = e.target.closest('[data-open-msig]');
      if (openMsig) {
        closeCompanyModal();
        closeIncidentModal();
        switchTab('msig');
        return;
      }

      const msigSec = e.target.closest('[data-msig-section]');
      if (msigSec) {
        state.msigSection = msigSec.dataset.msigSection;
        render();
        return;
      }

      const newsCat = e.target.closest('[data-news-cat]');
      if (newsCat) {
        state.newsCategory = newsCat.dataset.newsCat;
        render();
        return;
      }

      const incFilter = e.target.closest('[data-incident-filter]');
      if (incFilter) {
        state.incidentFilter = incFilter.dataset.incidentFilter;
        render();
        return;
      }

      const peopleDomain = e.target.closest('[data-people-domain]');
      if (peopleDomain) {
        state.peopleDomain = peopleDomain.dataset.peopleDomain;
        render();
        return;
      }

      const compGroup = e.target.closest('[data-company-group]');
      if (compGroup) {
        state.companyGroup = compGroup.dataset.companyGroup;
        render();
        return;
      }

      const openComp = e.target.closest('[data-open-company]');
      if (openComp) {
        openCompanyModal(openComp.dataset.openCompany);
        return;
      }

      const openInc = e.target.closest('[data-open-incident]');
      if (openInc) {
        openIncidentModal(openInc.dataset.openIncident);
        return;
      }

      const toggleComp = e.target.closest('[data-toggle-compare]');
      if (toggleComp) {
        toggleCompareId(toggleComp.dataset.toggleCompare);
        return;
      }

      const presetBtn = e.target.closest('[data-compare-preset]');
      if (presetBtn) {
        const preset = window.AeroRenderers.PRESETS.find((p) => p.id === presetBtn.dataset.comparePreset);
        if (preset) {
          state.compareIds = [...preset.ids];
          saveStorage(STORAGE_KEYS.compare, state.compareIds);
          if (state.activeTab !== 'compare') {
            switchTab('compare');
          } else {
            render();
          }
        }
        return;
      }

      const rankBtn = e.target.closest('[data-rank-mode]');
      if (rankBtn) {
        state.rankingMode = rankBtn.dataset.rankMode;
        render();
        return;
      }

      const bubble = e.target.closest('[data-bubble-id]');
      if (bubble) {
        state.mapSelectedId = bubble.dataset.bubbleId;
        render();
        return;
      }

      const watchBtn = e.target.closest('[data-toggle-watch-person]');
      if (watchBtn) {
        toggleWatchPerson(watchBtn.dataset.toggleWatchPerson);
        return;
      }

      if (e.target.id === 'btn-toggle-high-impact') {
        state.onlyHighImpact = !state.onlyHighImpact;
        render();
        return;
      }

      if (e.target.id === 'btn-toggle-earnings-news') {
        state.onlyEarningsNews = !state.onlyEarningsNews;
        render();
        return;
      }

      if (e.target.id === 'btn-toggle-watched-people') {
        state.onlyWatchedPeople = !state.onlyWatchedPeople;
        render();
        return;
      }

      if (e.target.id === 'btn-clear-compare') {
        state.compareIds = [];
        saveStorage(STORAGE_KEYS.compare, state.compareIds);
        render();
        return;
      }

      if (e.target.id === 'btn-go-compare') {
        switchTab('compare');
        return;
      }
    });

    document.addEventListener('input', (e) => {
      if (e.target.id === 'news-search-input') {
        const pos = e.target.selectionStart;
        state.newsQuery = e.target.value;
        render();
        const fresh = document.getElementById('news-search-input');
        if (fresh) {
          fresh.focus();
          fresh.setSelectionRange(pos, pos);
        }
      } else if (e.target.id === 'incident-search-input') {
        const pos = e.target.selectionStart;
        state.incidentQuery = e.target.value;
        render();
        const fresh = document.getElementById('incident-search-input');
        if (fresh) {
          fresh.focus();
          fresh.setSelectionRange(pos, pos);
        }
      } else if (e.target.id === 'people-search-input') {
        const pos = e.target.selectionStart;
        state.peopleQuery = e.target.value;
        render();
        const fresh = document.getElementById('people-search-input');
        if (fresh) {
          fresh.focus();
          fresh.setSelectionRange(pos, pos);
        }
      }
    });

    document.addEventListener('change', (e) => {
      if (e.target.id === 'company-sort-select') {
        state.companySort = e.target.value;
        render();
      } else if (e.target.id === 'incident-jp-select') {
        state.incidentJpFilter = e.target.value;
        render();
      }
    });

    document.getElementById('btn-theme-toggle')?.addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme');
      applyTheme(cur === 'dark' ? 'light' : 'dark');
      render();
      if (state.modalCompanyId) openCompanyModal(state.modalCompanyId);
    });
    document.getElementById('btn-pwa-guide')?.addEventListener('click', openPwaModal);
    document.getElementById('btn-close-modal')?.addEventListener('click', closeCompanyModal);
    document.getElementById('btn-close-incident-modal')?.addEventListener('click', closeIncidentModal);
    document.getElementById('btn-close-pwa-modal')?.addEventListener('click', closePwaModal);

    document.getElementById('company-modal')?.addEventListener('click', (e) => {
      if (e.target.id === 'company-modal') closeCompanyModal();
    });
    document.getElementById('incident-modal')?.addEventListener('click', (e) => {
      if (e.target.id === 'incident-modal') closeIncidentModal();
    });
    document.getElementById('pwa-modal')?.addEventListener('click', (e) => {
      if (e.target.id === 'pwa-modal') closePwaModal();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeCompanyModal();
        closeIncidentModal();
        closePwaModal();
      }
    });
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  async function init() {
    const savedTheme = loadStorage(STORAGE_KEYS.theme, 'light');
    applyTheme(savedTheme);
    state.watchedPeople = loadStorage(STORAGE_KEYS.watchedPeople, {});
    const savedCompare = loadStorage(STORAGE_KEYS.compare, null);
    if (Array.isArray(savedCompare) && savedCompare.length) {
      state.compareIds = savedCompare;
    }

    bindGlobalEvents();
    registerServiceWorker();

    try {
      await loadAllData();
      render();
    } catch (err) {
      const container = document.getElementById('view-container');
      if (container) {
        container.innerHTML = `<div class="empty-box">データの読み込みに失敗しました。再読み込みをお試しください。<br><small>${err.message}</small></div>`;
      }
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
