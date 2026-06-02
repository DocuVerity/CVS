import { useState, useMemo, useCallback } from 'react';

/**
 * useColumnSearch — client-side column-wise filtering hook
 *
 * @param {Array} records - The full array of records fetched from the server
 * @param {Array} columns - Array of { key, label } column definitions
 * @returns {{ filteredRecords, columnFilters, setColumnFilter, clearColumnFilters }}
 */
const useColumnSearch = (records, columns) => {
    const [columnFilters, setColumnFilters] = useState({});

    const setColumnFilter = useCallback((key, value) => {
        setColumnFilters(prev => ({ ...prev, [key]: value }));
    }, []);

    const clearColumnFilters = useCallback(() => {
        setColumnFilters({});
    }, []);

    const filteredRecords = useMemo(() => {
        if (!records || records.length === 0) return records || [];

        // Build array of active filters
        const activeFilters = Object.entries(columnFilters).filter(
            ([, value]) => value && value.trim() !== ''
        );

        if (activeFilters.length === 0) return records;

        return records.filter(record => {
            return activeFilters.every(([key, searchTerm]) => {
                const cellValue = record[key];
                if (cellValue === null || cellValue === undefined) return false;
                return String(cellValue)
                    .toLowerCase()
                    .includes(searchTerm.toLowerCase().trim());
            });
        });
    }, [records, columnFilters]);

    return { filteredRecords, columnFilters, setColumnFilter, clearColumnFilters };
};

export default useColumnSearch;