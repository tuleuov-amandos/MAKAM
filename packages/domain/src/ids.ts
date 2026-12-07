let counter = 0;

/** Unique enough for ids inside one document; the server never trusts them. */
export function newId(prefix = "it"): string {
  counter = (counter + 1) % 1_000_000;
  const random = Math.floor(Math.random() * 36 ** 6)
    .toString(36)
    .padStart(6, "0");
  return `${prefix}_${Date.now().toString(36)}${random}${counter.toString(36)}`;
}
