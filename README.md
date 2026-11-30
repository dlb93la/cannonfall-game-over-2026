<p align="center">
  <a href="https://decentraland.org/jump/?realm=leined.dcl.eth"><img src="docs/images/cannonfall-promo.png" alt="Cannonfall key art. Three defenders take cover as the four-clawed Vector Sentinel fires at a slab of fallen glass." width="1200"></a>
</p>

# Cannonfall

**Board an alien warship. Turn its command AI’s beam against it. Save the city before the cannon fires.**

Cannonfall is a five-phase action-platformer boss fight for **one to four players**, built by **Leined** in Decentraland SDK7 for **Game Over 2026**. Three minutes after you reach the weapons deck, the orbital cannon will have enough power to fire. The shortest path to the Sentinel’s core runs straight through its own attack.

**[Play in Decentraland](https://decentraland.org/jump/?realm=leined.dcl.eth)** · **[Game Design Document](design/gdd.md)** · **[Judges’ route](design/gdd.md#judges-route)** · **[Controls](docs/PLAYER-GUIDE.md#controls)** · **[Development timeline](docs/DEVELOPMENT.md)**

| Players | Session | Platform | Progression |
| --- | --- | --- | --- |
| Solo or 2–4 co-op | 3-minute combat clock | Decentraland Explorer · keyboard, mouse and touch | Easy and Normal at entry · Hard and cosmetic rewards earned through play |

**Platform note.** Cannonfall was designed and tested primarily for Decentraland Explorer on PC. Mobile touch play is supported and has had fewer device tests. Some mobile issues may remain.

## The beam is your opening

The Vector Sentinel hits the bulkhead and panes crash onto the deck. Put a pane between your avatar and its eye as the tracking beam closes in. The glass sends the beam back into the Sentinel. When the core turns green, unload a charged shot or a missile barrage before the shield returns. The same press that threatens you can stop a floor sweep or crush the glass you were counting on.

| Get behind the glass | Find a route through the Last Stand |
| --- | --- |
| ![The rebuilt Vector Sentinel, with soot-stained armor and four articulated claws](docs/images/21-vector-sentinel.webp) | ![A foundry press burns above the collapsing cannon deck as the Sentinel's beam meets fallen glass](docs/images/16-cannon-chamber.webp) |
| Cyan floor cues show the sheltered side. The first clean rebound briefly slows the whole encounter to show the hit. | The deck comes apart, the Sentinel tracks surviving defenders, and every intact tile changes your options. |

## Five phases, one fight

| Phase | What changes | What you learn |
| --- | --- | --- |
| **01 · Boarding Detected** | The core starts exposed while the Sentinel moves and the first press arms. | Charge, release and read the warning on the floor. |
| **02 · Shield Protocol** | The Sentinel shields, breaks glass loose and tracks a defender with its beam. | Use cover to create your own damage window. |
| **03 · Sweep Grid** | Ground-level lasers sweep in from the far edge and sides. Sections of the deck start to drop. | Double-jump over the beam and land where you still have an exit. |
| **04 · Deck Failure** | More floor gives way and alien guards join the fight. | Clear a route, escape pulse rings and keep useful glass in reach. |
| **05 · Last Stand** | A red core and shield mark the finale. Collapsing tiles, missiles and sweeps compete for the same space. | On Normal and Hard, earn at least two final openings and keep moving between them. |

## Start a run

Choose a difficulty and select **Play Solo** to see the illustrated story and controls. Select **Start Fight** when ready. Use **WASD** or **arrow keys** to move, **Space** to jump twice, **Left Shift** or **1** to dash, and **left-click**, **Right Ctrl**, **E** or **2** to fire. Hold and release for a stronger shot. **F** or **3** launches a missile barrage. On mobile, use the joystick and on-screen combat actions. The guide covers aiming, One Hand, reduced flashes and other options. [Player guide](docs/PLAYER-GUIDE.md)

For co-op, enter the same World, choose the same difficulty and have everyone select **Team (2–4)** and confirm **Join Team**. The group launches when it fills or shortly after a second player joins. A teammate who falls can spend a heart to return while the others keep fighting. If a defender runs out of hearts or disconnects, each remaining defender's hits on the Sentinel carry a larger share of the team's damage.

## Reviewing the game?

| Route | What to look for |
| --- | --- |
| **Normal → Play Solo** | Follow the comic, reach the deck, learn the rebound, and see how the city changes at the end. |
| **Judge Mode → Shield → Start Review** | Start at phase two to inspect the glass, the beam path and the green damage window. |
| **Judge Mode → Last Stand → Hard Preview → Start Review** | Choose immunity or Auto Demo if needed. Use **Judge Tools** to pause, jump between phases or return to the main menu. |

[Full judging walkthrough and rubric map](design/gdd.md#judges-route) · [Verification and open playtests](docs/RELEASE-QA.md)

## Development timeline

| Meridian's canal | Boarding the warship | Orbital cannon strike |
| --- | --- | --- |
| ![Boats and lit apartment blocks along Meridian's canal](docs/images/17-meridian-canal.webp) | ![The boarding skiff flies beneath the alien warship](docs/images/18-boarding-breach.webp) | ![The warship's cannon fires into the city](docs/images/19-orbital-strike.webp) |

| Early beam rebound tests | The city under the orbital cannon |
| --- | --- |
| ![An early arena and an early Sentinel testing a beam rebound](docs/images/03-first-foundry.jpg) | ![The rebuilt city lights return beneath the orbital cannon](docs/images/20-meridian-relief.webp) |

An internal prototype established movement, warnings and floor collapse. Development of the standalone jam scene began on November 24, 2026 UTC. We built the final encounter, foundry, cinematics and adaptive score around the beam rebound. [Illustrated development timeline](docs/DEVELOPMENT.md)

## Run locally

With Node.js, npm and Decentraland Explorer installed, run from the repository root.

```sh
npm ci
npm test
npm run build -- --production
npm start -- --no-client
```

Open the preview realm at `http://127.0.0.1:8057` in Explorer. The project pins SDK7 **7.27.0**. The encounter, multiplayer session, presentation and controls live in [`src/`](src), runtime media in [`assets/`](assets), and regression tests and asset generators in [`qa/`](qa).

## Credits and license

**Leined** designed and developed Cannonfall. Generative AI assisted with code and copy and was used for the cover, wordmark, menu illustration and briefing art. The gameplay images above are captures from Decentraland Explorer. The [MIT License](LICENSE) covers original material that the project can license. Third-party media retain the terms in the [asset credits](CREDITS.md) and [audio cue register](AUDIO.md).
