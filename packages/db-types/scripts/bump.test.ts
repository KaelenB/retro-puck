import { describe, expect, test } from "vitest";
import { bumpKind, nextVersion } from "./bump.ts";
import type { Snapshot } from "./snapshot.ts";

const base: Snapshot = {
  "nhl.game": {
    game_id: { type: "integer", nullable: false },
    venue: { type: "text", nullable: true },
  },
  "nhl.team": { team_id: { type: "integer", nullable: false } },
};

function edit(fn: (s: Snapshot) => void): Snapshot {
  const copy = structuredClone(base);
  fn(copy);
  return copy;
}

describe("bumpKind", () => {
  test("identical snapshots", () => {
    expect(bumpKind(base, structuredClone(base))).toBe("none");
  });
  test("same columns in a different key order", () => {
    const reordered: Snapshot = {
      "nhl.team": { team_id: { nullable: false, type: "integer" } },
      "nhl.game": {
        venue: { type: "text", nullable: true },
        game_id: { type: "integer", nullable: false },
      },
    };
    expect(bumpKind(base, reordered)).toBe("none");
  });
  test("added column", () => {
    expect(
      bumpKind(
        base,
        edit((s) => {
          s["nhl.game"] = { ...s["nhl.game"], attendance: { type: "integer", nullable: true } };
        }),
      ),
    ).toBe("minor");
  });
  test("added table", () => {
    expect(
      bumpKind(
        base,
        edit((s) => {
          s["nhl.arena"] = { arena_id: { type: "integer", nullable: false } };
        }),
      ),
    ).toBe("minor");
  });
  test("dropped column", () => {
    expect(
      bumpKind(
        base,
        edit((s) => {
          s["nhl.game"] = { game_id: { type: "integer", nullable: false } };
        }),
      ),
    ).toBe("major");
  });
  test("dropped table", () => {
    expect(
      bumpKind(
        base,
        edit((s) => {
          delete s["nhl.team"];
        }),
      ),
    ).toBe("major");
  });
  test("retyped column", () => {
    expect(
      bumpKind(
        base,
        edit((s) => {
          s["nhl.team"] = { team_id: { type: "bigint", nullable: false } };
        }),
      ),
    ).toBe("major");
  });
  test("column became nullable", () => {
    expect(
      bumpKind(
        base,
        edit((s) => {
          s["nhl.team"] = { team_id: { type: "integer", nullable: true } };
        }),
      ),
    ).toBe("major");
  });
  test("column became not null", () => {
    expect(
      bumpKind(
        base,
        edit((s) => {
          s["nhl.game"] = { ...s["nhl.game"], venue: { type: "text", nullable: false } };
        }),
      ),
    ).toBe("minor");
  });
  test("major wins over minor", () => {
    expect(
      bumpKind(
        base,
        edit((s) => {
          delete s["nhl.team"];
          s["nhl.arena"] = { arena_id: { type: "integer", nullable: false } };
        }),
      ),
    ).toBe("major");
  });
});

describe("nextVersion", () => {
  test("first publish", () => {
    expect(nextVersion(null, null, base)).toBe("0.1.0");
  });
  test("major", () => {
    expect(
      nextVersion(
        "1.4.2",
        base,
        edit((s) => {
          delete s["nhl.team"];
        }),
      ),
    ).toBe("2.0.0");
  });
  test("minor", () => {
    expect(
      nextVersion(
        "1.4.2",
        base,
        edit((s) => {
          s["nhl.arena"] = {};
        }),
      ),
    ).toBe("1.5.0");
  });
  test("no change", () => {
    expect(nextVersion("1.4.2", base, base)).toBeNull();
  });
});

describe("nextVersion with output-only changes", () => {
  test("source types changed but columns did not", () => {
    expect(nextVersion("1.4.2", base, base, true)).toBe("1.5.0");
  });
});
