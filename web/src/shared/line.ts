// A line that the game tells the page (the Nano Page plugin, NanoPage::Tell): a name, then words of key=value.

/** One line of the game: its name and its words. "round result=1 crates=0" is { name: "round", words: { result: "1", crates: "0" } }. */
export function readLine(told: string): { name: string; words: Record<string, string> } {
  const [name = "", ...rest] = told.trim().split(/ +/);
  const words: Record<string, string> = {};
  for (const word of rest) {
    const at = word.indexOf("=");
    if (at > 0) words[word.slice(0, at)] = word.slice(at + 1);
  }
  return { name, words };
}
