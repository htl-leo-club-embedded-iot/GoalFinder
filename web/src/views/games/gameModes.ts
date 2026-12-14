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

import type { GameMode } from "@/models/game";

export interface GameModeInfo {
    /** Device mode sent with `game_set` `start`. */
    readonly mode: GameMode;
    /** Key used for favourites and the saved game order. */
    readonly gameName: string;
    readonly titleKey: string;
    readonly descriptionKey: string;
    readonly route: string;
}

export const GAME_MODES: readonly GameModeInfo[] = [
    {
        mode: "timed_shots",
        gameName: "timed-shots",
        titleKey: "games.timed_shots",
        descriptionKey: "games.timed_shots_desc",
        route: "/games/timed-shots",
    },
    {
        mode: "board_hits",
        gameName: "board-hits",
        titleKey: "games.board_hits",
        descriptionKey: "games.board_hits_desc",
        route: "/games/board-hits",
    },
    {
        mode: "free_play",
        gameName: "free-play",
        titleKey: "games.free_play",
        descriptionKey: "games.free_play_desc",
        route: "/games/free-play",
    },
];

/**
 * Looks up the display and routing information of a device game mode.
 *
 * @param {GameMode} mode - Device game mode
 * @returns {GameModeInfo | undefined} The matching entry, or undefined for an unknown mode
 */
export function findGameMode(mode: GameMode): GameModeInfo | undefined {
    return GAME_MODES.find((info) => info.mode === mode);
}
