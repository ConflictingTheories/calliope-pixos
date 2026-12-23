# WARDEN: The Gilded Cage

A cinematic action-adventure Spritz demo interpreting the Warden short story.

> **Logline.** In a desert metropolis where the Wall is the only horizon, a
> nineteen-year-old slum survivor stumbles into the resistance that has been
> waiting for him his whole life.

This demo is an **interpretation**, not a claim on canon. The story is
unfinished ("To be continued"), so the demo adapts what exists, marks what it
invents, and stops where the prose stops: at the Wall.

---

## 1. Reading Warden

Warden is a city-as-character story. The prose gives us a metropolis that is
simultaneously a home and a prison, a Governor who has traded empathy for
malice, and a resistance composed of people who each carry one piece of the
city's answer. The emotional engine is not "rebel vs. tyrant" in the abstract;
it is **trust as the only currency the slums cannot tax**. Every character is
introduced through what they are willing to risk for someone else.

The demo keeps three things sacred:

1. **The city is the antagonist as much as Bracton is.** The Wall, the
   quadrants, the inequality between north and south all do the Governor's
   work for him.
2. **Violence is a cost, not a spectacle.** Monroe walks past a family being
   beaten because a fight would get them all killed. Reed wants "action", and
   the story keeps asking what action costs.
3. **The ending is withheld.** The Wall opens. We do not claim to know what
   Reed finds. We end on "To be continued", exactly where the prose does.

---

## 2. The World

### Warden

A walled city-state in the middle of a desert extending a thousand miles in
every direction. Nothing but desert surrounds it; only Warden offers life, and
that life comes with conditions. The residents are citizens and prisoners at
once. There is no tourism because there is nowhere to return to.

### The Wall

Hundreds of feet high, whispered to be half a mile thick, built long before
recorded memory. All work on it is confidential; no official statistics are
published. It surrounds the whole city. Adjacent areas are industrial or
barren: warehousing, city installations, and military establishments that are
not publicly acknowledged. The Wall is both prison and horizon, and the demo
treats it as a character: humming stone, a machine with seams.

### The Quadrants

| Area                       | Character                                                                                     | Demo use                                    |
| -------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------- |
| **North Quadrant**         | Gated, tiered security, reserved for elites. Preferential food, funds, entertainment.         | Referenced only; Reed has never been there. |
| **South Quadrant**         | Free living space for most residents; supplies the rest of the city with food from its farms. | Flavor; the slums' farms.                   |
| **West Quadrant**          | Slums, dilapidated projects, half-finished works.                                             | **Slum Market** zone.                       |
| **East Quadrant**          | Industrial warehousing and factories, wall-adjacent installations.                            | **East Wall** zone + Wall assault.          |
| **Central Palace Grounds** | Government operations and the Governor's residence. The tallest building in Warden.           | **Palace Spire** prologue zone.             |

### The Palace

The tallest and most auspicious building in the city, dozens of stories above
the next highest. It is a panopticon made of marble: visible from everywhere,
watching everything. After **Last Call** each evening, the Governor is to be
left alone, and only the Chief of Staff can interrupt. What he does after Last
Call is rumor. The prologue shows him doing it: ordering the healing of his
city through infiltration and fire.

### The Seasons

Warden's calendar is a character in its own right, and the demo's palettes
follow it:

| Season          | Feel                          | Palette / production note                                                |
| --------------- | ----------------------------- | ------------------------------------------------------------------------ |
| **Hearth**      | Hot, dry, arid (summer)       | Bleached bone, amber dust, harsh rim light, drought.                     |
| **Eastermarch** | Cool, slightly humid (autumn) | The demo opens here: grey-gold light, gathering cloud, the last calm.    |
| **Thornhall**   | Rainy (winter)                | Wet cobble, blue fog, soaked banners, the storm that breaks at the Wall. |
| **Fastening**   | New growth, pleasant (spring) | Withheld: the season the resistance is fighting toward.                  |

The story begins on the third-last Sunday of Eastermarch; Thornhall's rains
are needed after a dry Hearth. People caught every drop in rain barrels for
their gardens and their showers.

---

## 3. Power in Warden

- **The Governor's Court.** Kor Bracton rules from the Palace. He rose out of a
  military council that seized the city after the old republic fell to famine,
  factionalism and feudalism. He outlived every rival, by means nobody dares
  name. Power corrupted him; empathy "long since died". His cruelty is
  theatrical: banishment offered to women, children, the infirm, then rarely
  granted.
- **The City Guard.** Trained to fear failure. They harass families after
  shifts and enforce curfew. Individual guards are bullies; the institution is
  terror.
- **The Guilds.** Market guilds that began as protection against the Governor
  became a second kind of cronyism. The average citizen has two problems, not
  one.
- **The Resistance (23rd Regiment).** A network, not an army. Captain Monroe
  leads it. Its doctrine is the long game: infrastructure, trust, showing the
  citizens hope, not winning open battles. It is currently bleeding: two
  battalions lost in a month, recruits too green, supplies thin.
- **The Slums.** An economy of reputation. You are dependable or you are a
  rat. A dependable person is one action away from being a rat. Trust is hard
  to come by and not for sale.
- **The North Elites.** Enriched in exchange for industrial and political
  support. They are the reason the North's harvest is reserved and the rest of
  the city eats from the South.

---

## 4. The Cast

Every named character from the story appears in the demo as a sprite, a
character sheet (`characters/`), and a role in the cutscenes.

### Heroes

**Reed Halsheath** · protagonist · _Slumrunner_
Nineteen. Born in the slums; father gone before memory, mother dead of
sickness when he was twelve. His mother never lied to him about the danger,
and her voice remains his pillar of strength. He is strong, quick and tired of
surviving. He wants action, and joining the resistance is his chance at
purpose. He gives Monroe a false name, "Reed Illus", the reflex of a boy
raised where your real name is a liability.
_Portrayal:_ starts hopeful and sharp, hardens across the Wall assault. The
demo's "true heart" skill is literally his mother's remembered words.

**Rae Temor** · party member · _Informant_
Recruited barely before Reed. Beautiful, dangerous, trained in the same
weapons but deployed for intelligence and charisma in risky parts of town. She
is the person who can read a room like a map. The demo lets Reed either tell
her the truth or keep guard, which sets the `rae_trust` flag.
_Portrayal:_ warmth used deliberately; never a damsel. She teases Reed because
she is already measuring him.

**Tom Billings** · party member · _Engineer_
Veteran of the 23rd. Single-handedly salvaged the mission that re-opened a
water main for the slums during Hearth, saving many lives. Practical,
generous, tired.
_Portrayal:_ the resistance's competence. If the Wall is a machine, Tom is the
one who says it has seams.

**Sarah Jasper** · party member · _Spy-Catcher_
Veteran recruiter with a gift for reading people. Nicknamed "Spy-Catcher";
she is demure about it and coldly reminds anyone praising her that such names
belong in the shadows. She is currently the person most likely to notice if
Reed is lying.
_Portrayal:_ quiet authority. In the hideout she watches more than she speaks.

**Captain Conrad Monroe** · ally · _Captain of the 23rd_
The resistance's leader. Composed, exhausted, morally serious. He puts the
mission above his emotions, but he is not heartless: he visibly hates walking
past a family being beaten. He recruits Reed because the 23rd needs everyone
it can trust, and because Reed's nerve is worth a gamble.
_Portrayal:_ the father figure the story has not given Reed. The demo's
action-mode narration is his doctrine: the future will not be this way.

### Villains

**Governor Kor Bracton** · boss · _Tyrant_
The tyrant of Warden. Sadistic, short-tempered, remorseless. He surrounds
himself with the most obedient, who tend also to be the most cruel. He desires
Celenia, though she has never given him any reason to think it mutual, and he
respects her more than anyone else.
_Portrayal:_ velvet voice, sudden violence. He never raises his voice at
Celenia; he gets quieter.

**Celenia Veneer** · boss · _Chief of Staff_
Elegant, cold, exact. Faint red lips that have probably never smiled. Strict
enough to make a dominatrix blush. She can walk the worst alleys of Warden
without fear, and the fools who try their luck end up in pieces, with certain
appendages conspicuously absent. She is the one person allowed to disturb the
Governor after Last Call. Her loyalty is professional, and her own agenda is
unknowable.
_Portrayal:_ the demo's prologue belongs to her. She dominates the balcony
while appearing to serve.

### Supplementary

**Nassit** · shopkeeper · _Merchant_
The stallkeeper in Chapter 2 who sells cutlery, and the informant in Chapter 4
who hands Monroe the satchel of Wall documents. He dislikes questions because
he dislikes answering them. Loyal to the cause, and to his own survival.
_Portrayal:_ dry, wary, kind in small ways. He holds Reed's deposit and then
his fate.

**The Guards** · antagonists
Faceless enforcers. In the prologue they are court furniture; in the market
they beat a father while his children watch; at the Wall they are obstacles
with halberds.

**The Slum Folk and the Cat** · the city's life
Ambient NPCs and the wandering alley cat exist to make the market feel lived
in: the story insists the city teems with life from the lowest insect to the
highest authority.

---

## 5. The Feel

- **Palette.** Palace: marble white, brazier amber, night blue. Slums: dust
  ochre, wet slate, lantern orange. Hideout: warm lamp against cold stone.
  Wall: iron blue, searchlight white, blood red telegraphs.
- **Light.** Warden is a city of contrasts: the Governor's golden glow above,
  the slums' flickering warmth below, the cold moonlight that is indifferent
  to both.
- **Weather as narrative.** Eastermarch's last calm in the market; the first
  drops of Thornhall at the meeting; a full storm at the Wall.
- **Sound.** Low strings and a single bell for the Palace; a lonely melodic
  line for the slums; a martial pulse for Monroe; deep percussion for the Wall.
- **Camera language.** The prologue is static and symmetrical: power on
  display. Reed's chapters follow him closely, hand-held intimacy. The Wall
  pulls back, dwarfing the figures.

---

## 6. Scenes

The demo adapts the story into a playable sequence. Each entry names its
cutscene (`cutscenes/*.pxc`) and its zone.

| #   | Scene                                                                                                                                                                                     | Source   | Zone                 | Cutscene                 |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------------------- | ------------------------ |
| 0   | **The Governor's Balcony.** After Last Call, Bracton finds Celenia already waiting. The resistance is growing. She proposes subterfuge. He orders the city "healed".                      | Prologue | `palace_spire`       | `prologue_last_call.pxc` |
| 1   | **Morning in the Slums.** Reed's mother, the rules of the slums, the single-pronged fork, the pull of the resistance.                                                                     | Ch. 1    | `slum_market`        | `ch1_slum_morning.pxc`   |
| 2   | **Thirty Credits.** The cutlery negotiation with Nassit; the deposit; the odd feeling about the stall.                                                                                    | Ch. 2    | `slum_market`        | `ch2_market_deal.pxc`    |
| 3   | **The Long Game.** Monroe crosses the market, witnesses guards beating a family, chooses the mission over a doomed rescue; Thornhall's first rain.                                        | Ch. 3    | `slum_market`        | `ch3_rain_warning.pxc`   |
| 4   | **The Storeroom.** Monroe receives the Wall documents; Reed overhears; Monroe catches him. Also delivers Warden's history: republic → famine → faction war → military council → Governor. | Ch. 4    | `slum_market`        | `ch4_storeroom.pxc`      |
| 5   | **Trust Is Livelihood.** Reed is interrogated and held; days of service; Monroe offers him a way in.                                                                                      | Ch. 5–6  | `resistance_hideout` | `ch5_interrogation.pxc`  |
| 6   | **The Oath and the Wall.** Training, Rae, Tom, Sarah, the mission offer, his mother's poem.                                                                                               | Ch. 6    | `resistance_hideout` | `ch6_oath.pxc`           |
| 7   | **Over the Wall.** The assault, the Gate Sentinel, the breach, and the withheld other side.                                                                                               | Ch. 6–7  | `east_wall`          | `ch7_wall_climb.pxc`     |

### Invented connective material

Because the story is unfinished, the demo invents: the playable Wall assault
(Tom and Sarah accompany Reed per the briefing); the Gate Sentinel as a boss;
Nassit's satchel being the objective's MacGuffin; and the exact staging of the
breach. Everything else is drawn from the prose, including almost every line
of dialogue in the prologue and the poem in Chapter 6.

---

## 7. The Demo

### Zones

- **`palace_spire`** - the Governor's balcony (`cinema` mode): a marble terrace
  with reflecting pools, a central dais, colonnades and a balustrade over the
  drop to the city. The prologue plays automatically, then the demo hands
  control to the slums.
- **`slum_market`** - the West Slum Market and back alley (`explore` mode): an
  open bazaar ringed by tenements, with a rain-fed drainage channel and a
  single bridge leading to the storerooms behind Nassit's stall. Talk to
  Nassit, then walk into the storeroom.
- **`resistance_hideout`** - the 23rd's hideout (`explore` mode): interrogation
  room, marble planning hall, training floor, bunks and armory. The
  interrogation plays on entry; talk to Monroe to begin the Wall mission.
- **`east_wall`** - the industrial margin beneath the Wall (`action` mode):
  a towering six-tile Wall with a recessed gate, flooded low ground,
  warehouses and searchlights. Fight the guards and the Gate Sentinel, then
  reach the breach rune.

### Modes

- **`cinema`** - staged prologue with director controls. Replay the prologue
  with Space.
- **`explore`** - 8-way movement, NPC prompts, field guide (M), ambient NPC
  wandering/patrols, facing and chatter, and the story director.
- **`action`** - melee strikes, dodge with i-frames, telegraphed enemy windups,
  a Gate Sentinel reveal, HP/respawn, and the breach objective.

### Craft notes

- **Scaling.** Prop scales are chosen from measured OBJ bounds, not guessed:
  columns at 2.6-2.8 (about 3 world units tall), cottages at 0.85-0.9 (about
  3 tiles wide), lantern towers at 0.55, the fountain at 0.9, characters at
  1.15-1.2 x 1.55-1.6.
- **Placement.** Sprites are checked onto walkable tiles; large props are kept
  on walls or the perimeter so the play lines stay open; storefronts sit on
  the border walls as a skyline.
- **Behaviours.** Market folk wander their home radius, face the player when
  near, and exchange whispered chatter; a guard patrols the north gate; the
  alley cat roams; Tom tinkers, Sarah paces, Rae holds her corner.
- **Cinematics.** Every chapter cutscene is shot-listed: establishing rails,
  reverse-shot dialogue, push-ins for revelations, hard cuts for violence,
  and VFX/shake/hitstop accents, with transitions between location beats.

### Trophies

`warden_deal` · `warden_meeting` · `warden_trust` · `warden_gate` ·
`warden_wall`

### Flags

`prologue_seen`, `ch1_seen`, `market_deal_done`, `storeroom_seen`,
`captured`, `interrogation_seen`, `resistance_joined`, `ch6_seen`,
`rae_trust`, `wall_sentinel_down`, `wall_breached`.

---

## 8. Technical Notes

- Art is reused from the showcase demos: the `emberfall` tileset and diorama
  models (Clockwork Elegy), humanoid sheets (Moonlit Conservatory, Clockwork
  Elegy, Skyward Citadel, Elemental Trials), and paired audio stems. Each
  character's sheet lives in `sprites/<id>.json` and points at
  `textures/sprites/<id>.png` and `textures/portraits/<id>.png`.
- `tools/gen_sprites.mjs` and `tools/gen_maps.mjs` regenerate the sprite
  descriptors and the `cells.json` / `heights.json` map sidecars from their
  ASCII sources. They are excluded from the built archive.
- `tools/qa.mjs` validates every manifest, map, sprite, character and tileset
  against the specs schemas, then cross-checks placements, animation names,
  audio, portraits and VFX references. Run it after any content edit.
- Every cutscene parses with `parsePxcScript`; every map is grid-checked by
  the generator.

### Build & validate

```sh
# from the repo root
npm run build:demos

# validate the cartridge
node packages/specs/bin/spritz.cjs inspect demos/warden/warden.pxz
```

### How to play

1. Enter the city from the Start Menu; watch the prologue.
2. In the market, talk to the cutlery seller.
3. Walk into the wet alley behind the stalls.
4. In the hideout, survive the interrogation, then speak to Captain Monroe.
5. At the Wall, defeat the guards and the Gate Sentinel, then breach the rune.

---

## 9. Where the Story Continues

The prose ends at "To be continued". The demo ends there too, with the Wall
open and the desert beyond it unseen. The next chapter would have to answer:
what is the Wall keeping in, what is it keeping out, and what did Reed's
mother's words actually prepare him for?

---

## License

Story and characters: © the author. Demo code and adaptation:
CC-BY-NC-SA-4.0 (see repository LICENSE). Reused showcase art retains its
original CC0 / CC-BY-NC-SA licensing.
