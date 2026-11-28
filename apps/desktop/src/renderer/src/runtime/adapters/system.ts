import type { Clock, IdGenerator } from '@client-core'

const ULID_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

export const systemClock: Clock = {
  now: () => Date.now(),
  mark: () => performance.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}

export function createUlid(now = Date.now()): string {
  let time = Math.max(0, Math.floor(now))
  let timePart = ''
  for (let index = 0; index < 10; index += 1) {
    timePart = ULID_ALPHABET[time % 32]! + timePart
    time = Math.floor(time / 32)
  }
  const bytes = new Uint8Array(16)
  globalThis.crypto.getRandomValues(bytes)
  let randomPart = ''
  for (const byte of bytes) randomPart += ULID_ALPHABET[byte % 32]!
  return timePart + randomPart
}

export const ulidGenerator: IdGenerator = {
  next: () => createUlid(),
}