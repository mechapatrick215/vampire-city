import { device } from './device';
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
    get lines() {
      return [
        'Barracks! Finally, somewhere to sweat that isn’t the fish market. Good work.',
        'A town with trained fighters is a town that pays its debts: every weekly quest reward now comes with a fifth more gold on top.',
        `I will be watching your ${device().name} ${device().strainName}, too. Push three hard workouts in a week and there is coin in it. My quests will turn up on the board from time to time.`,
      ];
    },
  },
  herbalist: {
    heading: 'The Apothecary is open',
    get lines() {
      return [
        'Well now, an apothecary! The whole town smells of sage and hope already. Thank you.',
        'My tinctures help a rested town drive the vampires off sooner: every green night now has a better chance of sending one back to the woods.',
        `And I will be watching how you wake. Show me green mornings on your ${device().name} ${device().recoveryName}, enough of them in a week, and you will be paid. Look for my notes on the quest board now and then.`,
      ];
    },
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
    heading: 'Otho finds the old mine',
    lines: [
      'Salaam again, friend! Every building standing, every lamp lit. I told you this town was worth the journey.',
      'The hills have given up more than loose stones. Long ago the people of the ruins dug azurite from a mine, now lost under the trees, and at last I know where its mouth lies.',
      'Build it back and I will have hard work for you: two tasks from your townsfolk at once, every week. Finish both and the stone is yours. Look in the build menu: the Mine is waiting.',
    ],
  },
  witch: {
    heading: 'A knock at the door at dusk',
    lines: [
      'It sounds like you have a vampire problem. We witches can help, for a price.',
      'But be aware that not all people coming to the village will be as enthusiastic, because some are uncomfortable with abilities that some consider to be unnatural.',
      'Raise a coven for us at the edge of town and we will hunt your vampires for you. Look for the Witch’s Coven in the build menu.',
    ],
  },
};

/** Otho's first visit: the town has reached 120 villagers and he has heard about the azurite in the hills. */
export const PROSPECT_INTRO = {
  heading: 'Rumours of azurite',
  lines: [
    'I am Otho, dealer in precious metals. I’ve heard rumors that the most precious and rare commodity known, azurite, is rumored to lie beneath the hills in the wilderness outside the town.',
    'Build a Prospector’s Outpost and send prospectors into the hills. Most days they will come back with nothing but sore feet, but now and then they will find a stone. Look for the outpost in the build menu.',
  ],
};

/** The same news, when Otho already knows the town (older saves where the Mine came first). */
export const PROSPECT_INTRO_AGAIN = {
  heading: 'Rumours of azurite',
  lines: [
    'Otho again, friend. The mine is not the only place the blue stone hides: I’ve heard rumors that azurite lies beneath the hills in the wilderness outside the town, too.',
    'Build a Prospector’s Outpost and send prospectors into the hills. Most days they will come back with nothing but sore feet, but now and then they will find a stone. Look for the outpost in the build menu.',
  ],
};
