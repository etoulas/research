# Grand Tour: Uster City, an open world game in the real Uster

<!-- AI-GENERATED-NOTE -->
> [!NOTE]
> This is an AI-generated research report. All text and code in this report was created by an LLM (Large Language Model). For more information on how these reports are created, see the [main research repository](https://github.com/etoulas/research).
<!-- /AI-GENERATED-NOTE -->

An open world game in the browser, set in Uster (canton of Zurich): 4,6 x 3,6 km without gaps (you can go up to 94 m before the edge), from Oberuster and Hegetsbergstrasse in the east to Niederuster and the Greifensee in the west, from Winikon in the north to Nossikon and Herracher in the south. Walk, climb, swim, drive, fly, and play a story of ten tasks in streets and between buildings that come from open geodata. Story, characters, vehicles, music and all pictures were made for this game.

**Play:** https://etoulas.github.io/research/uster-3d-world/index.html

![The title screen](preview-title.jpg)
![Zürichstrasse with the real facades](preview-facades.jpg)
![The same shops at night](preview-facades-night.jpg)
![Solar panels and chimneys where they really are](preview-roofs.jpg)
![Signs, stop line and island with kerb](preview-signs.jpg)
![The harbour at the Greifensee](preview-lake.jpg)
![Terrace of the Seerestaurant](preview-restaurant.jpg)
![The Strandbad from the water](preview-strandbad.jpg)
![The harbour from the air, with Niederuster behind it](preview-lake-air.jpg)
![Nossikon](preview-nossikon.jpg)
![Herracher](preview-herracher.jpg)
![Driving through a rainy evening](preview-rain.jpg)
![A talk with Vreni at the station](preview-talk.jpg)
![Evening in the taxi](preview-taxi.jpg)
![Buying a coffee in the kiosk](preview-kiosk.jpg)
![Flying over the town along the railway](preview-air.jpg)
![Over the wood in the helicopter](preview-wood.jpg)
![Uster castle](preview-castle.jpg)
![In the station underpass](preview-underpass.jpg)
![At the wheel](preview-cockpit.jpg)
![A lamp post gives way](preview-crash.jpg)
![Under the parachute above the town](preview-chute.jpg)
![The kiosk at the station square at night](preview-kiosk-night.jpg)
![Traffic on the station square at night](preview-square.jpg)
![Pfäffikerstrasse crosses the motorway cutting](preview-bridge.jpg)
![Hegetsbergstrasse](preview-hegetsberg.jpg)

## Is this an AAA game now?

It borrows as much as a web page can carry: light as in a film, weather, a living town, a story, races, music, a photo mode. It looks and plays far more like a big open world game than before. **It is not on the level of a studio production**, and it can't be: such games have hundreds of people, scanned materials, actors in motion capture suits and tens of gigabytes of data. Here the first picture needs about 15 to 20 MB. Seen up close, people and cars are simple shapes, and facades repeat.

I could only test with software rendering, without a graphics card, phone or loudspeaker. **How fast it runs on your devices, how it feels to steer and how it sounds are open questions.** See [Limits](#limits).

It has been played once on a real computer. That turned up six faults that none of my checks had found, among them buildings without facades and wheels that turned the wrong way. They are fixed, and [notes.md](notes.md) (phase 8) tells what was behind them.

## Can it be made from Google Street View?

No. The terms do not allow downloading the panoramas or building 3D models from them, and panoramas contain no geometry to walk through. Swiss open data is a better base: surveyed, current, and free to use with attribution.

## What is real and what is invented

| Real | Invented |
|---|---|
| Shapes and roofs of 6 408 buildings and shelters (swissBUILDINGS3D 3.0, gaps filled from the cadastral survey) | Facades of all other houses: colours, windows, shutters, balconies |
| **Facades of 372 houses** along the main roads, seen in street images from 2015 to 2022: colour, storeys, windows, shutters, shop front, balconies (378 walls). On 27 of these walls the facade is a photo | Walls of these houses that no image shows: they take over colour and kind of windows. Upper rows in gables, and what is behind the glass |
| 32 direction signs with their text, places of 46 poster boards (street images) | The posters, and the exact place: both were moved to the edge of the road |
| Storeys of 4 276 buildings and age group (federal building register) | What the doors and windows look like |
| Edges of streets, pavements, car parks and water; whether people park along or across the street (OpenStreetMap, aerial photos); 3 617 garden and retaining walls; 3 710 entrances (cadastral survey) | Crossings are placed from the map, their bars are generic |
| 3 970 chimneys and other boxes on 2 535 roofs: place, size and height from the raw laser points | Their shape (a box with a lid) and what they are: an air vent or a lift housing looks the same |
| Solar panels on 635 houses. The federal register says which houses have some and how powerful they are, the summer photo of 2026 shows where they lie | Height above the roof, tilt on flat roofs. On 48 more registered houses the photo does not show them clearly, so there are none |
| 727 street signs, cabinets, chargers, bottle banks, dog bag dispensers, ticket machines and wooden poles. Of 538 signs 340 are mapped or were seen in street images (OpenStreetMap, Mapillary) | 198 signs follow from a rule: a crossing on a main street has its sign. All were moved to the edge of the road, by up to about 8 m. |
| Outlines of 251 paved traffic islands (cadastral survey) | Their kerb is 10 cm high everywhere |
| Which places are car parks | The painted lines: my own calculation, the same one that places the parked cars |
| Outlines of the gardens (cadastral survey) | 10 582 shrubs and 6,5 km of flower beds in them |
| Terrain (2 m grid from the 0,5 m laser survey) and hills with their aerial photo | Cars, pedestrians, trains and their timetable, weather, the story and everyone in it |
| 41 709 trees with measured position and height (some moved a little, because they stood on or right beside a street) | Tree species (evergreen or not is estimated) |
| Outlines, ramps, stairs and every step of five underpasses; outlines of 40 bridges (cadastral survey). Deck heights and open stairs from the laser scan | Tiles, lamps, signs, posters, graffiti and puddles in the underpasses; height of the ceilings; thickness and railings of the bridges |
| Names, benches, hydrants, tracks, 316 shop signs (OpenStreetMap, Overture) | Extra street lamps, sign designs |
| Greifensee: the whole shore, water level, reed belts and 9 jetties with their outlines (cadastral survey), height of the jetties from the surface model | Depth of the lake (I found no open data), waves, boats, buoys, the raft, ducks and swans |
| Seerestaurant im Schilf, Strandbad, rowing club and boathouse: place, walls and roof | Their facades and signs, the terrace with its tables, loungers, parasols, volleyball net |
| Walls, roof and place of the pavilion between station square and platforms | Everything in the kiosk: windows, door, furniture, products, prices, people. The map has its shop sign at the station building; I moved it to the pavilion |

So roofs, volumes, streets and walls match the real town everywhere. **Facades are real along the main roads and plausible in the side streets**, where nobody has taken pictures.

About the 27 photos:

- Only walls without trees in front got one: in the main image trees hide at most 3 % of the wall. Cars, people and poles were replaced from other images of the same wall or with a plain piece of it. In a few places an identical window was copied to where one was hidden.
- The photo is flat. Shutters, sills and stairs in it have no depth, balconies were built in front of it as boxes. Windows are glass: they reflect, and at night they light up. Which ones is invented.
- Faces and number plates stay blurred as Mapillary delivers them.
- Houses may have been painted since the image was taken. Shops in the photos may have moved.

## How precise is it?

`tools/check_precision.py` compares the published files with the survey data:

| Measured | Half within | 90 % within | 95 % within |
|---|---|---|---|
| Terrain height on streets | 0,02 m | | 0,09 m |
| Terrain height everywhere outside buildings and the lake | 0,02 m | | 0,13 m |
| Surface of the Greifensee against the laser terrain | 0,04 m | | 0,04 m |
| Street edges | 0,03 m | 0,07 m | |
| House walls above ground against the cadastral outline | less than 0,01 m | 0,35 m | 1,5 m |

The water you see differs from the surveyed outline of the lake by 0,12 % of its area. One surveyed building of 236 m² is missing in the game.

Bridges and underpasses are compared one by one with the laser scan. The heights of the bridges were taken from the same scan, so this shows how well they were fitted, not how good the scan is. The middle deviation of the 34 bridges that are not hidden under trees or a house is 1 to 15 cm, that of the jetties in the lake 1 to 13 cm, that of the seven open stairs and ramps at three underpasses 0 to 12 cm. The two underpasses at the station can't be compared because their stairs and ramps are under roofs or trees. There the depth follows from the number of surveyed steps. At *Bahnhofstrasse* the same method was up to 25 cm off before I corrected it with the scan.

An earlier version of this table said 1,8 m for 90 % of the walls. That number counted basement walls that lie entirely below ground. In the old part of the map, of the 4,5 % of visible walls that still are more than 1,8 m from the outline, about two thirds stand inside it, half of all where the laser survey shows a real step in the building. A quarter belong to buildings that are missing in the cadastral survey.

Street widths come from the survey. They are typically 1,2 m wider than the rounded widths tagged in OpenStreetMap.

## Controls

| Key | On foot | In the car | In the helicopter | Falling, parachute |
|---|---|---|---|---|
| W A S D | walk | gas, brake and reverse, steer | fly forward, back, sideways | steer; W faster, S slower |
| Mouse | look around | look around | turn | look around |
| Space | jump; hold it at a wall to climb; from the water onto a jetty | handbrake | climb | open the parachute |
| Shift | run, swim faster | | sink (or Q) | |
| E | talk, get into a car or helicopter; buy at the counter, 1 to 6 choose | get out; start a race at its flag | get out; in the air jump out | |
| C | view from behind or through your own eyes | camera behind the car or at the wheel | camera outside or in the cockpit | camera outside or inside |
| J | | start or end a taxi shift | | |
| H, R | | horn, radio | | |

Everywhere: M map (one click sets a route, a double click takes you there; the wheel or two fingers zoom, dragging moves it), P photo mode (drag to look around, W A S D, Space and Q to fly, wheel to zoom, buttons or 1 to 5 for the look, F for the focus, Enter takes the picture, P or Esc goes back), Tab or Esc menu with progress and settings, T time of day, O settings. After a failed task, E tries again and X leaves it. On phones there are buttons, and taxi, radio and photo mode are in the menu.

## What you can do

- **Play the story**, "The Silent Bell": ten tasks on foot, by car, by helicopter and under the parachute. It starts with Vreni at the station, where the yellow light is.
- **Race** on four courses against the clock, for gold, silver and bronze. Gold needs an average of 61 km/h.
- **Drive a taxi.** Smooth and quick rides bring better tips.
- **Find 30 little bells** on roofs, squares and in odd corners. Some buildings have to be climbed.
- **Talk to passers-by**, spend what you earn in the kiosk, and mind the seven speed cameras.
- **Take pictures** with a free camera, five looks and a blurred background.
- The game remembers your progress on the device.

The older abilities are all still there:

- **Climb** any wall by holding Space, sideways with A and D, let go to drop. At the top you pull yourself onto the roof, also around eaves. Of 200 random houses, 197 can be climbed, and so can the castle and the Reformed church.
- **Stand and walk** on roofs, garden walls, platforms, cars and trains. Moving vehicles carry you along.
- **Drive** cars with weight and suspension. Walls and trees stop them, parked cars are pushed away, bins fly off, and lamp posts, signs, letter boxes and hydrants fall over. A car on its roof is put back on its wheels after 3 seconds.
- **Crash** into traffic: the other car spins freely, stops, and drives on when its lane is clear. There is no damage and nobody gets hurt: pedestrians leap aside.
- **Fly** one of two helicopters: a red and white one on the roof of the hospital, a dark blue one on the lawn by the Stadthaus. Both are marked with an H on the maps. Up to 220 km/h and 600 m above the station. It turns to where you look, hovers by itself when you let go, and has a search light at night.
- **Land** on the ground or on flat roofs, get out and walk around up there. If you hit something, the helicopter is pushed away and rights itself.
- **Jump out** in the air with a parachute, and land on a street or a roof. If you forget to open it, it opens by itself about 40 m above whatever is below. It also works when you fall off a high-rise. The empty helicopter lands on its own; the map brings it back to its place.

- **Go to the lake.** Seeweg leads from Niederuster to the harbour. There are the landing stage with its ship, sailing boats, the Seerestaurant with its terrace, a boathouse, and the Strandbad with raft, loungers and volleyball net. The map takes you to all of them.
- **Swim** in the Greifensee: walk in slowly or jump from a jetty. You swim at the surface and climb out at the beach, onto jetties and onto the raft. Boats are scenery and can't be used.
- **Mind the water** in vehicles. A car in the lake stalls, you get out swimming, and it is back on the shore a little later. Helicopters hover above the water but do not land on it, and an empty one looks for a place on the shore. A parachute may come down in the lake.
- **Go underground** at the station: two underpasses lead from the station square to the platforms and to the other side of the tracks. There are two more for pedestrians at *Bahnhofstrasse* and *Zürichstrasse*. Steps echo in there and the town gets quieter.
- **Drive under the tracks** in *Dammstrasse* and over the motorway and the streams on 14 road bridges. Traffic does the same. Many of the 40 bridges are high enough to walk under.
- **Go into the kiosk** at the station square, the first building that is open. The door slides open by itself. You start with CHF 20.00 and earn the rest. At the counter there are coffee, Gipfeli, sandwiches, mineral water, chocolate and magazines. What you buy is in your hand for a few seconds. A coffee makes you run at 34 instead of 24 km/h for 30 seconds.

## Four device modes

| | High | Laptop | Phone Pro | Fallback |
|---|---|---|---|---|
| Meant for | Graphics card | Computers without one | Recent phones and tablets with plenty of memory | Everything else |
| Draw calls, at most | 222 | 210 | 171 | 90 |
| Triangles, at most | 1 855 000 | 1 086 000 | 735 000 | 295 000 |
| Textures and shapes in graphics memory | 344 MB | 199 MB | 125 MB | 68 MB |
| People / moving cars | 46 / 26 | 30 / 20 | 18 / 12 | 8 / 6 |

Highest values at the 25 places of the map and at six points in front of and inside the kiosk, by day and night, and from 60, 150, 300 and 600 m above town, wood, harbour and lake (calculated memory, without the screen buffers), in a window more than twice as wide as high.

- **Automatic choice:** Laptop on computers, Phone Pro on phones and tablets that are fast enough in a short test, otherwise Fallback. After *Test all modes* the best mode that held 57 fps is used. For Phone Pro 40 fps are enough there: the test always draws the full resolution, and while playing the game can lower it to a third of the pixels. A choice in the settings is remembered and always wins.
- **While playing** the resolution drops when about one frame in eight comes late, then grass, shadows and tree distance. It rises again when there is room.
- **After a crash** the game starts in Fallback, says so and offers the way back.
- `?q=high`, `laptop`, `phone` or `fallback` in the address forces a mode.

## What makes the picture

- **Light:** sun, sky and clouds are calculated, and the shadows get their colour from that sky. Clouds throw shadows that move over the town. The picture is drawn with a wide range of brightness and then exposed like a film, with glare, light shafts, contact shadows and haze.
- **Weather:** seven kinds that follow each other, from clear to thunderstorm and fog. Streets get wet, puddles reflect the lamps (High and Laptop), and it stays dry under roofs. A day takes about 70 minutes.
- **Surfaces:** asphalt with cracks and patches, plaster, concrete, tiles, metal and grass come from formulas, not from downloaded pictures. Windows have depth, and at night rooms behind them. Grass thins out with distance instead of ending at a line, and it has the colour of the meadow it stands on.
- **Real facades:** a table says for every measured wall how the shader draws it, in all four modes. Photos, direction signs and poster boards are only in High and Laptop (`tools/build_facades.py`, `js/materials.js`).
- **Small things** (Laptop and High): chimneys, solar panels that shine in the sun, gutters, traffic signs, give-way triangles, painted parking bays, kerbs, shrubs and flower beds. Signs fall over when a car hits them, chimneys and kerbs are solid (`js/details.js`, `js/signs.js`). Phone Pro and Fallback leave them out. `?extras=0.5` in the address switches them on there as a trial, also for *Test all modes*. In Phone Pro that is about 20 more draw calls and 1 MB.
- **Trees** are as wide as their place allows: crowns end at the kerb and in front of walls, and only high ones reach a little over the street. Near ones are models. Far ones are cards with photographs that the page takes of these models from many sides while loading, with the same light and the same shadows. Every tree changes at its own distance and little by little, so no edge runs over the wood when you fly.
- **Cars** come in seven shapes, with working lamps, dirt, a cabin and turning wheels. **People** have faces, clothes, bags and 12 kinds of movement.
- **Sound and music** are calculated while playing: engine by speed and gear, rain, thunder, steps, bells, birds and four radio stations.

Phone Pro only has the glare and the exposure of this, Fallback has none of the picture steps, but the same town, weather and tasks.

## Measure it on your device

Open https://etoulas.github.io/research/uster-3d-world/index.html?stats or use *Settings, Show performance*. The overlay shows frame rate, slowest 1 % of frames, load, physics time and memory. *40 s benchmark* always runs the same route, now with a flight over the town as the seventh place. *Test all modes* runs all four in a row in 3 to 4 minutes and ends with a text to copy. A mode that the browser ended gets a second try, and the text says how far it got.

Three columns help to find out why a device is not smooth:

- **late %:** pictures that came at least a third of a turn of the screen too late. (Until 31.12.2026 it was half a turn. That missed every late picture of a phone with a 120 Hz screen: it shows them after 25 instead of 16,7 ms.)
- **alone ms:** how long one picture takes when nothing waits for the screen. Below 16,7 ms the device could do 60 fps.
- **speed:** the short test that also picks the mode, repeated at every place. If it falls during the run, the device has slowed itself down, for example because it is warm or saves power.

Below each mode, one line says how long a picture takes at the station at night without one of its parts (shadows, clouds, glare, trees, ground, houses). The part that saves the most is the one that slows the device down.

## How it works

- The map is cut into 63 pieces of 512 m. A background thread unpacks the shapes of all of them; sharp photos are only kept for the 9 nearest pieces (4 on phones), ground surfaces for the 4 nearest (9 in High).
- When the start button appears, 14 MB of map are loaded in Fallback and 19 MB in Laptop (0,7 MB of it the small things), about 2 MB more than with the small map. 65 MB if you visit everything, instead of 34. The physics engine adds 1,7 MB.
- Cars, furniture, balconies, trees and people are drawn from shared buffers (`js/pool.js`) that are refilled with whatever is near and in view. All distant trees are one draw call and one more per shadow map, each with only the trees that matter there (`js/distant.js`).
- Two shadow maps: a sharp one around the player for every frame, and a wide one for everything that stands still, redrawn only after a few metres or when the sun moves.
- Lamp lights exist only at night. Their shaders are built in advance, and each one is drawn once with a single triangle while loading or right after, so that a phone does not have to finish it in the middle of the game.
- Physics: [Rapier](https://rapier.rs) 0.21.0, 60 fixed steps per second whatever the frame rate, positions are smoothed in between. Terrain, houses and garden walls are always solid; trees, hedges, lamps and benches only within about 50 m. A step takes 0,3 ms, the slowest 1 % 0,6 ms (Laptop and High modes, measured in the headless browser).
- What stands still is fixed until something is about to touch it. That keeps 4 352 parked cars in place at no cost.
- Traffic follows the streets but has bodies. If a car does not move as it was told, something has hit it, and the engine takes over.
- From the air: details are chosen by true distance, not by distance on the map. Trees below you show the photographs taken from above, the wide shadow covers more ground, the haze gets thinner with height, and the map loads ahead in the direction of flight.
- Buildings you can enter are listed in `js/interiors.js`. Their walls are left out of the map pieces and built with windows, a sliding door and a room behind. What is inside comes from a plan like `js/interiors/kiosk.js`; another building needs little more than such a file. The light indoors is calculated once while loading and stored in the surfaces, so it costs nothing while playing. Goods and people are drawn within 60 m only.
- Bridges and underpasses (`js/levels.js`) are the reason why nothing asks "how high is the ground here" any more, but "how high is it for something at this height". Around openings the terrain grid is replaced by exact pieces. All five underpasses are one shape of which only the part nearby is drawn, with light calculated beforehand (`js/passages.js`).
- The helicopters are bodies in the same engine. Trains throw them off the track, and they push parked cars. If one is wedged between walls, only its cabin stays solid until it has slipped out to the open side.
- The town is three drawings in all, one each for walls, roofs and garden walls, in which every piece has 16 parts of 128 m that are left out when they are not in view. The sharp shadow map covers some 70 m around the player and draws 7 such parts instead of whole pieces. Walls that nobody can see are left out when the map is built.
- The Greifensee (`js/lake.js`) is one surface with the surveyed shore. The bed below it belongs to the terrain; light gets lost in the water with every metre. Harbour, boats, furniture and birds are in `js/harbour.js`.
- `js/world.js` streams, `js/chunk-worker.js` unpacks, `js/town.js` draws terrain, buildings and railway, `js/materials.js` holds the shaders, `js/quality.js` the modes, `js/physics.js` the solid world, `js/cars.js` everything that can be pushed, `js/actors.js` traffic, pedestrians and trains. What the player can do is in `js/walk.js`, `js/car.js`, `js/heli.js`, `js/chute.js` and `js/shop.js`; the values for how it feels are at the top of each. The game itself is in `js/play.js` (tasks, races, taxi), `js/story.js` (texts and places, a new task needs only a few lines there), `js/gps.js` (routes), `js/menu.js` (menu, photo mode) and `js/marks.js`; the picture in `js/post.js`, `js/sky.js` and `js/weather.js`; people and cars in `js/folk.js` and `js/autos.js`; sound in `js/audio.js` and `js/music.js`.

## Limits

- **The lake has not been tried by a person.** How swimming feels, how the water sounds and how fast the larger map runs on real devices is open. The limits for drawing and memory are the same as before, and all four modes keep them.
- The depth of the lake is invented, and so are boats, furniture and signs at the harbour. "The rest of Uster" means the connected town: the separate villages Wermatswil, Sulzbach, Riedikon, Nänikon and Freudwil are not on the map, and what lies around it is only photo and terrain.
- **Phone Pro does not hold 60 fps on an iPhone 18 Pro.** On average it reached 60 fps in Fallback, 53 in Phone Pro, 44 in Laptop and 51 in High (31.12.2026, without the small things of the last version). One picture in Phone Pro takes less than 10 ms there, and 16,7 would be enough. So the graphics chip is not the limit, and drawing a third less did not help. My guess is that the phone lowers its clock when there is little to do. A computer with an Apple chip ran all four modes at 58 to 60 fps.
- That iPhone switches between a fast and a slow state, a factor of three in the speed test. Why is not known.
- Nobody has listened to the sounds and the music yet. If something is unpleasant, *Settings* turns it off.
- The trees of the last version were tested in software only, like everything else. Over dense wood a picture takes about 10 % longer there than before, elsewhere it does not.
- One fault was described as "something that appears and disappears". I found and fixed several causes: facades whose windows flickered, and now the bright bar at the end of the light of other cars. Whether one of these was meant can only be seen on the real screen.
- Some faults only show on real graphics cards, like the bright bar at the end of the light of other cars. The checks now make the software used for them as strict as the rules of WebGL allow. That finds this kind of fault, not every kind.
- A helper program has played the whole story from start to end, but it was put in the right places. Whether times and difficulty are fair needs a person.
- A simple driver finished two of the four races. On *Station Loop* and *Right Across* it got caught on a tree at the kerb that a person would drive around. A car-sized shape fits through all four courses everywhere.
- The square in front of the kiosk is a smooth slope now. The survey has a step of 45 cm there.

- Underpasses that only OpenStreetMap knows and garage entrances are missing: no open data has their shape or depth. There is no traffic on the motorway.
- One of the stairs in the eastern station underpass ends at a closed door, because it leads into the station building. A surveyed gallery beside *Bahnweg* is left out.
- Only the kiosk can be entered. A coffee does not survive a reload.
- Measured facades were read by eye. In a comparison of 42 random ones the number of storeys, the colour and the shutters fitted in nearly all; the exact place of a window can be off, because the position of the camera is not exact.
- Signs come from sources of different age: the street images are from 2015 to 2024. A sign may have been removed or replaced since then.
- Traffic ignores one-way streets, traffic lights and the new signs. In narrow junctions corners of two cars can overlap for a moment (0,02 to 0,15 % of the time). A car whose lane stays blocked after a crash is taken away after 40 seconds at most.
- About 1 % of the parked cars stand partly in a wall in the source data and hardly move when hit. Which places are taken is made up. Motorbikes are missing, so their places on the station square are empty.
- 75 surveyed structures without visible height are left out (underground garages, shelters, tanks).
- After a hit the helicopter is upright again within 3 seconds in more than 99 % of the cases, otherwise a little later. Trees stop it like a pole does: their crowns are not solid.
- An empty helicopter needs up to about 90 seconds to land from high up.
- Needs WebAssembly. Where it is turned off, for example in the iPhone's Lockdown Mode, the start page says so.
- Tested in headless Chromium with software rendering. For real devices see the points above. In an earlier test the browser on the iPhone ended Phone Pro. The page now gives its memory back before it changes the mode, and in the three tests since then it did not happen again.

## Rebuild the data

```
python tools/fetch_overture.py OVERTURE_DIR
python tools/fetch_survey.py SURVEY_DIR            # canton of Zurich and federal building register
bash tools/fetch_swisstopo.sh SWISSTOPO_DIR        # about 2 GB
bash tools/export_buildings.sh SWISSTOPO_DIR       # needs gdal-bin
python tools/fetch_horizon.py CACHE_DIR
npm install --prefix KTX_DIR ktx2-encoder@0.6.0
python tools/build_world.py OVERTURE_DIR SURVEY_DIR SWISSTOPO_DIR CACHE_DIR data
python tools/build_textures.py OVERTURE_DIR SURVEY_DIR SWISSTOPO_DIR CACHE_DIR data KTX_DIR
python tools/parking.py data SURVEY_DIR OVERTURE_DIR       # optional: only puts the parked cars of a finished map in order
python tools/build_levels.py SURVEY_DIR CACHE_DIR data    # bridges and underpasses; the outlines are in tools/levels_plan.py
python tools/fetch_details.py DETAILS_DIR data            # laser points (2,3 GB), solar plants, signs, summer photos; needs a free Mapillary token in MAPILLARY_TOKEN
python tools/build_details.py DETAILS_DIR SURVEY_DIR OVERTURE_DIR SWISSTOPO_DIR data      # chimneys, panels, signs, lines, islands; about 2 minutes
python tools/fetch_facades.py IMAGE_DIR data MODEL_DIR    # street images of walls, and where trees and cars are in them; needs the Mapillary token too, and tensorflow
python tools/photo_facades.py IMAGE_DIR data PHOTO_DIR    # the photos, from the readings in tools/photos.json
python tools/build_facades.py PHOTO_DIR KTX_DIR data      # reads the table tools/facades.json
```

Checks, with local copies from npm: three.js in THREE_DIR and `@dimforge/rapier3d-compat` in the same `node_modules`:

```
node tools/check.cjs THREE_DIR                     # 63 groups: the whole story, facades, chimneys, panels and signs, the lake, swimming, the new quarters, races, weather, loading, walls, roofs, climbing, driving, crashes, flying, parachute, traffic, kiosk, underpasses, bridges, load limits, modes ...; about 20 minutes
python tools/check_precision.py OVERTURE_DIR SURVEY_DIR SWISSTOPO_DIR CACHE_DIR data
node tools/shots.cjs OUT_DIR THREE_DIR castle:7    # screenshots; Q=high picks the mode, SCALE=2 doubles the pixels
```

Python packages: numpy, scipy, shapely, pyproj, pillow, pyarrow, rasterio, mapbox_earcut, opencv-python-headless, trimesh, embreex, laspy with lazrs. The page loads three.js 0.186.1 and Rapier 0.21.0 from jsDelivr.

## Next steps

1. Measure frame rates on a laptop, a graphics card and a phone, and adjust the modes.
2. Play it: tune driving, times, prices and the volume of sounds.
3. More buildings to enter, more tasks, better faces.

## Sources

© swisstopo (swissBUILDINGS3D, swissALTI3D, swissSURFACE3D, SWISSIMAGE). Cadastral survey: © Canton of Zurich and municipalities, open data. Federal Register of Buildings and Dwellings: © Federal Statistical Office. © OpenStreetMap contributors (ODbL). Overture Maps Foundation, places CDLA-Permissive 2.0. Positions of some traffic signs: © Mapillary contributors, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), moved to the edge of the road; the same licence applies to these positions in `data/details.bin`. Register of power plants: © Swiss Federal Office of Energy (SFOE). Summer aerial photo 2026, only used to find solar panels: © Canton of Zurich. Distant terrain: Mapzen terrain tiles on AWS.

### Street images

The photo facades are adapted from images on [Mapillary](https://www.mapillary.com) under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/): straightened, cut, retouched and with even light. The pictures `data/facades.ktx2` and `tools/photos/*.png` stay under the same licence. Photographers and images:

- [u001](https://www.mapillary.com/app/user/u001): [1](https://www.mapillary.com/app/?pKey=1107859526403649), [2](https://www.mapillary.com/app/?pKey=112493704235921), [3](https://www.mapillary.com/app/?pKey=1277392982738351), [4](https://www.mapillary.com/app/?pKey=137944655025250), [5](https://www.mapillary.com/app/?pKey=1902663466558643), [6](https://www.mapillary.com/app/?pKey=228252219399685), [7](https://www.mapillary.com/app/?pKey=3194410107514708), [8](https://www.mapillary.com/app/?pKey=346430253567822), [9](https://www.mapillary.com/app/?pKey=4262429070434075), [10](https://www.mapillary.com/app/?pKey=470435980734514), [11](https://www.mapillary.com/app/?pKey=4763946743661975), [12](https://www.mapillary.com/app/?pKey=479494683371205), [13](https://www.mapillary.com/app/?pKey=490379945717241), [14](https://www.mapillary.com/app/?pKey=507522736947416), [15](https://www.mapillary.com/app/?pKey=544519533377984), [16](https://www.mapillary.com/app/?pKey=580432909592733), [17](https://www.mapillary.com/app/?pKey=588411978799710), [18](https://www.mapillary.com/app/?pKey=703930170843119), [19](https://www.mapillary.com/app/?pKey=736658187029478), [20](https://www.mapillary.com/app/?pKey=805629340362538), [21](https://www.mapillary.com/app/?pKey=830731461208068), [22](https://www.mapillary.com/app/?pKey=840347366836111), [23](https://www.mapillary.com/app/?pKey=848467385741234), [24](https://www.mapillary.com/app/?pKey=867584413829006), [25](https://www.mapillary.com/app/?pKey=954589178636783)
- [goofy72](https://www.mapillary.com/app/user/goofy72): [1](https://www.mapillary.com/app/?pKey=2515189575291223), [2](https://www.mapillary.com/app/?pKey=300308384868109)
- [barbe45](https://www.mapillary.com/app/user/barbe45): [1](https://www.mapillary.com/app/?pKey=301796751440811), [2](https://www.mapillary.com/app/?pKey=308868127543180)
- [voschix](https://www.mapillary.com/app/user/voschix): [1](https://www.mapillary.com/app/?pKey=1117026308794495)

Colours and windows of the other measured houses were read by eye in images by the same people and by [lexart2](https://www.mapillary.com/app/user/lexart2), [pripol](https://www.mapillary.com/app/user/pripol), [svencito](https://www.mapillary.com/app/user/svencito), [till](https://www.mapillary.com/app/user/till), [trac71](https://www.mapillary.com/app/user/trac71) and [widdi](https://www.mapillary.com/app/user/widdi). The image of each wall is named in `tools/facades.json`. Direction signs and places of poster boards were read in images by some of them and by [Yha1](https://www.mapillary.com/app/user/Yha1), see `tools/street_signs.json`.
