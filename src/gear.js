// Desk gear to pick from: kind -> [title, { id: label }]. Files: models/bb/<kind>_<id>.bbmodel (made by models/bb/gear.py).
export const GEAR = {
  monitors: ['Monitors', { front1: 'One in front', front2: 'Two in front', front1_white: 'One, white', front2_white: 'Two, white', none: 'None' }],
  chair: ['Chair', { racing_blue: 'Racing blue', racing_red: 'Racing red', racing_pink: 'Racing pink', racing_black: 'Racing black', racing_green: 'Racing green', racing_honey: 'Racing yellow', office: 'Office', stairs_oak: 'Oak stairs', stairs_spruce: 'Spruce stairs', armchair: 'Armchair', throne: 'Gold throne', none: 'None' }],
  desk: ['Table', { wood: 'Oak', log: 'Spruce logs', dark: 'Dark oak', white: 'Quartz' }],
  keyboard: ['Keyboard', { rgb: 'Rainbow', black: 'Black', white: 'White', oak: 'Wooden', numpad: 'With number pad', none: 'None' }],
  mouse: ['Mouse', { rgb: 'RGB', black: 'Black', white: 'White', red: 'Red', bear: 'Bear', none: 'None' }],
  pad: ['Mouse pad', { glow: 'Glow', big: 'Big', white: 'Big white', grass: 'Big grass', red: 'Big red', none: 'None' }],
  item: ['On the desk', { none: 'Nothing', plant: 'Plant', lantern: 'Lantern', cake: 'Cake', bear: 'Toy bear', headset: 'Headset', mug: 'Mug', books: 'Books' }],
};
export const gearFiles = (g) => Object.keys(GEAR).filter((k) => g?.[k] && g[k] !== 'none' && GEAR[k][1][g[k]]).map((k) => `bb/${k}_${g[k]}`);
