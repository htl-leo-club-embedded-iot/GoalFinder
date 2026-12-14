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

import { defineStore } from "pinia";
import { computed, ref, watch } from "vue";

import type {
    GameAck,
    GameMode,
    GameSession,
    GameSetRequest,
    PlayerScore,
    PlayerSet,
} from "@/models/game";
import { DeviceError, useWebSocketStore } from "@/stores/websocket";

const OWNER_TOKEN_STORAGE_KEY = "goalfinder.game.ownerToken";
// Preset and player set selection come with #248 and #199. Until then every game uses the
// first preset of its mode and the first player set.
const DEFAULT_PRESET_INDEX = 0;
const DEFAULT_PLAYER_SET_INDEX = 0;
const NO_RESPONSE_ERROR = "no_response";
const UNKNOWN_ERROR = "unknown";

/**
 * Mirror of the device-owned game session.
 *
 * Holds only what the device sends (`game_get` snapshot, `game_state` broadcasts) and never
 * simulates timers, turns or scores. Game actions are sent with `game_set`. The owner token
 * of a started game is kept in `sessionStorage` and claimed again after every reconnect, so
 * the owner keeps control after a page refresh (see WS-DOC.md, game control ownership).
 */
export const useGameSessionStore = defineStore("gameSession", () => {
    const wsStore = useWebSocketStore();

    const session = ref<GameSession | null>(null);
    const playerSets = ref<readonly PlayerSet[] | null>(null);
    const lastError = ref<string | null>(null);
    const isBusy = ref(false);
    let isClaiming = false;

    const isRunning = computed(() => session.value?.isRunning === true);
    const isPaused = computed(() => isRunning.value && session.value?.isPaused === true);
    const isOwner = computed(() => isRunning.value && session.value?.isOwner === true);
    const hasOwner = computed(() => isRunning.value && session.value?.hasOwner === true);
    const mode = computed<GameMode | null>(() => session.value?.mode ?? null);
    const players = computed<readonly PlayerScore[]>(() => session.value?.players ?? []);

    const sortedPlayers = computed<PlayerScore[]>(() =>
        [...players.value].sort((a, b) => (b.hits - b.misses) - (a.hits - a.misses)),
    );

    const currentPlayerName = computed(() => {
        const index = session.value?.currentPlayer ?? 0;
        return players.value[index]?.name ?? "";
    });

    const totalHits = computed(() =>
        players.value.reduce((sum, player) => sum + player.hits, 0),
    );

    const totalMisses = computed(() =>
        players.value.reduce((sum, player) => sum + player.misses, 0),
    );

    // Unknown until the first snapshot arrived; the hint must not flash up before that.
    const isPlayerSetEmpty = computed(() => {
        const playerSet = playerSets.value?.[DEFAULT_PLAYER_SET_INDEX];
        return playerSets.value !== null && (playerSet?.players.length ?? 0) === 0;
    });

    function readOwnerToken(): string | null {
        let token: string | null = null;
        try {
            token = sessionStorage.getItem(OWNER_TOKEN_STORAGE_KEY);
        } catch {
            // Ignore storage access issues (private browsing / restricted contexts).
        }
        return token;
    }

    function storeOwnerToken(token: string): void {
        try {
            sessionStorage.setItem(OWNER_TOKEN_STORAGE_KEY, token);
        } catch {
            // Ignore storage access issues (private browsing / restricted contexts).
        }
    }

    function removeOwnerToken(): void {
        try {
            sessionStorage.removeItem(OWNER_TOKEN_STORAGE_KEY);
        } catch {
            // Ignore storage access issues (private browsing / restricted contexts).
        }
    }

    /**
     * Sends a game action and turns every failure into a failed acknowledgement.
     *
     * Stores the owner token the device returns for `start` and `claim`.
     *
     * @param {GameSetRequest} request - The action and its parameters
     * @returns {Promise<GameAck>} The acknowledgement; `error` is `no_response` if none arrived
     */
    async function requestGameAction(request: GameSetRequest): Promise<GameAck> {
        let ack: GameAck;

        try {
            ack = await wsStore.setGameAndWait(request);
        } catch (error: unknown) {
            const code = error instanceof DeviceError ? error.code : NO_RESPONSE_ERROR;
            ack = { success: false, error: code };
        }

        if (ack.success && ack.ownerToken) {
            storeOwnerToken(ack.ownerToken);
        }

        return ack;
    }

    async function runUserAction(request: GameSetRequest): Promise<void> {
        isBusy.value = true;
        lastError.value = null;

        const ack = await requestGameAction(request);
        if (!ack.success) {
            lastError.value = ack.error ?? UNKNOWN_ERROR;
        }

        isBusy.value = false;
    }

    /**
     * Claims ownership again with the stored token after a reconnect.
     *
     * Runs on every `game_state` and after authentication, because both are needed: the
     * session tells whether the game is running and someone else owns it, and only an
     * authenticated connection may send `game_set`. A token the device answered with an error
     * is dropped (the game ended or ownership was released); without an answer it is kept for
     * the next attempt.
     */
    function reclaimOwnership(): void {
        const ownerToken = readOwnerToken();
        const shouldClaim = ownerToken !== null
            && !isClaiming
            && wsStore.isWriteAuthorized
            && isRunning.value
            && !isOwner.value;

        if (shouldClaim) {
            isClaiming = true;
            requestGameAction({ action: "claim", ownerToken: ownerToken ?? undefined })
                .then((ack) => {
                    if (!ack.success && ack.error !== NO_RESPONSE_ERROR) {
                        removeOwnerToken();
                    }
                })
                .finally(() => {
                    isClaiming = false;
                });
        }
    }

    function onGameState(msg: any): void {
        const data = msg?.data;

        if (data) {
            session.value = data as GameSession;

            // Only the `game_get` response carries the configuration.
            if (data.playerSets !== undefined) {
                playerSets.value = data.playerSets as readonly PlayerSet[];
            }

            if (!data.isRunning) {
                removeOwnerToken();
            }

            reclaimOwnership();
        }
    }

    function loadSnapshot(): void {
        wsStore.loadGameSnapshot().catch((error: unknown) => {
            console.warn("[Game] Failed to load the game snapshot:", error);
        });
    }

    /**
     * Starts a game in the given mode with the first preset and the first player set.
     *
     * @param {GameMode} gameMode - Mode of the new game
     */
    function startGame(gameMode: GameMode): Promise<void> {
        return runUserAction({
            action: "start",
            mode: gameMode,
            presetIndex: DEFAULT_PRESET_INDEX,
            playerSetIndex: DEFAULT_PLAYER_SET_INDEX,
        });
    }

    /** Stops the running game. Only the owner may do this. */
    function stopGame(): Promise<void> {
        return runUserAction({ action: "stop" });
    }

    /** Pauses the running game. Only the owner may do this. */
    function pauseGame(): Promise<void> {
        return runUserAction({ action: "pause" });
    }

    /** Resumes the paused game. Only the owner may do this. */
    function resumeGame(): Promise<void> {
        return runUserAction({ action: "resume" });
    }

    /**
     * Corrects the hits and misses of one player of the running game.
     *
     * @param {number} playerIndex - Index into the session's `players`
     * @param {number} hitsDelta - Change of the hits, e.g. `1` or `-1`
     * @param {number} missesDelta - Change of the misses, e.g. `1` or `-1`
     */
    function adjustScore(
        playerIndex: number,
        hitsDelta: number,
        missesDelta: number,
    ): Promise<void> {
        return runUserAction({
            action: "adjust_score",
            playerIndex,
            hits: hitsDelta,
            misses: missesDelta,
        });
    }

    /** Takes over a running game whose owner was released by the device. */
    function takeOver(): Promise<void> {
        return runUserAction({ action: "claim" });
    }

    function clearError(): void {
        lastError.value = null;
    }

    wsStore.on("game_state", onGameState);
    wsStore.on("authenticated", reclaimOwnership);

    watch(() => wsStore.isConnected, (connected) => {
        if (connected) {
            loadSnapshot();
        }
    }, { immediate: true });

    return {
        session,
        playerSets,
        lastError,
        isBusy,
        isRunning,
        isPaused,
        isOwner,
        hasOwner,
        mode,
        players,
        sortedPlayers,
        currentPlayerName,
        totalHits,
        totalMisses,
        isPlayerSetEmpty,
        startGame,
        stopGame,
        pauseGame,
        resumeGame,
        adjustScore,
        takeOver,
        clearError,
    };
});
