"use client";

import { useState } from "react";
import { previewImportAction, readCsvHeaders, runImportAction } from "@/app/setup/actions";
import { MainButton } from "@/components/MainButton";
import { IMPORT_FIELDS, type ImportKind } from "@/lib/import-fields";

type MappedRow = {
  line: number;
  values: Record<string, string>;
  problems: string[];
  skip: boolean;
};

export function ImportForm({ kind, disabled }: { kind: ImportKind; disabled: boolean }) {
  const fields = IMPORT_FIELDS[kind];
  const [csv, setCsv] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Record<string, number>>({});
  const [rows, setRows] = useState<MappedRow[] | null>(null);
  const [message, setMessage] = useState("");

  async function onFile(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    const result = await readCsvHeaders(text, kind);
    setCsv(text);
    setHeaders(result.headers);
    setMapping(result.mapping);
    setRows(null);
    setMessage("");
  }

  async function preview() {
    const data = new FormData();
    data.set("kind", kind);
    data.set("csv", csv);
    for (const field of fields) data.set(`map_${field.key}`, String(mapping[field.key] ?? -1));
    const result = await previewImportAction(undefined, data);
    if ("preview" in result && result.preview) {
      setRows(result.preview.rows);
      setMessage("");
    } else if ("message" in result) {
      setMessage(result.message ?? "Please check the file.");
    }
  }

  async function run() {
    const data = new FormData();
    data.set("kind", kind);
    data.set("csv", csv);
    for (const field of fields) data.set(`map_${field.key}`, String(mapping[field.key] ?? -1));
    const result = await runImportAction(undefined, data);
    setMessage(result.message ?? "");
  }

  return (
    <div className="style-stack">
      <label className="auth-form">
        File
        <input
          type="file"
          accept=".csv,text/csv"
          disabled={disabled}
          onChange={(event) => onFile(event.target.files?.[0])}
        />
      </label>
      {headers.length > 0 ? (
        <div className="auth-form">
          {fields.map((field) => (
            <label key={field.key}>
              {field.label}
              <select
                value={mapping[field.key] ?? -1}
                disabled={disabled}
                onChange={(event) =>
                  setMapping((current) => ({ ...current, [field.key]: Number(event.target.value) }))
                }
              >
                <option value={-1}>Not in the file</option>
                {headers.map((header, index) => (
                  <option key={`${header}-${index}`} value={index}>
                    {header}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <MainButton type="button" disabled={disabled} onClick={preview}>
            Show preview
          </MainButton>
        </div>
      ) : null}
      {rows ? (
        <div className="card">
          <table className="preview-table">
            <thead>
              <tr>
                <th>Row</th>
                {fields.map((field) => (
                  <th key={field.key}>{field.label}</th>
                ))}
                <th>Problems</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.line} className={row.problems.length ? "preview-problem" : undefined}>
                  <td>{row.line}</td>
                  {fields.map((field) => (
                    <td key={field.key}>{row.values[field.key]}</td>
                  ))}
                  <td>{row.problems.join(" ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <MainButton type="button" disabled={disabled} onClick={run}>
            Import
          </MainButton>
        </div>
      ) : null}
      {message ? <p className="form-message">{message}</p> : null}
    </div>
  );
}
