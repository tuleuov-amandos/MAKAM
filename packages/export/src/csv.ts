import type { Cell, Table } from "./table";

/**
 * CSV for Excel with Russian regional settings: ";" between cells, "," as the
 * decimal mark, CRLF line ends and a UTF-8 byte order mark so Cyrillic opens
 * correctly. Cells with ";", quotes or line breaks are quoted.
 */
export function toCsv(table: Pick<Table, "rows">): string {
  const cell = (v: Cell) => {
    if (v === null) return "";
    const s = typeof v === "number" ? String(v).replace(".", ",") : v;
    return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + table.rows.map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
}
