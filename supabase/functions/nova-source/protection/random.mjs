const encoder = new TextEncoder();

function bytesFromSeed(seed) {
  if (seed === undefined) return crypto.getRandomValues(new Uint8Array(32));
  if (seed instanceof Uint8Array && seed.byteLength === 32) return new Uint8Array(seed);
  if (typeof seed === "string" && /^[0-9a-f]{64}$/i.test(seed)) {
    return Uint8Array.from(seed.match(/../g), (part) => Number.parseInt(part, 16));
  }
  throw new Error("BUILD_SEED_MUST_BE_32_BYTES");
}

async function digestHex(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export class BuildRandom {
  static async create(seed) {
    const seedBytes = bytesFromSeed(seed);
    const key = await crypto.subtle.importKey("raw", seedBytes, "AES-CTR", false, ["encrypt"]);
    const stream = new Uint8Array(await crypto.subtle.encrypt(
      { name: "AES-CTR", counter: new Uint8Array(16), length: 64 },
      key,
      // Bound the stream to four times the accepted source size. Identifier
      // generation consumes one byte per character, leaving ample material
      // for per-node choices and every independent VM region.
      new Uint8Array(4 * 1024 * 1024),
    ));
    return new BuildRandom(stream, await digestHex(seedBytes));
  }

  constructor(stream, commitment) {
    this.stream = stream;
    this.commitment = commitment;
    this.offset = 0;
  }

  take(count) {
    if (this.offset + count > this.stream.byteLength) throw new Error("BUILD_RANDOMNESS_EXHAUSTED");
    const value = this.stream.subarray(this.offset, this.offset + count);
    this.offset += count;
    return value;
  }

  u32() {
    const value = this.take(4);
    return ((value[0] | (value[1] << 8) | (value[2] << 16) | (value[3] << 24)) >>> 0);
  }

  int(max) {
    if (!Number.isSafeInteger(max) || max <= 0) return 0;
    const limit = Math.floor(0x100000000 / max) * max;
    let value;
    do value = this.u32(); while (value >= limit);
    return value % max;
  }

  bool() { return (this.u32() & 1) === 1; }
  pick(values) { return values[this.int(values.length)]; }

  shuffle(values) {
    const copy = [...values];
    for (let index = copy.length - 1; index > 0; index--) {
      const swap = this.int(index + 1);
      [copy[index], copy[swap]] = [copy[swap], copy[index]];
    }
    return copy;
  }

  name(prefix = "_") {
    const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
    let value = prefix;
    for (const byte of this.take(12)) value += alphabet[byte % alphabet.length];
    return value;
  }
}

export async function sha256Hex(value) {
  return digestHex(typeof value === "string" ? encoder.encode(value) : value);
}
