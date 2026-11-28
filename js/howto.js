// ============================================================================
// howto.js — The "How to play" sheet, built from the same data as the game.
// ============================================================================
import { el } from './util.js';
import { MODES, MODE_IDS, TWISTS, TWIST_IDS, SETTING_INFO, SETTING_KEYS } from './rules.js';

function optionLabel(key, v) {
  const o = SETTING_INFO[key].options.find((x) => x[0] === v);
  return o ? o[1] : String(v);
}

export function howToNode(config) {
  const root = el('div', { class: 'how' });
  const add = (...n) => n.forEach((x) => root.appendChild(x));

  add(
    el('h3', {}, 'The goal'),
    el('p', {}, 'One player draws a secret word on their phone. Their team shouts guesses until someone nails it. Every screen in the room can watch the drawing appear live, and the TV shows it big.'),
    el('h3', {}, 'A turn'),
    el('ol', {},
      el('li', {}, 'The drawer taps ', el('b', {}, 'show my word'), '. Only they see it.'),
      el('li', {}, 'They draw with their finger. No letters or numbers.'),
      el('li', {}, 'Teammates type guesses, or just say them out loud. When it is right the drawer taps ', el('b', {}, 'Got it'), ' (or a typed guess is checked automatically).'),
      el('li', {}, 'Out of time? In Classic, other teams get one guess each to ', el('b', {}, 'steal'), ' the point.'),
      el('li', {}, 'A summary shows the word, then the next team draws.'),
    ),
    el('h3', {}, 'Modes'),
  );
  const modes = el('div', {});
  for (const id of MODE_IDS) {
    const m = MODES[id];
    modes.appendChild(el('div', { class: 'rulerow' + (config && config.mode === id ? ' now' : '') }, el('b', {}, m.name), el('span', {}, m.blurb)));
  }
  add(modes, el('h3', {}, 'Twists'));
  const tw = el('div', {});
  for (const id of TWIST_IDS) {
    if (id === 'none') continue;
    tw.appendChild(el('div', { class: 'rulerow' + (config && config.twist === id ? ' now' : '') }, el('b', {}, TWISTS[id].name), el('span', {}, TWISTS[id].rule)));
  }
  add(tw, el('h3', {}, 'Host settings'));
  const wrap = el('div', {});
  for (const k of SETTING_KEYS) {
    if (k === 'mode' || k === 'twist') continue;
    const info = SETTING_INFO[k];
    const on = config ? config[k] : null;
    wrap.appendChild(el('div', { class: 'rulerow' + (config ? ' now' : '') },
      el('b', {}, info.label + (config ? ` · ${optionLabel(k, on)}` : '')),
      el('span', {}, config ? info.describe(on) : info.options.map(([v]) => `${optionLabel(k, v)}: ${info.describe(v)}`).join('  ')),
    ));
  }
  add(wrap,
    el('h3', {}, 'Good to know'),
    el('ul', {},
      el('li', {}, 'To use a TV: host on a laptop and tick "This screen is the TV", or open the TV link in a smart-TV browser and choose Join as TV display.'),
      el('li', {}, 'Say guesses out loud. The drawer taps Got it as soon as someone is right.'),
      el('li', {}, 'Close guesses show as "close" to the guesser only; the rest of the room does not see the text.'),
      el('li', {}, 'Lost connection? Reopen the page and you will be seated where you left off. If the host reloads, players reconnect on their own.'),
      el('li', {}, 'You can add your own words in the lobby, one per line. Use "donut|doughnut" to accept several spellings.'),
    ),
  );
  return root;
}
