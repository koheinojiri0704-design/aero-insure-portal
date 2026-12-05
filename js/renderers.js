window.AeroRenderers = (() => {
  const CATEGORY_LABELS = {
    all: 'すべて',
    accidents: '事故・安全',
    airlines: 'エアライン・業績',
    oem_space: '機体・宇宙',
    reinsurance: '保険・再保険・ロイズ',
    people: '人物動向'
  };

  const GROUP_LABELS = {
    all: '全20社',
    domestic: '国内3メガ損保',
    global_direct: 'グローバル元受',
    reinsurer: '欧州4大再保険',
    lloyds: 'ロイズ市場',
    aerospace: '航空宇宙'
  };

  const PRESETS = [
    { id: 'domestic', label: '国内3メガ損保', ids: ['tokio-marine', 'ms-ad', 'sompo'] },
    { id: 'reinsurer', label: '欧州4大再保険', ids: ['munich-re', 'swiss-re', 'hannover-re', 'scor'] },
    { id: 'lloyds', label: 'ロイズ主要勢', ids: ['lloyds-market', 'beazley', 'hiscox', 'lancashire'] },
    { id: 'global_direct', label: '世界主要元受4社', ids: ['chubb', 'allianz', 'axa-xl', 'aig'] },
    { id: 'oems', label: 'Airbus vs Boeing', ids: ['airbus', 'boeing'] },
    { id: 'jp_air', label: 'ANA vs JAL', ids: ['ana', 'jal'] }
  ];

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderImpactMeter(score) {
    const n = Math.max(1, Math.min(5, Number(score || 3)));
    let bars = '';
    for (let i = 1; i <= 5; i++) {
      bars += `<span class="${i <= n ? 'filled' : ''}"></span>`;
    }
    return `
      <span class="impact-meter" title="市場影響度 ★${n}/5">
        <span>★${n}</span>
        <span class="impact-bars" aria-hidden="true">${bars}</span>
      </span>
    `;
  }

  function renderMorningView(state) {
    const pulse = state.marketPulse;
    const metrics = (pulse && pulse.metrics) || [];
    const irUpdates = state.earningsUpdates || [];

    const filtered = state.news.filter((item) => {
      if (state.newsCategory !== 'all' && item.category !== state.newsCategory) return false;
      if (state.onlyHighImpact && Number(item.impact || 0) < 4) return false;
      if (state.onlyEarningsNews && !item.isEarnings) return false;
      if (state.newsQuery.trim()) {
        const q = state.newsQuery.trim().toLowerCase();
        const hay = `${item.titleJa} ${item.titleEn || ''} ${(item.summaryLines || []).join(' ')} ${item.source}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const companyMap = Object.fromEntries(state.companies.map((c) => [c.id, c]));

    return `
      <section class="section-header">
        <div>
          <h2 class="section-title">航空宇宙 × 保険マーケット 朝刊ブリーフィング</h2>
          <p class="section-desc">通勤前5分で「事実・背景・市場示唆」を掴み、週次ネタ帳へワンタップ保存。${esc(pulse?.nextRunJst || '毎日06:00 JST自動更新')}</p>
        </div>
        <span class="updated-pill">記事数 ${filtered.length} / 全${state.news.length}本</span>
      </section>

      <div class="pulse-grid">
        ${metrics.map((m) => `
          <div class="pulse-card">
            <span class="pulse-label">${esc(m.label)}</span>
            <span class="pulse-value num">${esc(m.value)}</span>
            <span class="pulse-delta tone-${esc(m.tone || 'navy')}">${esc(m.delta)}</span>
          </div>
        `).join('')}
      </div>

      ${irUpdates.length ? `
        <div class="panel" style="padding:12px 14px;">
          <div class="panel-title" style="margin-bottom:8px;font-size:13px;">
            <span>最新 IR・決算フラッシュ（タップで決算図解へ）</span>
            <span class="muted-text" style="margin:0;">毎日自動検知</span>
          </div>
          <div class="ir-flash-strip">
            ${irUpdates.slice(0, 8).map((u) => `
              <button type="button" class="ir-flash-card" data-open-company="${esc(u.companyId)}">
                <div class="ir-flash-top">
                  <span>${esc(u.companyName)}</span>
                  <span class="num">${esc(u.date)}</span>
                </div>
                <div class="ir-flash-title">${esc(u.headline)}</div>
                <div class="ir-flash-note">${esc(u.deltaNote)}</div>
              </button>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <div class="filter-toolbar">
        <div class="pill-strip" role="tablist" aria-label="ニュースカテゴリ">
          ${Object.entries(CATEGORY_LABELS).map(([k, label]) => `
            <button type="button" class="filter-pill ${state.newsCategory === k ? 'active' : ''}" data-news-cat="${k}">${esc(label)}</button>
          `).join('')}
        </div>

        <div class="search-controls-row">
          <div class="search-input-wrap">
            <input id="news-search-input" class="search-input" type="search" placeholder="キーワード検索（例: ロイズ, 宇宙, 東京海上, SpaceX, 料率...）" value="${esc(state.newsQuery)}" />
          </div>
          <button id="btn-toggle-high-impact" type="button" class="toggle-chip ${state.onlyHighImpact ? 'active' : ''}">★4以上のみ</button>
          <button id="btn-toggle-earnings-news" type="button" class="toggle-chip ${state.onlyEarningsNews ? 'active' : ''}">IR・決算関連</button>
        </div>
      </div>

      ${filtered.length ? `
        <div class="news-grid">
          ${filtered.map((item) => {
            const isSaved = Boolean(state.savedNotes[item.id]);
            const catLabel = CATEGORY_LABELS[item.category] || item.category;
            return `
              <article class="news-card">
                <div>
                  <div class="news-meta-top">
                    <div class="news-badges">
                      <span class="cat-badge cat-${esc(item.category)}">${esc(catLabel)}</span>
                      ${item.isEarnings ? '<span class="ir-badge">IR/決算</span>' : ''}
                      <span class="muted-text num" style="margin:0;">${esc(item.date)} · ${esc(item.source)}</span>
                    </div>
                    ${renderImpactMeter(item.impact)}
                  </div>
                  <h3 class="news-title" style="margin-top:8px;">${esc(item.titleJa)}</h3>
                  ${item.titleEn ? `<p class="news-en-sub">${esc(item.titleEn)}</p>` : ''}
                </div>

                <ul class="summary-lines">
                  ${(item.summaryLines || []).slice(0, 3).map((line) => `<li>${esc(line)}</li>`).join('')}
                </ul>

                <div class="news-footer">
                  <div class="company-tags">
                    ${(item.companyIds || []).map((cid) => {
                      const comp = companyMap[cid];
                      if (!comp) return '';
                      return `<button type="button" class="company-chip-btn" data-open-company="${esc(cid)}">${esc(comp.name)}</button>`;
                    }).join('')}
                  </div>
                  <div class="news-actions">
                    <button type="button" class="star-btn ${isSaved ? 'saved' : ''}" data-toggle-star="${esc(item.id)}">
                      ${isSaved ? '★ ネタ帳済' : '☆ ネタ帳'}
                    </button>
                    <a class="source-link" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">元記事 ↗</a>
                  </div>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      ` : '<div class="empty-box">条件に一致するニュースがありません。フィルタを解除してください。</div>'}
    `;
  }

  function renderEarningsView(state) {
    let list = state.companies.filter((c) => state.companyGroup === 'all' || c.group === state.companyGroup);

    list = [...list].sort((a, b) => {
      if (state.companySort === 'cr') {
        const ac = a.kpis.combinedRatio ?? 999;
        const bc = b.kpis.combinedRatio ?? 999;
        return ac - bc;
      }
      if (state.companySort === 'scale') {
        return Number(b.kpis.revenueUsdBn || 0) - Number(a.kpis.revenueUsdBn || 0);
      }
      if (state.companySort === 'aviation') {
        return Number(b.aviationScore || 0) - Number(a.aviationScore || 0);
      }
      if (state.companySort === 'growth') {
        return Number(b.kpis.revenueGrowthPct || 0) - Number(a.kpis.revenueGrowthPct || 0);
      }
      return 0;
    });

    return `
      <section class="section-header">
        <div>
          <h2 class="section-title">保険・ロイズ・航空宇宙 決算「一言ハイライト＆図解」</h2>
          <p class="section-desc">30秒で温度感が掴めるカード一覧。「＋比較」で横比較ラボへ、「詳細図解」で強み弱み・成長戦略を深掘り。</p>
        </div>
        <span class="updated-pill">全 ${list.length}社表示中</span>
      </section>

      <div class="filter-toolbar">
        <div class="pill-strip" role="tablist" aria-label="企業グループ">
          ${Object.entries(GROUP_LABELS).map(([k, label]) => `
            <button type="button" class="filter-pill ${state.companyGroup === k ? 'active' : ''}" data-company-group="${k}">${esc(label)}</button>
          `).join('')}
        </div>

        <div class="search-controls-row">
          <label style="font-size:12px;font-weight:700;color:var(--text-muted);display:flex;align-items:center;gap:6px;">
            並び替え:
            <select id="company-sort-select" class="select-control">
              <option value="cr" ${state.companySort === 'cr' ? 'selected' : ''}>CR優秀順（低い順）</option>
              <option value="scale" ${state.companySort === 'scale' ? 'selected' : ''}>事業規模順（USD換算）</option>
              <option value="aviation" ${state.companySort === 'aviation' ? 'selected' : ''}>航空・宇宙影響度順</option>
              <option value="growth" ${state.companySort === 'growth' ? 'selected' : ''}>増収率順（YoY）</option>
            </select>
          </label>
          <span class="muted-text" style="margin:0;">※各カードは最新公開決算（FY2025〜2026年Q3/IR Day）を反映</span>
        </div>
      </div>

      <div class="company-grid">
        ${list.map((c) => {
          const isIns = c.metricType === 'insurer';
          const isSelected = state.compareIds.includes(c.id);
          const cr = c.kpis.combinedRatio;
          const mainMetricLabel = isIns ? 'Combined Ratio' : '営業利益率/EBIT';
          const mainMetricVal = isIns ? `${Number(cr).toFixed(1)}%` : `${Number(c.kpis.operatingMarginPct).toFixed(1)}%`;
          const delta = Number(c.kpis.crDeltaYoY || 0);
          const deltaStr = isIns
            ? `前年差 ${delta > 0 ? '+' : ''}${delta.toFixed(1)}pt`
            : `前年差 ${delta > 0 ? '+' : ''}${delta.toFixed(1)}pt`;
          const barPct = isIns ? Math.min(100, Math.max(20, ((cr - 60) / 50) * 100)) : Math.min(100, Math.max(15, (Number(c.kpis.operatingMarginPct) + 10) * 3.5));
          const barColor = isIns
            ? (cr <= 86 ? 'var(--emerald)' : cr <= 93 ? 'var(--teal)' : 'var(--amber)')
            : (Number(c.kpis.operatingMarginPct) >= 0 ? 'var(--teal)' : 'var(--crimson)');

          return `
            <article class="company-card">
              <div class="company-card-head">
                <div>
                  <span class="company-group-pill">${esc(c.groupLabel)}</span>
                  <h3 class="company-name">${esc(c.name)}</h3>
                  <span class="company-meta-line">${esc(c.ticker)} · ${esc(c.latestPeriod)}</span>
                </div>
                <span class="stance-badge tone-${esc(c.aviationStanceTone)}">${esc(c.aviationStance)}</span>
              </div>

              <p class="highlight-quote">${esc(c.highlight)}</p>

              <div class="kpi-trio">
                <div class="kpi-cell">
                  <span class="kpi-cell-label">${mainMetricLabel}</span>
                  <span class="kpi-cell-value num">${mainMetricVal}</span>
                  <span class="kpi-cell-sub num" style="color:var(--text-muted);">${deltaStr}</span>
                </div>
                <div class="kpi-cell">
                  <span class="kpi-cell-label">規模 (USD換算)</span>
                  <span class="kpi-cell-value num">$${Number(c.kpis.revenueUsdBn).toFixed(1)}B</span>
                  <span class="kpi-cell-sub num" style="color:${c.kpis.revenueGrowthPct >= 0 ? 'var(--emerald)' : 'var(--crimson)'};">YoY ${c.kpis.revenueGrowthPct > 0 ? '+' : ''}${c.kpis.revenueGrowthPct}%</span>
                </div>
                <div class="kpi-cell">
                  <span class="kpi-cell-label">ROE / 航空影響</span>
                  <span class="kpi-cell-value num">${c.kpis.roePct}%</span>
                  <span class="kpi-cell-sub" style="color:var(--teal);">航空宇宙 ${c.aviationScore}/100</span>
                </div>
              </div>

              <div class="cr-meter-wrap">
                <div class="cr-meter-labels">
                  <span>${isIns ? `損害率 ${c.kpis.lossRatio}% / 事業費率 ${c.kpis.expenseRatio}%` : esc(c.kpis.revenueLocal)}</span>
                  <span class="num">${isIns ? '100%分岐線' : `成長 +${c.kpis.revenueGrowthPct}%`}</span>
                </div>
                <div class="cr-bar-track">
                  <div class="cr-bar-fill" style="width:${barPct.toFixed(1)}%;background:${barColor};"></div>
                  ${isIns ? '<div class="cr-marker-100" style="left:80%;" title="CR 100% ライン"></div>' : ''}
                </div>
              </div>

              <div class="company-card-actions">
                <button type="button" class="btn-outline ${isSelected ? 'selected' : ''}" data-toggle-compare="${esc(c.id)}">
                  ${isSelected ? '✓ 比較選択中' : '＋ 比較'}
                </button>
                <button type="button" class="btn-solid" data-open-company="${esc(c.id)}">
                  詳細図解を見る →
                </button>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderCompareView(state) {
    const selected = state.compareIds
      .map((id) => state.companies.find((c) => c.id === id))
      .filter(Boolean);

    const activePresetId = PRESETS.find((p) =>
      p.ids.length === state.compareIds.length && p.ids.every((id) => state.compareIds.includes(id))
    )?.id;

    return `
      <section class="section-header">
        <div>
          <h2 class="section-title">ボタン1つで横比較ラボ（最大4社）</h2>
          <p class="section-desc">プリセットまたは自由選択で、コンバインドレシオ推移・損害率/事業費率・規模・戦略の温度感を並列比較。</p>
        </div>
      </section>

      <div class="panel">
        <div class="panel-title"><span>1クリック・グループ比較プリセット</span></div>
        <div class="preset-grid">
          ${PRESETS.map((p) => `
            <button type="button" class="preset-btn ${activePresetId === p.id ? 'active' : ''}" data-compare-preset="${esc(p.id)}">${esc(p.label)}</button>
          `).join('')}
        </div>

        <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border-color);">
          <div style="font-size:12px;font-weight:700;color:var(--text-muted);margin-bottom:8px;">カスタム選択（タップで追加/解除、最大4社）：</div>
          <div class="selector-chip-grid">
            ${state.companies.map((c) => {
              const active = state.compareIds.includes(c.id);
              return `<button type="button" class="selector-chip ${active ? 'active' : ''}" data-toggle-compare="${esc(c.id)}">${esc(c.name)}</button>`;
            }).join('')}
          </div>
        </div>
      </div>

      ${selected.length ? `
        <div class="charts-two-col">
          <div class="panel">
            <h3 class="panel-title">3年推移トレンド（${selected.every((c) => c.metricType === 'insurer') ? 'Combined Ratio' : selected.every((c) => c.metricType === 'aerospace') ? '営業利益率' : '事業規模指数'}）</h3>
            <div class="svg-scroll-wrap">${window.AeroCharts.renderCompareCrTrendSvg(selected)}</div>
          </div>
          <div class="panel">
            <h3 class="panel-title">${selected.every((c) => c.metricType === 'insurer') ? '損害率 vs 事業費率 分解比較' : '事業規模 ＆ 成長モメンタム比較'}</h3>
            <div class="svg-scroll-wrap">${window.AeroCharts.renderCompareBreakdownSvg(selected)}</div>
          </div>
        </div>

        <div class="panel">
          <h3 class="panel-title">USD換算 事業規模・増収率比較</h3>
          <div class="svg-scroll-wrap">${window.AeroCharts.renderCompareScaleSvg(selected)}</div>
        </div>

        <div class="panel">
          <h3 class="panel-title">戦略・財務 横並びマトリックス</h3>
          <div class="matrix-table-wrap">
            <table class="matrix-table">
              <thead>
                <tr>
                  <th>比較項目</th>
                  ${selected.map((c) => `
                    <th>
                      <button type="button" class="company-chip-btn" data-open-company="${esc(c.id)}">${esc(c.name)} ↗</button>
                      <div class="muted-text" style="font-size:10.5px;">${esc(c.groupLabel)}</div>
                    </th>
                  `).join('')}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td class="row-label">一言ハイライト</td>
                  ${selected.map((c) => `<td><strong>${esc(c.highlight)}</strong></td>`).join('')}
                </tr>
                <tr>
                  <td class="row-label">CR / 利益率</td>
                  ${selected.map((c) => `<td class="num"><strong>${c.kpis.combinedRatio != null ? `${c.kpis.combinedRatio}%` : `${c.kpis.operatingMarginPct}%`}</strong><br><span class="muted-text">${c.kpis.combinedRatio != null ? `損害${c.kpis.lossRatio}% / 費${c.kpis.expenseRatio}%` : '営業利益率'}</span></td>`).join('')}
                </tr>
                <tr>
                  <td class="row-label">事業規模 (USD)</td>
                  ${selected.map((c) => `<td class="num"><strong>$${Number(c.kpis.revenueUsdBn).toFixed(1)}B</strong><br><span class="muted-text">${esc(c.kpis.revenueLocal)}</span></td>`).join('')}
                </tr>
                <tr>
                  <td class="row-label">増収率 / ROE</td>
                  ${selected.map((c) => `<td class="num">YoY ${c.kpis.revenueGrowthPct > 0 ? '+' : ''}${c.kpis.revenueGrowthPct}% / ROE ${c.kpis.roePct}%</td>`).join('')}
                </tr>
                <tr>
                  <td class="row-label">利益トピック</td>
                  ${selected.map((c) => `<td>${esc(c.kpis.netProfitLocal)}</td>`).join('')}
                </tr>
                <tr>
                  <td class="row-label">自然災害・コスト</td>
                  ${selected.map((c) => `<td>${esc(c.natCatSummary)}</td>`).join('')}
                </tr>
                <tr>
                  <td class="row-label">航空宇宙スタンス</td>
                  ${selected.map((c) => `<td><span class="stance-badge tone-${esc(c.aviationStanceTone)}">${esc(c.aviationStance)}</span><p class="muted-text" style="margin-top:5px;">${esc(c.aviationSpaceDetail)}</p></td>`).join('')}
                </tr>
                <tr>
                  <td class="row-label">伸ばしている領域</td>
                  ${selected.map((c) => `<td>${(c.growthEngines || []).map((g) => `• ${esc(g)}`).join('<br>')}</td>`).join('')}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      ` : '<div class="empty-box">上のプリセットまたは企業チップから比較したい会社を1〜4社選択してください。</div>'}
    `;
  }

  function renderRankingsView(state) {
    const mode = state.rankingMode;
    let ranked = [...state.companies];
    let formatter = () => '';
    let barRatio = () => 0;

    if (mode === 'cr') {
      ranked = ranked.filter((c) => c.metricType === 'insurer' && c.kpis.combinedRatio != null)
        .sort((a, b) => a.kpis.combinedRatio - b.kpis.combinedRatio);
      formatter = (c) => `${c.kpis.combinedRatio.toFixed(1)}%`;
      barRatio = (c) => Math.max(15, Math.min(100, ((102 - c.kpis.combinedRatio) / 26) * 100));
    } else if (mode === 'scale') {
      ranked.sort((a, b) => b.kpis.revenueUsdBn - a.kpis.revenueUsdBn);
      const max = Math.max(1, ...ranked.map((c) => c.kpis.revenueUsdBn));
      formatter = (c) => `$${c.kpis.revenueUsdBn.toFixed(1)}B`;
      barRatio = (c) => (c.kpis.revenueUsdBn / max) * 100;
    } else if (mode === 'aviation') {
      ranked.sort((a, b) => b.aviationScore - a.aviationScore);
      formatter = (c) => `${c.aviationScore}点`;
      barRatio = (c) => c.aviationScore;
    } else if (mode === 'roe') {
      ranked.sort((a, b) => b.kpis.roePct - a.kpis.roePct);
      const max = Math.max(1, ...ranked.map((c) => c.kpis.roePct));
      formatter = (c) => `${c.kpis.roePct.toFixed(1)}%`;
      barRatio = (c) => Math.max(4, (c.kpis.roePct / max) * 100);
    } else if (mode === 'resilience') {
      ranked.sort((a, b) => b.kpis.resilienceScore - a.kpis.resilienceScore);
      formatter = (c) => `${c.kpis.resilienceScore}点`;
      barRatio = (c) => c.kpis.resilienceScore;
    }

    const activeBubble = state.companies.find((c) => c.id === state.mapSelectedId) || state.companies[0];

    return `
      <section class="section-header">
        <div>
          <h2 class="section-title">業界ランキング ＆ 戦略ポジショニング地図</h2>
          <p class="section-desc">「どこが稼いでいて、どこに攻めているか」が1画面で俯瞰できるオタク歓喜の戦略マップ。</p>
        </div>
      </section>

      <div class="panel">
        <div class="panel-title">
          <span>20社 総合リーダーボード</span>
        </div>
        <div class="pill-strip" style="margin-bottom:12px;">
          <button type="button" class="filter-pill ${mode === 'cr' ? 'active' : ''}" data-rank-mode="cr">引受収益力 (CR優秀順)</button>
          <button type="button" class="filter-pill ${mode === 'scale' ? 'active' : ''}" data-rank-mode="scale">事業規模 (USD換算)</button>
          <button type="button" class="filter-pill ${mode === 'aviation' ? 'active' : ''}" data-rank-mode="aviation">航空・宇宙影響度</button>
          <button type="button" class="filter-pill ${mode === 'roe' ? 'active' : ''}" data-rank-mode="roe">ROE・資本収益性</button>
          <button type="button" class="filter-pill ${mode === 'resilience' ? 'active' : ''}" data-rank-mode="resilience">災害・サイクル耐性</button>
        </div>

        <div class="ranking-list">
          ${ranked.map((c, idx) => `
            <div class="rank-row" data-open-company="${esc(c.id)}" role="button" tabindex="0">
              <span class="rank-medal ${idx === 0 ? 'top1' : idx === 1 ? 'top2' : idx === 2 ? 'top3' : ''}">${idx + 1}</span>
              <div>
                <div class="rank-name">${esc(c.name)}</div>
                <div class="rank-sub">${esc(c.groupLabel)}</div>
              </div>
              <div class="rank-bar-outer">
                <div class="rank-bar-inner" style="width:${barRatio(c).toFixed(1)}%;"></div>
              </div>
              <div class="rank-val num">${esc(formatter(c))}</div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="panel">
        <h3 class="panel-title">
          <span>2×2 戦略ポジショニング・バブルマップ（損保・再保険・ロイズ）</span>
          <span class="muted-text" style="font-weight:500;">バブルをタップで詳細表示</span>
        </h3>
        <div class="svg-scroll-wrap">
          ${window.AeroCharts.renderPositioningMapSvg(state.companies, activeBubble?.id)}
        </div>
        ${activeBubble ? `
          <div class="map-callout">
            <div style="flex:1 1 280px;">
              <strong>${esc(activeBubble.name)}</strong> <span class="company-group-pill">${esc(activeBubble.groupLabel)}</span>
              <p style="margin:4px 0 0;font-size:12.5px;">${esc(activeBubble.highlight)}</p>
              <span class="muted-text num">CR: ${activeBubble.kpis.combinedRatio ?? '-'}% · 規模: $${activeBubble.kpis.revenueUsdBn}B · 増収率: +${activeBubble.kpis.revenueGrowthPct}%</span>
            </div>
            <button type="button" class="btn-primary-sm" data-open-company="${esc(activeBubble.id)}">詳細図解を開く →</button>
          </div>
        ` : ''}
      </div>

      <div class="panel">
        <h3 class="panel-title">航空・宇宙保険 資本循環＆リスク移転マップ（2026年版）</h3>
        <div class="svg-scroll-wrap">
          ${window.AeroCharts.renderEcosystemDiagramSvg()}
        </div>
      </div>
    `;
  }

  function renderNotesView(state) {
    const savedList = Object.entries(state.savedNotes)
      .map(([id, note]) => ({ id, note, article: state.news.find((n) => n.id === id) }))
      .filter((x) => x.article);

    const editingId = state.editingCompanyId || state.companies[0]?.id;
    const editingComp = state.companies.find((c) => c.id === editingId) || state.companies[0];
    const pulse = state.marketPulse || {};

    return `
      <section class="section-header">
        <div>
          <h2 class="section-title">週次ニュース・ネタ帳 ＆ IR PDF更新スタジオ</h2>
          <p class="section-desc">朝刊で★を付けたネタにメモを残して週次レポート化。決算期のIR更新やiPhone追加設定もここから。</p>
        </div>
      </section>

      <div class="notes-grid">
        <div class="panel">
          <div class="panel-title">
            <span>週次ネタ帳 (${savedList.length}件)</span>
            <div style="display:flex;gap:6px;">
              <button id="btn-copy-markdown" type="button" class="btn-primary-sm">Markdownコピー</button>
            </div>
          </div>
          ${savedList.length ? `
            <div style="display:flex;flex-direction:column;gap:10px;">
              ${savedList.map(({ id, note, article }) => `
                <div class="note-item">
                  <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start;">
                    <div>
                      <span class="cat-badge cat-${esc(article.category)}">${esc(CATEGORY_LABELS[article.category] || article.category)}</span>
                      <span class="muted-text num"> ${esc(article.date)} · ★${article.impact}</span>
                      <div style="font-weight:800;font-size:13.5px;margin-top:4px;">${esc(article.titleJa)}</div>
                    </div>
                    <button type="button" class="btn-ghost-sm" data-toggle-star="${esc(id)}">削除</button>
                  </div>
                  <input class="note-memo-input" type="text" data-note-memo="${esc(id)}" placeholder="自分の1行メモ・顧客への提案ポイントを入力..." value="${esc(note.memo || '')}" />
                  <div style="display:flex;justify-content:space-between;font-size:11px;">
                    <span class="muted-text">${esc((article.summaryLines || [])[2] || '')}</span>
                    <a href="${esc(article.url)}" target="_blank" rel="noopener noreferrer">元記事 ↗</a>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : '<div class="empty-box">まだネタ帳に記事がありません。「朝刊ポータル」で気になる記事の「☆ ネタ帳」を押すとここにストックされます。</div>'}
        </div>

        <div style="display:flex;flex-direction:column;gap:14px;">
          <div class="panel">
            <h3 class="panel-title">IR PDF・決算データ クイック更新スタジオ</h3>
            <p class="muted-text" style="margin-bottom:10px;">
              決算期はAntigravityに公開IR PDFを放り込んで「更新して」と頼むか、<code>python3 scripts/parse_ir_pdf.py your_ir.pdf --company id --write</code> を実行するだけで更新できます。ブラウザ上で数値を即テスト編集することも可能です。
            </p>
            ${editingComp ? `
              <form id="ir-edit-form" class="form-grid">
                <label class="field-label">
                  対象企業を選択
                  <select id="ir-edit-company" class="field-input">
                    ${state.companies.map((c) => `<option value="${esc(c.id)}" ${c.id === editingComp.id ? 'selected' : ''}>${esc(c.name)} (${esc(c.latestPeriod)})</option>`).join('')}
                  </select>
                </label>
                <div class="form-grid form-grid-2">
                  <label class="field-label">
                    最新決算期
                    <input name="latestPeriod" class="field-input" value="${esc(editingComp.latestPeriod)}" />
                  </label>
                  <label class="field-label">
                    ${editingComp.metricType === 'insurer' ? 'Combined Ratio (%)' : '営業利益率 (%)'}
                    <input name="mainRatio" type="number" step="0.1" class="field-input num" value="${esc(editingComp.metricType === 'insurer' ? editingComp.kpis.combinedRatio : editingComp.kpis.operatingMarginPct)}" />
                  </label>
                </div>
                <div class="form-grid form-grid-2">
                  <label class="field-label">
                    事業規模 (USD Bn)
                    <input name="revenueUsdBn" type="number" step="0.1" class="field-input num" value="${esc(editingComp.kpis.revenueUsdBn)}" />
                  </label>
                  <label class="field-label">
                    増収率 (YoY %)
                    <input name="revenueGrowthPct" type="number" step="0.1" class="field-input num" value="${esc(editingComp.kpis.revenueGrowthPct)}" />
                  </label>
                </div>
                <label class="field-label">
                  一言ハイライトカード
                  <textarea name="highlight" rows="2" class="field-textarea">${esc(editingComp.highlight)}</textarea>
                </label>
                <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:4px;">
                  <button type="submit" class="btn-primary-sm">この端末に即時反映</button>
                  <button id="btn-download-companies" type="button" class="btn-outline" style="flex:0 0 auto;">companies.json を書出し</button>
                  <button id="btn-reset-overrides" type="button" class="btn-ghost-sm">ローカル上書リセット</button>
                </div>
              </form>
            ` : ''}
          </div>

          <div class="panel">
            <h3 class="panel-title">毎日06:00 JST 自動更新 ＆ iPhoneホーム画面</h3>
            <div class="callout-box callout-box-teal" style="margin-bottom:10px;">
              <div><strong>最終更新：</strong> <span class="num">${esc(pulse.lastUpdatedJst || '読込中')}</span></div>
              <div><strong>スケジュール：</strong> ${esc(pulse.nextRunJst || '毎日 06:00 JST (GitHub Actions)')}</div>
              <div><strong>モード：</strong> ${esc(pulse.automationMode || 'RSS Auto-Ingest')}</div>
            </div>
            <p class="muted-text" style="margin-bottom:10px;">
              GitHub Actions（<code>daily-update-and-deploy.yml</code>）が毎朝日本時間6時にReinsurance News・Artemis・SpaceNews・AeroTime・Google News等を取得・日本語要約して自動デプロイします。Repository Secretsに <code>GEMINI_API_KEY</code> を追加すると要約精度がさらに向上します。
            </p>
            <button id="btn-open-pwa-from-notes" type="button" class="btn-solid" style="width:100%;">iPhoneホーム画面への追加手順を見る</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderCompanyModalBody(company, state) {
    const isIns = company.metricType === 'insurer';
    const relatedNews = state.news.filter((n) => (n.companyIds || []).includes(company.id)).slice(0, 4);
    const isSelected = state.compareIds.includes(company.id);

    return `
      <div class="highlight-quote" style="font-size:13.5px;">
        ${esc(company.highlight)}
      </div>

      <div class="kpi-trio">
        <div class="kpi-cell">
          <span class="kpi-cell-label">${isIns ? 'Combined Ratio' : '営業利益率 / EBIT'}</span>
          <span class="kpi-cell-value num">${isIns ? `${company.kpis.combinedRatio}%` : `${company.kpis.operatingMarginPct}%`}</span>
          <span class="kpi-cell-sub">${isIns ? `損害 ${company.kpis.lossRatio}% / 事業費 ${company.kpis.expenseRatio}%` : esc(company.accountingNote)}</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-cell-label">規模 (USD換算)</span>
          <span class="kpi-cell-value num">$${Number(company.kpis.revenueUsdBn).toFixed(1)}B</span>
          <span class="kpi-cell-sub">${esc(company.kpis.revenueLocal)}</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-cell-label">利益トピック / ROE</span>
          <span class="kpi-cell-value num">ROE ${company.kpis.roePct}%</span>
          <span class="kpi-cell-sub">${esc(company.kpis.netProfitLocal)}</span>
        </div>
      </div>

      <div class="charts-two-col">
        <div class="panel">
          <h4 class="panel-title" style="font-size:13.5px;">${isIns ? 'コンバインドレシオ3年推移（損害率＋事業費率）' : '営業利益率 3年推移'}</h4>
          ${window.AeroCharts.renderCompanyHistorySvg(company)}
        </div>
        <div class="panel">
          <h4 class="panel-title" style="font-size:13.5px;">事業規模（USD換算）3年推移</h4>
          ${window.AeroCharts.renderCompanyRevenueSvg(company)}
        </div>
      </div>

      <div class="callout-box">
        <strong>決算から読み取れる戦略メッセージ：</strong><br />
        ${esc(company.strategicTakeaway)}
      </div>

      <div class="callout-box callout-box-teal">
        <strong>自然災害・大型事故・コスト要因：</strong> ${esc(company.natCatSummary)}
      </div>

      <div class="sw-grid">
        <div class="sw-card">
          <h4 style="color:var(--emerald);">強み（競争優位性）</h4>
          <ul>${(company.strengths || []).map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
        </div>
        <div class="sw-card">
          <h4 style="color:var(--crimson);">弱み・リスク・注目課題</h4>
          <ul>${(company.weaknesses || []).map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
        </div>
      </div>

      <div>
        <div style="font-size:12.5px;font-weight:800;margin-bottom:6px;">伸ばしている領域（Growth Engines）</div>
        <div class="engine-tags">
          ${(company.growthEngines || []).map((g) => `<span class="engine-tag">${esc(g)}</span>`).join('')}
        </div>
      </div>

      <div class="panel" style="background:var(--bg-elevated);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
          <strong style="font-size:13px;">航空保険・宇宙保険マーケットでの立ち位置</strong>
          <span class="stance-badge tone-${esc(company.aviationStanceTone)}">${esc(company.aviationStance)} (${company.aviationScore}/100)</span>
        </div>
        <p style="margin:0;font-size:12.5px;color:var(--text-secondary);">${esc(company.aviationSpaceDetail)}</p>
      </div>

      ${relatedNews.length ? `
        <div>
          <div style="font-size:12.5px;font-weight:800;margin-bottom:6px;">この会社に関連する最新ニュース</div>
          <div style="display:flex;flex-direction:column;gap:6px;">
            ${relatedNews.map((n) => `
              <a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer" class="note-item" style="text-decoration:none;color:inherit;">
                <span class="num muted-text" style="font-size:11px;">${esc(n.date)} · ${esc(n.source)} · ★${n.impact}</span>
                <strong style="font-size:12.5px;">${esc(n.titleJa)} ↗</strong>
              </a>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <div style="display:flex;flex-wrap:wrap;gap:8px;padding-top:6px;border-top:1px solid var(--border-color);">
        <button type="button" class="btn-outline ${isSelected ? 'selected' : ''}" data-toggle-compare="${esc(company.id)}">
          ${isSelected ? '✓ 横比較に追加済' : '＋ 横比較ラボに追加'}
        </button>
        <a href="${esc(company.irUrl)}" target="_blank" rel="noopener noreferrer" class="btn-solid" style="text-align:center;text-decoration:none;">公式IRサイトを見る ↗</a>
      </div>
    `;
  }

  return {
    PRESETS,
    renderMorningView,
    renderEarningsView,
    renderCompareView,
    renderRankingsView,
    renderNotesView,
    renderCompanyModalBody
  };
})();
