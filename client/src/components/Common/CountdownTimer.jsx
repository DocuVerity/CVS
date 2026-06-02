import React, { useState, useEffect } from 'react';
import { Clock } from 'lucide-react';

const CountdownTimer = ({ targetDate, size = 'normal', showIcon = true, storageKey, initialDurationHours = 15 }) => {
    const [timeLeft, setTimeLeft] = useState(null);

    // Initialize/Get target time
    const getTargetTime = () => {
        if (!storageKey) return targetDate ? new Date(targetDate) : null;

        const stored = localStorage.getItem(storageKey);
        if (stored) {
            return new Date(stored);
        }

        // Create new deadline based on initialDurationHours
        const newDeadline = new Date(Date.now() + initialDurationHours * 60 * 60 * 1000);
        localStorage.setItem(storageKey, newDeadline.toISOString());
        return newDeadline;
    };

    const [effectiveTargetDate, setEffectiveTargetDate] = useState(null);

    useEffect(() => {
        const target = getTargetTime();
        setEffectiveTargetDate(target);
    }, [targetDate, storageKey]);

    function calculateTimeLeft(target) {
        if (!target) return null;
        const difference = target - new Date();

        if (difference <= 0) return { expired: true };

        return {
            days: Math.floor(difference / (1000 * 60 * 60 * 24)),
            hours: Math.floor((difference / (1000 * 60 * 60)) % 24),
            minutes: Math.floor((difference / 1000 / 60) % 60),
            seconds: Math.floor((difference / 1000) % 60),
            expired: false
        };
    }

    useEffect(() => {
        if (!effectiveTargetDate) return;

        setTimeLeft(calculateTimeLeft(effectiveTargetDate));
        const timer = setInterval(() => {
            setTimeLeft(calculateTimeLeft(effectiveTargetDate));
        }, 1000);

        return () => clearInterval(timer);
    }, [effectiveTargetDate]);

    if (!effectiveTargetDate) return null;

    if (timeLeft?.expired) {
        return <span className="text-red-600 font-bold flex items-center gap-1 text-xs">{showIcon && <Clock size={14} />} Expired</span>;
    }

    if (!timeLeft) return null;

    const { days, hours, minutes, seconds } = timeLeft;

    // Style classes
    const containerClass = size === 'small' ? 'text-xs' : 'text-sm';
    const numberClass = 'font-mono font-bold text-gray-800';
    const labelClass = 'text-gray-500 text-[10px] uppercase ml-[1px] mr-[2px]';

    return (
        <div className={`flex items-center ${containerClass} bg-white/50 px-2 py-1 rounded border border-gray-200 shadow-sm w-fit`}>
            {showIcon && <Clock size={size === 'small' ? 12 : 14} className="text-[#1e293b] mr-2" />}
            <div className="flex items-baseline">
                <span className={numberClass}>{String(days || 0).padStart(2, '0')}</span>
                <span className="mx-1 text-gray-400">:</span>
                <span className={numberClass}>{String(hours).padStart(2, '0')}</span>
                <span className="mx-1 text-gray-400">:</span>
                <span className={numberClass}>{String(minutes).padStart(2, '0')}</span>
                <span className="mx-1 text-gray-400">:</span>
                <span className={`${numberClass} text-[#1e293b]`}>{String(seconds).padStart(2, '0')}</span>
            </div>
        </div>
    );
};

export default CountdownTimer;
