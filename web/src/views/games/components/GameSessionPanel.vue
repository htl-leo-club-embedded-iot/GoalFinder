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

<script setup lang="ts">
/**
 * GameSessionPanel - Shows and controls the device-owned game of one game mode.
 *
 * Renders only device state: timer, round, current player, scores, and the leaderboard after
 * the game has ended. While a game runs, only the web app that owns it can pause, resume,
 * stop or correct scores; all other web apps see the controls disabled and a notice. Score
 * correction buttons are shown when enabled with the checkbox, which is remembered in
 * localStorage.
 *
 * @component
 * @example
 * <GameSessionPanel mode="timed_shots" />
 */
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { GameMode } from "@/models/game";
import { useGameSessionStore } from "@/stores/gameSession";
import Page from "@/components/Page.vue";
import Button from "@/components/Button.vue";
import Checkbox from "@/components/Checkbox.vue";
import IconButton from "@/components/IconButton.vue";
import AddIcon from "@/components/icons/AddIcon.vue";
import MinusIcon from "@/components/icons/MinusIcon.vue";
import { findGameMode } from "@/views/games/gameModes";

const props = defineProps<{
  mode: GameMode;
}>();

const SCORE_CORRECTION_STORAGE_KEY = "goalfinder.game.showScoreCorrection";

const { t, te } = useI18n();
const game = useGameSessionStore();

const modeInfo = computed(() => findGameMode(props.mode));
const runningModeInfo = computed(() => (game.mode !== null ? findGameMode(game.mode) : undefined));

const isThisModeSession = computed(() => game.mode === props.mode);
const isThisModeRunning = computed(() => game.isRunning && isThisModeSession.value);
const canControl = computed(() => isThisModeRunning.value && game.isOwner);

const showOwnedElsewhereNotice = computed(() => game.isRunning && game.hasOwner && !game.isOwner);
const showTakeOver = computed(() => game.isRunning && !game.hasOwner);
const showOtherModeNotice = computed(
  () => game.isRunning && game.isOwner && !isThisModeSession.value,
);
const showGameLink = computed(() => game.isRunning && !isThisModeSession.value);
const showEmptyPlayerSetHint = computed(() => !game.isRunning && game.isPlayerSetEmpty);

const showTimer = computed(() => isThisModeRunning.value && (game.session?.timePerTurn ?? 0) > 0);
const showRound = computed(() => isThisModeRunning.value && (game.session?.maxRounds ?? 0) > 0);
const showScoreboard = computed(() => isThisModeRunning.value && game.players.length > 0);
const showLeaderboard = computed(
  () => !game.isRunning && isThisModeSession.value && game.players.length > 0,
);
const showTotals = computed(
  () => props.mode === "free_play" && isThisModeSession.value && game.players.length > 0,
);

const isScoreCorrectionEnabled = ref(readScoreCorrectionSetting());
const showScoreCorrection = computed(() => isScoreCorrectionEnabled.value && canControl.value);

const roundLabel = computed(() => t("game.round", {
  current: game.session?.currentRound ?? 0,
  max: game.session?.maxRounds ?? 0,
}));

const errorMessage = computed(() => {
  const key = `game.errors.${game.lastError}`;
  return te(key) ? t(key) : t("game.errors.unknown");
});

function readScoreCorrectionSetting(): boolean {
  let isEnabled = false;
  try {
    isEnabled = localStorage.getItem(SCORE_CORRECTION_STORAGE_KEY) === "true";
  } catch {
    // Ignore storage access issues (private browsing / restricted contexts).
  }
  return isEnabled;
}

watch(isScoreCorrectionEnabled, (isEnabled) => {
  try {
    localStorage.setItem(SCORE_CORRECTION_STORAGE_KEY, String(isEnabled));
  } catch {
    // Ignore storage access issues (private browsing / restricted contexts).
  }
});

onMounted(() => {
  // An error from an action in another game view must not show up here.
  game.clearError();
});
</script>

<template>
  <Page :title="$t(modeInfo?.titleKey ?? '')">
    <div class="game-session">
      <Checkbox
        v-model="isScoreCorrectionEnabled"
        label="game.show_score_correction"
        class="score-correction-toggle"
      />

      <p v-if="showOwnedElsewhereNotice" class="notice">{{ $t("game.owned_elsewhere") }}</p>

      <div v-if="showTakeOver" class="notice">
        <p>{{ $t("game.owner_left") }}</p>
        <Button primary :disabled="game.isBusy" @click="game.takeOver()">
          {{ $t("game.take_over") }}
        </Button>
      </div>

      <p v-if="showOtherModeNotice" class="notice">
        {{ $t("game.running_other_mode", { mode: $t(runningModeInfo?.titleKey ?? "") }) }}
      </p>

      <RouterLink
        v-if="showGameLink && runningModeInfo"
        :to="runningModeInfo.route"
        class="game-link"
      >
        {{ $t("game.go_to_game") }}
      </RouterLink>

      <p v-if="showEmptyPlayerSetHint" class="notice">{{ $t("game.empty_player_set") }}</p>

      <div class="buttons-container">
        <Button
          v-if="!isThisModeRunning"
          primary
          :disabled="game.isRunning || game.isBusy"
          @click="game.startGame(mode)"
        >
          {{ $t("game.start") }}
        </Button>
        <template v-else>
          <Button
            v-if="game.isPaused"
            primary
            :disabled="!game.isOwner || game.isBusy"
            @click="game.resumeGame()"
          >
            {{ $t("game.resume") }}
          </Button>
          <Button v-else :disabled="!game.isOwner || game.isBusy" @click="game.pauseGame()">
            {{ $t("game.pause") }}
          </Button>
          <Button :disabled="!game.isOwner || game.isBusy" @click="game.stopGame()">
            {{ $t("game.stop") }}
          </Button>
        </template>
      </div>

      <p v-if="game.lastError !== null" class="error-message">{{ errorMessage }}</p>

      <div v-if="isThisModeRunning" id="current-player-container">
        <p v-if="game.isPaused" class="paused-label">{{ $t("game.paused") }}</p>
        <h1 v-if="showTimer">{{ game.session?.timer }}</h1>
        <p v-if="showRound">{{ roundLabel }}</p>
        <h1 v-if="game.players.length > 0">{{ game.currentPlayerName }}</h1>
      </div>

      <div v-if="showTotals" class="score-container">
        <div class="score-item">
          <span class="score-label">{{ $t("word.hits") }}</span>
          <span class="score-value">{{ game.totalHits }}</span>
        </div>
        <div class="score-item">
          <span class="score-label">{{ $t("word.misses") }}</span>
          <span class="score-value">{{ game.totalMisses }}</span>
        </div>
      </div>

      <div v-if="showScoreboard">
        <h3>{{ $t("word.person_list") }}</h3>
        <table id="player-list">
          <thead>
            <tr>
              <th>{{ $t("word.player") }}</th>
              <th>{{ $t("word.hits") }}</th>
              <th>{{ $t("word.misses") }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(player, index) in game.players"
              :key="index"
              :class="{ 'current-player': index === game.session?.currentPlayer }"
            >
              <td>{{ player.name }}</td>
              <td>
                <div class="score-cell">
                  <IconButton
                    v-if="showScoreCorrection"
                    warning
                    :disabled="game.isBusy || player.hits === 0"
                    :title="$t('game.remove_hit')"
                    @click="game.adjustScore(index, -1, 0)"
                  >
                    <MinusIcon />
                  </IconButton>
                  <span>{{ player.hits }}</span>
                  <IconButton
                    v-if="showScoreCorrection"
                    primary
                    :disabled="game.isBusy"
                    :title="$t('game.add_hit')"
                    @click="game.adjustScore(index, 1, 0)"
                  >
                    <AddIcon />
                  </IconButton>
                </div>
              </td>
              <td>
                <div class="score-cell">
                  <IconButton
                    v-if="showScoreCorrection"
                    warning
                    :disabled="game.isBusy || player.misses === 0"
                    :title="$t('game.remove_miss')"
                    @click="game.adjustScore(index, 0, -1)"
                  >
                    <MinusIcon />
                  </IconButton>
                  <span>{{ player.misses }}</span>
                  <IconButton
                    v-if="showScoreCorrection"
                    primary
                    :disabled="game.isBusy"
                    :title="$t('game.add_miss')"
                    @click="game.adjustScore(index, 0, 1)"
                  >
                    <AddIcon />
                  </IconButton>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="showLeaderboard" class="leaderboard">
        <h2>{{ $t("word.leaderboard") }}</h2>
        <ul>
          <li v-for="(player, index) in game.sortedPlayers" :key="index">
            <strong>{{ index + 1 }}. {{ player.name }}</strong>
            {{ $t("word.hits") }}: {{ player.hits }}, {{ $t("word.misses") }}: {{ player.misses }}
          </li>
        </ul>
      </div>
    </div>
  </Page>
</template>

<style scoped>
.game-session {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
}

.score-correction-toggle {
  align-self: flex-end;
}

.notice {
  text-align: center;
  margin: 0;
}

.game-link {
  color: var(--accent-color);
}

.error-message {
  color: #d9534f;
  text-align: center;
  margin: 0;
}

.buttons-container {
  display: flex;
  gap: 10px;
  justify-content: center;
  width: 100%;
}

#current-player-container {
  align-items: center;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 1rem;
  margin: 1rem;
}

#current-player-container h1,
#current-player-container p {
  margin: 0;
}

.paused-label {
  font-weight: bold;
  color: #f0ad4e;
}

.score-container {
  display: flex;
  gap: 3rem;
  justify-content: center;
}

.score-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
}

.score-label {
  font-size: 1.1rem;
  opacity: 0.8;
}

.score-value {
  font-size: 3rem;
  font-weight: bold;
}

h3 {
  text-align: center;
}

#player-list {
  width: 100%;
  margin-bottom: 1.5rem;
}

#player-list th,
#player-list td {
  padding: 0.5rem 0.2rem;
  text-align: center;
}

#player-list tr.current-player td {
  color: var(--accent-color);
  font-weight: bold;
}

.score-cell {
  display: flex;
  gap: 0.4rem;
  justify-content: center;
  align-items: center;
  flex-wrap: nowrap;
}

.leaderboard {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
  width: 100%;
}

.leaderboard h2 {
  margin: 0;
}

.leaderboard ul {
  list-style-type: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
}
</style>
