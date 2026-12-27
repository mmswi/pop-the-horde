# Pop the Horde

A lane shooter for the browser. Steer a squad of tiny astronauts down a road, pick the gates that make
it grow, and pop a horde of angry jelly before it reaches you. Every level ends with a boss. Coins buy
upgrades, and the next level is bigger.

Everything you see and hear is computed: no images, no models, no sound files. The only assets are two
fonts and the sponsor's logo. The only library is [three.js](https://threejs.org), for instancing,
shadows and bloom.

## Why it exists

This is a game demo, made only to promote [teamabled](https://teamabled.com), my startup, where people
write documents together. That is why every road has a teamabled board and the screen says "Sponsored by
teamabled".

I am building teamabled in public, and this repo is part of that. The code is open: read how the game
is made, change it, or take what you need for your own.

## Run it

Needs [Bun](https://bun.sh).

```sh
bun install
bun run dev        # http://localhost:3000
bun test
bun run typecheck
bun run build      # static files in dist/, host them anywhere
```

The browser needs WebGL2, which every current desktop and phone browser has.

## Controls

|           | Mouse and keyboard        | Touch                |
| --------- | ------------------------- | -------------------- |
| Steer     | move the mouse, ← → or A D | drag anywhere        |
| Overdrive | Space, ↑ or W             | tap the bolt         |
| Pause     | P or Esc                  | the pause button     |
| Sound     | M                         | the button at the bottom |

- **Blue gates** add astronauts, **red ones** take them away. Shoot a red gate and it turns blue.
- **Glass pods** hold weapons, drones and recruits. Break them before they crash into you.
- **Popping** jellies fills the bolt. Overdrive shoots faster and shields the squad.
- **Red ground** is where a boss is about to hit. Get off it.

## Map of the code

One rule holds it together: a battle is pure functions of state, orders and time, and only the renderer,
the sound and the UI know about the browser. That is why `bun test` can play a whole campaign.

- `src/battle/` is the rules. `battle.ts` lists what happens in a step, in order. `level-generator.ts`
  builds a level for the squad a player has by then, and `autopilot.ts` plays it.
- `src/camp/` is what happens between battles: upgrades, prices and saved progress.
- `src/render/` draws a frame. `renderer.ts` puts it together. The crowds are instanced, and their legs
  move in the vertex shader. `worlds.ts` holds the colours of the five worlds.
- `src/sound/` is generated music that follows the battle, and the effects.
- `src/ui/` is the HUD and the camp screen. `game.ts` ties one page together.

## Look at one level

`?level=7` opens level 7 with a squad that fits it, and leaves your saved progress alone. Add
`&autoplay` and the autopilot plays on its own, which is handy for recording videos.

## License

The code of the game is under the [MIT](LICENSE) licence. The two fonts, Bagel Fat One and Instrument
Sans, are under the SIL Open Font License 1.1.

**teamabled is not under MIT.** The licence does not cover the teamabled name, the logo
(`src/ui/teamabled-logo.svg`), the teamabled.com website and product, or anything else that belongs to
teamabled. If you publish your own version of the game, take the name and the logo out.

The game is a demo and a promotion, nothing more. Nothing in this repo or in the game is an offer, a
promise or a contract from teamabled, and using the code creates no obligation for teamabled.
