package com.meditrack.util;

import java.sql.Date;
import java.sql.Time;
import java.sql.Timestamp;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class JdbcRowHelper {

    private static final DateTimeFormatter TS_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    private JdbcRowHelper() {}

    public static Map<String, Object> normalizeRow(Map<String, Object> row) {
        if (row == null) return null;
        Map<String, Object> out = new LinkedHashMap<>();
        for (Map.Entry<String, Object> e : row.entrySet()) {
            out.put(e.getKey(), normalizeValue(e.getValue()));
        }
        return out;
    }

    public static List<Map<String, Object>> normalizeRows(List<Map<String, Object>> rows) {
        return rows.stream().map(JdbcRowHelper::normalizeRow).toList();
    }

    private static Object normalizeValue(Object val) {
        if (val instanceof Date d) {
            return d.toLocalDate().toString();
        }
        if (val instanceof Time t) {
            return t.toLocalTime().format(DateTimeFormatter.ofPattern("HH:mm:ss"));
        }
        if (val instanceof Timestamp ts) {
            return ts.toLocalDateTime().format(TS_FMT);
        }
        return val;
    }
}
