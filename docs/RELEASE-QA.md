# Release validation

The current playtest is deployed to [leined.dcl.eth](https://decentraland.org/jump/?realm=leined.dcl.eth). The scene uses SDK7 7.27.0 on nine parcels. Desktop Explorer runs, deterministic session tests and online checks answer different questions.

## Meridian and cinematic art candidate

The SDK7 production build and all 53 automated tests pass. The ZIP contains 210 deployment files and all external texture references in the 116 packaged GLBs resolve inside the archive. The previous cannon chamber package is archived separately.

| Desktop Explorer sample | Triangles | Entities | Bodies | Textures |
| --- | ---: | ---: | ---: | ---: |
| Canal approach and boarding | 66,304 | 428 | 699 | 14 |
| Opening handoff to cannon chamber | 69,480 | 1,494 | 1,974 | 18 |
| Victory escape and city relief | 65,960 | 423 | 718 | 14 |
| Defeat strike and blackout | 74,414 | 477 | 821 | 18 |
| Hard celebration | 26,228 | 515 | 393 | 5 |

Judge Mode was used to exercise the cinematics in the native Explorer without replaying the encounter for each result. Canal traffic, the breach, the cannon strike, the blackout and the return of city lighting were checked on screen. No SDK scene errors were reported. The compact UI and reduced-flash path were exercised in a separate desktop preview with the touch branch forced.

## Cannon chamber art candidate

The production bundle passed TypeScript and all 53 tests. The 205-file package includes the new chamber meshes and textures. The stress and touch fixtures were kept separate from the package.

The desktop Explorer comparison used the same Hard phase-five seed, camera, Full quality and one avatar with three synthetic targets. Five two-second frame samples averaged 7.86 ms on the submitted build and 7.18 ms on the art candidate. The longest frame in each set was 20.8 ms. Neither set recorded a frame over 50 ms. Explorer reports averages and maxima for this sample, with no frame-time percentile.

| Sample | Triangles | Entities | Bodies | Textures |
| --- | ---: | ---: | ---: | ---: |
| Submitted Hard phase 5 | 71,088 | 1,459 | 1,860 | 22 |
| Art candidate Hard phase 5 | 66,388 | 1,466 | 1,926 | 18 |
| Art candidate defeat in the city | 76,496 | 470 | 797 | 17 |

A subsequent visual-only pass added matte shading, cannon clamps and maintenance fittings. A single Explorer sample showed 67,256 triangles, 1,466 entities, 1,928 bodies and 18 textures with the new geometry, glass, beams and press warnings visible. The table above describes the prior matched stress run.

## Earlier playtest

The earlier November 30 candidate passed TypeScript, the SDK7 production build and all 52 automated tests. The packaged scene contains 201 files. The archive was checked for integrity, all 30 PNG/JPEG images and 52 audio files decoded, and the references in all 110 GLB models resolved. The production bundle served to Explorer matched the archived bundle byte for byte.

- **Desktop Explorer.** Verified the title, cover and standard briefing, the separate team lobby and Judge Mode, the first skip confirmation, defeat and fast retry, and the Hard Preview party after skipping the standard ending. The five party avatars performed emotes. Vanguard Armor and Off-Duty stayed locked after the assisted win. Avatar rotation worked in the wardrobe.
- **Full Hard Preview.** An assisted run from phase 1 reached the party and the result, with 1 minute 20 seconds of combat and approximately 2 minutes 26 seconds from Start Review to the result. This timing excludes reading the briefing.
- **Simulated touch.** The desktop Explorer running the mobile UI branch accepted difficulty selection, the briefing, Start Fight, cinematic skip, defeat, Accessibility and Save Code. The control selector kept the menu art and omitted keyboard-only action hints. This check covers the in-scene UI. The native mobile runtime still needs a clean-cache playthrough.
- **Four-player load simulation.** One local avatar and three synthetic targets exercised Hard phase 5 on Full while presses, missiles and lasers overlapped. Four-client session tests separately covered team state and ending synchronization. Leined also completed a live four-player test on the preceding build. The new damage rule was verified with simulated clients.
- **Store draft.** Verified the Full HD banner, five screenshots, and four separate control bullets on desktop and at a 390-pixel viewport.

| Earlier Explorer sample | Triangles | Entities | Bodies | Textures |
| --- | ---: | ---: | ---: | ---: |
| Hard phase 5, four simulated targets, Full | 71,088 | 1,460 | 1,860 | 22 |
| Hard victory transition, solo | 71,376 | 1,489 | 1,888 | 22 |
| Defeat cinematic | 76,496 | 489 | 797 | 17 |
| Hard celebration | 26,236 | 586 | 456 | 4 |
| Explorer scene quota | 90,000 | 1,800 | 2,700 | 33 |

The table reports sampled scene counters. It does not measure frame rate or latency.

## Current World build

| Check | Evidence |
| --- | --- |
| **Signed build** | Cannonfall was deployed on November 30, 2026 at 23:34 UTC. The World API reported one deployed scene with 217 files. |
| **Content match** | The World manifest matches the packaged scene. The bundle downloaded from the World matches the local production bundle, SHA-256 `e096d1bd831f70965c771024f9491c8afc836982a4161effd7abbb0efedfefde`. |
| **Test suite** | The production build passed TypeScript and all 53 tests, including four-client session coverage for proportional boss damage after an elimination and a host departure. |
| **Explorer** | Desktop preview covered Easy, Normal and Hard onboarding, the team lobby, wardrobe, accessibility settings, and Judge Mode. The final arena sample recorded 79,486 triangles, 1,446 entities, 1,805 bodies and 19 textures. |
| **Open playtests** | Physical mobile UX, a fresh PC World playthrough and the live two- or four-player Hard celebration remain to be checked on this release. |

[Active World manifest](https://worlds-content-server.decentraland.org/world/leined.dcl.eth/scenes) · [Automated tests](../qa/cannonfall.test.cjs) · [Fall and encounter logic](../src/encounter.ts)

## Desktop playthroughs

- **Arrival and onboarding.** The regular Normal route opened the six-panel story, illustrated controls, confirmation and introduction. The first skip asked for confirmation. An already-seen intro skipped in one action. Holding Right Ctrl through a double jump preserved the charge, and releasing fired the shot. The top-row 3 fired the barrage. Left Shift triggered dash.
- **Normal victory.** A controlled Auto Demo run with immunity tested all five phases, recoil, camera handoff and music. Combat started around 28 seconds and the Sentinel fell around 95 seconds after the run began. The result appeared around 124 seconds. This is an assisted desktop observation.
- **Defeat and retry.** The cannon hit the city and the result named the final event. Play Again went straight to combat. Falls cost one heart and placed survivors back on safe floor. The hull boundaries held the avatar in the tested directions.
- **Final pressure.** A later balance pass gives Hard four hearts, caps and staggers late missiles, and spaces out the regular presses as the deck shrinks. Ground sweeps stop at glass and presses. On Normal and Hard the final damage gate requires at least two exposures.
- **Reward preview.** A controlled Hard ending exercised wardrobe unlock and a repeat ending skip. The later house preview tested native guest placement, the new thank-you line and avatar rotation. These were separate runs.

| Explorer sample | Triangles | Entities | Bodies | Textures |
| --- | ---: | ---: | ---: | ---: |
| Complete assisted Normal run, peak by counter | 73,508 | 1,505 | 1,927 | 22 |
| Defeat cut, sampled triangle peak | 76,496 | 460 | 797 | 17 |
| Current house scene, solo preview | 26,236 | 600 | 456 | 5 |
| Scene quota displayed in Explorer | 90,000 | 1,800 | 2,700 | 33 |

The samples came from controlled desktop runs across successive builds. The table gives scene counters, independent of frame rate.

## Reproduce the cooperative finale

1. Bring two accounts to the same instance of the World. Select **Hard** and **Team (2–4)** on each account after unlocking Hard through a Normal victory.
2. Win together. During the party, check both screens for two defender lookalikes and three guests. Repeat with four accounts, expecting four defender lookalikes and one guest.
3. Check that the cast cycles emotes and touching a character keeps the cinematic on screen. Confirm that **Skins** includes the newly unlocked Off-Duty outfit.

**Remaining coverage:** live two- and four-account defender lookalike animation and a clean-cache mobile session on the current World build. The single-player Explorer checks and client simulations do not establish performance across mobile devices.

[Project home](../README.md) · [Game Design Document](../design/gdd.md) · [Development timeline](DEVELOPMENT.md)
