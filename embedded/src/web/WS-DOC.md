# WebSocket Messaging Reference

The GoalFinder device hosts a WebSocket server on port `81` (see `embedded/src/web/WebSocket.cpp`).

All messages are JSON objects carrying a `type` field. Every response and every outbound message also carries a `sourceType` field in the payload root with one of `"wa-no-auth"`, `"wa-auth"`, or `"hub"`.

## Status Legend

- Current: message is part of the active protocol.
- Outdated: leftover from the previous architecture in which the web app owned the game logic. The device now owns the game (see `GamePreset`, `PlayerSet`, `GameSession`, `GameManager`). Outdated messages are planned for removal as part of the legacy cleanup.
- Removed: legacy message that has been deleted from the device. Sending it now yields an `error` response with `permission_denied`.
- Planned: specified here but not yet implemented in the firmware. The linked issue tracks the implementation. Until then the device rejects a planned `game_set` action with `game_ack` and the error `invalid_action`, and a planned field is missing from the payload.

## Access Model

| Source type | Applies when | May send writes |
|---|---|---|
| `wa-no-auth` | Connection is open, not authenticated | No |
| `wa-auth` | A successful `auth` was performed | Yes |
| `hub` | `identify` with `role: "hub"` after authentication | Yes |

Public (no authentication required): `ping`, `is_auth`, `auth`, `get_settings`, `game_get`.

All other actions require `wa-auth` or `hub`.

## Client to Device Actions

### auth

Authenticate the client using the SHA-256 hash of the device password. Responses are rate limited to 5 attempts per 60 seconds. The limit is shared by all clients, and successful attempts count as well.

Planned (#250): the limit is raised to 30 attempts per 60 seconds, because the web app authenticates again after every reconnect. The authentication process as a whole is reviewed in #257.

Request:

```json
{
  "type": "auth",
  "passwordHash": "5e2bf57d3f40c9b6f1e4c3a65d8c2b7a"
}
```

Response: `auth_result` with `success`, optional `error`, and optional `timeout`.

Example response (success):

```json
{
  "type": "auth_result",
  "success": true,
  "sourceType": "wa-auth"
}
```

Example response (invalid password):

```json
{
  "type": "auth_result",
  "success": false,
  "error": "Invalid password",
  "sourceType": "wa-no-auth"
}
```

Example response (rate limited):

```json
{
  "type": "auth_result",
  "success": false,
  "error": "Too many attempts. Please wait.",
  "timeout": true,
  "sourceType": "wa-no-auth"
}
```

Source: `WebSocket.cpp:790`. Status: current.

### is_auth

Query whether the device is password protected.

Request:

```json
{
  "type": "is_auth"
}
```

Response: `is_auth_result` with `isPasswordProtected`.

Example response:

```json
{
  "type": "is_auth_result",
  "isPasswordProtected": true,
  "sourceType": "wa-no-auth"
}
```

Source: `WebSocket.cpp:859`. Status: current.

### ping

Liveness check.

Request:

```json
{
  "type": "ping"
}
```

Response: `pong`.

Example response:

```json
{
  "type": "pong",
  "sourceType": "wa-no-auth"
}
```

Source: `WebSocket.cpp:867`. Status: current.

### get_settings

Request the full device settings document. The `data` object contains device name, flags for stored passwords and the client private key, detection, audio, LED, advanced, external network, DNS, and firmware version fields.

Request:

```json
{
  "type": "get_settings"
}
```

Response: `settings` with a `data` object.

Example response:

```json
{
  "type": "settings",
  "sourceType": "wa-auth",
  "data": {
    "deviceName": "GoalFinder",
    "devicePasswordSet": true,
    "wifiPasswordSet": false,
    "vibrationSensorSensitivity": 35,
    "ballHitDetectionDistance": 50,
    "distanceOnlyHitDetection": false,
    "volume": 70,
    "metronomeSound": 0,
    "hitSound": 0,
    "missSound": 0,
    "waitingSound": 0,
    "metSoundDelay": 200,
    "ledMode": 0,
    "ledBrightness": 50,
    "macAddress": "A4:CF:12:F8:2A:3C",
    "isSoundEnabled": false,
    "version": "0.6.0a",
    "afterHitTimeout": 2000,
    "advancedSettingsEnabled": false,
    "DNSEnabled": true,
    "extNW": false,
    "extNWSSID": "",
    "extNWPasswordSet": false,
    "extNWUseDHCP": true,
    "extNWIP": "",
    "extNWSNM": "",
    "extNWDFG": "",
    "extNWDNSIP": "",
    "extNWAuthMode": "none",
    "extNWEnterpriseIdentity": "",
    "extNWEnterpriseUsername": "",
    "extNWEnterpriseAnonymousIdentity": "",
    "extNWEnterprisePasswordSet": false,
    "extNWEnterprisePhase2Method": "",
    "extNWEnterpriseCaCertificate": "",
    "extNWEnterpriseClientCertificate": "",
    "extNWEnterpriseClientPrivateKeySet": false
  }
}
```

Source: `WebSocket.cpp:278`. Status: current.

### set_settings

Write a single setting. Password-like fields accept an RSA-encrypted value.

Request:

```json
{
  "type": "set_settings",
  "key": "volume",
  "value": 70
}
```

Request with password field:

```json
{
  "type": "set_settings",
  "key": "devicePassword",
  "value": "<encrypted or plain value>"
}
```

Response: `setting_ack` with `key` and the applied `value`. Password fields and `extNWEnterpriseClientPrivateKey` do not echo the value back. An unknown `key` produces no response at all.

A rejected password is not stored, and `setting_ack` carries an `error`: `invalid_password` (not 8-63 bytes after trimming) or `decryption_failed` (the `RSA:` value does not match the device key).

`extNWEnterpriseClientPrivateKey` is sent unencrypted, because it is longer than RSA-OAEP can encrypt.

Example response:

```json
{
  "type": "setting_ack",
  "key": "volume",
  "value": 70,
  "sourceType": "wa-auth"
}
```

Source: `WebSocket.cpp:349`. Status: current.

### restart

Reboot the device. No further messages are sent.

Request:

```json
{
  "type": "restart"
}
```

Response: `restarting`.

Example response:

```json
{
  "type": "restarting",
  "sourceType": "wa-auth"
}
```

Source: `WebSocket.cpp:775`. Status: current.

### factory_reset

Reset all settings to their defaults.

Request:

```json
{
  "type": "factory_reset"
}
```

Response: `factory_resetting`.

Example response:

```json
{
  "type": "factory_resetting",
  "sourceType": "wa-auth"
}
```

Source: `WebSocket.cpp:783`. Status: current.

### set_web_logging

Enable or disable relaying of device log messages over the WebSocket.

Request:

```json
{
  "type": "set_web_logging",
  "value": true
}
```

Response: `set_web_logging_ack` with `value`.

Example response:

```json
{
  "type": "set_web_logging_ack",
  "value": true,
  "sourceType": "wa-auth"
}
```

Source: `WebSocket.cpp:880`. Status: current.

### identify

Declare the client role. Only the role `"hub"` is currently recognized; identifying as a hub requires prior authentication and sets the client source type to `"hub"`.

Request:

```json
{
  "type": "identify",
  "role": "hub"
}
```

Response: `identify_ack` with `role` and an optional `error`. On success the response `sourceType` is `"hub"` because the client role is applied before the reply is sent.

Example response (success):

```json
{
  "type": "identify_ack",
  "role": "hub",
  "sourceType": "hub"
}
```

Example response (unrecognized role):

```json
{
  "type": "identify_ack",
  "role": "unknown",
  "error": "Unrecognized role",
  "sourceType": "wa-auth"
}
```

Example response (not authenticated):

```json
{
  "type": "identify_ack",
  "error": "Not authenticated",
  "sourceType": "wa-no-auth"
}
```

Source: `WebSocket.cpp:968`. Status: current (hub groundwork).

### game_get

Request a full snapshot of the device-owned game. The `data` object contains the session state (`isRunning`, `mode`, `presetIndex`, `playerSetIndex`, `currentPlayer`, `playerCount`, `timer`, `timePerTurn`, `currentRound`, `maxRounds`), per-player scores (`players`), and the complete configuration (`presets`, `playerSets`). This is the only message that carries the configuration; the `game_state` pushes contain the session and `players` only.

Planned (#254): the session state also carries `isPaused` (see [`game_set` pause and resume](#pause-and-resume-planned)). It is `true` only while a running game is paused, and `false` whenever no game is running.

Planned (#256): the session state also carries `isOwner` and `hasOwner` (see [game control ownership](#game-control-ownership-planned)). `isOwner` is `true` only if the receiving client owns the running game, so its value differs per client. `hasOwner` is `true` while the running game has an owner.

Request:

```json
{
  "type": "game_get"
}
```

Response: `game_state` with a `data` object.

Example response:

```json
{
  "type": "game_state",
  "sourceType": "wa-auth",
  "data": {
    "isRunning": true,
    "mode": "timed_shots",
    "presetIndex": 1,
    "playerSetIndex": 0,
    "currentPlayer": 0,
    "playerCount": 3,
    "timer": 58,
    "timePerTurn": 60,
    "currentRound": 1,
    "maxRounds": 3,
    "players": [
      { "name": "Anna", "hits": 2, "misses": 0 },
      { "name": "Ben", "hits": 1, "misses": 1 },
      { "name": "Cleo", "hits": 0, "misses": 0 }
    ],
    "presets": {
      "free_play": [
        { "name": "Free Play 1", "rounds": 0, "timePerTurn": 0 },
        { "name": "Free Play 2", "rounds": 0, "timePerTurn": 0 },
        { "name": "Free Play 3", "rounds": 0, "timePerTurn": 0 },
        { "name": "Free Play 4", "rounds": 0, "timePerTurn": 0 }
      ],
      "timed_shots": [
        { "name": "Timed 1", "rounds": 0, "timePerTurn": 60 },
        { "name": "Timed 2", "rounds": 0, "timePerTurn": 90 },
        { "name": "Timed 3", "rounds": 0, "timePerTurn": 120 },
        { "name": "Timed 4", "rounds": 0, "timePerTurn": 180 }
      ],
      "board_hits": [
        { "name": "Board 1", "rounds": 3, "timePerTurn": 60 },
        { "name": "Board 2", "rounds": 5, "timePerTurn": 60 },
        { "name": "Board 3", "rounds": 10, "timePerTurn": 60 },
        { "name": "Board 4", "rounds": 15, "timePerTurn": 60 }
      ]
    },
    "playerSets": [
      {
        "name": "Set A",
        "players": ["Anna", "Ben", "Cleo"]
      }
    ]
  }
}
```

Source: `WebSocket.cpp:711`. Status: current (device-hosted game).

### game_set

Drive the device-owned game session. The action is one of `start`, `stop`, `save_presets`, or `save_player_sets`. The actions `pause`, `resume` (#254) and `adjust_score` (#253) are planned; see [pause and resume](#pause-and-resume-planned) and [adjust_score](#adjust_score-planned) below. Restricting `start`, `stop`, `pause`, `resume` and `adjust_score` to the client that owns the running game, and the action `claim` to regain ownership, are planned as well; see [game control ownership](#game-control-ownership-planned) (#256).

- Starting requires a `mode` key (`free_play`, `timed_shots`, or `board_hits`) plus preset and player set indices; indices are validated against the device configuration.
- `save_presets` replaces the presets for one or more modes. The `presets` object uses the same shape as the `game_state` document; only modes whose array is present are written. Names are truncated to 16 characters and arrays to `Settings::PRESETS_PER_MODE` entries.
- `save_player_sets` replaces the player sets. The `playerSets` array is clamped to `Settings::PLAYER_SET_COUNT` sets of up to `Settings::PLAYERS_PER_SET` players; names are truncated to 16 characters.

Request (start):

```json
{
  "type": "game_set",
  "data": {
    "action": "start",
    "mode": "timed_shots",
    "presetIndex": 1,
    "playerSetIndex": 0
  }
}
```

Request (stop):

```json
{
  "type": "game_set",
  "data": {
    "action": "stop"
  }
}
```

Request (save presets):

```json
{
  "type": "game_set",
  "data": {
    "action": "save_presets",
    "presets": {
      "free_play": [
        { "name": "Free Play 1", "rounds": 0, "timePerTurn": 0 }
      ],
      "timed_shots": [
        { "name": "Timed 1", "rounds": 3, "timePerTurn": 60 }
      ],
      "board_hits": [
        { "name": "Board 1", "rounds": 3, "timePerTurn": 60 }
      ]
    }
  }
}
```

Request (save player sets):

```json
{
  "type": "game_set",
  "data": {
    "action": "save_player_sets",
    "playerSets": [
      {
        "name": "Set A",
        "players": ["Anna", "Ben", "Cleo"]
      }
    ]
  }
}
```

Response: `game_ack` with `success` and optional `error`. On success a `game_state` broadcast follows. It contains the session only, not the saved `presets` or `playerSets`, so call `game_get` after `save_presets` or `save_player_sets` to read the saved configuration back.

Example response (success):

```json
{
  "type": "game_ack",
  "success": true,
  "sourceType": "wa-auth"
}
```

Example response (invalid parameters):

```json
{
  "type": "game_ack",
  "success": false,
  "error": "invalid_parameters",
  "sourceType": "wa-auth"
}
```

Example response (out of range):

```json
{
  "type": "game_ack",
  "success": false,
  "error": "out_of_range",
  "sourceType": "wa-auth"
}
```

Source: `WebSocket.cpp:520`. Status: current (device-hosted game).

#### Game control ownership (Planned)

Only one game can run at a time, and only the client that started it may control it. Tracked by #256.

- A successful `start` makes the sending client the owner of the game. Its `game_ack` additionally contains `ownerToken`.
- While a game is running (`isRunning` is `true`, including while paused), `start`, `stop`, `pause`, `resume` and `adjust_score` from any other client fail with `not_owner`.
- `start` from the owner while its game is running fails with `game_running`. A new game can only be started after the running one has been stopped.
- Ownership ends when the game ends: on `stop` by the owner, and when a board hits game ends by itself after its last round. After that any authenticated client can start a game.
- `game_get` and every `game_state` push carry:
  - `isOwner`: `true` only for the receiving client, and only if that client owns the running game.
  - `hasOwner`: `true` while the running game has an owner; `false` after ownership was released and whenever no game is running.
- On rejection the running session is not changed and no `game_state` is broadcast.
- The hub (#195) will follow the same rule.

**Owner token and `claim`**

Ownership is bound to the WebSocket connection. After a browser refresh or a reconnect the client has a new connection and has to claim ownership again with the token it received on `start`.

- `ownerToken` is a random value generated by the device for each started game (16 random bytes as 32 hex characters) and sent only to the starting client. Clients keep it for the lifetime of the game (the web app uses `sessionStorage`).
- `claim` with the matching token while a game is running makes the sending client the owner. Any other connection that owned the game loses ownership. A `game_state` broadcast follows, so every client receives its updated `isOwner`.
- The token becomes invalid when the game ends, when ownership is released, and when the device restarts.

**Release after one minute without the owner**

- When the owner's connection closes, the device starts a 60 second release timer. A successful `claim` with the token within that time cancels it.
- When the timer expires, ownership is released: the token becomes invalid, `hasOwner` becomes `false`, and a `game_state` broadcast follows. The game itself keeps running unchanged.
- While a running game has no owner, any authenticated client can take it over with `claim` without a token. Its `game_ack` contains a new `ownerToken`.
- Until then, `start`, `stop`, `pause`, `resume` and `adjust_score` fail with `not_owner` for every client.

Errors of `claim`: `invalid_parameters` (token missing while the game has an owner), `invalid_token` (token does not match or was invalidated), `invalid_state` (no game running).

Request (claim with token):

```json
{
  "type": "game_set",
  "data": {
    "action": "claim",
    "ownerToken": "9f2c4e1a7b3d5f60a1b2c3d4e5f60718"
  }
}
```

Request (take over a game without an owner):

```json
{
  "type": "game_set",
  "data": {
    "action": "claim"
  }
}
```

Example response (successful start or take-over, sent to the requesting client only):

```json
{
  "type": "game_ack",
  "success": true,
  "ownerToken": "9f2c4e1a7b3d5f60a1b2c3d4e5f60718",
  "sourceType": "wa-auth"
}
```

Example response (wrong token):

```json
{
  "type": "game_ack",
  "success": false,
  "error": "invalid_token",
  "sourceType": "wa-auth"
}
```

Example response (not the owner):

```json
{
  "type": "game_ack",
  "success": false,
  "error": "not_owner",
  "sourceType": "wa-auth"
}
```

Example response (owner starts while its game is running):

```json
{
  "type": "game_ack",
  "success": false,
  "error": "game_running",
  "sourceType": "wa-auth"
}
```

Status: planned (#256). Today any authenticated client can send any action at any time, `start` replaces a running session, and `claim` is rejected with `invalid_action`.

#### Pause and resume (Planned)

Interrupt a running game without losing its scores, and continue it later. Tracked by #254.

- `pause` is accepted only while `isRunning` is `true` and `isPaused` is `false`.
- While paused:
  - `isRunning` stays `true` and `isPaused` is `true`.
  - Detection and sound are off, so shots are neither detected nor counted.
  - The turn timer is frozen. No `game_state` is pushed by the timer, and no timeout miss can occur.
  - `adjust_score` is still accepted.
- `resume` is accepted only while `isPaused` is `true`. It turns detection and sound back on, like `start` does. The current player continues with the remaining `timer`, which is not reset.
- `stop` is accepted while paused and also clears `isPaused`. `start` while paused is rejected, because a paused game is still running.
- `pause`, `resume` and `stop` are only accepted from the owner of the game (see [game control ownership](#game-control-ownership-planned)).

Request (pause):

```json
{
  "type": "game_set",
  "data": {
    "action": "pause"
  }
}
```

Request (resume):

```json
{
  "type": "game_set",
  "data": {
    "action": "resume"
  }
}
```

Response: `game_ack` as for every `game_set` action. On success a `game_state` broadcast follows with the updated `isPaused`. Calling `pause` when no game is running or the game is already paused, or calling `resume` when the game is not paused, fails with `invalid_state`.

Example response (invalid state):

```json
{
  "type": "game_ack",
  "success": false,
  "error": "invalid_state",
  "sourceType": "wa-auth"
}
```

Status: planned (#254).

#### adjust_score (Planned)

Correct the hit and miss counters of one player, for example after a wrong or missed detection. Tracked by #253.

- `playerIndex` addresses the player inside the session, using the same index as the `players` array of `game_state`. It must be lower than `playerCount`.
- `hits` and `misses` are signed deltas. Both are optional and default to `0`, but at least one of them must be non-zero. The resulting counters are clamped to `0..255`.
- Accepted only while a game is running, including while it is paused. After the game has stopped it fails with `invalid_state`.
- Only the owner of the running game may send `adjust_score`; other clients get `not_owner` (see [game control ownership](#game-control-ownership-planned)).
- It is a pure correction. `currentPlayer`, `currentRound` and `timer` do not change, no sound or LED feedback is played, no `event` is pushed, and it never ends a board hits game.

Request:

```json
{
  "type": "game_set",
  "data": {
    "action": "adjust_score",
    "playerIndex": 1,
    "hits": -1,
    "misses": 1
  }
}
```

Response: `game_ack` as for every `game_set` action. On success a `game_state` broadcast follows with the corrected `players`. A missing or non-integer `playerIndex`, or deltas that are missing or both `0`, fail with `invalid_parameters`. A `playerIndex` of `playerCount` or higher fails with `out_of_range`. Without a running game it fails with `invalid_state`, and from a client that does not own the game with `not_owner`.

Status: planned (#253).

### get_game (Removed)

Removed legacy read of game data from the era when the web app simulated the game locally. Superseded by `game_get`.

Request:

```json
{
  "type": "get_game"
}
```

Response: `error` with `permission_denied`; the message type is no longer recognized.

Source: removed (was `WebSocket.cpp:357`). Status: removed.

### set_game (Removed)

Removed legacy write of `presets`, `playerSets`, and `isSoundEnabled` from the era when the web app owned the game configuration. Presets and player sets are now written through `game_set` (`save_presets` / `save_player_sets`); `isSoundEnabled` is written through `set_settings`.

Request:

```json
{
  "type": "set_game",
  "data": {
    "isSoundEnabled": true,
    "presets": {
      "free_play": [
        { "name": "Free Play 1", "rounds": 0, "timePerTurn": 0 }
      ],
      "timed_shots": [
        { "name": "Timed 1", "rounds": 3, "timePerTurn": 60 }
      ],
      "board_hits": [
        { "name": "Board 1", "rounds": 3, "timePerTurn": 60 }
      ]
    },
    "playerSets": [
      {
        "name": "Set A",
        "players": ["Anna", "Ben", "Cleo"]
      }
    ]
  }
}
```

Response: `error` with `permission_denied`; the message type is no longer recognized.

Source: removed (was `WebSocket.cpp:362`). Status: removed.

### start (Removed)

Removed legacy begin-detection action. It enabled sound and detection without creating a game session, from the era when the web app ran the entire game in the browser and only required the device for sensing and audio. Sessions now begin via `game_set` (`action: start`).

Request:

```json
{
  "type": "start"
}
```

Response: `error` with `permission_denied`; the message type is no longer recognized.

Source: removed (was `WebSocket.cpp:641`). Status: removed.

### stop (Removed)

Removed legacy end-detection action. It disabled sound and detection without ending a game session, same era as `start`. Sessions now end via `game_set` (`action: stop`).

Request:

```json
{
  "type": "stop"
}
```

Response: `error` with `permission_denied`; the message type is no longer recognized.

Source: removed (was `WebSocket.cpp:650`). Status: removed.

## Device to Client Pushes

These messages are not triggered by a request; the device sends them on its own. Each push carries the `sourceType` of the receiving client.

### event

Sent on every sensor detection, and when a turn timer expires (reported as `"miss"`). `event` is either `"hit"` or `"miss"`. A `game_state` push follows each event. This is transitional: it previously served as the web app's scoring input, but scores are now authoritative in `game_state`, so the event is informational only.

```json
{
  "type": "event",
  "event": "hit",
  "sourceType": "wa-auth"
}
```

Source: `WebSocket.cpp:268`.

### game_state

Pushed to all connected clients whenever the game session changes. The device owns the game and its timer, so clients render directly from this message and must not simulate a countdown, turn order or score locally.

A `game_state` is pushed:

| Trigger | Details |
|---|---|
| `game_set` succeeded | Start, stop, `save_presets` and `save_player_sets`. Planned: `pause`, `resume` (#254), `adjust_score` (#253) and `claim` (#256). |
| Ownership released (planned, #256) | The owner has had no open connection for 60 seconds; `hasOwner` is `false`. |
| A hit or miss is detected | Follows the `event` push. |
| Every second while a turn countdown runs | `timer` has decreased by one. Not pushed while no game is running, in modes without a turn timer (`timePerTurn` is `0`, e.g. free play), or (planned, #254) while the game is paused. |
| A turn timer expires | Counted as a miss for the current player, exactly like a detected miss: the miss sound and LED play, an `event` of `"miss"` is pushed, then `game_state` follows with the updated scores, `currentPlayer`, `currentRound` and the reset `timer`. |
| A game ends | After the last round of a board hits game, whether the last turn was a hit, a miss or a timeout. `isRunning` is `false`. |

The push contains the session fields and `players` only. In contrast to the `game_get` response it does **not** contain `presets` and `playerSets`: at up to one message per second, the configuration is left out to keep the push small. Clients read the configuration with `game_get`, keep it, and read it again after saving (the push that follows a save does not contain the saved configuration).

Planned (#254, #256): the session fields also include `isPaused`, `isOwner` and `hasOwner`, as described for `game_get`. Like `sourceType`, `isOwner` is set per receiving client. A `game_state` is also pushed when a `claim` succeeds and when ownership is released after the owner has been disconnected for 60 seconds.

```json
{
  "type": "game_state",
  "sourceType": "wa-auth",
  "data": {
    "isRunning": true,
    "mode": "timed_shots",
    "presetIndex": 1,
    "playerSetIndex": 0,
    "currentPlayer": 0,
    "playerCount": 3,
    "timer": 58,
    "timePerTurn": 60,
    "currentRound": 1,
    "maxRounds": 3,
    "players": [
      { "name": "Anna", "hits": 2, "misses": 0 },
      { "name": "Ben", "hits": 1, "misses": 1 },
      { "name": "Cleo", "hits": 0, "misses": 0 }
    ]
  }
}
```

Source: `WebSocket.cpp:749`, session fields shared with `game_get` in `WebSocket.cpp:687`. Triggered from `GoalfinderApp.cpp` (`OnGameTick`, `AnnounceHit`, `AnnounceMiss`) and `WebSocket.cpp:520` (`game_set`).

### log

A relayed device log line, sent only while web logging is enabled.

```json
{
  "type": "log",
  "message": "Setting 'volume' updated",
  "sourceType": "wa-auth"
}
```

Source: `WebSocket.cpp:511`.

### error

Sent for failed requests, such as a permission denial. The offending message type is echoed.

```json
{
  "type": "error",
  "error": "permission_denied",
  "messageType": "set_settings",
  "sourceType": "wa-auth"
}
```

Source: `WebSocket.cpp:959`.

## Summary of Removed Actions

The following legacy messages were removed from the device; sending them yields `permission_denied`. The web app must stop using them (see the web-side migration issue).

| Removed message | Replaced by |
|---|---|
| `get_game` | `game_get` |
| `set_game` | `game_set` (`save_presets` / `save_player_sets`) |
| `start` | `game_set` (`action: start`) |
| `stop` | `game_set` (`action: stop`) |

The `event` hit/miss push remains current, but its role changes from scoring input to notification.

## Summary of Planned Additions

The following protocol additions are specified above but not yet implemented in the firmware.

| Addition | Purpose | Issue |
|---|---|---|
| `game_set` `pause` / `resume` | Interrupt and continue a running game without losing scores | #254 |
| `isPaused` in `game_get` / `game_state` | Report whether the running game is paused | #254 |
| `game_set` `adjust_score` | Correct a player's hits and misses | #253 |
| Game control ownership (`not_owner`, `game_running`) | Only the client that started the running game may start, stop, pause, resume or correct scores | #256 |
| `ownerToken` in the `start` `game_ack`, `game_set` `claim` | Regain ownership after a refresh or reconnect | #256 |
| `auth` rate limit of 30 attempts per 60 seconds | Allow the web app to authenticate again after every reconnect | #250 |
| `isOwner` and `hasOwner` in `game_get` / `game_state` | Tell each client whether it owns the running game, and whether the game has an owner | #256 |
| Ownership release after 60 seconds without the owner, `claim` without token | Prevent a game that nobody can control after the owner left | #256 |