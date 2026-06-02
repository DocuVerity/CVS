import React, { useState, useRef, useEffect } from 'react';
import { Search, X, Check, ChevronDown, RotateCcw } from 'lucide-react';

const AdvancedSearch = ({ onSearch, fields = [], initialFilters = {} }) => {
    const defaultFields = [
        { key: 'dealerName', label: 'Dealer Name' },
        { key: 'dealerCode', label: 'Dealer Code' },
        { key: 'email', label: 'Email ID' },
        { key: 'region', label: 'Region' },
        { key: 'zone', label: 'Zone' },
        { key: 'marketingDAP', label: 'Marketing DAP' },
        { key: 'asm', label: 'ASM' },
        { key: 'companyName', label: 'Dealer Company Name' }
    ];

    const searchFields = fields.length > 0 ? fields : defaultFields;

    const [isOpen, setIsOpen] = useState(false);
    const [selectedFields, setSelectedFields] = useState({});

    const [filters, setFilters] = useState({});

    const dropdownRef = useRef(null);

    const toggleOpen = () => setIsOpen(!isOpen);

    const handleFieldToggle = (field) => {
        setSelectedFields(prev => ({
            ...prev,
            [field]: !prev[field]
        }));

        if (selectedFields[field]) {
            const newFilters = { ...filters };
            delete newFilters[field];
            setFilters(newFilters);
        }
    };

    const handleFilterChange = (field, value) => {
        setFilters(prev => ({
            ...prev,
            [field]: value
        }));
    };

    const handleSearch = () => {
        onSearch(filters);
        setIsOpen(false);
    };

    const handleReset = (e) => {
        e.stopPropagation();
        setFilters({});
        setSelectedFields({});
        onSearch({});
    };

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    return (
        <div className="relative flex items-center gap-2" ref={dropdownRef}>
            <div
                onClick={toggleOpen}
                className="w-full md:w-80 cursor-pointer relative"
            >
                <div className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
                    <Search size={20} />
                </div>
                <div className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-dark-bg text-gray-500 dark:text-gray-400 select-none">
                    Search...
                </div>
            </div>

            <button
                onClick={handleReset}
                className="p-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-dark-bg text-gray-500 hover:text-[#1e293b] hover:border-[#1e293b] dark:text-gray-400 dark:hover:text-[#1e293b] transition-colors"
                title="Reset Filters"
            >
                <RotateCcw size={20} />
            </button>

            {isOpen && (
                <div className="absolute top-full left-0 mt-2 w-full md:w-80 bg-white dark:bg-dark-card rounded-xl shadow-xl border border-gray-100 dark:border-gray-700 z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-200 max-h-[80vh] flex flex-col">
                    <div className="p-3 border-b border-gray-100 dark:border-gray-700 flex justify-between items-center bg-gray-50/50 dark:bg-gray-800/50 shrink-0">
                        <span className="font-semibold text-gray-700 dark:text-gray-200">Search</span>
                        <button onClick={() => setIsOpen(false)} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
                            <X size={18} />
                        </button>
                    </div>

                    <div className="p-4 space-y-4 overflow-y-auto custom-scrollbar grow">
                        {searchFields.map((field) => (
                            <div key={field.key} className="space-y-2">
                                <div className="flex items-center gap-2">
                                    <div
                                        onClick={() => handleFieldToggle(field.key)}
                                        className={`w-5 h-5 rounded border flex items-center justify-center cursor-pointer transition-colors ${selectedFields[field.key] ? 'bg-[#1e293b] border-[#1e293b] text-white' : 'border-gray-300 dark:border-gray-600'}`}
                                    >
                                        {selectedFields[field.key] && <Check size={14} />}
                                    </div>
                                    <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{field.label}</span>
                                </div>

                                {selectedFields[field.key] && (
                                    <div className="pl-7 space-y-2 animate-in slide-in-from-top-2 duration-200">
                                        <div className="relative">
                                            <select className="w-full text-sm border border-gray-200 dark:border-gray-700 rounded-md px-3 py-1.5 pr-8 bg-white dark:bg-dark-bg outline-none appearance-none">
                                                <option>Contains</option>
                                            </select>
                                            <ChevronDown size={14} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                                        </div>
                                        {field.options ? (
                                            <div className="relative">
                                                <select
                                                    value={filters[field.key] || ''}
                                                    onChange={(e) => handleFilterChange(field.key, e.target.value)}
                                                    className="w-full text-sm border border-gray-200 dark:border-gray-700 rounded-md px-3 py-1.5 pr-8 bg-white dark:bg-dark-bg outline-none appearance-none focus:ring-2 focus:ring-[#1e293b]/20 focus:border-[#1e293b] transition-all"
                                                >
                                                    <option value="">Select {field.label}</option>
                                                    {field.options.map((opt) => (
                                                        <option key={opt} value={opt}>{opt}</option>
                                                    ))}
                                                </select>
                                                <ChevronDown size={14} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                                            </div>
                                        ) : (
                                            <input
                                                type="text"
                                                value={filters[field.key] || ''}
                                                onChange={(e) => handleFilterChange(field.key, e.target.value)}
                                                className="w-full text-sm border border-gray-200 dark:border-gray-700 rounded-md px-3 py-1.5 bg-white dark:bg-dark-bg outline-none focus:ring-2 focus:ring-[#1e293b]/20 focus:border-[#1e293b] transition-all"
                                                placeholder="Value..."
                                            />
                                        )}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>

                    <div className="p-4 border-t border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 flex justify-center shrink-0">
                        <button
                            onClick={handleSearch}
                            className="bg-[#1e293b] hover:bg-[#114739] text-white px-8 py-2 rounded-lg font-medium transition-colors shadow-lg shadow-[#1e293b]/30"
                        >
                            Search
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AdvancedSearch;
