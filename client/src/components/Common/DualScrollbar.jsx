import React, { useRef, useEffect, useState } from 'react';

const DualScrollbar = ({ children }) => {
    const topScrollRef = useRef(null);
    const bottomScrollRef = useRef(null);
    const contentRef = useRef(null);
    const [contentWidth, setContentWidth] = useState(0);

    useEffect(() => {
        if (!contentRef.current) return;
        const observer = new ResizeObserver((entries) => {
            for (let entry of entries) {
                setContentWidth(entry.contentRect.width);
            }
        });
        observer.observe(contentRef.current);
        return () => observer.disconnect();
    }, [children]);

    const handleTopScroll = () => {
        if (bottomScrollRef.current && topScrollRef.current) {
            bottomScrollRef.current.scrollLeft = topScrollRef.current.scrollLeft;
        }
    };

    const handleBottomScroll = () => {
        if (bottomScrollRef.current && topScrollRef.current) {
            topScrollRef.current.scrollLeft = bottomScrollRef.current.scrollLeft;
        }
    };

    return (
        <div className="w-full">
            {/* Top scrollbar (dummy) */}
            <div
                ref={topScrollRef}
                className="overflow-x-auto overflow-y-hidden"
                onScroll={handleTopScroll}
                style={{ height: '12px' }}
            >
                <div style={{ width: contentWidth > 0 ? `${contentWidth}px` : '100%', height: '1px' }} />
            </div>

            {/* Actual content with bottom scrollbar */}
            <div
                ref={bottomScrollRef}
                className="overflow-x-auto"
                onScroll={handleBottomScroll}
            >
                <div ref={contentRef} className="inline-block min-w-full">
                    {children}
                </div>
            </div>
        </div>
    );
};

export default DualScrollbar;