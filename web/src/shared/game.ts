// The game's public words.

export const GAME = {
  name: "Raft Starter",
  line: "Push the crates off. Don't tip the raft.",
  // What the listing file (/nano-game.json) says about the game: Nanoterra's "Launch my game" reads it.
  creator: { name: "Your name" },
  // The two pictures of the listing, in public/art (a wide one and a tall one).
  art: { wide: "/art/wide.jpg", tall: "/art/tall.jpg" },
  // The ONE switch for the player's body. "nanoterra": the page builds the nano133 kit's character (the body that a player
  // has on Nanoterra, or the kit's first body) and the game draws it: the game's C++ needs a UNanoBodyComponent on the
  // player's actor. "own": the page builds no body, and the game shows its own character. A game with no such component
  // says "own".
  character: "nanoterra" as "nanoterra" | "own",
  multiplayer: false,
  regions: ["Global"],
  ages: "18+",
} as const;
