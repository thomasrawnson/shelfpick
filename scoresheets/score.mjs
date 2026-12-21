// Scoring engine for scoresheet templates. Pure functions, no I/O.
// Semantics are documented in SCHEMA.md.

const isBlank = (item) => item === null || item === undefined;

function rawValue(category, value) {
  if (value === undefined || value === null) return category.scope === 'per_round' ? [] : 0;
  return value;
}

function rawItem(category, item) {
  if (isBlank(item)) return 0;
  if (category.type === 'boolean') return item ? 1 : 0;
  return item;
}

/** Sum of the raw inputs for one category (ticks count 1/0, blanks 0, per-round lists are summed). */
export function rawTotal(category, value) {
  const v = rawValue(category, value);
  return Array.isArray(v) ? v.reduce((a, item) => a + rawItem(category, item), 0) : rawItem(category, v);
}

const ticked = (scores, id, round) => id !== undefined && Array.isArray(scores[id]) && scores[id][round] === true;

/** Points one per-round category scores in each round, after zeroed_by and multiplied_by. */
export function roundCategoryPoints(category, scores) {
  const items = rawValue(category, scores[category.id]);
  return items.map((item, round) => {
    if (ticked(scores, category.zeroed_by, round)) return 0;
    const points = rawItem(category, item) * category.points_per;
    return ticked(scores, category.multiplied_by, round) ? points * category.factor : points;
  });
}

export function categoryPoints(category, value, scores = {}) {
  if (category.scope === 'per_round') {
    return roundCategoryPoints(category, { ...scores, [category.id]: value }).reduce((a, b) => a + b, 0);
  }
  return rawTotal(category, value) * category.points_per;
}

export function cardsDealt(template, playerCount) {
  const dealt = template.contract.cards_dealt;
  return dealt[String(playerCount)] ?? dealt.default;
}

/** Bid-and-take points per round; a round with a blank bid or take scores 0. */
export function contractPoints(template, scores, playerCount) {
  const contract = template.contract;
  if (!contract) return null;
  const dealt = cardsDealt(template, playerCount);
  const at = (id, round) => (Array.isArray(scores[id]) ? scores[id][round] : undefined);
  return dealt.map((cards, round) => {
    const bid = at(contract.bid, round);
    const taken = at(contract.taken, round);
    if (isBlank(bid) || isBlank(taken)) return 0;
    const bonus = contract.bonus === undefined ? 0 : rawItem({ type: 'count' }, at(contract.bonus, round));
    if (bid === 0) return taken === 0 ? contract.zero_per_card * cards + bonus : -contract.zero_per_card * cards;
    return taken === bid ? contract.hit_per_trick * bid + bonus : contract.miss_per_trick * Math.abs(bid - taken);
  });
}

function roundLength(template, scores) {
  if (template.rounds !== null) return template.rounds;
  const lengths = template.categories
    .filter((c) => c.scope === 'per_round')
    .map((c) => (Array.isArray(scores[c.id]) ? scores[c.id].length : 0));
  return Math.max(0, ...lengths);
}

/**
 * The visible working for one player: the starting amount, each once-category's
 * points, and per round each per-round category's points, the contract points
 * and the round's total.
 */
export function working(template, scores, playerCount) {
  const contract = contractPoints(template, scores, playerCount);
  const perRound = template.categories.filter((c) => c.scope === 'per_round');
  const points = new Map(perRound.map((c) => [c.id, roundCategoryPoints(c, scores)]));
  const rounds = Array.from({ length: roundLength(template, scores) }, (_, round) => {
    const categories = Object.fromEntries(perRound.map((c) => [c.id, points.get(c.id)[round] ?? 0]));
    const contractRound = contract ? contract[round] ?? 0 : null;
    const total = Object.values(categories).reduce((a, b) => a + b, 0) + (contractRound ?? 0);
    return { categories, contract: contractRound, total };
  });
  const once = Object.fromEntries(template.categories
    .filter((c) => c.scope === 'once')
    .map((c) => [c.id, categoryPoints(c, scores[c.id], scores)]));
  return { start: template.starting_score ?? 0, once, rounds };
}

export function playerTotal(template, scores, playerCount) {
  const w = working(template, scores, playerCount);
  return w.start
    + Object.values(w.once).reduce((a, b) => a + b, 0)
    + w.rounds.reduce((a, r) => a + r.total, 0);
}

/** Returns a list of input problems for one player's scores (empty when valid). */
export function checkInputs(template, scores, playerCount) {
  const problems = [];
  const byId = new Map(template.categories.map((c) => [c.id, c]));
  for (const id of Object.keys(scores)) {
    if (!byId.has(id)) problems.push(`unknown category ${id}`);
  }
  for (const c of template.categories) {
    const v = scores[c.id];
    if (v === undefined || v === null) continue;
    const list = c.scope === 'per_round' ? v : [v];
    if (c.scope === 'per_round') {
      if (!Array.isArray(v)) { problems.push(`${c.id}: per_round needs an array`); continue; }
      if (template.rounds !== null && v.length !== template.rounds) problems.push(`${c.id}: needs ${template.rounds} rounds`);
    } else if (Array.isArray(v)) {
      problems.push(`${c.id}: once-scope needs a single value`); continue;
    }
    for (const item of list) {
      if (isBlank(item)) continue;
      if (c.type === 'boolean') {
        if (typeof item !== 'boolean') problems.push(`${c.id}: must be true or false`);
      } else if (typeof item !== 'number') {
        problems.push(`${c.id}: must be a number`);
      } else if (c.type === 'count' && (!Number.isInteger(item) || item < 0)) {
        problems.push(`${c.id}: count must be a whole number, 0 or more`);
      } else if (c.type === 'number' && item < 0 && !c.allow_negative) {
        problems.push(`${c.id}: negative values are not allowed`);
      }
    }
  }
  if (problems.length) return problems;
  if (template.contract && playerCount !== undefined) {
    const dealt = cardsDealt(template, playerCount);
    for (const id of [template.contract.bid, template.contract.taken]) {
      const list = Array.isArray(scores[id]) ? scores[id] : [];
      list.forEach((item, round) => {
        if (!isBlank(item) && item > dealt[round]) problems.push(`${id}: round ${round + 1} deals only ${dealt[round]} cards`);
      });
    }
  }
  if (template.floor !== undefined) {
    let balance = template.starting_score ?? 0;
    working(template, scores, playerCount).rounds.forEach((r, round) => {
      balance += r.total;
      if (balance < template.floor) problems.push(`round ${round + 1}: the total can't go below ${template.floor}`);
    });
  }
  return problems;
}

export function resultBand(template, total) {
  if (!template.result_bands) return null;
  const bands = [...template.result_bands].sort((a, b) => b.min_total - a.min_total);
  return bands.find((b) => total >= b.min_total)?.label ?? null;
}

const STOPS = new Set(['shared', 'play_on']);

/**
 * Winner names, and whether a tied lead plays on (no winner yet).
 * Cooperative games and a target not yet reached have no winner.
 */
export function outcome(template, players) {
  if (template.win_condition === 'cooperative') return { winners: [], tiedLead: false };
  const count = players.length;
  const rows = players.map((p) => ({ name: p.name, scores: p.scores, total: playerTotal(template, p.scores, count) }));
  let pool = rows;
  if (template.win_condition === 'target') {
    pool = rows.filter((r) => r.total >= template.target_score);
    if (pool.length === 0) return { winners: [], tiedLead: false };
  }
  const best = (list, key, dir) => {
    const target = dir === 'lower' ? Math.min(...list.map(key)) : Math.max(...list.map(key));
    return list.filter((r) => key(r) === target);
  };
  pool = best(pool, (r) => r.total, template.win_condition === 'lowest' ? 'lower' : 'higher');
  const byId = new Map(template.categories.map((c) => [c.id, c]));
  for (const id of template.tie_breakers) {
    if (pool.length === 1 || STOPS.has(id)) break;
    const c = byId.get(id);
    pool = best(pool, (r) => rawTotal(c, r.scores[id]), c.tie_break_direction ?? 'higher');
  }
  if (pool.length > 1 && template.tie_breakers.includes('play_on')) return { winners: [], tiedLead: true };
  return { winners: pool.map((r) => r.name), tiedLead: false };
}

/** Winner names for a competitive game; [] for cooperative games, a target not yet reached or a tied lead that plays on. */
export function winners(template, players) {
  return outcome(template, players).winners;
}
