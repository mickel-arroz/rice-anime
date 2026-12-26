import { maxCarpetaLength } from "@rice-anime/shared";
import { describe, expect, test } from "vitest";
import type { AnimeConTitulo } from "../../shared/sitios.ts";
import { carpetaName, episodioOfFile, isCarpetaOf } from "./nombres.ts";

const anime = (title: string, slug = "slug-del-anime"): AnimeConTitulo => ({
  sitio: "jkanime",
  title,
  slug,
});

describe("el nombre de la carpeta", () => {
  test.each([
    ["Karin", "Karin"],
    ["Re:Zero kara Hajimeru", "ReZero kara Hajimeru"],
    ["Fate/Zero: 2nd * Season?", "FateZero 2nd Season"],
    ['<Yuru|Yuri> "Uno" \\ Dos', "YuruYuri Uno Dos"],
    ["Con tabulador\ty\u0000nulo", "Con tabuladorynulo"],
    ["Termina en puntos... ", "Termina en puntos"],
    ["CON", "CON_"],
    ["nul.x", "nul.x_"],
    ["Contra", "Contra"],
    ["Pokémon ☆ 日本", "Pokémon ☆ 日本"],
  ])("de %j es %j", (title, name) => {
    expect(carpetaName(anime(title))).toBe(name);
  });

  test.each(["", "???", "...", "☆☆☆"])(
    "sale del slug si el título, %j, no tiene letras ni números",
    (title) => {
      expect(carpetaName(anime(title, "estrellas"))).toBe("estrellas");
    },
  );

  test("se corta al máximo sin terminar en espacio ni partir un carácter", () => {
    expect(carpetaName(anime("a".repeat(200)))).toHaveLength(80);
    expect(carpetaName(anime(`${"a".repeat(79)} bcd`))).toBe("a".repeat(79));
    expect(carpetaName(anime(`${"a".repeat(79)}😀`))).toBe("a".repeat(79));
    expect(carpetaName(anime("", "b".repeat(200)))).toHaveLength(80);
  });
});

describe("reconocer la carpeta de un Anime", () => {
  const long =
    "Tsuihou Sareta Cheat Fuyo Majutsushi wa Kimama na Second Life wo Ouka suru: Ore wa Buki dake ja Naku";

  test.each([
    ["Naruto", "Naruto"],
    ["Re:Zero kara Hajimeru", "re zero KARA hajimeru"],
    ["Pokémon: Los Viajes", "pokemon - los  viajes!"],
    ["Fate/Zero", "Fate_Zero"],
    [long, long.replace(":", "").slice(0, maxCarpetaLength)],
    // Cortada por otro programa, con otros caracteres por el camino.
    [long, long.replace(":", " -").slice(0, maxCarpetaLength)],
    [`${"a".repeat(79)} bcd`, "a".repeat(79)],
    ["☆☆☆", "slug del anime"],
  ])("%j usa %j", (title, folder) => {
    expect(isCarpetaOf(folder, anime(title))).toBe(true);
  });

  test.each([
    ["Naruto Shippuden", "Naruto"],
    ["Naruto", "Naruto Shippuden"],
    [long, long.slice(0, 60)],
    ["Karin", "☆"],
    ["☆☆☆", "★★★"],
    ["Karin", ""],
  ])("%j no usa %j", (title, folder) => {
    expect(isCarpetaOf(folder, anime(title))).toBe(false);
  });
});

describe("reconocer un Episodio en el disco", () => {
  const file = (name: string, sizeBytes = 1000) => ({ name, sizeBytes });

  test.each([
    ["Karin", 7, "07.mp4"],
    ["Karin", 7, "7.MKV"],
    ["Karin", 7, "007.webm"],
    ["Karin", 1124, "1124.mp4"],
    ["Karin", 7, "Episodio 7.mkv"],
    ["Karin", 7, "episodio_07.avi"],
    ["Karin", 7, "Ep. 07.mp4"],
    ["Karin", 7, "Capítulo 7.mp4"],
    ["Karin", 7, "Karin - 07.mp4"],
    ["Karin", 7, "karin_7.mp4"],
    ["Karin", 7, "Karin Episodio 7.mp4"],
    ["Re:Zero", 7, "ReZero - 07.mp4"],
    ["Mob Psycho 100", 7, "Mob Psycho 100 - 07.mp4"],
    ["Mob Psycho 100", 100, "100.mp4"],
    ["86", 86, "86.mp4"],
    ["Karin", 6.5, "06.5.mp4"],
  ])("de %s, el %d es %j", (title, number, name) => {
    expect(episodioOfFile(file(name), anime(title), "")).toBe(number);
  });

  test.each([
    ["otro número", "Karin", 7, file("08.mp4")],
    ["otro número que lo contiene", "Karin", 7, file("17.mp4")],
    ["un especial", "Karin", 6, file("06.5.mp4")],
    ["un archivo vacío", "Karin", 7, file("07.mp4", 0)],
    ["uno parcial", "Karin", 7, file("07.part")],
    ["uno parcial de otro programa", "Karin", 7, file("07.mp4.crdownload")],
    ["uno que no es un video", "Karin", 7, file("07.srt")],
    ["el número del título", "Mob Psycho 100", 100, file("Mob Psycho 100.mp4")],
    ["dos números", "Karin", 7, file("Karin 2 - 07.mp4")],
    ["una temporada", "Karin", 7, file("S02E07.mp4")],
    ["un rango", "Karin", 7, file("06-07.mp4")],
    ["una resolución", "Karin", 720, file("Karin 07 720.mp4")],
    ["otra versión", "Karin", 7, file("07v2.mp4")],
    ["un extra", "Karin", 7, file("Opening 7.mp4")],
    ["otro Anime", "Karin", 7, file("Naruto - 07.mp4")],
    ["un nombre sin número", "Karin", 7, file("Karin.mp4")],
  ])("%s no cuenta", (_case, title, number, one) => {
    expect(episodioOfFile(one, anime(title), "")).not.toBe(number);
  });

  test("con el título de la carpeta también cuenta, aunque el Anime ahora tenga otro", () => {
    const enCarpeta = (name: string) => episodioOfFile(file(name), anime("Chibi Vampire"), "Karin");
    expect(enCarpeta("Karin - 07.mp4")).toBe(7);
    expect(enCarpeta("Naruto - 07.mp4")).toBeNull();
  });
});
