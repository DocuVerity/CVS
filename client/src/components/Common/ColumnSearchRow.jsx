import React from 'react';

/**
 * ColumnSearchRow — renders a <tr> row inside <thead> with per-column search inputs.
 * Drop this as the second row in your table's <thead>.
 *
 * Props:
 *   columns        — Array of { key, label } objects (same as passed to table header)
 *   columnFilters  — Object { [key]: searchValue }
 *   onFilterChange — (key, value) => void  (from useColumnSearch.setColumnFilter)
 *   hasCheckbox    — boolean, whether first col is a checkbox (adds empty col)
 *   hasActions     — boolean, whether there's an explicit "Actions" column
 *   thClassName    — extra className for <th> cells (optional)
 */
const ColumnSearchRow = ({
    columns,
    columnFilters,
    onFilterChange,
    hasCheckbox = false,
    hasActions = false,
    thClassName = ''
}) => {
    return (
        <tr className="border-b border-gray-100">
            {/* Checkbox placeholder column */}
            {hasCheckbox && <th className={`py-1 px-2 ${thClassName}`} />}
            {/* Actions placeholder column */}
            {hasActions && <th className={`py-1 px-2 ${thClassName}`} />}
            {columns.map((col) => (
                <th key={col.key} className={`py-1 px-2 ${thClassName}`}>
                    {/* Skip filter input for special display-only columns */}
                    {!['actions', 'resetVinAction', 'actionsFinalLot', 'uploadData1stLot', 'uploadDataFinalLot'].includes(col.key) ? (
                        <input
                            type="text"
                            placeholder="Filter..."
                            value={columnFilters[col.key] || ''}
                            onChange={(e) => onFilterChange(col.key, e.target.value)}
                            className="w-full px-2 py-1 text-xs border border-gray-200 rounded bg-gray-50 focus:outline-none focus:ring-1 focus:ring-indigo-300 focus:border-indigo-300 font-normal text-gray-600 placeholder-gray-300 min-w-[100px]"
                        />
                    ) : (
                        <div className="h-[26px]" />
                    )}
                </th>
            ))}
        </tr>
    );
};

export default ColumnSearchRow;