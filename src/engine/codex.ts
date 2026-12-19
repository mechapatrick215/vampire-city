import { device, recoveryValue, sleepValue } from './device';
import type { GiverId, RuleKey } from './types';

/** Short rule explanations shown when you tap a number in the morning recap. */
export const RULE_TEXT: Record<RuleKey, { title: string; body: string }> = {
  'sleep-color': {
    title: 'Night colour',
    get body() {
      const d = device();
      return `Each night is coloured by your ${d.name} ${d.sleepName}: green at ${sleepValue(d.sleepGreen)} and up, amber from ${sleepValue(d.sleepAmber)} to under ${sleepValue(d.sleepGreen)}, red under ${sleepValue(d.sleepAmber)}. Naps are ignored.`;
    },
  },
  growth: { title: 'Growth', body: 'Every green night brings 2 new villagers, up to the population cap.' },
  cap: {
    title: 'Population cap',
    body: 'Each active dwelling houses 50 villagers. Build dwellings (100 gold) to grow past the cap. You can own one dwelling more than your villagers need: 120 villagers need 3, so you can have 4.',
  },
  warnings: {
    title: 'Warnings',
    body: 'Vampires start hidden. The first two red nights bring ominous warnings. The third red night makes them appear.',
  },
  'vampire-arrival': { title: 'Vampire arrivals', body: 'Once vampires have appeared, every red night adds 1 more.' },
  'vampire-losses': {
    title: 'Vampire losses',
    body: 'Every amber or red night costs 1 villager per vampire that was in town at dusk. Green nights cost nothing.',
  },
  'vampire-removal': {
    title: 'Driving vampires out',
    body: 'Green nights in a row push vampires out. 1st green: 50% chance to remove 1. 2nd: remove 1. 3rd and beyond: remove 1, plus a 50% chance of a second. The Apothecary adds 25 points to each chance.',
  },
  gold: {
    title: 'Gold',
    get body() {
      return `Every 2 minutes of a ${device().name} workout earn 1 gold (rounded down for each workout), any day of the week, credited when the workout syncs.`;
    },
  },
  sunday: { title: 'Sunday', body: 'The quest week runs Sunday to Saturday. Sunday workouts earn gold and count toward the week that starts that day.' },
  disuse: {
    title: 'Disuse (15:1 rule)',
    body: 'After each night, if there are fewer than 15 villagers per active building (not counting dwellings), there is a 50% chance one building falls into disuse. You can also shutter a special building, the Coven or the Prospector’s Outpost yourself from the Town map. A disused building does nothing: no effect, no quests, no trade for its villagers, and it doesn’t count toward the 30 villagers needed per special building. Reopen it for 40 gold, as long as the town has the villagers for one more special building in use (the Coven and the Outpost need no room).',
  },
  'dwelling-disuse': {
    title: 'Dwelling disuse',
    body: 'If everyone would still fit without one dwelling, there is a 50% chance one falls into disuse after a night. The last dwelling never does. Restore for 40 gold.',
  },
  fall: {
    title: 'The fall',
    body: 'When the population reaches 0 the town falls. New settlers start again with 100 villagers and no gold or azurite, and every extra building stays behind as a ruin you can restore for 40 gold. The Mine, the Witch’s Coven and the Prospector’s Outpost are the exceptions: they stay standing and in use.',
  },
  watchtower: { title: 'Watchtower', body: '25% chance to halve vampire losses on an amber or red night.' },
  temple: { title: 'Temple', body: '50% chance a red night counts as amber for vampire effects (no warning, no new vampire). Villagers can still be lost.' },
  apothecary: { title: 'Apothecary', body: '+25 percentage points to each green-night removal chance (50% becomes 75%). The herbalist offers green-morning quests.' },
  recovery: {
    title: 'Green mornings',
    get body() {
      const d = device();
      return d.kind === 'garmin'
        ? `The Apothecary quest counts mornings, Sunday to Saturday, when your Garmin Body Battery is ${recoveryValue(d.greenRecovery)} or more when you wake. It is read from Garmin automatically; there is nothing to answer.`
        : 'The Apothecary quest counts mornings, Sunday to Saturday, when your WHOOP recovery is 67% or more (green in WHOOP). It is read from WHOOP automatically; there is nothing to answer.';
    },
  },
  mine: {
    title: 'The Mine',
    body: 'The morning after all five special buildings are in use at once, Otho finds the old mine and it appears in the build menu (250 gold). Once built, it never falls into disuse and survives a fall. Each week one of the three offers is a mine quest: two building quests at once, at the mine level (1 to 3). Finish both parts for azurite equal to the level. Half done pays nothing, and mine quests pay no gold.',
  },
  azurite: {
    title: 'Azurite',
    body: 'Rare blue stone. Mine quests pay 1, 2 or 3, and the Prospector’s Outpost has a 10% chance each day of bringing back 1. The witches of the Coven take 1 azurite as their fee, and hunt better for it (75% instead of 50%). Once the town has had azurite, Captain Hargrave will sell it on the mainland: choose how many, 200 gold each, paid when the ship comes back 7 days later. The ship makes one voyage at a time, so it can’t fetch settlers while it’s away. A fall loses the azurite in store, but gold from a sale still arrives.',
  },
  coven: {
    title: 'The Witch’s Coven',
    body: 'The first time the town drops below 80 villagers, a witch comes to town and the Coven (150 gold) appears in the build menu. Once built it never falls into disuse on its own, survives a fall, and does not count toward the 30 villagers needed per special building. Settlers are wary of witches: while the Coven is open, recruiting costs 200 gold instead of 100. Shutter it from the Town map and the witches leave, can’t be hired, and recruiting is back to 100 gold.',
  },
  witches: {
    title: 'Hiring witches',
    body: 'With the Coven built and vampires in town, hire the witches for 100 gold or 1 azurite. They come back two mornings later. Paid in gold they have a 50% chance to destroy a vampire; paid in azurite, 75%. One hunt in ten that succeeds is a critical that destroys 2 or 3. Only one hunt at a time.',
  },
  outpost: {
    title: 'The Prospector’s Outpost',
    body: 'The first time the town reaches 120 villagers, Otho brings news of azurite in the hills and the Prospector’s Outpost (100 gold) appears in the build menu. Once built, each day has a 10% chance that the prospectors bring back 1 azurite, counted when you next open the app. It never falls into disuse on its own, survives a fall, and does not count toward the 30 villagers needed per special building. Shuttered, the prospectors stop going out.',
  },
  records: {
    title: 'Village records',
    body: 'The most villagers the town has ever had, the fewest, and the most vampires at once. Records last through a fall. The fewest does not count the fall itself, since new settlers land at once.',
  },
  trainingyard: { title: 'Barracks', body: '+20% gold on weekly quest rewards. The Captain of the Guard offers hard-training quests.' },
  quests: {
    title: 'Weekly quests',
    body: 'One quest runs each week, paid out on Sunday. Reach 50% for a third of the reward, 100% for all of it. Swap freely until Wednesday. Captain Hargrave posts the default quests (workout minutes, long sessions, workout days: 20, 30, 40 gold and up). Each special building in use adds its own quests (25, 40, 55 gold): weight loss from the Watchtower while your BMI is 25 or more, reading from the Library, green mornings from the Apothecary, the holy books from the Temple, and hard training from the Barracks. With two or more, you get three offers; once the Mine is built, one of them is always a mine quest. The week runs Sunday to Saturday. For reading and holy-book quests the app asks each morning whether you did it the day before; a day you don\'t answer counts as no.',
  },
  recruit: {
    title: 'Recruiting settlers',
    body: 'Once Mayor Voss has taken office, the build menu offers a recruiting voyage: 100 gold for 10 settlers (200 gold once the Witch’s Coven stands, since settlers are wary of witches). Captain Hargrave sails the next day and comes back 7 days after you pay. Only one voyage at a time (the ship can’t recruit while it’s away selling azurite), and only if the dwellings have room for 10 more when you pay. If the town is fuller when the ship returns, the settlers who don\'t fit stay aboard. While the ship is away, the mayor gives the morning report and posts the captain\'s quests.',
  },
  morale: {
    title: 'Morale',
    body: 'Morale is set by the moons of the last 7 nights: 4 or more green makes it high, 4 or more amber medium, 4 or more red low. With no colour at 4, it stays as it was. On a night with low morale there is a 25% chance that 1 to 5 villagers give up and leave town. They are not dead, so the Town Hall does not record them. On a morning with high morale there is a 25% chance that 1 to 5 newcomers arrive, if the dwellings have room.',
  },
  'no-record': {
    title: 'No sleep record',
    get body() {
      return `A night ${device().name} did not record is a non-event. Nothing happens, and streaks are neither broken nor extended.`;
    },
  },
};

export interface CodexPage {
  id: string;
  title: string;
  kind: 'mechanics' | 'lore' | 'townsfolk';
  /** Townsfolk pages: whose portrait heads the page. */
  giver?: GiverId;
  /** How it unlocks, shown while locked. */
  hint: string;
  body: string[];
}

export const CODEX: CodexPage[] = [
  {
    id: 'arrival',
    title: 'The Landing',
    kind: 'lore',
    hint: 'Open the game.',
    body: [
      'The settlers came ashore at the old dock with a hundred souls, three houses and a hall. The captain chose this cove because the land was good and the price was cheap.',
      'The price was cheap for a reason. The forest behind the town hides the ruins of a settlement that came before.',
    ],
  },
  {
    id: 'mech-nights',
    title: 'How nights work',
    kind: 'mechanics',
    hint: 'Build the Library.',
    body: [
      'Each main sleep (naps don’t count) resolves one night, in this order: the night colour and morale, the Temple roll, warnings or new vampires, losses, villagers leaving on low morale, then growth and vampire removal, newcomers on high morale, then the fall check, then disuse.',
      'Losses use the vampires who were in town at dusk, so a new vampire starts biting on the next bad night, not the one it arrived.',
      'Every roll is seeded by the date, so replaying a night always gives the same result.',
    ],
  },
  {
    id: 'mech-buildings',
    title: 'The builders’ ledger',
    kind: 'mechanics',
    hint: 'Build the Library.',
    body: [
      'The Library costs 50 gold, the Watchtower 75, each dwelling 100, the Barracks and the Apothecary 125 each, and the Temple 150. Restoring a disused building or a ruin costs 40.',
      'Each kind of special building can only stand once. A town of fewer than 15 villagers per special building cannot keep them all running.',
      'Disused buildings keep their place but lose their effect. Ruins survive a fall.',
    ],
  },
  {
    id: 'mech-quests',
    title: 'The quest board',
    kind: 'mechanics',
    hint: 'Build the Library.',
    body: [
      'Finishing a quest unlocks a harder version that pays more: default quests pay 20, 30, 40 gold and up, building quests 25, 40 and 55.',
      'If you have not picked by Monday, the cheapest offer starts on its own (Sunday still counts). Rerolling the offers costs 10 gold, once a week.',
      'Abandoning is allowed, but you must wait until the next day to pick again.',
    ],
  },
  {
    id: 'lore-vampires',
    title: 'The Long Night',
    kind: 'lore',
    hint: 'Meet the vampires.',
    body: [
      'They do not storm walls. They wait for a town to grow tired, then walk in through the gaps that tired people leave.',
      'The old settlers called them the Long Night. Their ledgers stop mid-sentence.',
    ],
  },
  {
    id: 'lore-streak',
    title: 'Three Quiet Nights',
    kind: 'lore',
    hint: 'Sleep green three nights in a row.',
    body: ['A rested town hums. The fiends cannot abide the sound of it, the way a fever cannot abide cold water.'],
  },
  {
    id: 'lore-week',
    title: 'Seven Green Moons',
    kind: 'lore',
    hint: 'Sleep green seven nights in a row.',
    body: ['The captain hung a lantern on the dock for every good night that week. Sailors far out to sea took it for a lighthouse.'],
  },
  {
    id: 'lore-ruins',
    title: 'Those Who Came Before',
    kind: 'lore',
    hint: 'Survive a fall, or build the Library.',
    body: [
      'The ruins in the forest were a town much like this one. Their library still stands, half-roofed, and its last shelf holds a single warning carved into the wood:',
      '“The dark only takes the weary.”',
    ],
  },
  {
    id: 'lore-fall',
    title: 'Ashes and Timber',
    kind: 'lore',
    hint: 'Let the town fall.',
    body: ['A fallen town is not an empty one. Its timbers remember where the walls stood, and new hands can raise them again.'],
  },
  {
    id: 'lore-city',
    title: 'From Village to City',
    kind: 'lore',
    hint: 'Reach 200 villagers.',
    body: ['Two hundred souls. The captain stopped calling it a settlement and started calling it a city.'],
  },
  {
    id: 'lore-azurite',
    title: 'The Blue Stone',
    kind: 'lore',
    hint: 'Find your first azurite.',
    body: [
      'Azurite is the rarest stone on this coast, a blue so deep it looks wet even when dry. The people of the ruins dug it from the hills and traded it for grain, iron and, the old ledgers hint, protection.',
      'Otho will tell you it is worth more than gold, and the witches agree: they take it as a fee and hunt better for it. Mine quests pay it, the prospectors sometimes find it, and a fall loses every stone.',
    ],
  },
  {
    id: 'lore-quest',
    title: 'The Captain’s Purse',
    kind: 'lore',
    hint: 'Complete a weekly quest.',
    body: ['The captain pays every promise in full. It is the only way he knows to keep a crew.'],
  },
  // ---------- Townsfolk: one page per questgiver. A fragment of lore, then what their quests do for you in real life. ----------
  {
    id: 'folk-watch',
    title: 'Captain Parnassus',
    kind: 'townsfolk',
    giver: 'watch',
    hint: 'Build the Watchtower.',
    body: [
      'Parnassus kept the lighthouse on a rock three days north, until the night its keepers fell asleep at their posts and did not wake. He swam ashore with nothing but his spyglass and a habit of counting the hours. He still climbs the tower stairs twice a night, and says a heavy man is a slow man on a ladder.',
      'His quests ask you to bring your weight down, a little each week. Carrying less weight eases the load on your knees and back, tends to lower blood pressure and blood sugar, and often means deeper, quieter sleep, with less snoring and fewer broken nights. Slow, steady losses are the ones that last.',
    ],
  },
  {
    id: 'folk-scholar',
    title: 'Master Edric Quill',
    kind: 'townsfolk',
    giver: 'scholar',
    hint: 'Build the Library.',
    body: [
      'Quill arrived with two trunks: one of clothes and one of books, and only one of them made it up the beach dry. He has never said which. He is copying the ruined library’s warnings into fresh ledgers, one careful page a night, so the town will never have to learn them twice.',
      'His quests ask for a few pages before bed. Reading on paper is a calm way to step away from screens and their light, which helps the body get ready for sleep. A regular wind-down habit makes it easier to fall asleep, eases the day’s stress, and keeps the mind curious and sharp.',
    ],
  },
  {
    id: 'folk-herbalist',
    title: 'Wren Thistlewood',
    kind: 'townsfolk',
    giver: 'herbalist',
    hint: 'Build the Apothecary.',
    get body() {
      return [
        'Wren grew up in the ruined town’s old herb garden, the only thing there that never stopped growing. She can tell how a person slept by the colour of their cheeks, and she is rarely wrong. Her sage bundles hang over every door in town, and she swears the vampires can smell a rested house.',
        device().kind === 'garmin'
            ? `Her quests ask for green mornings: a Garmin Body Battery of ${recoveryValue(device().greenRecovery)} or more when you wake. Body Battery reads your heart rate variability, stress and sleep, so a green morning means your body has bounced back and is ready for hard training. Earning them steadily comes from good sleep, enough water, less late alcohol and real rest days, and it shows up as better mood, focus and resistance to illness.`
            : 'Her quests ask for green mornings: a WHOOP recovery of 67% or more. Recovery reads your heart rate variability and resting heart rate, so a green morning means your body has bounced back and is ready for strain. Earning them steadily comes from good sleep, enough water, less late alcohol and real rest days, and it shows up as better mood, focus and resistance to illness.',
      ];
    },
  },
  {
    id: 'folk-priest',
    title: 'Father Anselm',
    kind: 'townsfolk',
    giver: 'priest',
    hint: 'Build the Temple.',
    body: [
      'Anselm found the old temple bell half-buried in the riverbank, cast from the last coins of the town that came before. He rang it once to test it and every dog in the valley went quiet. He keeps the night vigil when the moon turns red and does not complain about it, though everyone can see he is tired.',
      'His quests ask for time with the holy books. A quiet daily practice of reading and reflection gives the day a calm anchor, helps put worries in proportion and builds a sense of meaning. Studies of regular reflection and prayer link them to lower stress and better sleep, and to the comfort of belonging to something larger.',
    ],
  },
  {
    id: 'folk-guard',
    title: 'Captain Bram Ostrander',
    kind: 'townsfolk',
    giver: 'guard',
    hint: 'Build the Barracks.',
    get body() {
      return [
        'Ostrander served under three kings and outlived all of them, which he puts down to running up hills. He trains the town guard at dawn, in all weather, and runs every drill alongside them. Ask about the scar across his jaw and he will say it was a fish. Nobody believes him.',
        `His quests ask for hard workouts, high ${device().name} ${device().strainName}. Pushing your heart hard a few times a week is one of the best ways to raise your cardio fitness, which is among the strongest signs of a long and healthy life. It builds strength and stamina, sharpens mood and helps you sleep deeply. Pair it with rest days so your body can rebuild.`,
      ];
    },
  },
  {
    id: 'folk-mayor',
    title: 'Mayor Mara Voss',
    kind: 'townsfolk',
    giver: 'mayor',
    hint: 'Complete two weekly quests.',
    body: [
      'Mara Voss kept the ship’s accounts on the crossing and was the only passenger who never got seasick. When the town grew too large for the captain to run from the dock, the settlers chose her without a vote. She knows every family by name, and how much they owe the town chest.',
      'Her quests are the everyday ones: workout minutes, long sessions and days of exercise. Regular movement, around 150 minutes a week, protects the heart, steadies weight and blood sugar, lifts mood and deepens sleep. She is also the one who brings in new settlers, a reminder that people around you matter: friendship and a sense of community are strongly linked to health and long life.',
    ],
  },
  {
    id: 'folk-witch',
    title: 'Mother Agnes Rook',
    kind: 'townsfolk',
    giver: 'witch',
    hint: 'Build the Witch’s Coven.',
    body: [
      'Agnes Rook came out of the forest the week the town was at its lowest, with three younger women behind her and a crow on her shoulder. She knows the vampires’ habits better than anyone should, and will not say how she learned them. The settlers cross the road when she passes, then knock on her door after dark.',
      'Her witches hunt for a fee: 100 gold for an even chance, or 1 azurite for three chances in four. They come back two mornings later, and one good hunt in ten finds a whole nest. But new settlers are wary of a town with a coven, and recruiting costs twice as much while it stands.',
    ],
  },
  {
    id: 'folk-otho',
    title: 'Otho the Miner',
    kind: 'townsfolk',
    giver: 'otho',
    hint: 'Build the Prospector’s Outpost or the Mine.',
    body: [
      'Otho deals in precious metals, and has followed rumours of azurite across three deserts and two seas. His stone eye came from the first mine he ever worked, and he says it sees blue in the dark. He hums while he digs, and the tunnels seem to hum back.',
      'His quests join two habits in one week. Doing two good things side by side, such as reading after a hard workout, teaches habits to lean on each other, so each one becomes easier to keep. Small routines kept up for months add up: better sleep, steadier energy and a body and mind that carry you further.',
    ],
  },
];
