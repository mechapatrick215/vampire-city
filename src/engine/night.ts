import { chance, makeRng } from './rng';
import { colorFor, RULES, BUILDING_INFO } from './rules';
import { activeDwellings, activeSpecials, cloneTown, fallTown, hasActive, populationCap } from './town';
import { addVillagers, syncRoster, takeVillagers } from './roster';
import type { Color, LostVillager, RecapEvent, Town } from './types';
import type { DialogueTopic } from './dialogue';

export interface NightResult {
  town: Town;
  color: Color;
  events: RecapEvent[];
  topic: DialogueTopic;
  fell: boolean;
  /** Milestones this night reached, for codex unlocks. */
  milestones: string[];
  /** The named villagers the vampires took (only when the town has a roster). */
  taken: LostVillager[];
}

/**
 * Resolve one night of sleep. Pure: same town + same performance + same date always gives the same result.
 *
 * Order: colour -> temple -> hidden-vampire warnings or vampire arrival -> losses -> green growth and
 * vampire removal -> fall check -> disuse.
 * Losses use the vampires present before tonight's arrivals, so new vampires start biting the next bad night.
 */
export function resolveNight(before: Town, performance: number, seedKey: string): NightResult {
  const rng = makeRng(`night:${seedKey}`);
  const t = cloneTown(before);
  const events: RecapEvent[] = [];
  const milestones: string[] = [];
  const color = colorFor(performance);
  let topic: DialogueTopic = color;
  const pct = Math.round(performance);
  // The morning this night ends: the seed key is the date, plus a counter for test nights.
  const date = seedKey.slice(0, 10);
  let taken: LostVillager[] = [];

  events.push({
    text: `Sleep performance ${pct}%: a ${color} night.`,
    rule: 'sleep-color',
    tone: color === 'green' ? 'good' : color === 'amber' ? 'warn' : 'bad',
  });

  // Temple: a red night may count as amber for vampire effects.
  let vampColor: Color = color;
  if (color === 'red' && hasActive(t, 'temple') && chance(rng, RULES.templeChance)) {
    vampColor = 'amber';
    events.push({ text: 'The Temple bell rang all night. The red night counts as amber for vampires.', rule: 'temple', tone: 'good' });
  }

  const vampiresAtDusk = t.vampires;

  // Red nights: warnings while hidden, then arrivals.
  if (vampColor === 'red') {
    if (!t.vampiresRevealed) {
      t.redWarnings += 1;
      if (t.redWarnings >= RULES.warningsBeforeVampires) {
        t.vampiresRevealed = true;
        t.vampires = 1;
        events.push({ text: 'Vampires have come out of the forest. 1 vampire now haunts the town.', rule: 'vampire-arrival', tone: 'bad' });
        topic = 'vampires-arrive';
        milestones.push('vampires-arrive');
      } else {
        events.push({
          text: t.redWarnings === 1 ? 'Something stirred at the forest edge. (Warning 1 of 2)' : 'Livestock vanished in the night. (Warning 2 of 2)',
          rule: 'warnings',
          tone: 'warn',
        });
        topic = t.redWarnings === 1 ? 'warning1' : 'warning2';
      }
    } else {
      t.vampires += 1;
      events.push({ text: '+1 vampire crept into town.', rule: 'vampire-arrival', tone: 'bad' });
    }
  }

  // Losses on amber or red nights: 1 villager per vampire.
  if (color !== 'green' && vampiresAtDusk > 0) {
    let losses = vampiresAtDusk;
    if (hasActive(t, 'watchtower') && chance(rng, RULES.watchtowerChance)) {
      losses = Math.floor(losses / 2);
      events.push({ text: 'The Watchtower spotted them early and halved the losses.', rule: 'watchtower', tone: 'good' });
    }
    if (losses > 0) {
      losses = Math.min(losses, t.population);
      // Who was taken is decided by its own dice, so naming them doesn't change the rest of the night.
      if (t.roster) taken = takeVillagers(t, losses, date, makeRng(`taken:${seedKey}`));
      t.population -= losses;
      events.push({ text: `Vampires took ${losses} villager${losses === 1 ? '' : 's'}.`, rule: 'vampire-losses', tone: 'bad' });
      if (topic === 'amber' || topic === 'red') topic = 'losses';
    }
  }

  // Green nights: growth and driving vampires out.
  if (color === 'green') {
    t.greenStreak += 1;
    const cap = populationCap(t);
    const grow = Math.max(0, Math.min(RULES.greenGrowth, cap - t.population));
    if (grow > 0) {
      t.population += grow;
      if (t.roster) addVillagers(t, grow, date);
      events.push({ text: `+${grow} villagers arrived.`, rule: 'growth', tone: 'good' });
    } else {
      events.push({ text: `The town is full (${cap}). Build a dwelling to grow.`, rule: 'cap', tone: 'info' });
    }
    if (t.vampires > 0) {
      const bonus = hasActive(t, 'apothecary') ? RULES.apothecaryBonus : 0;
      let removed = 0;
      if (t.greenStreak === 1) {
        if (chance(rng, 0.5 + bonus)) removed = 1;
      } else if (t.greenStreak === 2) {
        removed = 1;
      } else {
        removed = 1 + (chance(rng, 0.5 + bonus) ? 1 : 0);
      }
      removed = Math.min(removed, t.vampires);
      t.vampires -= removed;
      if (removed > 0) {
        events.push({ text: `Green streak ${t.greenStreak}: ${removed} vampire${removed === 1 ? '' : 's'} driven out.`, rule: 'vampire-removal', tone: 'good' });
        if (t.vampires === 0) topic = 'vampires-gone';
      } else {
        events.push({ text: `Green streak ${t.greenStreak}: the vampires held on this time.`, rule: 'vampire-removal', tone: 'info' });
      }
    }
    if (t.greenStreak >= 3 && topic === 'green') topic = 'green-streak';
    if (t.greenStreak >= 3) milestones.push('green-streak-3');
    if (t.greenStreak >= 7) milestones.push('green-streak-7');
  } else {
    t.greenStreak = 0;
  }

  t.lastColor = color;

  // The fall.
  if (t.population <= 0) {
    const fallen = fallTown(t);
    if (fallen.roster) syncRoster(fallen, date);
    events.push({ text: 'The town has fallen. New settlers arrive and start again among the ruins.', rule: 'fall', tone: 'bad' });
    milestones.push('fall');
    return { town: { ...fallen, lastColor: color }, color, events, topic: 'fall', fell: true, milestones, taken };
  }

  // Disuse: 15 villagers per active (non-dwelling) building.
  const specials = activeSpecials(t);
  if (specials.length > 0 && t.population / specials.length < RULES.disuseRatio && chance(rng, RULES.disuseChance)) {
    const victim = specials[Math.floor(rng() * specials.length)];
    t.buildings.find((b) => b.id === victim.id)!.status = 'disused';
    events.push({ text: `Too few hands to keep the ${BUILDING_INFO[victim.kind].name} running. It fell into disuse.`, rule: 'disuse', tone: 'warn' });
  }

  // Dwelling disuse: only if everyone still fits without it.
  const dwellings = activeDwellings(t);
  if (dwellings.length > 1 && t.population < RULES.perDwellingCap * (dwellings.length - 1) && chance(rng, RULES.disuseChance)) {
    const victim = dwellings[Math.floor(rng() * dwellings.length)];
    t.buildings.find((b) => b.id === victim.id)!.status = 'disused';
    events.push({ text: 'An empty dwelling fell into disuse.', rule: 'dwelling-disuse', tone: 'warn' });
  }

  if (t.population >= 200) milestones.push('pop-200');
  return { town: t, color, events, topic, fell: false, milestones, taken };
}
