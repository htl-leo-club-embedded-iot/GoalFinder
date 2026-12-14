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
import { sha256 } from "js-sha256";

import type { GameAck, GameSetRequest, GameSnapshot } from "@/models/game";

import { encryptIfAvailable } from "../utils/crypto";

export type EventCallback = (data?: any) => void;

/**
 * Rejection reason of a request the device answered with an `error` message.
 *
 * @param {string} code - Error code sent by the device, e.g. `permission_denied`
 */
export class DeviceError extends Error {
    public readonly code: string;

    constructor(code: string) {
        super(code);
        this.code = code;
    }
}

export const useWebSocketStore = defineStore("websocket", () => {
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let connectTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectAttempts = 0;
    let connectionEpoch = 0;
    let connectAttemptId = 0;
    let manualDisconnect = false;
    let candidateUrls: string[] = [];
    let candidateIndex = 0;

    const WS_DEFAULT_PORT = "81";
    const WS_CONNECT_TIMEOUT_MS = 2000;
    const WS_CONNECT_TIMEOUT_LOCAL_HOST_MS = 1800;
    const WS_CONNECT_TIMEOUT_IP_MS = 1400;
    const WS_DNS_FALLBACK_MS = 1200;
    const WS_LAST_URL_STORAGE_KEY = "goalfinder.ws.lastUrl";
    const AUTH_HASH_STORAGE_KEY = "goalfinder.auth.passwordHash";

    // Keys that have to be sent encrypted
    const SENSITIVE_SEND_KEYS = new Set([
        "wifiPassword",
        "devicePassword",
        "extNWPWD",
        "externalNetworkPassword",
        "extNWEnterprisePassword",
        "extNWEnterpriseClientPrivateKey",
    ]);

    const isSensitiveKeyForSend = (key: string): boolean => !!key && SENSITIVE_SEND_KEYS.has(key);        

    const MAX_RECONNECT_DELAY = 5000;
    const BASE_RECONNECT_DELAY = 500;

    const isConnected = ref(false);
    const isAuthRequired = ref<boolean | null>(null);
    const currentSourceType = ref<string>("wa-no-auth");
    const isWriteAuthorized = computed(() => currentSourceType.value !== "wa-no-auth");

    const eventListeners = new Map<string, Set<EventCallback>>();

    type MessageHandler = (msg: any) => void;
    type MessageMatcher = (msg: any) => boolean;
    type PendingHandler = {
        requestType: string;
        handler: MessageHandler;
        matcher?: MessageMatcher;
        reject?: (error: Error) => void;
        timeoutId?: ReturnType<typeof setTimeout> | null;
    };
    const pendingHandlers = new Map<string, PendingHandler[]>();

    function clearConnectTimeout(): void {
        if (connectTimeoutTimer) {
            clearTimeout(connectTimeoutTimer);
            connectTimeoutTimer = null;
        }
    }

    function clearPendingHandlers(reason: string): void {
        if (pendingHandlers.size === 0) return;

        pendingHandlers.forEach((handlers) => {
            handlers.forEach((entry) => {
                if (entry.timeoutId) {
                    clearTimeout(entry.timeoutId);
                    entry.timeoutId = null;
                }

                if (entry.reject) {
                    entry.reject(new Error(reason));
                    entry.reject = undefined;
                }
            });
        });

        pendingHandlers.clear();
    }

    function isIpHostname(hostname: string): boolean {
        const ipv4Pattern = /^\d{1,3}(\.\d{1,3}){3}$/;
        return ipv4Pattern.test(hostname) || hostname.includes(":");
    }

    function getHostnameFromUrl(url: string): string {
        try {
            return new URL(url).hostname.toLowerCase();
        } catch (error) {
            console.warn(error);
            return "";
        }
    }

    function getConnectTimeoutMs(wsUrl: string): number {
        const hostname = getHostnameFromUrl(wsUrl);
        if (hostname.endsWith(".local")) {
            return WS_CONNECT_TIMEOUT_LOCAL_HOST_MS;
        }
        if (isIpHostname(hostname)) {
            return WS_CONNECT_TIMEOUT_IP_MS;
        }

        return WS_CONNECT_TIMEOUT_MS;
    }

    function buildWsUrl(protocol: string, hostname: string, port: string): string | null {
        if (!hostname) return null;

        try {
            const url = new URL(window.location.href);
            url.protocol = protocol;
            url.hostname = hostname;
            url.port = port;
            url.pathname = "/";
            url.search = "";
            url.hash = "";
            return url.toString();
        } catch {
            return null;
        }
    }

    function getRememberedWsUrl(protocol: string): string | null {
        try {
            const remembered = localStorage.getItem(WS_LAST_URL_STORAGE_KEY);
            if (!remembered) return null;

            const url = new URL(remembered);
            url.protocol = protocol;
            if (!url.port) {
                url.port = WS_DEFAULT_PORT;
            }
            url.pathname = "/";
            url.search = "";
            url.hash = "";
            return url.toString();
        } catch {
            return null;
        }
    }

    function rememberWsUrl(url: string): void {
        try {
            localStorage.setItem(WS_LAST_URL_STORAGE_KEY, url);
        } catch {
            // Ignore storage access issues (private browsing / restricted contexts).
        }
    }

    function getWsCandidateUrls(): string[] {
        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        const urls: string[] = [];
        const currentLocation = new URL(window.location.href);

        const addCandidate = (candidate: string | null) => {
            if (!candidate || urls.includes(candidate)) return;
            urls.push(candidate);
        };

        addCandidate(buildWsUrl(protocol, currentLocation.hostname, WS_DEFAULT_PORT));

        if (currentLocation.port && currentLocation.port !== "80" && currentLocation.port !== "443") {
            addCandidate(buildWsUrl(protocol, currentLocation.hostname, currentLocation.port));
        }

        addCandidate(getRememberedWsUrl(protocol));
        addCandidate(buildWsUrl(protocol, "goalfinder.local", WS_DEFAULT_PORT));
        addCandidate(buildWsUrl(protocol, "192.168.4.1", WS_DEFAULT_PORT));

        return urls;
    }

    function tryConnectCandidate(epoch: number): void {
        if (epoch !== connectionEpoch || manualDisconnect) return;

        if (candidateIndex >= candidateUrls.length) {
            ws = null;
            scheduleReconnect();
            return;
        }

        const wsUrl = candidateUrls[candidateIndex];
        const timeoutMs = getConnectTimeoutMs(wsUrl);
        const attemptId = ++connectAttemptId;
        const currentHostname = getHostnameFromUrl(wsUrl);
        const nextCandidate = candidateIndex + 1 < candidateUrls.length ? candidateUrls[candidateIndex + 1] : null;
        const nextHostname = nextCandidate ? getHostnameFromUrl(nextCandidate) : "";
        const shouldApplyDnsFallback = candidateIndex > 0 && currentHostname.endsWith(".local") && isIpHostname(nextHostname);
        let opened = false;
        let dnsFallbackTimer: ReturnType<typeof setTimeout> | null = null;
        let socket: WebSocket;

        console.log(`[WS] Connecting (${candidateIndex + 1}/${candidateUrls.length}): ${wsUrl}`);

        try {
            socket = new WebSocket(wsUrl);
            ws = socket;
        } catch (error) {
            console.error(`[WS] Failed to create socket for ${wsUrl}:`, error);
            candidateIndex++;
            tryConnectCandidate(epoch);
            return;
        }

        const isCurrentAttempt = () =>
            epoch === connectionEpoch && !manualDisconnect && attemptId === connectAttemptId;

        const clearDnsFallbackTimer = () => {
            if (dnsFallbackTimer) {
                clearTimeout(dnsFallbackTimer);
                dnsFallbackTimer = null;
            }
        };

        const advanceToNextCandidate = (reason: string) => {
            if (isCurrentAttempt()) {
                console.warn(`[WS] ${reason}: ${wsUrl}`);
                connectAttemptId++;
                clearConnectTimeout();
                clearDnsFallbackTimer();

                socket.onopen = null;
                socket.onclose = null;
                socket.onerror = null;
                socket.onmessage = null;

                try {
                    socket.close();
                } catch (e) {
                    console.warn(e);
                }

                candidateIndex++;
                tryConnectCandidate(epoch);
            }
        };

        clearConnectTimeout();
        connectTimeoutTimer = setTimeout(() => {
            if (isCurrentAttempt() && socket.readyState === WebSocket.CONNECTING) {   
                advanceToNextCandidate(`Connection timeout (${timeoutMs}ms)`);
            }
        }, timeoutMs);

        if (shouldApplyDnsFallback) {
            dnsFallbackTimer = setTimeout(() => {
                if (isCurrentAttempt() && socket.readyState === WebSocket.CONNECTING) {
                    advanceToNextCandidate(`DNS fallback (${WS_DNS_FALLBACK_MS}ms)`);
                }
            }, WS_DNS_FALLBACK_MS);
        }

        socket.onopen = () => {
            if (isCurrentAttempt()) {
                opened = true;
                clearConnectTimeout();
                clearDnsFallbackTimer();
                // The device keeps authentication per connection, so a new socket starts
                // unauthenticated even if the previous one was authenticated.
                currentSourceType.value = "wa-no-auth";
                isConnected.value = true;
                reconnectAttempts = 0;
                rememberWsUrl(wsUrl);
                ws = socket;

                console.log(`[WS] Connected: ${wsUrl}`);
                send({ type: "is_auth" });
            } else {
                socket.close();
            }
        };

        socket.onclose = () => {
            if (epoch !== connectionEpoch || attemptId !== connectAttemptId) return;

            clearConnectTimeout();
            clearDnsFallbackTimer();
            const wasConnected = opened || isConnected.value;
            isConnected.value = false;
            if (ws === socket) {
                ws = null;
            }

            console.log(`[WS] Disconnected: ${wsUrl}`);

            if (manualDisconnect) {
                clearPendingHandlers("WebSocket disconnected");
                return;
            }

            clearPendingHandlers("WebSocket connection lost");

            if (!wasConnected && candidateIndex + 1 < candidateUrls.length) {
                candidateIndex++;
                tryConnectCandidate(epoch);
                return;
            }

            scheduleReconnect();
        };

        socket.onerror = (error) => {
            if (!isCurrentAttempt()) return;
            console.error(`[WS] Error on ${wsUrl}:`, error);
        };

        socket.onmessage = (event: MessageEvent) => {
            if (!isCurrentAttempt()) return;
            handleMessage(event.data);
        };
    }

    function connect(): void {
        manualDisconnect = false;

        if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
            return;
        }

        candidateUrls = getWsCandidateUrls();
        if (candidateUrls.length === 0) {
            console.error("[WS] No valid WebSocket endpoints available");
            scheduleReconnect();
            return;
        }

        candidateIndex = 0;
        connectionEpoch++;
        tryConnectCandidate(connectionEpoch);
    }

    function disconnect(): void {
        manualDisconnect = true;
        connectionEpoch++;
        connectAttemptId++;
        candidateUrls = [];
        candidateIndex = 0;

        if (reconnectTimer) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
        }

        clearConnectTimeout();
        clearPendingHandlers("WebSocket disconnected");

        if (ws) {
            const socket = ws;
            ws = null;

            socket.onopen = null;
            socket.onclose = null;
            socket.onerror = null;
            socket.onmessage = null;

            try {
                socket.close(1000, "manual disconnect");
            } catch {
                socket.close();
            }
        }

        isConnected.value = false;
    }

    function waitForConnection(timeoutMs: number): Promise<void> {
        return new Promise((resolve, reject) => {
            if (ws?.readyState === WebSocket.OPEN || isConnected.value) {
                resolve();
            } else {
                if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
                    connect();
                }

                let finished = false;
                let timer: ReturnType<typeof setTimeout> | null = null;

                const stopWatch = watch(isConnected, (connected) => {
                    if (!connected || finished) return;
                    finished = true;
                    if (timer) {
                        clearTimeout(timer);
                    }
                    stopWatch();
                    resolve();
                });

                timer = setTimeout(() => {
                    if (finished) return;
                    finished = true;
                    stopWatch();
                    reject(new Error("Timeout waiting for WebSocket connection"));
                }, timeoutMs);
            }
        });
    }

    function scheduleReconnect(): void {
        if (manualDisconnect) return;
        if (reconnectTimer) return;

        const delay = Math.min(BASE_RECONNECT_DELAY * Math.pow(2, reconnectAttempts), MAX_RECONNECT_DELAY);
        reconnectAttempts++;

        reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            connect();
        }, delay);
    }

    function parseMessage(raw: string): any {
        let msg: any = null;
        try {
            msg = JSON.parse(raw);
        } catch {
            console.warn("[WS] Invalid JSON:", raw);
        }
        return msg;
    }

    function resolvePendingResponse(type: string, msg: any): void {
        const handlers = pendingHandlers.get(type);
        if (handlers && handlers.length > 0) {
            const matchedIndex = handlers.findIndex(
                (entry) => !entry.matcher || entry.matcher(msg),
            );
            if (matchedIndex >= 0) {
                const [entry] = handlers.splice(matchedIndex, 1);
                if (handlers.length === 0) pendingHandlers.delete(type);
                entry.handler(msg);
            }
        }
    }

    /**
     * Rejects the oldest request of the given type that still waits for its response.
     *
     * The device answers a denied request with an `error` message instead of the expected
     * response type, so without this the request would only fail after its timeout.
     *
     * @param {unknown} requestType - `messageType` echoed by the device
     * @param {unknown} errorCode - `error` sent by the device, e.g. `permission_denied`
     */
    function rejectPendingRequest(requestType: unknown, errorCode: unknown): void {
        let isRejected = false;

        pendingHandlers.forEach((handlers, responseType) => {
            const index = isRejected
                ? -1
                : handlers.findIndex((entry) => entry.requestType === requestType);
            if (index >= 0) {
                const [entry] = handlers.splice(index, 1);
                if (handlers.length === 0) pendingHandlers.delete(responseType);
                if (entry.timeoutId) {
                    clearTimeout(entry.timeoutId);
                    entry.timeoutId = null;
                }
                entry.reject?.(new DeviceError(String(errorCode ?? "error")));
                entry.reject = undefined;
                isRejected = true;
            }
        });
    }

    function handleMessage(raw: string): void {
        const msg = parseMessage(raw);
        const type = typeof msg?.type === "string" ? msg.type : "";

        if (type !== "") {
            if (msg.sourceType) {
                currentSourceType.value = msg.sourceType;
            }

            if (type === "event" && msg.event) {
                emit(msg.event);
            }

            if (type === "is_auth_result") {
                isAuthRequired.value = msg.isPasswordProtected ?? false;
                authenticateAutomatically();
            }

            if (type === "connected") {
                emit("connected");
            }

            if (type === "error") {
                rejectPendingRequest(msg.messageType, msg.error);
            }

            resolvePendingResponse(type, msg);
            emit(type, msg);
        }
    }

    function on(event: string, callback: EventCallback): void {
        if (!eventListeners.has(event)) {
            eventListeners.set(event, new Set());
        }
        eventListeners.get(event)!.add(callback);
    }

    function off(event: string, callback: EventCallback): void {
        eventListeners.get(event)?.delete(callback);
    }

    function emit(event: string, data?: any): void {
        const listeners = eventListeners.get(event);
        if (listeners) {
            listeners.forEach((cb) => cb(data));
        }
    }


    function send(data: Record<string, unknown>): void {
        if (ws?.readyState === WebSocket.OPEN) {
            const withSource = { ...data, sourceType: currentSourceType.value };
            ws.send(JSON.stringify(withSource));
        }
    }

    async function sendAndWait(data: Record<string, unknown>, responseType: string, timeoutMs = 5000, matcher?: MessageMatcher): Promise<any> {
        await waitForConnection(timeoutMs);

        return new Promise((resolve, reject) => {
            const pending: PendingHandler = {
                requestType: String(data.type),
                matcher,
                handler: (msg: any) => {
                    if (pending.timeoutId) {
                        clearTimeout(pending.timeoutId);
                        pending.timeoutId = null;
                    }
                    pending.reject = undefined;
                    resolve(msg);
                },
                reject,
            };

            const timer = setTimeout(() => {
                const handlers = pendingHandlers.get(responseType);
                if (handlers) {
                    const idx = handlers.indexOf(pending);
                    if (idx >= 0) handlers.splice(idx, 1);
                    if (handlers.length === 0) pendingHandlers.delete(responseType);
                }
                pending.reject = undefined;
                reject(new Error(`Timeout waiting for ${responseType}`));
            }, timeoutMs);

            pending.timeoutId = timer;

            if (!pendingHandlers.has(responseType)) {
                pendingHandlers.set(responseType, []);
            }
            pendingHandlers.get(responseType)!.push(pending);

            send(data);
        });
    }

    function loadSettings(timeoutMs = 5000): Promise<Record<string, any>> {
        return sendAndWait({ type: "get_settings" }, "settings", timeoutMs)
            .then((msg: any) => msg?.data ?? {});
    }

    function sendGetSettings(): void {
        send({ type: "get_settings" });
    }

    function sendSetSetting(key: string, value: any): void {
        if (isSensitiveKeyForSend(key) && typeof value === "string") {
            encryptIfAvailable(value)
                .then((enc) => send({ type: "set_settings", key, value: enc }))
                .catch(() => send({ type: "set_settings", key, value }));
        } else {
            send({ type: "set_settings", key, value });
        }
    }

    async function setSettingAndWait(key: string, value: any, timeoutMs = 5000): Promise<any> {
        let sendValue = value;
        if (isSensitiveKeyForSend(key) && typeof value === "string") {
            try {
                sendValue = await encryptIfAvailable(value);
            } catch (e) {
                console.warn("Failed to encrypt sensitive field, sending plaintext", e);
                sendValue = value;
            }
        }

        return sendAndWait(
            { type: "set_settings", key, value: sendValue },
            "setting_ack",
            timeoutMs,
            (msg: any) => msg?.key === key,
        );
    }

    /**
     * Requests the full game snapshot from the device (`game_get`).
     *
     * The response and the `game_state` broadcasts share one message type. Only the response
     * carries the configuration, so the matcher skips broadcasts that arrive in between.
     *
     * @param {number} timeoutMs - Time to wait for the response
     * @returns {Promise<GameSnapshot>} Session, scores and stored configuration
     */
    function loadGameSnapshot(timeoutMs = 5000): Promise<GameSnapshot> {
        return sendAndWait(
            { type: "game_get" },
            "game_state",
            timeoutMs,
            (msg: any) => msg?.data?.playerSets !== undefined,
        ).then((msg: any) => msg.data as GameSnapshot);
    }

    /**
     * Sends a `game_set` action and waits for its `game_ack`.
     *
     * @param {GameSetRequest} request - The action and its parameters
     * @param {number} timeoutMs - Time to wait for the acknowledgement
     * @returns {Promise<GameAck>} The acknowledgement, also when `success` is false
     * @throws {DeviceError} The device rejected the request, e.g. `permission_denied`
     * @throws {Error} No acknowledgement arrived in time
     */
    function setGameAndWait(request: GameSetRequest, timeoutMs = 5000): Promise<GameAck> {
        return sendAndWait({ type: "game_set", data: request }, "game_ack", timeoutMs)
            .then((msg: any) => msg as GameAck);
    }

    function sendRestart(): void {
        send({ type: "restart" });
    }

    function sendFactoryReset(): void {
        send({ type: "factory_reset" });
    }

    function readAuthHash(): string | null {
        let hash: string | null = null;
        try {
            hash = sessionStorage.getItem(AUTH_HASH_STORAGE_KEY);
        } catch {
            // Ignore storage access issues (private browsing / restricted contexts).
        }
        return hash;
    }

    function storeAuthHash(hash: string): void {
        try {
            sessionStorage.setItem(AUTH_HASH_STORAGE_KEY, hash);
        } catch {
            // Ignore storage access issues (private browsing / restricted contexts).
        }
    }

    function removeAuthHash(): void {
        try {
            sessionStorage.removeItem(AUTH_HASH_STORAGE_KEY);
        } catch {
            // Ignore storage access issues (private browsing / restricted contexts).
        }
    }

    /**
     * Authenticates the current connection as `wa-auth`.
     *
     * On a password protected device the hash is kept in `sessionStorage`, so the connection
     * can be authenticated again after a reconnect or a page refresh. This is an interim
     * solution: the stored hash is password-equivalent. The process is reviewed in #257.
     * Emits `authenticated` on success.
     *
     * @param {string} passwordHash - SHA-256 hex hash of the device password
     * @returns {Promise<any>} The `auth_result` message
     */
    async function authenticate(passwordHash: string): Promise<any> {
        const result = await sendAndWait({ type: "auth", passwordHash }, "auth_result");

        if (result?.success) {
            if (isAuthRequired.value === true) {
                storeAuthHash(passwordHash);
            }
            emit("authenticated");
        }

        return result;
    }

    /**
     * Authenticates a new connection without user interaction.
     *
     * A device without a password accepts the hash of the empty password. A password protected
     * device gets the hash stored after the last successful login. If the device rejects the
     * stored hash (for example because the password changed), the hash is dropped and
     * `auth_lost` is emitted so the app can show the login page again.
     */
    function authenticateAutomatically(): void {
        const storedHash = readAuthHash();
        let passwordHash: string | null = null;

        if (isAuthRequired.value === false) {
            passwordHash = sha256("");
        } else if (storedHash !== null) {
            passwordHash = storedHash;
        }

        if (passwordHash !== null) {
            authenticate(passwordHash)
                .then((result: any) => {
                    const isRejected = !result?.success && !result?.timeout;
                    if (isRejected && isAuthRequired.value === true) {
                        removeAuthHash();
                        emit("auth_lost");
                    }
                })
                .catch((error: unknown) => {
                    console.warn("[WS] Automatic authentication failed:", error);
                });
        }
    }

    function sendPing(): void {
        send({ type: "ping" });
    }

    function sendIdentify(role: string): void {
        send({ type: "identify", role });
    }

    function waitForAuthStatus(): Promise<boolean> {
        return new Promise((resolve) => {
            if (isAuthRequired.value !== null) {
                resolve(isAuthRequired.value);
                return;
            }

            if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
                connect();
            }

            const unwatch = watch(isAuthRequired, (val) => {
                if (val !== null) {
                    unwatch();
                    resolve(val);
                }
            });

            setTimeout(() => {
                if (isAuthRequired.value === null) {
                    unwatch();
                    isAuthRequired.value = false;
                    resolve(false);
                }
            }, 5000);
        });
    }

    return {
        isConnected,
        isAuthRequired,
        currentSourceType,
        isWriteAuthorized,
        connect,
        disconnect,
        on,
        off,
        send,
        sendAndWait,
        loadSettings,
        sendGetSettings,
        sendSetSetting,
        setSettingAndWait,
        loadGameSnapshot,
        setGameAndWait,
        sendRestart,
        sendFactoryReset,
        authenticate,
        sendPing,
        sendIdentify,
        waitForAuthStatus,
    };
});

export type WebSocketStore = ReturnType<typeof useWebSocketStore>;
