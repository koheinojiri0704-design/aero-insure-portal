window.AeroCharts = (() => {
  const FALLBACK_COLORS = ['#0D7377', '#1D4ED8', '#D97706', '#B91C1C'];

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function isDarkTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
  }

  function getBrandColor(company, idx = 0) {
    if (!company) return FALLBACK_COLORS[idx % FALLBACK_COLORS.length];
    if (isDarkTheme()) {
      return company.brandColorDark || company.brandColor || FALLBACK_COLORS[idx % FALLBACK_COLORS.length];
    }
    return company.brandColor || FALLBACK_COLORS[idx % FALLBACK_COLORS.length];
  }

  function getExpenseContrastColor(brandHex) {
    const low = String(brandHex || '').toLowerCase();
    if (['#1e293b', '#94a3b8', '#27272a', '#a1a1aa'].includes(low)) {
      return '#D97706';
    }
    return isDarkTheme() ? '#64748B' : '#94A3B8';
  }

  function shortLabel(name) {
    return String(name || '')
      .replace(/\s*[（(].*?[）)]/g, '')
      .replace('ホールディングス', '')
      .replace('日本航空', 'JAL')
      .replace(' 市場全体', '')
      .replace('HD', '')
      .trim();
  }

  function renderCompanyHistorySvg(company) {
    const hist = company.history || [];
    if (!hist.length) return '<p class="muted-text">履歴データなし</p>';
    const brand = getBrandColor(company);

    if (company.metricType === 'aerospace') {
      const w = 360;
      const h = 215;
      const pad = { top: 28, right: 20, bottom: 34, left: 42 };
      const innerW = w - pad.left - pad.right;
      const innerH = h - pad.top - pad.bottom;
      const vals = hist.map((d) => Number(d.margin || 0));
      const minV = Math.min(-4, Math.floor(Math.min(...vals) - 2));
      const maxV = Math.max(14, Math.ceil(Math.max(...vals) + 2));
      const yScale = (v) => pad.top + ((maxV - v) / (maxV - minV)) * innerH;
      const zeroY = yScale(0);
      const barW = 46;
      const step = innerW / hist.length;

      let bars = '';
      hist.forEach((d, idx) => {
        const val = Number(d.margin || 0);
        const cx = pad.left + step * idx + step / 2;
        const x = cx - barW / 2;
        const yVal = yScale(val);
        const topY = val >= 0 ? yVal : zeroY;
        const barH = Math.max(2, Math.abs(yVal - zeroY));
        const fill = val >= 0 ? brand : (isDarkTheme() ? '#F87171' : '#B91C1C');
        const labelY = val >= 0 ? topY - 6 : topY + barH + 14;
        bars += `
          <rect x="${x.toFixed(1)}" y="${topY.toFixed(1)}" width="${barW}" height="${barH.toFixed(1)}" rx="5" fill="${fill}" opacity="0.92"></rect>
          <text x="${cx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="700" fill="currentColor">${val.toFixed(1)}%</text>
          <text x="${cx.toFixed(1)}" y="${h - 10}" text-anchor="middle" font-size="11.5" fill="var(--text-muted)">${esc(d.year)}</text>
        `;
      });

      return `
        <svg viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px;display:block;margin:0 auto;" role="img" aria-label="営業利益率推移">
          <line x1="${pad.left}" y1="${zeroY.toFixed(1)}" x2="${w - pad.right}" y2="${zeroY.toFixed(1)}" stroke="var(--border-strong)" stroke-dasharray="4 3" />
          <text x="${pad.left - 6}" y="${zeroY + 4}" text-anchor="end" font-size="10.5" fill="var(--text-muted)">0%</text>
          <line x1="${pad.left}" y1="${yScale(10).toFixed(1)}" x2="${w - pad.right}" y2="${yScale(10).toFixed(1)}" stroke="var(--border-color)" stroke-dasharray="2 3" />
          <text x="${pad.left - 6}" y="${yScale(10) + 4}" text-anchor="end" font-size="10.5" fill="var(--text-muted)">10%</text>
          ${bars}
        </svg>
      `;
    }

    const expFill = getExpenseContrastColor(brand);
    const w = 360;
    const h = 225;
    const pad = { top: 30, right: 20, bottom: 34, left: 42 };
    const innerW = w - pad.left - pad.right;
    const innerH = h - pad.top - pad.bottom;
    const maxV = Math.max(116, ...hist.map((d) => Number(d.cr || 0) + 12));
    const minV = 0;
    const yScale = (v) => pad.top + ((maxV - v) / (maxV - minV)) * innerH;
    const y100 = yScale(100);
    const barW = 48;
    const step = innerW / hist.length;

    let bars = '';
    hist.forEach((d, idx) => {
      const cx = pad.left + step * idx + step / 2;
      const x = cx - barW / 2;
      const loss = Number(d.lossRatio || 0);
      const exp = Number(d.expenseRatio || 0);
      const cr = Number(d.cr || loss + exp);

      const yCr = yScale(cr);
      const yLossTop = yScale(loss);
      const yBase = yScale(0);

      const lossH = Math.max(2, yBase - yLossTop);
      const expH = Math.max(2, yLossTop - yCr);

      let labelY = yCr - 8;
      let tickLine = '';
      if (Math.abs(labelY - y100) < 11) {
        labelY = y100 - 10;
        tickLine = `<line x1="${cx.toFixed(1)}" y1="${(labelY + 3).toFixed(1)}" x2="${cx.toFixed(1)}" y2="${yCr.toFixed(1)}" stroke="var(--text-muted)" stroke-width="1" />`;
      }

      bars += `
        <rect x="${x.toFixed(1)}" y="${yLossTop.toFixed(1)}" width="${barW}" height="${lossH.toFixed(1)}" fill="${brand}" rx="2"></rect>
        <rect x="${x.toFixed(1)}" y="${yCr.toFixed(1)}" width="${barW}" height="${expH.toFixed(1)}" fill="${expFill}" rx="2"></rect>
        ${tickLine}
        <rect x="${(cx - 22).toFixed(1)}" y="${(labelY - 11).toFixed(1)}" width="44" height="15" rx="4" fill="var(--bg-card)" opacity="0.94"></rect>
        <text x="${cx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="800" fill="currentColor">${cr.toFixed(1)}%</text>
        <text x="${cx.toFixed(1)}" y="${(yLossTop + lossH / 2 + 4).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#FFFFFF">${loss.toFixed(0)}</text>
        <text x="${cx.toFixed(1)}" y="${(yCr + expH / 2 + 4).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#FFFFFF">${exp.toFixed(0)}</text>
        <text x="${cx.toFixed(1)}" y="${h - 10}" text-anchor="middle" font-size="11.5" fill="var(--text-muted)">${esc(d.year)}</text>
      `;
    });

    return `
      <svg viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px;display:block;margin:0 auto;" role="img" aria-label="コンバインドレシオ3年推移">
        <line x1="${pad.left}" y1="${y100.toFixed(1)}" x2="${w - pad.right}" y2="${y100.toFixed(1)}" stroke="#B91C1C" stroke-width="1.5" stroke-dasharray="4 3" />
        <text x="${pad.left - 5}" y="${(y100 + 4).toFixed(1)}" text-anchor="end" font-size="10.5" font-weight="700" fill="#B91C1C">100%</text>
        <line x1="${pad.left}" y1="${yScale(80).toFixed(1)}" x2="${w - pad.right}" y2="${yScale(80).toFixed(1)}" stroke="var(--border-color)" stroke-dasharray="2 3" />
        <text x="${pad.left - 5}" y="${(yScale(80) + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--text-muted)">80%</text>
        ${bars}
      </svg>
      <div style="display:flex;justify-content:center;gap:14px;font-size:11px;margin-top:4px;color:var(--text-muted);">
        <span><span style="display:inline-block;width:9px;height:9px;background:${brand};border-radius:2px;margin-right:4px;"></span>損害率 (Loss)</span>
        <span><span style="display:inline-block;width:9px;height:9px;background:${expFill};border-radius:2px;margin-right:4px;"></span>事業費率 (Expense)</span>
      </div>
    `;
  }

  function renderCompanyRevenueSvg(company) {
    const hist = company.history || [];
    if (!hist.length) return '';
    const brand = getBrandColor(company);
    const w = 360;
    const h = 225;
    const pad = { top: 30, right: 20, bottom: 34, left: 46 };
    const innerW = w - pad.left - pad.right;
    const innerH = h - pad.top - pad.bottom;
    const maxV = Math.max(0.5, ...hist.map((d) => Number(d.revenueUsdBn || 0))) * 1.18;
    const yScale = (v) => pad.top + ((maxV - v) / maxV) * innerH;
    const yBase = yScale(0);
    const barW = 48;
    const step = innerW / hist.length;

    let bars = '';
    hist.forEach((d, idx) => {
      const val = Number(d.revenueUsdBn || 0);
      const cx = pad.left + step * idx + step / 2;
      const x = cx - barW / 2;
      const y = yScale(val);
      const bh = Math.max(2, yBase - y);
      const valStr = val < 2 ? `$${val.toFixed(2)}B` : `$${val.toFixed(1)}B`;
      bars += `
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW}" height="${bh.toFixed(1)}" rx="5" fill="${brand}" opacity="0.9"></rect>
        <text x="${cx.toFixed(1)}" y="${(y - 7).toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="800" fill="currentColor">${valStr}</text>
        <text x="${cx.toFixed(1)}" y="${h - 10}" text-anchor="middle" font-size="11.5" fill="var(--text-muted)">${esc(d.year)}</text>
      `;
    });

    const midLabel = maxV < 2 ? `$${(maxV * 0.5).toFixed(2)}B` : `$${(maxV * 0.5).toFixed(0)}B`;
    return `
      <svg viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px;display:block;margin:0 auto;" role="img" aria-label="事業規模USD換算推移">
        <line x1="${pad.left}" y1="${yBase.toFixed(1)}" x2="${w - pad.right}" y2="${yBase.toFixed(1)}" stroke="var(--border-strong)" />
        <line x1="${pad.left}" y1="${yScale(maxV * 0.5).toFixed(1)}" x2="${w - pad.right}" y2="${yScale(maxV * 0.5).toFixed(1)}" stroke="var(--border-color)" stroke-dasharray="2 3" />
        <text x="${pad.left - 6}" y="${(yScale(maxV * 0.5) + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--text-muted)">${midLabel}</text>
        ${bars}
      </svg>
    `;
  }

  function renderCompareCrTrendSvg(companies) {
    if (!companies.length) return '';
    const allInsurers = companies.every((c) => c.metricType === 'insurer');
    const allAero = companies.every((c) => c.metricType === 'aerospace');

    const w = 550;
    const h = 256;
    const pad = { top: 26, right: 76, bottom: 34, left: 48 };
    const innerW = w - pad.left - pad.right;
    const innerH = h - pad.top - pad.bottom;

    const years = ['2023年度', '2024年度', '2025年度'];
    let minV, maxV, refVal, refLabel, getter;

    if (allInsurers) {
      const vals = companies.flatMap((c) => (c.history || []).map((d) => Number(d.cr || 90)));
      minV = Math.floor(Math.min(...vals, 74) - 3);
      maxV = Math.ceil(Math.max(...vals, 101) + 3);
      refVal = 100;
      refLabel = '100% 収支分岐';
      getter = (d) => Number(d.cr || 0);
    } else if (allAero) {
      const vals = companies.flatMap((c) => (c.history || []).map((d) => Number(d.margin || 0)));
      minV = Math.floor(Math.min(...vals, -3) - 2);
      maxV = Math.ceil(Math.max(...vals, 12) + 2);
      refVal = 0;
      refLabel = '0% 損益分岐';
      getter = (d) => Number(d.margin || 0);
    } else {
      const vals = companies.flatMap((c) => {
        const base = Number((c.history && c.history[0] && c.history[0].revenueUsdBn) || 1);
        return (c.history || []).map((d) => (Number(d.revenueUsdBn || base) / base) * 100);
      });
      minV = Math.floor(Math.min(...vals, 95) - 4);
      maxV = Math.ceil(Math.max(...vals, 115) + 4);
      refVal = 100;
      refLabel = '2023年度=100';
      getter = (d, c) => {
        const base = Number((c.history && c.history[0] && c.history[0].revenueUsdBn) || 1);
        return (Number(d.revenueUsdBn || base) / base) * 100;
      };
    }

    const xScale = (i) => pad.left + (i / (years.length - 1)) * innerW;
    const yScale = (v) => pad.top + ((maxV - v) / Math.max(1, maxV - minV)) * innerH;

    let grid = '';
    for (let t = 0; t <= 4; t++) {
      const val = minV + ((maxV - minV) * t) / 4;
      const y = yScale(val);
      grid += `
        <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${w - pad.right}" y2="${y.toFixed(1)}" stroke="var(--border-color)" stroke-dasharray="2 3" />
        <text x="${pad.left - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="var(--text-muted)">${val.toFixed(0)}${allInsurers || allAero ? '%' : ''}</text>
      `;
    }

    const refY = yScale(refVal);
    grid += `
      <line x1="${pad.left}" y1="${refY.toFixed(1)}" x2="${w - pad.right}" y2="${refY.toFixed(1)}" stroke="#B91C1C" stroke-width="1.4" stroke-dasharray="5 3" />
      <text x="${pad.left + 6}" y="${(refY - 5).toFixed(1)}" text-anchor="start" font-size="10.5" font-weight="700" fill="#B91C1C">${refLabel}</text>
    `;

    let xLabels = '';
    years.forEach((yr, i) => {
      xLabels += `<text x="${xScale(i).toFixed(1)}" y="${h - 10}" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--text-muted)">${yr}</text>`;
    });

    let paths = '';
    let legend = '';
    const endLabels = [];
    const usedColors = new Set();

    companies.forEach((c, idx) => {
      const color = getBrandColor(c, idx);
      const isDash = usedColors.has(color);
      usedColors.add(color);

      const pts = (c.history || []).map((d, i) => ({
        x: xScale(i),
        y: yScale(getter(d, c)),
        v: getter(d, c)
      }));
      if (!pts.length) return;
      const dAttr = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      paths += `<path d="${dAttr}" fill="none" stroke="${color}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" ${isDash ? 'stroke-dasharray="6 3"' : ''} />`;
      pts.forEach((p, i) => {
        paths += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.3" fill="${color}" stroke="var(--bg-card)" stroke-width="1.5" />`;
        if (i === pts.length - 1) {
          endLabels.push({
            x: p.x,
            origY: p.y,
            y: p.y + 4,
            color,
            text: `${p.v.toFixed(1)}${allInsurers || allAero ? '%' : ''}`
          });
        }
      });
      legend += `
        <span style="display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:700;">
          <span style="width:12px;height:4px;border-radius:2px;background:${color};display:inline-block;"></span>
          ${esc(c.name)}
        </span>
      `;
    });

    endLabels.sort((a, b) => a.y - b.y);
    for (let i = 1; i < endLabels.length; i++) {
      if (endLabels[i].y - endLabels[i - 1].y < 15) {
        endLabels[i].y = endLabels[i - 1].y + 15;
      }
    }
    const maxLabelY = h - pad.bottom;
    for (let i = endLabels.length - 1; i >= 0; i--) {
      if (endLabels[i].y > maxLabelY) endLabels[i].y = maxLabelY;
      if (i > 0 && endLabels[i].y - endLabels[i - 1].y < 15) {
        endLabels[i - 1].y = endLabels[i].y - 15;
      }
    }

    endLabels.forEach((lbl) => {
      paths += `<line x1="${(lbl.x + 5).toFixed(1)}" y1="${lbl.origY.toFixed(1)}" x2="${(lbl.x + 11).toFixed(1)}" y2="${(lbl.y - 4).toFixed(1)}" stroke="${lbl.color}" stroke-width="1" opacity="0.7" />`;
      paths += `<text x="${(lbl.x + 13).toFixed(1)}" y="${lbl.y.toFixed(1)}" text-anchor="start" font-size="11" font-weight="800" fill="${lbl.color}">${lbl.text}</text>`;
    });

    return `
      <svg viewBox="0 0 ${w} ${h}" width="100%" style="min-width:340px;display:block;" role="img" aria-label="比較トレンドチャート">
        ${grid}
        ${xLabels}
        ${paths}
      </svg>
      <div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:8px;">${legend}</div>
    `;
  }

  function renderCompareBreakdownSvg(companies) {
    if (!companies.length) return '';
    const insurers = companies.filter((c) => c.metricType === 'insurer');
    const w = 564;
    const rowH = 44;

    if (insurers.length === companies.length) {
      const pad = { top: 20, right: 56, bottom: 28, left: 146 };
      const h = pad.top + pad.bottom + companies.length * rowH;
      const innerW = w - pad.left - pad.right;
      const maxX = 112;
      const xScale = (v) => pad.left + (v / maxX) * innerW;
      const x100 = xScale(100);
      const neutralExp = isDarkTheme() ? '#475569' : '#94A3B8';
      let rows = '';
      companies.forEach((c, i) => {
        const y = pad.top + i * rowH + 8;
        const loss = Number(c.kpis.lossRatio || 0);
        const exp = Number(c.kpis.expenseRatio || 0);
        const cr = Number(c.kpis.combinedRatio || loss + exp);
        const brand = getBrandColor(c, i);
        const expColor = getExpenseContrastColor(brand);
        const wLoss = Math.max(2, xScale(loss) - pad.left);
        const wExp = Math.max(2, xScale(loss + exp) - xScale(loss));
        rows += `
          <text x="${pad.left - 8}" y="${y + 15}" text-anchor="end" font-size="11.5" font-weight="700" fill="currentColor">${esc(shortLabel(c.name))}</text>
          <rect x="${pad.left}" y="${y}" width="${wLoss.toFixed(1)}" height="22" rx="3" fill="${brand}" />
          <rect x="${(pad.left + wLoss).toFixed(1)}" y="${y}" width="${wExp.toFixed(1)}" height="22" rx="3" fill="${expColor}" />
          <text x="${(pad.left + wLoss + wExp + 6).toFixed(1)}" y="${y + 15}" font-size="11.5" font-weight="800" fill="currentColor">${cr.toFixed(1)}%</text>
        `;
      });
      return `
        <svg viewBox="0 0 ${w} ${h}" width="100%" style="min-width:340px;display:block;" role="img" aria-label="損害率と事業費率の内訳比較">
          <line x1="${x100.toFixed(1)}" y1="${pad.top - 6}" x2="${x100.toFixed(1)}" y2="${h - pad.bottom}" stroke="#B91C1C" stroke-width="1.4" stroke-dasharray="4 3" />
          <text x="${x100.toFixed(1)}" y="${h - 10}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#B91C1C">100%</text>
          ${rows}
        </svg>
        <div style="display:flex;gap:14px;font-size:11px;color:var(--text-muted);margin-top:4px;">
          <span>■ 各社ブランドカラー = 損害率 (Loss Ratio)</span>
          <span><span style="display:inline-block;width:9px;height:9px;background:${neutralExp};border-radius:2px;margin-right:4px;"></span>事業費率 (Expense Ratio)</span>
        </div>
      `;
    }

    const pad = { top: 20, right: 128, bottom: 24, left: 146 };
    const h = pad.top + pad.bottom + companies.length * rowH;
    const innerW = w - pad.left - pad.right;
    const maxRev = Math.max(0.5, ...companies.map((c) => Number(c.kpis.revenueUsdBn || 0))) * 1.08;
    const xScale = (v) => pad.left + (v / maxRev) * innerW;
    let rows = '';
    companies.forEach((c, i) => {
      const y = pad.top + i * rowH + 8;
      const rev = Number(c.kpis.revenueUsdBn || 0);
      const bw = Math.max(6, xScale(rev) - pad.left);
      const color = getBrandColor(c, i);
      const revStr = rev < 2 ? `$${rev.toFixed(2)}B` : `$${rev.toFixed(1)}B`;
      rows += `
        <text x="${pad.left - 8}" y="${y + 15}" text-anchor="end" font-size="11.5" font-weight="700" fill="currentColor">${esc(shortLabel(c.name))}</text>
        <rect x="${pad.left}" y="${y}" width="${bw.toFixed(1)}" height="22" rx="4" fill="${color}" opacity="0.92" />
        <text x="${(pad.left + bw + 8).toFixed(1)}" y="${y + 15}" font-size="11.5" font-weight="800" fill="currentColor">${revStr} (${c.kpis.revenueGrowthPct > 0 ? '+' : ''}${c.kpis.revenueGrowthPct}%)</text>
      `;
    });
    return `
      <svg viewBox="0 0 ${w} ${h}" width="100%" style="min-width:340px;display:block;" role="img" aria-label="事業規模と成長率比較">
        ${rows}
      </svg>
    `;
  }

  function renderCompareScaleSvg(companies) {
    if (!companies.length) return '';
    const w = 540;
    const h = 232;
    const pad = { top: 26, right: 20, bottom: 42, left: 48 };
    const innerW = w - pad.left - pad.right;
    const innerH = h - pad.top - pad.bottom;
    const maxV = Math.max(0.5, ...companies.map((c) => Number(c.kpis.revenueUsdBn || 0))) * 1.18;
    const yScale = (v) => pad.top + ((maxV - v) / maxV) * innerH;
    const yBase = yScale(0);
    const step = innerW / companies.length;
    const barW = Math.min(54, step * 0.55);

    let bars = '';
    companies.forEach((c, idx) => {
      const rev = Number(c.kpis.revenueUsdBn || 0);
      const cx = pad.left + step * idx + step / 2;
      const x = cx - barW / 2;
      const y = yScale(rev);
      const bh = Math.max(4, yBase - y);
      const color = getBrandColor(c, idx);
      const lbl = shortLabel(c.name);
      const valStr = rev < 2 ? `$${rev.toFixed(2)}B` : `$${rev.toFixed(1)}B`;
      bars += `
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="5" fill="${color}" opacity="0.92"></rect>
        <text x="${cx.toFixed(1)}" y="${(y - 7).toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="800" fill="currentColor">${valStr}</text>
        <text x="${cx.toFixed(1)}" y="${h - 14}" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--text-muted)">${esc(lbl)}</text>
      `;
    });

    const midLabel = maxV < 2 ? `$${(maxV * 0.5).toFixed(2)}B` : `$${(maxV * 0.5).toFixed(0)}B`;
    return `
      <svg viewBox="0 0 ${w} ${h}" width="100%" style="min-width:320px;display:block;" role="img" aria-label="USD換算事業規模比較">
        <line x1="${pad.left}" y1="${yBase.toFixed(1)}" x2="${w - pad.right}" y2="${yBase.toFixed(1)}" stroke="var(--border-strong)" />
        <text x="${pad.left - 6}" y="${yBase + 4}" text-anchor="end" font-size="10" fill="var(--text-muted)">$0B</text>
        <line x1="${pad.left}" y1="${yScale(maxV * 0.5).toFixed(1)}" x2="${w - pad.right}" y2="${yScale(maxV * 0.5).toFixed(1)}" stroke="var(--border-color)" stroke-dasharray="2 3" />
        <text x="${pad.left - 6}" y="${(yScale(maxV * 0.5) + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--text-muted)">${midLabel}</text>
        ${bars}
      </svg>
    `;
  }

  function renderPositioningMapSvg(companies, selectedId) {
    const insurers = companies.filter((c) => c.metricType === 'insurer' && c.kpis.combinedRatio != null);
    const w = 760;
    const h = 440;
    const pad = { top: 36, right: 34, bottom: 52, left: 56 };
    const innerW = w - pad.left - pad.right;
    const innerH = h - pad.top - pad.bottom;

    const crMin = 76;
    const crMax = 96;
    const xScale = (cr) => pad.left + ((crMax - cr) / (crMax - crMin)) * innerW;

    const gMin = 0;
    const gMax = 9;
    const yScale = (g) => pad.top + ((gMax - g) / (gMax - gMin)) * innerH;

    const midX = xScale(88);
    const midY = yScale(4.8);

    let grid = `
      <rect x="${pad.left}" y="${pad.top}" width="${innerW}" height="${innerH}" fill="var(--bg-elevated)" rx="8" />
      <line x1="${midX.toFixed(1)}" y1="${pad.top}" x2="${midX.toFixed(1)}" y2="${pad.top + innerH}" stroke="var(--border-strong)" stroke-dasharray="4 4" />
      <line x1="${pad.left}" y1="${midY.toFixed(1)}" x2="${pad.left + innerW}" y2="${midY.toFixed(1)}" stroke="var(--border-strong)" stroke-dasharray="4 4" />
      <text x="${pad.left + 12}" y="${pad.top + 18}" font-size="11" font-weight="700" fill="var(--text-muted)">拡大挑戦・価格競争圏</text>
      <text x="${pad.left + innerW - 12}" y="${pad.top + 18}" text-anchor="end" font-size="11" font-weight="800" fill="#0D7377">高収益 × 高成長（最強象限）</text>
      <text x="${pad.left + 12}" y="${pad.top + innerH - 10}" font-size="11" font-weight="700" fill="var(--text-muted)">国内防衛・再編フェーズ</text>
      <text x="${pad.left + innerW - 12}" y="${pad.top + innerH - 10}" text-anchor="end" font-size="11" font-weight="700" fill="#0C2D48">規律優先・利益刈り取り</text>
    `;

    [94, 90, 86, 82, 78].forEach((cr) => {
      const x = xScale(cr);
      grid += `<text x="${x.toFixed(1)}" y="${h - 26}" text-anchor="middle" font-size="10.5" fill="var(--text-muted)">${cr}%</text>`;
    });
    [2, 4, 6, 8].forEach((g) => {
      const y = yScale(g);
      grid += `<text x="${pad.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="var(--text-muted)">+${g}%</text>`;
    });

    grid += `
      <text x="${pad.left + innerW / 2}" y="${h - 7}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--text-secondary)">← コンバインドレシオ高い（マージン薄） ｜ 引受収益力（低いほど優秀） →</text>
      <text x="15" y="${pad.top + innerH / 2}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--text-secondary)" transform="rotate(-90 15 ${pad.top + innerH / 2})">増収率（前年比 %）</text>
    `;

    const nodes = insurers.map((c) => {
      const cr = Math.min(crMax - 0.5, Math.max(crMin + 0.5, Number(c.kpis.combinedRatio)));
      const g = Math.min(gMax - 0.4, Math.max(gMin + 0.4, Number(c.kpis.revenueGrowthPct || 3)));
      return {
        c,
        cx: xScale(cr),
        cy: yScale(g),
        r: Math.max(8, Math.min(19, 5.5 + Math.sqrt(Number(c.kpis.revenueUsdBn || 5)) * 1.65)),
        label: shortLabel(c.name)
      };
    });

    const placedBoxes = nodes.map((n) => ({
      x1: n.cx - n.r,
      y1: n.cy - n.r,
      x2: n.cx + n.r,
      y2: n.cy + n.r,
      isCircle: true,
      id: n.c.id
    }));

    function overlapArea(b1, b2) {
      const ox = Math.max(0, Math.min(b1.x2, b2.x2) - Math.max(b1.x1, b2.x1));
      const oy = Math.max(0, Math.min(b1.y2, b2.y2) - Math.max(b1.y1, b2.y1));
      return ox * oy;
    }

    const labelNodes = [];
    [...nodes].sort((a, b) => b.r - a.r).forEach((n) => {
      const textW = Math.max(36, n.label.length * 7.2);
      const candidates = [
        { x: n.cx, y: n.cy - n.r - 6, anchor: 'middle', leader: false },
        { x: n.cx, y: n.cy + n.r + 14, anchor: 'middle', leader: false },
        { x: n.cx + n.r + 6, y: n.cy + 4, anchor: 'start', leader: false },
        { x: n.cx - n.r - 6, y: n.cy + 4, anchor: 'end', leader: false },
        { x: n.cx + n.r + 12, y: n.cy - n.r - 12, anchor: 'start', leader: true },
        { x: n.cx - n.r - 12, y: n.cy - n.r - 12, anchor: 'end', leader: true },
        { x: n.cx + n.r + 12, y: n.cy + n.r + 18, anchor: 'start', leader: true },
        { x: n.cx - n.r - 12, y: n.cy + n.r + 18, anchor: 'end', leader: true },
        { x: n.cx, y: n.cy - n.r - 22, anchor: 'middle', leader: true },
        { x: n.cx, y: n.cy + n.r + 28, anchor: 'middle', leader: true }
      ];

      let best = candidates[0];
      let bestScore = Infinity;

      for (const cand of candidates) {
        const bx1 = cand.anchor === 'middle' ? cand.x - textW / 2 : cand.anchor === 'start' ? cand.x : cand.x - textW;
        const bx2 = bx1 + textW;
        const by1 = cand.y - 11;
        const by2 = cand.y + 3;
        const box = { x1: bx1 - 2, y1: by1 - 2, x2: bx2 + 2, y2: by2 + 2 };

        let penalty = 0;
        if (bx1 < pad.left + 4 || bx2 > w - pad.right - 4 || by1 < pad.top + 4 || by2 > pad.top + innerH - 4) {
          penalty += 5000;
        }
        for (const other of placedBoxes) {
          if (other.id === n.c.id && other.isCircle) continue;
          penalty += overlapArea(box, other);
        }
        if (cand.leader) penalty += 15;
        if (penalty < bestScore) {
          bestScore = penalty;
          best = cand;
          best._box = box;
        }
      }

      placedBoxes.push(best._box);
      labelNodes.push({ n, best });
    });

    let bubbles = '';
    nodes.forEach((n, idx) => {
      const color = getBrandColor(n.c, idx);
      const isSelected = n.c.id === selectedId;
      const stroke = isSelected ? '#F59E0B' : '#FFFFFF';
      const sw = isSelected ? 3.2 : 1.6;
      bubbles += `
        <g class="map-bubble" data-bubble-id="${esc(n.c.id)}" style="cursor:pointer;">
          <circle cx="${n.cx.toFixed(1)}" cy="${n.cy.toFixed(1)}" r="${n.r.toFixed(1)}" fill="${color}" fill-opacity="0.86" stroke="${stroke}" stroke-width="${sw}" />
        </g>
      `;
    });

    labelNodes.forEach(({ n, best }) => {
      const isSelected = n.c.id === selectedId;
      if (best.leader) {
        bubbles += `<line x1="${n.cx.toFixed(1)}" y1="${n.cy.toFixed(1)}" x2="${best.x.toFixed(1)}" y2="${(best.y - 4).toFixed(1)}" stroke="var(--text-muted)" stroke-width="0.9" opacity="0.6" />`;
      }
      bubbles += `
        <text data-bubble-id="${esc(n.c.id)}" x="${best.x.toFixed(1)}" y="${best.y.toFixed(1)}" text-anchor="${best.anchor}" font-size="10.5" font-weight="${isSelected ? '800' : '700'}" fill="currentColor" style="cursor:pointer;">${esc(n.label)}</text>
      `;
    });

    return `
      <svg viewBox="0 0 ${w} ${h}" width="100%" style="min-width:520px;display:block;" role="img" aria-label="損保・再保険・ロイズ 戦略ポジショニングマップ">
        ${grid}
        ${bubbles}
      </svg>
    `;
  }

  function renderEcosystemDiagramSvg() {
    return `
      <svg viewBox="0 0 780 285" width="100%" style="min-width:560px;display:block;" role="img" aria-label="航空宇宙保険リスク移転バリューチェーン図解">
        <defs>
          <marker id="arrowHead" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" fill="#0D7377" />
          </marker>
        </defs>

        <rect x="12" y="34" width="142" height="156" rx="10" fill="var(--bg-elevated)" stroke="#047857" stroke-width="2" />
        <text x="83" y="58" text-anchor="middle" font-size="12" font-weight="800" fill="#047857">1. 航空・宇宙事業者</text>
        <text x="83" y="80" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">ANA / JAL / Delta / SIA</text>
        <text x="83" y="98" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">Airbus / Boeing</text>
        <text x="83" y="116" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">SpaceX / 衛星事業者</text>
        <text x="83" y="144" text-anchor="middle" font-size="10" fill="var(--text-muted)">機体・賠償責任保険</text>
        <text x="83" y="160" text-anchor="middle" font-size="10" fill="var(--text-muted)">打上げ・軌道上リスク</text>
        <text x="83" y="176" text-anchor="middle" font-size="10" font-weight="700" fill="#B45309">宇宙保険規模 約$550M</text>

        <line x1="154" y1="112" x2="180" y2="112" stroke="#0D7377" stroke-width="2.2" marker-end="url(#arrowHead)" />

        <rect x="184" y="34" width="128" height="156" rx="10" fill="var(--bg-elevated)" stroke="#1D4ED8" stroke-width="2" />
        <text x="248" y="58" text-anchor="middle" font-size="12" font-weight="800" fill="#1D4ED8">2. ブローカー</text>
        <text x="248" y="84" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">Marsh / WTW</text>
        <text x="248" y="102" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">Gallagher / Acrisure</text>
        <text x="248" y="132" text-anchor="middle" font-size="10" fill="var(--text-muted)">世界中の引受枠調達</text>
        <text x="248" y="148" text-anchor="middle" font-size="10" fill="var(--text-muted)">スリップ設計・料率交渉</text>
        <text x="248" y="172" text-anchor="middle" font-size="10" font-weight="700" fill="#1D4ED8">一般航空 5〜6%ソフト化</text>

        <line x1="312" y1="112" x2="338" y2="112" stroke="#0D7377" stroke-width="2.2" marker-end="url(#arrowHead)" />

        <rect x="342" y="34" width="144" height="156" rx="10" fill="var(--bg-elevated)" stroke="#0C2D48" stroke-width="2" />
        <text x="414" y="58" text-anchor="middle" font-size="12" font-weight="800" fill="var(--navy)">3. 元受・国内3メガ</text>
        <text x="414" y="80" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">Allianz / AXA XL</text>
        <text x="414" y="98" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">Chubb / AIG</text>
        <text x="414" y="116" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">東京海上・三井住友・損保J</text>
        <text x="414" y="144" text-anchor="middle" font-size="10" fill="var(--text-muted)">主幹事と共同引受</text>
        <text x="414" y="160" text-anchor="middle" font-size="10" fill="var(--text-muted)">国内案件＋海外子会社網</text>
        <text x="414" y="176" text-anchor="middle" font-size="10" font-weight="700" fill="#0D7377">世界航空市場 約$5.55B</text>

        <line x1="486" y1="112" x2="512" y2="112" stroke="#0D7377" stroke-width="2.2" marker-end="url(#arrowHead)" />

        <rect x="516" y="34" width="122" height="156" rx="10" fill="var(--bg-elevated)" stroke="#D97706" stroke-width="2" />
        <text x="577" y="58" text-anchor="middle" font-size="12" font-weight="800" fill="#B45309">4. ロイズ市場</text>
        <text x="577" y="80" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">TMK 510 / Atrium 609</text>
        <text x="577" y="98" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">Beazley / Hiscox</text>
        <text x="577" y="116" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">Lancashire / MS Amlin</text>
        <text x="577" y="144" text-anchor="middle" font-size="10" fill="var(--text-muted)">価格設定の中枢</text>
        <text x="577" y="160" text-anchor="middle" font-size="10" fill="var(--text-muted)">シンジケート協調</text>
        <text x="577" y="176" text-anchor="middle" font-size="10" font-weight="700" fill="#B91C1C">航空のみ準備金積増</text>

        <line x1="638" y1="112" x2="664" y2="112" stroke="#0D7377" stroke-width="2.2" marker-end="url(#arrowHead)" />

        <rect x="668" y="34" width="102" height="156" rx="10" fill="var(--bg-elevated)" stroke="#0D7377" stroke-width="2" />
        <text x="719" y="58" text-anchor="middle" font-size="12" font-weight="800" fill="#0D7377">5. 再保険4強</text>
        <text x="719" y="84" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">Munich Re</text>
        <text x="719" y="102" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">Swiss Re</text>
        <text x="719" y="120" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">Hannover Re</text>
        <text x="719" y="138" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">SCOR</text>
        <text x="719" y="166" text-anchor="middle" font-size="10" font-weight="700" fill="#0D7377">合算率 78〜84%台</text>

        <rect x="12" y="208" width="758" height="64" rx="8" fill="var(--bg-subtle)" stroke="var(--border-color)" />
        <text x="26" y="231" font-size="11.5" font-weight="800" fill="var(--navy)">2026〜2027 マーケットの力学：</text>
        <text x="206" y="231" font-size="11" fill="var(--text-secondary)">① Air India 171便やSpainSat NG II(4億ドル)等の大型損害が再保険料率の極端なソフト化を抑制</text>
        <text x="26" y="253" font-size="11" fill="var(--text-secondary)">② ロシア航空機リース判決後の戦争危険条項厳格化 ＆ Marsh・Gallagher・Acrisure等の人材獲得戦が加速</text>
      </svg>
    `;
  }

  function renderMsigArchitectureSvg() {
    return `
      <svg viewBox="0 0 780 330" width="100%" style="min-width:560px;display:block;" role="img" aria-label="三井住友海上グループ 2027年新体制アーキテクチャ図解">
        <defs>
          <marker id="msigArrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" fill="#005BAC" />
          </marker>
        </defs>

        <!-- Holding Company -->
        <rect x="140" y="12" width="500" height="64" rx="12" fill="var(--bg-elevated)" stroke="#005BAC" stroke-width="2.4" />
        <text x="390" y="36" text-anchor="middle" font-size="14" font-weight="800" fill="#005BAC">三井住友海上グループ株式会社（2027年4月 商号変更予定）</text>
        <text x="390" y="57" text-anchor="middle" font-size="11" font-weight="600" fill="var(--text-secondary)">統一ブランド「MSIG」・海外事業運営機能を持株会社へ集約・2030年度修正利益目標 8,000億円</text>

        <!-- Connectors -->
        <line x1="250" y1="76" x2="132" y2="106" stroke="#005BAC" stroke-width="1.8" marker-end="url(#msigArrow)" />
        <line x1="390" y1="76" x2="390" y2="106" stroke="#005BAC" stroke-width="1.8" marker-end="url(#msigArrow)" />
        <line x1="530" y1="76" x2="648" y2="106" stroke="#005BAC" stroke-width="1.8" marker-end="url(#msigArrow)" />

        <!-- Pillar 1: Domestic -->
        <rect x="14" y="110" width="236" height="206" rx="10" fill="var(--bg-elevated)" stroke="#047857" stroke-width="2" />
        <text x="132" y="134" text-anchor="middle" font-size="12.5" font-weight="800" fill="#047857">1. 国内中核（2027年4月合併）</text>
        <text x="132" y="158" text-anchor="middle" font-size="11.5" font-weight="700" fill="currentColor">三井住友海上あいおい損害保険</text>
        <text x="132" y="176" text-anchor="middle" font-size="10.5" fill="var(--text-secondary)">存続会社：三井住友海上／シナジー年1,500億円</text>
        <line x1="32" y1="188" x2="232" y2="188" stroke="var(--border-color)" />
        <text x="132" y="206" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">三井住友海上ダイレクト（改称）</text>
        <text x="132" y="224" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">三井住友海上リスク総研（改称）</text>
        <text x="132" y="246" text-anchor="middle" font-size="10.5" fill="var(--text-secondary)">生保2社も2028年10月合併向け協議</text>
        <text x="132" y="264" text-anchor="middle" font-size="10.5" fill="var(--text-secondary)">第1〜第3線管理・業務改善計画を完全統合</text>
        <rect x="28" y="278" width="208" height="26" rx="6" fill="rgba(4,120,87,0.12)" />
        <text x="132" y="295" text-anchor="middle" font-size="10.5" font-weight="800" fill="#047857">宇宙保険50年超：月保険・JAXA宇宙旅行</text>

        <!-- Pillar 2: Global Platforms -->
        <rect x="268" y="110" width="244" height="206" rx="10" fill="var(--bg-elevated)" stroke="#005BAC" stroke-width="2" />
        <text x="390" y="134" text-anchor="middle" font-size="12.5" font-weight="800" fill="#005BAC">2. 海外5大直轄プラットフォーム</text>
        <text x="390" y="158" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">MS Amlin（ロイズ2001・合算率85.4%）</text>
        <text x="390" y="176" text-anchor="middle" font-size="10.5" fill="var(--text-secondary)">C. Dart新CEO／キャットボンド1.5億ドル</text>
        <text x="390" y="198" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">MSIG UK（建設・海上貨物新設）</text>
        <text x="390" y="216" text-anchor="middle" font-size="10.5" fill="var(--text-secondary)">MS Amlinとの二枚看板引受で非日系開拓</text>
        <text x="390" y="238" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">MS Reinsurance（1〜9月期 40億ドル）</text>
        <text x="390" y="256" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">MSIG USA（保証・余剰ライン新設）</text>
        <rect x="282" y="278" width="216" height="26" rx="6" fill="rgba(0,91,172,0.12)" />
        <text x="390" y="295" text-anchor="middle" font-size="10.5" font-weight="800" fill="#005BAC">MSIG Asia（15市場）／ MS First Capital</text>

        <!-- Pillar 3: Capital & Alliances -->
        <rect x="530" y="110" width="236" height="206" rx="10" fill="var(--bg-elevated)" stroke="#7C3AED" stroke-width="2" />
        <text x="648" y="134" text-anchor="middle" font-size="12.5" font-weight="800" fill="#7C3AED">3. 政策株売却 → 成長投資</text>
        <text x="648" y="158" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">W. R. Berkley 15%出資完了</text>
        <text x="648" y="176" text-anchor="middle" font-size="10.5" fill="var(--text-secondary)">約5,650億円／北米スペシャルティ協業</text>
        <line x1="548" y1="188" x2="748" y2="188" stroke="var(--border-color)" />
        <text x="648" y="206" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">Barings 18%持分取得合意</text>
        <text x="648" y="224" text-anchor="middle" font-size="10.5" fill="var(--text-secondary)">約2,234億円／運用資産4,210億ドル超</text>
        <text x="648" y="246" text-anchor="middle" font-size="10.5" fill="var(--text-secondary)">政策保有株ゼロ化で資本効率を飛躍改善</text>
        <text x="648" y="264" text-anchor="middle" font-size="10.5" fill="var(--text-secondary)">2026年度 配当170円・自社株買い2,700億円</text>
        <rect x="544" y="278" width="208" height="26" rx="6" fill="rgba(124,58,237,0.12)" />
        <text x="648" y="295" text-anchor="middle" font-size="10.5" font-weight="800" fill="#7C3AED">引受×運用の両輪収益モデルへ</text>
      </svg>
    `;
  }

  return {
    getBrandColor,
    renderCompanyHistorySvg,
    renderCompanyRevenueSvg,
    renderCompareCrTrendSvg,
    renderCompareBreakdownSvg,
    renderCompareScaleSvg,
    renderPositioningMapSvg,
    renderEcosystemDiagramSvg,
    renderMsigArchitectureSvg
  };
})();
