const KEY = "axon-pilot-who";
let mine: string | null = null;

/**
 * A random value this browser keeps, so a company's page knows its own visitor again. It says nothing about who
 * they are. `randomUUID` needs https, which a page opened over your own Wi-Fi doesn't have.
 */
export function whoAmI(): string {
  try {
    mine ??= localStorage.getItem(KEY);
  } catch {
    // Without storage they are someone new on their next visit.
  }
  mine ??= Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  try {
    localStorage.setItem(KEY, mine);
  } catch {
    // The same.
  }
  return mine;
}
