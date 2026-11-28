// Dock music pop-out: the Spotify + / like button's visibility, enabled state and label.
import { describe, expect, test } from "bun:test";
import { likeButtonState } from "../music/like";

const base = { uri: "spotify:track:abc", liked: false, busy: false, fromSpotify: true, connected: true as boolean | null };

describe("Spotify like button", () => {
  test("only shows when Spotify is the player", () => {
    expect(likeButtonState({ ...base, fromSpotify: false }).show).toBe(false);
    expect(likeButtonState(base).show).toBe(true);
  });

  test("says what a click does and reflects the liked state", () => {
    expect(likeButtonState(base)).toEqual({ show: true, disabled: false, label: "Save to Liked Songs" });
    expect(likeButtonState({ ...base, liked: true }).label).toBe("Remove from Liked Songs");
    expect(likeButtonState({ ...base, busy: true }).disabled).toBe(true);
  });

  test("waits for the track, and points to Settings when Spotify isn't connected", () => {
    expect(likeButtonState({ ...base, uri: null }).disabled).toBe(true);
    expect(likeButtonState({ ...base, connected: null }).disabled).toBe(true);
    const off = likeButtonState({ ...base, uri: null, connected: false });
    expect(off.disabled).toBe(false);
    expect(off.label).toContain("connect Spotify");
  });
});
