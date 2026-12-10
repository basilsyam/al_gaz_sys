import ExcelJS from "exceljs";
import { validate, type Member } from "./validation";
const normalize = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/[\s\p{Cf}\u0640\u064b-\u065f]/gu, "")
    .replace(/[إأآ]/g, "ا")
    .replace(/ة/g, "ه");
const aliases = [
  ["الرمز", "رمز", "رمز المستفيد", "رمز المواطن", "الرمز الحكومي"],
  ["رقم الهوية", "الهوية", "رقم هوية المواطن", "رقم الهوية الوطنية"],
  [
    "الاسم",
    "اسم المواطن",
    "الاسم الكامل",
    "اسم المستفيد",
    "اسم المواطن الرباعي",
  ],
  ["رقم الجوال", "الجوال", "رقم الهاتف", "رقم المحمول", "رقم جوال المواطن"],
];
function value(c: ExcelJS.Cell) {
  if (
    c.type === ExcelJS.ValueType.Formula ||
    c.type === ExcelJS.ValueType.Error ||
    c.value instanceof Date
  )
    return "";
  if (typeof c.value === "number") {
    if (!Number.isSafeInteger(c.value)) return "";
    if (/^0+$/.test(c.numFmt || ""))
      return String(c.value).padStart(Math.min(100, c.numFmt.length), "0");
  }
  return c.text.trim();
}
function headers(s: ExcelJS.Worksheet) {
  let best = { line: 0, cols: [0, 0, 0, 0], score: 0 };
  for (let i = 1; i <= Math.min(50, s.rowCount); i++) {
    const cols = [0, 0, 0, 0];
    s.getRow(i).eachCell((c, j) => {
      const k = aliases.findIndex((a) =>
        a.some((x) => normalize(x) === normalize(c.text)),
      );
      if (k >= 0) cols[k] = cols[k] ? -1 : j;
    });
    const score = cols.filter((x) => x > 0).length;
    if (score > best.score) best = { line: i, cols, score };
  }
  return best;
}
let book: ExcelJS.Workbook;
self.onmessage = async ({ data }) => {
  try {
    if (data.file) {
      book = new ExcelJS.Workbook();
      await book.xlsx.load(await data.file.arrayBuffer());
      const sheets = book.worksheets.map((s) => s.name),
        valid = book.worksheets.filter((s) => headers(s).score === 4);
      self.postMessage({
        sheets,
        selected:
          valid.length === 1
            ? valid[0].name
            : sheets.length === 1
              ? sheets[0]
              : "",
      });
      return;
    }
    const sheet = book.getWorksheet(data.sheet)!;
    const { line, cols } = headers(sheet);
    const missing = cols.findIndex((x) => x <= 0);
    if (missing !== -1) {
      self.postMessage({ error: "عمود مفقود أو مكرر: " + aliases[missing][0] });
      return;
    }
    const rows: Member[] = [];
    sheet.eachRow((r, i) => {
      if (i <= line) return;
      let filled = false;
      r.eachCell((c) => {
        if (c.text.trim() || c.type === ExcelJS.ValueType.Formula)
          filled = true;
      });
      if (!filled) return;
      const [code, id, name, phone] = cols.map((j) => value(r.getCell(j)));
      rows.push({ line: i, code, id, name, phone });
      if (rows.length % 500 === 0)
        self.postMessage({ progress: i + "/" + sheet.rowCount });
    });
    self.postMessage({ rows: validate(rows) });
  } catch {
    self.postMessage({
      error: "تعذرت قراءة الملف. تحقق من صيغة Excel ومحتوى الورقة.",
    });
  }
};
