// ============================================================================
// intents.js — Maps a validated wire message onto an engine call. Shared by the
// host's own UI and every remote player, so there is exactly one rule path.
// `draw`, `lobbyQuery`, `join` and `canvasSync` are handled in main.js.
// ============================================================================
import {
  validPlayerId, validConfigPatch, validWordList, validGuessText, validIndex, validTeamIndex,
} from './guards.js';

export function applyGameIntent(engine, from, msg) {
  switch (msg.type) {
    case 'setConfig': {
      const p = validConfigPatch(msg.patch);
      return p ? engine.setConfig(from, p) : { ok: false, error: 'Bad settings.' };
    }
    case 'setTeam': {
      const id = validPlayerId(msg.playerId), t = validTeamIndex(msg.team);
      return id && t !== null ? engine.setTeam(from, id, t) : { ok: false, error: 'Bad team.' };
    }
    case 'shuffleTeams': return engine.shuffleTeams(from);
    case 'addWords': {
      const w = validWordList(msg.words);
      return w ? engine.addWords(from, w) : { ok: false, error: 'Bad word list.' };
    }
    case 'removeWord': {
      const i = validIndex(msg.index, 1000);
      return i !== null ? engine.removeWord(from, i) : { ok: false, error: 'Bad index.' };
    }
    case 'clearWords': return engine.clearWords(from);
    case 'startGame': return engine.startGame(from);
    case 'startTurn': return engine.startTurn(from);
    case 'chooseWord': {
      const i = validIndex(msg.index, 3);
      return i !== null ? engine.chooseWord(from, i) : { ok: false, error: 'Bad choice.' };
    }
    case 'guess': {
      const t = validGuessText(msg.text);
      return t ? engine.guess(from, t) : { ok: false, error: 'Type a guess first.' };
    }
    case 'gotIt': {
      const t = msg.team === undefined || msg.team === null ? undefined : validTeamIndex(msg.team);
      if (msg.team !== undefined && msg.team !== null && t === null) return { ok: false, error: 'Bad team.' };
      return engine.gotIt(from, t);
    }
    case 'skip': return engine.skip(from);
    case 'award': {
      if (msg.team === null || msg.team === undefined) return engine.award(from, null);
      const t = validTeamIndex(msg.team);
      return t !== null ? engine.award(from, t) : { ok: false, error: 'Bad team.' };
    }
    case 'next': return engine.next(from);
    case 'pause': return engine.pause(from);
    case 'resume': return engine.resume(from);
    case 'endTurn': return engine.endTurn(from);
    case 'skipDrawer': return engine.skipDrawer(from);
    case 'dropPlayer': {
      const id = validPlayerId(msg.playerId);
      return id ? engine.dropPlayer(from, id) : { ok: false, error: 'Bad player.' };
    }
    case 'endGame': return engine.endGame(from);
    case 'playAgain': return engine.playAgain(from);
    case 'backToLobby': return engine.backToLobby(from);
    default: return { ok: false, error: 'Unknown action.', unknown: true };
  }
}
