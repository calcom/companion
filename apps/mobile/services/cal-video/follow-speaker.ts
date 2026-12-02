export const SPEAKER_SAMPLE_INTERVAL_MS = 250;
const CONFIRM_SPEAKER_MS = 1_500;
const HOLD_SPEAKER_MS = 2_500;

export function createSpeakerFollower() {
  let candidate: string | null = null;
  let candidateSince = 0;
  let lastSampleAt = 0;
  let lastSwitchAt = -Infinity;

  return (activeId: string | null, followedId: string | null, now: number): string | null => {
    const sampleGap = now - lastSampleAt;
    lastSampleAt = now;
    if (activeId === null || activeId === followedId) {
      candidate = null;
      return followedId;
    }
    if (candidate !== activeId || sampleGap > SPEAKER_SAMPLE_INTERVAL_MS * 2) {
      candidate = activeId;
      candidateSince = now;
      return followedId;
    }
    if (
      now - candidateSince < CONFIRM_SPEAKER_MS ||
      (followedId !== null && now - lastSwitchAt < HOLD_SPEAKER_MS)
    ) {
      return followedId;
    }
    lastSwitchAt = now;
    return activeId;
  };
}
