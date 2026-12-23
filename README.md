# Trapanotto Urban Downhill

**Play it in the browser: https://trapanotto.github.io/urbandownhill/** (desktop computer with a fast graphics card, keyboard or gamepad; the first load is about 140 MB)

A first-person downhill mountain bike race through the stairs, rooftops and alleys of Valparaíso, made in the spirit of helmet-camera footage from the city's street downhill races. It runs in the browser with Three.js.

## Play

Double-click `play.cmd`, or run `npm install`, `npm run build` and `npm run preview`, then open http://localhost:5199. While editing the code, `npm run dev` reloads on every change.

| | Keyboard | Gamepad |
|---|---|---|
| Steer | A D or arrows | Left stick |
| Pedal | W or up | Right trigger |
| Brake | S or down | Left trigger |
| Hop | hold space, then release | A |
| Restart | R | Y |
| Pause | Esc | Menu |

On a phone: slide the left thumb to steer, brake and hop with the right one. Pedalling is automatic.

Passing a wall by a hand's width or landing clean gives a short burst of speed, and every one in a row is worth more. Touching a wall or crashing ends the streak.

Crashes are bloody. Blood, the ghost and camera shake can each be turned off in the settings.

Your best run is saved in the browser and rides with you as a ghost. A crash puts you back at the last checkpoint with the clock still running.

Riding tips: brakes decide the race, because hitting a wall costs more time than slowing down. Brake before the bend, not in it, because a sliding tyre grips less. Hold space before a lip and release on it for more height. Land pointing the way you are flying.

## Where things are

- `src/course.js` course layout: segments, grades, bends, stairs and ramps
- `src/physics.js` bike handling; the `AS` line at the top sets steering reach and wall penalties
- `src/street.js` everything beside the track; `src/city.js` the hills, bay, harbour and plants
- `src/houses.js` shapes and façades of the hillside houses; `src/car.js` the taxi you jump over
- `src/bike.js` bike and rider; `src/crowd.js` spectators
- `src/core.js` sun shadows and haze; `src/post.js` the image: ambient occlusion, contact shadows, reflections, temporal anti-aliasing, motion blur, bloom, exposure, film curve
- `src/assets.js` downloads, loading progress and the phone version (add `?lite` to the address to see it on a computer)
- `src/gore.js` blood; `src/visible.js` skips streets that are hidden behind houses
- `src/audio.js` all sound, generated in code
- `src/main.js` game flow, camera, input and HUD

After changing the course or anything beside it, run `node tools/bake-visible.mjs` with `npm run dev` running. Original pictures and models live in `assets-src/`; after changing them, run `npm run pack` to make the small files the game downloads.

## Credits

- Surface scans, plants, street objects and sky: [Poly Haven](https://polyhaven.com), CC0
- Spectators and rider: [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) avatar library, MIT licence, Copyright (c) Microsoft Corporation. Meshes and animations were reduced and repacked. The licence text is in `public/assets/LICENSE-people.txt`.
- [Three.js](https://threejs.org), MIT licence

Murals, banners and sponsors are invented for this game. It is a fan-made work and is not connected to any race organiser or brand.
