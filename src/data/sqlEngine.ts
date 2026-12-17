import type { WarehouseViewModel } from './warehouse';

export interface SqlQueryResult {
  columns: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  executionMs: number;
}

export interface SqlPreset {
  id: string;
  label: string;
  sql: string;
}

export const SQL_PRESETS: SqlPreset[] = [
  {
    id: 'monthly_rev',
    label: 'Monthly USD Revenue',
    sql: `SELECT
  year_month,
  COUNT(DISTINCT order_id) AS orders,
  SUM(quantity) AS units_sold,
  ROUND(SUM(total_price_usd), 2) AS revenue_usd
FROM fact_order_items
GROUP BY year_month
ORDER BY year_month ASC`,
  },
  {
    id: 'top_products',
    label: 'Top 10 Products',
    sql: `SELECT
  product_name,
  category,
  SUM(quantity) AS units_sold,
  ROUND(SUM(total_price_usd), 2) AS revenue_usd
FROM fact_order_items
GROUP BY product_name, category
ORDER BY revenue_usd DESC
LIMIT 10`,
  },
  {
    id: 'region_currency',
    label: 'Region & Currency Mix',
    sql: `SELECT
  region,
  currency,
  COUNT(DISTINCT order_id) AS orders,
  ROUND(SUM(total_price), 2) AS nominal_total,
  ROUND(SUM(total_price_usd), 2) AS usd_total
FROM fact_order_items
GROUP BY region, currency
ORDER BY usd_total DESC`,
  },
  {
    id: 'vip_customers',
    label: 'Top Returning Customers',
    sql: `SELECT
  full_name,
  country,
  region,
  order_count,
  ROUND(total_spent_usd, 2) AS lifetime_usd
FROM dim_customer
WHERE order_count > 1
ORDER BY lifetime_usd DESC
LIMIT 15`,
  },
  {
    id: 'non_completed',
    label: 'Cancelled & Pending Orders',
    sql: `SELECT
  order_id,
  customer_id,
  order_date,
  status,
  currency,
  total_amount
FROM stg_orders
WHERE status != 'completed'
ORDER BY order_date DESC`,
  },
];

type Row = Record<string, unknown>;

function stripSqlComments(sql: string): string {
  return sql
    .replace(/--[^\n]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .trim()
    .replace(/;+$/, '')
    .trim();
}

function splitTopLevel(input: string, delimiter: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let inSingle = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === "'" && input[i - 1] !== '\\') {
      inSingle = !inSingle;
      current += ch;
      continue;
    }
    if (!inSingle) {
      if (ch === '(') depth += 1;
      else if (ch === ')') depth -= 1;
      else if (depth === 0 && input.slice(i, i + delimiter.length) === delimiter) {
        parts.push(current.trim());
        current = '';
        i += delimiter.length - 1;
        continue;
      }
    }
    current += ch;
  }
  if (current.trim().length > 0) parts.push(current.trim());
  return parts;
}

function splitLogical(expr: string, keyword: 'AND' | 'OR'): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let inSingle = false;
  const upper = expr.toUpperCase();
  const len = keyword.length;

  for (let i = 0; i < expr.length; i += 1) {
    const ch = expr[i];
    if (ch === "'" && expr[i - 1] !== '\\') {
      inSingle = !inSingle;
      current += ch;
      continue;
    }
    if (!inSingle) {
      if (ch === '(') depth += 1;
      else if (ch === ')') depth -= 1;
      else if (depth === 0) {
        const beforeOk = i === 0 || /\s|\)/.test(expr[i - 1]);
        const afterOk = i + len >= expr.length || /\s|\(/.test(expr[i + len]);
        if (beforeOk && afterOk && upper.slice(i, i + len) === keyword) {
          parts.push(current.trim());
          current = '';
          i += len - 1;
          continue;
        }
      }
    }
    current += ch;
  }
  if (current.trim().length > 0) parts.push(current.trim());
  return parts;
}

function parseLiteral(token: string): string | number | boolean | null {
  const trimmed = token.trim();
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  if (trimmed.toUpperCase() === 'NULL') return null;
  if (trimmed.toUpperCase() === 'TRUE') return true;
  if (trimmed.toUpperCase() === 'FALSE') return false;
  const num = Number(trimmed);
  if (!Number.isNaN(num) && trimmed !== '') return num;
  return trimmed;
}

function getColumnValue(row: Row, rawCol: string): unknown {
  const cleaned = rawCol.trim();
  if (cleaned in row) return row[cleaned];
  // Support table-qualified column like f.order_id
  const dotIdx = cleaned.lastIndexOf('.');
  if (dotIdx !== -1) {
    const unqualified = cleaned.slice(dotIdx + 1);
    if (unqualified in row) return row[unqualified];
  }
  const lowerKey = cleaned.toLowerCase();
  for (const key of Object.keys(row)) {
    if (key.toLowerCase() === lowerKey) return row[key];
  }
  return undefined;
}

function evaluateCondition(row: Row, rawCondition: string): boolean {
  const trimmed = rawCondition.trim();
  if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
    // Check matching outer parens
    let depth = 0;
    let wrapsWhole = true;
    for (let i = 0; i < trimmed.length - 1; i += 1) {
      if (trimmed[i] === '(') depth += 1;
      else if (trimmed[i] === ')') depth -= 1;
      if (depth === 0) {
        wrapsWhole = false;
        break;
      }
    }
    if (wrapsWhole) return evaluateCondition(row, trimmed.slice(1, -1));
  }

  const orParts = splitLogical(trimmed, 'OR');
  if (orParts.length > 1) {
    return orParts.some((part) => evaluateCondition(row, part));
  }

  const andParts = splitLogical(trimmed, 'AND');
  if (andParts.length > 1) {
    return andParts.every((part) => evaluateCondition(row, part));
  }

  // IS NULL / IS NOT NULL
  const nullMatch = trimmed.match(/^([a-zA-Z0-9_.]+)\s+IS\s+(NOT\s+)?NULL$/i);
  if (nullMatch) {
    const val = getColumnValue(row, nullMatch[1]);
    const isNull = val === null || val === undefined || val === '';
    return nullMatch[2] ? !isNull : isNull;
  }

  // IN (...) / NOT IN (...)
  const inMatch = trimmed.match(/^([a-zA-Z0-9_.]+)\s+(NOT\s+)?IN\s*\((.+)\)$/i);
  if (inMatch) {
    const val = getColumnValue(row, inMatch[1]);
    const list = splitTopLevel(inMatch[3], ',').map((item) => parseLiteral(item));
    const found = list.some((candidate) => String(candidate) === String(val));
    return inMatch[2] ? !found : found;
  }

  // LIKE / ILIKE
  const likeMatch = trimmed.match(/^([a-zA-Z0-9_.]+)\s+(NOT\s+)?I?LIKE\s+(.+)$/i);
  if (likeMatch) {
    const val = String(getColumnValue(row, likeMatch[1]) ?? '');
    const pattern = String(parseLiteral(likeMatch[3]) ?? '');
    const escaped = pattern
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/%/g, '.*')
      .replace(/_/g, '.');
    const matched = new RegExp(`^${escaped}$`, 'i').test(val);
    return likeMatch[2] ? !matched : matched;
  }

  // Comparison operators
  const compMatch = trimmed.match(/^([a-zA-Z0-9_.]+)\s*(=|!=|<>|>=|<=|>|<)\s*(.+)$/);
  if (!compMatch) {
    throw new Error(`Unsupported WHERE expression: "${trimmed}"`);
  }

  const leftVal = getColumnValue(row, compMatch[1]);
  const op = compMatch[2];
  const rightVal = parseLiteral(compMatch[3]);

  const leftNum = typeof leftVal === 'number' ? leftVal : Number(leftVal);
  const rightNum = typeof rightVal === 'number' ? rightVal : Number(rightVal);
  const numericCompare =
    leftVal !== '' &&
    rightVal !== '' &&
    leftVal !== null &&
    rightVal !== null &&
    !Number.isNaN(leftNum) &&
    !Number.isNaN(rightNum);

  if (op === '=') {
    return numericCompare
      ? leftNum === rightNum
      : String(leftVal ?? '').toLowerCase() === String(rightVal ?? '').toLowerCase();
  }
  if (op === '!=' || op === '<>') {
    return numericCompare
      ? leftNum !== rightNum
      : String(leftVal ?? '').toLowerCase() !== String(rightVal ?? '').toLowerCase();
  }
  if (op === '>') return numericCompare ? leftNum > rightNum : String(leftVal) > String(rightVal);
  if (op === '>=')
    return numericCompare ? leftNum >= rightNum : String(leftVal) >= String(rightVal);
  if (op === '<') return numericCompare ? leftNum < rightNum : String(leftVal) < String(rightVal);
  if (op === '<=')
    return numericCompare ? leftNum <= rightNum : String(leftVal) <= String(rightVal);
  return false;
}

function isAggregateExpr(expr: string): boolean {
  return /\b(COUNT|SUM|AVG|MIN|MAX)\s*\(/i.test(expr);
}

function evaluateAggregateOrScalar(groupRows: Row[], expr: string): unknown {
  const trimmed = expr.trim();

  // Handle ROUND(inner, digits)
  const roundMatch = trimmed.match(/^ROUND\s*\((.+),\s*(\d+)\)$/i);
  if (roundMatch) {
    const innerVal = Number(evaluateAggregateOrScalar(groupRows, roundMatch[1]));
    const digits = Number.parseInt(roundMatch[2], 10);
    const factor = 10 ** digits;
    return Number.isNaN(innerVal) ? null : Math.round(innerVal * factor) / factor;
  }

  // COUNT(*)
  if (/^COUNT\s*\(\s*\*\s*\)$/i.test(trimmed)) {
    return groupRows.length;
  }

  // COUNT(DISTINCT col)
  const countDistinctMatch = trimmed.match(/^COUNT\s*\(\s*DISTINCT\s+([a-zA-Z0-9_.]+)\s*\)$/i);
  if (countDistinctMatch) {
    const set = new Set(
      groupRows
        .map((r) => getColumnValue(r, countDistinctMatch[1]))
        .filter((v) => v !== null && v !== undefined)
    );
    return set.size;
  }

  // COUNT(col)
  const countColMatch = trimmed.match(/^COUNT\s*\(\s*([a-zA-Z0-9_.]+)\s*\)$/i);
  if (countColMatch) {
    return groupRows.filter((r) => {
      const v = getColumnValue(r, countColMatch[1]);
      return v !== null && v !== undefined;
    }).length;
  }

  // SUM / AVG / MIN / MAX
  const aggMatch = trimmed.match(/^(SUM|AVG|MIN|MAX)\s*\(\s*([a-zA-Z0-9_.]+)\s*\)$/i);
  if (aggMatch) {
    const fn = aggMatch[1].toUpperCase();
    const col = aggMatch[2];
    const nums = groupRows
      .map((r) => Number(getColumnValue(r, col)))
      .filter((n) => !Number.isNaN(n));
    if (nums.length === 0) return null;
    if (fn === 'SUM') return Math.round(nums.reduce((a, b) => a + b, 0) * 100) / 100;
    if (fn === 'AVG') return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100;
    if (fn === 'MIN') return Math.min(...nums);
    if (fn === 'MAX') return Math.max(...nums);
  }

  // Scalar column from first row in group
  return getColumnValue(groupRows[0] ?? {}, trimmed);
}

interface ParsedSelectItem {
  expr: string;
  alias: string;
}

function parseSelectItems(selectClause: string): ParsedSelectItem[] {
  return splitTopLevel(selectClause, ',').map((rawItem) => {
    const asMatch = rawItem.match(/^(.+?)\s+AS\s+([a-zA-Z0-9_]+)$/i);
    if (asMatch) {
      return { expr: asMatch[1].trim(), alias: asMatch[2].trim() };
    }
    const cleanExpr = rawItem.trim();
    const dotIdx = cleanExpr.lastIndexOf('.');
    const defaultAlias =
      cleanExpr === '*'
        ? '*'
        : dotIdx !== -1 && /^[a-zA-Z0-9_.]+$/.test(cleanExpr)
          ? cleanExpr.slice(dotIdx + 1)
          : cleanExpr;
    return { expr: cleanExpr, alias: defaultAlias };
  });
}

function resolveTable(model: WarehouseViewModel, rawTableName: string): Row[] {
  const normalized = rawTableName.replace(/^[a-zA-Z0-9_]+\./, '').toLowerCase();
  if (normalized === 'fact_order_items') {
    return model.allFactItems as unknown as Row[];
  }
  if (normalized === 'dim_customer') {
    return model.dimCustomers as unknown as Row[];
  }
  if (normalized === 'dim_product') {
    return model.dimProducts as unknown as Row[];
  }
  if (normalized === 'stg_orders') {
    return model.stgOrders as unknown as Row[];
  }
  throw new Error(
    `Unknown table "${rawTableName}". Available tables: fact_order_items, dim_customer, dim_product, stg_orders.`
  );
}

/**
 * Executes read-only SELECT queries against the active warehouse star schema
 * (fact_order_items, dim_customer, dim_product, stg_orders).
 */
export function runWarehouseSql(model: WarehouseViewModel, rawSql: string): SqlQueryResult {
  const start = performance.now();
  const sql = stripSqlComments(rawSql);

  if (!sql) {
    throw new Error('Enter a SELECT query to execute against the warehouse.');
  }
  if (!/^SELECT\b/i.test(sql)) {
    throw new Error('Only read-only SELECT queries are supported in the Warehouse SQL Runner.');
  }

  // Extract main SQL clauses sequentially
  const pattern =
    /^SELECT\s+([\s\S]+?)\s+FROM\s+([a-zA-Z0-9_.]+)(?:\s+(?:AS\s+)?([a-zA-Z0-9_]+))?(?:\s+(LEFT\s+|INNER\s+)?JOIN\s+([a-zA-Z0-9_.]+)(?:\s+(?:AS\s+)?([a-zA-Z0-9_]+))?\s+ON\s+([a-zA-Z0-9_.]+)\s*=\s*([a-zA-Z0-9_.]+))?(?:\s+WHERE\s+([\s\S]+?))?(?:\s+GROUP\s+BY\s+([\s\S]+?))?(?:\s+HAVING\s+([\s\S]+?))?(?:\s+ORDER\s+BY\s+([\s\S]+?))?(?:\s+LIMIT\s+(\d+))?(?:\s+OFFSET\s+(\d+))?$/i;

  const match = sql.match(pattern);
  if (!match) {
    throw new Error(
      'Unable to parse SQL syntax. Expected: SELECT <cols> FROM <table> [JOIN ...] [WHERE ...] [GROUP BY ...] [ORDER BY ...] [LIMIT n].'
    );
  }

  const [
    ,
    selectClause,
    fromTable,
    fromAlias,
    joinType,
    joinTable,
    joinAlias,
    joinLeftCol,
    joinRightCol,
    whereClause,
    groupByClause,
    havingClause,
    orderByClause,
    limitStr,
    offsetStr,
  ] = match;

  // Guard against mis-parsed keywords as alias (e.g. WHERE/GROUP/ORDER/LIMIT)
  const reservedAliases = new Set(['WHERE', 'GROUP', 'ORDER', 'LIMIT', 'JOIN', 'LEFT', 'INNER', 'HAVING']);
  if (fromAlias && reservedAliases.has(fromAlias.toUpperCase())) {
    throw new Error(`Invalid SQL syntax near "${fromAlias}".`);
  }

  let workingRows: Row[] = resolveTable(model, fromTable).map((r) => ({ ...r }));

  // Optional JOIN
  if (joinTable && joinLeftCol && joinRightCol) {
    const rightRows = resolveTable(model, joinTable);
    const isLeftJoin = Boolean(joinType && joinType.trim().toUpperCase() === 'LEFT');
    const joined: Row[] = [];

    const rightKey = joinRightCol.includes('.') ? joinRightCol.split('.').pop()! : joinRightCol;
    const leftKey = joinLeftCol.includes('.') ? joinLeftCol.split('.').pop()! : joinLeftCol;
    const rightPrefix = joinAlias ?? joinTable;

    for (const lRow of workingRows) {
      const lVal = getColumnValue(lRow, leftKey);
      const matches = rightRows.filter((rRow) => String(getColumnValue(rRow, rightKey)) === String(lVal));
      if (matches.length > 0) {
        for (const m of matches) {
          const merged: Row = { ...m, ...lRow };
          for (const [k, v] of Object.entries(m)) {
            merged[`${rightPrefix}.${k}`] = v;
          }
          joined.push(merged);
        }
      } else if (isLeftJoin) {
        joined.push({ ...lRow });
      }
    }
    workingRows = joined;
  }

  // WHERE filter
  if (whereClause) {
    workingRows = workingRows.filter((row) => evaluateCondition(row, whereClause));
  }

  const selectItems = parseSelectItems(selectClause);
  const hasAggregates = selectItems.some((item) => isAggregateExpr(item.expr));
  const groupCols = groupByClause ? splitTopLevel(groupByClause, ',') : [];

  let resultRows: Row[] = [];
  let columns: string[] = [];

  if (groupCols.length > 0 || hasAggregates) {
    const groups = new Map<string, Row[]>();
    if (groupCols.length === 0) {
      groups.set('__all__', workingRows);
    } else {
      for (const row of workingRows) {
        const key = groupCols.map((col) => String(getColumnValue(row, col) ?? '')).join('\u0001');
        let bucket = groups.get(key);
        if (!bucket) {
          bucket = [];
          groups.set(key, bucket);
        }
        bucket.push(row);
      }
    }

    columns = selectItems.map((i) => i.alias);
    for (const bucket of groups.values()) {
      if (bucket.length === 0 && groupCols.length > 0) continue;
      const out: Row = {};
      for (const item of selectItems) {
        out[item.alias] = evaluateAggregateOrScalar(bucket, item.expr);
      }
      resultRows.push(out);
    }

    if (havingClause) {
      resultRows = resultRows.filter((row) => evaluateCondition(row, havingClause));
    }
  } else {
    const isSelectStar = selectItems.length === 1 && selectItems[0].expr === '*';
    if (isSelectStar) {
      columns = workingRows.length > 0 ? Object.keys(workingRows[0]) : [];
      resultRows = workingRows;
    } else {
      columns = selectItems.map((i) => i.alias);
      resultRows = workingRows.map((row) => {
        const out: Row = {};
        for (const item of selectItems) {
          out[item.alias] = evaluateAggregateOrScalar([row], item.expr);
        }
        return out;
      });
    }
  }

  // ORDER BY
  if (orderByClause) {
    const orderSpecs = splitTopLevel(orderByClause, ',').map((spec) => {
      const m = spec.match(/^([a-zA-Z0-9_.]+)(?:\s+(ASC|DESC))?$/i);
      if (!m) throw new Error(`Invalid ORDER BY clause: "${spec}"`);
      return { col: m[1], dir: (m[2]?.toUpperCase() ?? 'ASC') as 'ASC' | 'DESC' };
    });

    resultRows.sort((a, b) => {
      for (const { col, dir } of orderSpecs) {
        const av = getColumnValue(a, col);
        const bv = getColumnValue(b, col);
        let cmp = 0;
        if (typeof av === 'number' && typeof bv === 'number') {
          cmp = av - bv;
        } else {
          cmp = String(av ?? '').localeCompare(String(bv ?? ''));
        }
        if (cmp !== 0) return dir === 'ASC' ? cmp : -cmp;
      }
      return 0;
    });
  }

  // OFFSET & LIMIT
  const offset = offsetStr ? Number.parseInt(offsetStr, 10) : 0;
  const limit = limitStr ? Number.parseInt(limitStr, 10) : undefined;
  if (offset > 0 || limit !== undefined) {
    resultRows = resultRows.slice(offset, limit !== undefined ? offset + limit : undefined);
  }

  const executionMs = Math.max(0.1, Math.round((performance.now() - start) * 10) / 10);

  return {
    columns,
    rows: resultRows,
    rowCount: resultRows.length,
    executionMs,
  };
}
