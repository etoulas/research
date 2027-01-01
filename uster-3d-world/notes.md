# Notes: walkable 3D Uster

## Which data can be used
- Google Street View: ruled out. Its terms do not allow downloading panoramas or deriving 3D models from them, and a panorama has no geometry to walk through. Google's Photorealistic 3D Tiles need a billed API key, may not be stored, and look melted at eye level.
- Overture Maps (contains OpenStreetMap) is readable anonymously from S3. Release 2026-12-16.0. Good for streets, shops, furniture. Building heights there are mostly machine-estimated and clearly too low (the reformed church is listed as 5,4 m high).
- `place` in Overture includes private people at home addresses. Only shop, food and public categories with confidence >= 0,77 are used.
- First version used Overture footprints with guessed roofs. Replaced once data.geo.admin.ch was allowed in the environment.
- Swisstopo open data for the 3 x 3 km: swissBUILDINGS3D 3.0 (2025), swissALTI3D (2026, 0,5 m), swissSURFACE3D raster (2024, 0,5 m), SWISSIMAGE (2025, 10 cm).

## Things learned
- swissBUILDINGS3D geodatabases store TINs. pyogrio cannot read them and GeoJSON export silently writes null geometry. `ogr2ogr -f CSV -lco GEOMETRY=AS_WKT` works; the geometry column is called SHAPE.
- Wall triangles are merged into flat panels, each with its own width and height, so one shader can lay out windows on every facade.
- Terrain data is interpolated under buildings, which made earth mounds in front of facades. Terrain under each building is now levelled to its lower edge.
- Track beds are levelled to a running median along the rail, which also bridges the dips at road underpasses.
- Trees: local maxima of (surface - terrain) away from buildings, 13 683 trees in the first version (13 704 was a counting error). The photo was taken in leafless March, so green crowns are treated as evergreens.
- Ground edges use signed distance fields (two WebP files, 0,5 m per pixel), giving sharp kerbs without a huge texture.
- Hashing interpolated vertex attributes in the shader gave streaks in the windows; rounding them first fixed it.
- OSM y axis vs. three.js z axis: my first jump targets were mirrored north-south.

## Checks (headless Chromium, software rendering)
- 2 400 frames of running from all 10 spots with changing direction: 0 wall crossings.
- Walking 2,6 m/s, running 6,8 m/s, entering, driving and leaving a car, both trains moving, map, touch layout.
- Not measured: frame rate on a real graphics card. The page lowers its resolution when frames take longer than 24 ms.

# Phase 1: larger, more precise map in pieces (27.12.2026)

## Data
- Hegetsbergstrasse lies 885 to 1 268 m east of the station, so the map grew 512 m to the east and to the north: x -1024 to 1536, z -1536 to 1024.
- The canton's cadastral survey is open as a WFS (`maps.zh.ch/wfs/OGDZHWFS`), the other two services need a login. Tiles of 460 m with retries, because connections drop. It covers 100 % of the map with surface types.
- The building register (`public.madd.bfs.admin.ch/zh.zip`) joins by federal building ID: 3 567 of 3 727 3D buildings have one. Storeys are used if they give 2,3 to 4,7 m per storey.
- 161 buildings and 228 shelters are only in the cadastral survey. They get flat roofs at the height of the laser surface. 55 more have an ID but no height. I first took them for new buildings; the register shows construction years from 1887 to 2020 and mostly class 1274, so they are underground structures.
- OpenStreetMap widths are rounded guesses (3, 4, 5, 6 m). The first version's own table was wrong as well. Widths are now measured across the surveyed street every 4 m.

## Things learned
- A 2 m terrain grid halves the error of the 4 m grid but also shows laser noise as dents in the street. Smoothing only where the change stays under 6 to 12 cm removes the dents and keeps steps.
- Distances to street edges stored in 12,5 cm steps make kerbs wobble. 3 cm steps near the edge fix it for 50 % more file size.
- KTX2 (ETC1S) works from Node with `ktx2-encoder`, but one picture may have at most about 12 million pixels, so the overview is 3 072 px.
- three.js uploads array texture layers only from a full copy in main memory. The layers are therefore written with WebGL directly, which saves about 80 MB.
- Import maps do not reach workers, so `chunk-worker.js` has no imports.
- Shader lookups that jump between pieces need explicit gradients, otherwise a thin line appears at every border.
- Building outlines in the data are roof outlines. "Inside the outline" includes the space under eaves; the wall test must use the walls. Outlines with courtyards need the even-odd rule.
- Parked cars were half of all triangles. Small objects are now only drawn up to 170 to 420 m.

## Checks (headless Chromium, software rendering)
- `tools/check.cjs`: all pieces load; ground meshes match the height grid; streaming after 7 jumps across the map; 33 600 running and jumping steps and 12 600 driving steps without crossing a wall; cars overlap in fewer than 0,1 % of samples; phone layout without compressed textures; one simulation step takes 0,14 ms.
- Start view: 427 draw calls and 2,1 million triangles, other places 1,3 to 1,8 million. The first version had 1,4 to 2,5 million on a smaller map.
- Not measured: frame rate on a real graphics card.

# Phase 2: performance and device modes (28.12.2026)

## Where the load came from
- Station square, 2,0 million triangles: furniture and cars 533 000, balconies and walls 393 000, grass 380 000, 46 people 231 000 (5 000 each with shadow), terrain 210 000. The shadow map was 606 000 of them, redrawn every frame.
- Two label pictures took about 80 MB. One tightly packed single-channel picture for all shop signs and street names does the same job; colours are vertex attributes.
- In the software renderer the ground shader was 60 % of the drawing time. Filtering cost the most: 8 samples per lookup for noise and masks. 2 for noise and 1 for masks look the same, because the edges are blurred evenly anyway.

- Result at 1280 x 720 in the software renderer: Laptop mode takes 1,06 to 1,49 s per picture instead of 1,74 to 1,85 s, Phone Pro 0,81 to 1,20 s. Only the ratio means something; real graphics chips behave differently.

## Things learned
- three.js draws shadow maps with an unused colour picture and 32-bit depth, 8 bytes per pixel. A prepared target with one 8-bit channel and 16-bit depth needs 3.
- The second directional light has no brightness. It only exists so that three.js keeps a wide shadow map for it; the light shader is patched to blend from the near map to the wide one.
- Moving or view-dependent things must stay out of the wide map, or their shadow freezes in place.
- Changing the number of lights rebuilds every shader. Getting into a car did that, because each car brought its own headlight. Now one headlight is shared and exists at night only, and the other half of the day is compiled in the background.
- An instanced mesh without colours uses a different shader than one with colours. Buffers are therefore created at the start, even if nothing is near yet.
- Tree pictures looked up to 3 times brighter than the models by day and equal at night: models shade themselves, pictures do not. Direct light on pictures is now reduced, more at the bottom.
- Crash detection: a visible page leaves a mark in local storage and holds a web lock. Closing, reloading and hiding remove the mark. If the mark is there and nobody holds the lock, the last visit crashed. Tested with a real renderer crash (`chrome://crash`).
- Below the screen's rate, frame times say nothing about headroom. The governor therefore tries a better level after 8 s and doubles that time whenever it was too much. If nothing helps (30 fps in low power mode) it returns to the full picture.

## The 10 % of walls that were more than 1,8 m off
- My first guess, party walls between houses, was wrong (5 of 2 161 walls).
- 1 270 of the 2 161 lie entirely below ground: basements in the 3D models. The check counted them, nobody can see them. It now skips them.
- 251 belong to buildings that are not in the cadastral survey (40 buildings, for example at 916, -950). Not checked which source is right.
- 640 are left, 608 of them inside the outline. For 437 the laser surface shows a step of more than 1,5 m, so they are setbacks. 171 show no step; those walls are inside the building under one roof. 32 lie outside.
- Conclusion: nothing to fix in the map data.

## Checks
- `tools/check.cjs` has new groups: load limits for each mode at 14 places by day and night, modes and crashes, frame rate control on made-up devices, day to night without new shaders, benchmark.
- Still not measured: frame rate on real devices. The view from above in Fallback has 466 000 triangles and 133 draw calls, more than its limit for the 14 places. This matters for the helicopter.

# Phase 3: physics and collisions (28.12.2026)

## First benchmark from a real device
- A laptop with an Apple chip: all four modes at 60 fps, High at 2903 x 1722.
- The speed test gave 91 626, far too much. It was exactly 8 192 pictures in 12 ms: the chip skips pictures that the next one covers. The test pictures are now blended, so all of them have to be drawn. Phones choose their mode by this number, so every iPhone would have passed.

## Engine
- Rapier 0.21.0, the compat build with the WebAssembly inside the script, 1,65 MB compressed.
- All houses are 181 572 triangles; building the shapes takes 0,12 s in total. The engine's height field differs from the game's own terrain function by at most 0,1 mm.
- 28 000 small shapes cost 3 ms per step even when nothing moves, so they exist only near the player.

## Traps in the engine
- A step of length 0 makes new shapes visible to rays, but if three or more bodies are removed right after it, the next step stops with `unreachable`. After that the engine is dead. A step of 1 ms works. If the engine still fails, the page now reloads at the same place.
- A new body has no mass before its first step unless `recomputeMassPropertiesFromColliders` is called. The wheel forces are then divided by zero and everything becomes NaN.
- Every new body wakes up in its first step, even with `setSleeping(true)`, and so does everything that touches a new or removed shape. Sending parked cars back to sleep was not enough: 178 of 1 442 shifted, because many stand partly in a tree, a hedge or each other in the source data. Now they are fixed bodies and become movable when something is about to touch them: 0 of 1 546.
- The character controller takes a wall you slide down for ground, so you sank at 0,16 m/s instead of falling. A ball cast downwards now decides.
- It also carries you on kinematic bodies, but only in about every other step. On trains the player is moved by hand.
- For rays against triangles, `featureId` is 0 for the front and 1 for the back. That tells whether you are inside a house: walls all around that show their back, and a roof above.

## Climbing
- I first tested with the player standing still beside the wall: 19 of 179 houses. Walking up to it first: 167 of 180.
- The rest got stuck below sloping eaves. The way over the edge now also tries going down a little first. 197 of 200.
- Survey of 7 989 walls: 75 % lead straight up or past eaves of at most 1,2 m, 5 % up to 2 m, 20 % end under something wider.

## Traffic
- Junctions only a few metres apart have to count as one, or a car waits in the middle of the next junction.
- On a divided road both carriageways are 13 m wide in the data, so lanes at a quarter of the width overlapped. Lanes are now at most 1,9 m from the middle.
- Cars go around what blocks their lane, through the other lane if nobody is coming.
- A car that wanted to drive on after a crash was compared with its old speed in the same step and counted as hit again, forever.
- Pedestrians with no room on either side leap into the nearest doorway.

## Mistakes in my own checks
- The outline on the map is not always where the wall is: up to a few metres off, and under canopies there is none. Checks now aim at the wall in the model.
- "Pedestrian touched" counted people 1,6 m beside the car, because the car's height was passed as the person's length.
- Bins that seemed to stay upright were in the air when measured.

## Checks
- New or rewritten groups: walk, solid (walls, trunks and posts, on foot and at 100 km/h), roofs (also trains and car roofs), climb, drive, crash, traffic (10 minutes at three places in total).
- 0 to 50 km/h in 4,0 s, 50 to 0 in 10,3 m.
- Not testable here: how it feels.

# Phase 4: helicopter and parachute (28.12.2026)

## Second benchmark from the laptop
- With physics: all four modes at 60 fps, physics 0 to 1 ms per picture, speed test 1 432 instead of 91 626. The automatic choice is now High.
- Still no result from a phone.

## The view from above
- Distances for detail were measured on the map, so from 600 m up the full tree models right below were still drawn. Fallback had 470 000 triangles, now at most 394 000.
- The distant hills cost too much in Fallback until their grid got coarser (200 m), and the wide shadow may cover at most 240 m there.
- Trees need a second picture taken from above. Seen from the side only, they were upright cards.
- The black band along the railway was not the tracks but the contact wires, always at least one pixel wide. They now fade out with distance.
- The engine applies gravity in smaller steps than I corrected for, so the helicopter crept up at 6 cm/s. It now has no gravity while the rotor carries it.

## Flying
- 0 to 200 km/h in 6,3 s, stops within 176 m, hovers within 0,4 cm. At the edge of the map it never came closer than 19 m to the limit.
- Hits: 38 simple test flights beforehand left it upright in 17 cases. What helped was pushing it away from the wall for a moment, and a strong pull upright.
- The rare bad cases were all the same: rotor or tail caught between walls or below an eave. While it slips out only the cabin is solid, and after three failed attempts it is lifted above the roofs. Of about 1 000 hits per round at most a few in 1 000 take longer than 3 s to get upright.
- The order of the houses differs on every load, so a fixed seed still gives new cases. I ran the checks with up to five seeds.

## The empty helicopter
- It looks for a flat place within 96 m, first on the ground, then on roofs.
- It hovered forever in three situations: the place was closer to the edge of the map than it can fly; its 6 m tail hung on a thin wall next to the place, it freed itself and went back; it came to rest on a sloping roof. It now remembers places that did not work.
- A train pushed it along in front of its nose. Trains now throw it to the side.

## Parachute
- 100 jumps per round, none ends in a house or below the ground, and all land at 9 m/s or less.
- It first looked only straight down before opening by itself. With 40 m/s sideways that ended in a hillside at 27 m/s, so it also looks 3 s ahead along the path.

## Mistakes in my own checks
- "A car carries you on its roof" failed about once in 25 rides, on the published version as well: the check dropped the player from 0,8 m, and an accelerating car drove away below.
- Low test flights at parked cars were placed so low that the helicopter counted as parked and never took off.
- 60 pictures requested in a row blocked the software renderer for over 30 s. The camera is now moved without drawing.

## Checks
- New groups: fly, land, bump (200 hits), chute, rail, buttons (phone buttons only), air (changing the mode in mid-air). The load limits are also measured from 60, 150, 300 and 600 m.
- Physics per step while flying across the map: 0,3 ms, slowest 1 % at most 1,0 ms (High, headless browser).
- Not testable here: how flying feels. The values are at the top of `js/heli.js` and `js/chute.js`.

# Phase 5: the kiosk (28.12.2026)

## First benchmark from a phone (iPhone 18 Pro)
- Speed test 2 291, far above the limit of 400 for the automatic choice, so the limit stays. All four modes ran, High with 257 MB.
- 60 fps nearly everywhere in Laptop, 54,6 from above. High drops to 44,6 from above and 50,5 in Hegetsbergstrasse.
- Short stutters at the station, mostly at night: slowest 1 % at 14 fps in Laptop, 23 in Fallback. My guess: the phone finishes a shader only when something is drawn with it for the first time.
- Every shader is now drawn once with one triangle, this half of the day while loading, the other half a few per picture right after. In the software renderer the first picture at night takes 922 instead of 2 105 ms (Laptop) and 707 instead of 1 425 ms (Fallback). What remains is the light of the sky. Whether it helps on the phone only the next benchmark can show.

## Opening a building
- The pavilion counted as one building with the outline of its roof, 34,7 x 12,7 m. Only 19,4 x 9,7 m of it have walls. The rest is a covered place that was treated as "inside" and could not be used. The walls in swissBUILDINGS3D are the better outline here.
- The ground inside is level within 7 cm. The floor lies 2 cm above its highest point.
- Walls, floor and furniture as single blocks: on them the walker stood still in 16 % of the steps. As one shape made of triangles 0,7 %. A second try 2 cm higher removes the rest.
- That second try was wrong at first: whoever pressed against a wall below a ceiling was lifted 2 cm per step without a test, and ended up on top of the ceiling. The check for the distance of the camera found it. The lift is a tested movement now.
- Ceiling, door frame and menu board stop the head 16 cm earlier than they look, or the eyes would come closer than the 20 cm the camera needs.
- Behind the counter you cannot climb back over the front, because the menu board hangs above it. The side towards the window works.

## Load
- The kiosk has 22 942 triangles plus three figures, about 30 000 with shadows (6 draw calls). I had planned 15 000. In Fallback about 6 000.
- Phones were at 197 of 200 draw calls before. Shadows of garden walls now appear only nearby on phones and not at all in Fallback, and things that stay out of the wide shadow no longer cost a draw call there. Phone Pro is at 196 to 197 now, with the kiosk.
- Fallback leaves out helicopters farther away than 450 m, where they are a few pixels.
- Points in front of and inside the kiosk are now part of the load check. In Fallback one of them was above the limit even before this phase, because only the map places were measured.

## Checks
- New groups: kiosk (200 ways in and out at 60 and 20 pictures per second, 300 map jumps into the room), smash (24 cars at 100 km/h and 12 helicopter flights against the front), shop (walk in, buy everything and leave with the buttons on the screen only).
- With coffee at 34 km/h the door is open in time.
- "People leap out of your way" failed once: a car touched one pedestrian at the hospital. Repeated on the published and on the new version: 0 of 635 and 0 of 644. The code for pedestrians did not change, so I take it for a rare case that was there before.
- Not testable here: the sounds, how it feels, and the iPhone.

## Mistakes in my own checks
- The walks from the inside started behind shelves, so only 81 of 200 passed the door.
- One slow step counted as waiting at the door. The time for the whole way is what matters.

# Phase 6a: bridges and underpasses (29.12.2026)

## Second benchmark from the iPhone 18 Pro
- The slowest 1 % at the station at night went from 14 to 45 fps in Laptop and from 23 to 38 in Fallback, so drawing every shader beforehand helped.
- The speed test showed 716 instead of 2 291 and High fell from 60 to 39 fps at night. The phone was probably warm or saving power, so the averages can't be compared.
- Phone Pro was ended by the browser, although Laptop and High need more memory and ran. My guess: Safari still held the memory of the mode before. The page now gives everything back before it changes the mode, and a mode that was ended gets a second try. Only the next benchmark can show whether that helps.

## More than one height at a place
- Until now the whole game asked "how high is the ground here". It now asks "how high is it for something at this height", with a reach of 1,2 m upwards. Walking, cars, traffic, pedestrians, parachute, helicopter and the rescue functions use it.
- The engine's height grid can't have holes. Where there are openings, a block of 128 m is a shape made of triangles instead.
- Points exactly on an edge belonged to no triangle and fell through. Neighbouring triangles now overlap by 12 mm in the question, not in the picture.
- From afar the openings stay closed with lids. That saves load and nobody can see it.

## Bridges
- 27 of the surveyed bridges are built. 15 of them leave more than 1,85 m of room below. Left out are a boardwalk, small crossings at ground level, railway bridges and pipes.
- The laser scan shows trees and lorries on decks. The deck is fitted to both ends and to the lower part of the scan, in strips across the bridge.
- The terrain has no bridges, so it slopes down towards the stream before the bridge starts. Bridge ends are fitted to it over a few metres. A footbridge that would end in the air gets a ramp, except where it leads to a house door.
- Pictures at dusk showed bright lines on the road at both ends of a bridge: the deck ended a few centimetres above the ground, and the low sun lit the end face. The deck now takes exactly the height of the ground where the two meet (1,2 cm above it), fading out over 3 m, and uses the same triangles as the ground there. At the corners, where the embankment drops away, up to 20 cm remain.
- The ground colours come from a map seen from above, so the stream was painted onto the bridges. Decks carry a mark now: no water and no ballast, what is not road is pavement.
- *Bruno-Schmid-Weg* can't be crossed: a small house stands on that bridge, in reality too.
- 49 of 65 bus shelters from OpenStreetMap stood on the road, 40 of them in the lane. Cars got stuck at them on the bridge in *Zentralstrasse*. They stand at the roadside now; one had no room and is gone.

## Underpasses
- Outlines, side walls and every step edge are surveyed. Depth is not. I calculated it from the ground above and the number of steps, mostly 13 to 17 cm each.
- The comparison with the laser scan came late and was worth it: at *Bahnhofstrasse* all three landings were about 22 cm too low, because the steps below a landing are higher than those above. *Zürichstrasse* was right to within 12 cm with the same method. The two at the station are under roofs and can't be checked.
- One surveyed stair of the eastern station underpass leads into the station building. It ends at a closed door here.
- One shape for all five, sorted from east to west, so that one draw call with a range is enough for those nearby.
- Light is calculated for every corner: lamps, sky through the openings, light thrown back once. One trap: corners a little below the floor saw the sky past it, and bright stains appeared. Corners are moved only after the calculation.
- Garden walls, hedges, platforms and houses reach into the ground and into the passages. They are cut there. A platform with a stair in it became a shape with holes.

## Gaps
- Bright dots along the edges of walls and floors: two surfaces that meet without sharing their corners. Walls now reach 1,5 cm behind floor and ceiling.
- While looking for those I found real holes at the tops of stairs, where the ground outside is higher or lower than the last step. Single pictures don't find such things. The check group *gaps* now looks down from every place around the openings (828 pictures) with a pink background and counts pink pixels. The worst picture had 925 of 16 000, now it is 10, single dots on far edges.
- The height next to the pieces was off by up to 5 mm, because heights carry a mark for grass in the last digit. Drawn ground is rounded to whole centimetres now.

## Load
- The underpasses take 1 draw call in Fallback and 2 in the other modes (one of them for the shadow). Triangles at once: at most 5 031 in Fallback, 14 652 on phones, 23 128 in Laptop, where both station underpasses can be in range and count twice because of the shadow. I had planned 15 000. The limits of the modes did not change and all of them are kept.
- Railings, edges and undersides of bridges are part of the garden walls of each map piece and need no draw calls of their own.
- Fallback was above its limit at first (121 calls), because the new map place in the underpass is measured too. In a covered passage it now draws the town only up to 300 m; nobody can see farther from there.
- `levels.bin` has 632 kB.

## Late shaders
- All shadows share one material in three.js. Its shader depends on the side of the surface, on single or repeated objects and on the number of lights in the picture *before*. With underpasses a new combination appeared while walking. Every combination is drawn once while loading now (36 ms).

## Checks
- New groups: under (every entrance to every other one, walking and running, at 60 and 20 pictures per second), tunnel (*Dammstrasse* by car at 30 to 100 km/h, traffic, trains above, no holes in the ground above, map jumps), bridges (8 road bridges by car, 26 bridges on foot, traffic, fast cars against the railings), gaps. air also changes the mode in an underpass.
- `check_precision.py` compares every bridge and every open stair and ramp with the laser scan.
- Not testable here: whether Phone Pro survives on the iPhone, sounds, and how it feels.

## Mistakes in my own checks
- "Closed" at *Bruno-Schmid-Weg* counted as an error until I looked at the laser scan.
- The first comparison with the scan measured stairs in the middle of each field, but the scan keeps the highest point of every half metre. That alone makes 12 cm on stairs.
- The group solid once took the end of a footbridge for a house wall. The bridge leads to a house door, and whoever stands on it walks above the point where the check looked. The walker did stop 30 cm in front of the real wall.

# Phase 7: from a town to walk through to a game (30.12.2026)

The request: refine it until it looks and feels like a big open world game. Three things were missing: a picture that looks filmed, a town that lives, and something to do.

## Picture
- Everything is drawn into a buffer with a wide range of brightness first. Then come contact shadows, light shafts, reflections on wet ground, glare, an exposure that adapts like an eye, film-like colours, and smoothing (`js/post.js`). Phones get only glare and exposure, Fallback gets none of it.
- Sky, clouds and haze are calculated (`js/sky.js`), clouds throw moving shadows. The same sky lights the shadows, so an evening is warm everywhere at once.
- Streets, facades, roofs, grass, trees, cars and people were all made anew, still without any downloaded model or picture.
- **The most useful mistake:** on phones the picture was milky, but only on the real screen. The last step wrote a brightness value into the transparency of the canvas, where the desktop modes keep it for smoothing. The light page behind shone through. Copies of the canvas looked fine, only screenshots showed it. Fallback had the same with wet streets. The check group *opaque* now looks at the transparency of every pixel.
- Headlights had black dots in the middle: values too large for the buffer. They are limited now.
- Blurred backgrounds behind the texts (CSS `backdrop-filter`) made screenshots time out, because the browser has to blur the whole 3D picture for every frame. Removed.

## Town
- Seven kinds of weather that follow each other, a day that takes about 70 minutes, wet streets that dry again, lightning and thunder that arrives as late as sound does.
- Rain stops under roofs: a small map around the player holds the height of the first thing above the ground, filled with a few rays per picture.
- Pigeons, crows and swifts, church bells, birdsong by day, crickets at night, and four radio stations. All sounds and all music are calculated while playing (`js/audio.js`, `js/music.js`). I could not listen to any of it here.
- Lamp posts, signs, letter boxes and hydrants give way to a car (`js/breaks.js`). This was not planned: a driver that I wrote to test the races kept stopping dead at thin signs, and that felt wrong for a game.

## Game
- Ten tasks tell one story, "The Silent Bell" (`js/story.js` has the texts and places, `js/play.js` runs them). Also races, taxi rides, 30 little bells, speed cameras, short talks with passers-by, routes on the map, a photo mode, and a saved game.
- Every task is a list of steps of 12 kinds, so a new task needs no new code.
- The route finder first took narrow lanes with parked cars. Now a lane counts 1,9 times its length.
- First places for race gates forced a U-turn in the middle of the street. A small search moved them: same area, wide road, nobody turns round. The medal times follow from the length: gold is an average of 61 km/h, silver 50, bronze 38.

## Checks
- A helper plays all ten tasks from start to end and is paid exactly what it should be. It is put in the right places, so it proves that every step can be completed, not that the times are fair.
- For the times I wrote a plain driver that steers with the same keys as a player. It gets through *Hospital Hill* in 65 to 71 s and *North Run* in 128 to 140 s. On the two other courses it gets caught on a thin fir at the kerb that a person would drive around. So a second check sweeps a car-sized shape along every route: 3 122 places, none blocked.
- Mistakes in my checks again: a comment in the middle of a line cut off the rest of the file, a lamp that an earlier test car had knocked over was missing in the next test, and a man who stepped aside for a parked car was looked for in the wrong place.
- I started nine browsers at once on four processor cores. The results were right, but it took longer than running them in order.

## The last look with my own eyes
All checks were green, and pictures of places I had not looked at yet still showed these faults:
- After *Try again* a task stayed failed for good when its time had run out: it counted as running again at once, but the clock was only set in the dark of the fade, so it failed a second time in between. Only a run of the page as players get it, without test mode, showed this. The check had caused the failure by hand and stood still during the fade. Now the clock runs out for real there.
- *Try again* and *Leave it* did nothing when clicked, only the keys worked. The check used the function behind them, now it clicks.
- All sheets of the cars were wound inwards. So the windows were thrown away from outside and seen from inside as haze. After turning them round, the inside of roof and doors got a dark lining.
- Pigeons were white: a replaced shader line had carried their colour.
- At the end of the story the display came back in the middle of the fireworks. They were also tiny, too high and white. They have their own set of sparks now.
- A passer-by next to the following camera filled the picture with one hand. People closer than 95 cm to that camera are left out.
- The ground in front of the kiosk, where everyone starts, looked wavy. The survey has a step of 45 cm there and the grid has 2 m. The nodes between are now averaged until they form an even slope.
- Phones had no way to the taxi, the radio and out of a conversation.
- Texts told people without a keyboard to press J.
- Screenshots that time out were not a fault this time: software drawing falls behind when a test asks for 14 pictures in a row.
- Five long retaining walls around the castle and the church had wooden planks and roof tiles, because the survey lists them as buildings. Whatever is more than 14 times as long as wide is a stone wall now.

## Load
- Highest values now: High 242 draw calls, 1 799 000 triangles, 314 MB; Laptop 225, 1 156 000, 198 MB; Phone Pro 195, 788 000, 126 MB; Fallback 109, 390 000, 64 MB. The new leaves, cars and people cost the most, so grass, near trees and near cars were cut by a few percent to stay within the limits.
- The rules of the game (tasks, marks, routes) take 0,17 ms per picture here.
- What the picture steps cost on a real graphics card is unknown. Software drawing says nothing about that.

# Phase 8: what a person saw while playing (30.12.2026)

The new version was played on a real computer for the first time. All my checks had been green, and six things were wrong. Each one has a check now (`tools/check_looks.cjs`, group *looks*).

## Hollow buildings
- My own mistake. The rule for retaining walls ("much longer than wide") mixed up the simple and the double area, so it hit 32 buildings instead of 5. One of them is the station building on the square. It had lost its facade and its roof.
- The rule now also asks for a width below 1,3 m. That leaves the 5 walls it was meant for, out of 4 116 buildings.
- While looking at that building I also found a brown grid in dark windows and shop windows full of coloured blocks. Windows now show the shade of the opposite side of the street, and shop windows differ: shelves, a plain room, a frosted band or a blind.

## Wheels
- One sign in the shader was wrong. The car itself steered correctly, only its front wheels were drawn turned to the other side. The check looks at the car from below and measures the angle of the two front wheels.

## The edge in the grass
- The tufts all ended at the same distance, and they had a different colour than the ground behind them. Now there are two rings, fine tufts close by and coarser ones three times as far. Every tuft has its own distance where it is gone, and tufts and ground get their colour from the same formula.
- The blur of fast movement also started within a short distance. It starts more gently now.

## Trees
- Crowns were made for parks. They are slimmer now, and each one gets the width that fits: up to the kerb and up to the wall of the next house. Only high crowns reach a little over the street.
- 386 trunks stood on the street itself, because the survey sees crowns from above and the streets on the map have rounded widths. They moved to the verge, together with those right beside a street: 1 832 trees, by 0,9 m in the middle and by more than 3 m in 5 % of the cases. 17 are left on a street where no better place was found.

## Something that appears and disappears
Nobody could tell me what exactly it was, so I looked for everything that flickers. Three tools helped: rows of consecutive pictures, the same view drawn twice from places 3 mm apart, and a search for colour values that are no numbers. What came out:
- **Whole facades that broke up into noise.** The shader works out for each pixel how many windows fit on the wall. The length of the wall arrives at every pixel with a tiny error. On a wall of 11,50 m the result is exactly 4, and with the error it is 3 or 4 from pixel to pixel, different with every step. 152 buildings had such walls, about 15 300 m². Lengths are rounded to whole centimetres first now. In front of such walls a step of 1 mm changed up to 21 % of the pixels, now 0,8 %. This is my best guess for what was seen.
- **Dashes on the white side wall of the kiosk.** The floor inside was laid out for right angles, but the building has none. Its edge came up to 6 cm through the wall.
- **Hairline gaps at the corners of houses,** where walls of different height meet. Walls reach 13 mm past their end there.
- **Birds that jumped.** All of them moved with the player in steps of 130 m, at once. Now each one keeps its place and shrinks to nothing far away before it changes sides.
- **Heads in front of the camera.** Passers-by step back when you walk into them.
- Slats of distant shutters shimmered. They fade out earlier.
- An invalid colour (0/0) would spread through the glare as a flash. I found none in 187 views, but they are caught now. The check puts a broken surface into the picture on purpose.

## Photo mode
- The mouse is free as soon as the photo mode opens, dragging turns the camera, and looks and focus are buttons. The browser itself uses Escape to free the mouse, and the same key press closed the photo mode. That press is ignored now.
- The blur was wrong as well: it made everything soft that was not close to the exact focus distance, also far houses behind each other. It follows the rule of a real lens now, and people can be focused on.

## Mistakes in my checks
- The check for walls that stop a walker took the inner corner of an L-shaped shed for a hole. It asks now whether there is a wall where the walker actually is.
- Random routes: some places at the edge of the map have a stream or the railway between them, so a route 6 times as long as the straight line is right. The check now allows 1 % of such cases and always takes the same places.
- One time limit failed only because four browsers were running at once. Alone it needs a third of the limit.
- What I should have done earlier: compare pictures of the same places before and after a change. Most of these faults were visible in pictures, none of them in numbers.

## The edge in the wood (30.12.2026)
- Feedback after the second round: the edge in the grass is gone, but the same thing happens with the trees. Far ones are simple, and when you come closer they flip into the good version. In the helicopter the edge runs over the wood in front of you.
- **Cause.** Far trees were two crossed pictures with their own rules for light. Measured with single trees, front light was right, but against the light a far tree was 50 % brighter than its model and a fir lost up to half of its area. Far trees also threw no shadow. All trees within 72 m changed at once, every 5 m of the way.
- **What I did instead** (`js/distant.js`). While loading, each kind is photographed from 36 sides (49 in High, 25 on phones), with colour, direction of the surface and shade. A far tree is one card that turns to you and mixes the three nearest photographs, mostly the nearest. It is lit by the same rules as the model.
- **Every tree has its own distance** at which it changes, between 64 and 100 % of the range, and takes the last 16 % of it for the change, pixel by pixel.
- **Shadows.** The cards throw them too, so a wood is dark inside at any distance and the edge of the wood has its shadow on the meadow. The own shadow of a crown comes from the length of the way through an egg-shaped crown. A shadow map with a flat card in it would cut the crown in two.

What went wrong on the way:
- three.js draws the back of things into a shadow map. A card has none, so there was no shadow at first.
- The card stands in the shadow map as a plane through the middle of the tree. The lower half of each fir was behind its own plane and black. The point that asks the shadow map now lies in front of that plane.
- Shadows of neighbours were straight cuts across flat cards. They are looked up on the round surface of the crown now.
- The views were spread evenly over half a globe that is as stretched as the tree. For a fir the first view above the horizon was from about 55 degrees up. Now it is from about 12, for the others from about 20.
- I compared trees at twice the size they have on the screen, and all was fine. At their real size the model is darker, because contact shadows between leaves are as large as the leaves there. The numbers in `GAIN` come from trees at their real size.
- The first shader of the cards passed 17 packets of numbers from the corners to the pixels. WebGL promises 15, and many Android phones have no more. All far trees would have been missing there, and here nothing would have shown it, because this browser allows 31. It is 12 now, and the new check group *limits* counts packets and pictures for all shaders.
- Found by the older check for birds, 6 times in 27 passes: a pigeon that had been scared up could be 60 m from its square and still in sight when the whole flock moved to the next square. Each pigeon decides for itself now.
- One of eleven runs of the crash check failed: a car leaned at the roadside and was not back on the street after 45 seconds. 9 more runs with the old and 9 with the new version were good, so it is rare and not new.
- Drawing the wood took about 30 % longer than before (software drawing, but the share of work per pixel is similar on a graphics card). Now near trees are drawn first, so that hidden ones cost nothing, photographs with almost no share are not read, and gaps between leaves are not lit.
- Phone Pro was over its limit for triangles: 19 000 cards three times per picture. Now each step gets only the trees it can see, at most 6 500 in the picture, and all modes draw less than before.

Measured, 1280 x 720 or smaller, Laptop:

| | before | now |
|---|---|---|
| Brightness against the light, picture compared with model (broadleaf) | 1,5 | 1,05 |
| Pixels of a view over the wood that change at one stroke | 0,71 % | 0,17 % |
| Work of the processor per picture in fast flight | 0,01 ms | 0,1 ms |
| Time for a picture, software drawing, 480 x 270: over the wood, meadow with the edge of the wood, street | 1,9 s, 1,3 s, 1,0 s | 2,1 s, 1,2 s, 1,0 s |
| Triangles, at most (High, Laptop, Phone Pro, Fallback) | 1 933 000, 1 164 000, 791 000, 397 000 | 1 826 000, 1 069 000, 732 000, 360 000 |
| Graphics memory (same order) | 308, 191, 119, 65 MB | 330, 196, 122, 65 MB |

New check group *trees*: flies through the wood at 250 km/h and looks for trees that are missing for a moment, compares picture and model of each kind in three directions of light, and makes sure that the trees left out are not missed. A fir is still the weakest of the four: against the light its picture has 21 % less area than its model.

## Light of other cars, parked cars, name (30.12.2026)
Feedback after the third round, with a picture taken at night on the station square: a very bright bar across the road at the far end of the light of other cars, too many cars on the square, and a new name.

**The bright bar.** The light of other cars on the road is a flat patch with a formula, your own car and the helicopter have real lamps. That is why only the others had the fault.
- The formula has `pow(1.-u.x,1.6)`, and `u.x` runs from 0 at the car to 1 at the end. With smooth edges a pixel at the rim can get a value a little above 1 (measured: up to 1,033, and never above 1 without smooth edges). A power of a negative number is undefined, and many graphics cards answer "not a number".
- The last step of the picture had a net for such pixels since the second round. But the glare reads the picture earlier and takes `min(colour, 60)`, which makes the full 60 of "not a number". So a line one pixel thin became a bar. The blur while driving did the same.
- Fixed at the source, and glare, blur, reflections and lens have the net now too.
- The patch was also far too bright. It painted road and shoes white. It is now about as bright as the light of your own car.
- **Why I had never seen it:** the software that draws here gives a harmless number at this place. `tools/strict.js` now makes every shader answer "not a number" wherever a card may do so. With it the old version shows the bar here as well.
- My first check on it was wrong again. It found nothing in the old version either, because this software makes a huge number (32 752) of "not a number" when it adds light. The check now counts impossible brightness too. In the old version it finds the fault at night and in the rain, in the new one nothing.

**Parked cars.** I compared them with the aerial photos of 2019, 2022 and 2025.
- The survey has a strip for parking on the square. Most of it is narrow bays for motorbikes. OpenStreetMap has a wide area tagged as a *lane* there as well, and I had filled it with cars across the street. So the two rows also stood in each other.
- In the photos cars always stand along the street there. Now there are 4 instead of 21 between the station and the bakery.
- The same mistake elsewhere: I had ignored what OpenStreetMap says about its areas. 146 cars stood on the grass of the park at the hospital, because the garage below it is drawn as an area.
- `tools/parking.py` reads the tags now: underground and multi-storey means no cars, *lane* and *parallel* mean along the street, and no more cars than places. Surveyed car parks were right as they were: from a depth of 4,4 m on, people really park across.
- Cars that stood in the way of traffic move over by up to 1 m or are left out. Traffic used to drive through them.
- 3 555 cars before, 3 288 now, and 3 201 of them stand where they stood. All other map data is the same, byte by byte.

| | before | now |
|---|---|---|
| Parked cars that stand in another one | 54 | 0 |
| Parked cars in the way of traffic | 144 | 0 |
| Cars on the square towards the bakery, of them across the street | 21, 13 | 4, 0 |

**Name.** "GTA Uster City" was the idea. GTA is a registered trade mark and this page is public, so the game is called *Grand Tour: Uster City* now. The address stays the same.

New check groups: *parked* (reads the map itself), *strict_day*, *strict_dull* and *strict_night*.

# Phase 9: the rest of the town and the Greifensee (31.12.2026)

- Request: add the missing parts, above all Herracher along Sulzbacherstrasse, Nossikon, Niederuster with the whole west, and the Greifensee, reached by Seeweg, with harbour, restaurant and Strandbad.
- Decided together: town and lakeside without the villages farther away (4,6 x 3,6 km instead of 2,6 x 2,6 km of data), and on the lake only swimming. Boats are scenery.

**Data**
- `tools/frame.py` now holds the frame once, and every script asks it which tiles it needs. 63 pieces instead of 25. The old pieces kept their pictures and only got new numbers (`c_0_0` is `c_3_0` now).
- `build_world.py` used to draw random numbers one after the other. A larger map would have moved every parked car of the old town. Now each number belongs to a place. House colours changed once because of that and stay from now on. Compared with the published map, 4 114 of 4 116 buildings are the same; the other two are open shelters.
- The terrain is two files, because one would be larger than 2 MB.
- 22 more bridges and jetties were found by the same rules as before and compared with the laser scan. 34 bridges and all 9 jetties could be compared.

**Lake**
- Outline and level come from the survey: 28,85 m below the station. The surface is one shape with the real shore on all sides, so the other shore is seen across real water. No open data has the depth. The bed falls with the distance to the shore, which is invented.
- The surface model shows the water 14 cm above the surveyed level. That offset is taken off when jetties are compared. At the floats of the rowing club the scan shows almost only water, so their height is an estimate.
- Harbour, rafts, boats, loungers, parasols, buoys and birds are one mesh and one set of moving copies (`js/harbour.js`).

**Fitting it into the four modes**
- Walls, roofs and garden walls of all pieces are three drawings now instead of up to 75. Directions of faces are packed into a number that was unused.
- A ray test leaves out walls that nobody can see: 5 633 of 68 131, for example between two halves of a double house.
- Ground that you have left is given back earlier. That was what grew while moving around, by 3 MB.
- In Fallback, shadows fade out from 260 to 420 m above the ground. They only covered a patch in the middle of the picture, for 50 000 triangles.

What went wrong on the way:
- From the air, Fallback showed a dark band between the end of the town and the horizon. The published version has it too. The sky below the horizon has the colour of the haze there now.
- On *Hohle Gasse* the line for the traffic ran 0,7 m beside the middle of a narrow bridge, and cars fell into the stream. The script moves such lines now.
- At the end of some road bridges the laser saw the bank of the stream, which left a hollow of up to 27 cm in the road. They are filled.
- A quay wall north of the Strandbad stood 1,5 m too high, because its height was taken from the trees above it. Walls at the shore are 30 cm high at most.
- The jetty of the boathouse ended at a wall. It has a doorway now.
- The Seerestaurant looked like a row of garages, because it got the shutters of a shop front. It has a facade of its own: timber, glass from floor to ceiling, tables and lamps inside.
- The shadow of the raft lay on the bed, 5 m down, as sharp as on land. Shadows on the bed fade with the depth now.
- A helicopter that a train had pushed off the track could lean against something for good. After three tries it moves to the nearest free place.
- A car that came back from the lake sometimes rolled in again. It now needs a flat dry place with room around it.

**Checks**
- New groups: *lake* (Seeweg to the harbour on foot, every jetty both ways, in and out of the water at 27 places, nobody can stand below the surface, no jump on the map ends in the water), *water* (cars, helicopters, parachute, ten minutes at random around the harbour) and *quarters* (ways to all new places, traffic there, Sulzbacherstrasse to the edge of the map and back).
- The limits for drawing and memory are measured at the new places and above the lake too.
- Two older checks got new numbers because the map is larger: 14 road bridges instead of 8, and trees that reach more than 1,3 m over a street were allowed to be 1,5 % instead of 1 %. That second change was the easy way out, see below.
- `check_precision.py` meets all its targets. Not tested, because it can't be done here: how it feels to swim, how the lake sounds, and the frame rate on real devices.

**Put together with the other changes of 30.12.2026**
- The larger map was started from the version before the section *Light of other cars, parked cars, name*. Only a test merge at the very end showed that both had changed the same files. Next time I look at the main branch before I start and once more before the last checks.
- The code of both is merged. The map can't be merged file by file, so it is built again with the parking rules of `tools/parking.py`: 4 352 parked cars instead of 4 707.
- The larger map showed a gap in these rules. Two cars stood in the way of traffic exactly at the end of a street, where the zone to keep free was cut off straight. The distance to the line cars drive on counts now as well.
- A helicopter that a train had pushed away stopped leaning at 42°, and the game took that for standing. Its limit was 44°, the one in the check 36°. Both are 35° to 36° now.
- New group *strict_lake*: harbour, restaurant, beach and swimming with the strict shaders, by day, at sunset, in the rain and at night.

**Two sessions, one wish**
- Another session had built the same extension at the same time (pull request 13). Both used the same frame and the same pieces, 163 of the changed files are the same byte by byte. The branches can't be merged: 96 map files differ, and both have their own lake. So I compared them line by line and took over by hand what was better there:
  - Trees right at a kerb may be a little narrower (42 instead of 46 %). With that the old limit of 1 % for crowns over the street holds again: it is 0,75 %. I had raised the limit instead.
  - Large calm and ruffled patches on the lake, and a long path of light towards a low sun. From above my water was plain and dark.
  - A check that drives a car along Seeweg, and one for the buildings at the lake. I had only tested Seeweg on foot.
  - The lake in `check_precision.py`: outline, surface and bed.
  - `trimesh` and `embreex` were missing in the list of Python packages.
- Not taken over: houses and trees that end at 800 to 2 600 m. All house files together are 3,8 MB, and the view over the whole town would be gone.

**Dark stripes, an old fault**
- Comparing the pictures of both versions showed faint horizontal stripes on water, meadows and asphalt. They were in both, and in the published version as well.
- I switched off one step of the picture after the other. It was the contact shadows. They are calculated at half size, so each of their points lies exactly between two pixels of the depth picture. Rounding took the upper one in some rows and the lower one in others, and those rows got half the light (0,53 instead of 0,99).
- My first fix was wrong: no stripes any more, but flat water was dark everywhere (0,69). Now every point is calculated in the middle of a pixel, and what lies in the plane of a surface does not shade it. On the lake the rows differ by 0,002 instead of 0,13.
- The reflections on wet streets start from the same kind of point and got the same fix.
- The models of near trees became a little brighter by this, so the light through the needles of far firs had to be measured again. New check group *stripes*.
- All 55 check groups passed in one complete run on the final code, 22 minutes on four processor cores.

# Phase 10: smooth on the phone (31.12.2026)

- Occasion: benchmarks of a person on a computer with an Apple chip (all modes 58 to 60 fps) and on an iPhone 18 Pro. Average over the seven places:

| Mode | before the new look | with it | with the larger map |
|---|---|---|---|
| Fallback | 60 | 60 | 60 |
| Phone Pro | 60 | 55 | 54 |
| Laptop | 59 | 43 | 40 |
| High | 56 | 37 | 54 |

- The larger map did not make it slower, the new look did. The phone also switches between a fast and a slow state (speed test about 2 290 or about 750). High ran last and still faster than Laptop, so it is not simply heat.
- The game started in Fallback on that phone, although Phone Pro held 54 fps.

**Where the time goes**
- Measured by drawing in software, all seven places, sum of the time per picture in Phone Pro at 874 x 402 points: 3 425 ms before the new look, 6 413 ms after it. The ground alone was about half: it read every surface picture (asphalt, gravel, grass, concrete ...) for every point and then used one or two of them.
- Now a surface picture is only read where that surface is, and only as near as its grain can be seen (70 m in Phone Pro). Roofs and walls do the same. 5 224 ms after the first step, which changes nothing in the picture, so Laptop and High got it as well.
- One instead of four samples for this grain in Phone Pro, and the glare in the same small format as the picture: 4 302 ms, a third less than 6 413. In the upright format of a phone, three of the places: 1 457 instead of 2 303 ms.
- Pictures before and after by day, at night, in the rain and at the harbour differ by 0,5 to 1,1 of 255 on average, and part of that is birds and people. Asphalt is a little smoother from about 4 m on.

**Too many triangles**
- The computer showed 802 000 triangles in Phone Pro, the limit is 800 000. My check used a narrower window (16:9) and missed it. In a wide one (2,2:1) it was 827 000, and High was over its limit too (2 009 000).
- Every house piece is 512 m wide, but the sharp shadow map covers some 70 m around the player. So it drew up to four whole pieces for a few houses. The worker sorts the triangles of a piece into 16 parts of 128 m now, and each part is left out when it is not in view. Number and position of all 999 108 corners are exactly the same as before.
- Phone Pro 735 000, High 1 826 000, Laptop 1 080 000, Fallback 295 000, all in the wide window. Finding the visible parts takes 0,6 ms per picture on this machine.

**Choice of mode**
- The test always draws the full resolution. While playing, the game lowers it when needed. Demanding 57 fps in the test from Phone Pro was too strict; 40 are enough. A Fallback stored by the old rule does not count any more.
- The control of the resolution took up to 19 ms per picture for smooth. On a 60 Hz screen that is one late picture in five, so it did nothing on the phone. The limit is 18 ms now, one in eight.

**Benchmark**
- Safari does not tell how long the graphics chip works. New: a few pictures after each place that do not wait for the screen, the speed test repeated at each place, the share of late pictures, and at the end the time without each part of the picture. It is meant to show in the next test what slows this phone down.
- "Without shadows" was slower than "with" in one trial here. Differences of less than about 10 % say nothing in software. The full picture is measured again at the end as a control.

What went wrong on the way:
- My plan said that Phone Pro hardly uses the depth of its picture. Wrong: the haze in the last step reads it in every frame. It stays.
- Drawing the near shadow only in every second frame was an idea as well. It does not help: the frames with shadow would still be late.
- My first measurements were useless. For about 30 frames after loading, the game draws every shader once so that nothing stutters later, and that was included. Now I wait until it is finished.
- A new check compared the corners with `count.town` in `world.json` and failed. That number is the space reserved for them, not the exact count. I compared with the version before instead.
- The camera kept walking while the benchmark compared the parts of the picture, about 14 m on a phone. Found when I read the change once more. It stands still now, and the check fails when it does not.

All 55 check groups passed. The benchmark file and its check were corrected during that run, before their own groups started. Not tested: the frame rate on a phone.

# Phase 11: real small things from open data (31.12.2026)

Chimneys, solar panels, gutters, traffic signs, lines, parking bays, kerbs, cabinets and shrubs, in Laptop and High. All in one new file (`data/details.bin`, 735 kB), the other map files did not change.

**Test on the iPhone 18 Pro with phase 10 (31.12.2026, 19:46)**

| Mode | before | with phase 10 | one picture alone, ms |
|---|---|---|---|
| Fallback | 60 | 60 | 2,5 to 5,0 |
| Phone Pro | 54 | 53 | 7,0 to 9,9 |
| Laptop | 40 | 44 | 8,5 to 35,4 |
| High | 54 | 51 | 17,6 to 20,0 |

- A third less work in Phone Pro did not make it smoother. The new columns show why: one picture takes less than 10 ms when nothing waits for the screen, and there are 16,7. So the graphics chip is not the limit there. Laptop has more to draw and held 56 to 60 fps at the first four places, more than Phone Pro at each of them.
- My guess: with little to do the phone lowers its clock and then misses single pictures. The processor time per picture doubles at the same moment (3 to 6 ms), which fits. It cannot be proved from a web page.
- The slow state came again in the last three places of Laptop (speed test 716 to 1 074 instead of about 2 000), and High, which ran after it, was fast again.
- *late %* showed 0 to 6 %, although 53 fps mean that about every fourth picture came late. This phone has a 120 Hz screen, so a late picture probably comes after 25 ms, and my limit was 25,4. It is a third of a turn now (22 ms).
- Phone Pro does not get the new things yet. `?extras=0.5` switches them on there, so that both can be compared on the phone.

**What the data can do, tried before building**
- Raw laser points (19 to 31 per m²) show chimneys very well, the coarse surface grid does not: it has bumps on 90 % of the roofs with a fire heating and on 83 % of the others. So every chimney here is measured, and the heating register is not needed.
- The register of power plants knows 683 houses with solar panels. The photo of the game does not show them well enough. The summer photo of the canton (2026, 10 cm) does, on 635 of them. A fixed colour for "panel" failed: roofs differ too much. What works is the bluest and darkest part of the roof, as large as the registered power needs.
- My plan was to guess the place on the other houses. I left them out instead.
- Roofs carry a photo in which houses lean by about 1 m, up to 2 m. So the panels are moved onto their picture in the game, otherwise you see them twice.
- On flat roofs the laser sees the raised edges of tilted panels as long boxes. They are recognised and become panels.
- Mapillary knows the kind and place of signs well, but which way they face only roughly. It decides which street a sign belongs to, the side of the road decides the rest. Compared with ten street images: the kind was right in all, the direction within 9 degrees in eight. The other two were a no-parking sign, which stands along the street, and the back one of a pair at a crossing.

**What it costs**
- Time per picture, drawn in software at the seven places, before and after: Laptop 7 596 and 7 624 ms (0,4 % more), High 11 683 and 11 782 ms (0,8 % more), Phone Pro 5 267 and 5 296 ms (0,6 % more, but it draws the same as before, so that is the error of the measurement).
- Laptop was 1 MB over its limit at first (201 of 200 MB). The kerb stones alone took 1,8 MB. They share their corners now, and islands far away leave the graphics memory.

What went wrong on the way:
- 45 panels lay 10 to 20 cm inside the roof, 4 stuck out over an edge. Now each one is set on the roof that the game draws.
- Parking bays were painted on a steep bank at the hospital. Bays on slopes of more than about 12 % are left out.
- Half of the islands were dropped at first because a traffic lane touches them. Now only the touched part stays flat.
- The old check for landings picked a place in the lake, where the helicopter hovers on purpose. The version before fails there too; whether that place is picked depends on the order in which the map pieces arrive. The check leaves out the lake now.
- The first flower beds looked like rows of tiny fir trees. Their leaves are narrower and lean in all directions now.
- Three faults were in my new checks, not in the game: the car did not rise on the kerb (at 40 km/h the springs swallow a small island, so I measure the wheels now), it "got stuck" on trees and a low garden wall behind the island, and the same test counted wheels in the air.

All 59 check groups passed in one complete run on the final code, 16 minutes. Not tested: real devices.

# Phase 12: real facades from street images (1.1.2027)

Wall colour, storeys, windows, shutters, shop fronts and balconies of 372 houses come from Mapillary images now. 27 walls show a photo. 32 direction signs have their real text, 46 poster boards stand at their real places.

**What the images can do, tried before building**
- 627 walls on 440 houses are at least 85 % in view and sharp. Most of them lie along the main roads, where people with a camera drove by.
- Mapillary's own camera position is off by up to some metres. A wall cut out with it shows the neighbour, or half a roof. For a colour and a number of windows that is enough when a person looks at it, for a photo on a wall it is not. So every photo was lined up by hand with an upper and a lower level line; the width comes from the survey. The fit is mostly within 16 cm.
- Further images of the same wall then line up by themselves (SIFT points, 2 to 3 cm). They replace cars, people and poles where they show what is behind.
- Trees cannot be removed that way: every image shows the same branches, and what is left looks like stains. Hence the rule **photos only without trees**. Trees hide at most 2,6 % of a wall here, and those spots were replaced.
- I had planned up to 40 photos. 27 are left: the other candidates have trees in front, or the image is blurred or cut off.
- I had planned about 500 measured houses, 372 are left. The others are too far away, too slanted or too dark to count windows with a good conscience.
- Reading colours by program failed. The same wall is grey-green behind one windscreen and orange in the evening sun. The colours are my reading, only fine-tuned with the measured ones.

**How a photo becomes a wall** (`tools/photo_facades.py`, one line per wall in `tools/photos.json`)
- straighten, cut off roof, sky and street, fill what hides the wall, even out the light, 40 pixels per metre. All photos are one compressed picture (0,8 MB).
- Windows are cut out of the photo and become glass: a reflection, and at night a lit or a dark room, one decision per window. Shop windows keep their photo and shine.
- Walls are longer or shorter than the photo by some centimetres, and the ground in the game is not always where it is in the photo. So the lowest row of a photo goes on down to the street, and a photo that starts higher up fades into the measured wall colour.
- Mapillary's blurred faces and number plates stay blurred. Posters with people are blurred or painted over too.

**What it costs**
- A measured wall needs no extra memory in the shape: two bytes that used to hold random numbers now hold the row of a table. The table has 64 bytes per wall, 300 kB for 4 775 walls.
- Laptop would have gone over its limit of 200 MB. Shop signs, street names and direction signs have three quarters of the sharpness there now, which frees 5 MB. Kiosk and everything else stayed as they were.

**What went wrong on the way**
- 46 walls had lost their shop front: the shader only looked at the ground floor of walls that also have windows above. No check had seen that. I found it when I compared 42 random walls with their street image, two of which were blank in the game. A new check looks at such shop fronts at night.
- 24 walls had the wrong surface, for example ribbed metal on a plastered house. The kind of surface came from the building register, which says what a house is used for, not what it is made of.
- Mapillary says for some cameras that the picture is upside down, and its direction is then turned by half a turn as well. The first list of walls left these images out.
- A photo showed the sign of a shop that has closed, right under the sign of the shop that is there today. The photo starts above it now.
- Filling a gap with a piece of wall from elsewhere repeats every dot in it, which looks like wallpaper. The pieces must be plain, and they are mirrored.
- My trees check first said 9,5 % for one wall. It had counted a tree behind the house, above the roof edge.
- At night every pane of a photo window decided for itself whether it is lit, so half a window was bright and the other half dark. Panes with only a bar between them now count as one window.
- In rain the photo walls got the same dark streaks as the plaster walls, on top of the real ones in the photo. They are weaker on photos and measured walls now.

**Time per picture**, drawn in software at the seven places, two runs each, before and after:

| | Before | Now |
|---|---|---|
| Laptop | 7 739 ms | 7 767 ms (+0,4 %) |
| Phone Pro | 5 398 ms | 5 422 ms (+0,5 %) |
| High | 11 818 ms | 11 833 ms (+0,1 %) |

Two runs of the same version differ by up to 5 %, so this is no measurable difference.

**Phone Pro with the photos** (`?extras=0.5`): 127 MB instead of 124 MB where I measured it, and the limit is 130.

**Checks that depend on chance**
- *roofs* failed in the version before as well, at the same three places. The check looked for the height of a roof before the chimneys of pull request 2 had become solid, and then put the person inside one. It asks in the right order now.
- *climb*, *rail* and *bridges* each failed once in the first run of all groups, and passed on the version before. So I compared both versions with more runs:
  - *climb* (190 of 200 houses are needed): 190 to 195 before, 191 to 196 now, nine runs each. The one bad run had 189. So the check sits right at its limit.
  - *rail*: 144 identical cases each, 4 failed before and 4 now, two of them the same. In about 3 % of the cases the helicopter that a train throws off the track ends up tilted or too close to it. An old weakness of the game.
  - *bridges*: a car was 45 cm too low once, on the deck of *Pfäffikerstrasse*. It did not happen again in four more runs, and I do not know the reason. The next measured house is 530 m away.
  - I left all three as they are.

All 63 check groups (432 single checks) passed in one complete run on the final code, 19 minutes. Not tested: real devices.
