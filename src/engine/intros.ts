import type { GiverId } from './types';

/**
 * What each questgiver says the morning after their building is first built (and Otho when the town is complete).
 * Each one congratulates the player, says what the building means for the town and what it does,
 * names the quest it unlocks, and promises that kind of quest from time to time.
 */
export const INTROS: Partial<Record<GiverId, { heading: string; lines: string[] }>> = {
  scholar: {
    heading: 'The Library opens its doors',
    lines: [
      'A library! Do you know how long it has been since this coast had a place to keep its memory? Well done, truly.',
      'A town that remembers is a town that learns. My shelves will hold what we discover about the nights, the vampires and the people who lived here before us. Every new page opens in your codex.',
      'And I have a habit to recommend: a few pages before bed. Read on enough nights in a week and I will pay you for it. Look for my notes on the quest board from time to time.',
    ],
  },
  watch: {
    heading: 'The Watchtower stands',
    lines: [
      'Now that is a proper tower. Well built. From up there my watchmen can see the forest edge long before anything leaves it.',
      'On a bad night, there is a one in four chance we spot them early and the town loses only half the villagers it would have.',
      'A watchman must be light on his feet, and so must you. When the scales allow, I will post quests to lose a little weight over the week. Check the board now and then.',
    ],
  },
  guard: {
    heading: 'The Barracks are raised',
    lines: [
      'Barracks! Finally, somewhere to sweat that isn’t the fish market. Good work.',
      'A town with trained fighters is a town that pays its debts: every weekly quest reward now comes with a fifth more gold on top.',
      'I will be watching your WHOOP strain, too. Push three hard workouts in a week and there is coin in it. My quests will turn up on the board from time to time.',
    ],
  },
  herbalist: {
    heading: 'The Apothecary is open',
    lines: [
      'Well now, an apothecary! The whole town smells of sage and hope already. Thank you.',
      'My tinctures help a rested town drive the vampires off sooner: every green night now has a better chance of sending one back to the woods.',
      'And I will be watching how you wake. Show me green mornings on your WHOOP recovery, enough of them in a week, and you will be paid. Look for my notes on the quest board now and then.',
    ],
  },
  priest: {
    heading: 'The Temple is consecrated',
    lines: [
      'Blessings on you. A temple gives a town something to gather around besides its fears.',
      'When the night turns red, the bell will ring until dawn, and half the time it is enough: the vampires treat the night as merely amber.',
      'I would ask one thing in return: time with the holy books. Study on enough days in a week and the Temple will reward you. I will post such quests from time to time.',
    ],
  },
  mayor: {
    heading: 'Mayor Voss takes office',
    lines: [
      'Good morning! The settlers have asked me to look after the town’s affairs, so the captain can get back to his ship. I am honoured, and I mean to keep this place growing.',
      'From now on, Captain Hargrave and I take turns posting the town’s quests on the board.',
      'And there is something new: we can now recruit more settlers. Open the build menu and pay 100 gold, and the captain will sail to the mainland and bring back 10 new villagers. The voyage takes a week. While he is away, I will give the morning report.',
    ],
  },
  otho: {
    heading: 'A stranger with a stone eye',
    lines: [
      'Salaam, friend! What a town you have raised at the edge of these dark woods. Every building standing, every lamp lit. I had to see it for myself.',
      'I am Otho, a miner by trade. I came because of a rumour: these woods hide azurite, the blue stone, like this eye of mine. Long ago the people of the ruins dug it from a mine, now lost under the trees.',
      'Find that mine and build it back, and I will have hard work for you: two tasks from your townsfolk at once, every week. Finish both and the stone is yours. Look in the build menu: the Mine is waiting.',
    ],
  },
};
