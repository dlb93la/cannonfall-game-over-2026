# Cannonfall — Game Design Document

**Board the ship. Break its shield. Stop the shot.**

Cannonfall is a compact, third-person action-platformer built around one boss encounter. An alien warship hangs over a city built around a canal. The defenders launch Operation Cannonfall, board through a hole cut by a friendly drone and find the ship’s command AI guarding the weapons deck. The player has three minutes of combat to stop the cannon. The Sentinel’s own targeting beam is the tool that opens its armor.

| | |
| --- | --- |
| **Creator** | Leined |
| **Event** | Game Over 2026 · The Final Boss Fight |
| **Platform** | Decentraland Explorer · SDK7 7.27.0 |
| **Players** | One defender solo or a party of two to four |
| **World** | [leined.dcl.eth](https://decentraland.org/jump/?realm=leined.dcl.eth) |
| **Design snapshot** | 30 November 2026 World release |

[Player promise](#player-promise) · [Core loop](#core-loop) · [The encounter](#the-encounter) · [Combat rules](#combat-rules) · [Co-op and progression](#co-op-and-progression) · [Presentation](#presentation) · [Platform implementation](#platform-implementation) · [Judges’ route](#judges-route)

## Player promise

**The decisive move is positioning.** A tracking beam is dangerous while you are out in the open. Put a fallen pane between you and the Sentinel and the same beam hits its emitter. The boss recoils, the core turns green, and you can move from defense to offense within the same attack.

**Pressure should be readable.** A press marks the space it will crush. A missile marks its landing. A sweep travels at jump height across the deck. The longer the encounter runs, the more these cues compete for attention. Each still points to a concrete action.

**The city gives the timer a reason.** The opening shows the people and streets under the cannon. During the fight, the countdown and the lamps on the receiver show the gun building power. Victory and defeat return to the same city and show different consequences.

Cannonfall is designed for a short visit from a Decentraland player or a quick session with friends. Easy gives players more time to see the tells. Normal introduces the full sequence. Hard rewards reading two hazards together and keeping a route through a floor that changes every run.

## Core loop

```mermaid
flowchart LR
    A["Read the arena"] --> B["Reach the sheltered side of fallen glass"]
    B --> C["Rebound the tracking beam"]
    C --> D["Fire at the exposed core"]
    D --> E{"Core health left?"}
    E -->|Yes| F["Read the next pattern and replace lost cover"]
    F --> A
    E -->|No| G["Disable the cannon and escape"]
    A -->|Timer expires or crew falls| H["Cannon fires"]
```

1. **Enter.** Choose a difficulty, start solo or match with friends. Easy, Normal and Hard show a six-panel comic and illustrated controls before the opening cinematic.
2. **Learn by fighting.** Phase one lets the player practice movement and damage with an exposed core. The boss is active and the first press already demands an escape.
3. **Earn damage time.** When the shield goes up, the tracking beam and falling glass define the next route. The first rebound slows the arena so the player can see glass, return beam and recoil in one sequence.
4. **Spend the opening.** Shots and barrages can land repeatedly in an exposure window. Reaching a phase boundary re-arms the shield. Late pressure makes waiting in one place a poor strategy.
5. **Resolve.** Bring the core to zero before the cannon timer ends or the last defender falls. The result leads to a retry, difficulty change or the main menu.

| From cinematic start | Opening | Combat | Ending before results |
| --- | ---: | ---: | ---: |
| Easy or Normal victory | 28 s | Up to 180 s | 29 s |
| Hard victory | 28 s | Up to 180 s | 39 s, including the 10 s celebration |
| Defeat | 28 s | Up to 180 s | 31 s |

The longest authored path above is **4 min 7 s** before briefing, matchmaking and loading, using the full combat allowance. The first rebound time effect is subsecond overhead at real-time scale. Players control the time spent reading the briefing. Skips and direct retries shorten repeat sessions. These are timeline values, with measured runs documented separately. [Cinematic markers](../src/cinematic-timing.json) · [Release validation](../docs/RELEASE-QA.md)

## The encounter

### Vector Sentinel

A heavy, four-clawed machine with ivory armor, a triangular emitter and a wide shield outline. The large claws make the silhouette readable from the high follow camera. The smaller rear claws and angling core follow the boss’s motion. The body banks and clears obstructions. The triangular center draws the eye to a single place for tracking, shield state, vulnerability and finale escalation.

The Sentinel controls the warship’s weapon relay. Its lunge against the bulkhead knocks laminated glass onto the weapons deck. The player shelters behind a real obstacle. The original pane cracks when it returns a beam, and presses clear old cover. The open core changes to green and gives the group a shared attack window.

| Phase | Boss behavior and arena change | Player decision |
| --- | --- | --- |
| **1 · Boarding Detected** | Open core, active flight and early press warnings. | Learn charge timing and make room to land. |
| **2 · Shield Protocol** | Shield, wall strike, falling panes and tracking beam. | Decide which pane you can reach before the beam catches up. |
| **3 · Sweep Grid** | Floor sweeps and the first deck losses layer onto the rebound cycle. | Jump the sweep without giving up your route to cover. |
| **4 · Deck Failure** | More deck sections fall. Guards arrive and mark a close-range pulse. | Clear guards or use a sweep against them, then keep a path to fresh glass. |
| **5 · Last Stand** | Red shield and eye, more direct pursuit, marked missiles and late floor collapse. | Move between cover and intact floor. Earn multiple windows on Normal and Hard. |

![Explorer image of Vector Sentinel’s four claws and triangular core above the foundry deck](../docs/images/05-final-sentinel.jpg)

### Attack and response

| System | Read it | Respond |
| --- | --- | --- |
| **Tracking beam** | Eye charge, tracking line and the first sheltered-side cue. | Cross to the far side of a landed pane. Fire when the rebound opens the core. |
| **Hydraulic press** | Striped landing zone, mechanical warning and downward telegraph. | Move or dash clear. The press retracts after a brief ground hold. A seated press can interrupt a sweep. |
| **Floor sweep** | A low beam approaches from the sides or the far edge. | Jump or double-jump. Presses and landed glass can stop it. Sweep hits can take out guards. |
| **Sentinel missiles** | A projectile and a marked impact area warn of the strike. | Leave the mark early enough to keep another escape route open. |
| **Alien guard** | A guard winds up and shows the footprint of its pulse. | Leave the ring, target the guard or let a sweep hit it. |
| **Collapsing deck** | A warning marks floor before it drops. | Jump or dash toward an intact tile. A fall costs one heart and returns a surviving defender to safe ground. |

The player can learn the beam mechanic without aiming at the glass. Collision with the pane handles the rebound, and the same cover rule applies to all three difficulties. Only the Sentinel’s tracking beam returns to its core. Floor sweeps stop at obstacles so cover creates a predictable safe side.

## Combat rules

| Rule | Implementation |
| --- | --- |
| **Pulse drone** | A tap deals 1 damage. Charge to 0.45 s or 1.10 s before release for 2 or 3 damage. Keyboard fire can acquire targets so the complete combat loop is playable without a mouse. |
| **Missile barrage** | Deals up to 6 damage to an exposed core and recharges in 10 s. It can launch against a shielded Sentinel, where the hit is absorbed if the shield stays up. |
| **Movement** | Native movement, jump, double jump and a directional dash. The dash has a 1.85 s cooldown. Dedicated dash inputs and optional double-tap movement share the same ability. |
| **Exposure** | Damage opens with the core, across a timed window scaled by difficulty. Phase boundaries clamp overflow damage and re-arm the shield. In the final phase Normal and Hard cap what a single exposure can remove. |
| **Damage and recovery** | Taking a hazard hit or falling costs one heart. A recovery window prevents immediate repeat damage. Downed co-op players can watch while anyone on the team survives. |
| **Cannon** | The 180-second clock begins at combat handoff. Six receiver lights indicate the last 30 seconds. The cannon also fires early if the entire crew goes down. |

### Difficulty and scaling

| Difficulty | Starting hearts per player, 1–2 / 3–4 | Solo boss HP, total / finale | Late guard schedule, phases 4 / 5 | Design intent |
| --- | --- | --- | --- | --- |
| **Easy** | 3 / 2 | 61 / 15 | Up to 1 / 2 | More reaction time, longer damage windows and fewer overlapping hazards. |
| **Normal** | 4 / 3 | 72 / 18 | Up to 2 / 4 | The intended learning curve, then sustained pressure as the floor breaks up. |
| **Hard** | 4 / 4 | 91 / 25 | Up to 3 / 6 | Shorter damage windows and faster patterns. Seeded individual tiles fall while the collapse planner preserves a connected area. |

Boss health scales by **1.00× / 1.45× / 1.80× / 2.20×** for parties of one through four, rounded per phase. Attacks can acquire more living targets. On impact, player damage to the Sentinel is multiplied by the starting party size divided by the number of connected, living defenders. Fractional damage carries into the next valid hit. The shared health bar, phase boundaries and exposure limits still use the starting roster. Late Hard volleys cap and stagger their missiles, and regular late press pressure backs off as platforms disappear. Scheduled guards can be cut short if the phase ends quickly. [Difficulty parameters](../src/difficulty.ts) · [Encounter rules](../src/encounter.ts) · [Party and lives](../src/session.ts)

## Co-op and progression

**Join.** All teammates choose the same difficulty in the same World and select **Team (2–4)** and confirm **Join Team**. The normal queue gathers for about six seconds once a teammate appears and starts early when four are ready. Later arrivals queue separately. The fight roster is fixed once the round begins.

**Fight.** Everyone reads the same seeded deck and shared Sentinel health. The tracking beam may choose a teammate. One clean rebound creates a window for the entire squad. Players can spread away from targeted attacks, call out useful cover and shoot while another defender clears a guard. Solo uses the same puzzle and can complete every phase.

**Return.** **Breach Suit** is available at the start. A Normal win unlocks Hard and **Vanguard Armor**. A regular Hard win adds the house celebration and unlocks **Off-Duty**. The party room holds five positions. Player avatars take their own slots when they arrive, and native Decentraland NPCs fill vacant slots. Every victory includes a thank-you and the results link directly to another run.

**Replay.** The difficulty ladder gives the next run a clear goal. Cinematic skips take one confirmation on the first viewing. Skipping the shared Hard victory cinematic leads into the full crew celebration. The Hard deck changes the routes to cover from one seed to another, and a regular Hard clear unlocks the Off-Duty outfit.

**Keep progress.** **Options → Save Code** exports settings, guide choice, unlocks, outfit selection and cinematic progress for manual restoration. The scene’s wardrobe is cosmetic and uses the same fight stats. **Skins → Use game outfit** switches between Cannonfall gear and the player’s usual Decentraland avatar clothing. It starts enabled. The wardrobe previews the actual avatar and lets the player rotate it before equipping.

<details>
<summary>Hard ending and wardrobe preview</summary>

| The city is safe | Vanguard Armor |
| --- | --- |
| ![Live defender and native Decentraland guests celebrating in a house with balloons, pizza and sodas](../docs/images/12-hard-celebration.webp) | ![The live Decentraland avatar previews the Vanguard outfit with steel shoulder plates](../docs/images/13-vanguard-wardrobe.webp) |

The room switches to a warm palette, a couch, handmade decorations, snacks and soft lighting. The credit line thanks the defenders for saving the city. The **Off-Duty** outfit echoes the party with brighter textiles and a striped hat.

</details>

## Presentation

### Story and camera

The fight takes place in the warship's cannon chamber. Matte hull plates and recessed amber light frame the Sentinel. Port-side coolant turbines and starboard maintenance gates give the walls distinct silhouettes. As deck sections fall, the lower ribs and molten channels come into view. The strongest saturated marks belong to active attacks and glass cover.

The wordless comic presents the city, the threat and the decision to board. The real-time opening follows the same route from the canal to the breach and into the Sentinel’s room. The visual payoff is causal. On victory, the damaged Sentinel falls into the cannon assembly, the crew’s skiff clears the warship, and the city’s lights return. On defeat, the Sentinel feeds the receiving lens, the ship’s emitter fires down, and the camera follows the impact and blackout in the same city.

The gameplay camera follows the defender, widens for beam sweeps, and gives the first reflection its own short shot. Combat hazards clear from the finishing composition. **Steady Camera** reduces motion and shake. The HUD emphasizes the boss’s health, the cannon timer and timely cues. Hearts, charge, dash and barrage readiness are shown near the avatar and drone.

### Art and sound

The foundry uses dark steel, warm machinery, cyan guide lights and heavy blue glass. The shield, green exposure and red finale carry state through the boss model. Striping, rings, motion and audio back up color cues. The city uses modeled streets, buildings, canal traffic and haze. The cover and illustrated guides are designed artwork. The battle, city and party screenshots are captures of the live scene.

The instrumental score **Pulse** starts three synchronized variants together. Linear gain crossfades bring in more instrumentation without restarting their shared motif. A dedicated climax passage loops in the finale. Press warnings, the rebound and the shield each have separate cues. [Music and cue register](../AUDIO.md)

![In-game six-card Controls guide for movement, dash, charged shots, missiles, reflection and presses](../docs/images/14-controls.webp)

### Controls and access

The same desktop actions support WASD, Arrows and One Hand guide layouts. Mouse aiming can use optional aim assist. In One Hand, E charges between shots. Automatic Charge extends this to every fire input, including touch. Touch uses native Explorer controls during combat, with scene menus placed inside the mobile safe area. Directional warnings, reduced flashes, larger combat text, steady camera, mute and a Performance graphics setting are available. [Full controls and options](../docs/PLAYER-GUIDE.md)

**Platform note.** Cannonfall was designed and tested primarily for Decentraland Explorer on PC. Mobile touch play is supported and has had fewer device tests. Some mobile issues may remain.

## Platform implementation

| Decentraland constraint | Cannonfall implementation |
| --- | --- |
| **Shared World and local scene execution** | Solo owns local combat state. Co-op elects a host, synchronizes state over Decentraland’s message bus and can hand off to an active teammate. Game-state isolation is separate from native presence and chat. |
| **Avatar identity** | Players bring their own Decentraland avatars. The optional game outfit works in-scene. Native avatars and animation give the victory room and wardrobe the same visual identity as gameplay. |
| **Cinematics inside nine parcels** | The three-by-three scene swaps the foundry, city and house sets around cuts. Timed release of entities keeps major render trees from stacking during swaps. |
| **Rendering budget** | Shared meshes, reusable effects and static geometry grouped by material help stay within scene quotas. Performance reduces effects, lights and animated fire while retaining gameplay. |
| **Re-entry and proof** | The entry and menu hold the avatar in place, rounds reset through explicit starts, and save codes restore progression. Judge routes let reviewers reproduce a phase or a scene without playing back through the entire fight. |

Scene quotas and visual quality are measured in Explorer. A controlled desktop defeat pass sampled **76,496 of 90,000 triangles**. The house celebration sample reached **26,236 triangles** with one live avatar and the remaining slots filled by NPCs. These counts describe the sampled views and are separate from device frame rate. [Release validation](../docs/RELEASE-QA.md) · [Decentraland game design guidance](https://docs.decentraland.org/creator/scenes-sdk7/designing-the-experience/design-games)

## Judges’ route

1. Open [Cannonfall in Explorer](https://decentraland.org/jump/?realm=leined.dcl.eth) and choose **Normal → Play Solo**. Play through the first rebound and the sweep phase. Check what the pane, boss and HUD communicate before and after the hit.
2. From the main menu, open **Judge Mode**, pick **Last Stand**, choose **Hard Preview**, and select **Start Review**. You can enable **Hit immunity** or **Auto Demo**. Use **Judge Tools** to pause, jump to another phase, or exit. In Hard Preview, **Win** plays the ending and crew celebration. Outfit rewards are earned in regular play. Review results return to the review setup or the main menu.
3. For a team run, have two to four players choose the same difficulty and select **Team (2–4)**. A regular Hard victory plays the celebration and unlocks the Off-Duty outfit.
4. Review [the development timeline](../docs/DEVELOPMENT.md), the [desktop and simulated multiplayer evidence](../docs/RELEASE-QA.md), and the [asset and AI disclosures](../CREDITS.md).

The organizer scores seven areas. These are concrete places to inspect them in the build. [Official judging criteria](https://forum.decentraland.org/t/game-over-2026-the-final-boss-fight-news-updates-announcements/25952)

| Criterion | Inspect in Cannonfall |
| --- | --- |
| **Boss Design** | Four moving claws, triangular emitter and visible shield, green exposure and red finale. |
| **Boss Mechanics** | The glass rebound and the way presses, sweeps, guards and cover affect one another. |
| **Gameplay & Controls** | The illustrated guide, double jump, release-to-fire charge and keyboard or touch play. |
| **Challenge & Victory** | The five-phase curve, life recovery, shrinking deck, Hard tuning and earned celebration. |
| **Creativity & Originality** | The boss breaks loose the same glass the player later uses to turn its attack back on it. |
| **World Design & Presentation** | The fight inside the cannon ship, the parallel city endings and the adaptive score. |
| **Technical Quality** | Replay and state isolation, scene budgeting, 45 automated checks and the evidence limits below. |

### Evidence and remaining verification

- **Desktop Explorer:** guided first run, complete Normal victory and defeat, reflected beam, one-heart recovery, retry, wardrobe rotation, solo house celebration and one-player wait/cancel on the finale queue.
- **Automated:** 45 tests, including co-op roster agreement with two and four simulated clients, queue isolation, seat replacement rules, host handoff, synchronized intro skip and encounter bounds.
- **World:** signed deployment and byte comparison of the served production bundle and selected reward assets with the packaged build.
- **Still open:** confirm both player lookalikes render on both screens after a regular online Hard victory, then repeat with four real clients. A clean-cache mobile end-to-end pass for this build remains open.

[Project home](../README.md) · [Development timeline](../docs/DEVELOPMENT.md) · [Release validation](../docs/RELEASE-QA.md) · [Decentraland’s GDD guide](https://github.com/decentraland/sdk-skills/tree/main/dcl-gdd)
