const STORAGE_KEY = "turneringsprogram-v1";
const steps = [
  {
    id: 0,
    label: "Velkommen",
    copy: "Overblik over, hvordan programmet bygger turneringen.",
  },
  {
    id: 1,
    label: "Regler",
    copy: "Kampvarighed, hold, baner, blanding af spillere og runder.",
  },
  {
    id: 2,
    label: "Navne",
    copy: "Tilfoej holdnavne eller spillernavne afhængigt af opsaetningen.",
  },
  {
    id: 3,
    label: "Turneringsplan",
    copy: "Se holdene, banerne og tidsplanen for hver runde.",
  },
];

const defaultState = {
  currentStep: 0,
  rules: {
    assignmentMode: "mixed",
    matchMinutes: 12,
    teamCount: 4,
    playersPerTeam: 5,
    courtCount: 2,
    roundCount: 4,
    startTime: "18:00",
    breakMinutes: 5,
  },
  entriesText: "Anna\nBenjamin\nClara\nDaniel\nEmma\nFreja\nGustav\nHugo\nIda\nJohan\nKarla\nLucas\nMaja\nNoah\nOlivia\nPhilip\nSofia\nTheo\nViggo\nWilliam",
};

const app = document.querySelector("#app");
const stepper = document.querySelector("#stepper");
const prevButton = document.querySelector("#prev-button");
const nextButton = document.querySelector("#next-button");
const state = loadState();

function cloneDefaultState() {
  return JSON.parse(JSON.stringify(defaultState));
}

function loadState() {
  const saved = window.localStorage.getItem(STORAGE_KEY);

  if (!saved) {
    return cloneDefaultState();
  }

  try {
    const parsed = JSON.parse(saved);
    const nextState = cloneDefaultState();
    Object.assign(nextState, parsed || {});
    nextState.rules = Object.assign({}, cloneDefaultState().rules, (parsed && parsed.rules) || {});
    return nextState;
  } catch (error) {
    return cloneDefaultState();
  }
}

function persistState() {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function normalizeEntries(text) {
  return text
    .split("\n")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .slice(0, 50);
}

function buildTournament() {
  const entries = normalizeEntries(state.entriesText);
  const validation = validateEntries(entries);

  if (!validation.ok) {
    return { error: validation.message };
  }

  if (state.rules.assignmentMode === "locked") {
    return buildLockedTeamsTournament(entries);
  }

  return buildMixedTournament(entries);
}

function getStepValidationMessage(targetStep) {
  if (targetStep < 3) {
    return "";
  }

  const entries = normalizeEntries(state.entriesText);
  const validation = validateEntries(entries);
  return validation.ok ? "" : validation.message;
}

function tryNavigateToStep(targetStep) {
  const validationMessage = getStepValidationMessage(targetStep);

  if (validationMessage) {
    window.alert(validationMessage);
    return false;
  }

  state.currentStep = targetStep;
  render();
  return true;
}

function validateEntries(entries) {
  if (entries.length < 2) {
    return {
      ok: false,
      message:
        state.rules.assignmentMode === "locked"
          ? "Tilfoej mindst 2 holdnavne, foer turneringsplanen kan bygges."
          : "Tilfoej mindst 2 spillere, foer turneringsplanen kan bygges.",
    };
  }

  if (entries.length > 50) {
    return {
      ok: false,
      message: "Der kan hoejst vaere 50 navne med i denne version.",
    };
  }

  if (state.rules.assignmentMode === "locked" && entries.length !== state.rules.teamCount) {
    return {
      ok: false,
      message: `Du har valgt ${state.rules.teamCount} hold, saa listen skal indeholde praecis ${state.rules.teamCount} holdnavne.`,
    };
  }

  return { ok: true };
}

function buildLockedTeamsTournament(teamNames) {
  const lockedTeams = teamNames.map(function (name) {
    return { name };
  });
  const roundRobinRounds = roundRobin(teamNames);
  const scheduledRounds = groupRoundRobinIntoSchedule(roundRobinRounds);
  const limitedMatches = [];
  let matchCounter = 0;

  for (const round of scheduledRounds) {
    const trimmedRound = [];
    for (const match of round.matches) {
      matchCounter += 1;
      trimmedRound.push({
        ...match,
        matchNumber: matchCounter,
      });
    }

    if (trimmedRound.length > 0) {
      limitedMatches.push({
        round: round.round,
        startTime: round.startTime,
        endTime: round.endTime,
        matches: trimmedRound,
      });
    }

  }

  const totalPossibleMatches = (lockedTeams.length * (lockedTeams.length - 1)) / 2;

  return {
    type: "locked-teams",
    summary: {
      entryCount: teamNames.length,
      teamCount: lockedTeams.length,
      totalRounds: limitedMatches.length,
      totalMatches: matchCounter,
      fullRoundRobinMatches: totalPossibleMatches,
      isCompleteRoundRobin: matchCounter >= totalPossibleMatches,
    },
    teams: lockedTeams,
    rounds: limitedMatches,
  };
}

function roundRobin(teamNames) {
  const teams = [...teamNames];
  const hasBye = teams.length % 2 !== 0;

  if (hasBye) {
    teams.push("BYE");
  }

  const rounds = [];
  const rotation = [...teams];
  const totalRounds = rotation.length - 1;
  const matchesPerRound = rotation.length / 2;

  for (let roundIndex = 0; roundIndex < totalRounds; roundIndex += 1) {
    const matches = [];

    for (let matchIndex = 0; matchIndex < matchesPerRound; matchIndex += 1) {
      const home = rotation[matchIndex];
      const away = rotation[rotation.length - 1 - matchIndex];

      if (home !== "BYE" && away !== "BYE") {
        matches.push({
          teamA: home,
          teamB: away,
        });
      }
    }

    rounds.push({
      round: roundIndex + 1,
      matches,
    });

    const fixed = rotation[0];
    const rest = rotation.slice(1);
    rest.unshift(rest.pop());
    rotation.splice(0, rotation.length, fixed, ...rest);
  }

  return rounds;
}

function groupRoundRobinIntoSchedule(rounds) {
  const courtCount = getUsableCourtCount();
  const scheduledRounds = [];
  let roundNumber = 1;
  let minutesOffset = 0;

  rounds.forEach(function (round) {
    for (let matchIndex = 0; matchIndex < round.matches.length; matchIndex += courtCount) {
      if (scheduledRounds.length >= state.rules.roundCount) {
        return;
      }

      const slotMatches = round.matches.slice(matchIndex, matchIndex + courtCount).map(function (match, index) {
        return Object.assign({}, match, {
          court: index + 1,
        });
      });

      scheduledRounds.push({
        round: roundNumber,
        startTime: formatClockTime(state.rules.startTime, minutesOffset),
        endTime: formatClockTime(state.rules.startTime, minutesOffset + state.rules.matchMinutes),
        matches: slotMatches,
      });

      roundNumber += 1;
      minutesOffset += state.rules.matchMinutes + state.rules.breakMinutes;
    }
  });

  return scheduledRounds;
}

function buildMixedTournament(players) {
  const rounds = [];
  const roundCount = Math.max(1, state.rules.roundCount);
  const activePlayersPerRound = Math.min(players.length, state.rules.teamCount * state.rules.playersPerTeam);
  const playerStats = createPlayerStats(players);
  const pairCounts = {};
  let matchCounter = 0;

  for (let roundIndex = 0; roundIndex < roundCount; roundIndex += 1) {
    const activePlayers = pickPlayersForRound(players, playerStats, activePlayersPerRound, roundIndex);
    const teams = addTeamLetters(buildBalancedTeams(activePlayers, pairCounts, roundIndex));
    updatePairCounts(teams, pairCounts);
    updatePlayerStats(playerStats, activePlayers, players, roundIndex);

      const matches = [];
      for (let teamIndex = 0; teamIndex < teams.length; teamIndex += 2) {
        const teamA = teams[teamIndex];
        const teamB = teams[teamIndex + 1];

      if (!teamB) {
        break;
      }

        matchCounter += 1;
        matches.push({
          matchNumber: matchCounter,
          court: getCourtNumber(teamIndex / 2),
          teamA,
          teamB,
        });
      }

    rounds.push({
      round: roundIndex + 1,
      teams,
      matches,
    });
  }

  return {
    type: "mixed-players",
    summary: {
      entryCount: players.length,
      totalRounds: rounds.length,
      totalMatches: matchCounter,
      activePlayersPerRound,
      benchedPlayers: Math.max(0, players.length - activePlayersPerRound),
      variationScore: countUniquePairs(pairCounts),
    },
    playerAssignments: buildPlayerAssignments(players, rounds),
    rounds,
  };
}

function createPlayerStats(players) {
  const stats = {};

  players.forEach((player, index) => {
    stats[player] = {
      appearances: 0,
      benches: 0,
      lastRoundPlayed: -1,
      seed: index,
    };
  });

  return stats;
}

function pickPlayersForRound(players, playerStats, activePlayersPerRound, roundIndex) {
  const sorted = [...players].sort((playerA, playerB) => {
    const statsA = playerStats[playerA];
    const statsB = playerStats[playerB];

    if (statsA.appearances !== statsB.appearances) {
      return statsA.appearances - statsB.appearances;
    }

    if (statsA.lastRoundPlayed !== statsB.lastRoundPlayed) {
      return statsA.lastRoundPlayed - statsB.lastRoundPlayed;
    }

    return statsA.seed - statsB.seed;
  });

  const picked = sorted.slice(0, Math.min(activePlayersPerRound, players.length));

  picked.sort((playerA, playerB) => {
    const statsA = playerStats[playerA];
    const statsB = playerStats[playerB];
    return (statsA.lastRoundPlayed - statsB.lastRoundPlayed) || (statsA.seed - statsB.seed);
  });

  return rotateList(picked, roundIndex);
}

function updatePlayerStats(playerStats, activePlayers, allPlayers, roundIndex) {
  const activeSet = new Set(activePlayers);

  allPlayers.forEach((player) => {
    if (activeSet.has(player)) {
      playerStats[player].appearances += 1;
      playerStats[player].lastRoundPlayed = roundIndex;
    } else {
      playerStats[player].benches += 1;
    }
  });
}

function buildBalancedTeams(activePlayers, pairCounts, roundIndex) {
  const effectiveTeamCount = getEffectiveTeamCount(activePlayers.length);
  const teamSlots = Array.from({ length: effectiveTeamCount }, function (_, index) {
    return {
      name: `Hold ${index + 1}`,
      members: [],
    };
  });
  const teamCapacities = distributePlayersAcrossTeams(activePlayers.length, effectiveTeamCount);

  const orderedPlayers = [...activePlayers].sort((playerA, playerB) => {
    const scoreA = getPlayerPairExposure(playerA, activePlayers, pairCounts);
    const scoreB = getPlayerPairExposure(playerB, activePlayers, pairCounts);

    if (scoreA !== scoreB) {
      return scoreB - scoreA;
    }

    return playerA.localeCompare(playerB);
  });

  orderedPlayers.forEach((player) => {
    let bestTeamIndex = 0;
    let bestScore = Number.POSITIVE_INFINITY;

    teamSlots.forEach((team, teamIndex) => {
      if (team.members.length >= teamCapacities[teamIndex]) {
        return;
      }

      const score = scoreCandidatePlacement(player, team, teamIndex, pairCounts, roundIndex);

      if (score < bestScore) {
        bestScore = score;
        bestTeamIndex = teamIndex;
      }
    });

    teamSlots[bestTeamIndex].members.push(player);
  });

  return teamSlots;
}

function getPlayerPairExposure(player, activePlayers, pairCounts) {
  return activePlayers.reduce((sum, otherPlayer) => {
    if (otherPlayer === player) {
      return sum;
    }

    return sum + getPairCount(player, otherPlayer, pairCounts);
  }, 0);
}

function scoreCandidatePlacement(player, team, teamIndex, pairCounts, roundIndex) {
  const repeatPenalty = team.members.reduce((sum, teammate) => {
    const pairCount = getPairCount(player, teammate, pairCounts);
    return sum + pairCount * 100;
  }, 0);

  const sizePenalty = team.members.length * 10;
  const lanePenalty = Math.abs(teamIndex - (roundIndex % Math.max(1, teamIndex + 1)));

  return repeatPenalty + sizePenalty + lanePenalty;
}

function getEffectiveTeamCount(playerCount) {
  return Math.max(2, Math.min(state.rules.teamCount, playerCount));
}

function distributePlayersAcrossTeams(playerCount, teamCount) {
  const baseSize = Math.floor(playerCount / teamCount);
  const teamsWithExtraPlayer = playerCount % teamCount;

  return Array.from({ length: teamCount }, function (_, index) {
    return baseSize + (index < teamsWithExtraPlayer ? 1 : 0);
  });
}

function createNamedTeams(players, teamCount) {
  const capacities = distributePlayersAcrossTeams(players.length, teamCount);
  const teams = capacities.map(function (_, index) {
    return {
      name: `Hold ${index + 1}`,
      members: [],
    };
  });
  let offset = 0;

  teams.forEach(function (team, index) {
    const capacity = capacities[index];
    team.members = players.slice(offset, offset + capacity);
    offset += capacity;
  });

  return teams;
}

function addTeamLetters(teams) {
  return teams.map(function (team, index) {
    return Object.assign({}, team, {
      letter: getTeamLetter(index),
    });
  });
}

function getTeamLetter(index) {
  return String.fromCharCode(65 + index);
}

function buildPlayerAssignments(players, rounds) {
  return players.map(function (player) {
    return {
      player,
      letters: rounds.map(function (round) {
        const matchingTeam = round.teams.find(function (team) {
          return team.members.includes(player);
        });

        return matchingTeam ? matchingTeam.letter : "-";
      }),
    };
  });
}

function updatePairCounts(teams, pairCounts) {
  teams.forEach((team) => {
    for (let firstIndex = 0; firstIndex < team.members.length; firstIndex += 1) {
      for (let secondIndex = firstIndex + 1; secondIndex < team.members.length; secondIndex += 1) {
        const key = getPairKey(team.members[firstIndex], team.members[secondIndex]);
        pairCounts[key] = (pairCounts[key] || 0) + 1;
      }
    }
  });
}

function getPairCount(playerA, playerB, pairCounts) {
  return pairCounts[getPairKey(playerA, playerB)] || 0;
}

function getPairKey(playerA, playerB) {
  return [playerA, playerB].sort().join("::");
}

function countUniquePairs(pairCounts) {
  return Object.keys(pairCounts).length;
}

function rotateList(items, offset) {
  if (!items.length) {
    return items;
  }

  const normalizedOffset = offset % items.length;
  return items.slice(normalizedOffset).concat(items.slice(0, normalizedOffset));
}

function getCourtNumber(matchNumber) {
  return (matchNumber % getUsableCourtCount()) + 1;
}

function getUsableCourtCount() {
  return Math.max(1, state.rules.courtCount || 1);
}

function formatClockTime(baseTime, minuteOffset) {
  const parts = String(baseTime || "18:00").split(":");
  const hours = Number(parts[0]) || 0;
  const minutes = Number(parts[1]) || 0;
  const totalMinutes = hours * 60 + minutes + minuteOffset;
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const nextHours = Math.floor(normalized / 60);
  const nextMinutes = normalized % 60;
  return `${String(nextHours).padStart(2, "0")}:${String(nextMinutes).padStart(2, "0")}`;
}

function render() {
  persistState();
  renderStepper();
  renderStep();
  updateButtons();
}

function renderStepper() {
  stepper.innerHTML = steps
    .map(
      (step) => `
        <button class="stepper__item ${step.id === state.currentStep ? "is-active" : ""}" type="button" data-step="${step.id}">
          <span class="step-badge">Side ${step.id + 1}</span>
          <span class="stepper__label">${step.label}</span>
          <span class="stepper__copy">${step.copy}</span>
        </button>
      `,
    )
    .join("");

  stepper.querySelectorAll("[data-step]").forEach((button) => {
    button.addEventListener("click", () => {
      tryNavigateToStep(Number(button.dataset.step));
    });
  });
}

function renderStep() {
  const entries = normalizeEntries(state.entriesText);

  if (state.currentStep === 0) {
    app.innerHTML = `
      <section>
        <div class="section-head">
          <div>
            <div class="pill">Fokus: hurtig opsaetning</div>
            <h2 class="section-title">Velkommen til den foerste webversion</h2>
            <p class="section-copy">
              Denne prototype er bygget til at give dig et konkret udgangspunkt. Du vaelger
              reglerne, udfylder navne og faar derefter en turneringsplan med runder, baner
              og hvilke hold der moeder hinanden.
            </p>
          </div>
        </div>

        <div class="cards">
          <article class="card">
            <h3>1. Vaelg regler</h3>
            <p>Alle kendte regler er taendt som standard, saa vi kan justere dem bagefter.</p>
          </article>
          <article class="card">
            <h3>2. Tilfoej navne</h3>
            <p>Du kan tilfoeje op til 50 spillere. Generatoren fordeler dem saa jaevnt som muligt.</p>
          </article>
          <article class="card">
            <h3>3. Generer planen</h3>
            <p>Ved laaste hold bevares holdene. Ved miks laves nye hold med mest mulig variation.</p>
          </article>
        </div>

        <div class="message is-success">
          Jeg har antaget, at turneringen i denne foerste version bestaar af kampe mellem to hold ad gangen.
        </div>
      </section>
    `;
    return;
  }

  if (state.currentStep === 1) {
    const isLockedMode = state.rules.assignmentMode === "locked";
    const lockedModeFields = isLockedMode
      ? `
        <div class="field">
          <label for="matchMinutes">Minutter pr. kamp</label>
          <input id="matchMinutes" name="matchMinutes" type="number" min="1" max="180" />
        </div>
        <div class="field">
          <label for="startTime">Starttidspunkt</label>
          <input id="startTime" name="startTime" type="time" />
          <div class="field__hint">Bruges til at lave en fuld tidsplan for holdturneringen.</div>
        </div>
        <div class="field">
          <label for="breakMinutes">Pausetid i minutter</label>
          <input id="breakMinutes" name="breakMinutes" type="number" min="0" max="120" />
          <div class="field__hint">Ligger mellem hver planlagte runde i hold-tilstand.</div>
        </div>
      `
      : "";
    const timingFields = isLockedMode
      ? lockedModeFields
      : "";

    app.innerHTML = `
      <section>
        <div class="section-head">
          <div>
            <div class="pill">Side 2</div>
            <h2 class="section-title">Regler og turneringsformat</h2>
            <p class="section-copy">
              Her bestemmer du rammerne. Alle regler starter som aktive, men vi holder dem
              redigerbare, saa vi let kan slaa dem fra senere.
            </p>
          </div>
        </div>

        <div class="toggle-grid">
          <article class="toggle-card">
            <div class="toggle-card__title">Holdlogik</div>
            <div class="mode-slider" role="radiogroup" aria-label="Holdlogik">
              <label class="mode-slider__option">
                <input type="radio" name="assignmentMode" value="mixed" />
                <span>Spillerblandinger</span>
              </label>
              <label class="mode-slider__option">
                <input type="radio" name="assignmentMode" value="locked" />
                <span>Hold</span>
              </label>
            </div>
            <div class="field__hint">Vaelg enten spillerblandinger eller hold. Kun en af delene kan vaere aktiv.</div>
          </article>
        </div>

        <div class="field-grid">
          <div class="field">
            <label for="teamCount">Antal hold</label>
            <input id="teamCount" name="teamCount" type="number" min="2" max="20" />
            <div class="field__hint">${isLockedMode ? "Antallet af hold i turneringen." : "Ved blandede spillere er dette antal hold pr. runde."}</div>
          </div>
          <div class="field">
            <label for="courtCount">Antal baner</label>
            <input id="courtCount" name="courtCount" type="number" min="1" max="20" />
            <div class="field__hint">Bestemmer hvor mange kampe der kan afvikles samtidig.</div>
          </div>
          ${isLockedMode
            ? ""
            : `
              <div class="field">
                <label for="playersPerTeam">Spillere pr. hold</label>
                <input id="playersPerTeam" name="playersPerTeam" type="number" min="1" max="25" />
                <div class="field__hint">Hvis spillerantallet ikke gaar op, fordeles spillerne saa jaevnt som muligt.</div>
              </div>
            `}
          <div class="field">
            <label for="roundCount">Antal runder</label>
            <input id="roundCount" name="roundCount" type="number" min="1" max="200" />
            <div class="field__hint">Hver runde opretter saa mange baner som muligt ud fra holdene.</div>
          </div>
          ${timingFields}
        </div>

        <div class="toggle-grid">
          <article class="toggle-card">
            <div class="toggle-card__title">Fordeling ved for faa spillere</div>
            <div class="field__hint">
              Eksempel: 18 spillere, 4 hold og 5 oensket pr. hold giver 2 hold med 5 og 2 hold med 4.
            </div>
          </article>
        </div>
      </section>
    `;

    syncRuleFields();
    bindRuleInputs();
    return;
  }

  if (state.currentStep === 2) {
    const isLockedMode = state.rules.assignmentMode === "locked";

    app.innerHTML = `
      <section>
        <div class="section-head">
          <div>
            <div class="pill">Side 3</div>
            <h2 class="section-title">${isLockedMode ? "Holdnavne" : "Spillernavne"}</h2>
            <p class="section-copy">
              Indsaet et navn pr. linje. I denne version tager systemet de foerste 50 navne med.
            </p>
          </div>
          <div class="name-counter" id="name-counter">${entries.length} / 50 navne</div>
        </div>

        <div class="list-layout">
          <div class="card">
            <div class="field">
              <label for="entriesText">
                ${isLockedMode ? "Holdnavne" : "Spillernavne"}
              </label>
              <textarea id="entriesText" name="entriesText" placeholder="${isLockedMode ? "Hold A\nHold B\nHold C\n..." : "Anna\nBenjamin\nClara\n..."}"></textarea>
              <div class="field__hint">
                ${
                  isLockedMode
                    ? `Du skal indtaste praecis ${state.rules.teamCount} holdnavne i hold-tilstand.`
                    : "Du kan godt have faerre spillere end det oenskede maksimum. Holdene bliver fordelt saa jaevnt som muligt."
                }
              </div>
            </div>
          </div>

          <aside class="summary-card" id="entries-preview-panel">
            <div class="list-head">
              <h3>Forhaandsvisning</h3>
            </div>
            ${renderEntriesPreview(entries)}
          </aside>
        </div>
      </section>
    `;

    const textarea = document.querySelector("#entriesText");
    textarea.value = state.entriesText;
    textarea.addEventListener("input", (event) => {
      state.entriesText = event.target.value;
      persistState();
      refreshEntriesPreview();
    });
    return;
  }

  const tournament = buildTournament();

  app.innerHTML = `
    <section>
      <div class="section-head">
        <div>
          <div class="pill">Side 4</div>
          <h2 class="section-title">Turneringsplan</h2>
          <p class="section-copy">
            Her kan du se, hvordan turneringen er sat sammen ud fra reglerne og navnene.
          </p>
        </div>
      </div>

      ${
        tournament.error
          ? `<div class="message">${tournament.error}</div>`
          : renderTournament(tournament)
      }
    </section>
  `;
}

function syncRuleFields() {
  const matchMinutes = document.querySelector("#matchMinutes");
  const teamCount = document.querySelector("#teamCount");
  const courtCount = document.querySelector("#courtCount");
  const playersPerTeam = document.querySelector("#playersPerTeam");
  const roundCount = document.querySelector("#roundCount");
  const startTime = document.querySelector("#startTime");
  const breakMinutes = document.querySelector("#breakMinutes");

  if (matchMinutes) {
    matchMinutes.value = state.rules.matchMinutes;
  }
  if (teamCount) {
    teamCount.value = state.rules.teamCount;
  }
  if (courtCount) {
    courtCount.value = state.rules.courtCount;
  }
  if (playersPerTeam) {
    playersPerTeam.value = state.rules.playersPerTeam;
  }
  if (roundCount) {
    roundCount.value = state.rules.roundCount;
  }
  if (startTime) {
    startTime.value = state.rules.startTime;
  }
  if (breakMinutes) {
    breakMinutes.value = state.rules.breakMinutes;
  }
  const selectedMode = document.querySelector(`input[name="assignmentMode"][value="${state.rules.assignmentMode}"]`);
  if (selectedMode) {
    selectedMode.checked = true;
  }
}

function renderEntriesPreview(entries) {
  if (!entries.length) {
    return `<p class="empty-state">Navnene vises her, saa snart du begynder at skrive.</p>`;
  }

  return `
    <table class="name-preview">
      <thead>
        <tr>
          <th>#</th>
          <th>Navn</th>
        </tr>
      </thead>
      <tbody>
        ${entries
          .slice(0, 12)
          .map(
            (entry, index) => `
              <tr>
                <td>${index + 1}</td>
                <td>${entry}</td>
              </tr>
            `,
          )
          .join("")}
      </tbody>
    </table>
  `;
}

function refreshEntriesPreview() {
  const entries = normalizeEntries(state.entriesText);
  const counter = document.querySelector("#name-counter");
  const panel = document.querySelector("#entries-preview-panel");

  if (counter) {
    counter.textContent = `${entries.length} / 50 navne`;
  }

  if (panel) {
    panel.innerHTML = `
      <div class="list-head">
        <h3>Forhaandsvisning</h3>
      </div>
      ${renderEntriesPreview(entries)}
    `;
  }
}

function bindRuleInputs() {
  document.querySelectorAll("[name]").forEach((field) => {
    if (field.type === "number") {
      field.addEventListener("input", handleNumericDraft);
      field.addEventListener("change", handleRuleInput);
      field.addEventListener("blur", handleRuleInput);
      return;
    }

    field.addEventListener("change", handleRuleInput);
  });
}

function handleNumericDraft(event) {
  const { name, value } = event.target;
  if (name === "breakMinutes") {
    state.rules[name] = Math.max(0, Number(value) || 0);
  } else {
    state.rules[name] = Math.max(1, Number(value) || 1);
  }
  persistState();
}

function handleRuleInput(event) {
  const { name, type, value, checked } = event.target;
  const nextValue = type === "checkbox" ? checked : value;

  if (["matchMinutes", "teamCount", "playersPerTeam", "roundCount", "courtCount"].includes(name)) {
    state.rules[name] = Math.max(1, Number(nextValue) || 1);
  } else if (name === "breakMinutes") {
    state.rules[name] = Math.max(0, Number(nextValue) || 0);
  } else if (name === "startTime") {
    state.rules[name] = nextValue || defaultState.rules.startTime;
  } else {
    state.rules[name] = nextValue;
  }

  render();
}

function renderTournament(tournament) {
  const summaryCards =
    tournament.type === "locked-teams"
      ? `
        <div class="summary-grid">
          <article class="summary-card">
            <h3>${tournament.summary.teamCount}</h3>
            <p>hold i turneringen</p>
          </article>
          <article class="summary-card">
            <h3>${tournament.summary.totalMatches}</h3>
            <p>kampe i alt</p>
          </article>
          <article class="summary-card">
            <h3>${tournament.summary.totalRounds}</h3>
            <p>runder i planen</p>
          </article>
          <article class="summary-card">
            <h3>${tournament.summary.isCompleteRoundRobin ? "Ja" : "Nej"}</h3>
            <p>alle hold naar at moede hinanden</p>
          </article>
        </div>
      `
      : `
        <div class="summary-grid">
          <article class="summary-card">
            <h3>${tournament.summary.entryCount}</h3>
            <p>spillere i puljen</p>
          </article>
          <article class="summary-card">
            <h3>${tournament.summary.totalMatches}</h3>
            <p>kampe i alt</p>
          </article>
          <article class="summary-card">
            <h3>${tournament.summary.activePlayersPerRound}</h3>
            <p>aktive spillere pr. runde</p>
          </article>
          <article class="summary-card">
            <h3>${tournament.summary.benchedPlayers}</h3>
            <p>spillere udenfor i hver runde</p>
          </article>
          <article class="summary-card">
            <h3>${tournament.summary.variationScore}</h3>
            <p>unika makkerpar skabt</p>
          </article>
        </div>
      `;

  const assignmentOverview =
    tournament.type === "mixed-players"
      ? `
        <div class="round-block">
          <h3>Spilleroversigt</h3>
          <table class="schedule-table">
            <thead>
              <tr>
                <th>Spiller</th>
                ${Array.from({ length: tournament.summary.totalRounds }, function (_, index) {
                  return `<th>Runde ${index + 1}</th>`;
                }).join("")}
              </tr>
            </thead>
            <tbody>
              ${tournament.playerAssignments
                .map(function (assignment) {
                  return `
                    <tr>
                      <td>${assignment.player}</td>
                      ${assignment.letters.map(function (letter) {
                        return `<td>${letter}</td>`;
                      }).join("")}
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      `
      : tournament.type === "locked-teams"
        ? `
          <div class="round-block">
            <h3>Turneringsplan</h3>
            <table class="schedule-table">
              <thead>
                <tr>
                  <th>Runde</th>
                  <th>Tid</th>
                  <th>Bane</th>
                  <th>Opgoer</th>
                </tr>
              </thead>
              <tbody>
                ${tournament.rounds
                  .map(function (round) {
                    return round.matches
                      .map(function (match) {
                        return `
                          <tr>
                            <td>${round.round}</td>
                            <td>${round.startTime || "-"}${round.endTime ? `-${round.endTime}` : ""}</td>
                            <td>Bane ${match.court}</td>
                            <td>${match.teamA} mod ${match.teamB}</td>
                          </tr>
                        `;
                      })
                      .join("");
                  })
                  .join("")}
              </tbody>
            </table>
          </div>
        `
      : "";

  const rounds = tournament.rounds
    .map((round) => {
      const teamOverview =
        tournament.type === "mixed-players"
          ? ""
          : round.round === 1 && tournament.teams
            ? `
              <div class="schedule-grid">
                ${tournament.teams
                  .map(
                    (team) => `
                      <article class="schedule-card">
                        <h3>${team.name}</h3>
                        <div class="team-list__meta">Med i turneringen</div>
                      </article>
                    `,
                  )
                  .join("")}
              </div>
            `
          : "";

      return `
        <div class="round-block">
          <h3>Runde ${round.round}${round.startTime ? ` · ${round.startTime}-${round.endTime}` : ""}</h3>
          ${teamOverview}
          <div class="matches">
            ${round.matches
              .map((match) =>
                tournament.type === "locked-teams"
                  ? `
                    <article class="match-card">
                      <strong>Kamp ${match.matchNumber}</strong> · Bane ${match.court}${round.startTime ? ` · ${round.startTime}` : ""}<br />
                      ${match.teamA} moeder ${match.teamB}
                    </article>
                  `
                  : `
                    <article class="match-card">
                      <strong>Kamp ${match.matchNumber}</strong> · Bane ${match.court}<br />
                      Bane ${match.court} har hold ${match.teamA.letter} og hold ${match.teamB.letter}
                      <div class="team-list__meta">Hold ${match.teamA.letter}: ${match.teamA.members.join(", ")}</div>
                      <div class="team-list__meta">Hold ${match.teamB.letter}: ${match.teamB.members.join(", ")}</div>
                    </article>
                  `,
              )
              .join("")}
          </div>
        </div>
      `;
    })
    .join("");

  const footerNote =
    tournament.type === "locked-teams"
      ? `
        <p class="footer-note">
          Planen bruger faste hold og round-robin som standard. Hvis antallet af valgte runder er lavere end
          det fulde round-robin-format, afkortes planen, og saa naar ikke alle hold at moede hinanden.
        </p>
      `
      : `
        <p class="footer-note">
          I blandet-spiller-tilstand bygges nye hold i hver runde med fokus paa mest mulig variation.
          Den samme spiller kan ikke placeres paa to hold i samme runde, og generatoren forsoeger at
          undgaa gentagne makkerpar saa laenge som muligt.
        </p>
      `;

  return `${summaryCards}${assignmentOverview}${rounds}${footerNote}`;
}

function updateButtons() {
  prevButton.disabled = state.currentStep === 0;
  prevButton.style.visibility = state.currentStep === 0 ? "hidden" : "visible";
  nextButton.textContent = state.currentStep === steps.length - 1 ? "Opdater planen" : "Videre";
}

prevButton.addEventListener("click", () => {
  state.currentStep = Math.max(0, state.currentStep - 1);
  render();
});

nextButton.addEventListener("click", () => {
  tryNavigateToStep(Math.min(steps.length - 1, state.currentStep + 1));
});

render();
