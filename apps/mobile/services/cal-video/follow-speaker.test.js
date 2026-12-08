const { createSpeakerFollower } = require("./follow-speaker");

test("brief noise and a gap without samples do not count as sustained speech", () => {
  const follow = createSpeakerFollower();

  expect(follow("typing", "current", 0)).toBe("current");
  expect(follow(null, "current", 250)).toBe("current");
  expect(follow("typing", "current", 500)).toBe("current");
  expect(follow("typing", "current", 2_000)).toBe("current");
  expect(follow(null, "current", 2_250)).toBe("current");

  for (let now = 2_500; now < 4_000; now += 250) {
    expect(follow("speaker", "current", now)).toBe("current");
  }
  expect(follow("speaker", "current", 4_000)).toBe("speaker");
});

test("holds the current camera even when another speaker qualifies immediately", () => {
  const follow = createSpeakerFollower();
  let followed = null;

  for (let now = 0; now <= 1_500; now += 250) {
    followed = follow("first", followed, now);
  }
  expect(followed).toBe("first");

  for (let now = 1_750; now < 4_000; now += 250) {
    expect(follow("second", followed, now)).toBe("first");
  }
  expect(follow("second", followed, 4_000)).toBe("second");
});
