/*
 * ===============================================================================
 * (c) HTBLA Leonding 2024 - 2026
 * - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -
 * Licensed under MIT License.
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the license.
 * - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -
 * All trademarks used in this document are property of their respective owners.
 * ===============================================================================
 */

// Read-only mirrors of the device-owned game protocol. The device is the single source of
// truth for every value here; see embedded/src/web/WS-DOC.md (game_get, game_set, game_state).

export type GameMode = "free_play" | "timed_shots" | "board_hits";

export interface GamePreset {
    readonly name: string;
    readonly rounds: number;
    readonly timePerTurn: number;
}

export interface GamePresets {
    readonly free_play: readonly GamePreset[];
    readonly timed_shots: readonly GamePreset[];
    readonly board_hits: readonly GamePreset[];
}

export interface PlayerSet {
    readonly name: string;
    readonly players: readonly string[];
}

export interface PlayerScore {
    readonly name: string;
    readonly hits: number;
    readonly misses: number;
}

/** Session part of `game_state`, sent by `game_get` and by every broadcast. */
export interface GameSession {
    readonly isRunning: boolean;
    readonly isPaused: boolean;
    /** Differs per client: true only for the client that owns the running game. */
    readonly isOwner: boolean;
    /** False after the device released ownership because the owner stayed away. */
    readonly hasOwner: boolean;
    readonly mode: GameMode;
    readonly presetIndex: number;
    readonly playerSetIndex: number;
    readonly currentPlayer: number;
    readonly playerCount: number;
    readonly timer: number;
    readonly timePerTurn: number;
    readonly currentRound: number;
    readonly maxRounds: number;
    readonly players: readonly PlayerScore[];
}

/** Full `game_get` response: the session plus the stored configuration. */
export interface GameSnapshot extends GameSession {
    readonly presets: GamePresets;
    readonly playerSets: readonly PlayerSet[];
}

/** Response to every `game_set` action. */
export interface GameAck {
    readonly success: boolean;
    readonly error?: string;
    /** Only present after a successful `start` or `claim`. */
    readonly ownerToken?: string;
}

export type GameSetRequest =
    | {
        readonly action: "start";
        readonly mode: GameMode;
        readonly presetIndex: number;
        readonly playerSetIndex: number;
    }
    | { readonly action: "stop" }
    | { readonly action: "pause" }
    | { readonly action: "resume" }
    | {
        readonly action: "adjust_score";
        readonly playerIndex: number;
        readonly hits: number;
        readonly misses: number;
    }
    | { readonly action: "claim"; readonly ownerToken?: string };
