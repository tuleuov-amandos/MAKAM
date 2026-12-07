import { describe, expect, it } from "vitest";
import { parseMaterialTable } from "./material-import";

describe("parseMaterialTable", () => {
  it("tab-separated table from Excel, columns in any order, prices with spaces", () => {
    const text = [
      "Название\tТип\tПроизводитель\tАртикул\tДлина\tШирина\tТолщина\tЦена\tТекстура",
      "ЛДСП Дуб Барокко Ристретто К 537 RW\tЛДСП\tУльтрадекор\tE150329\t2800\t2070\t16\t19 400\tда",
      "МДФ шлифованная 2800*2070*8\tмдф\tПавловский ДОК\tП55992\t2800\t2070\t8\t12 700 ₸\t",
    ].join("\n");
    const r = parseMaterialTable(text);
    expect(r.errors).toEqual([]);
    expect(r.rows).toEqual([
      {
        line: 2,
        kind: "chipboard",
        name: "ЛДСП Дуб Барокко Ристретто К 537 RW",
        supplier: "Ультрадекор",
        article: "E150329",
        thickness: 16,
        sheetLength: 2800,
        sheetWidth: 2070,
        price: 19400,
        grain: true,
      },
      expect.objectContaining({ line: 3, kind: "mdf", price: 12700, grain: false, article: "П55992" }),
    ]);
  });

  it("CSV with ; and quotes; optional columns may be missing", () => {
    const r = parseMaterialTable('﻿Тип;Название;Толщина\r\nХДФ;"ХДФ 4; нешлифованный";4\r\n');
    expect(r.errors).toEqual([]);
    expect(r.rows[0]).toMatchObject({ kind: "hdf", name: "ХДФ 4; нешлифованный", thickness: 4, sheetLength: null, price: null, supplier: null });
  });

  it("explains bad rows by line and keeps the good ones", () => {
    const r = parseMaterialTable(["Тип;Название;Толщина;Длина;Ширина;Цена", "Стекло;X;16;;;", "ЛДСП;Y;16,5;2800;;abc", "ЛДСП;Z;16;2800;2070;20600"].join("\n"));
    expect(r.rows.map((x) => x.name)).toEqual(["Z"]);
    expect(r.errors).toEqual([
      "Строка 2: тип «Стекло» — нужен ЛДСП, МДФ, ХДФ, Фанера, Столешница или Другое",
      "Строка 3: толщина — целое число мм от 1 до 200; укажите и длину, и ширину листа (или ни то, ни другое); цена — целое число тенге",
    ]);
  });

  it("required columns", () => {
    expect(parseMaterialTable("Название;Цена\nX;1").errors).toEqual(["В первой строке нет столбцов: Тип, Толщина"]);
    expect(parseMaterialTable("").errors).toEqual(["Таблица пустая"]);
  });
});
