// Career persistence: coins, sorties flown, best grades per mission kind,
// unlocked boats and the pilot's logbook, kept in localStorage.

const SAVE_KEY = 'ballastline-career-v1';

export function freshCareer() {
  return {
    coins: 240, sortiesFlown: 0, sortiesWon: 0, totalSalvage: 0,
    bestGrades: {}, unlockedBoats: ['tern', 'gannet'], chosenBoat: 'gannet',
    chosenRefits: [], logbook: [], nextSortieIndex: 0,
  };
}

export function loadCareer() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return freshCareer();
    return { ...freshCareer(), ...JSON.parse(raw) };
  } catch { return freshCareer(); }
}

export function saveCareer(career) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(career)); } catch { /* private mode */ }
}

const GRADE_RANK = { S: 5, A: 4, B: 3, C: 2, CRASH: 1 };
export function recordSortieResult(career, mission, landing, salvageCoins, secondsFlown) {
  career.sortiesFlown += 1;
  const won = landing.grade !== 'CRASH';
  if (won) career.sortiesWon += 1;
  const earned = won ? mission.rewardCoins + salvageCoins : Math.round(salvageCoins * 0.3);
  career.coins += earned;
  career.totalSalvage += salvageCoins;
  const prev = career.bestGrades[mission.kind.id];
  if (!prev || GRADE_RANK[landing.grade] > GRADE_RANK[prev]) career.bestGrades[mission.kind.id] = landing.grade;
  career.logbook.unshift({
    title: mission.title, grade: landing.grade, score: landing.score,
    earned, seconds: Math.round(secondsFlown),
  });
  career.logbook = career.logbook.slice(0, 24);
  career.nextSortieIndex += 1;
  saveCareer(career);
  return { earned, won };
}

export function boatUnlockCost(boat) {
  return { tern: 0, gannet: 0, petrel: 300, albatross: 520, skua: 420, cormorant: 680 }[boat.id] ?? 400;
}
