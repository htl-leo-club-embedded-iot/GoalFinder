#pragma once

#include "GameSession.h"
#include "Singleton.h"

/** Outcome of one game timer tick. */
enum class TimerTick {
    NONE,          /**< No countdown is running; the session did not change. */
    COUNTED_DOWN,  /**< The remaining turn time decreased by one second. */
    EXPIRED        /**< The remaining turn time reached zero; the turn is a miss. */
};

class GameManager : public Singleton<GameManager> {
public:
    GameSession* GetSession();

    void StartGame(GameMode mode, uint8_t presetIndex, uint8_t playerSetIndex);
    void StopGame();

    void RecordHit(uint8_t playerIndex);
    void RecordMiss(uint8_t playerIndex);
    void AdvanceTurn();

    /**
     * Advances the turn countdown by one second.
     *
     * Does not record the miss when the countdown expires. The caller must do
     * that through the regular miss path so a timeout is announced (sound, LED,
     * `miss` event) exactly like a detected miss.
     *
     * @return What happened to the countdown; NONE for games without a turn
     *         timer (e.g. free play) or when no game is running.
     */
    TimerTick TickTimer();

private:
    friend class Singleton<GameManager>;
    GameManager();
    GameSession _session;
};
