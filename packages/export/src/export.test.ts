import { describe, expect, it } from "vitest";
import { columnName, crc32, sheetNames, toCsv, toXlsx, utf8, zipStore } from "./index";


// The package has no DOM or Node types; the test runner (Node) has TextDecoder.
declare const TextDecoder: new () => { decode(b: Uint8Array): string };
const text = (b: Uint8Array) => new TextDecoder().decode(b);

describe("utf8", () => {
  it("encodes Cyrillic and astral characters", () => {
    expect([...utf8("Aж€😀")]).toEqual([0x41, 0xd0, 0xb6, 0xe2, 0x82, 0xac, 0xf0, 0x9f, 0x98, 0x80]);
    expect(text(utf8("Боковина ⌀ 5"))).toBe("Боковина ⌀ 5");
  });
});

describe("toCsv", () => {
  it("uses ; and decimal commas, quotes special cells, starts with a BOM", () => {
    const csv = toCsv({ rows: [["Деталь", "Площадь"], ['Полка "А"; левая', 0.25], [null, 3]] });
    expect(csv).toBe('﻿Деталь;Площадь\r\n"Полка ""А""; левая";0,25\r\n;3\r\n');
  });
});

describe("zip", () => {
  it("CRC-32 check value", () => {
    expect(crc32(utf8("123456789"))).toBe(0xcbf43926);
  });

  it("stored archive layout: local header, data, central directory, end record", () => {
    const z = zipStore([{ name: "a.txt", data: utf8("hi") }]);
    const v = new DataView(z.buffer);
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    expect(text(z.slice(30, 35))).toBe("a.txt");
    expect(text(z.slice(35, 37))).toBe("hi");
    expect(v.getUint32(37, true)).toBe(0x02014b50);
    // 30 + 5 + 2 bytes of the file, 46 + 5 of the directory, 22 of the end record.
    expect(z.length).toBe(37 + 51 + 22);
    expect(v.getUint32(z.length - 22, true)).toBe(0x06054b50);
    expect(v.getUint32(z.length - 22 + 12, true)).toBe(51); // directory size
    expect(v.getUint32(z.length - 22 + 16, true)).toBe(37); // directory offset
  });
});

describe("xlsx", () => {
  it("column names", () => {
    expect([0, 25, 26, 51, 52, 701, 702].map(columnName)).toEqual(["A", "Z", "AA", "AZ", "BA", "ZZ", "AAA"]);
  });

  it("sheet names follow Excel rules", () => {
    expect(sheetNames(["Детали", "Детали", "a/b", "", "x".repeat(40)])).toEqual(["Детали", "Детали 2", "a b", "Лист4", "x".repeat(31)]);
  });

  it("writes cells: strings inline and escaped, numbers as values, bold header", () => {
    const z = toXlsx([{ name: "Детали", rows: [["Деталь", "Кол-во"], ["A & <B>", 2]] }]);
    const s = text(z);
    expect(s).toContain('<sheet name="Детали" sheetId="1" r:id="rId1"/>');
    expect(s).toContain('<c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">Деталь</t></is></c>');
    expect(s).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">A &amp; &lt;B&gt;</t></is></c>');
    expect(s).toContain('<c r="B2"><v>2</v></c>');
    expect(s).toContain("xl/worksheets/sheet1.xml");
  });
});
