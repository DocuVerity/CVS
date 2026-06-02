import React, { createContext, useContext } from 'react';

/**
 * Single-tenant deployment in v1 — this context is a thin no-op kept only so
 * existing `useBrand()` call sites compile. Phase 1+ replaces with TenantContext.
 */
const BrandContext = createContext({ brand: null, setBrand: () => {} });

export const useBrand = () => useContext(BrandContext);

export const BrandProvider = ({ children }) => (
    <BrandContext.Provider value={{ brand: null, setBrand: () => {} }}>
        {children}
    </BrandContext.Provider>
);
