// Desk gear to pick from: kind -> [title, { id: label }]. Files: models/gear/<kind>_<id>.glb (made by models/gear.py).
export const GEAR = {
  monitors: ['Monitors', { front1: 'One in front', front2: 'Two in front', front1_white: 'One, white', front2_white: 'Two, white', none: 'None' }],
  chair: ['Chair', { racing_blue: 'Racing blue', racing_red: 'Racing red', racing_pink: 'Racing pink', racing_green: 'Racing green', racing_honey: 'Racing honey', office: 'Office', armchair: 'Armchair', throne: 'Throne', none: 'None' }],
  desk: ['Table', { wood: 'Wood', log: 'Log', dark: 'Dark', white: 'White' }],
  keyboard: ['Keyboard', { rgb: 'RGB', numpad: 'RGB + number pad', white: 'White pink', honey: 'Honey', retro: 'Retro', none: 'None' }],
  mouse: ['Mouse', { rgb: 'RGB', white: 'White', red: 'Red', bear: 'Bear', none: 'None' }],
  pad: ['Mouse pad', { glow: 'Glow', big: 'Big', white: 'Big white', grass: 'Big grass', red: 'Red plaid', none: 'None' }],
  item: ['On the desk', { none: 'Nothing', plant: 'Plant', bear: 'Toy bear', headset: 'Headset', lamp: 'Lamp', honey: 'Honey jar', can: 'Can' }],
};
export const gearFiles = (g) => Object.keys(GEAR).filter((k) => g?.[k] && g[k] !== 'none' && GEAR[k][1][g[k]]).map((k) => `gear/${k}_${g[k]}`);
