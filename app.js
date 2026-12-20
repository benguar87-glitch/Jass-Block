// Globale Variablen
let roundsTeam1 = [];
let roundsTeam2 = [];
let roundsMeta = [];
let chart;
let moodChart;
let games = [];
let currentGameId = null;
let gameFinished = false;
let preparingNewGame = false;
let savedSettings = null;
const themeStorageKey = 'studiJassTheme';
const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)');
let manualThemePreference = null;

function updateThemeToggleButton(currentTheme) {
  const btn = document.getElementById('themeToggleBtn');
  if (!btn) return;
  const nextMode = currentTheme === 'dark' ? 'light' : 'dark';
  btn.textContent = nextMode === 'dark' ? '🌙' : '☀️';
  btn.setAttribute('aria-label', `In den ${nextMode === 'dark' ? 'Dunkelmodus' : 'Hellmodus'} wechseln`);
}

function applyTheme(theme, persistPreference) {
  const normalized = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', normalized);
  updateThemeToggleButton(normalized);
  if (persistPreference) {
    manualThemePreference = normalized;
    localStorage.setItem(themeStorageKey, normalized);
  } else {
    manualThemePreference = null;
    localStorage.removeItem(themeStorageKey);
  }
  updateThemeResetVisibility();
}

function updateThemeResetVisibility() {
  const resetBtn = document.getElementById('themeResetBtn');
  if (!resetBtn) return;
  resetBtn.style.display = manualThemePreference ? 'inline-flex' : 'none';
}

function resetThemePreference() {
  manualThemePreference = null;
  localStorage.removeItem(themeStorageKey);
  applyTheme(systemPrefersDark.matches ? 'dark' : 'light', false);
}

function initializeThemeToggle() {
  const stored = localStorage.getItem(themeStorageKey);
  if (stored === 'dark' || stored === 'light') {
    applyTheme(stored, true);
    manualThemePreference = stored;
  } else {
    applyTheme(systemPrefersDark.matches ? 'dark' : 'light', false);
  }
  systemPrefersDark.addEventListener('change', (event) => {
    if (manualThemePreference) return;
    applyTheme(event.matches ? 'dark' : 'light', false);
  });
  const toggleBtn = document.getElementById('themeToggleBtn');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      const next = current === 'dark' ? 'light' : 'dark';
      applyTheme(next, true);
    });
  }
  const resetBtn = document.getElementById('themeResetBtn');
  if (resetBtn) {
    resetBtn.addEventListener('click', resetThemePreference);
  }
}

initializeThemeToggle();
let pendingRoundDeleteIndex = null;
let pendingGameDeleteId = null;

const pointValueLabelPlugin = {
  id: 'pointValueLabelPlugin',
  afterDatasetsDraw(chart, _args, options = {}) {
    if (!options.enabled) return;
    const ctx = chart.ctx;
    const font = options.font || '600 14px Arial';
    const offsetY = options.offsetY ?? -10;
    const textBaseline = options.textBaseline || 'bottom';
    const textAlign = options.textAlign || 'center';
    const chartArea = chart.chartArea || {};
    const topBoundary = (chartArea.top ?? 0) + (options.topGuard ?? 10);
    const bottomBoundary = (chartArea.bottom ?? chart.height) - (options.bottomGuard ?? 4);
    chart.data.datasets.forEach((dataset, datasetIndex) => {
      const meta = chart.getDatasetMeta(datasetIndex);
      if (!meta || !meta.data) return;
      meta.data.forEach((element, dataIndex) => {
        const total = dataset.pointTotals?.[dataIndex];
        if (total == null) return;
        ctx.save();
        ctx.font = font;
        ctx.textBaseline = textBaseline;
        ctx.textAlign = textAlign;
        ctx.fillStyle = options.useDatasetColor ? (dataset.borderColor || '#111') : (options.color || '#111');
        const rawY = element.y + offsetY;
        const clampedY = Math.min(bottomBoundary, Math.max(topBoundary, rawY));
        ctx.fillText(`${total}`, element.x, clampedY);
        ctx.restore();
      });
    });
  }
};
if (window.Chart && Chart.register) {
  Chart.register(pointValueLabelPlugin);
}

function setSectionExpanded(contentId, expanded) {
  const content = document.getElementById(contentId);
  if (!content) return;
  if (expanded) content.classList.add('expanded');
  else content.classList.remove('expanded');
  const indicatorId = contentId.replace('BreakdownContent', 'Indicator');
  const indicator = document.getElementById(indicatorId);
  if (indicator) indicator.textContent = expanded ? '▾' : '▸';
}

function toggleBreakdownSection(contentId) {
  const content = document.getElementById(contentId);
  if (!content) return;
  const expanded = !content.classList.contains('expanded');
  setSectionExpanded(contentId, expanded);
}

function openSection(contentId) {
  setSectionExpanded(contentId, true);
}

function closeSection(contentId) {
  setSectionExpanded(contentId, false);
}

function ensureIdleBreakdownState() {
  if (!hasActiveGame() && !preparingNewGame) {
    openSection('settingsBreakdownContent');
    closeSection('pointsBreakdownContent');
    closeSection('newRoundBreakdownContent');
    closeSection('roundDetailsBreakdownContent');
    closeSection('savedGamesBreakdownContent');
  }
}

function hasActiveGame() {
  return (roundsTeam1.length + roundsTeam2.length) > 0;
}

function updateStartButtonState() {
  const btn = document.getElementById('startGameToggle');
  if (!btn) return;
  const cancel = document.getElementById('cancelNewGameBtn');
  if (cancel) cancel.style.display = preparingNewGame ? 'inline-flex' : 'none';
  if (preparingNewGame) {
    btn.textContent = 'Spiel starten';
    return;
  }
  btn.textContent = hasActiveGame() ? 'Neues Spiel starten' : 'Spiel starten';
}

function clearSettingsForNewGame() {
  ['team1Name','team2Name','targetPoints1','targetPoints2'].forEach(id => {
    const input = document.getElementById(id);
    if (input) input.value = '';
  });
}

function restoreSavedSettings() {
  if (!savedSettings) return;
  document.getElementById('team1Name').value = savedSettings.team1Name;
  document.getElementById('team2Name').value = savedSettings.team2Name;
  document.getElementById('targetPoints1').value = savedSettings.targetPoints1;
  document.getElementById('targetPoints2').value = savedSettings.targetPoints2;
  savedSettings = null;
}

function beginNewGamePreparation() {
  if (preparingNewGame) return;
  hideVictoryAnimation();
  savedSettings = {
    team1Name: document.getElementById('team1Name').value,
    team2Name: document.getElementById('team2Name').value,
    targetPoints1: document.getElementById('targetPoints1').value,
    targetPoints2: document.getElementById('targetPoints2').value
  };
  clearSettingsForNewGame();
  ensureDefaultTargetPoints();
  preparingNewGame = true;
  unlockSettings();
  prepareForNewGame();
  updateStartButtonState();
}

function validateGameSettings() {
  const t1 = document.getElementById("team1Name");
  const t2 = document.getElementById("team2Name");
  const p1 = document.getElementById("targetPoints1");
  const p2 = document.getElementById("targetPoints2");
  const msg = document.getElementById("validationMessage");
  
  if (!t1.value.trim() || !t2.value.trim() || !p1.value || !p2.value) {
    if (msg) {
      msg.textContent = "Bitte füllen Sie alle Team-Namen und Zielpunkte aus, bevor Sie das Spiel starten.";
      msg.style.display = "block";
    } else {
      alert("Bitte füllen Sie alle Team-Namen und Zielpunkte aus, bevor Sie das Spiel starten.");
    }
    return false;
  }
  if (msg) msg.style.display = "none";
  return true;
}

function handleStartButtonClick() {
  if (preparingNewGame) {
    if (!validateGameSettings()) return;
    preparingNewGame = false;
    savedSettings = null;
    newGame();
    startGame();
    return;
  }
  if (hasActiveGame()) {
    beginNewGamePreparation();
    return;
  }
  if (!validateGameSettings()) return;
  startGame();
}

function cancelNewGamePreparation() {
  if (!preparingNewGame) return;
  const msg = document.getElementById("validationMessage");
  if (msg) msg.style.display = "none";
  preparingNewGame = false;
  restoreSavedSettings();
  if (hasActiveGame()) {
    lockSettings();
  }
  startGame();
  updateStartButtonState();
}

function startGame() {
  hideVictoryAnimation();
  closeSection('settingsBreakdownContent');
  if (!gameFinished) {
    setRoundEntryEnabled(true);
    openSection('newRoundBreakdownContent');
  }
  openSection('pointsBreakdownContent');
}

function prepareForNewGame() {
  openSection('settingsBreakdownContent');
  closeSection('newRoundBreakdownContent');
  closeSection('pointsBreakdownContent');
  setRoundEntryEnabled(false);
}

function setRoundEntryEnabled(enabled) {
  const ids = ['roundTeam1','roundTeam2','roundWeis1','roundWeis2'];
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = !enabled;
  });
  const btn = document.getElementById('addRoundBtn');
  if (btn) {
    btn.disabled = !enabled || gameFinished;
    if (enabled && !gameFinished) updateAddButtonState();
  }
  const section = document.getElementById('newRoundBreakdownContent');
  if (section) {
    section.classList.toggle('disabled', !enabled);
  }
}

function setCardInputsDisabled(disabled) {
  ['roundTeam1','roundTeam2'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = disabled;
  });
}

function ensureDefaultTargetPoints() {
  ['targetPoints1','targetPoints2'].forEach(id => {
    const input = document.getElementById(id);
    if (!input) return;
    if ((input.value ?? '').toString().trim() === '') {
      input.value = '1000';
    }
  });
}

function showVictoryAnimation(winner, scoreDetail) {
  const overlay = document.getElementById('victoryOverlay');
  const message = document.getElementById('victoryMessage');
  if (!overlay || !message) return;
  const winnerText = winner === 'Beide Teams (gleichzeitig)' ? 'Beide Teams haben gewonnen!' : `${winner} hat gewonnen!`;
  const detailSuffix = scoreDetail ? ` ${scoreDetail} Punkten erreicht` : '';
  message.textContent = `🏆 ${winnerText}${detailSuffix}`;
  overlay.setAttribute('aria-hidden', 'false');
  overlay.classList.add('active');
  document.body.classList.add('victory-mode');
}

function hideVictoryAnimation() {
  const overlay = document.getElementById('victoryOverlay');
  if (!overlay) return;
  overlay.setAttribute('aria-hidden', 'true');
  overlay.classList.remove('active');
  document.body.classList.remove('victory-mode');
}

function goToSettingsForNewGame() {
  hideVictoryAnimation();
  beginNewGamePreparation();
}

// Hilfsfunktion: kumulative Summe
function cumulative(arr) {
  let sum = 0;
  return arr.map(v => sum += v);
}

// Zielpunkte pro Team ermitteln
function getTargetPoints(teamNumber) {
  const t1 = Number(document.getElementById("targetPoints1").value);
  const t2 = Number(document.getElementById("targetPoints2").value);
  // Direkte Zielpunkte pro Team (ohne kleinere/gereizte Sonderlogik)
  return teamNumber === 1 ? t1 : t2;
}

function lockSettings() {
  document.getElementById("team1Name").disabled = true;
  document.getElementById("team2Name").disabled = true;
  document.getElementById("targetPoints1").disabled = true;
  document.getElementById("targetPoints2").disabled = true;
}

function unlockSettings() {
  document.getElementById("team1Name").disabled = false;
  document.getElementById("team2Name").disabled = false;
  document.getElementById("targetPoints1").disabled = false;
  document.getElementById("targetPoints2").disabled = false;
}

// Runde hinzufügen
function addRound() {
  if (gameFinished) { alert("Das Spiel ist beendet. Neues Spiel starten."); return; }

  // Keine Prüfung für gereizte/ungerade Spielerzahl mehr

  // In normal rounds, calculate a missing team's points from the 160-point total.
  const roundTeam1Input = document.getElementById("roundTeam1");
  const roundTeam2Input = document.getElementById("roundTeam2");
  const match1Checkbox = document.getElementById("roundMatch1");
  const match2Checkbox = document.getElementById("roundMatch2");
  const finish1Checkbox = document.getElementById("roundFinish1");
  const finish2Checkbox = document.getElementById("roundFinish2");
  const r1val = roundTeam1Input.value;
  const r2val = roundTeam2Input.value;
  let base1 = r1val === "" ? null : Number(r1val);
  let base2 = r2val === "" ? null : Number(r2val);

  const match1 = (match1Checkbox?.checked === true) || base1 === 260;
  const match2 = (match2Checkbox?.checked === true) || base2 === 260;
  const finish1 = finish1Checkbox?.checked === true;
  const finish2 = finish2Checkbox?.checked === true;
  if (match1) {
    base1 = 260;
    if (match1Checkbox) match1Checkbox.checked = true;
  }
  if (match2) {
    base2 = 260;
    if (match2Checkbox) match2Checkbox.checked = true;
  }

  let weis1 = Number(document.getElementById("roundWeis1").value) || 0;
  let weis2 = Number(document.getElementById("roundWeis2").value) || 0;

  // Weisungen: max 3-stellige Zahlen
  if (weis1 < 0 || weis1 > 990 || weis2 < 0 || weis2 > 990) { alert("Weis muss zwischen 0 und 990 liegen."); return; }
  // Weisungen müssen Vielfache von 10 sein
  if ((weis1 % 10) !== 0 || (weis2 % 10) !== 0) { alert("Weis muss ein Vielfaches von 10 sein (0, 10, 20, ...)."); return; }

  if (match1 && match2) {
    alert("Nur ein Team kann ein Match spielen.");
    return;
  }

  if (finish1 && finish2) {
    alert("Nur ein Team kann als fertig markiert werden.");
    return;
  }

  if (finish1 || finish2) {
    const finishingBase = finish1 ? base1 : base2;
    const opposingMatch = finish1 ? match2 : match1;
    if (opposingMatch) {
      alert("Nur das fertige Team kann in dieser Runde ein Match markieren.");
      return;
    }
    if (finishingBase === null) {
      alert("Bitte die Kartenpunkte des fertigen Teams eingeben.");
      return;
    }
    if (finish1) {
      base2 = 0;
      weis2 = 0;
    } else {
      base1 = 0;
      weis1 = 0;
    }
  } else {
    // Match-Regel: bei Match 260 Kartenpunkte, Gegner 0
    if (match1) { base2 = 0; }
    if (match2) { base1 = 0; }

    // Berechne fehlende Kartenpunkte
    if (base1 === null && base2 === null) {
      alert("Bitte die Kartenpunkte für mindestens ein Team eingeben."); return;
    }
    if (base1 === null) base1 = 160 - base2;
    if (base2 === null) base2 = 160 - base1;
  }

  // Normale Runden müssen Kartenpunkte zwischen 0 und 160 haben (oder 260 für Match).
  if (!match1 && !match2) {
    if (base1 !== null && !isCardPointValueAllowed(base1)) { alert("Kartenpunkte müssen 0-160 oder 260 sein."); return; }
    if (base2 !== null && !isCardPointValueAllowed(base2)) { alert("Kartenpunkte müssen 0-160 oder 260 sein."); return; }
  }

  let p1 = base1 + weis1;
  let p2 = base2 + weis2;

  if (finish1 || finish2) {
    const team = finish1 ? 1 : 2;
    const teamPoints = team === 1 ? p1 : p2;
    const currentPoints = (team === 1 ? roundsTeam1 : roundsTeam2).reduce((sum, points) => sum + points, 0);
    const targetPoints = getTargetPoints(team);
    if (currentPoints + teamPoints < targetPoints) {
      const teamName = document.getElementById(`team${team}Name`).value || `Team ${team}`;
      const shortfall = targetPoints - currentPoints - teamPoints;
      alert(`${teamName} erreicht das Ziel mit diesen Punkten noch nicht. Es fehlen noch ${shortfall} Punkte. Bitte Punktzahl korrigieren oder „Fertig“ deaktivieren, um die Runde normal zu zählen.`);
      return;
    }
  }

  roundsTeam1.push(p1);
  roundsTeam2.push(p2);
  // store per-round metadata so we can show breakdowns later
  roundsMeta.push({ match: (match1 ? 1 : (match2 ? 2 : 0)), base1: base1, base2: base2, weis1: weis1, weis2: weis2, winner: finish1 ? 1 : (finish2 ? 2 : 0) });

  // Nach der ersten Runde Einstellungen sperren
  if (roundsTeam1.length === 1) lockSettings();

  roundTeam1Input.value = "";
  roundTeam2Input.value = "";
  document.getElementById("roundWeis1").value = "";
  document.getElementById("roundWeis2").value = "";
  if (match1Checkbox) match1Checkbox.checked = false;
  if (match2Checkbox) match2Checkbox.checked = false;
  if (finish1Checkbox) finish1Checkbox.checked = false;
  if (finish2Checkbox) finish2Checkbox.checked = false;
  // Re-enable both card inputs after adding round
  document.getElementById("roundTeam1").disabled = false;
  document.getElementById("roundTeam2").disabled = false;

  updateSummary();
  updateChart();
  focusActiveChart();
  renderRounds();
  saveCurrentGame();
  checkGameEnd();
}

// Gesamtpunkte & Gewinneranzeige
function updateSummary() {
  let sum1 = roundsTeam1.reduce((a,b)=>a+b,0);
  let sum2 = roundsTeam2.reduce((a,b)=>a+b,0);
  const name1 = document.getElementById("team1Name").value.substring(0,50) || 'Team 1';
  const name2 = document.getElementById("team2Name").value.substring(0,50) || 'Team 2';

  const target1 = getTargetPoints(1);
  const target2 = getTargetPoints(2);

  // Helper: generate a small circular progress SVG showing percent-to-target

function makeLeaderSVG(isLeader, color) {
  // Strongly simplified stylized icons for clarity:
  // Leader: right-pointing filled triangle (arrow-like)
  // Trailer: small rounded square
  const fill = color || '#9e9e9e';
  if (isLeader) {
    return `<svg viewBox="0 0 24 24" role="img" aria-hidden="true" class="summary-icon"><polygon points="4,4 20,12 4,20" fill="${fill}"/></svg>`;
  } else {
    return `<svg viewBox="0 0 24 24" role="img" aria-hidden="true" class="summary-icon"><rect x="6" y="6" width="12" height="12" rx="3" ry="3" fill="${fill}"/></svg>`;
  }
}

// reopen updateSummary body (continues)

  // Determine which team is proportionally closer to its target
  const pct1 = target1 > 0 ? Math.min(1, sum1 / target1) : 0;
  const pct2 = target2 > 0 ? Math.min(1, sum2 / target2) : 0;

  // Determine colors: leading green, other orange; tie -> both orange
  let p1Class = 'pointsOrange', p2Class = 'pointsOrange';
  if (sum1>sum2) p1Class = 'pointsGreen';
  if (sum2>sum1) p2Class = 'pointsGreen';

  // map CSS classes to the same colors used for scores
  const colorFromClass = (cls) => cls === 'pointsGreen' ? '#0a8a2d' : '#d97706';
  const svg1 = makeLeaderSVG(pct1 >= pct2, colorFromClass(p1Class));
  const svg2 = makeLeaderSVG(pct2 > pct1, colorFromClass(p2Class));

  const col1 = `<div class="summary-line">${svg1}<span class="summary-team-name">${name1}:</span><span class="sumValue"><span class="${p1Class}">${sum1}</span> / ${target1}</span></div>`;
  const col2 = `<div class="summary-line">${svg2}<span class="summary-team-name">${name2}:</span><span class="sumValue"><span class="${p2Class}">${sum2}</span> / ${target2}</span></div>`;

  // add data-team attributes so clicks can toggle breakdowns
  // add onclick handlers so toggling works reliably
  const col1WithData = col1.replace('class="summary-line"', 'class="summary-line" onclick="toggleBreakdown(1)"');
  const col2WithData = col2.replace('class="summary-line"', 'class="summary-line" onclick="toggleBreakdown(2)"');

  const el1 = document.getElementById('sumTeam1');
  const el2 = document.getElementById('sumTeam2');
  // preserve existing breakdown wrapper elements (if any) and re-attach after updating header
  const bd1el = document.getElementById('breakdownTeam1');
  const bd2el = document.getElementById('breakdownTeam2');
  if (el1) {
    // set header only, then re-attach the existing breakdown element so its id stays available
    el1.innerHTML = col1WithData;
    if (bd1el) el1.appendChild(bd1el);
  }
  if (el2) {
    el2.innerHTML = col2WithData;
    if (bd2el) el2.appendChild(bd2el);
  }
  updateStartButtonState();
  renderRoundDetailsTable();
  updateRoundTeamLabels();
}

function updateRoundTeamLabels() {
  const label1 = document.getElementById('roundTeamLabel1');
  const label2 = document.getElementById('roundTeamLabel2');
  const name1 = document.getElementById('team1Name').value.trim() || 'Team 1';
  const name2 = document.getElementById('team2Name').value.trim() || 'Team 2';
  if (label1) label1.textContent = name1;
  if (label2) label2.textContent = name2;
}

// Render per-round breakdown for a team (shows total points and match flag)
function renderTeamBreakdown(team) {
  const container = document.getElementById('breakdownTeam' + team);
  if (!container) return;
  container.innerHTML = '';
  const arr = team === 1 ? roundsTeam1 : roundsTeam2;
  if (!arr || arr.length === 0) {
    container.innerHTML = '<div class="small">Noch keine Runden</div>';
    return;
  }
  const table = document.createElement('table');
  table.className = 'team-breakdown-table';
  const thead = document.createElement('thead');
  thead.innerHTML = `<tr><th>Runde</th><th>Kartenpunkte</th><th>Weisung</th></tr>`;
  table.appendChild(thead);
  const tbody = document.createElement('tbody');
  arr.forEach((p, i) => {
    const meta = roundsMeta[i] || {};
    const row = document.createElement('tr');
    const cards = team === 1 ? meta.base1 : meta.base2;
    const weis = team === 1 ? meta.weis1 : meta.weis2;
    const isMatch = meta.match === team;
    const cardDisplay = isMatch ? 'Match' : calculateCardForRow(cards, weis, p);
    const weisDisplay = Number.isFinite(weis) ? weis : Math.max(p - (Number.isFinite(cards) ? cards : 0), 0);
    row.innerHTML = `<td class="round-label">${i+1}</td><td>${cardDisplay}</td><td>${weisDisplay}</td>`;
    tbody.appendChild(row);
  });
  table.appendChild(tbody);
  container.appendChild(table);
}

function calculateCardForRow(cards, weis, total) {
  let cardPts = Number.isFinite(cards) ? cards : null;
  const weisPts = Number.isFinite(weis) ? weis : null;
  if (cardPts === null && weisPts !== null) cardPts = Math.max(total - weisPts, 0);
  if (cardPts === null) cardPts = Math.max(total - (weisPts || 0), 0);
  return Number.isFinite(cardPts) ? cardPts : 0;
}

function renderRoundDetailsTable() {
  const container = document.getElementById('roundDetailsContainer');
  if (!container) return;
  if (!roundsTeam1.length) {
    container.innerHTML = '<div class="small">Noch keine Runden</div>';
    return;
  }
  const team1Name = document.getElementById('team1Name').value || 'Team 1';
  const team2Name = document.getElementById('team2Name').value || 'Team 2';
  const cumulative1 = cumulative(roundsTeam1);
  const cumulative2 = cumulative(roundsTeam2);
  const table = document.createElement('table');
  table.className = 'round-details-table';
  const thead = document.createElement('thead');
  thead.innerHTML = `<tr><th>Runde</th><th>${team1Name}</th><th>${team2Name}</th></tr>`;
  table.appendChild(thead);
  const tbody = document.createElement('tbody');
  for (let roundIdx = roundsTeam1.length - 1; roundIdx >= 0; roundIdx--) {
    const p1 = roundsTeam1[roundIdx] || 0;
    const p2 = roundsTeam2[roundIdx] || 0;
    const meta = roundsMeta[roundIdx] || {};
    const row = document.createElement('tr');
    const t1Detail = formatRoundDetail(meta, 1, p1, cumulative1[roundIdx]);
    const t2Detail = formatRoundDetail(meta, 2, p2, cumulative2[roundIdx]);
    row.innerHTML = `<td class="round-label"><button class="round-delete" type="button" onclick="deleteRound(${roundIdx})" aria-label="Runde ${roundIdx+1} löschen">✕</button><span>${roundIdx+1}</span></td><td>${t1Detail}</td><td>${t2Detail}</td>`;
    tbody.appendChild(row);
  }
  table.appendChild(tbody);
  container.innerHTML = '';
  container.appendChild(table);
}

function formatRoundDetail(meta, team, total, cumulativeTotal) {
  const isMatch = meta.match === team;
  const cards = team === 1 ? meta.base1 : meta.base2;
  const weis = team === 1 ? meta.weis1 : meta.weis2;
  const cumulSpan = formatCumulativeSuffix(cumulativeTotal);
  if (isMatch) {
    const weisPts = Number.isFinite(weis) ? weis : 0;
    return `<span class="round-detail-points"><span>Match</span><span aria-hidden="true">/</span><span>${weisPts}</span>${cumulSpan}</span>`;
  }
  let cardPts = Number.isFinite(cards) ? cards : null;
  let weisPts = Number.isFinite(weis) ? weis : null;
  if (cardPts === null && weisPts === null) {
    cardPts = total;
    weisPts = 0;
  } else if (cardPts === null) {
    cardPts = Math.max(total - weisPts, 0);
  } else if (weisPts === null) {
    weisPts = Math.max(total - cardPts, 0);
  }
  cardPts = Number.isFinite(cardPts) ? cardPts : 0;
  weisPts = Number.isFinite(weisPts) ? weisPts : 0;
  return `<span class="round-detail-points"><span>${cardPts}</span><span aria-hidden="true">/</span><span>${weisPts}</span>${cumulSpan}</span>`;
}

function formatCumulativeSuffix(total) {
  if (!Number.isFinite(total)) return '';
  return `<span class="round-total">(${total})</span>`;
}

function toggleBreakdown(team) {
  const container = document.getElementById('breakdownTeam' + team);
  if (!container) return;
  const isHidden = container.style.display === 'none' || container.style.display === '';
  if (isHidden) {
    renderTeamBreakdown(team);
    container.style.display = 'block';
  } else {
    container.style.display = 'none';
  }
}

// Keep delegation fallback removed; using inline onclick on summary-lines for reliability

// Liniendiagramm
function getMoodIcon(value) {
  if (value < 20) return '😡';
  if (value < 60) return '😠';
  if (value < 100) return '😐';
  if (value < 140) return '🙂';
  if (value < 180) return '😄';
  return '🥳';
}

function createMoodIconImage(emoji) {
  const size = 45;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  
  ctx.font = `${size * 0.75}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, size/2, size/2 + 3); 
  
  const img = new Image();
  img.src = canvas.toDataURL();
  return img;
}

function makeLegendLabel(name, total, target) {
  const pts = Number.isFinite(total) ? total : 0;
  const tgt = (target && target > 0) ? ` / ${target}` : '';
  return `${name} (${pts}${tgt} Punkte)`;
}

function getChartThemeColors() {
  const styles = getComputedStyle(document.documentElement);
  const text = (styles.getPropertyValue('--color-text') || '#0f172a').trim();
  const grid = (styles.getPropertyValue('--color-border-soft') || 'rgba(15,23,42,0.08)').trim();
  return { text: text || '#0f172a', grid: grid || 'rgba(15,23,42,0.08)' };
}

function updateChart() {
  const name1 = document.getElementById("team1Name").value.substring(0,50) || 'Team 1';
  const name2 = document.getElementById("team2Name").value.substring(0,50) || 'Team 2';
  const target1 = parseInt(document.getElementById("targetPoints1").value) || 0;
  const target2 = parseInt(document.getElementById("targetPoints2").value) || 0;
  const maxTarget = Math.max(target1, target2);

  const labels = roundsTeam1.map((_,i)=>`Runde ${i+1}`);
  const team1Cumulative = cumulative(roundsTeam1);
  const team2Cumulative = cumulative(roundsTeam2);
  const team1ChartData = team1Cumulative.slice();
  const team2ChartData = team2Cumulative.slice();
  const lastRoundIndex = roundsTeam1.length - 1;
  const lastRoundWinner = lastRoundIndex >= 0 ? roundsMeta[lastRoundIndex]?.winner : 0;
  if (lastRoundWinner === 1) team2ChartData[lastRoundIndex] = null;
  if (lastRoundWinner === 2) team1ChartData[lastRoundIndex] = null;
  const total1 = team1Cumulative.length ? team1Cumulative[team1Cumulative.length - 1] : 0;
  const total2 = team2Cumulative.length ? team2Cumulative[team2Cumulative.length - 1] : 0;
  const chartColors = getChartThemeColors();

  // Calculate current mood icons for legend
  let icon1 = '';
  let icon2 = '';
  const lastIndex = team1Cumulative.length - 1;
  if (lastIndex >= 0) {
    const cum1 = team1Cumulative[lastIndex];
    const cum2 = team2Cumulative[lastIndex];
    const total = cum1 + cum2;
    const baseline = total === 0 ? null : total / 2;
    const pct1 = baseline ? (cum1 / baseline) * 100 : 0;
    const pct2 = baseline ? (cum2 / baseline) * 100 : 0;
    
    const roundMeta = roundsMeta[lastIndex] || {};
    const matchEffect1 = roundMeta.match === 1 ? 18 : (roundMeta.match === 2 ? -48 : 0);
    const matchEffect2 = roundMeta.match === 2 ? 18 : (roundMeta.match === 1 ? -48 : 0);
    
    const mood1 = Number.isFinite(pct1) ? computeMoodValueFromPercent(pct1, matchEffect1) : 100;
    const mood2 = Number.isFinite(pct2) ? computeMoodValueFromPercent(pct2, matchEffect2) : 100;
    
    icon1 = getMoodIcon(mood1);
    icon2 = getMoodIcon(mood2);
  }
  
  if (!icon1) icon1 = '😐';
  if (!icon2) icon2 = '😐';

  const targetLinePlugin = {
    id: 'targetLinePlugin',
    beforeDraw: (chart) => {
      const { ctx, chartArea: { top, bottom, left, right }, scales: { y } } = chart;
      
      const drawLine = (value, color) => {
         if (!value) return;
         const yPos = y.getPixelForValue(value);
         // Ensure line is within chart area (though suggestedMax should ensure it usually is)
         if (yPos >= top && yPos <= bottom) {
           ctx.save();
           ctx.beginPath();
           ctx.strokeStyle = color;
           ctx.lineWidth = 2;
           ctx.setLineDash([6, 6]);
           ctx.moveTo(left, yPos);
           ctx.lineTo(right, yPos);
           ctx.stroke();
           ctx.restore();
         }
      };

      drawLine(target1, 'rgba(13,74,145,0.6)');
      drawLine(target2, 'rgba(249,168,37,0.6)');
    }
  };

  if (chart) chart.destroy();
  chart = new Chart(document.getElementById("pointsChart"), {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: makeLegendLabel(name1, total1, target1),
          data: team1ChartData,
          tension:0.3,
          borderColor: 'rgba(13,74,145,0.95)',
          backgroundColor: 'rgba(13,74,145,0.1)',
          borderWidth: 3,
          pointRadius: 4,
          fill: false
        },
        {
          label: makeLegendLabel(name2, total2, target2),
          data: team2ChartData,
          tension:0.3,
          borderColor: 'rgba(249,168,37,0.95)',
          backgroundColor: 'rgba(249,168,37,0.15)',
          borderWidth: 3,
          pointRadius: 4,
          fill: false
        }
      ]
    },
    plugins: [targetLinePlugin],
    options: {
      color: chartColors.text,
      scales: {
        x: {
          ticks: {
            color: chartColors.text
          },
          grid: {
            color: chartColors.grid
          }
        },
        y: {
          beginAtZero: true,
          suggestedMax: maxTarget > 0 ? maxTarget : undefined,
          ticks: {
            precision: 0,
            color: chartColors.text
          },
          grid: {
            color: chartColors.grid
          }
        }
      },
      plugins: {
        legend: {
          display: false
        }
      }
    }
  });
  updateCustomLegend(name1, name2, total1, total2, target1, target2, icon1, icon2);
  updateMoodChart(name1, name2, labels, team1Cumulative, team2Cumulative, total1, total2, target1, target2);
}

function updateCustomLegend(name1, name2, total1, total2, target1, target2, icon1, icon2) {
  const container = document.getElementById('pointsChartLegend');
  if (!container) return;
  
  const label1 = makeLegendLabel(name1, total1, target1);
  const label2 = makeLegendLabel(name2, total2, target2);
  
  container.innerHTML = `
    <div class="chart-legend-item">
      <span class="chart-legend-icon">${icon1 || '😐'}</span>
      <span class="chart-legend-text" style="color: rgba(13,74,145,1)">${label1}</span>
    </div>
    <div class="chart-legend-item">
      <span class="chart-legend-icon">${icon2 || '😐'}</span>
      <span class="chart-legend-text" style="color: rgba(249,168,37,1)">${label2}</span>
    </div>
  `;
}

function computeMoodValueFromPercent(percent, modifier) {
  const baselineDiff = percent - 100;
  const adjusted = baselineDiff >= 0
    ? Math.pow(baselineDiff, 1.4)
    : -Math.pow(Math.abs(baselineDiff), 1.6);
  return Math.max(0, Math.min(200, 100 + adjusted + modifier));
}

function updateMoodChart(name1, name2, labels, team1Cumulative, team2Cumulative, total1, total2, target1, target2) {
  const moodLabels = labels.slice();
  const moodData1 = [];
  const moodData2 = [];
  const chartColors = getChartThemeColors();
  for (let i = 0; i < moodLabels.length; i++) {
    const cum1 = team1Cumulative[i] || 0;
    const cum2 = team2Cumulative[i] || 0;
    const total = cum1 + cum2;
    const baseline = total === 0 ? null : total / 2;
    const pct1 = baseline ? (cum1 / baseline) * 100 : 0;
    const pct2 = baseline ? (cum2 / baseline) * 100 : 0;
    const roundMeta = roundsMeta[i] || {};
    const matchEffect1 = roundMeta.match === 1 ? 18 : (roundMeta.match === 2 ? -48 : 0);
    const matchEffect2 = roundMeta.match === 2 ? 18 : (roundMeta.match === 1 ? -48 : 0);
    const moodValue1 = Number.isFinite(pct1) ? computeMoodValueFromPercent(pct1, matchEffect1) : 100;
    const moodValue2 = Number.isFinite(pct2) ? computeMoodValueFromPercent(pct2, matchEffect2) : 100;
    moodData1.push(moodValue1);
    moodData2.push(moodValue2);
  }
  if (moodChart) moodChart.destroy();
  moodChart = new Chart(document.getElementById("moodChart"), {
    type: 'line',
    data: {
      labels: moodLabels,
      datasets: [
        {
          data: moodData1,
          tension: 0.3,
          borderColor: 'rgba(13,74,145,0.95)',
          backgroundColor: 'rgba(13,74,145,0.2)',
          borderWidth: 3,
          pointRadius: 4,
          fill: false,
          pointTotals: team1Cumulative,
          label: makeLegendLabel(name1, total1, target1)
        },
        {
          label: makeLegendLabel(name2, total2, target2),
          data: moodData2,
          tension: 0.3,
          borderColor: 'rgba(249,168,37,0.95)',
          backgroundColor: 'rgba(249,168,37,0.2)',
          borderWidth: 3,
          pointRadius: 4,
          fill: false,
          pointTotals: team2Cumulative
        }
      ]
    },
    options: {
      color: chartColors.text,
      scales: {
        x: {
          ticks: {
            color: chartColors.text
          },
          grid: {
            color: chartColors.grid
          }
        },
        y: {
          beginAtZero: true,
          suggestedMin: 0,
          suggestedMax: 200,
          ticks: {
            stepSize: 40,
            callback: value => {
              if (value === 0) return '😡';
              if (value === 40) return '😠';
              if (value === 80) return '😐';
              if (value === 120) return '🙂';
              if (value === 160) return '😄';
              if (value === 200) return '🥳';
              return '';
            },
            padding: 8,
            font: {
              size: 28
            },
            color: chartColors.text
          },
          grid: {
            color: chartColors.grid
          }
        }
      },
      plugins: {
        pointValueLabelPlugin: {
          enabled: true,
          useDatasetColor: true,
          offsetY: 12,
          textBaseline: 'top',
          topGuard: 32,
          bottomGuard: 8,
          font: '600 14px Arial'
        },
        legend: {
          labels: {
            color: chartColors.text
          }
        },
        tooltip: {
          callbacks: {
            label: ctx => {
              const total = ctx.dataset.pointTotals?.[ctx.dataIndex] || 0;
              return `${ctx.dataset.label}: ${total} Punkte`;
            }
          }
        }
      }
    }
  });
}

// Rundenliste rendern
function renderRounds() {
  const list = document.getElementById("roundList");
  if (list) {
    list.innerHTML="";
    roundsTeam1.forEach((p1,i)=>{
      const p2 = roundsTeam2[i];
      const li = document.createElement("li");
      const meta = roundsMeta[i] || {match:0};
      let display;
      if (meta.match === 1) display = `Match / 0`;
      else if (meta.match === 2) display = `0 / Match`;
      else display = `${p1} / ${p2}`;
      li.innerHTML = `Runde ${i+1}: ${display} <button onclick="deleteRound(${i})">❌</button>`;
      list.appendChild(li);
    });
  }
  renderRoundDetailsTable();
}

// Runde löschen (eigentliche Logik)
function applyRoundDeletion(index) {
  roundsTeam1.splice(index,1);
  roundsTeam2.splice(index,1);
  roundsMeta.splice(index,1);
  updateSummary();
  updateChart();
  renderRounds();
  checkGameEnd();
  saveCurrentGame();
}

function deleteRound(index) {
  pendingRoundDeleteIndex = index;
  const overlay = document.getElementById('deleteConfirmOverlay');
  if (!overlay) {
    pendingRoundDeleteIndex = null;
    applyRoundDeletion(index);
    return;
  }
  const roundNumberEl = overlay.querySelector('[data-round-number]');
  if (roundNumberEl) roundNumberEl.textContent = `${index + 1}`;
  overlay.setAttribute('aria-hidden', 'false');
  overlay.classList.add('active');
  document.body.classList.add('confirmation-mode');
}

function hideRoundDeleteConfirmation() {
  pendingRoundDeleteIndex = null;
  const overlay = document.getElementById('deleteConfirmOverlay');
  if (!overlay) return;
  overlay.setAttribute('aria-hidden', 'true');
  overlay.classList.remove('active');
  document.body.classList.remove('confirmation-mode');
}

function confirmRoundDeletion() {
  if (pendingRoundDeleteIndex === null || pendingRoundDeleteIndex === undefined) {
    hideRoundDeleteConfirmation();
    return;
  }
  const index = pendingRoundDeleteIndex;
  hideRoundDeleteConfirmation();
  applyRoundDeletion(index);
}

// Spielende prüfen
function checkGameEnd() {
  const sum1 = roundsTeam1.reduce((a,b)=>a+b,0);
  const sum2 = roundsTeam2.reduce((a,b)=>a+b,0);
  const target1 = getTargetPoints(1);
  const target2 = getTargetPoints(2);
  const effectiveTarget1 = Number.isFinite(target1) ? target1 : Infinity;
  const effectiveTarget2 = Number.isFinite(target2) ? target2 : Infinity;
  const team1Won = (effectiveTarget1 !== Infinity) && sum1 >= effectiveTarget1;
  const team2Won = (effectiveTarget2 !== Infinity) && sum2 >= effectiveTarget2;
  const hasWinner = team1Won || team2Won;

  if (hasWinner) {
    let winner;
    if (team1Won && team2Won) winner = "Beide Teams (gleichzeitig)";
    else if (team1Won) winner = document.getElementById("team1Name").value || 'Team 1';
    else winner = document.getElementById("team2Name").value || 'Team 2';
    if (!gameFinished) {
      const formatTargetForDisplay = value => Number.isFinite(value) ? value : 0;
      const detailText = team1Won && team2Won
        ? `${sum1} von ${formatTargetForDisplay(target1)} bzw. ${sum2} von ${formatTargetForDisplay(target2)}`
        : (() => {
          const score = team1Won ? sum1 : sum2;
          const target = team1Won ? formatTargetForDisplay(target1) : formatTargetForDisplay(target2);
          return `${score} von ${target}`;
        })();
      showVictoryAnimation(winner, detailText);
    }
    gameFinished = true;
    setRoundEntryEnabled(false);
    setCardInputsDisabled(true);
    closeSection('newRoundBreakdownContent');
    updateStartButtonState();
    return;
  }

  if (gameFinished) {
    hideVictoryAnimation();
  }
  gameFinished = false;
  setRoundEntryEnabled(true);
  setCardInputsDisabled(false);
  openSection('newRoundBreakdownContent');
  updateStartButtonState();
}

// Neues Spiel
function newGame() {
  preparingNewGame = false;
  savedSettings = null;
  if (roundsTeam1.length>0) saveCurrentGame();
  hideVictoryAnimation();
  roundsTeam1=[]; roundsTeam2=[];
  roundsMeta = [];
  gameFinished=false;
  currentGameId=Date.now();
  // Neue Spiele: Einstellungen wieder aktivierbar
  unlockSettings();
  ensureDefaultTargetPoints();
  prepareForNewGame();
  updateSummary(); updateChart(); renderRounds(); renderGameList();
  updateStartButtonState();
}

// Spiel speichern
function saveCurrentGame() {
  const game={
    id: currentGameId,
    date:new Date().toLocaleString(),
    team1Name:document.getElementById("team1Name").value.substring(0,50),
    team2Name:document.getElementById("team2Name").value.substring(0,50),
    targetPoints1: Number(document.getElementById("targetPoints1").value) || 1000,
    targetPoints2: Number(document.getElementById("targetPoints2").value) || 1000,
    roundsTeam1,
    roundsTeam2,
    roundsMeta
  };
  games=games.filter(g=>g.id!==currentGameId);
  games.push(game);
  localStorage.setItem("jassGames",JSON.stringify(games));
  renderGameList();
}

// Gespeicherte Spiele laden
function loadGames() {
  const data=localStorage.getItem("jassGames");
  if (!data) return;
  games=JSON.parse(data);
  if(games.length>0){
    currentGameId=games[games.length-1].id;
    const last = games[games.length-1];
    roundsTeam1=last.roundsTeam1 || [];
    roundsTeam2=last.roundsTeam2 || [];
    roundsMeta = last.roundsMeta || [];
    document.getElementById("team1Name").value = last.team1Name || document.getElementById("team1Name").value;
    document.getElementById("team2Name").value = last.team2Name || document.getElementById("team2Name").value;
    document.getElementById("targetPoints1").value = last.targetPoints1 || document.getElementById("targetPoints1").value;
    document.getElementById("targetPoints2").value = last.targetPoints2 || document.getElementById("targetPoints2").value;
    // Wenn bereits Runden existieren, Einstellungen sperren
    if ((roundsTeam1.length + roundsTeam2.length) > 0) lockSettings();
  }
  updateSummary(); updateChart(); renderRounds();
  checkGameEnd();
  renderGameList();
  ensureIdleBreakdownState();
}

// Spiel aus Liste laden
function renderGameList() {
  const list=document.getElementById("gameList");
  list.innerHTML="";
  games.forEach(game=>{
    const li=document.createElement("li");
    li.innerHTML=`${game.date} – ${game.team1Name} vs ${game.team2Name} <button onclick="loadGameById(${game.id})">▶</button> <button class="round-delete" onclick="deleteGame(${game.id})" aria-label="Spiel löschen">✕</button>`;
    list.appendChild(li);
  });
}

function deleteGame(id) {
  pendingGameDeleteId = Number(id);
  const overlay = document.getElementById('deleteGameConfirmOverlay');
  overlay.classList.add('active');
  overlay.setAttribute('aria-hidden', 'false');
}

function hideGameDeleteConfirmation() {
  pendingGameDeleteId = null;
  const overlay = document.getElementById('deleteGameConfirmOverlay');
  overlay.classList.remove('active');
  overlay.setAttribute('aria-hidden', 'true');
}

function confirmGameDeletion() {
  if (pendingGameDeleteId === null) return;
  
  // Ensure strict type comparison works by converting both to Number
  games = games.filter(g => Number(g.id) !== pendingGameDeleteId);
  localStorage.setItem("jassGames", JSON.stringify(games));
  
  // Wenn das gelöschte Spiel das aktuelle war, laden wir das letzte verbleibende oder resetten
  if (currentGameId === pendingGameDeleteId) {
    if (games.length > 0) {
      loadGameById(games[games.length - 1].id);
    } else {
      // Kein Spiel mehr da -> Reset UI
      currentGameId = Date.now();
      roundsTeam1 = [];
      roundsTeam2 = [];
      roundsMeta = [];
      updateSummary();
      updateChart();
      renderRounds();
      unlockSettings();
    }
  }
  
  renderGameList();
  hideGameDeleteConfirmation();
}

function loadGameById(id) {
  const game=games.find(g=>g.id===id);
  if(!game) return;
  currentGameId=id; gameFinished=false;
  hideVictoryAnimation();
  document.getElementById("team1Name").value=game.team1Name || document.getElementById("team1Name").value;
  document.getElementById("team2Name").value=game.team2Name || document.getElementById("team2Name").value;
  document.getElementById("targetPoints1").value = game.targetPoints1 || document.getElementById("targetPoints1").value;
  document.getElementById("targetPoints2").value = game.targetPoints2 || document.getElementById("targetPoints2").value;
  roundsTeam1=game.roundsTeam1 || []; roundsTeam2=game.roundsTeam2 || [];
  roundsMeta = game.roundsMeta || [];
  if ((roundsTeam1.length + roundsTeam2.length) > 0) lockSettings();
  updateSummary(); updateChart(); renderRounds();
  checkGameEnd();
}

// Initialisierung
loadGames();
// Setup: Toggle disabling of the opposite card input when one is filled
function setupRoundInputToggle() {
  const r1 = document.getElementById("roundTeam1");
  const r2 = document.getElementById("roundTeam2");
  const m1 = document.getElementById("roundMatch1");
  const m2 = document.getElementById("roundMatch2");
  const f1 = document.getElementById("roundFinish1");
  const f2 = document.getElementById("roundFinish2");
  if (!r1 || !r2) return;
  function updateToggle(changed, other, matchBox, oppositeMatchBox) {
    const val = changed.value.toString().trim();
    if ((f1 && f1.checked) || (f2 && f2.checked)) {
      other.disabled = false;
      if (val === '' && matchBox) matchBox.checked = false;
      return;
    }
    if (val === '') {
      other.disabled = false;
      other.value = '';
      if (matchBox) matchBox.checked = false;
      return;
    }
    const n = Number(val);
    if (matchBox) {
      const isMatch = Number.isFinite(n) && n === 260;
      matchBox.checked = isMatch;
      if (isMatch && oppositeMatchBox) oppositeMatchBox.checked = false;
    }
    if (Number.isFinite(n)) {
      other.value = n === 260 ? '0' : String(Math.max(160 - n, 0));
    }
    other.disabled = true;
  }
  function wireMatchCheckbox(matchBox, ownInput, oppositeMatchBox) {
    if (!matchBox) return;
    matchBox.addEventListener('change', () => {
      if (matchBox.checked) {
        if (oppositeMatchBox) oppositeMatchBox.checked = false;
        ownInput.value = '260';
      } else if (ownInput.value === '260') {
        ownInput.value = '';
      }
      ownInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  function wireFinishCheckbox(finishBox, oppositeFinishBox, opposingInput, opposingWeis, opposingMatchBox) {
    if (!finishBox) return;
    finishBox.addEventListener('change', () => {
      if (finishBox.checked) {
        if (oppositeFinishBox) oppositeFinishBox.checked = false;
        r1.disabled = false;
        r2.disabled = false;
        (finishBox === f1 ? r1 : r2).placeholder = '80';
        opposingInput.placeholder = '';
        opposingInput.value = '';
        opposingInput.dispatchEvent(new Event('input', { bubbles: true }));
        opposingWeis.value = '';
        opposingWeis.dispatchEvent(new Event('input', { bubbles: true }));
        if (opposingMatchBox) opposingMatchBox.checked = false;
      } else {
        r1.placeholder = '80';
        r2.placeholder = '80';
        const firstInput = r1.value.trim() ? r1 : r2;
        const otherInput = firstInput === r1 ? r2 : r1;
        const matchBox = firstInput === r1 ? m1 : m2;
        const oppositeMatchBox = firstInput === r1 ? m2 : m1;
        if (firstInput.value.trim()) {
          updateToggle(firstInput, otherInput, matchBox, oppositeMatchBox);
        } else {
          r1.disabled = false;
          r2.disabled = false;
        }
      }
      updateAddButtonState();
    });
  }
  r1.addEventListener('input', ()=>updateToggle(r1,r2,m1,m2));
  r2.addEventListener('input', ()=>updateToggle(r2,r1,m2,m1));
  r1.addEventListener('blur', ()=>{ if (r1.value.toString().trim() === '' && r2.value.toString().trim() === '') r2.disabled = false; });
  r2.addEventListener('blur', ()=>{ if (r2.value.toString().trim() === '' && r1.value.toString().trim() === '') r1.disabled = false; });
  wireMatchCheckbox(m1, r1, m2);
  wireMatchCheckbox(m2, r2, m1);
  wireFinishCheckbox(f1, f2, r2, document.getElementById('roundWeis2'), m2);
  wireFinishCheckbox(f2, f1, r1, document.getElementById('roundWeis1'), m1);
  updateToggle(r1,r2,m1,m2);
  updateToggle(r2,r1,m2,m1);
}
setupRoundInputToggle();

// Immediate validation for Weis inputs: show hint and mark invalid during typing
function setupWeisImmediateValidation() {
  const w1 = document.getElementById('roundWeis1');
  const w2 = document.getElementById('roundWeis2');
  const h1 = document.getElementById('weisHint1');
  const h2 = document.getElementById('weisHint2');
  if (!w1 || !w2) return;

  function validate(input, hint) {
    const v = input.value;
    if (v === null || v === '') {
      hint.innerText = '';
      input.classList.remove('invalid');
      return true;
    }
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 990 || (n % 10) !== 0) {
      hint.innerText = 'Weis muss ein Vielfaches von 10 zwischen 0 und 990 sein.';
      input.classList.add('invalid');
      return false;
    }
    hint.innerText = '';
    input.classList.remove('invalid');
    return true;
  }

  w1.addEventListener('input', ()=> validate(w1,h1));
  w2.addEventListener('input', ()=> validate(w2,h2));
  // initialize
  validate(w1,h1); validate(w2,h2);
}
setupWeisImmediateValidation();
// Immediate validation for Kartenpunkte (roundTeam1/2)
function isCardPointValueAllowed(value) {
  if (!Number.isFinite(value)) return false;
  if (value === 260) return true;
  return Number.isInteger(value) && value >= 0 && value <= 160;
}

function setupCardImmediateValidation() {
  const r1 = document.getElementById('roundTeam1');
  const r2 = document.getElementById('roundTeam2');
  const h1 = document.getElementById('roundHint1');
  const h2 = document.getElementById('roundHint2');
  if (!r1 || !r2) return;

  function validate(input, hint) {
    const v = input.value;
    if (v === null || v === '') {
      hint.innerText = '';
      input.classList.remove('invalid');
      return true;
    }
    const n = Number(v);
    if (!isCardPointValueAllowed(n)) {
      hint.innerText = 'Kartenpunkte müssen ganze Zahlen zwischen 0 und 160 oder 260 sein.';
      input.classList.add('invalid');
      return false;
    }
    hint.innerText = '';
    input.classList.remove('invalid');
    return true;
  }

  r1.addEventListener('input', ()=>{ validate(r1,h1); updateAddButtonState(); });
  r2.addEventListener('input', ()=>{ validate(r2,h2); updateAddButtonState(); });
  validate(r1,h1); validate(r2,h2);
}
setupCardImmediateValidation();
// Enable/disable Add-Round button based on inline validation and required inputs
function updateAddButtonState() {
  const btn = document.getElementById('addRoundBtn');
  if (!btn) return;
  if (gameFinished) { btn.disabled = true; return; }
  const r1 = document.getElementById('roundTeam1');
  const r2 = document.getElementById('roundTeam2');
  const w1 = document.getElementById('roundWeis1');
  const w2 = document.getElementById('roundWeis2');

  // If any round input is marked invalid, disable
  const anyInvalid = !!document.querySelector('#roundTeam1.invalid, #roundTeam2.invalid, #roundWeis1.invalid, #roundWeis2.invalid');
  if (anyInvalid) { btn.disabled = true; return; }

  // Need at least one card input (260 now implies a match implicitly)
  const hasCardInput = (r1 && r1.value.toString().trim() !== '') || (r2 && r2.value.toString().trim() !== '');
  const hasFinishSelected = (
    document.getElementById('roundFinish1')?.checked ||
    document.getElementById('roundFinish2')?.checked
  );
  btn.disabled = !hasCardInput && !hasFinishSelected;
}

function setupAddButtonToggle() {
  const inputs = ['roundTeam1','roundTeam2','roundWeis1','roundWeis2'];
  inputs.forEach(id=>{
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', updateAddButtonState);
    el.addEventListener('change', updateAddButtonState);
    el.addEventListener('blur', handleOkFocusAdvance);
  });
  // initialize state
  updateAddButtonState();
}
setupAddButtonToggle();

['team1Name','team2Name', 'targetPoints1', 'targetPoints2'].forEach(id => {
  const input = document.getElementById(id);
  if (!input) return;
  input.addEventListener('input', () => {
    if (id.includes('Name')) updateRoundTeamLabels();
    const msg = document.getElementById('validationMessage');
    if (msg) msg.style.display = 'none';
  });
});

function activateBreakdownTab(panelId) {
  const panels = document.querySelectorAll('#breakdownTabs .tab-panel');
  panels.forEach(panel => panel.classList.toggle('active', panel.id === panelId));
  const buttons = document.querySelectorAll('#breakdownTabs .tab-button');
  buttons.forEach(btn => btn.classList.toggle('active', btn.dataset.tab === panelId));
  focusActiveChart();
}

function setupBreakdownTabs() {
  const buttons = document.querySelectorAll('#breakdownTabs .tab-button');
  buttons.forEach(btn => btn.addEventListener('click', () => activateBreakdownTab(btn.dataset.tab)));
  if (buttons.length && !document.querySelector('#breakdownTabs .tab-panel.active')) {
    activateBreakdownTab(buttons[0].dataset.tab);
  }
}
setupBreakdownTabs();

function focusActiveChart() {
  const activePanel = document.querySelector('#breakdownTabs .tab-panel.active');
  if (!activePanel) return;
  const canvas = activePanel.querySelector('canvas');
  if (!canvas) return;
  canvas.focus();
}

function handleOkFocusAdvance(event) {
  const target = event.target;
  if (!target || target.tagName !== 'INPUT') return;
  const value = (target.value ?? '').toString().trim().toUpperCase();
  if (value !== 'OK') return;
  focusNextInPointsBreakdown(target);
}

function focusNextInPointsBreakdown(current) {
  const container = document.getElementById('pointsBreakdownContent');
  if (!container) return;
  const focusable = Array.from(container.querySelectorAll('input:not([disabled]), button:not([disabled]), canvas[tabindex]'));
  const index = focusable.indexOf(current);
  if (index === -1 || index === focusable.length - 1) return;
  focusable[index + 1].focus();
}

// --- Settings Overlay Logic ---

function openSettings() {
  const overlay = document.getElementById('settingsOverlay');
  overlay.classList.add('active');
  overlay.setAttribute('aria-hidden', 'false');
}

function closeSettings() {
  const overlay = document.getElementById('settingsOverlay');
  overlay.classList.remove('active');
  overlay.setAttribute('aria-hidden', 'true');
}

function isBetaProgramEnabled() {
  return localStorage.getItem('jassBetaProgramEnabled') === 'true';
}

function getOpenAiApiKey() {
  return (localStorage.getItem('openaiApiKey') || '').trim();
}

const aiFeatureStorageKeys = {
  trumpRecommendation: 'jassAiTrumpRecommendationEnabled',
  pointsScan: 'jassAiPointsScanEnabled'
};

function isAiFeatureEnabled(feature) {
  const storageKey = aiFeatureStorageKeys[feature];
  return Boolean(storageKey && getOpenAiApiKey()) && localStorage.getItem(storageKey) === 'true';
}

function getAiFeatureUnavailableMessage(feature) {
  const featureName = feature === 'trumpRecommendation' ? 'die Trumpf-Empfehlung' : 'das Punkte-Zählen per Foto';
  if (!getOpenAiApiKey()) {
    return `Für ${featureName} wird ein OpenAI-API-Schlüssel benötigt. Trage ihn in den Einstellungen ein und aktiviere diese Funktion anschließend erneut.`;
  }
  return `${featureName} ist ausgeschaltet. Du kannst die Funktion in den Einstellungen aktivieren.`;
}

function showAiFeatureActivationError(message) {
  const error = document.getElementById('aiFeatureActivationError');
  if (error) {
    error.textContent = message;
    error.hidden = false;
  }
  openSettings();
}

function updateAiFeatureControls() {
  document.querySelectorAll('.ai-only-control').forEach(control => {
    const feature = control.dataset.aiFeature;
    control.hidden = !isAiFeatureEnabled(feature);
  });
}

function toggleRoundHelp(button) {
  const message = button.parentElement.querySelector('.round-help-text');
  if (!message) return;
  message.hidden = !message.hidden;
  button.setAttribute('aria-expanded', String(!message.hidden));
}

let currentTrumpRecommendationBase64 = null;
let recognizedTrumpRecommendationCards = null;
const trumpRecommendationDialogStateKey = 'jassTrumpRecommendationDialogState';

function saveTrumpRecommendationDialogState() {
  const state = {
    playerSelection: document.getElementById('trumpRecommendationPlayers').value,
    discardedSelection: document.getElementById('trumpRecommendationDiscarded').value,
    discardCount: document.getElementById('trumpRecommendationDiscardCount').value,
    calledCardSelection: document.getElementById('trumpRecommendationCalledCard').value
  };
  sessionStorage.setItem(trumpRecommendationDialogStateKey, JSON.stringify(state));
}

function updateTrumpRecommendationDiscardCountField() {
  const discardedSelect = document.getElementById('trumpRecommendationDiscarded');
  const playerSelection = document.getElementById('trumpRecommendationPlayers').value;
  const gameAllowsDiscard = playerSelection === '3' || playerSelection === '5';
  const noDiscardOption = discardedSelect.querySelector('option[value="no"]');
  noDiscardOption.disabled = !gameAllowsDiscard;
  if (!gameAllowsDiscard && discardedSelect.value === 'no') discardedSelect.value = 'notNeeded';
  const needsDiscard = discardedSelect.value === 'no';
  const isFivePlayerGame = playerSelection === '5';
  document.getElementById('trumpRecommendationDiscardCountField').style.display = needsDiscard ? 'block' : 'none';
  document.getElementById('trumpRecommendationCalledCardField').style.display = needsDiscard && isFivePlayerGame ? 'block' : 'none';
}

function restoreTrumpRecommendationDialogState() {
  const savedState = sessionStorage.getItem(trumpRecommendationDialogStateKey);
  if (!savedState) return;

  let state;
  try {
    state = JSON.parse(savedState);
  } catch (error) {
    console.error('Gespeicherter Zustand der Trumpfempfehlung ist ungültig.', error);
    sessionStorage.removeItem(trumpRecommendationDialogStateKey);
    return;
  }
  if (!state || typeof state !== 'object') {
    console.error('Gespeicherter Zustand der Trumpfempfehlung hat ein ungültiges Format.');
    sessionStorage.removeItem(trumpRecommendationDialogStateKey);
    return;
  }

  const playerSelect = document.getElementById('trumpRecommendationPlayers');
  playerSelect.value = ['3', '4', '5', '6'].indexOf(String(state.playerSelection)) !== -1 ? String(state.playerSelection) : '';
  const discardedSelect = document.getElementById('trumpRecommendationDiscarded');
  discardedSelect.value = state.discardedSelection === 'no' ? 'no' : 'notNeeded';
  const discardCountSelect = document.getElementById('trumpRecommendationDiscardCount');
  discardCountSelect.value = ['1', '2', '3', '4', '5', '6'].indexOf(String(state.discardCount)) !== -1
    ? String(state.discardCount)
    : '5';
  document.getElementById('trumpRecommendationCalledCard').value = state.calledCardSelection === 'yes' ? 'yes' : 'no';
  updateTrumpRecommendationDiscardCountField();
  document.getElementById('trumpRecommendationStatus').textContent = playerSelect.value
    ? 'Bitte wähle ein Foto deiner Karten aus.'
    : 'Bitte wähle zuerst das Spiel und ein Foto deiner Karten aus.';
  document.getElementById('analyzeTrumpRecommendationBtn').disabled = true;
  const overlay = document.getElementById('trumpRecommendationOverlay');
  overlay.classList.add('active');
  overlay.setAttribute('aria-hidden', 'false');
}

function openTrumpRecommendation() {
  if (!isAiFeatureEnabled('trumpRecommendation')) {
    showAiFeatureActivationError(getAiFeatureUnavailableMessage('trumpRecommendation'));
    return;
  }

  currentTrumpRecommendationBase64 = null;
  recognizedTrumpRecommendationCards = null;
  document.getElementById('trumpRecommendationResult').style.display = 'none';
  document.getElementById('trumpRecommendationStatus').textContent = 'Wähle das Spiel und ein Foto deiner Karten aus.';
  document.getElementById('trumpRecommendationPreview').style.display = 'none';
  document.getElementById('trumpRecommendationPlayers').value = '';
  document.getElementById('trumpRecommendationDiscarded').value = 'notNeeded';
  document.getElementById('trumpRecommendationDiscardCount').value = '5';
  document.getElementById('trumpRecommendationCalledCard').value = 'no';
  updateTrumpRecommendationDiscardCountField();
  document.getElementById('analyzeTrumpRecommendationBtn').disabled = true;
  document.getElementById('analyzeTrumpRecommendationBtn').textContent = 'Analysieren';
  const overlay = document.getElementById('trumpRecommendationOverlay');
  overlay.classList.add('active');
  overlay.setAttribute('aria-hidden', 'false');
  saveTrumpRecommendationDialogState();
  document.getElementById('trumpRecommendationCameraInput').click();
}

function handleTrumpRecommendationPhoto(input) {
  if (!input.files || !input.files[0]) {
    document.getElementById('trumpRecommendationStatus').textContent = 'Das Foto wurde nicht übernommen. Bitte nimm ein neues Foto auf.';
    return;
  }
  const reader = new FileReader();
  reader.onload = function(event) {
    currentTrumpRecommendationBase64 = event.target.result;
    recognizedTrumpRecommendationCards = null;
    const overlay = document.getElementById('trumpRecommendationOverlay');
    overlay.classList.add('active');
    overlay.setAttribute('aria-hidden', 'false');
    document.getElementById('trumpRecommendationPreviewImg').src = currentTrumpRecommendationBase64;
    document.getElementById('trumpRecommendationPreview').style.display = 'block';
    document.getElementById('trumpRecommendationResult').style.display = 'none';
    document.getElementById('trumpRecommendationStatus').textContent = 'Foto bereit. Karten bitte möglichst vollständig und gut getrennt abbilden.';
    document.getElementById('analyzeTrumpRecommendationBtn').disabled = false;
    document.getElementById('analyzeTrumpRecommendationBtn').textContent = 'Analysieren';
  };
  reader.onerror = function() {
    document.getElementById('trumpRecommendationStatus').textContent = 'Das Foto konnte nicht geladen werden. Bitte nimm ein neues Foto auf.';
  };
  reader.readAsDataURL(input.files[0]);
  input.value = '';
}

function retakeTrumpRecommendationPhoto() {
  saveTrumpRecommendationDialogState();
  document.getElementById('trumpRecommendationStatus').textContent = 'Nimm ein neues Foto auf oder wähle ein Bild aus.';
  document.getElementById('trumpRecommendationCameraInput').click();
}

function closeTrumpRecommendation() {
  const overlay = document.getElementById('trumpRecommendationOverlay');
  overlay.classList.remove('active');
  overlay.setAttribute('aria-hidden', 'true');
  currentTrumpRecommendationBase64 = null;
  recognizedTrumpRecommendationCards = null;
  document.getElementById('trumpRecommendationCameraInput').value = '';
  sessionStorage.removeItem(trumpRecommendationDialogStateKey);
}

document.getElementById('trumpRecommendationPlayers').addEventListener('change', () => {
  updateTrumpRecommendationDiscardCountField();
  saveTrumpRecommendationDialogState();
});
document.getElementById('trumpRecommendationDiscarded').addEventListener('change', () => {
  updateTrumpRecommendationDiscardCountField();
  saveTrumpRecommendationDialogState();
});
document.getElementById('trumpRecommendationDiscardCount').addEventListener('change', saveTrumpRecommendationDialogState);
document.getElementById('trumpRecommendationCalledCard').addEventListener('change', saveTrumpRecommendationDialogState);
restoreTrumpRecommendationDialogState();

function possibleTrumpRecommendationPlayers(cardCount) {
  const candidates = [];
  if (cardCount >= 10 && cardCount <= 16) candidates.push(3);
  if (cardCount === 9) candidates.push(4);
  if (cardCount >= 6 && cardCount <= 11) candidates.push(5);
  if (cardCount === 6) candidates.push(6);
  return candidates;
}

function resolveTrumpRecommendationPhase(playerCount, cardCount, discardedCardCount, discardedSelection) {
  if (discardedSelection !== 'no' && (playerCount === 3 || playerCount === 5)) return 'afterDiscard';
  if ((playerCount === 3 && cardCount === 10) || (playerCount === 5 && cardCount === 6)) {
    const expectedDiscardCount = playerCount === 3 ? 6 : 5;
    return discardedCardCount >= expectedDiscardCount ? 'afterDiscard' : 'beforePickup';
  }
  if ((playerCount === 3 && cardCount > 10 && cardCount <= 16) ||
      (playerCount === 5 && cardCount > 6 && cardCount <= 11)) {
    return 'exchange';
  }
  if ((playerCount === 4 && cardCount === 9) || (playerCount === 6 && cardCount === 6)) {
    return 'normal';
  }
  return 'unklar';
}

function normalizeRecommendationCardList(cards, label) {
  if (!Array.isArray(cards)) throw new Error(`Die Kartenerkennung für „${label}“ ist unvollständig.`);
  const allowedSuits = ['Eckstein', 'Herz', 'Pik', 'Kreuz'];
  const allowedRanks = ['Ass', 'König', 'Dame', 'Bube', '10', '9', '8', '7', '6'];
  return cards.map(card => {
    if (typeof card !== 'string') throw new Error(`Eine Karte in „${label}“ konnte nicht erkannt werden.`);
    const parts = card.trim().replace(/\s+/g, ' ').split(' ');
    if (parts.length !== 2 || allowedSuits.indexOf(parts[0]) === -1 || allowedRanks.indexOf(parts[1]) === -1) {
      throw new Error(`Die erkannte Karte „${card}“ ist nicht eindeutig. Bitte nimm ein neues Foto auf.`);
    }
    return `${parts[0]} ${parts[1]}`;
  });
}

function buildTrumpRecommendationPrompt(playerSelection, discardedSelection, discardCount, calledCardSelection, recognizedCards) {
  const selectedGame = `${playerSelection}er`;
  const gameInstruction = `Der Nutzer hat das ${selectedGame} gewählt. Verwende diese Spielvariante verbindlich und setze game auf "${selectedGame}". Leite die Spielvariante nicht selbst ab.`;
  const discardInstruction = discardedSelection === 'no'
    ? `Der Nutzer benötigt eine Ablageempfehlung mit genau ${discardCount} Karten. Diese Anzahl bezeichnet Karten, die nach der Aufnahme aus der gesamten Hand abgelegt werden, nicht Karten, die zusätzlich aufgenommen werden. Jede Alternative muss ${discardCount} unterschiedliche Karten aus der aktuell erkannten Hand enthalten. Ersetze die Platzhalter im Formatbeispiel durch tatsächliche Handkarten. Wenn mehrere gleichwertige Alternativen bestehen, gib höchstens drei an.`
    : 'Der Nutzer hat „Nicht nötig“ gewählt: Es sind keine Karten mehr abzulegen. Behandle die gezeigte Hand als fertig abgelegt und entscheidungsbereit. Gib für discard_cards zwingend ein leeres Array zurück. Erwähne in keinem Antwortfeld, dass noch Karten abgelegt werden müssen, eine bestimmte Anzahl Karten fehlt oder die Trumpfempfehlung wegen einer noch ausstehenden Ablage vorläufig sei. Diese Nutzerauswahl hat Vorrang vor Schlussfolgerungen aus der Handkartenzahl.';
  const discardCardsFormat = discardedSelection === 'no'
    ? `[${JSON.stringify(Array.from({ length: discardCount }, (_, index) => `Karte ${index + 1}`))}]`
    : '[]';
  const calledCardInstruction = playerSelection === '5' && discardedSelection === 'no' && calledCardSelection === 'yes'
    ? 'Der Nutzer möchte eine Mitgehkarte vorgeschlagen bekommen. Das Spiel ist das 5er. Gib sie nur aus, wenn die Phase nicht vor der Aufnahme ist und die Karte weder in Handkarten noch unter den abgelegten Karten liegt. Sonst setze called_card auf null.'
    : 'Der Nutzer möchte keine Mitgehkarte vorgeschlagen bekommen. Setze called_card auf null.';
  const phaseInstruction = discardedSelection === 'no'
    ? `Leite die Spielphase anhand des gewählten ${selectedGame}, der Handkartenzahl und klar getrennt liegenden, bereits abgelegten Karten ab. Wenn die Phase nicht sicher ist, setze phase auf "unklar".`
    : `Der Nutzer bestätigt, dass keine Karten mehr abzulegen sind. Behandle die Hand beim gewählten ${selectedGame} als fertig abgelegt; leite aus der Handkartenzahl keinen zusätzlichen Ablagebedarf ab und setze die Phase für 3er/5er auf "afterDiscard".`;
  const cardInstruction = recognizedCards
    ? `Die Karten wurden bereits aus dem Foto erkannt. Verwende exakt diese Karten und ändere die Erkennung nicht:\nHandkarten: ${JSON.stringify(recognizedCards.handCards)}\nBereits abgelegt: ${JSON.stringify(recognizedCards.discardedCards)}\nUnsichere Karten: ${JSON.stringify(recognizedCards.uncertainCards)}`
    : 'Erkenne die Handkarten und gegebenenfalls klar getrennt liegende, bereits abgelegte Karten separat. Wenn keine abgelegten Karten sichtbar sind, gib für discarded_cards ein leeres Array zurück. Karten in unscharfen oder unklaren Bereichen nicht erraten; notiere sie unter uncertain_cards.';

  return `Du bist ein Jass-Berater für eine private Runde mit französischen Altenburger Jasskarten. Es werden ausschließlich Trumpffarben gespielt: Eckstein, Herz, Pik oder Kreuz. Keine Obeabe-, Undeufe- oder Sondervarianten.

Spielregeln dieser Runde:
- 3er-Ausreizen: Jeder Spieler hat zunächst 10 Karten; 6 weitere Karten liegen in der Mitte. Nach dem Reizen nimmt der Höchstbietende alle 6 Karten aus der Mitte zu seinen 10 Handkarten dazu und hat vorübergehend 16 Karten. Danach legt er 6 Karten aus dieser gesamten 16-Karten-Hand ab und behält genau 10 Karten. Er spielt allein gegen zwei.
- 4er: 9 Karten pro Person, zwei Teams zu zweit.
- 5er-Ausreizen: Vor dem Spiel wird die Karo 6 (Eckstein 6) aus dem Spiel genommen. Jeder Spieler erhält 6 Karten; 5 weitere Karten liegen in der Mitte. Nach dem Reizen nimmt der Höchstbietende alle 5 Karten aus der Mitte zu seinen 6 Handkarten dazu und hat vorübergehend 11 Karten. Danach legt er genau 5 Karten aus dieser gesamten 11-Karten-Hand ab und behält genau 6 Karten. Die 5 abzulegenden Karten werden aus allen 11 Handkarten gewählt; sie müssen nicht genau die 5 aufgenommenen Karten sein. Zwei spielen gegen drei.
- Beim 5er nennt der Trumpfbestimmer eine mitgehende Karte. Wer diese Karte hält, ist sein Partner. Die genannte Karte darf weder in seiner Hand noch unter seinen bereits abgelegten Karten sein; die Karo 6 darf nie genannt werden.
- 6er: 6 Karten pro Person, drei Teamspieler gegen drei.
- Kartenrang im Trumpf: Bube, 9, Ass, König, Dame, 10, 8, 7, 6. In den übrigen Farben: Ass, König, Dame, Bube, 10, 9, 8, 7, 6.
- Kartenpunkte: Trumpf-Bube = 20, Trumpf-9/Nell = 14. Ass = 11, König = 4, Dame = 3, Bube = 2 und 10 = 10; diese Werte gelten in allen Farben, außer dass Trumpf-Bube und Trumpf-9 die genannten Trumpfwerte haben. Alle übrigen Karten (9 außerhalb Trumpf sowie 8, 7 und 6) zählen 0. Bezeichne den Buben immer als "Bube", niemals als "Puur".
- In dieser Runde zählt der letzte Stich zusätzlich 8 Punkte; eine normale Runde hat damit 160 Kartenpunkte. Ein Match zählt 260 Kartenpunkte. Weis-Punkte kommen zusätzlich zu den Kartenpunkten.
- Trumpf wird nach Aufnahme und Ablegen unmittelbar vor der ersten ausgespielten Karte bestimmt.

Weisregeln dieser Runde:
- Es zählen ausschließlich Weisen, deren Karten nach dem Ablegen noch auf der Hand sind.
- Stöck (Trumpf-König und Trumpf-Dame): 20 Punkte.
- Eine Karte kann grundsätzlich nur für eine Weisung genutzt werden. Ausnahme: Trumpf-König und Trumpf-Dame aus Stöck dürfen zusätzlich in weiteren Weisungen verwendet werden, zum Beispiel der Trumpf-König zugleich für Stöck und Vier Könige. Die Punkte dieser Weisungen werden addiert; andere Karten dürfen nicht doppelt verwendet werden.
- Vier Buben: 200 Punkte; vier Neuner: 150 Punkte.
- Vier Asse, Könige, Damen oder 10er: je 100 Punkte.
- Folgen in derselben Farbe, ohne besondere Trumpfwertung: 3 Karten = 20, 4 = 50, 5 = 100, 6 = 120, 7 = 150 Punkte. Verwende keine nicht aufgeführten Folgenwerte.

Nur die abgebildeten Karten sind bekannt. Beurteile die Trumpfwahl vorsichtig, ohne gegnerische oder Partnerkarten zu erfinden. Eine Empfehlung ist eine strategische Orientierung, keine sichere Gewinnvorhersage. Werte beim Ablegen nur Weisungen, deren Karten nach dem Ablegen noch auf der Hand sind. Beurteile zugleich die erwartbaren Kartenpunkte aus Stichen: Eine Karte bringt ihre Kartenpunkte nur, wenn der Stich mit dieser Karte gewonnen wird; der Kartenwert auf der Hand ist nicht automatisch ein Punktgewinn. Wähle Trumpf und Ablegekarten so, dass die Hand sowohl sinnvolle Weis-Punkte behält als auch realistische Chancen auf wertvolle Stiche hat. Berücksichtige die Stöck-Ausnahme beim Berechnen und Auflisten der Weis-Punkte; bei allen anderen Überschneidungen darf eine Karte nur einmal zählen.
Wenn eine Ablageempfehlung verlangt ist, hat die vom Nutzer gewählte Anzahl Vorrang. Gib für jede Ablage-Alternative exakt so viele unterschiedliche Karten aus der Hand an; gib keine Ablageempfehlung aus, wenn sie nicht gewünscht ist. Begründung kurz halten. Die Punkteabwägung soll zwei bis drei kurze, konkrete Sätze enthalten und Weis-Punkte, mögliche Kartenpunkte durch gewonnene Stiche sowie die Unsicherheit der Stichgewinne abwägen. Kartenpunkte höchstens in drei kurzen Punkten angeben.
Für die mitgehende Karte im 5er wähle nur eine Karte, die weder in Handkarten noch in bereits abgelegten Karten liegt und nicht Eckstein 6 ist. Sie muss deshalb bei einem der anderen Spieler liegen. Gib keine mitgehende Karte aus, wenn die Phase vor der Aufnahme ist oder die Kartenlage das nicht sicher erlaubt.

${gameInstruction}
${discardInstruction}
${calledCardInstruction}
${phaseInstruction}
${cardInstruction}

Gib ausschließlich gültiges JSON in diesem Format zurück:
{
  "game": "3er" | "4er" | "5er" | "6er" | "unklar",
  "phase": "beforePickup" | "exchange" | "afterDiscard" | "normal" | "unklar",
  "hand_cards": ["Herz Ass"],
  "discarded_cards": [],
  "uncertain_cards": [],
  "trump": "Eckstein" | "Herz" | "Pik" | "Kreuz" | null,
  "discard_cards": ${discardCardsFormat},
  "called_card": null,
  "weis_summary": ["Jede Weis-Kombination als eigener Eintrag: zuerst der Punktwert, dann alle zugehörigen Karten, z. B. 50: Herz 8, Herz 9, Herz 10, Herz Bube. Bei keiner Weis-Kombination ein leeres Array."],
  "play_points_summary": ["Höchstens drei kurze Aspekte zu erreichbaren Kartenpunkten."],
  "points_balance": "Ausführlichere Abwägung in zwei bis drei kurzen Sätzen: erhaltene Weis-Punkte, Chancen auf wertvolle Stiche und Unsicherheit darüber, welche Stiche tatsächlich gewonnen werden.",
  "explanation": "Kurze Begründung der Empfehlung."
}`;
}

async function getChatCompletionAnswer(response, taskName) {
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error(`Der KI-Dienst hat keine lesbare Antwort für ${taskName} zurückgegeben. Bitte versuche es erneut.`);
  }

  if (data && data.error) {
    throw new Error(data.error.message || `Der KI-Dienst konnte ${taskName} nicht bearbeiten.`);
  }
  if (!response.ok) {
    throw new Error(`Die Anfrage für ${taskName} ist fehlgeschlagen (HTTP ${response.status}). Bitte versuche es später erneut.`);
  }

  const choice = data && data.choices && data.choices[0];
  if (choice && choice.finish_reason === 'length') {
    throw new Error(`Die KI-Antwort für ${taskName} wurde wegen ihrer Länge abgeschnitten. Bitte teile viele Karten auf mehrere Fotos auf und versuche es erneut.`);
  }

  const answer = choice && choice.message && choice.message.content;
  if (typeof answer !== 'string' || !answer.trim()) {
    throw new Error(`Die KI hat für ${taskName} keine auswertbare Antwort geliefert. Bitte nimm ein scharfes, gut beleuchtetes Foto auf und versuche es erneut.`);
  }
  return answer;
}

async function requestTrumpRecommendation(playerSelection, discardedSelection, discardCount, calledCardSelection, recognizedCards) {
  const apiKey = getOpenAiApiKey();
  if (!isAiFeatureEnabled('trumpRecommendation')) throw new Error(getAiFeatureUnavailableMessage('trumpRecommendation'));
  const prompt = buildTrumpRecommendationPrompt(playerSelection, discardedSelection, discardCount, calledCardSelection, recognizedCards);
  const content = recognizedCards
    ? [{ type: 'text', text: prompt }]
    : [
        { type: 'text', text: prompt },
        { type: 'image_url', image_url: { url: currentTrumpRecommendationBase64, detail: 'high' } }
      ];
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: 'gpt-6.1-terra',
      messages: [{ role: 'user', content }],
      max_completion_tokens: 3000,
      response_format: { type: 'json_object' }
    })
  });
  const answer = await getChatCompletionAnswer(response, 'die Trumpf-Empfehlung');
  try {
    return JSON.parse(answer);
  } catch (error) {
    const match = answer.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch (fallbackError) {
        console.error('Trumpfempfehlung: Antwort ließ sich nicht als JSON auswerten.', fallbackError);
      }
    }
    throw new Error('Die Antwort zur Trumpf-Empfehlung ließ sich nicht auswerten. Bitte versuche es mit einem klaren Foto erneut.');
  }
}

function formatTrumpRecommendationCard(card) {
  return String(card)
    .replace(/\bPuur\b/gi, 'Bube')
    .replace(/Eckstein/g, '♦️')
    .replace(/Herz/g, '♥️')
    .replace(/Schaufel/g, '♠️')
    .replace(/Pik/g, '♠️')
    .replace(/Kreuz/g, '♣️');
}

function formatTrumpRecommendationCards(cards) {
  return cards.map(formatTrumpRecommendationCard);
}

function recommendationSummaryItems(summary) {
  if (Array.isArray(summary)) {
    return summary.filter(item => typeof item === 'string').map(item => item.trim()).filter(Boolean);
  }
  if (typeof summary !== 'string' || !summary.trim()) return [];
  return summary.split(/\r?\n|;/).map(item => item.trim()).filter(Boolean);
}

function normalizeDiscardRecommendationOptions(discardCards) {
  if (!Array.isArray(discardCards) || !discardCards.length) return [];
  if (discardCards.every(card => typeof card === 'string')) return [discardCards];
  return discardCards.filter(Array.isArray);
}

function removeUnrequestedDiscardClaims(text) {
  const pendingDiscardClaim = /\b(?:noch|weitere|zusätzliche?|fehlen|übrig|vorläufig|muss|müssen|müsste|müssten)\b[^.!?\n]{0,100}\b(?:abzuleg\w*|ableg\w*|ablage\w*|karten?)\b|\b(?:abzuleg\w*|ableg\w*|ablage\w*)\b[^.!?\n]{0,100}\b(?:noch|weitere|fehlen|übrig|muss|müssen)\b/i;
  const sentences = String(text).match(/[^.!?\n]+[.!?\n]?/g) || [];
  return sentences.filter(sentence => !pendingDiscardClaim.test(sentence)).join(' ').trim();
}

function renderTrumpRecommendationResult(result, recognition, phase, discardedSelection, requestedDiscardCount, calledCardSelection) {
  const container = document.getElementById('trumpRecommendationResult');
  const requestedDiscard = discardedSelection === 'no';
  const gameAllowsDiscard = result.game === '3er' || result.game === '5er';
  const discardCount = requestedDiscard && gameAllowsDiscard ? requestedDiscardCount : 0;
  const discardOptions = normalizeDiscardRecommendationOptions(result.discard_cards);
  const trump = ['Eckstein', 'Herz', 'Pik', 'Kreuz'].indexOf(result.trump) !== -1 ? result.trump : null;
  const messages = [];
  container.textContent = '';

  const addLine = (label, value) => {
    const paragraph = document.createElement('p');
    const strong = document.createElement('strong');
    strong.textContent = `${label}: `;
    paragraph.appendChild(strong);
    paragraph.appendChild(document.createTextNode(formatTrumpRecommendationCard(value)));
    container.appendChild(paragraph);
  };

  const addList = (label, values, formatValue) => {
    const paragraph = document.createElement('p');
    const strong = document.createElement('strong');
    strong.textContent = `${label}:`;
    paragraph.appendChild(strong);
    container.appendChild(paragraph);
    const list = document.createElement('ul');
    values.forEach(value => {
      const item = document.createElement('li');
      item.textContent = formatValue(value);
      list.appendChild(item);
    });
    container.appendChild(list);
  };

  const addDiscardOptions = options => {
    const paragraph = document.createElement('p');
    const strong = document.createElement('strong');
    strong.textContent = 'Ablegen:';
    paragraph.appendChild(strong);
    container.appendChild(paragraph);
    const alternatives = document.createElement('div');
    alternatives.style.display = 'flex';
    alternatives.style.flexWrap = 'wrap';
    alternatives.style.alignItems = 'center';
    alternatives.style.gap = '8px';
    options.forEach((option, index) => {
      if (index > 0) {
        const separator = document.createElement('span');
        separator.textContent = 'oder';
        alternatives.appendChild(separator);
      }
      const optionText = document.createElement('span');
      optionText.textContent = formatTrumpRecommendationCards(option).join(', ');
      alternatives.appendChild(optionText);
    });
    container.appendChild(alternatives);
  };

  const addPointsBalance = (summary, points) => {
    const heading = document.createElement('p');
    const strong = document.createElement('strong');
    strong.textContent = 'Punkteabwägung:';
    heading.appendChild(strong);
    container.appendChild(heading);
    if (summary) {
      const paragraph = document.createElement('p');
      paragraph.textContent = formatTrumpRecommendationCard(summary);
      container.appendChild(paragraph);
    }
    if (points.length) addList('Kartenpunkte im Spiel', points, formatTrumpRecommendationCard);
  };

  addList('Erkannte Karten', recognition.handCards, formatTrumpRecommendationCard);
  if (recognition.discardedCards.length) addList('Bereits abgelegt', recognition.discardedCards, formatTrumpRecommendationCard);
  if (recognition.uncertainCards.length) {
    addList('Unsichere Erkennung', recognition.uncertainCards, formatTrumpRecommendationCard);
    messages.push('Mindestens eine Karte wurde unsicher erkannt. Bitte prüfe das Foto, bevor du dich auf die Empfehlung verlässt.');
  }
  if (!trump) {
    messages.push('Es wurde keine gültige Trumpffarbe zurückgegeben.');
  } else {
    addLine('Trumpfempfehlung', formatTrumpRecommendationCard(trump));
  }

  let canShowCalledCard = false;
  if (calledCardSelection === 'yes' && discardedSelection === 'no' && result.game === '5er' &&
      (phase === 'exchange' || phase === 'afterDiscard')) {
    const expectedAlreadyDiscarded = phase === 'afterDiscard'
      ? 5
      : 11 - recognition.handCards.length;
    const calledCard = typeof result.called_card === 'string' ? result.called_card.trim().replace(/\s+/g, ' ') : '';
    const knownCards = recognition.handCards.concat(recognition.discardedCards);
    const discardCountMatches = recognition.discardedCards.length === expectedAlreadyDiscarded;
    const calledCardParts = calledCard.split(' ');
    const validCalledCard = calledCardParts.length === 2 &&
      ['Eckstein', 'Herz', 'Pik', 'Kreuz'].indexOf(calledCardParts[0]) !== -1 &&
      ['Ass', 'König', 'Dame', 'Bube', '10', '9', '8', '7', '6'].indexOf(calledCardParts[1]) !== -1;
    canShowCalledCard = discardCountMatches &&
      validCalledCard &&
      knownCards.indexOf(calledCard) === -1 &&
      calledCard !== 'Eckstein 6';
    if (canShowCalledCard) {
      addLine('Mitgehkarte', formatTrumpRecommendationCard(calledCard));
    } else if (!discardCountMatches) {
      messages.push(`Für eine gültige mitgehende Karte müssen alle bereits abgelegten Karten im Foto getrennt erkennbar sein (erwartet: ${expectedAlreadyDiscarded}).`);
    } else if (!validCalledCard) {
      messages.push('Die KI hat keine gültige mitgehende Karte vorgeschlagen.');
    } else {
      messages.push('Die vorgeschlagene mitgehende Karte liegt in deiner Hand oder wurde abgelegt und kann deshalb nicht verwendet werden.');
    }
  } else if (calledCardSelection === 'yes' && discardedSelection === 'no' && result.game !== '5er' && phase !== 'beforePickup') {
    const detectedGame = ['3er', '4er', '6er'].indexOf(result.game) !== -1
      ? `als ${result.game} erkannt`
      : 'nicht eindeutig erkannt';
    messages.push(`Eine Mitgehkarte gibt es nur im 5er; das Spiel wurde ${detectedGame}.`);
  }

  if (requestedDiscard && !gameAllowsDiscard) {
    const detectedGame = ['4er', '6er'].indexOf(result.game) !== -1
      ? `Beim erkannten ${result.game} gibt es keine Ablage.`
      : 'Das Spiel wurde nicht eindeutig als 3er oder 5er erkannt.';
    messages.push(`${detectedGame} Deshalb ist keine Ablageempfehlung möglich.`);
  }

  let hasValidDiscardOptions = false;
  if (discardCount > 0) {
    const validOptions = discardOptions.filter(option =>
      option.length === discardCount &&
      option.every(card => typeof card === 'string' && recognition.handCards.indexOf(card) !== -1) &&
      new Set(option).size === option.length
    );
    if (validOptions.length) {
      addDiscardOptions(validOptions);
      hasValidDiscardOptions = true;
    } else {
      messages.push(`Die Ablageempfehlung muss genau ${discardCount} unterschiedliche Karten aus deiner Hand enthalten. Es wurde keine gültige Option zurückgegeben.`);
    }
  }

  const explanation = discardedSelection === 'no'
    ? String(result.explanation || '')
    : removeUnrequestedDiscardClaims(result.explanation || '');
  if (explanation) addLine('Begründung', explanation);
  const weisItems = recommendationSummaryItems(result.weis_summary);
  const playPointsItems = recommendationSummaryItems(result.play_points_summary)
    .map(item => discardedSelection === 'no' ? item : removeUnrequestedDiscardClaims(item))
    .filter(Boolean);
  const pointsBalance = discardedSelection === 'no'
    ? String(result.points_balance || '')
    : removeUnrequestedDiscardClaims(result.points_balance || '');
  const hasWeisSummary = Array.isArray(result.weis_summary) ||
    (typeof result.weis_summary === 'string' && result.weis_summary.trim().length > 0);
  if (weisItems.length) {
    addList('Weisungen', weisItems, formatTrumpRecommendationCard);
  } else {
    addLine('Weisungen', 'Keine');
  }
  addPointsBalance(pointsBalance, playPointsItems);
  if (!hasWeisSummary || !playPointsItems.length || !pointsBalance) {
    messages.push('Die KI hat die Abwägung zwischen Weis und Kartenpunkten nicht vollständig angegeben.');
  }
  if (phase === 'beforePickup') messages.push('Vor der Aufnahme ist die Trumpfempfehlung nur vorläufig; die aufgenommenen Karten können sie ändern.');
  messages.forEach(message => {
    const warning = document.createElement('p');
    warning.style.color = 'var(--color-danger)';
    warning.textContent = message;
    container.appendChild(warning);
  });
  if (recognition.uncertainCards.length || !trump || (discardCount > 0 && !hasValidDiscardOptions)) {
    const note = document.createElement('p');
    note.textContent = 'Die Empfehlung ist eine Orientierung und kein sicherer Gewinnplan.';
    container.appendChild(note);
  }
  container.style.display = 'block';
  document.getElementById('trumpRecommendationStatus').textContent = 'Bitte gleiche die erkannten Karten mit deiner Hand ab.';
}

async function analyzeTrumpRecommendation() {
  if (!currentTrumpRecommendationBase64) {
    document.getElementById('trumpRecommendationStatus').textContent = 'Bitte nimm zuerst ein Foto auf.';
    return;
  }
  if (recognizedTrumpRecommendationCards && recognizedTrumpRecommendationCards.uncertainCards.length) {
    document.getElementById('trumpRecommendationStatus').textContent = 'Mindestens eine Karte wurde unsicher erkannt. Bitte nimm ein neues Foto auf.';
    return;
  }

  const button = document.getElementById('analyzeTrumpRecommendationBtn');
  const loading = document.getElementById('trumpRecommendationLoading');
  const status = document.getElementById('trumpRecommendationStatus');
  const playerSelection = document.getElementById('trumpRecommendationPlayers').value;
  const discardedSelection = document.getElementById('trumpRecommendationDiscarded').value;
  const discardCount = Number(document.getElementById('trumpRecommendationDiscardCount').value);
  const calledCardSelection = document.getElementById('trumpRecommendationCalledCard').value;
  const playerCount = Number(playerSelection);

  if (!playerSelection) {
    status.textContent = 'Bitte wähle zuerst, welches Spiel gespielt wird.';
    return;
  }
  if (discardedSelection === 'no' && (playerCount === 4 || playerCount === 6)) {
    status.textContent = 'Eine Ablage gibt es nur beim 3er oder 5er. Wähle dafür „Nicht nötig“.';
    return;
  }
  if (discardedSelection === 'no' && (!Number.isInteger(discardCount) || discardCount < 1 || discardCount > 6)) {
    status.textContent = 'Bitte wähle, wie viele Karten abgelegt werden sollen.';
    return;
  }

  if (recognizedTrumpRecommendationCards) {
    const candidates = possibleTrumpRecommendationPlayers(recognizedTrumpRecommendationCards.handCards.length);
    if (candidates.indexOf(playerCount) === -1) {
      status.textContent = `Die erkannte Hand mit ${recognizedTrumpRecommendationCards.handCards.length} Karten passt nicht zum gewählten ${playerCount}er. Bitte prüfe die Auswahl oder nimm ein neues Foto auf.`;
      return;
    }
    const phase = resolveTrumpRecommendationPhase(
      playerCount,
      recognizedTrumpRecommendationCards.handCards.length,
      recognizedTrumpRecommendationCards.discardedCards.length,
      discardedSelection
    );
    if (discardedSelection === 'no' && phase === 'beforePickup') {
      status.textContent = 'Für eine Ablageempfehlung fotografiere bitte deine Karten nach der Aufnahme aus der Mitte.';
      return;
    }
  }

  button.disabled = true;
  loading.style.display = 'block';
  document.getElementById('trumpRecommendationResult').style.display = 'none';
  status.textContent = 'Die Karten werden geprüft ...';

  try {
    const result = await requestTrumpRecommendation(playerSelection, discardedSelection, discardCount, calledCardSelection, recognizedTrumpRecommendationCards);
    let recognition;
    if (recognizedTrumpRecommendationCards) {
      recognition = recognizedTrumpRecommendationCards;
    } else {
      const handCards = normalizeRecommendationCardList(result.hand_cards, 'Handkarten');
      const discardedCards = normalizeRecommendationCardList(result.discarded_cards || [], 'abgelegte Karten');
      const uncertainCards = normalizeRecommendationCardList(result.uncertain_cards || [], 'unsichere Karten');
      const allCards = handCards.concat(discardedCards);
      if (new Set(allCards).size !== allCards.length) {
        throw new Error('Mindestens eine Karte wurde doppelt erkannt. Bitte nimm ein neues Foto auf.');
      }
      recognition = { handCards, discardedCards, uncertainCards };
      recognizedTrumpRecommendationCards = recognition;
      if (uncertainCards.length) {
        status.textContent = `Die KI konnte ${uncertainCards.length} Karte(n) nicht sicher erkennen. Bitte ordne die Karten klarer an und nimm ein neues Foto auf.`;
        const recognitionResult = document.getElementById('trumpRecommendationResult');
        recognitionResult.textContent = `Erkannte Handkarten: ${formatTrumpRecommendationCards(handCards).join(', ') || 'keine'}.\nUnsichere Karten: ${formatTrumpRecommendationCards(uncertainCards).join(', ')}.`;
        recognitionResult.style.display = 'block';
        return;
      }
    }

    const candidates = possibleTrumpRecommendationPlayers(recognition.handCards.length);
    if (candidates.indexOf(playerCount) === -1) {
      status.textContent = `Erkannt wurden ${recognition.handCards.length} Handkarten. Das passt nicht zum gewählten ${playerCount}er; bitte prüfe Foto und Auswahl.`;
      const recognitionResult = document.getElementById('trumpRecommendationResult');
      recognitionResult.textContent = `Erkannte Handkarten: ${formatTrumpRecommendationCards(recognition.handCards).join(', ')}`;
      recognitionResult.style.display = 'block';
      return;
    }

    const phase = resolveTrumpRecommendationPhase(playerCount, recognition.handCards.length, recognition.discardedCards.length, discardedSelection);
    if (discardedSelection === 'no' && phase === 'beforePickup') {
      status.textContent = 'Für eine Ablageempfehlung fotografiere bitte deine Karten nach der Aufnahme aus der Mitte.';
      return;
    }

    result.game = `${playerCount}er`;
    renderTrumpRecommendationResult(result, recognition, phase, discardedSelection, discardCount, calledCardSelection);
    button.textContent = 'Neu berechnen';
  } catch (error) {
    console.error('Trumpfempfehlung fehlgeschlagen:', error);
    status.textContent = `Fehler bei der Trumpfempfehlung: ${error.message}`;
  } finally {
    button.disabled = false;
    loading.style.display = 'none';
  }
}

// --- Camera Scan Logic ---

let selectedTrump = null;
let selectedScanTeam = null;
let currentScanBase64 = null;
let currentScanSessionPoints = 0;

// API Key & Settings Management
const apiKeyInput = document.getElementById('openaiApiKey');
const trumpRecommendationEnabledInput = document.getElementById('trumpRecommendationEnabled');
const pointsScanEnabledInput = document.getElementById('pointsScanEnabled');
const aiFeatureActivationError = document.getElementById('aiFeatureActivationError');
const showAiDetailsInput = document.getElementById('showAiDetails');
const showZeroPointCardsSettings = document.getElementById('showZeroPointCardsSettings');
const betaProgramInput = document.getElementById('betaProgramEnabled');

const betaProgramResetKey = 'jassBetaProgramResetForStandardFeatures';
if (localStorage.getItem(betaProgramResetKey) !== 'true') {
  localStorage.setItem('jassBetaProgramEnabled', 'false');
  localStorage.setItem(betaProgramResetKey, 'true');
}
if (betaProgramInput) {
  betaProgramInput.checked = isBetaProgramEnabled();
  betaProgramInput.addEventListener('change', () => {
    localStorage.setItem('jassBetaProgramEnabled', betaProgramInput.checked);
  });
}

if (apiKeyInput) {
  const savedKey = localStorage.getItem('openaiApiKey');
  if (savedKey) apiKeyInput.value = savedKey;
  
  apiKeyInput.addEventListener('change', () => {
    const apiKey = apiKeyInput.value.trim();
    localStorage.setItem('openaiApiKey', apiKey);
    if (!apiKey) {
      Object.keys(aiFeatureStorageKeys).forEach(feature => {
        localStorage.setItem(aiFeatureStorageKeys[feature], 'false');
      });
      if (trumpRecommendationEnabledInput) trumpRecommendationEnabledInput.checked = false;
      if (pointsScanEnabledInput) pointsScanEnabledInput.checked = false;
    }
    if (aiFeatureActivationError) {
      aiFeatureActivationError.hidden = true;
      aiFeatureActivationError.textContent = '';
    }
    updateAiFeatureControls();
    updateAiFeatureSettingsState();
  });
}

const legacyAiFeaturesEnabled = localStorage.getItem('jassAiFeaturesEnabled') === 'true';
const hasSavedApiKey = Boolean(getOpenAiApiKey());
[
  { input: trumpRecommendationEnabledInput, feature: 'trumpRecommendation' },
  { input: pointsScanEnabledInput, feature: 'pointsScan' }
].forEach(({ input, feature }) => {
  const storageKey = aiFeatureStorageKeys[feature];
  const savedValue = localStorage.getItem(storageKey);
  const enabled = hasSavedApiKey && (savedValue === null ? legacyAiFeaturesEnabled : savedValue === 'true');
  if (input) input.checked = enabled;
  localStorage.setItem(storageKey, String(enabled));

  if (input) {
    input.addEventListener('change', () => {
      const apiKey = apiKeyInput ? apiKeyInput.value.trim() : getOpenAiApiKey();
      if (apiKey) localStorage.setItem('openaiApiKey', apiKey);
      if (input.checked && !apiKey) {
        input.checked = false;
        localStorage.setItem(storageKey, 'false');
        showAiFeatureActivationError(getAiFeatureUnavailableMessage(feature));
        updateAiFeatureControls();
        updateAiFeatureSettingsState();
        return;
      }

      localStorage.setItem(storageKey, String(input.checked));
      if (aiFeatureActivationError) {
        aiFeatureActivationError.hidden = true;
        aiFeatureActivationError.textContent = '';
      }
      updateAiFeatureControls();
      updateAiFeatureSettingsState();
    });
  }
});
localStorage.removeItem('jassAiFeaturesEnabled');
updateAiFeatureControls();

if (showAiDetailsInput) {
  const savedDetails = localStorage.getItem('jassShowAiDetails');
  // Standardmäßig aktiviert (true), außer es ist explizit 'false' gespeichert
  if (savedDetails === 'false') {
    showAiDetailsInput.checked = false;
  } else {
    showAiDetailsInput.checked = true;
  }
  
  showAiDetailsInput.addEventListener('change', () => {
    localStorage.setItem('jassShowAiDetails', showAiDetailsInput.checked);
    updateAiFeatureSettingsState();
  });
}

if (showZeroPointCardsSettings) {
  const savedZero = localStorage.getItem('jassShowZeroPointCards');
  // Standardmäßig aktiviert (true), außer es ist explizit 'false' gespeichert
  if (savedZero === 'false') {
    showZeroPointCardsSettings.checked = false;
  } else {
    showZeroPointCardsSettings.checked = true;
  }
  
  showZeroPointCardsSettings.addEventListener('change', () => {
    localStorage.setItem('jassShowZeroPointCards', showZeroPointCardsSettings.checked);
  });
}

function updateAiFeatureSettingsState() {
  const pointsScanEnabled = Boolean(pointsScanEnabledInput && pointsScanEnabledInput.checked);
  if (showAiDetailsInput) {
    showAiDetailsInput.disabled = !pointsScanEnabled;
    showAiDetailsInput.parentElement.style.opacity = pointsScanEnabled ? '1' : '0.5';
  }
  if (showZeroPointCardsSettings) {
    showZeroPointCardsSettings.disabled = !pointsScanEnabled;
    showZeroPointCardsSettings.parentElement.style.opacity = pointsScanEnabled ? '1' : '0.5';
  }
}
// Init state
updateAiFeatureSettingsState();

function triggerCamera() {
  if (!isAiFeatureEnabled('pointsScan')) {
    showAiFeatureActivationError(getAiFeatureUnavailableMessage('pointsScan'));
    return;
  }
  document.getElementById('cameraInput').click();
}

function handleCameraInput(input) {
  if (input.files && input.files[0]) {
    const file = input.files[0];
    const reader = new FileReader();
    reader.onload = function(e) {
      currentScanBase64 = e.target.result; // Data URL
      document.getElementById('scanPreviewImg').src = currentScanBase64;
      document.getElementById('scanPreview').style.display = 'block';
      
      // Reset selection
      selectedTrump = null;
      selectedScanTeam = null;
      document.querySelectorAll('.trump-btn').forEach(b => b.classList.remove('selected'));
      document.querySelectorAll('.team-select-btn').forEach(b => b.classList.remove('selected'));
      
      // Update Team Names in Modal
      const t1Name = document.getElementById('team1Name').value || 'Team 1';
      const t2Name = document.getElementById('team2Name').value || 'Team 2';
      document.getElementById('scanTeam1Btn').textContent = t1Name;
      document.getElementById('scanTeam2Btn').textContent = t2Name;
      
      // Reset UI state
      document.getElementById('scanControls').style.display = 'block';
      document.getElementById('scanResults').style.display = 'none';
      document.getElementById('scanCancelBtn').style.display = 'inline-block';
      document.getElementById('startScanAnalysisBtn').style.display = 'inline-block';
      document.getElementById('scanCloseBtn').style.display = 'none';
      document.getElementById('scanRetryBtn').style.display = 'none';
      document.getElementById('scanRetakeBtn').style.display = 'none';
      
      updateScanButtonState();
      
      const overlay = document.getElementById('scanContextOverlay');
      overlay.classList.add('active');
      overlay.setAttribute('aria-hidden', 'false');
    };
    reader.readAsDataURL(file);
  }
  // Reset input so same file can be selected again
  input.value = '';
}

function selectTrump(trump) {
  selectedTrump = trump;
  document.querySelectorAll('.trump-btn').forEach(b => {
    b.classList.toggle('selected', b.dataset.trump === trump);
  });
  updateScanButtonState();
}

function selectScanTeam(team) {
  selectedScanTeam = team;
  document.querySelectorAll('.team-select-btn').forEach(b => {
    b.classList.toggle('selected', (team === 1 && b.id === 'scanTeam1Btn') || (team === 2 && b.id === 'scanTeam2Btn'));
  });
  updateScanButtonState();
}

function updateScanButtonState() {
  const btn = document.getElementById('startScanAnalysisBtn');
  btn.disabled = !selectedTrump || !selectedScanTeam;
}

function closeScanOverlay() {
  const overlay = document.getElementById('scanContextOverlay');
  overlay.classList.remove('active');
  currentScanSessionPoints = 0;
  // Reset Last Trick checkbox
  const lastTrickBox = document.getElementById('scanLastTrick');
  if (lastTrickBox) lastTrickBox.checked = false;
}

function revertScanPoints() {
  if (currentScanSessionPoints === 0) return;
  const inputId = selectedScanTeam === 1 ? 'roundTeam1' : 'roundTeam2';
  const input = document.getElementById(inputId);
  const currentVal = parseInt(input.value) || 0;
  input.value = Math.max(0, currentVal - currentScanSessionPoints);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  currentScanSessionPoints = 0;
}

function retryAnalysis() {
  revertScanPoints();
  document.getElementById('scanResults').style.display = 'none';
  document.getElementById('scanCloseBtn').style.display = 'none';
  document.getElementById('scanRetryBtn').style.display = 'none';
  document.getElementById('scanRetakeBtn').style.display = 'none';
  analyzeImage();
}

function retakePhoto() {
  revertScanPoints();
  // Reset UI to preview state
  document.getElementById('scanControls').style.display = 'block';
  document.getElementById('scanResults').style.display = 'none';
  document.getElementById('scanCancelBtn').style.display = 'inline-block';
  document.getElementById('startScanAnalysisBtn').style.display = 'inline-block';
  document.getElementById('scanCloseBtn').style.display = 'none';
  document.getElementById('scanRetryBtn').style.display = 'none';
  document.getElementById('scanRetakeBtn').style.display = 'none';
  
  triggerCamera()
  const lastTrickBox = document.getElementById('scanLastTrick');
  if (lastTrickBox) lastTrickBox.checked = false;
}

async function analyzeImage() {
  const btn = document.getElementById('startScanAnalysisBtn');
  const loading = document.getElementById('scanLoading');
  const apiKey = getOpenAiApiKey();
  const showDetails = document.getElementById('showAiDetails').checked;
  const lastTrick = document.getElementById('scanLastTrick').checked;
  
  if (!apiKey || !isAiFeatureEnabled('pointsScan')) {
    closeScanOverlay();
    showAiFeatureActivationError(getAiFeatureUnavailableMessage('pointsScan'));
    return;
  }
  
  btn.disabled = true;
  loading.style.display = 'block';
  loading.textContent = `🤖 GPT-6.1 Terra zählt für dich ...`;
  
  try {
    const prompt = `
    Du bist ein Jass-Experte. Ich zeige dir ein Bild von "echten Altenburger Spielkarten" (Jass-Karten, französisches Blatt), die in einem Stich gemacht wurden. Dies dient der Punktezählung in einer privaten Runde.
    
    Regeln:
    - Trumpf ist: ${selectedTrump}
    - Kartenwerte:
      - Normal: Ass(11), König(4), Dame(3), Bube(2), 10(10), 9(0), 8(0), 7(0), 6(0)
      - Trumpf: Bube/Puur(20), Nell/9(14), Ass(11), König(4), Dame(3), 10(10), 8(0), 7(0), 6(0)
    - Farben benennen als: "Eckstein", "Herz", "Schaufel", "Kreuz".
    - Jede Karte darf im Stich nur EINMAL vorkommen.
    
    Aufgabe:
    1. Erkenne alle Karten auf dem Bild.
    2. Berechne die Punkte basierend auf dem Trumpf "${selectedTrump}".
    3. Gib NUR ein JSON zurück im Format: 
       { 
         "points": 123, 
         "cards": [
           { "name": "Herz Ass", "points": 11, "uncertain": false },
           { "name": "Kreuz König", "points": 4, "uncertain": true }
         ] 
       }
    Setze "uncertain": true, falls die Karte schwer zu erkennen ist oder du dir unsicher bist.
    Falls du eine Karte siehst, aber absolut nicht erkennen kannst, füge ein Objekt hinzu: { "name": "UNKNOWN", "points": 0, "uncertain": true }.
    Liste die Karten im JSON Array ZWINGEND in der Reihenfolge auf, wie sie auf dem Bild erscheinen (z.B. von links nach rechts oder im Uhrzeigersinn). Sortiere sie NICHT nach Werten.
    `;

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: "gpt-6.1-terra",
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: currentScanBase64, detail: "high" } }
            ]
          }
        ],
        max_completion_tokens: 1500,
        response_format: { type: "json_object" }
      })
    });

    const content = await getChatCompletionAnswer(response, 'die Punktezählung');
    let result;
    try {
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      const jsonStr = jsonMatch ? jsonMatch[0] : content;
      result = JSON.parse(jsonStr);
    } catch (e) {
      console.error("Parsing Error. Raw content:", content);
      throw new Error('Die Antwort ließ sich nicht als Kartenergebnis auswerten. Bitte nimm ein scharfes Foto auf und versuche es erneut. Bei vielen Karten teile sie auf mehrere Fotos auf.');
    }
    if (!result || !Array.isArray(result.cards)) {
      throw new Error('Die KI-Antwort enthält keine gültige Kartenliste. Bitte versuche es mit einem klaren Foto erneut.');
    }
    
    // Calculate total points including Last Trick
    // We ignore result.points from AI and recalculate from cards to be safe
    let totalPoints = result.cards.reduce((sum, card) => sum + (card.points || 0), 0);
    
    if (lastTrick) {
      totalPoints += 8;
      result.cards.push({ name: "Letzter Stich", points: 8 });
    }

    // Apply points
    const inputId = selectedScanTeam === 1 ? 'roundTeam1' : 'roundTeam2';
    const input = document.getElementById(inputId);
    
    // Add to existing value if any
    const currentVal = parseInt(input.value) || 0;
    input.value = currentVal + totalPoints;
    currentScanSessionPoints = totalPoints;
    
    // Trigger input event to update the other team's score automatically
    input.dispatchEvent(new Event('input', { bubbles: true }));
    
    if (showDetails) {
      // Show Feedback in Scan Overlay
      const tbody = document.getElementById('feedbackTableBody');
      tbody.innerHTML = '';
      
      const updateGameScore = () => {
        let newTotal = 0;
        tbody.querySelectorAll('.scan-point-input').forEach(input => {
          newTotal += parseInt(input.value) || 0;
        });
        
        const diff = newTotal - currentScanSessionPoints;
        currentScanSessionPoints = newTotal;
        
        document.getElementById('feedbackTotalPoints').textContent = newTotal;
        
        const mainInput = document.getElementById(inputId);
        const currentMainVal = parseInt(mainInput.value) || 0;
        mainInput.value = currentMainVal + diff;
        mainInput.dispatchEvent(new Event('input', { bubbles: true }));
      };

      const createRow = (name, points, isManual = false) => {
        const tr = document.createElement('tr');
        
        // Mark zero point rows for filtering
        if (!isManual && points === 0) {
          tr.classList.add('scan-row-zero');
        }
        
        // Name Input
        const tdName = document.createElement('td');
        tdName.style.padding = '4px';
        tdName.style.borderBottom = '1px solid var(--color-border-soft)';
        const nameInput = document.createElement('input');
        nameInput.type = 'text';
        nameInput.value = name;
        nameInput.style.width = '100%';
        nameInput.style.border = 'none';
        nameInput.style.background = 'transparent';
        nameInput.style.fontFamily = 'inherit';
        nameInput.style.fontSize = 'inherit';
        tdName.appendChild(nameInput);
        
        // Points Input
        const tdPoints = document.createElement('td');
        tdPoints.style.padding = '4px';
        tdPoints.style.textAlign = 'right';
        tdPoints.style.borderBottom = '1px solid var(--color-border-soft)';
        const pointsInput = document.createElement('input');
        pointsInput.type = 'number';
        pointsInput.className = 'scan-point-input';
        
        if (isManual) {
          pointsInput.value = '';
          pointsInput.placeholder = '0';
        } else {
          pointsInput.value = points;
        }
        
        pointsInput.style.width = '100%';
        pointsInput.style.textAlign = 'right';
        pointsInput.style.padding = '4px';
        pointsInput.addEventListener('change', updateGameScore);
        tdPoints.appendChild(pointsInput);

        // Actions (Delete & Add)
        const tdActions = document.createElement('td');
        tdActions.style.padding = '4px';
        tdActions.style.textAlign = 'right';
        tdActions.style.borderBottom = '1px solid var(--color-border-soft)';
        tdActions.style.whiteSpace = 'nowrap';

        const delBtn = document.createElement('button');
        delBtn.textContent = '🗑️';
        delBtn.title = 'Zeile löschen';
        delBtn.style.background = 'none';
        delBtn.style.border = 'none';
        delBtn.style.cursor = 'pointer';
        delBtn.style.padding = '0 4px';
        delBtn.style.fontSize = '16px';
        delBtn.onclick = () => {
            tr.remove();
            updateGameScore();
        };

        const addBtn = document.createElement('button');
        addBtn.textContent = '➕';
        addBtn.title = 'Zeile darunter einfügen';
        addBtn.style.background = 'none';
        addBtn.style.border = 'none';
        addBtn.style.cursor = 'pointer';
        addBtn.style.padding = '0 4px';
        addBtn.style.fontSize = '16px';
        addBtn.onclick = () => {
            const newRow = createRow('', 0, true);
            tr.after(newRow);
            // Focus the new points input
            setTimeout(() => newRow.querySelector('.scan-point-input').focus(), 0);
        };

        tdActions.appendChild(delBtn);
        tdActions.appendChild(addBtn);

        tr.appendChild(tdName);
        tr.appendChild(tdPoints);
        tr.appendChild(tdActions);
        
        return tr;
      };

      result.cards.forEach(card => {
        let displayName = card.name
          .replace(/Eckstein/g, '♦️')
          .replace(/Herz/g, '♥️')
          .replace(/Schaufel/g, '♠️')
          .replace(/Pik/g, '♠️')
          .replace(/Kreuz/g, '♣️');

        if (card.name === 'UNKNOWN') displayName = '⚠️ FEHLER';
        else if (card.uncertain) displayName += ' ⚠️';

        tbody.appendChild(createRow(displayName, card.points));
      });
      
      // Setup global add button
      const globalAddBtn = document.getElementById('addScanRowBtn');
      // Remove old listeners by cloning
      const newGlobalAddBtn = globalAddBtn.cloneNode(true);
      globalAddBtn.parentNode.replaceChild(newGlobalAddBtn, globalAddBtn);
      
      newGlobalAddBtn.onclick = () => {
        const newRow = createRow('', 0, true);
        tbody.appendChild(newRow);
        newRow.querySelector('.scan-point-input').focus();
      };
      
      // Setup Zero Point Toggle
      const zeroToggle = document.getElementById('showZeroPointCardsResult');
      const savedZeroPref = localStorage.getItem('jassShowZeroPointCards');
      // Default true unless explicitly false
      zeroToggle.checked = savedZeroPref !== 'false';
      
      const applyZeroFilter = () => {
        const show = zeroToggle.checked;
        tbody.querySelectorAll('.scan-row-zero').forEach(row => {
          row.style.display = show ? '' : 'none';
        });
      };
      
      zeroToggle.onclick = applyZeroFilter;
      applyZeroFilter(); // Apply initial state

      document.getElementById('feedbackTotalPoints').textContent = totalPoints;
      
      // Switch UI to results view
      document.getElementById('scanControls').style.display = 'none';
      const resultsDiv = document.getElementById('scanResults');
      resultsDiv.style.display = 'block';
      resultsDiv.scrollIntoView({ behavior: 'smooth', block: 'start' });
      
      document.getElementById('scanCancelBtn').style.display = 'none';
      document.getElementById('startScanAnalysisBtn').style.display = 'none';
      document.getElementById('scanCloseBtn').style.display = 'inline-block';
      document.getElementById('scanRetryBtn').style.display = 'inline-block';
      document.getElementById('scanRetakeBtn').style.display = 'inline-block';
      
    } else {
      // Show simple alert and close
      const cardNames = result.cards.map(c => c.name).join(', ');
      alert(`Erkannt: ${cardNames}\n\n${totalPoints} Punkte hinzugefügt.`);
      closeScanOverlay();
    }
    
  } catch (error) {
    console.error(error);
    if (error.message.includes('quota')) {
      alert('Fehler: Dein OpenAI-Guthaben ist aufgebraucht oder abgelaufen.\n\nBitte lade unter platform.openai.com Guthaben auf (Billing -> Add to credit balance). Ein ChatGPT Plus Abo reicht hierfür nicht aus.');
    } else if (error.message.includes('invalid_api_key')) {
      alert('Fehler: Der API-Key ist ungültig. Bitte prüfe den Schlüssel in den Einstellungen.');
    } else {
      alert('Fehler bei der Analyse: ' + error.message);
    }
  } finally {
    btn.disabled = false;
    loading.style.display = 'none';
  }
}

function closeFeedbackOverlay() {
  // Deprecated but kept for safety if called
  const overlay = document.getElementById('feedbackOverlay');
  if (overlay) {
    overlay.classList.remove('active');
    overlay.setAttribute('aria-hidden', 'true');
  }
}
