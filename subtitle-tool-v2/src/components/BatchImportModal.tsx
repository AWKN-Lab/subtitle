import { useState, useCallback, useRef } from "react";
import "./BatchImportModal.css";

export interface ImportMapping {
  titleColumn: number;
  contentColumn: number;
  tagsColumn: number;
}

export interface ImportRow {
  title: string;
  content: string;
  tags: string;
  rawData: Record<string, any>;
}

export interface ImportResult {
  total: number;
  success: number;
  failed: number;
  errors: Array<{ row: number; error: string }>;
}

interface BatchImportModalProps {
  visible: boolean;
  onClose: () => void;
  onImport: (rows: ImportRow[]) => Promise<ImportResult>;
}

const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === '"') {
      if (quoted && next === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
      continue;
    }

    if (char === "," && !quoted) {
      row.push(cell);
      cell = "";
      continue;
    }

    if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }

    cell += char;
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
};

const ACCEPTED_EXTENSIONS = [".csv"];

export default function BatchImportModal({
  visible,
  onClose,
  onImport,
}: BatchImportModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [data, setData] = useState<string[][]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<ImportMapping>({
    titleColumn: 0,
    contentColumn: 1,
    tagsColumn: -1,
  });
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parseFile = useCallback(async (selectedFile: File) => {
    setError(null);
    setImportResult(null);

    const extension = "." + selectedFile.name.split(".").pop()?.toLowerCase();
    if (!ACCEPTED_EXTENSIONS.includes(extension)) {
      setError("不支持的文件格式，请上传 UTF-8 CSV 文件");
      return;
    }

    try {
      const text = await selectedFile.text();
      const rows = parseCsv(text).filter((row) => row.some((cell) => cell.trim()));

      if (rows.length === 0) {
        setError("文件内容为空");
        return;
      }

      const headerRow = rows[0].map((header, index) =>
        String(header || "")
          .replace(index === 0 ? /^\uFEFF/ : /$^/, "")
          .trim()
      );
      const dataRows = rows.slice(1).filter((row) => row.some((cell) => cell.trim()));

      setHeaders(headerRow);
      setData(dataRows);
      setFile(selectedFile);

      const titleIdx = headerRow.findIndex((h) =>
        ["标题", "title", "名称", "name"].some((kw) =>
          h.toLowerCase().includes(kw)
        )
      );
      const contentIdx = headerRow.findIndex((h) =>
        ["内容", "content", "文本", "text", "字幕", "subtitle"].some((kw) =>
          h.toLowerCase().includes(kw)
        )
      );
      const tagsIdx = headerRow.findIndex((h) =>
        ["标签", "tag", "标签", "label"].some((kw) =>
          h.toLowerCase().includes(kw)
        )
      );

      setMapping({
        titleColumn: titleIdx >= 0 ? titleIdx : 0,
        contentColumn: contentIdx >= 0 ? contentIdx : (titleIdx >= 0 && titleIdx < headerRow.length - 1 ? titleIdx + 1 : 1),
        tagsColumn: tagsIdx >= 0 ? tagsIdx : -1,
      });
    } catch (err) {
      setError("CSV 解析失败，请检查引号和列分隔格式");
      console.error("[BatchImport] Parse error:", err);
    }
  }, []);

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const selectedFile = e.target.files?.[0];
      if (selectedFile) {
        parseFile(selectedFile);
      }
    },
    [parseFile]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const droppedFile = e.dataTransfer.files?.[0];
      if (droppedFile) {
        parseFile(droppedFile);
      }
    },
    [parseFile]
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleImport = useCallback(async () => {
    if (data.length === 0) return;

    setImporting(true);
    setImportResult(null);
    setError(null);

    const importRows: ImportRow[] = data.map((row) => ({
      title: String(row[mapping.titleColumn] || "").trim(),
      content: String(row[mapping.contentColumn] || "").trim(),
      tags: mapping.tagsColumn >= 0 ? String(row[mapping.tagsColumn] || "").trim() : "",
      rawData: row,
    }));

    const validRows = importRows.filter(
      (r) => r.title || r.content
    );

    if (validRows.length === 0) {
      setError("没有有效的数据行");
      setImporting(false);
      return;
    }

    try {
      const result = await onImport(validRows);
      setImportResult(result);
    } catch (err) {
      setError("导入过程出错");
      console.error("[BatchImport] Import error:", err);
    } finally {
      setImporting(false);
    }
  }, [data, mapping, onImport]);

  const handleReset = useCallback(() => {
    setFile(null);
    setData([]);
    setHeaders([]);
    setMapping({ titleColumn: 0, contentColumn: 1, tagsColumn: -1 });
    setImportResult(null);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, []);

  const handleClose = useCallback(() => {
    handleReset();
    onClose();
  }, [handleReset, onClose]);

  if (!visible) return null;

  return (
    <div className="batch-import-overlay" onClick={handleClose}>
      <div className="batch-import-modal" onClick={(e) => e.stopPropagation()}>
        <div className="batch-import-header">
          <h2>📥 批量导入任务</h2>
          <button className="batch-import-close" onClick={handleClose}>
            ×
          </button>
        </div>

        <div className="batch-import-content">
          {!file && !importResult && (
            <div
              className={`batch-import-dropzone ${isDragging ? "dragging" : ""}`}
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                style={{ display: "none" }}
              />
              <div className="dropzone-icon">📁</div>
              <p className="dropzone-text">
                拖拽文件到此处，或点击选择文件
              </p>
              <p className="dropzone-hint">
                支持 UTF-8 CSV 格式
              </p>
            </div>
          )}

          {error && (
            <div className="batch-import-error">
              <span>⚠️</span> {error}
            </div>
          )}

          {importResult && (
            <div className="batch-import-result">
              <h3>📊 导入完成</h3>
              <div className="result-summary">
                <div className="result-item success">
                  <span className="result-count">{importResult.success}</span>
                  <span className="result-label">成功</span>
                </div>
                <div className="result-item failed">
                  <span className="result-count">{importResult.failed}</span>
                  <span className="result-label">失败</span>
                </div>
                <div className="result-item total">
                  <span className="result-count">{importResult.total}</span>
                  <span className="result-label">总计</span>
                </div>
              </div>
              {importResult.errors.length > 0 && (
                <div className="result-errors">
                  <h4>错误列表：</h4>
                  <ul>
                    {importResult.errors.slice(0, 10).map((err, idx) => (
                      <li key={idx}>
                        第{err.row}行: {err.error}
                      </li>
                    ))}
                    {importResult.errors.length > 10 && (
                      <li className="more-errors">
                        ... 还有 {importResult.errors.length - 10} 个错误
                      </li>
                    )}
                  </ul>
                </div>
              )}
              <div className="result-actions">
                <button className="btn-secondary" onClick={handleReset}>
                  继续导入
                </button>
                <button className="btn-primary" onClick={handleClose}>
                  完成
                </button>
              </div>
            </div>
          )}

          {file && data.length > 0 && !importResult && (
            <>
              <div className="batch-import-file-info">
                <span className="file-icon">📄</span>
                <span className="file-name">{file.name}</span>
                <span className="file-rows">{data.length} 行数据</span>
                <button className="btn-text" onClick={handleReset}>
                  重新选择
                </button>
              </div>

              <div className="batch-import-preview">
                <h3>📋 数据预览</h3>
                <div className="preview-table-wrapper">
                  <table className="preview-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        {headers.map((header, idx) => (
                          <th
                            key={idx}
                            className={
                              idx === mapping.titleColumn
                                ? "mapped-title"
                                : idx === mapping.contentColumn
                                ? "mapped-content"
                                : idx === mapping.tagsColumn
                                ? "mapped-tags"
                                : ""
                            }
                          >
                            {header || `列${idx + 1}`}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.slice(0, 5).map((row, rowIdx) => (
                        <tr key={rowIdx}>
                          <td>{rowIdx + 1}</td>
                          {row.map((cell, cellIdx) => (
                            <td
                              key={cellIdx}
                              className={
                                cellIdx === mapping.titleColumn
                                  ? "mapped-title"
                                  : cellIdx === mapping.contentColumn
                                  ? "mapped-content"
                                  : cellIdx === mapping.tagsColumn
                                  ? "mapped-tags"
                                  : ""
                              }
                            >
                              {String(cell || "").slice(0, 50)}
                              {String(cell || "").length > 50 ? "..." : ""}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {data.length > 5 && (
                  <p className="preview-more">
                    还有 {data.length - 5} 行数据...
                  </p>
                )}
              </div>

              <div className="batch-import-mapping">
                <h3>🔗 列映射</h3>
                <div className="mapping-fields">
                  <div className="mapping-field">
                    <label>标题列：</label>
                    <select
                      value={mapping.titleColumn}
                      onChange={(e) =>
                        setMapping((m) => ({
                          ...m,
                          titleColumn: parseInt(e.target.value),
                        }))
                      }
                    >
                      {headers.map((h, idx) => (
                        <option key={idx} value={idx}>
                          {h || `列${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="mapping-field">
                    <label>内容列：</label>
                    <select
                      value={mapping.contentColumn}
                      onChange={(e) =>
                        setMapping((m) => ({
                          ...m,
                          contentColumn: parseInt(e.target.value),
                        }))
                      }
                    >
                      {headers.map((h, idx) => (
                        <option key={idx} value={idx}>
                          {h || `列${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="mapping-field">
                    <label>标签列：</label>
                    <select
                      value={mapping.tagsColumn}
                      onChange={(e) =>
                        setMapping((m) => ({
                          ...m,
                          tagsColumn: parseInt(e.target.value),
                        }))
                      }
                    >
                      <option value={-1}>不使用</option>
                      {headers.map((h, idx) => (
                        <option key={idx} value={idx}>
                          {h || `列${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="batch-import-actions">
                <button className="btn-secondary" onClick={handleClose}>
                  取消
                </button>
                <button
                  className="btn-primary"
                  onClick={handleImport}
                  disabled={importing}
                >
                  {importing ? "导入中..." : `导入 ${data.length} 条任务`}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}