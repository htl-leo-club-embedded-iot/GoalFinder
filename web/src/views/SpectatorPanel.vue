<script setup lang="ts">
/**
 * SpectatorPanel - Read-only view of the device-owned game for spectators.
 *
 * Shows the total hits and misses of the current (or last) game as reported by the device,
 * so a refresh shows the same numbers. Reading the game needs no authentication.
 *
 * @component
 */
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useGameSessionStore } from "@/stores/gameSession";
import Card from "@/components/Card.vue";
import HomeIcon from "@/components/icons/HomeIcon.vue";

const route = useRoute();
const router = useRouter();
const game = useGameSessionStore();

const origin = computed(() => {
  const o = route.query.origin;
  return o === "app" ? "app" : "auth";
});

function goHome() {
  const path = origin.value === "app" ? "/" : "/auth";
  router.push(path);
}
</script>

<template>
  <div id="spectator-page">
    <div id="spectator-top-bar">
      <button id="home-button" @click="goHome" :title="$t('header.home')">
        <HomeIcon />
      </button>
    </div>

    <div id="spectator-content">
      <Card id="score-card" glow="true">
        <div class="score-container">
          <div class="score-item">
            <span class="score-label">{{ $t("word.hits") }}</span>
            <span class="score-value hits">{{ game.totalHits }}</span>
          </div>
          <div class="score-item">
            <span class="score-label">{{ $t("word.misses") }}</span>
            <span class="score-value misses">{{ game.totalMisses }}</span>
          </div>
        </div>
        <p v-if="!game.isRunning" class="no-game">{{ $t("spectator.no_game") }}</p>
      </Card>
    </div>
  </div>
</template>

<style scoped>
#spectator-page {
  height: 100dvh;
  display: flex;
  flex-direction: column;
}

#spectator-top-bar {
  flex-shrink: 0;
  padding: 0.75rem 1rem;
  display: flex;
  align-items: center;
}

#home-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.5rem;
  border-radius: var(--corner-radius);
  border: 2px solid var(--border-color);
  background: transparent;
  color: var(--text-color);
  cursor: pointer;
  transition: 0.3s;
}

#home-button:hover {
  border-color: var(--accent-color);
  color: var(--accent-color);
}

#home-button svg {
  width: 1.3rem;
  height: 1.3rem;
}

#spectator-content {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
}

#score-card {
  width: 100%;
  max-width: 400px;
}

.score-container {
  display: flex;
  gap: 3rem;
  justify-content: center;
  padding: 2rem 1rem;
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

.no-game {
  text-align: center;
  opacity: 0.8;
  margin: 0 0 1rem 0;
}

@media (max-width: 768px) {
  .score-container {
    gap: 2rem;
  }

  .score-value {
    font-size: 2.5rem;
  }
}
</style>
