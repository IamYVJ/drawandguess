# Draw & Guess

A team drawing-and-guessing party game. One phone draws, every screen watches the drawing appear live, and the team shouts the word. Two or more teams, a TV view for the room, and no accounts, no server and no build step.

**Play live: https://iamyvj.github.io/drawandguess/**

## How it plays

1. Someone taps **Host a game** and shares the 4-letter code (or the invite link). Everyone else joins on their phone.
2. Pick teams, a mode, optional twists and the word categories and difficulty. Add your own words if you like.
3. The drawer taps **show my word** (only they see it) and draws with a finger. Teammates type guesses or just say them aloud; the drawer taps **Got it** when someone is right.
4. A summary reveals the word, scores update, and the next team draws. A final screen crowns the winner and hands out Best artist and Sharpest eye.

## Modes

| Mode | Rules |
|---|---|
| Classic | Teams take turns. Only the drawer's teammates guess. If time runs out, every other team gets one guess to steal the point. |
| All-play | Everyone guesses at once. First correct guess scores for the guesser's team, and the drawer's team gets a bonus point. |
| Speed round | Draw as many words as possible before the clock ends. Each hit scores and the next word appears. Optional skip penalty. |
| Co-op | Everyone is one team against the clock, rotating drawers. Beat your own best total (stored on your device). |

## Twists

| Twist | Rule |
|---|---|
| One line | Only one continuous stroke at a time (undo or clear to retry). |
| Blind | The drawer cannot see their own drawing. |
| Limited ink | A small ink budget per word; undo does not refund it. |
| Mono | Black ink only (eraser still works). |
| Random | A random twist (or none) each turn. |

## Host settings

Mode, teams (2 to 6), rounds, seconds per turn, skips, skip penalty (Speed and Co-op), steal and steal window (Classic), word choice (random or pick 1 of 3), hints (off, length, letters), twist, word categories, difficulty, custom words (mix in or only), whether players may add words, free team switching, and late joiners.

## Setting up a TV

Either host from a laptop and tick **This screen is the TV** (the host then runs the game without playing), or open the TV link (`?room=CODE&tv=1`) in any browser, such as a smart-TV browser, and choose **Join as TV display**. Up to four displays can watch at once. The word never appears on a TV until the turn summary.

## Words

About 1,350 hand-curated words across 16 categories (animals, food and drink, household objects, clothing, nature and weather, places and buildings, vehicles and travel, jobs and people, sports and games, music and arts, tech and gadgets, actions and faces, fantasy and history, body and health, India, Bollywood). Each word is rated easy, medium or hard, and variants such as `donut|doughnut` accept every spelling. Hosts choose which categories and difficulties to play, and can add custom words (one per line, use `a|b` for alternatives).

The list in `js/words.js` was curated by hand from the author's sister word games. `npm run words:extract` regenerates the raw candidates (it takes four file paths as arguments, see the script header) and `npm run words:check` validates the curated list.

## Networking

Peer-to-peer over WebRTC using [PeerJS](https://peerjs.com/), host-authoritative like the author's other games. The host's browser runs the engine and holds one connection per player and display; the room code derives the host's peer id, so no server of ours is involved. The public PeerJS broker is needed once for the handshake; game traffic then flows device to device (or via the library's default public relays when a direct path is impossible). Drawing is streamed as small batched stroke operations, and late joiners or reconnecting devices receive the current canvas on request. Seats are bound to a per-tab secret rather than the display name, so a reload reclaims your seat, and a host reload restores the game from a local snapshot. See `js/net.js` for the notes on LAN-only play with a self-hosted broker.

## License

MIT
