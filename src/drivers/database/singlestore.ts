import { ColumnType } from "@outerbase/sdk-transform";
import {
  DatabaseHeader,
  DatabaseResultSet,
  DatabaseRow,
  QueryableBaseDriver,
} from "../base-driver";
import { getSQLStatementType } from "../sql-helper";

interface SingleStoreDataApiColumn {
  name?: string;
  dataType?: string;
  nullable?: boolean;
}

interface SingleStoreDataApiQueryResult {
  columns?: SingleStoreDataApiColumn[];
  rows?: unknown[][];
}

interface SingleStoreDataApiQueryResponse {
  results?: SingleStoreDataApiQueryResult[];
  error?: {
    code?: number | string;
    message?: string;
  };
}

interface SingleStoreDataApiExecResponse {
  lastInsertId?: number;
  rowsAffected?: number;
  error?: {
    code?: number | string;
    message?: string;
  };
}

interface SingleStoreDataApiAuth {
  token?: string;
  username?: string;
  password?: string;
}

function normalizeSingleStoreDataApiUrl(url: string) {
  let trimmed = url.trim();

  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = "https://" + trimmed;
  }

  const parsed = new URL(trimmed);

  if (
    parsed.hostname.endsWith(".svc.singlestore.com") &&
    parsed.port &&
    parsed.pathname === "/"
  ) {
    parsed.port = "";
  }

  const normalized = parsed.toString().replace(/\/+$/, "");
  const apiIndex = normalized.indexOf("/api/v2");

  if (apiIndex >= 0) {
    return normalized.slice(0, apiIndex);
  }

  return normalized;
}

function inferColumnType(type?: string) {
  const normalized = (type ?? "").toUpperCase();

  if (
    normalized.includes("INT") ||
    normalized === "BIT" ||
    normalized === "BOOL" ||
    normalized === "BOOLEAN"
  ) {
    return ColumnType.INTEGER;
  }

  if (
    normalized.includes("DECIMAL") ||
    normalized.includes("DOUBLE") ||
    normalized.includes("FLOAT") ||
    normalized.includes("REAL")
  ) {
    return ColumnType.REAL;
  }

  if (normalized.includes("BLOB") || normalized.includes("BINARY")) {
    return ColumnType.BLOB;
  }

  return ColumnType.TEXT;
}

function makeHeaders(columns: SingleStoreDataApiColumn[] = []) {
  const headerSet = new Set<string>();

  return columns.map((column, columnIndex): DatabaseHeader => {
    const colName = column.name || `column_${columnIndex + 1}`;
    let renameColName = colName;

    for (let i = 0; i < 20; i++) {
      if (!headerSet.has(renameColName)) break;
      renameColName = `__${colName}_${i}`;
    }

    headerSet.add(renameColName);

    return {
      name: renameColName,
      displayName: colName,
      originalType: column.dataType ?? null,
      type: inferColumnType(column.dataType),
    };
  });
}

function transformQueryResult(
  result: SingleStoreDataApiQueryResult | undefined
): DatabaseResultSet {
  const headers = makeHeaders(result?.columns);
  const rows = (result?.rows ?? []).map((row) =>
    headers.reduce((acc, header, index) => {
      acc[header.name] = row[index];
      return acc;
    }, {} as DatabaseRow)
  );

  return {
    rows,
    headers,
    stat: {
      rowsAffected: 0,
      rowsRead: rows.length,
      rowsWritten: null,
      queryDurationMs: null,
    },
  };
}

function transformExecResult(
  result: SingleStoreDataApiExecResponse
): DatabaseResultSet {
  return {
    rows: [],
    headers: [],
    stat: {
      rowsAffected: result.rowsAffected ?? 0,
      rowsRead: null,
      rowsWritten: result.rowsAffected ?? null,
      queryDurationMs: null,
    },
    lastInsertRowid: result.lastInsertId,
  };
}

function shouldUseQueryEndpoint(statement: string) {
  const normalized = statement.trim().replace(/\s+/g, " ").toUpperCase();
  const statementType = getSQLStatementType(statement);

  return (
    statementType === "SELECT" ||
    normalized.startsWith("WITH ") ||
    normalized.startsWith("SHOW ") ||
    normalized.startsWith("DESCRIBE ") ||
    normalized.startsWith("DESC ") ||
    normalized.startsWith("EXPLAIN ")
  );
}

export class SingleStoreDataApiQueryable implements QueryableBaseDriver {
  protected baseUrl: string;

  constructor(
    url: string,
    protected auth: SingleStoreDataApiAuth,
    protected database?: string
  ) {
    this.baseUrl = normalizeSingleStoreDataApiUrl(url);
  }

  protected getAuthorizationHeader() {
    if (this.auth.username) {
      return "Basic " + btoa(`${this.auth.username}:${this.auth.password ?? ""}`);
    }

    return `Bearer ${this.auth.token ?? ""}`;
  }

  protected async request<T>(path: string, statement: string): Promise<T> {
    const response = await fetch("/proxy/singlestore", {
      method: "POST",
      headers: {
        Authorization: this.getAuthorizationHeader(),
        "Content-Type": "application/json",
        "x-singlestore-url": `${this.baseUrl}${path}`,
      },
      body: JSON.stringify({
        sql: statement,
        ...(this.database ? { database: this.database } : {}),
      }),
    });

    const text = await response.text();
    let json: SingleStoreDataApiQueryResponse | SingleStoreDataApiExecResponse = {};

    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = {};
    }

    if (!response.ok) {
      const errorMessage =
        typeof json?.error === "string" ? json.error : json?.error?.message;

      throw new Error(errorMessage ?? text ?? response.statusText);
    }

    if (json?.error) {
      throw new Error(json.error.message ?? "SingleStore Data API error");
    }

    return json as T;
  }

  async query(stmt: string): Promise<DatabaseResultSet> {
    if (shouldUseQueryEndpoint(stmt)) {
      const response = await this.request<SingleStoreDataApiQueryResponse>(
        "/api/v2/query/tuples",
        stmt
      );

      return transformQueryResult(response.results?.[0]);
    }

    const response = await this.request<SingleStoreDataApiExecResponse>(
      "/api/v2/exec",
      stmt
    );

    return transformExecResult(response);
  }

  async transaction(stmts: string[]): Promise<DatabaseResultSet[]> {
    const result: DatabaseResultSet[] = [];

    for (const stmt of stmts) {
      result.push(await this.query(stmt));
    }

    return result;
  }

  async batch(stmts: string[]): Promise<DatabaseResultSet[]> {
    return this.transaction(stmts);
  }
}
