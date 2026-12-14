<script setup lang="ts">
import { computed, ref } from "vue"
import Container from "@/components/Container.vue";
import ToggleButton from "@/components/ToggleButton.vue";
import ReorderIcon from "@/components/icons/ReorderIcon.vue";
import GameCard from "@/views/games/components/GameCard.vue";
import { GAME_MODES } from "@/views/games/gameModes";
import { useFavouritesStore } from "@/stores/favourites";

const dragMode = ref(false)
const favouritesStore = useFavouritesStore()

const sortedGames = computed(() => {
  const lookup = new Map(GAME_MODES.map((g) => [g.gameName, g]))
  return favouritesStore.sortedGameNames.map((name) => lookup.get(name)!).filter(Boolean)
})
</script>

<template>
  <Container :title="$t('header.games')">
    <p>{{ $t("description.gameModes_description") }}</p>

    <div class="toggle-row">
      <ToggleButton v-model="dragMode"><ReorderIcon /></ToggleButton>
    </div>

    <div class="card-list">
      <GameCard
        v-for="game in sortedGames"
        :key="game.gameName"
        :title="game.titleKey"
        :description="game.descriptionKey"
        :to="game.route"
        :game-name="game.gameName"
        :drag-mode="dragMode"
      />
    </div>
  </Container>
</template>

<style>
.card-list {
  margin-top: 0.5rem;
  padding: 0 1rem;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.toggle-row {
  display: flex;
  justify-content: center;
  margin: 0.5rem 0;
}

p {
  text-align: center;
  margin-bottom: 1rem;
}
</style>
