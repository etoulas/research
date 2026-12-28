// The four device modes. Distances in metres, texture sizes in pixels. aniso, fine: samples per lookup for photos and for the ground's fine grain.
export const MODES = {
  high: {
    name: 'High', note: 'For a computer with a graphics card', pixels: 5e6, msaa: true, aniso: 8, fine: 4, photos: 9, photoSize: 2048, masks: 9, maskSize: 1024, near: [60, 4096], wide: [240, 4096],
    grass: 42000, lawn: 20, trees: 95, boxes: 330, cars: [70, 300], things: 1, view: 9000, sharp: 110, blocks: 190, coarse: 1e9, people: 46, faces: 25, traffic: 26, lamps: 5
  },
  laptop: {
    name: 'Laptop', note: 'For computers without a graphics card', pixels: 2.1e6, msaa: true, aniso: 4, fine: 2, photos: 9, photoSize: 2048, masks: 4, maskSize: 1024, near: [45, 2048], wide: [170, 2048],
    grass: 18000, lawn: 15, trees: 75, boxes: 230, cars: [50, 260], things: .85, view: 9000, sharp: 110, blocks: 190, coarse: 500, people: 30, faces: 20, traffic: 20, lamps: 4
  },
  phone: {
    name: 'Phone Pro', note: 'For recent phones and tablets with plenty of memory', pixels: 1.4e6, msaa: true, aniso: 4, fine: 1, photos: 4, photoSize: 2048, masks: 4, maskSize: 1024, near: [36, 1536], wide: [130, 1024],
    grass: 8000, lawn: 12, trees: 50, boxes: 150, cars: [35, 180], things: .6, view: 9000, sharp: 80, blocks: 150, coarse: 350, people: 18, faces: 14, traffic: 12, lamps: 2
  },
  fallback: {
    name: 'Fallback', note: 'Runs almost everywhere, with a shorter view', pixels: .8e6, msaa: false, aniso: 2, fine: 1, photos: 4, photoSize: 1024, masks: 4, maskSize: 512, near: null, wide: [85, 1024],
    grass: 0, lawn: 0, trees: 25, boxes: 70, cars: [18, 110], things: .4, view: 900, sharp: 40, blocks: 90, coarse: 180, people: 8, faces: 8, traffic: 6, lamps: 1
  }
};
