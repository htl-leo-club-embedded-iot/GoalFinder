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
import { RouterView } from 'vue-router'
import NavigationBar from "@/components/NavigationBar.vue";
import Modal from "@/components/Modal.vue";
import Button from "@/components/Button.vue";
import {useSettingsStore} from "@/stores/settings";
import {useWebSocketStore} from "@/stores/websocket";
import {useGameSessionStore} from "@/stores/gameSession";
import {onMounted, onUnmounted, ref, computed, watch} from "vue";
import {useRouter, useRoute} from "vue-router";
import {useI18n} from "vue-i18n";

const settingsStore = useSettingsStore();
const wsStore = useWebSocketStore();
// Created on every page, not only in the game views, so a game owner reclaims ownership
// after a refresh before the device releases it.
useGameSessionStore();
const connectionModal = ref<InstanceType<typeof Modal> | null>(null);
const router = useRouter();
const route = useRoute();
const dontShowAgain = ref(false);
const { locale } = useI18n();

const hideHeader = computed(() => {
  if (route.name === 'auth' || route.name === 'spectator') return true;
  if (wsStore.isAuthRequired === true && !sessionStorage.getItem('authenticated')) return true;
  return false;
});
const skipConnectionChecks = computed(() => route.name === 'auth' || route.name === 'spectator');

settingsStore.$subscribe(() => {
  settingsStore.scheduleSave();
});

function showConnectionModal() {
  const hidden = localStorage.getItem('hide-connection-modal');
  if (hidden === 'true') return;
  connectionModal.value?.openDialog();
}

function closeConnectionModal() {
  if (dontShowAgain.value) {
    localStorage.setItem('hide-connection-modal', 'true');
  }
  connectionModal.value?.closeDialog();
}

function applySavedAccentColor(): void {
  const savedColor = localStorage.getItem("accent-color");
  if (savedColor) {
    document.documentElement.style.setProperty("--accent-color", savedColor);
  }
}

function applySavedTheme(): void {
  const savedTheme = localStorage.getItem("theme");
  if (savedTheme === "light" || savedTheme === "dark") {
    document.documentElement.setAttribute("data-theme", savedTheme);
  } else {    
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.setAttribute("data-theme", prefersDark ? "dark" : "light");
  }
}

function applySavedLanguage(): void {
  const savedLang = localStorage.getItem("language");
  if (savedLang) {
    locale.value = savedLang;
  }
}

const stopWatcher = watch(() => wsStore.isConnected, (connected) => {
  if (!connected && !skipConnectionChecks.value) {
    showConnectionModal();
  }
});

function onAuthLost(): void {
  sessionStorage.removeItem('authenticated');
  router.replace('/auth');
}

onMounted(() => {
  applySavedAccentColor();
  applySavedTheme();
  applySavedLanguage();

  wsStore.on('auth_lost', onAuthLost);
  wsStore.connect();
  settingsStore.getSettings();

  setTimeout(() => {
    if (!wsStore.isConnected && !skipConnectionChecks.value) {
      showConnectionModal();
    }
  }, 3000);
});

onUnmounted(() => {
  stopWatcher();
  wsStore.off('auth_lost', onAuthLost);
  wsStore.disconnect();
});

</script>

<template>
  <header v-if="!hideHeader">
    <NavigationBar/>
  </header>
  <main>
    <RouterView id="router"/>
  </main>

  <Modal ref="connectionModal" :title="$t('connection.warning_title')" centered hide-close-button>
    <p>{{ $t('connection.warning_message') }}</p>
    <label class="dont-show-again">
      <input type="checkbox" v-model="dontShowAgain" />
      {{ $t('connection.dont_show_again') }}
    </label>
    <div class="connection-modal-actions">
      <Button primary @click="closeConnectionModal">{{ $t('connection.ok') }}</Button>
    </div>
  </Modal>
</template>

<style scoped>
  p {
    color: var(--text);
  }

  #router {
    margin: 0 1%;
  }

  .greyed {
    color: var(--text-secondary);
  }

  .dont-show-again {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    margin-top: 1rem;
    cursor: pointer;
    user-select: none;
  }

  .dont-show-again input[type="checkbox"] {
    cursor: pointer;
    width: 1rem;
    height: 1rem;
    accent-color: var(--accent-color);
  }

  .connection-modal-actions {
    display: flex;
    justify-content: center;
    margin-top: 1rem;
  }

  .connection-modal-actions button {
    min-width: 5rem;
  }
</style>
