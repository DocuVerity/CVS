import React, { useRef, useEffect, useState } from 'react';

const DoubleScrollbar = ({ children }) => {
    const topScrollRef = useRef(null);
    const bottomScrollRef = useRef(null);
    const contentRef = useRef(null);
    const [contentWidth, setContentWidth] = useState(0);

    // Sync scroll from top to bottom
    const handleTopScroll = () => {
        if (bottomScrollRef.current && topScrollRef.current) {
            bottomScrollRef.current.scrollLeft = topScrollRef.current.scrollLeft;
        }
    };

    // Sync scroll from bottom to top
    const handleBottomScroll = () => {
        if (bottomScrollRef.current && topScrollRef.current) {
            topScrollRef.current.scrollLeft = bottomScrollRef.current.scrollLeft;
        }
    };

    useEffect(() => {
        const observer = new ResizeObserver((entries) => {
            for (let entry of entries) {
                if (entry.target) {
                    setContentWidth(Math.max(entry.target.scrollWidth, entry.target.clientWidth));
                }
            }
        });

        if (contentRef.current) {
            observer.observe(contentRef.current);
            // Initial setting
            setContentWidth(Math.max(contentRef.current.scrollWidth, contentRef.current.clientWidth));
        }

        return () => {
            observer.disconnect();
        };
    }, []);

    // Ensure we trigger a re-measuring if children change
    useEffect(() => {
        if (contentRef.current) {
             setContentWidth(Math.max(contentRef.current.scrollWidth, contentRef.current.clientWidth));
        }
    }, [children]);

    return (
        <div className="w-full flex-col flex">
            {/* Top Scrollbar Container */}
            <div 
                ref={topScrollRef} 
                className="overflow-x-auto scrollbar-top scrollbar-custom"
                onScroll={handleTopScroll}
            >
                <div style={{ width: contentWidth > 0 ? `${contentWidth}px` : '100%', height: '1px' }}></div>
            </div>

            {/* Bottom Content Container */}
            <div 
                ref={bottomScrollRef} 
                className="overflow-x-auto scrollbar-custom"
                onScroll={handleBottomScroll}
            >
                <div ref={contentRef} className="w-max min-w-full">
                    {children}
                </div>
            </div>
        </div>
    );
};

export default DoubleScrollbar;