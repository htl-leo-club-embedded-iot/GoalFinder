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
import Page from "@/components/Page.vue";
import Button from "@/components/Button.vue";
import VolumeUpIcon from "@/components/icons/VolumeUpIcon.vue";
import InfoCircleIcon from "@/components/icons/InfoCircleIcon.vue";
import LightbulbIcon from "@/components/icons/LightbulbIcon.vue";
import CrosshairIcon from "@/components/icons/CrosshairIcon.vue";
import WifiIcon from "@/components/icons/WifiIcon.vue";
import {onMounted} from "vue";
import {useSettingsStore} from "@/stores/settings";

const settings = useSettingsStore();

onMounted(() => {
  settings.getSettings();
});
</script>

<template>
  <Page :title="$t('header.settings')">
    <div id="settings-nav">
      <RouterLink class="settings-link" to="/settings/audio"><div><VolumeUpIcon/> {{ $t("settings.audio") }}</div></RouterLink>
      <RouterLink class="settings-link" to="/settings/devices"><div><LightbulbIcon/> LED </div></RouterLink>
      <RouterLink class="settings-link" to="/settings/detection"><div><CrosshairIcon/> {{ $t("settings.detection") }}</div></RouterLink>
      <RouterLink class="settings-link" to="/settings/connection"><div><WifiIcon/> {{ $t("settings.connection_short") }}</div></RouterLink>
      <RouterLink class="settings-link" to="/settings/system"><div><InfoCircleIcon/> {{ $t("settings.system") }}</div></RouterLink>
    </div>
    <div v-if="settings.saveError" class="save-error" role="alert">
      <span>{{ $t(settings.saveError) }}</span>
      <Button type="button" @click="settings.saveError = ''">{{ $t("word.close") }}</Button>
    </div>
    <div id="settings-content">
      <RouterView/>
    </div>
  </Page>
</template>

<style scoped>
  #settings-nav {
    display: flex;
    justify-content: flex-start;
    overflow-x: auto;
    gap: 1.5rem;
    border-bottom: 2px solid var(--border-color);
    margin-right: -1rem;
    margin-left: -1rem;
    padding: 0 1rem 0.5rem 1rem;
    font-weight: bold;
    flex-wrap: nowrap;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
  }

  #settings-nav::-webkit-scrollbar {
    display: none;
  }

  @media (min-width: 700px) {
    #settings-nav {
      justify-content: center;
    }
  }

  .save-error {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
    margin-top: 1rem;
    color: #E53935;
    text-align: center;
  }

  .settings-link :hover {
    color: var(--accent-color);
    transition: 0.4s;
  }

  .settings-link > div {
    display: flex;
    gap: 0.5rem;
    white-space: nowrap;
  }

  .router-link-active {
    color: var(--accent-color);
  }
</style>

<style>
#settings-content {
  width: 100%;
}

#settings-content .container {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  padding: 1rem;
  margin: 0;
  gap: 1rem;
  box-sizing: border-box;
}

#settings-content .volume-slider-control {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  gap: 0.5rem;
}

#settings-content .volume-slider-control label {
  text-align: center;
  font-weight: bold;
  display: block;
}

#settings-content .button-container {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: center;
  width: 100%;
}

#settings-content .button-container1 {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: center;
  width: 100%;
}

#settings-content .button {
  margin-left: 0;
}

#settings-content .current-value {
  text-align: center;
  margin-top: 0;
  width: 100%;
}

#settings-content .sound-select {
  margin-top: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  gap: 0.5rem;
}

#settings-content .sound-select label {
  text-align: center;
  font-weight: bold;
}

#settings-content h3 {
  margin: 0;
  color: var(--accent-color);
  font-size: 1.2rem;
}

#settings-content .label-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: 0;
  width: 100%;
  gap: 0.5rem;
}

#settings-content .label-container label {
  text-align: center;
  font-weight: bold;
  display: block;
}

#settings-content .current-mode {
  text-align: center;
  width: 100%;
}

#settings-content .current-mode span {
  font-weight: bold;
}

#settings-content .property-title {
  min-width: 150px;
}
</style>