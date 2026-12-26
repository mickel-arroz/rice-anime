import { sitioPrincipal, verificationNoticeMs } from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createVerificationNotifier } from "./notification.ts";

/** Lo que se le mostró al Usuario. */
const { shown } = vi.hoisted(() => ({ shown: [] as string[] }));

vi.mock("electron", () => ({
  Notification: class {
    static isSupported = () => true;
    options: { title: string; body: string };
    constructor(options: { title: string; body: string }) {
      this.options = options;
    }
    on() {}
    close() {}
    show() {
      shown.push(this.options.body);
    }
  },
}));

beforeEach(() => {
  shown.length = 0;
  vi.useFakeTimers();
});
afterEach(() => void vi.useRealTimers());

function setUp() {
  const world = { isNeeded: true, esperan: null as string | null };
  const notifyVerification = createVerificationNotifier({
    sitio: sitioPrincipal,
    isNeeded: () => world.isNeeded,
    getEsperan: () => world.esperan,
  });
  return { world, notifyVerification };
}

test("cuenta a los Episodios que se apartaron mientras tanto", () => {
  const { world, notifyVerification } = setUp();
  notifyVerification(() => {});
  world.esperan = "3 Episodios la esperan.";
  vi.advanceTimersByTime(verificationNoticeMs);
  expect(shown).toEqual(["3 Episodios la esperan."]);
});

test("sin Episodios que la esperen, dice cómo pasarla", () => {
  setUp().notifyVerification(() => {});
  vi.advanceTimersByTime(verificationNoticeMs);
  expect(shown).toEqual(["Pulsa para abrirla. Después seguimos solos."]);
});

test("si ya no hace falta, no notifica", () => {
  const { world, notifyVerification } = setUp();
  notifyVerification(() => {});
  world.isNeeded = false;
  vi.advanceTimersByTime(verificationNoticeMs);
  expect(shown).toEqual([]);
});
