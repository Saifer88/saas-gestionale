package com.pirris.dto.export;

import java.util.List;

/**
 * A row of the data export that can also be written as one CSV line. Each
 * implementation lists its column names and cell values in the same order
 * (no reflection, so it stays safe for the native image).
 */
public interface CsvRow {

    /** Cell values in header order. {@code Number}/{@code Boolean} are written raw, anything else as text. */
    List<Object> cells();
}
