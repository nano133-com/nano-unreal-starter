-- Sign in from Nanoterra (@nano133/nanoterra/connect). The name and the character that Nanoterra sent at a player's last
-- sign-in stay here, in the game's own database: the game draws that character (the page builds it, the engine shows it).
-- The shape is the nano133 game starter's (its migrations 0003 and 0004).
CREATE TABLE IF NOT EXISTS nanoterra_players (
  address TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  look TEXT NOT NULL,                 -- JSON: the five colours of the player's Nanoterra character
  record TEXT,                        -- JSON: [a, b], the two numbers of the kit's packRecord (the whole character); or NULL
  items TEXT NOT NULL,                -- JSON: the ids of the cosmetics the player owns on Nanoterra
  updated_at INTEGER NOT NULL
);
