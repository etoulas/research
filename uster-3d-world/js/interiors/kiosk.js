// The kiosk in the pavilion between the station square and the platforms. The outer walls are surveyed, everything inside is invented.
export const KIOSK = {
  name: 'Kiosk', at: [34.2, 34.1],                           // a point inside on the map
  corners: [[29.69, 24.15], [44.88, 36.44], [38.53, 44.1], [23.51, 31.62]],      // from the survey: first the wall along the platform, then clockwise
  ceil: 3, head: 2.3, band: 0x263238, frame: 0x1e2427, inside: 0xe6e1d6, tiles: [0x9c958a, 0xa29b90, 0x969085, 0x9f988c],
  // per wall: height of its top, and openings [from, to, bottom, top, parts, door]
  walls: [{ top: 3.99, open: [[4, 8.6, 1.62, 2.8, 3], [9.1, 13.7, 1.62, 2.8, 3]] }, { top: 3.52 }, { top: 3.52, open: [[.45, 8.96, .14, 2.72, 5], [9.0, 10.53, 0, 2.72, 1, true], [10.57, 19.08, .14, 2.72, 5]] }, { top: 3.99 }],
  lamps: [2.2, 5.9, 9.7, 13, 17.2].flatMap(u => [[u, 3], [u, 6.8]]),
  picture() { return null; },
  furnish(room) {
    // slender columns under the open end of the roof; the survey shows the roof only
    const { shell: s } = room; for (const u of [-3.4, -7.8, -12.1]) for (const v of [.7, 12.1]) { s.tube(u, v, -1, 3.99, .075, .075, 8, 0x4b5357, { cap: false }); room.block(u - .07, u + .07, -1, 4, v - .07, v + .07, false); }
  }
};
