import { makeRng, type Rng } from './rng';

/** The ship captain's lines. Each morning recap picks one, preferring lines not yet seen. */
export type DialogueTopic =
  | 'tutorial'
  | 'green'
  | 'green-streak'
  | 'amber'
  | 'red'
  | 'warning1'
  | 'warning2'
  | 'vampires-arrive'
  | 'vampires-gone'
  | 'losses'
  | 'fall'
  | 'quest'
  | 'build'
  | 'lore'
  | 'idle';

export const DIALOGUE: Record<DialogueTopic, string[]> = {
  tutorial: [
    "Welcome ashore. Sleep well and these folk will thrive. Sleep poorly and... well. Best you sleep well.",
    "Every minute you train, Monday to Saturday, puts a gold coin in the town chest. Sunday is for rest.",
    "Seventy-five gold raises a new building. Dwellings make room for fifty more souls.",
    "Each week I'll post a quest on the board. Finish it by Saturday night and you'll be paid on Sunday.",
    "Keep an eye on the forest edge. When it turns grim, something is watching us.",
  ],
  green: [
    "A restful night. The bakers were up early and singing.",
    "Green moon last night. Two more settlers came up the road this morning.",
    "You slept like a captain in calm seas. The town feels it.",
    "Quiet night, full bellies, no shadows. That's how I like it.",
    "Good sleep makes good neighbours. Nobody even argued at the well today.",
  ],
  'green-streak': [
    "Three good nights running. The fiends hate a well-rested town.",
    "The torches burn steadier when you keep this up. The dark is losing patience.",
    "Another green night. Whatever lurks in the trees is backing off.",
  ],
  amber: [
    "A restless night. The villagers are yawning at their work.",
    "Amber moon. Not ruinous, but not what I'd call rest either.",
    "Half a night's sleep makes for half a town's courage.",
    "The lamplighters said the night felt long. Try for an earlier bunk.",
  ],
  red: [
    "A poor night. The dogs were howling at nothing until dawn.",
    "Red moon. Folk are locking their shutters before sundown now.",
    "You look like I did after a three-week storm. The town feels the same.",
    "A bad night invites bad company. Mind your sleep, friend.",
  ],
  warning1: [
    "Strange tracks by the forest edge this morning. Probably nothing. Probably.",
    "The woodcutter swears he saw red eyes between the pines. I told him to sleep it off. Maybe we all should.",
  ],
  warning2: [
    "Two bad nights now. The forest has gone silent. No birds, no wind. I don't like it.",
    "A sheep went missing and the fence wasn't broken. Something is testing us.",
  ],
  'vampires-arrive': [
    "They're here. Vampires, out of the old forest. Sleep well tonight or we'll lose more than sheep.",
    "I've seen this before, in the ruins up north. Pale things that feed on a tired town. Rest is our only wall.",
  ],
  'vampires-gone': [
    "Not a fang in sight this morning. Well rested, well defended.",
    "The last of them fled at dawn. Let's keep it that way.",
  ],
  losses: [
    "We buried villagers this morning. The vampires grow bold when the town is tired.",
    "Empty beds in the dwellings again. Rest, friend. It's the only cure.",
    "Another bad night, another loss. The watch can't hold them off alone.",
  ],
  fall: [
    "The town is gone. But ships keep coming, and the ruins still stand. We build again.",
    "New settlers, same shore. They'll restore what the old town left behind, if you let them rest.",
  ],
  quest: [
    "The quest board is fresh. Pick your challenge and I'll hold you to it.",
    "Halfway through the week. A captain checks the charts before the storm, not after.",
    "Finish the quest and the treasury will thank you.",
  ],
  build: [
    "The carpenters are itching for work. You've gold enough for a new building.",
    "A sturdy town is a safe town. Spend that gold wisely.",
  ],
  lore: [
    "Before us there was another town here. The ruins in the forest are theirs. They stopped sleeping, the stories say.",
    "The old ones built a library. Its shelves held a warning: the dark only takes the weary.",
    "My grandmother called them the Long Night. Vampires that only come where folk are worn thin.",
    "The temple bell was cast from the old town's last coins. It still rings true.",
  ],
  idle: [
    "No word from your sleep watch last night. Nothing happened, for good or ill.",
    "A quiet morning on the dock. The gulls send their regards.",
  ],
};

export function pickLine(topic: DialogueTopic, seed: string, seen: string[], rng: Rng = makeRng(seed)): string {
  const lines = DIALOGUE[topic];
  const fresh = lines.filter((l) => !seen.includes(l));
  const pool = fresh.length ? fresh : lines;
  return pool[Math.floor(rng() * pool.length)];
}

export function lineCount(): number {
  return Object.values(DIALOGUE).reduce((n, l) => n + l.length, 0);
}
