// The game's passkey SCHEME: the texts that turn a passkey into a Nano address in the browser. Today only the OWNER uses it, for /admin (the kit's admin
// sign-in, src/client/admin.ts): that address holds no money and opens only the admin. If the game offers its players a passkey later, it takes this same
// scheme: their account, and so every look they buy, then lies at the address these exact texts give.
//
// FROZEN after its first use. Set your game's name in the three texts ONCE (replace "your-game.example" with your domain, for example "mygame.com"),
// run `npm test`, and write the two new vectors that test/scheme.test.ts prints into that test. After the owner's first passkey, or a player's, never edit a
// character: that passkey would give another address. A new scheme is a new versionByte with new texts, never an edit.
export const SCHEME = { input: "your-game.example player v1", salt: "your-game.example", info: "your-game.example player seed v1", versionByte: 1 } as const;
